if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
  require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
}
const axios = require('axios');
const cron = require('node-cron');
const { query } = require('../config/db');
const { resolveMarketCoordinates } = require('./geocodingService');

const RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';
const DATA_GOV_URL = `https://api.data.gov.in/resource/${RESOURCE_ID}`;
const DEFAULT_BATCH_CHUNK_SIZE = 250; // 250 * 12 = 3,000 bind params (<< Postgres 65,535 limit), 5x fewer WAN round-trips vs 50

const MONITORING_COLUMNS = [
  ['trigger_source', "VARCHAR(40) DEFAULT 'manual'"],
  ['scheduled_at', 'TIMESTAMPTZ'],
  ['api_status_code', 'INTEGER'],
  ['db_status', "VARCHAR(30) DEFAULT 'PENDING'"],
  ['retry_count', 'INTEGER DEFAULT 0'],
  ['retry_details', "JSONB DEFAULT '[]'::jsonb"],
  ['next_scheduled_at', 'TIMESTAMPTZ'],
  ['duration_ms', 'INTEGER DEFAULT 0'],
  ['next_offset', 'INTEGER DEFAULT 0'],
  ['records_skipped', 'INTEGER DEFAULT 0']
];

// In-memory mutex and freshness check guards
let isSyncInProgress = false;
let lastAutoCheckAt = 0;
let lastKnownFreshDate = null;
let monitoringSchemaEnsured = false;
const AUTO_CHECK_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour
const syncCompleteListeners = new Set();

