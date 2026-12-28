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
const IST_OFFSET_MS = 330 * 60 * 1000; // UTC+05:30 (Asia/Kolkata has no DST)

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

/**
 * Compute exact UTC ISO timestamp for 06:00:00 AM Asia/Kolkata on a given IST calendar date or next upcoming schedule.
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
  // Custom injected dbQuery in unit tests is isolated from the shared pool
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
  const telemetry = Array.isArray(options.retryDetails) ? options.retryDetails : [];
  let attempt = 0;
  let lastError;
  let lastStatusCode = null;

  while (attempt < maxRetries) {
    attempt++;
    try {
      const axiosOpts = { ...(options.axiosOptions || {}), timeout: options.timeout || 20000 };
      const response = await httpGet(url, axiosOpts);
      lastStatusCode = response?.status ?? 200;

      if (response?.data && response.data.status === 'error') {
        const msg = typeof response.data.message === 'string' ? response.data.message : 'Unknown provider error';
        const providerErr = new Error(`Data.gov.in returned error status: ${msg.slice(0, 200)}`);
        providerErr.apiStatusCode = lastStatusCode;
        throw providerErr;
      }

      return { response, statusCode: lastStatusCode, retryCount: attempt - 1, retryDetails: telemetry };
    } catch (err) {
      lastError = err;
      const status = err.response?.status || err.apiStatusCode || null;
      if (status) lastStatusCode = status;
      const isTransient = !status || status === 429 || (status >= 500 && status <= 599) ||
        err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' ||
        err.code === 'ECONNRESET' || err.code === 'ECONNREFUSED' ||
        err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN';

      if (!isTransient || attempt >= maxRetries) {
        err.apiStatusCode = lastStatusCode;
        err.retryCount = attempt - 1;
        err.retryDetails = telemetry;
        break;
      }

      const backoffMs = Math.min(8000, Math.pow(2, attempt) * backoffBaseMs + Math.floor(Math.random() * Math.min(500, backoffBaseMs)));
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

async function ensureMonitoringColumns(dbQuery) {
  if (monitoringSchemaEnsured) return;
  const statements = [
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS trigger_source VARCHAR(40) DEFAULT 'manual'`,
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ`,
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS api_status_code INTEGER`,
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS db_status VARCHAR(30) DEFAULT 'PENDING'`,
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0`,
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS retry_details JSONB DEFAULT '[]'::jsonb`,
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS next_scheduled_at TIMESTAMPTZ`,
    `ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS duration_ms INTEGER DEFAULT 0`
  ];
  for (const sql of statements) {
    try {
      await dbQuery(sql);
    } catch (_) {
      return;
    }
  }
  monitoringSchemaEnsured = true;
}

/**
 * Synchronize mandi prices from data.gov.in using bounded pagination, distributed duplicate lock, and strict monitoring.
 * @param {number|Object} options
 */