function getTodayIstDate(date = new Date()) {
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function getTodayIstStartIso(date = new Date()) {
  const todayIst = getTodayIstDate(date);
  return new Date(`${todayIst}T00:00:00+05:30`).toISOString();
}

/**
 * Compute exact UTC ISO timestamp for 06:00:00 AM Asia/Kolkata on a given IST calendar date.
 */
function getScheduledIstTimestamp(date = new Date()) {
  const todayIst = getTodayIstDate(date);
  return new Date(`${todayIst}T06:00:00+05:30`).toISOString();
}

function getNextDailyIstSchedule(fromDate = new Date()) {
  const todayIst = getTodayIstDate(fromDate);
  const today6Am = new Date(`${todayIst}T06:00:00+05:30`);
  if (fromDate.getTime() < today6Am.getTime()) {
    return today6Am.toISOString();
  }
  const tomorrowIstMs = today6Am.getTime() + 24 * 60 * 60 * 1000;
  return new Date(tomorrowIstMs).toISOString();
}

/**
 * Determine accurate trigger source from verified request headers.
 * Only Vercel's platform scheduler (`User-Agent: vercel-cron/...`) is labeled 'vercel-cron'.
 */
function resolveSyncTriggerSource(req) {
  const ua = String(req?.headers?.['user-agent'] || '').trim().toLowerCase();
  if (ua.startsWith('vercel-cron/')) {
    return 'vercel-cron';
  }
  return 'manual-cron-secret';
}

function onSyncComplete(listener) {
  if (typeof listener === 'function') {
    syncCompleteListeners.add(listener);
  }
}

/**
 * Parse and strictly validate arrival dates (DD/MM/YYYY or YYYY-MM-DD).
 * Returns YYYY-MM-DD string or null when missing/invalid so invalid API payloads never fake today's date.
 */
function parseArrivalDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  let year;
  let month;
  let day;

  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/);
  if (dmyMatch) {
    day = parseInt(dmyMatch[1], 10);
    month = parseInt(dmyMatch[2], 10);
    year = parseInt(dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3], 10);
  } else if (ymdMatch) {
    year = parseInt(ymdMatch[1], 10);
    month = parseInt(ymdMatch[2], 10);
    day = parseInt(ymdMatch[3], 10);
  } else {
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toISOString().split('T')[0];
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Validate and normalize an upstream Data.gov.in mandi record.
 * Rejects malformed rows or records with 0/invalid prices so valid DB prices are never overwritten.
 */
function validateAndNormalizeRecord(item) {
  if (!item || typeof item !== 'object') return null;

  const state = String(item.state || '').trim();
  const district = String(item.district || '').trim();
  const market = String(item.market || '').trim();
  const commodity = String(item.commodity || '').trim();
  if (!state || !district || !market || !commodity) return null;

  const arrivalDate = parseArrivalDate(String(item.arrival_date || item.arrivalDate || ''));
  if (!arrivalDate) return null;

  let minPrice = Number.parseFloat(item.min_price ?? item.minPrice);
  let maxPrice = Number.parseFloat(item.max_price ?? item.maxPrice);
  let modalPrice = Number.parseFloat(item.modal_price ?? item.modalPrice);

  minPrice = Number.isFinite(minPrice) && minPrice > 0 && minPrice <= 10000000 ? minPrice : 0;
  maxPrice = Number.isFinite(maxPrice) && maxPrice > 0 && maxPrice <= 10000000 ? maxPrice : 0;
  modalPrice = Number.isFinite(modalPrice) && modalPrice > 0 && modalPrice <= 10000000 ? modalPrice : 0;

  if (modalPrice === 0 && (minPrice > 0 || maxPrice > 0)) {
    modalPrice = maxPrice > 0 && minPrice > 0 ? (minPrice + maxPrice) / 2 : (maxPrice || minPrice);
  }
  if (minPrice === 0 && modalPrice > 0) minPrice = modalPrice;
  if (maxPrice === 0 && modalPrice > 0) maxPrice = modalPrice;

  if (modalPrice <= 0) return null;

  return {
    state,
    district,
    market,
    commodity,
    variety: String(item.variety || 'Other').trim() || 'Other',
    grade: String(item.grade || 'FAQ').trim() || 'FAQ',
    arrivalDate,
    minPrice,
    maxPrice,
    modalPrice
  };
}

function isTestTargetingProductionDb({
  isTest = false,
  dbQuery = null,
  allowTestDbWrite = false,
  databaseUrl = process.env.DATABASE_URL,
  testDatabaseUrl = process.env.TEST_DATABASE_URL
} = {}) {
  const testMode = Boolean(isTest || process.env.NODE_ENV === 'test');
  if (!testMode) return false;
  if (typeof dbQuery === 'function' && dbQuery !== query) return false;
  if (process.env.VERCEL) return true;
  if (!allowTestDbWrite) return true;
  if (!testDatabaseUrl || !databaseUrl) return true;
  return databaseUrl !== testDatabaseUrl;
}

/**
 * Bounded exponential backoff retry helper for transient network, HTTP 429, and 5xx errors.
 */
async function fetchWithRetry(url, options = {}, maxRetries = 3) {
  const httpGet = typeof options.httpGet === 'function' ? options.httpGet : axios.get;
  const backoffBaseMs = Number.isFinite(options.backoffBaseMs) ? options.backoffBaseMs : 1000;
  const baseTimeoutMs = Number.isFinite(options.timeout) && options.timeout > 0 ? options.timeout : 12000;
  const deadlineMs = Number.isFinite(options.deadlineMs) ? options.deadlineMs : null;
  const telemetry = Array.isArray(options.retryDetails) ? options.retryDetails : [];
  let attempt = 0;
  let lastError;
  let lastStatusCode = null;

  while (attempt < maxRetries) {
    if (deadlineMs) {
      const remainingBeforeAttempt = deadlineMs - Date.now();
      const minRequiredMs = attempt === 0 ? 10 : 500;
      if (remainingBeforeAttempt < minRequiredMs) {
        const budgetErr = new Error('Mandi sync fetch aborted: remaining serverless execution budget too low');
        budgetErr.code = 'ETIMEDOUT';
        budgetErr.apiStatusCode = lastStatusCode;
        budgetErr.retryCount = Math.max(0, attempt);
        budgetErr.retryDetails = telemetry;
        throw budgetErr;
      }
    }

    attempt++;
    try {
      const remainingNow = deadlineMs ? (deadlineMs - Date.now()) : baseTimeoutMs;
      const safetyPad = deadlineMs ? Math.min(250, Math.floor(remainingNow * 0.15)) : 0;
      const attemptTimeout = deadlineMs
        ? Math.max(50, Math.min(baseTimeoutMs, remainingNow - safetyPad))
        : baseTimeoutMs;
      const axiosOpts = { ...(options.axiosOptions || {}), timeout: attemptTimeout };
      const response = await httpGet(url, axiosOpts);
      lastStatusCode = response?.status ?? 200;

      const payload = response?.data;
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        const malformedErr = new Error('Data.gov.in returned malformed non-object payload');
        malformedErr.apiStatusCode = lastStatusCode;
        malformedErr.isMalformedPayload = true;
        throw malformedErr;
      }

      if (payload.status === 'error') {
        const msg = typeof payload.message === 'string' ? payload.message : 'Unknown provider error';
        const providerErr = new Error(`Data.gov.in returned error status: ${msg.slice(0, 200)}`);
        providerErr.apiStatusCode = lastStatusCode;
        throw providerErr;
      }

      if (!Array.isArray(payload.records)) {
        const missingRecordsErr = new Error('Data.gov.in returned payload without a valid records array');
        missingRecordsErr.apiStatusCode = lastStatusCode;
        missingRecordsErr.isMalformedPayload = true;
        throw missingRecordsErr;
      }

      return { response, statusCode: lastStatusCode, retryCount: attempt - 1, retryDetails: telemetry };
    } catch (err) {
      lastError = err;
      const status = err.response?.status || err.apiStatusCode || null;
      if (status) lastStatusCode = status;
      const isTransient = !err.isMalformedPayload && (
        !status || status === 429 || (status >= 500 && status <= 599) ||
        err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' ||
        err.code === 'ECONNRESET' || err.code === 'ECONNREFUSED' ||
        err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN'
      );

      if (!isTransient || attempt >= maxRetries) {
        err.apiStatusCode = lastStatusCode;
        err.retryCount = attempt - 1;
        err.retryDetails = telemetry;
        break;
      }

      const backoffMs = Math.min(4000, Math.pow(2, attempt) * backoffBaseMs + Math.floor(Math.random() * Math.min(500, backoffBaseMs)));
      if (deadlineMs && (Date.now() + backoffMs >= deadlineMs - 500)) {
        err.apiStatusCode = lastStatusCode;
        err.retryCount = attempt - 1;
        err.retryDetails = telemetry;
        break;
      }

      telemetry.push({
        attempt,
        statusCode: status,
        code: err.code || null,
        backoffMs,
        error: String(err.message || 'Transient API error').slice(0, 160),
        at: new Date().toISOString()
      });
      console.warn(`⚠️ Mandi Sync API attempt ${attempt} failed (${err.code || status || err.message}). Retrying in ${backoffMs}ms...`);
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }

  throw lastError;
}

/**
 * Single-query schema check (eliminates 8-10 sequential ALTER TABLE round-trips on cold serverless starts).
 */
async function ensureMonitoringColumns(dbQuery) {
  if (monitoringSchemaEnsured) return { checked: true, altered: false, queries: 0 };
  try {
    const colRes = await dbQuery(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'market_sync_logs'`
    );
    const existing = new Set((colRes?.rows || []).map(r => r.column_name));
    const missing = existing.size > 0
      ? MONITORING_COLUMNS.filter(([name]) => !existing.has(name))
      : MONITORING_COLUMNS;

    if (missing.length > 0 && existing.size > 0) {
      const alterClauses = missing.map(([name, def]) => `ADD COLUMN IF NOT EXISTS ${name} ${def}`).join(', ');
      await dbQuery(`ALTER TABLE market_sync_logs ${alterClauses}`);
      monitoringSchemaEnsured = true;
      return { checked: true, altered: true, queries: 2 };
    }
    monitoringSchemaEnsured = true;
    return { checked: true, altered: false, queries: 1 };
  } catch (_) {
    // Graceful fallback if catalog query is mocked/restricted
    return { checked: false, altered: false, queries: 0 };
  }
}

/**
 * Atomically expire stale RUNNING locks (>3m), detect active locks, read today's resume offset, and insert a RUNNING log.
 * Performs everything in ONE PostgreSQL CTE round-trip (while keeping clean mock fallback for unit tests).
 */
async function acquireSyncLease(dbQuery, { triggerSource, scheduledAt, nextScheduledAt, todayIstStartIso }) {
  try {
    const atomicRes = await dbQuery(`
      WITH expired AS (
        UPDATE market_sync_logs
        SET status = 'FAILED',
            completed_at = NOW(),
            db_status = COALESCE(NULLIF(db_status, 'PENDING'), 'FAILED'),
            error_message = COALESCE(error_message, 'Previous sync run timed out or terminated unexpectedly')
        WHERE status = 'RUNNING'
          AND completed_at IS NULL
          AND started_at < NOW() - INTERVAL '3 minutes'
      ),
      active AS (
        SELECT id, started_at, trigger_source
        FROM market_sync_logs
        WHERE status = 'RUNNING'
          AND completed_at IS NULL
          AND started_at >= NOW() - INTERVAL '3 minutes'
        ORDER BY started_at DESC
        LIMIT 1
      ),
      resume_ckpt AS (
        SELECT next_offset
        FROM market_sync_logs
        WHERE started_at >= $4::timestamptz
          AND status = 'SUCCESS'
        ORDER BY started_at DESC
        LIMIT 1
      ),
      inserted AS (
        INSERT INTO market_sync_logs (
          status, started_at, trigger_source, scheduled_at, db_status, next_scheduled_at
        )
        SELECT 'RUNNING', NOW(), $1, $2, 'RUNNING', $3
        WHERE NOT EXISTS (SELECT 1 FROM active)
        RETURNING id
      )
      SELECT
        (SELECT id FROM inserted) AS new_id,
        (SELECT id FROM active) AS active_id,
        (SELECT trigger_source FROM active) AS active_source,
        COALESCE((SELECT next_offset FROM resume_ckpt), 0) AS resume_offset
    `, [triggerSource, scheduledAt, nextScheduledAt, todayIstStartIso]);

    const row = atomicRes?.rows?.[0];
    if (row && ('new_id' in row || 'active_id' in row)) {
      return {
        locked: Boolean(row.active_id),
        activeRunId: row.active_id || null,
        activeSource: row.active_source || null,
        logId: row.new_id || null,
        resumeOffset: parseInt(row.resume_offset, 10) || 0,
        queries: 1
      };
    }
  } catch (e) {
    console.warn('Atomic lease CTE fallback notice:', e.message);
  }

  // Compatibility fallback for mocked dbQuery test harnesses
  await dbQuery(`
    UPDATE market_sync_logs
    SET status = 'FAILED', completed_at = NOW(),
        db_status = COALESCE(NULLIF(db_status, 'PENDING'), 'FAILED'),
        error_message = COALESCE(error_message, 'Previous sync run timed out or terminated unexpectedly')
    WHERE status = 'RUNNING' AND completed_at IS NULL AND started_at < NOW() - INTERVAL '3 minutes'
  `).catch(() => {});

  const activeRun = await dbQuery(`
    SELECT id, started_at, trigger_source
    FROM market_sync_logs
    WHERE status = 'RUNNING' AND completed_at IS NULL AND started_at >= NOW() - INTERVAL '3 minutes'
    ORDER BY started_at DESC LIMIT 1
  `).catch(() => ({ rows: [] }));

  if (activeRun.rows && activeRun.rows.length > 0) {
    return {
      locked: true,
      activeRunId: activeRun.rows[0].id,
      activeSource: activeRun.rows[0].trigger_source || 'unknown',
      logId: null,
      resumeOffset: 0,
      queries: 2
    };
  }

  const ckptRes = await dbQuery(`
    SELECT next_offset FROM market_sync_logs
    WHERE started_at >= $1::timestamptz AND status = 'SUCCESS'
    ORDER BY started_at DESC LIMIT 1
  `, [todayIstStartIso]).catch(() => ({ rows: [] }));

  const logRes = await dbQuery(`
    INSERT INTO market_sync_logs (
      status, started_at, trigger_source, scheduled_at, db_status, next_scheduled_at
    )
    VALUES ('RUNNING', NOW(), $1, $2, 'RUNNING', $3)
    RETURNING id
  `, [triggerSource, scheduledAt, nextScheduledAt]).catch(() => ({ rows: [] }));

  return {
    locked: false,
    activeRunId: null,
    activeSource: null,
    logId: logRes.rows?.[0]?.id || null,
    resumeOffset: parseInt(ckptRes.rows?.[0]?.next_offset, 10) || 0,
    queries: 3
  };
}

/**
 * Synchronize mandi prices from data.gov.in using 250-row batched upserts,
 * pipelined next-page prefetch, atomic lease lock, and deadline checkpoint resume.
 * @param {number|Object} options
 */
async function syncMandiData(options = 10000) {
  const runStartMs = Date.now();
  const opts = (typeof options === 'object' && options !== null) ? options : {};
  const dbQuery = typeof opts.dbQuery === 'function' ? opts.dbQuery : query;
  const triggerSource = String(opts.triggerSource || (process.env.VERCEL ? 'vercel-cron' : 'manual')).slice(0, 40);
  const scheduledAt = opts.scheduledAt || getScheduledIstTimestamp(new Date(runStartMs));
  const nextScheduledAt = getNextDailyIstSchedule(new Date(runStartMs));
  const todayIstStartIso = getTodayIstStartIso(new Date(runStartMs));
  const dryRun = Boolean(opts.dryRun);
  const isTest = Boolean(opts.isTest || process.env.NODE_ENV === 'test');
  const allowResume = opts.resume !== false;
  const chunkSize = Number.isFinite(opts.chunkSize)
    ? Math.max(1, Math.min(opts.chunkSize, 500))
    : DEFAULT_BATCH_CHUNK_SIZE;

  if (isTestTargetingProductionDb({ isTest, dbQuery, allowTestDbWrite: Boolean(opts.allowTestDbWrite) })) {
    return {
      success: false,
      blocked: true,
      error: 'Blocked: Test mandi sync job cannot modify production database.',
      triggerSource,
      scheduledAt,
      nextScheduledAt,
      dbStatus: 'BLOCKED'
    };
  }

  if (isSyncInProgress) {
    console.warn('⚠️ Mandi synchronization is already in progress in this process. Skipping overlapping run.');
    return {
      success: false,
      skipped: true,
      duplicatePrevented: true,
      error: 'Synchronization already in progress.',
      triggerSource,
      scheduledAt,
      nextScheduledAt,
      dbStatus: 'SKIPPED'
    };
  }

  let maxRecords = 10000;
  let pageSize = 500;
  let maxPages = 20;

  if (typeof options === 'number') {
    maxRecords = Math.max(1, Math.min(options, 15000));
    pageSize = Math.min(500, maxRecords);
    maxPages = Math.ceil(maxRecords / pageSize);
  } else {
    maxRecords = Math.max(1, Math.min(opts.maxRecords || 10000, 15000));
    pageSize = Math.min(opts.pageSize || 500, maxRecords);
    maxPages = opts.maxPages || Math.ceil(maxRecords / pageSize);
  }

  const softDeadlineMs = Number.isFinite(opts.softDeadlineMs) ? opts.softDeadlineMs : null;
  const hardDeadlineMs = Number.isFinite(opts.hardDeadlineMs)
    ? opts.hardDeadlineMs
    : (softDeadlineMs ? softDeadlineMs + 8000 : null);
  const fetchDeadlineAt = hardDeadlineMs ? (runStartMs + hardDeadlineMs) : null;
  const maxRetries = Number.isFinite(opts.maxRetries) ? Math.max(1, Math.min(opts.maxRetries, 5)) : 3;
  const apiKey = opts.apiKey !== undefined ? opts.apiKey : process.env.DATA_GOV_API_KEY;
  if (!apiKey) {
    console.warn('⚠️ DATA_GOV_API_KEY is not defined. Mandi sync skipped.');
    return {
      success: false,
      error: 'DATA_GOV_API_KEY is missing.',
      triggerSource,
      scheduledAt,
      nextScheduledAt,
      dbStatus: 'SKIPPED'
    };
  }

  isSyncInProgress = true;
  let logId = null;
  let apiStatusCode = null;
  let retryCount = 0;
  const retryDetails = [];
  let totalReceived = 0;
  let totalInserted = 0;
  let totalUpdated = 0;
  let totalProcessed = 0;
  let totalFailed = 0;
  let totalSkippedInvalid = 0;
  let startOffset = Number.isFinite(opts.offset) ? Math.max(0, opts.offset) : 0;
  let offset = startOffset;
  let resumedFromOffset = 0;
  let pageNum = 0;
  let pagesProcessed = 0;
  let totalAvailable = null;
  let pageFailed = false;
  let stoppedAtSoftDeadline = false;
  let moreAvailable = false;
  let dbStatus = 'PENDING';

  try {
    await ensureMonitoringColumns(dbQuery);

    if (!dryRun) {
      const lease = await acquireSyncLease(dbQuery, {
        triggerSource,
        scheduledAt,
        nextScheduledAt,
        todayIstStartIso
      });

      if (lease.locked) {
        console.warn(`⚠️ Active mandi sync lock held by run ${lease.activeRunId} (${lease.activeSource || 'unknown'}). Skipping overlapping run.`);
        return {
          success: false,
          skipped: true,
          duplicatePrevented: true,
          error: 'Synchronization already in progress.',
          activeRunId: lease.activeRunId,
          triggerSource,
          scheduledAt,
          nextScheduledAt,
          dbStatus: 'SKIPPED'
        };
      }

      logId = lease.logId;
      if (allowResume && !Number.isFinite(opts.offset) && lease.resumeOffset > 0) {
        startOffset = lease.resumeOffset;
        offset = startOffset;
        resumedFromOffset = startOffset;
      }

      console.log(`🌾 Starting Mandi Data Sync [${triggerSource}] (startOffset: ${startOffset}, maxRecords: ${maxRecords}, pageSize: ${pageSize}, chunkSize: ${chunkSize})...`);
    }

    const endOffset = startOffset + maxRecords;
    const fetchPage = (pageOffset, currentLimit) => {
      const url = `${DATA_GOV_URL}?api-key=${apiKey}&format=json&limit=${currentLimit}&offset=${pageOffset}`;
      return fetchWithRetry(url, {
        httpGet: opts.httpGet,
        backoffBaseMs: opts.backoffBaseMs,
        timeout: opts.timeout,
        deadlineMs: fetchDeadlineAt,
        retryDetails
      }, maxRetries);
    };

    let prefetchedPromise = null;

    while (offset < endOffset && pageNum < maxPages) {
      const elapsedBeforePage = Date.now() - runStartMs;
      if (softDeadlineMs && elapsedBeforePage >= softDeadlineMs && totalProcessed > 0) {
        stoppedAtSoftDeadline = true;
        moreAvailable = true;
        console.warn(`⏳ Stopping Mandi sync cleanly at soft deadline (${elapsedBeforePage}ms) with ${totalProcessed} saved records; checkpoint next_offset=${offset}.`);
        break;
      }

      pageNum++;
      const currentLimit = Math.min(pageSize, endOffset - offset);
      const activeFetchPromise = prefetchedPromise || fetchPage(offset, currentLimit);
      prefetchedPromise = null;

      const fetchRes = await activeFetchPromise;
      apiStatusCode = fetchRes.statusCode;
      retryCount = retryDetails.length;
      const payloadData = fetchRes.response?.data || {};
      const records = payloadData.records || [];

      const rawTotal = payloadData.total ?? payloadData.count;
      const parsedTotal = Number(rawTotal);
      const pageApiTotal = (rawTotal !== undefined && rawTotal !== null && rawTotal !== '' && Number.isFinite(parsedTotal) && parsedTotal >= 0)
        ? parsedTotal
        : null;
      if (pageApiTotal !== null) {
        totalAvailable = pageApiTotal;
      }

      if (!Array.isArray(records) || records.length === 0) {
        console.log(`ℹ️ No more records returned at offset ${offset} (page ${pageNum}). Ending pagination.`);
        moreAvailable = false;
        break;
      }

      pagesProcessed = pageNum;
      const nextPageOffset = offset + records.length;
      const reachedApiTotal = totalAvailable !== null
        ? nextPageOffset >= totalAvailable
        : records.length < currentLimit;
      const hasMoreRecordsUpstream = !reachedApiTotal && records.length > 0;
      const hasMoreUpstream = hasMoreRecordsUpstream && nextPageOffset < endOffset && pageNum < maxPages;

      totalReceived += records.length;
      console.log(`📦 Page ${pageNum}: Received ${records.length} records at offset ${offset} (cumulative: ${totalReceived}${totalAvailable !== null ? ` / ${totalAvailable}` : ''}).`);

      if (dryRun) {
        for (const item of records) {
          if (validateAndNormalizeRecord(item)) totalProcessed++;
          else totalSkippedInvalid++;
        }
        offset = nextPageOffset;
        if (!hasMoreUpstream) break;
        continue;
      }

      // Pipeline: prefetch Page k+1 while Page k upserts run, unless near soft deadline
      const remainingMs = softDeadlineMs ? (softDeadlineMs - (Date.now() - runStartMs)) : Infinity;
      if (hasMoreUpstream && opts.pipelineFetch !== false && remainingMs > 4000) {
        const nextLimit = Math.min(pageSize, endOffset - nextPageOffset);
        prefetchedPromise = fetchPage(nextPageOffset, nextLimit);
        // Prevent unhandled rejection warning if deadline or batch failure aborts early
        prefetchedPromise.catch(() => {});
      }

      // Batch upsert valid records in chunks of 250 (reduces DB round-trips 5x vs 50)
      let pageBatchOk = true;
      for (let i = 0; i < records.length; i += chunkSize) {
        const chunk = records.slice(i, i + chunkSize);
        const valueTuples = [];
        const params = [];
        let pIdx = 1;
        const chunkSeen = new Set();

        for (const item of chunk) {
          const clean = validateAndNormalizeRecord(item);
          if (!clean) {
            totalSkippedInvalid++;
            continue;
          }

          const dedupeKey = `${clean.state}|${clean.district}|${clean.market}|${clean.commodity}|${clean.variety}|${clean.grade}|${clean.arrivalDate}`.toLowerCase();
          if (chunkSeen.has(dedupeKey)) {
            totalSkippedInvalid++;
            continue;
          }
          chunkSeen.add(dedupeKey);

          const coords = resolveMarketCoordinates(clean.market, clean.district, clean.state);
          const lon = coords ? coords.lon : null;
          const lat = coords ? coords.lat : null;

          valueTuples.push(`(
            $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++},
            $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, '₹/Quintal', 'data.gov.in',
            $${pIdx++}, $${pIdx++},
            CASE WHEN $${pIdx - 2}::float IS NOT NULL AND $${pIdx - 1}::float IS NOT NULL
                 THEN ST_SetSRID(ST_MakePoint($${pIdx - 2}, $${pIdx - 1}), 4326)
                 ELSE NULL END,
            NOW()
          )`);

          params.push(
            clean.state, clean.district, clean.market, clean.commodity,
            clean.variety, clean.grade, clean.arrivalDate,
            clean.minPrice, clean.maxPrice, clean.modalPrice, lon, lat
          );
        }

        if (valueTuples.length > 0) {
          try {
            const batchSql = `
              INSERT INTO market_prices (
                state, district, market, commodity, variety, grade,
                arrival_date, min_price, max_price, modal_price, price_unit,
                source, longitude, latitude, geom, fetched_at
              ) VALUES ${valueTuples.join(', ')}
              ON CONFLICT (state, district, market, commodity, variety, grade, arrival_date)
              DO UPDATE SET
                min_price = EXCLUDED.min_price,
                max_price = EXCLUDED.max_price,
                modal_price = EXCLUDED.modal_price,
                longitude = COALESCE(EXCLUDED.longitude, market_prices.longitude),
                latitude = COALESCE(EXCLUDED.latitude, market_prices.latitude),
                geom = COALESCE(EXCLUDED.geom, market_prices.geom),
                updated_at = NOW(),
                fetched_at = NOW()
              WHERE EXCLUDED.modal_price > 0
              RETURNING (xmax = 0) AS inserted;
            `;
            const upsertRes = await dbQuery(batchSql, params);
            const rows = Array.isArray(upsertRes?.rows) ? upsertRes.rows : [];
            if (rows.length > 0) {
              let batchInserted = 0;
              let batchUpdated = 0;
              for (const r of rows) {
                if (r.inserted) batchInserted++;
                else batchUpdated++;
              }
              totalInserted += batchInserted;
              totalUpdated += batchUpdated;
              totalProcessed += rows.length;
            } else {
              totalInserted += valueTuples.length;
              totalProcessed += valueTuples.length;
            }
          } catch (batchErr) {
            console.warn('Batch insert error:', batchErr.message);
            totalFailed += valueTuples.length;
            pageFailed = true;
            pageBatchOk = false;
            dbStatus = 'FAILED';
            if (totalProcessed === 0) {
              throw batchErr;
            }
          }
        }
      }

      if (pageBatchOk) {
        offset = nextPageOffset;
      }

      if (!hasMoreUpstream) {
        moreAvailable = hasMoreRecordsUpstream && (nextPageOffset >= endOffset || pageNum >= maxPages);
        break;
      }
      moreAvailable = true;
    }

    const durationMs = Date.now() - runStartMs;
    const executedAt = new Date().toISOString();
    const shouldSaveCheckpoint = (stoppedAtSoftDeadline || (moreAvailable && !(totalAvailable !== null && offset >= totalAvailable)));
    const savedNextOffset = shouldSaveCheckpoint ? offset : 0;

    if (resumedFromOffset > 0 && totalReceived === 0 && !totalFailed) {
      dbStatus = dryRun ? 'DRY_RUN' : 'SUCCESS';
      const endNote = `Pagination completed after checkpoint resume at offset=${resumedFromOffset}; resetting next_offset=0`;
      if (logId && !dryRun) {
        await dbQuery(`
          UPDATE market_sync_logs
          SET status = 'SUCCESS', completed_at = NOW(), error_message = $1,
              records_received = 0, records_inserted = 0, records_updated = 0, records_failed = 0,
              records_skipped = 0, api_status_code = $2, db_status = 'SUCCESS', retry_count = $3, retry_details = $4::jsonb,
              next_scheduled_at = $5, duration_ms = $6, next_offset = $7
          WHERE id = $8
        `, [
          endNote, apiStatusCode, retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, 0, logId
        ]).catch(() => {});
      }
      return {
        success: true,
        resumedEndReached: true,
        logId,
        dryRun,
        triggerSource,
        scheduledAt,
        executedAt,
        nextScheduledAt,
        apiStatusCode,
        dbStatus,
        received: 0,
        inserted: 0,
        updated: 0,
        processed: 0,
        failed: 0,
        skipped: 0,
        skippedInvalid: 0,
        pagesProcessed,
        totalAvailable,
        startOffset,
        nextOffset: 0,
        resumedFromOffset,
        stoppedAtSoftDeadline: false,
        retryCount,
        retryDetails,
        durationMs
      };
    }

    if (totalReceived === 0 || totalProcessed === 0) {
      dbStatus = totalFailed > 0 ? 'FAILED' : 'SKIPPED';
      const skipMsg = totalReceived === 0
        ? 'Upstream provider returned 0 records (existing valid prices preserved)'
        : `Upstream returned ${totalReceived} records but 0 valid prices (${totalSkippedInvalid} skipped, ${totalFailed} DB errors)`;
      if (logId) {
        await dbQuery(`
          UPDATE market_sync_logs
          SET status = $1, completed_at = NOW(), error_message = $2,
              records_received = $3, records_inserted = 0, records_updated = 0, records_failed = $4,
              records_skipped = $5, api_status_code = $6, db_status = $7, retry_count = $8, retry_details = $9::jsonb,
              next_scheduled_at = $10, duration_ms = $11, next_offset = $12
          WHERE id = $13
        `, [
          totalFailed > 0 ? 'FAILED' : 'SKIPPED',
          skipMsg, totalReceived, totalFailed, totalSkippedInvalid, apiStatusCode, dbStatus,
          retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs,
          (resumedFromOffset && !totalFailed) ? 0 : startOffset, logId
        ]).catch(() => {});
      }
      return {
        success: false,
        error: skipMsg,
        logId,
        triggerSource,
        scheduledAt,
        executedAt,
        nextScheduledAt,
        apiStatusCode,
        dbStatus,
        received: totalReceived,
        inserted: 0,
        updated: 0,
        processed: 0,
        failed: totalFailed,
        skipped: totalSkippedInvalid,
        skippedInvalid: totalSkippedInvalid,
        pagesProcessed,
        totalAvailable,
        startOffset,
        nextOffset: 0,
        resumedFromOffset,
        retryCount,
        retryDetails,
        durationMs
      };
    }

    if (pageFailed || totalFailed > 0) {
      dbStatus = totalProcessed > 0 ? 'PARTIAL' : 'FAILED';
      const errMsg = `${totalFailed} records failed to upsert into database`;
      if (logId) {
        await dbQuery(`
          UPDATE market_sync_logs
          SET status = 'FAILED', completed_at = NOW(), error_message = $1,
              records_received = $2, records_inserted = $3, records_updated = $4, records_failed = $5,
              records_skipped = $6, api_status_code = $7, db_status = $8, retry_count = $9, retry_details = $10::jsonb,
              next_scheduled_at = $11, duration_ms = $12, next_offset = $13
          WHERE id = $14
        `, [
          errMsg, totalReceived, totalInserted, totalUpdated, totalFailed, totalSkippedInvalid,
          apiStatusCode, dbStatus, retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, offset, logId
        ]).catch(() => {});
      }
      return {
        success: false,
        error: errMsg,
        logId,
        triggerSource,
        scheduledAt,
        executedAt,
        nextScheduledAt,
        apiStatusCode,
        dbStatus,
        received: totalReceived,
        inserted: totalInserted,
        updated: totalUpdated,
        processed: totalProcessed,
        failed: totalFailed,
        skipped: totalSkippedInvalid,
        skippedInvalid: totalSkippedInvalid,
        pagesProcessed,
        totalAvailable,
        startOffset,
        nextOffset: offset,
        resumedFromOffset,
        retryCount,
        retryDetails,
        durationMs
      };
    }

    dbStatus = dryRun ? 'DRY_RUN' : 'SUCCESS';
    const noteMsg = stoppedAtSoftDeadline
      ? `Partial pages saved within serverless budget (${pagesProcessed} page(s)); next run resumes at offset=${savedNextOffset}`
      : (savedNextOffset > 0
        ? `Page batch limit reached (${pagesProcessed} page(s), ${totalReceived} records${totalAvailable !== null ? ` of ${totalAvailable}` : ''}); next run resumes at offset=${savedNextOffset}`
        : (resumedFromOffset > 0 ? `Resumed cleanly from offset=${resumedFromOffset} (${pagesProcessed} page(s))` : null));

    if (logId && !dryRun) {
      await dbQuery(`
        UPDATE market_sync_logs
        SET status = 'SUCCESS', completed_at = NOW(),
            error_message = $1,
            records_received = $2, records_inserted = $3, records_updated = $4, records_failed = 0,
            records_skipped = $5, api_status_code = $6, db_status = 'SUCCESS', retry_count = $7, retry_details = $8::jsonb,
            next_scheduled_at = $9, duration_ms = $10, next_offset = $11
        WHERE id = $12
      `, [
        noteMsg,
        totalReceived, totalInserted, totalUpdated, totalSkippedInvalid,
        apiStatusCode, retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, savedNextOffset, logId
      ]);
    }

    console.log(`✅ Mandi Sync Completed [${triggerSource}]: Pages ${pagesProcessed} | Received ${totalReceived}${totalAvailable !== null ? `/${totalAvailable}` : ''} | Inserted ${totalInserted} | Updated ${totalUpdated} | Skipped ${totalSkippedInvalid} | NextOffset ${savedNextOffset} | Retries ${retryCount} | ${durationMs}ms`);

    const enoughBudgetForAlerts = !softDeadlineMs || (!stoppedAtSoftDeadline && (softDeadlineMs - (Date.now() - runStartMs)) > 3500);
    if (!dryRun && !opts.skipAlertEvaluation && enoughBudgetForAlerts) {
      await evaluateFarmerPriceTargetsAfterSync().catch((e) => {
        console.warn('⚠️ Post-sync price target evaluation warning:', e.message);
      });
    }
    if (!dryRun) {
      for (const listener of syncCompleteListeners) {
        try {
          listener();
        } catch (e) {
          console.warn('Mandi sync listener warning:', e.message);
        }
      }
    }

    return {
      success: true,
      logId,
      dryRun,
      triggerSource,
      scheduledAt,
      executedAt,
      nextScheduledAt,
      apiStatusCode,
      dbStatus,
      received: totalReceived,
      inserted: totalInserted,
      updated: totalUpdated,
      processed: totalProcessed,
      failed: 0,
      skipped: totalSkippedInvalid,
      skippedInvalid: totalSkippedInvalid,
      pagesProcessed,
      totalAvailable,
      startOffset,
      nextOffset: savedNextOffset,
      resumedFromOffset,
      stoppedAtSoftDeadline,
      retryCount,
      retryDetails,
      durationMs
    };
  } catch (apiError) {
    const durationMs = Date.now() - runStartMs;
    const executedAt = new Date().toISOString();
    const rawMsg = apiError?.message || 'Mandi sync failed';
    const safeMsg = rawMsg
      .replace(/api[-_]?key=[^&\s]+/gi, 'api-key=[MASKED]')
      .replace(/[a-zA-Z0-9]{30,}/g, '[MASKED]');
    if (!apiStatusCode && apiError?.apiStatusCode) apiStatusCode = apiError.apiStatusCode;
    if (Array.isArray(apiError?.retryDetails) && retryDetails.length === 0) {
      retryCount = apiError.retryDetails.length;
    } else {
      retryCount = retryDetails.length;
    }
    if (dbStatus === 'PENDING' || dbStatus === 'RUNNING') {
      dbStatus = totalProcessed > 0 ? 'PARTIAL' : (apiError?.code?.startsWith?.('2') || apiError?.code?.startsWith?.('4') || apiError?.code === 'ECONNREFUSED' ? 'FAILED' : 'SKIPPED');
    }
    console.error('❌ Mandi Sync Error:', safeMsg);

    if (logId && !dryRun) {
      await dbQuery(`
        UPDATE market_sync_logs
        SET status = 'FAILED', completed_at = NOW(), error_message = $1,
            records_received = $2, records_inserted = $3, records_updated = $4, records_failed = $5,
            records_skipped = $6, api_status_code = $7, db_status = $8, retry_count = $9, retry_details = $10::jsonb,
            next_scheduled_at = $11, duration_ms = $12, next_offset = $13
        WHERE id = $14
      `, [
        safeMsg, totalReceived, totalInserted, totalUpdated, totalFailed, totalSkippedInvalid,
        apiStatusCode, dbStatus, retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, offset, logId
      ]).catch((logErr) => {
        console.warn('Could not update failed sync log:', logErr.message);
      });
    }

    return {
      success: false,
      error: safeMsg,
      logId,
      triggerSource,
      scheduledAt,
      executedAt,
      nextScheduledAt,
      apiStatusCode,
      dbStatus,
      received: totalReceived,
      inserted: totalInserted,
      updated: totalUpdated,
      processed: totalProcessed,
      failed: totalFailed,
      skipped: totalSkippedInvalid,
      skippedInvalid: totalSkippedInvalid,
      pagesProcessed,
      totalAvailable,
      startOffset,
      nextOffset: offset,
      resumedFromOffset,
      retryCount,
      retryDetails,
      durationMs
    };
  } finally {
    isSyncInProgress = false;
  }
}

/**
 * Ensure database mandi prices are synced up to today's IST date in local persistent environments.
 */
async function ensureFreshMandiData(maxRecords = 10000) {
  if (process.env.DISABLE_AUTO_MANDI_SYNC === 'true' || process.env.NODE_ENV === 'test') {
    return { skipped: true, reason: 'auto_sync_disabled_for_test' };
  }
  if (!process.env.DATA_GOV_API_KEY || isSyncInProgress) {
    return { skipped: true, reason: isSyncInProgress ? 'sync_in_progress' : 'missing_api_key' };
  }

  const todayIst = getTodayIstDate();
  if (lastKnownFreshDate && lastKnownFreshDate >= todayIst) {
    return { skipped: true, reason: 'already_fresh_cached', latestDate: lastKnownFreshDate };
  }

  const now = Date.now();
  if (now - lastAutoCheckAt < AUTO_CHECK_COOLDOWN_MS) {
    return { skipped: true, reason: 'cooldown' };
  }
  lastAutoCheckAt = now;

  try {
    const res = await query('SELECT MAX(arrival_date)::text AS max_date FROM market_prices');
    const rawMax = res.rows[0]?.max_date;
    const maxDate = rawMax ? String(rawMax).split('T')[0] : null;

    if (maxDate && maxDate >= todayIst) {
      lastKnownFreshDate = maxDate;
      return { skipped: true, reason: 'up_to_date', latestDate: maxDate };
    }

    console.log(`🔄 Mandi data is behind today IST (${maxDate || 'none'} < ${todayIst}). Running automatic sync...`);
    const result = await syncMandiData({ maxRecords, triggerSource: 'local-startup' });
    if (result && result.success) {
      const afterRes = await query('SELECT MAX(arrival_date)::text AS max_date FROM market_prices');
      const afterMax = afterRes.rows[0]?.max_date ? String(afterRes.rows[0].max_date).split('T')[0] : null;
      if (afterMax && afterMax >= todayIst) {
        lastKnownFreshDate = afterMax;
      }
    }
    return result;
  } catch (err) {
    console.warn('⚠️ Auto mandi freshness check failed:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Evaluate farmers' saved mandi price target rules against latest arrival date prices.
 */
async function evaluateFarmerPriceTargetsAfterSync({ targetFarmerId = null } = {}) {
  if (process.env.ALERTGUARD_DRY_RUN === 'true') {
    return { skipped: true, reason: 'dry_run' };
  }
  const notificationService = require('./notificationService');
  const todayIst = getTodayIstDate();

  const prefSql = targetFarmerId
    ? `SELECT farmer_id, mandi_alerts, mandi_crop_preferences FROM notification_preferences WHERE farmer_id = $1 AND mandi_alerts = TRUE AND jsonb_array_length(COALESCE(mandi_crop_preferences, '[]'::jsonb)) > 0`
    : `SELECT farmer_id, mandi_alerts, mandi_crop_preferences FROM notification_preferences WHERE mandi_alerts = TRUE AND jsonb_array_length(COALESCE(mandi_crop_preferences, '[]'::jsonb)) > 0`;
  const prefRes = await query(prefSql, targetFarmerId ? [targetFarmerId] : []).catch(() => ({ rows: [] }));

  let triggered = 0;
  let suppressed = 0;
  for (const row of (prefRes.rows || [])) {
    const prefs = Array.isArray(row.mandi_crop_preferences) ? row.mandi_crop_preferences : [];
    for (const item of prefs) {
      if (!item || item.enabled === false || !item.crop) continue;
      const cropClean = String(item.crop).trim();
      const targetPrice = item.targetPrice ? Number(item.targetPrice) : 0;
      const pctThreshold = Number(item.pctThreshold) || 10;

      if (Number.isFinite(targetPrice) && targetPrice > 0) {
        const direction = item.direction === 'below' ? 'below' : 'above';
        const mRes = await query(`
          SELECT market, modal_price
          FROM market_prices
          WHERE LOWER(commodity) = LOWER($1) AND arrival_date >= $2::date - INTERVAL '3 days'
          ORDER BY ${direction === 'above' ? 'modal_price DESC' : 'modal_price ASC'}
          LIMIT 1
        `, [cropClean, todayIst]).catch(() => ({ rows: [] }));

        const top = mRes.rows[0];
        if (!top) continue;
        const modal = Number(top.modal_price || 0);
        const isHit = direction === 'above' ? (modal >= targetPrice) : (modal <= targetPrice);
        if (!isHit) continue;

        const pctDiff = Math.round(((modal - targetPrice) / Math.max(targetPrice, 1)) * 100);
        const notifOut = await notificationService.triggerMandiPriceAlert(row.farmer_id, {
          crop: cropClean,
          mandi: top.market || 'APMC Market',
          price: modal,
          change: pctDiff || (direction === 'above' ? 10 : -10),
          previousPrice: targetPrice
        }).catch(() => null);
        if (notifOut && !notifOut.suppressed) triggered++;
        else if (notifOut?.suppressed) suppressed++;
      } else if (Number.isFinite(pctThreshold) && pctThreshold > 0) {
        const pctRes = await query(`
          SELECT arrival_date::text AS dt, ROUND(AVG(modal_price)::numeric, 0)::float AS avg_price, MAX(market) AS sample_market
          FROM market_prices
          WHERE LOWER(commodity) = LOWER($1) AND modal_price > 0
          GROUP BY arrival_date
          ORDER BY arrival_date DESC
          LIMIT 2
        `, [cropClean]).catch(() => ({ rows: [] }));

        if (pctRes.rows.length >= 2) {
          const latest = pctRes.rows[0];
          const prev = pctRes.rows[1];
          const pctChange = Math.round(((latest.avg_price - prev.avg_price) / Math.max(prev.avg_price, 1)) * 100);
          if (Math.abs(pctChange) >= pctThreshold) {
            const notifOut = await notificationService.triggerMandiPriceAlert(row.farmer_id, {
              crop: cropClean,
              mandi: latest.sample_market || 'APMC Market',
              price: latest.avg_price,
              change: pctChange,
              previousPrice: prev.avg_price
            }).catch(() => null);
            if (notifOut && !notifOut.suppressed) triggered++;
            else if (notifOut?.suppressed) suppressed++;
          }
        }
      }
    }
  }

  const alertSql = `
    SELECT a.id, a.farmer_id, a.commodity, a.state, a.market, a.direction, a.target_price
    FROM mandi_price_alerts a
    JOIN notification_preferences np ON np.farmer_id = a.farmer_id AND np.mandi_alerts = TRUE
    WHERE a.is_active = TRUE
      ${targetFarmerId ? 'AND a.farmer_id = $1' : ''}
      AND (a.last_triggered_at IS NULL OR a.last_triggered_at < NOW() - INTERVAL '24 hours')
  `;
  const alertRows = await query(alertSql, targetFarmerId ? [targetFarmerId] : []).catch(() => ({ rows: [] }));

  for (const rule of (alertRows.rows || [])) {
    const dir = rule.direction === 'below' ? 'below' : 'above';
    const whereExtra = [];
    const params = [rule.commodity.trim(), todayIst];
    if (rule.state) {
      whereExtra.push(`LOWER(state) = LOWER($${params.length + 1})`);
      params.push(rule.state.trim());
    }
    if (rule.market) {
      whereExtra.push(`LOWER(market) = LOWER($${params.length + 1})`);
      params.push(rule.market.trim());
    }
    const sql = `
      SELECT market, modal_price
      FROM market_prices
      WHERE LOWER(commodity) = LOWER($1) AND arrival_date >= $2::date - INTERVAL '3 days'
        ${whereExtra.length ? 'AND ' + whereExtra.join(' AND ') : ''}
      ORDER BY ${dir === 'above' ? 'modal_price DESC' : 'modal_price ASC'}
      LIMIT 1
    `;
    const matchRes = await query(sql, params).catch(() => ({ rows: [] }));
    const top = matchRes.rows[0];
    if (!top) continue;
    const modal = Number(top.modal_price || 0);
    const target = Number(rule.target_price || 0);
    if (!target) continue;
    const hit = dir === 'above' ? (modal >= target) : (modal <= target);
    if (!hit) continue;

    const pctDiff = Math.round(((modal - target) / Math.max(target, 1)) * 100);
    const notifOut = await notificationService.triggerMandiPriceAlert(rule.farmer_id, {
      crop: rule.commodity,
      mandi: top.market || rule.market || 'APMC Market',
      price: modal,
      change: pctDiff || (dir === 'above' ? 10 : -10),
      previousPrice: target
    }).catch(() => null);

    await query(
      `UPDATE mandi_price_alerts SET last_triggered_at = NOW(), last_triggered_price = $2, updated_at = NOW() WHERE id = $1`,
      [rule.id, modal]
    ).catch(() => {});
    if (notifOut && !notifOut.suppressed) triggered++;
  }

  if (triggered > 0) {
    console.log(`🔔 Evaluated farmer target rules post-sync: ${triggered} target alert(s) processed.`);
  }
  return { evaluated: (prefRes.rows.length + (alertRows.rows?.length || 0)), triggered, suppressed };
}

// Scheduled daily sync at 06:00 AM IST in persistent server environments only; Vercel uses vercel.json /api/market-prices/sync-cron
if (!process.env.VERCEL && process.env.NODE_ENV !== 'test' && process.env.DISABLE_AUTO_MANDI_SYNC !== 'true') {
  cron.schedule('0 6 * * *', async () => {
    console.log('⏰ Running daily Mandi synchronization cron job (06:00 AM IST)...');
    lastAutoCheckAt = Date.now();
    await syncMandiData({ maxRecords: 10000, triggerSource: 'local-cron' });
  }, { timezone: 'Asia/Kolkata' });
}

module.exports = {
  syncMandiData,
  ensureFreshMandiData,
  evaluateFarmerPriceTargetsAfterSync,
  onSyncComplete,
  getTodayIstDate,
  getTodayIstStartIso,
  getScheduledIstTimestamp,
  getNextDailyIstSchedule,
  resolveSyncTriggerSource,
  parseArrivalDate,
  validateAndNormalizeRecord,
  fetchWithRetry,
  ensureMonitoringColumns,
  acquireSyncLease,
  isTestTargetingProductionDb,
  DEFAULT_BATCH_CHUNK_SIZE
};