async function syncMandiData(options = 10000) {
  const runStartMs = Date.now();
  const opts = (typeof options === 'object' && options !== null) ? options : {};
  const dbQuery = typeof opts.dbQuery === 'function' ? opts.dbQuery : query;
  const triggerSource = String(opts.triggerSource || (process.env.VERCEL ? 'vercel-cron' : 'manual')).slice(0, 40);
  const scheduledAt = opts.scheduledAt || getScheduledIstTimestamp(new Date(runStartMs));
  const nextScheduledAt = getNextDailyIstSchedule(new Date(runStartMs));
  const dryRun = Boolean(opts.dryRun);
  const isTest = Boolean(opts.isTest || process.env.NODE_ENV === 'test');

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
  let offset = 0;
  let pageNum = 0;
  let pageFailed = false;
  let stoppedAtSoftDeadline = false;
  let dbStatus = 'PENDING';

  try {
    await ensureMonitoringColumns(dbQuery);

    // Release stale orphaned RUNNING rows older than 3 minutes so crashed runs never deadlock future cron runs
    await dbQuery(`
      UPDATE market_sync_logs
      SET status = 'FAILED',
          completed_at = NOW(),
          db_status = COALESCE(NULLIF(db_status, 'PENDING'), 'FAILED'),
          error_message = COALESCE(error_message, 'Previous sync run timed out or terminated unexpectedly')
      WHERE status = 'RUNNING'
        AND completed_at IS NULL
        AND started_at < NOW() - INTERVAL '3 minutes'
    `).catch(() => {});

    // Distributed overlap protection across serverless containers via PostgreSQL active-run lease
    if (!dryRun) {
      const activeRun = await dbQuery(`
        SELECT id, started_at, trigger_source
        FROM market_sync_logs
        WHERE status = 'RUNNING'
          AND completed_at IS NULL
          AND started_at >= NOW() - INTERVAL '3 minutes'
        ORDER BY started_at DESC
        LIMIT 1
      `).catch(() => ({ rows: [] }));

      if (activeRun.rows && activeRun.rows.length > 0) {
        console.warn(`⚠️ Active mandi sync lock held by run ${activeRun.rows[0].id} (${activeRun.rows[0].trigger_source || 'unknown'}). Skipping overlapping run.`);
        return {
          success: false,
          skipped: true,
          duplicatePrevented: true,
          error: 'Synchronization already in progress.',
          activeRunId: activeRun.rows[0].id,
          triggerSource,
          scheduledAt,
          nextScheduledAt,
          dbStatus: 'SKIPPED'
        };
      }

      console.log(`🌾 Starting Mandi Data Sync [${triggerSource}] (maxRecords: ${maxRecords}, pageSize: ${pageSize}, maxPages: ${maxPages})...`);

      const logRes = await dbQuery(`
        INSERT INTO market_sync_logs (
          status, started_at, trigger_source, scheduled_at, db_status, next_scheduled_at
        )
        VALUES ('RUNNING', NOW(), $1, $2, 'RUNNING', $3)
        RETURNING id
      `, [triggerSource, scheduledAt, nextScheduledAt]).catch((e) => {
        console.warn('Could not create sync log:', e.message);
        return { rows: [] };
      });
      logId = logRes.rows?.[0]?.id || null;
    }

    while (offset < maxRecords && pageNum < maxPages) {
      if (softDeadlineMs && (Date.now() - runStartMs) >= softDeadlineMs && totalProcessed > 0) {
        stoppedAtSoftDeadline = true;
        console.warn(`⏳ Stopping Mandi sync cleanly at soft deadline (${Date.now() - runStartMs}ms) with ${totalProcessed} saved records.`);
        break;
      }

      pageNum++;
      const currentLimit = Math.min(pageSize, maxRecords - offset);
      const url = `${DATA_GOV_URL}?api-key=${apiKey}&format=json&limit=${currentLimit}&offset=${offset}`;

      const fetchRes = await fetchWithRetry(url, {
        httpGet: opts.httpGet,
        backoffBaseMs: opts.backoffBaseMs,
        timeout: opts.timeout,
        retryDetails
      });

      apiStatusCode = fetchRes.statusCode;
      retryCount = retryDetails.length;
      const records = fetchRes.response?.data?.records || [];

      if (!Array.isArray(records) || records.length === 0) {
        console.log(`ℹ️ No more records returned at offset ${offset} (page ${pageNum}). Ending pagination.`);
        break;
      }

      totalReceived += records.length;
      offset += records.length;
      console.log(`📦 Page ${pageNum}: Received ${records.length} records (cumulative: ${totalReceived}).`);

      if (dryRun) {
        for (const item of records) {
          if (validateAndNormalizeRecord(item)) totalProcessed++;
          else totalSkippedInvalid++;
        }
        if (records.length < currentLimit) break;
        continue;
      }

      // Batch upsert valid records in chunks of 50 (invalid/0-price rows are skipped to protect existing prices)
      const CHUNK_SIZE = 50;
      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE);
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
          if (chunkSeen.has(dedupeKey)) continue;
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
            dbStatus = 'FAILED';
            if (totalProcessed === 0) {
              throw batchErr;
            }
          }
        }
      }

      if (records.length < currentLimit) {
        break;
      }
    }

    const durationMs = Date.now() - runStartMs;
    const executedAt = new Date().toISOString();

    if (totalReceived === 0 || totalProcessed === 0) {
      dbStatus = totalFailed > 0 ? 'FAILED' : 'SKIPPED';
      const skipMsg = totalReceived === 0
        ? 'Upstream provider returned 0 records (existing valid prices preserved)'
        : `Upstream returned ${totalReceived} records but 0 valid prices (${totalSkippedInvalid} invalid, ${totalFailed} DB errors)`;
      if (logId) {
        await dbQuery(`
          UPDATE market_sync_logs
          SET status = $1, completed_at = NOW(), error_message = $2,
              records_received = $3, records_inserted = 0, records_updated = 0, records_failed = $4,
              api_status_code = $5, db_status = $6, retry_count = $7, retry_details = $8::jsonb,
              next_scheduled_at = $9, duration_ms = $10
          WHERE id = $11
        `, [
          totalFailed > 0 ? 'FAILED' : 'SKIPPED',
          skipMsg, totalReceived, totalFailed, apiStatusCode, dbStatus,
          retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, logId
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
        skippedInvalid: totalSkippedInvalid,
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
              api_status_code = $6, db_status = $7, retry_count = $8, retry_details = $9::jsonb,
              next_scheduled_at = $10, duration_ms = $11
          WHERE id = $12
        `, [
          errMsg, totalReceived, totalInserted, totalUpdated, totalFailed,
          apiStatusCode, dbStatus, retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, logId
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
        skippedInvalid: totalSkippedInvalid,
        retryCount,
        retryDetails,
        durationMs
      };
    }

    dbStatus = dryRun ? 'DRY_RUN' : 'SUCCESS';
    if (logId && !dryRun) {
      await dbQuery(`
        UPDATE market_sync_logs
        SET status = 'SUCCESS', completed_at = NOW(),
            error_message = $1,
            records_received = $2, records_inserted = $3, records_updated = $4, records_failed = 0,
            api_status_code = $5, db_status = 'SUCCESS', retry_count = $6, retry_details = $7::jsonb,
            next_scheduled_at = $8, duration_ms = $9
        WHERE id = $10
      `, [
        stoppedAtSoftDeadline ? 'Partial pages saved within serverless time budget' : null,
        totalReceived, totalInserted, totalUpdated,
        apiStatusCode, retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, logId
      ]);
    }

    console.log(`✅ Mandi Sync Completed [${triggerSource}]: Received ${totalReceived} | Inserted ${totalInserted} | Updated ${totalUpdated} | SkippedInvalid ${totalSkippedInvalid} | Retries ${retryCount}`);
    if (!dryRun && !opts.skipAlertEvaluation) {
      await evaluateFarmerPriceTargetsAfterSync().catch((e) => {
        console.warn('⚠️ Post-sync price target evaluation warning:', e.message);
      });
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
      skippedInvalid: totalSkippedInvalid,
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
            api_status_code = $6, db_status = $7, retry_count = $8, retry_details = $9::jsonb,
            next_scheduled_at = $10, duration_ms = $11
        WHERE id = $12
      `, [
        safeMsg, totalReceived, totalInserted, totalUpdated, totalFailed,
        apiStatusCode, dbStatus, retryCount, JSON.stringify(retryDetails), nextScheduledAt, durationMs, logId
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
      skippedInvalid: totalSkippedInvalid,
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
  getScheduledIstTimestamp,
  getNextDailyIstSchedule,
  parseArrivalDate,
  validateAndNormalizeRecord,
  fetchWithRetry,
  isTestTargetingProductionDb
};
