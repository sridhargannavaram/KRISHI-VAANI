const assert = require('assert');
const fs = require('fs');
const path = require('path');

const {
  syncMandiData,
  getTodayIstDate,
  getScheduledIstTimestamp,
  getNextDailyIstSchedule,
  resolveSyncTriggerSource,
  parseArrivalDate,
  validateAndNormalizeRecord,
  isTestTargetingProductionDb,
  DEFAULT_BATCH_CHUNK_SIZE
} = require('../backend/services/mandiSyncService');

async function runTests() {
  const results = [];

  // 1. ParseArrivalDate & Zero/Invalid Price Guard
  assert.strictEqual(parseArrivalDate('28/12/2026'), '2026-12-28');
  assert.strictEqual(parseArrivalDate('2026-12-28'), '2026-12-28');
  assert.strictEqual(parseArrivalDate(''), null);
  assert.strictEqual(parseArrivalDate('31/02/2026'), null);
  assert.strictEqual(parseArrivalDate('invalid-date'), null);

  assert.strictEqual(validateAndNormalizeRecord({
    state: 'Karnataka', district: 'Bengaluru', market: 'KR Market',
    commodity: 'Tomato', arrival_date: '28/12/2026',
    min_price: '0', max_price: '0', modal_price: '0'
  }), null, 'Zero-price records must be rejected');

  assert.strictEqual(validateAndNormalizeRecord({
    state: 'Karnataka', district: 'Bengaluru', market: 'KR Market',
    commodity: 'Tomato', arrival_date: '',
    min_price: '1000', max_price: '1500', modal_price: '1200'
  }), null, 'Missing arrival_date must be rejected');

  const validNorm = validateAndNormalizeRecord({
    state: 'Karnataka', district: 'Bengaluru', market: 'KR Market',
    commodity: 'Tomato', arrival_date: '28/12/2026',
    min_price: '1000', max_price: '1500', modal_price: '0'
  });
  assert.strictEqual(validNorm.modalPrice, 1250);
  results.push({ test: 'record_validation_and_zero_price_guard', pass: true });

  // 2. Test-job isolation guard
  assert.strictEqual(isTestTargetingProductionDb({
    isTest: true,
    databaseUrl: 'postgresql://prod',
    testDatabaseUrl: 'postgresql://test'
  }), true);
  assert.strictEqual(isTestTargetingProductionDb({
    isTest: true,
    allowTestDbWrite: true,
    databaseUrl: 'postgresql://prod',
    testDatabaseUrl: ''
  }), true);
  assert.strictEqual(isTestTargetingProductionDb({
    isTest: true,
    allowTestDbWrite: true,
    databaseUrl: 'postgresql://test',
    testDatabaseUrl: 'postgresql://test'
  }), false);
  const blockedRes = await syncMandiData({ isTest: true, maxRecords: 5 });
  assert.strictEqual(blockedRes.blocked, true);
  assert.strictEqual(blockedRes.dbStatus, 'BLOCKED');
  results.push({ test: 'test_job_cannot_modify_production_db', pass: true });

  // 3. Verified Request Header Trigger Source Attribution (Never mislabel manual calls as vercel-cron)
  assert.strictEqual(resolveSyncTriggerSource({ headers: { 'user-agent': 'vercel-cron/1.0' } }), 'vercel-cron');
  assert.strictEqual(resolveSyncTriggerSource({ headers: { 'user-agent': 'axios/1.6.0' } }), 'manual-cron-secret');
  assert.strictEqual(resolveSyncTriggerSource({ headers: { 'user-agent': 'curl/8.4.0' } }), 'manual-cron-secret');
  assert.strictEqual(resolveSyncTriggerSource({ headers: {} }), 'manual-cron-secret');
  results.push({ test: 'trigger_source_header_attribution', pass: true });

  // 4. IST Schedule Timing (06:00 AM Asia/Kolkata = 00:30 UTC daily)
  const before6AmUtc = new Date('2026-12-28T00:15:00.000Z');
  const after6AmUtc = new Date('2026-12-28T01:00:00.000Z');
  assert.strictEqual(getTodayIstDate(before6AmUtc), '2026-12-28');
  assert.strictEqual(getScheduledIstTimestamp(before6AmUtc), '2026-12-28T00:30:00.000Z');
  assert.strictEqual(getNextDailyIstSchedule(before6AmUtc), '2026-12-28T00:30:00.000Z');
  assert.strictEqual(getNextDailyIstSchedule(after6AmUtc), '2026-12-29T00:30:00.000Z');

  const vercelJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
  const mandiCron = (vercelJson.crons || []).find(c => c.path === '/api/market-prices/sync-cron');
  assert(mandiCron, 'vercel.json missing /api/market-prices/sync-cron cron entry');
  assert.strictEqual(mandiCron.schedule, '30 0 * * *', 'Mandi cron must run at 30 0 * * * (06:00 AM IST)');
  results.push({ test: 'vercel_schedule_0600_ist', pass: true, schedule: mandiCron.schedule });

  // Helper mock DB with atomic CTE lease + resume checkpoint + upsert counter
  function makeMockDb({ failUpsert = false, activeLock = false, initialResumeOffset = 0 } = {}) {
    const logs = [];
    let resumeCheckpoint = initialResumeOffset;
    let upsertedPrices = 0;
    let upsertBatchQueries = 0;
    let leaseQueries = 0;

    const dbQuery = async (sql, params = []) => {
      const s = String(sql).trim();
      if (s.includes('information_schema.columns')) {
        return {
          rows: [
            'trigger_source', 'scheduled_at', 'api_status_code', 'db_status',
            'retry_count', 'retry_details', 'next_scheduled_at', 'duration_ms',
            'next_offset', 'records_skipped'
          ].map(c => ({ column_name: c }))
        };
      }
      if (s.startsWith('ALTER TABLE')) {
        throw new Error('Unexpected ALTER TABLE when all monitoring columns already exist');
      }
      if (s.includes('WITH expired AS') && s.includes('AS resume_offset')) {
        leaseQueries++;
        if (activeLock) {
          return { rows: [{ new_id: null, active_id: 'existing-run-1', active_source: 'vercel-cron', resume_offset: resumeCheckpoint }] };
        }
        const row = { id: `log-${logs.length + 1}`, trigger_source: params[0], status: 'RUNNING', params };
        logs.push(row);
        return { rows: [{ new_id: row.id, active_id: null, active_source: null, resume_offset: resumeCheckpoint }] };
      }
      if (s.startsWith('UPDATE market_sync_logs')) {
        const target = logs.find(l => l.id === params[params.length - 1]);
        if (target) {
          target.finalParams = params;
          target.status = s.includes("status = 'SUCCESS'") ? 'SUCCESS' : (s.includes("status = 'FAILED'") ? 'FAILED' : params[0]);
          if (s.includes('next_offset =')) {
            resumeCheckpoint = Number(params[params.length - 2] || 0);
            target.next_offset = resumeCheckpoint;
          }
        }
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('INSERT INTO market_prices')) {
        if (failUpsert) {
          const e = new Error('Simulated PostgreSQL relation/connection failure');
          e.code = 'ECONNREFUSED';
          throw e;
        }
        upsertBatchQueries++;
        const rowCount = s.split('VALUES ')[1].split('ST_MakePoint').length - 1;
        upsertedPrices += rowCount;
        const rows = Array.from({ length: rowCount }, (_, idx) => ({ inserted: idx % 2 === 0 }));
        return { rows };
      }
      return { rows: [] };
    };
    return {
      dbQuery,
      logs,
      getUpsertedPrices: () => upsertedPrices,
      getUpsertBatchQueries: () => upsertBatchQueries,
      getLeaseQueries: () => leaseQueries,
      getResumeCheckpoint: () => resumeCheckpoint
    };
  }

  // 5. Realistic Larger Dataset (2,500 records = 5 pages x 500) + 250-row chunking + pipelined prefetch
  assert.strictEqual(DEFAULT_BATCH_CHUNK_SIZE, 250);
  const largeDb = makeMockDb();
  const seenOffsets = [];
  const makePageRecords = (offset, count) => Array.from({ length: count }, (_, idx) => ({
    state: 'Karnataka',
    district: 'Bengaluru',
    market: `Market-${offset + idx}`,
    commodity: 'Tomato',
    variety: 'Hybrid',
    grade: 'FAQ',
    arrival_date: '28/12/2026',
    min_price: '1200',
    max_price: '1800',
    modal_price: '1500'
  }));
  const largeRes = await syncMandiData({
    maxRecords: 2500,
    pageSize: 500,
    apiKey: 'mock-key-only',
    triggerSource: 'perf-2500-test',
    skipAlertEvaluation: true,
    dbQuery: largeDb.dbQuery,
    httpGet: async (url) => {
      const m = url.match(/offset=(\d+)/);
      const off = m ? parseInt(m[1], 10) : 0;
      seenOffsets.push(off);
      await new Promise(r => setTimeout(r, 15));
      return { status: 200, data: { records: makePageRecords(off, 500) } };
    }
  });
  assert.strictEqual(largeRes.success, true);
  assert.strictEqual(largeRes.received, 2500);
  assert.strictEqual(largeRes.processed, 2500);
  assert.strictEqual(largeRes.inserted + largeRes.updated, 2500);
  assert.strictEqual(largeDb.getUpsertBatchQueries(), 10, '2,500 rows with CHUNK_SIZE=250 must execute 10 DB queries (vs 50 previously)');
  assert.strictEqual(largeDb.getLeaseQueries(), 1, 'Lease acquisition + expire + resume lookup must execute in 1 atomic CTE query');
  assert.deepStrictEqual(seenOffsets, [0, 500, 1000, 1500, 2000]);
  results.push({ test: 'realistic_2500_dataset_batched_pipeline', pass: true, received: largeRes.received, batchQueries: largeDb.getUpsertBatchQueries(), leaseQueries: largeDb.getLeaseQueries() });

  // 6. Deadline Checkpoint & Resumable Sync across Runs (3,500 total upstream rows -> pauses cleanly at softDeadline -> resumes with 0 lost rows)
  const resumeDb = makeMockDb();
  const run1Offsets = [];
  const partialRun = await syncMandiData({
    maxRecords: 3500,
    pageSize: 500,
    softDeadlineMs: 45,
    apiKey: 'mock-key-only',
    triggerSource: 'resume-run-1',
    skipAlertEvaluation: true,
    dbQuery: resumeDb.dbQuery,
    httpGet: async (url) => {
      const m = url.match(/offset=(\d+)/);
      const off = m ? parseInt(m[1], 10) : 0;
      run1Offsets.push(off);
      await new Promise(r => setTimeout(r, 30));
      return { status: 200, data: { records: off < 3500 ? makePageRecords(off, 500) : [] } };
    }
  });
  assert.strictEqual(partialRun.success, true);
  assert.strictEqual(partialRun.stoppedAtSoftDeadline, true);
  assert(partialRun.nextOffset > 0 && partialRun.nextOffset < 3500, `Expected checkpoint nextOffset in (0, 3500), got ${partialRun.nextOffset}`);

  const run2Offsets = [];
  const resumedRun = await syncMandiData({
    maxRecords: 3500,
    pageSize: 500,
    apiKey: 'mock-key-only',
    triggerSource: 'resume-run-2',
    skipAlertEvaluation: true,
    dbQuery: resumeDb.dbQuery,
    httpGet: async (url) => {
      const m = url.match(/offset=(\d+)/);
      const off = m ? parseInt(m[1], 10) : 0;
      run2Offsets.push(off);
      const rem = Math.max(0, Math.min(500, 3500 - off));
      return { status: 200, data: { records: rem > 0 ? makePageRecords(off, rem) : [] } };
    }
  });
  assert.strictEqual(resumedRun.success, true);
  assert.strictEqual(resumedRun.resumedFromOffset, partialRun.nextOffset);
  assert.strictEqual(resumedRun.nextOffset, 0, 'Final resume run must reset checkpoint nextOffset to 0');
  assert.strictEqual(partialRun.processed + resumedRun.processed, 3500, 'Total processed across pause+resume must equal full 3,500 records');
  results.push({ test: 'deadline_checkpoint_and_lossless_resume', pass: true, pausedAtOffset: partialRun.nextOffset, run1Saved: partialRun.processed, run2Saved: resumedRun.processed });

  // 7. Retry Handling (503 -> 503 -> 200) + Skipped tracking
  let retryAttempt = 0;
  const retryDb = makeMockDb();
  const retryRes = await syncMandiData({
    maxRecords: 2,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-retry-test',
    backoffBaseMs: 5,
    skipAlertEvaluation: true,
    dbQuery: retryDb.dbQuery,
    httpGet: async () => {
      retryAttempt++;
      if (retryAttempt <= 2) {
        const err = new Error('Upstream 503 Service Unavailable');
        err.response = { status: 503 };
        throw err;
      }
      return {
        status: 200,
        data: {
          records: [
            { state: 'Karnataka', district: 'Bengaluru', market: 'KR Market', commodity: 'Tomato', variety: 'Local', grade: 'FAQ', arrival_date: '28/12/2026', min_price: '1200', max_price: '1800', modal_price: '1500' },
            { state: 'Karnataka', district: 'Mysuru', market: 'Mysuru', commodity: 'Onion', variety: 'Red', grade: 'FAQ', arrival_date: '28/12/2026', min_price: '1500', max_price: '2100', modal_price: '1800' },
            { state: 'Karnataka', district: 'Mysuru', market: 'Mysuru', commodity: 'Potato', variety: 'Other', grade: 'FAQ', arrival_date: '28/12/2026', min_price: '0', max_price: '0', modal_price: '0' }
          ]
        }
      };
    }
  });
  assert.strictEqual(retryRes.success, true);
  assert.strictEqual(retryRes.retryCount, 2);
  assert.strictEqual(retryRes.inserted, 1);
  assert.strictEqual(retryRes.updated, 1);
  assert.strictEqual(retryRes.skipped, 1);
  results.push({ test: 'retry_backoff_and_accurate_counts', pass: true, retries: retryRes.retryCount, inserted: retryRes.inserted, updated: retryRes.updated, skipped: retryRes.skipped });

  // 8. API Failure (401 -> no retry, preserves DB) & Empty [] Response
  let failCalls = 0;
  const apiFailDb = makeMockDb();
  const apiFailRes = await syncMandiData({
    maxRecords: 10,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-api-fail-test',
    backoffBaseMs: 5,
    skipAlertEvaluation: true,
    dbQuery: apiFailDb.dbQuery,
    httpGet: async () => {
      failCalls++;
      const err = new Error('Unauthorized API key');
      err.response = { status: 401 };
      throw err;
    }
  });
  assert.strictEqual(apiFailRes.success, false);
  assert.strictEqual(failCalls, 1);
  assert.strictEqual(apiFailDb.getUpsertedPrices(), 0);
  assert.strictEqual(apiFailDb.logs[0].status, 'FAILED');

  const emptyDb = makeMockDb();
  const emptyRes = await syncMandiData({
    maxRecords: 10,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-empty-test',
    skipAlertEvaluation: true,
    dbQuery: emptyDb.dbQuery,
    httpGet: async () => ({ status: 200, data: { records: [] } })
  });
  assert.strictEqual(emptyRes.success, false);
  assert.strictEqual(emptyRes.dbStatus, 'SKIPPED');
  assert.strictEqual(emptyDb.getUpsertedPrices(), 0);
  results.push({ test: 'api_and_empty_failures_preserve_valid_prices', pass: true });

  // 9. Database Failure & Duplicate Execution Locks
  const brokenDb = makeMockDb({ failUpsert: true });
  const dbFailRes = await syncMandiData({
    maxRecords: 5,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-db-fail-test',
    skipAlertEvaluation: true,
    dbQuery: brokenDb.dbQuery,
    httpGet: async () => ({ status: 200, data: { records: makePageRecords(0, 1) } })
  });
  assert.strictEqual(dbFailRes.success, false);
  assert.strictEqual(dbFailRes.dbStatus, 'FAILED');
  assert.strictEqual(brokenDb.logs[0].status, 'FAILED');

  const lockDb = makeMockDb({ activeLock: true });
  const dupDbRes = await syncMandiData({
    maxRecords: 5,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-dup-lock-test',
    dbQuery: lockDb.dbQuery,
    httpGet: async () => ({ status: 200, data: { records: [] } })
  });
  assert.strictEqual(dupDbRes.duplicatePrevented, true);

  const slowDb = makeMockDb();
  const [firstRun, secondConcurrentRun] = await Promise.all([
    syncMandiData({
      maxRecords: 1,
      apiKey: 'mock-key-only',
      triggerSource: 'unit-concurrent-1',
      skipAlertEvaluation: true,
      dbQuery: slowDb.dbQuery,
      httpGet: async () => {
        await new Promise(r => setTimeout(r, 80));
        return { status: 200, data: { records: makePageRecords(0, 1) } };
      }
    }),
    syncMandiData({
      maxRecords: 1,
      apiKey: 'mock-key-only',
      triggerSource: 'unit-concurrent-2',
      skipAlertEvaluation: true,
      dbQuery: slowDb.dbQuery,
      httpGet: async () => ({ status: 200, data: { records: [] } })
    })
  ]);
  assert.strictEqual(firstRun.success, true);
  assert.strictEqual(secondConcurrentRun.duplicatePrevented, true);
  results.push({ test: 'db_failure_and_duplicate_locks', pass: true });

  // 10. >2,500 Records Multi-Run Checkpoint (total=3200): limit=2500 preserves nextOffset=2500, Run 2 finishes 700 rows & resets to 0, Run 3 starts at 0
  const multiRunDb = makeMockDb();
  const r1 = await syncMandiData({
    maxRecords: 2500,
    pageSize: 500,
    apiKey: 'mock-key-only',
    triggerSource: 'multi-run-1',
    skipAlertEvaluation: true,
    dbQuery: multiRunDb.dbQuery,
    httpGet: async (url) => {
      const m = url.match(/offset=(\d+)/);
      const off = m ? parseInt(m[1], 10) : 0;
      const rem = Math.max(0, Math.min(500, 3200 - off));
      return { status: 200, data: { total: 3200, records: makePageRecords(off, rem) } };
    }
  });
  assert.strictEqual(r1.success, true);
  assert.strictEqual(r1.received, 2500);
  assert.strictEqual(r1.pagesProcessed, 5);
  assert.strictEqual(r1.totalAvailable, 3200);
  assert.strictEqual(r1.nextOffset, 2500, 'When limit=2500 hits before total=3200 without soft-deadline stop, nextOffset must persist as 2500');

  const r2 = await syncMandiData({
    maxRecords: 2500,
    pageSize: 500,
    apiKey: 'mock-key-only',
    triggerSource: 'multi-run-2',
    skipAlertEvaluation: true,
    dbQuery: multiRunDb.dbQuery,
    httpGet: async (url) => {
      const m = url.match(/offset=(\d+)/);
      const off = m ? parseInt(m[1], 10) : 0;
      const rem = Math.max(0, Math.min(500, 3200 - off));
      return { status: 200, data: { total: 3200, records: makePageRecords(off, rem) } };
    }
  });
  assert.strictEqual(r2.success, true);
  assert.strictEqual(r2.resumedFromOffset, 2500);
  assert.strictEqual(r2.received, 700);
  assert.strictEqual(r2.pagesProcessed, 2);
  assert.strictEqual(r2.nextOffset, 0, 'Run 2 hitting totalAvailable=3200 must reset nextOffset to 0');

  const r3Offsets = [];
  const r3 = await syncMandiData({
    maxRecords: 2500,
    pageSize: 500,
    apiKey: 'mock-key-only',
    triggerSource: 'multi-run-3',
    skipAlertEvaluation: true,
    dbQuery: multiRunDb.dbQuery,
    httpGet: async (url) => {
      const m = url.match(/offset=(\d+)/);
      const off = m ? parseInt(m[1], 10) : 0;
      r3Offsets.push(off);
      const rem = Math.max(0, Math.min(500, 3200 - off));
      return { status: 200, data: { total: 3200, records: makePageRecords(off, rem) } };
    }
  });
  assert.strictEqual(r3.success, true);
  assert.strictEqual(r3.resumedFromOffset, 0);
  assert.strictEqual(r3Offsets[0], 0, '3rd same-day run must start fresh at offset 0');
  results.push({ test: 'multi_run_3200_checkpoint_and_reset', pass: true, r1Next: r1.nextOffset, r2Next: r2.nextOffset, r3Start: r3.startOffset });

  // 11. Exact-boundary empty continuation after checkpoint resume resets cleanly
  const boundaryDb = makeMockDb({ initialResumeOffset: 2500 });
  const boundaryRes = await syncMandiData({
    maxRecords: 2500,
    pageSize: 500,
    apiKey: 'mock-key-only',
    triggerSource: 'boundary-resume',
    skipAlertEvaluation: true,
    dbQuery: boundaryDb.dbQuery,
    httpGet: async () => ({ status: 200, data: { records: [] } })
  });
  assert.strictEqual(boundaryRes.success, true);
  assert.strictEqual(boundaryRes.resumedEndReached, true);
  assert.strictEqual(boundaryRes.nextOffset, 0);
  results.push({ test: 'exact_boundary_resume_empty_reset', pass: true });

  // 12. 429 rate-limit retry recovery & hardDeadlineMs cutoff
  let rateCalls = 0;
  const rateDb = makeMockDb();
  const rateRes = await syncMandiData({
    maxRecords: 10,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-429-test',
    backoffBaseMs: 5,
    skipAlertEvaluation: true,
    dbQuery: rateDb.dbQuery,
    httpGet: async () => {
      rateCalls++;
      if (rateCalls === 1) {
        const err = new Error('Too Many Requests');
        err.response = { status: 429 };
        throw err;
      }
      return { status: 200, data: { total: 2, records: makePageRecords(0, 2) } };
    }
  });
  assert.strictEqual(rateRes.success, true);
  assert.strictEqual(rateRes.retryCount, 1);

  let deadlineCalls = 0;
  const deadlineDb = makeMockDb();
  const deadlineRes = await syncMandiData({
    maxRecords: 10,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-deadline-test',
    backoffBaseMs: 250,
    hardDeadlineMs: 120,
    skipAlertEvaluation: true,
    dbQuery: deadlineDb.dbQuery,
    httpGet: async () => {
      deadlineCalls++;
      await new Promise(r => setTimeout(r, 40));
      const err = new Error('ETIMEDOUT simulated');
      err.code = 'ETIMEDOUT';
      throw err;
    }
  });
  assert.strictEqual(deadlineRes.success, false);
  assert.strictEqual(deadlineCalls, 1, 'First attempt runs, then retry sleep is aborted cleanly when budget would be exceeded');
  assert(deadlineRes.durationMs >= 30 && deadlineRes.durationMs < 500, `Hard deadline must abort retry sleep promptly, got ${deadlineRes.durationMs}ms`);
  results.push({ test: 'rate_limit_429_recovery_and_budget_cutoff', pass: true, rateRetries: rateRes.retryCount, deadlineCalls, budgetMs: deadlineRes.durationMs });

  // 13. Malformed payload guard (HTML string / missing records array)
  let malCalls = 0;
  const malDb = makeMockDb();
  const malRes = await syncMandiData({
    maxRecords: 10,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-malformed-test',
    backoffBaseMs: 5,
    skipAlertEvaluation: true,
    dbQuery: malDb.dbQuery,
    httpGet: async () => {
      malCalls++;
      return { status: 200, data: '<html><body>Gateway Busy</body></html>' };
    }
  });
  assert.strictEqual(malRes.success, false);
  assert.strictEqual(malCalls, 1, 'Malformed payload should fail fast without wasting retries');
  assert.strictEqual(malDb.logs[0].status, 'FAILED');
  results.push({ test: 'malformed_payload_rejected_safely', pass: true });

  // 14. Optional Live TEST_DATABASE_URL Integration (stale checkpoint SQL fix + idempotent upsert + /api/market-prices route contract)
  const testDbUrl = process.env.TEST_DATABASE_URL;
  const prodDbUrl = process.env.DATABASE_URL;
  if (testDbUrl && testDbUrl !== prodDbUrl) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: testDbUrl, ssl: testDbUrl.includes('localhost') || testDbUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false } });
    const testMarket = `__TASK3_TEST_MANDI_${Date.now()}__`;
    const createdLogIds = [];
    try {
      const dbQ = (text, params) => pool.query(text, params);
      const { acquireSyncLease, getTodayIstStartIso } = require('../backend/services/mandiSyncService');

      // Ensure table is clean of stale running locks in test DB
      await dbQ(`UPDATE market_sync_logs SET status = 'FAILED', completed_at = NOW() WHERE status = 'RUNNING'`);

      // Simulate earlier partial SUCCESS (next_offset=2500) followed by newer complete SUCCESS (next_offset=0)
      const p1 = await dbQ(
        `INSERT INTO market_sync_logs (trigger_source, status, started_at, completed_at, next_offset) VALUES ('test-ckpt-1', 'SUCCESS', NOW() - INTERVAL '2 minutes', NOW() - INTERVAL '2 minutes', 2500) RETURNING id`
      );
      const p2 = await dbQ(
        `INSERT INTO market_sync_logs (trigger_source, status, started_at, completed_at, next_offset) VALUES ('test-ckpt-2', 'SUCCESS', NOW() - INTERVAL '1 minute', NOW() - INTERVAL '1 minute', 0) RETURNING id`
      );
      createdLogIds.push(p1.rows[0].id, p2.rows[0].id);

      const leaseCheck = await acquireSyncLease(dbQ, {
        triggerSource: 'test-ckpt-verify',
        scheduledAt: new Date().toISOString(),
        nextScheduledAt: new Date().toISOString(),
        todayIstStartIso: getTodayIstStartIso()
      });
      createdLogIds.push(leaseCheck.logId);
      assert.strictEqual(leaseCheck.resumeOffset, 0, 'Latest SUCCESS next_offset=0 must override earlier next_offset=2500 (no stale checkpoint loop)');
      await dbQ(`UPDATE market_sync_logs SET status = 'FAILED', completed_at = NOW() WHERE id = $1`, [leaseCheck.logId]);

      // Run idempotent upsert twice against real market_prices
      const sampleRows = [
        { state: 'Karnataka', district: 'Bengaluru', market: testMarket, commodity: 'Tomato', variety: 'Hybrid', grade: 'FAQ', arrival_date: '29/12/2026', min_price: '1200', max_price: '1800', modal_price: '1500' },
        { state: 'Karnataka', district: 'Bengaluru', market: testMarket, commodity: 'Onion', variety: 'Red', grade: 'FAQ', arrival_date: '29/12/2026', min_price: '1600', max_price: '2200', modal_price: '1900' }
      ];
      const dbSync1 = await syncMandiData({
        maxRecords: 10,
        apiKey: 'mock-key-only',
        triggerSource: 'test-db-idemp-1',
        skipAlertEvaluation: true,
        dbQuery: dbQ,
        httpGet: async () => ({ status: 200, data: { total: 2, records: sampleRows } })
      });
      createdLogIds.push(dbSync1.logId);
      assert.strictEqual(dbSync1.success, true);

      const dbSync2 = await syncMandiData({
        maxRecords: 10,
        apiKey: 'mock-key-only',
        triggerSource: 'test-db-idemp-2',
        skipAlertEvaluation: true,
        dbQuery: dbQ,
        httpGet: async () => ({ status: 200, data: { total: 2, records: sampleRows } })
      });
      createdLogIds.push(dbSync2.logId);
      assert.strictEqual(dbSync2.success, true);

      const cntRes = await dbQ(`SELECT COUNT(*)::int AS cnt FROM market_prices WHERE market = $1`, [testMarket]);
      assert.strictEqual(cntRes.rows[0].cnt, 2, 'Duplicate second sync must update existing rows cleanly with zero duplicates');

      // Verify existing /api/market-prices & /api/market-prices/summary & /sync-cron auth endpoints via ephemeral HTTP server using TEST_DATABASE_URL
      const prevDbUrl = process.env.DATABASE_URL;
      process.env.DATABASE_URL = testDbUrl;
      const express = require('express');
      const http = require('http');
      const mandiRouter = require('../backend/routes/mandi');
      const app = express();
      app.use('/api/market-prices', mandiRouter);
      const srv = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });
      try {
        const { port } = srv.address();
        const getJson = (reqPath, headers = {}) => new Promise((resolve, reject) => {
          const req = http.get(`http://127.0.0.1:${port}${reqPath}`, { headers }, (res) => {
            let body = '';
            res.on('data', c => { body += c; });
            res.on('end', () => {
              try { resolve({ status: res.statusCode, data: JSON.parse(body || '{}') }); }
              catch (e) { resolve({ status: res.statusCode, raw: body }); }
            });
          });
          req.on('error', reject);
        });

        const listRes = await getJson(`/api/market-prices?limit=5`);
        assert.strictEqual(listRes.status, 200);
        assert.strictEqual(listRes.data.success, true);
        assert(Array.isArray(listRes.data.records));

        const sumRes = await getJson(`/api/market-prices/summary`);
        assert.strictEqual(sumRes.status, 200);
        assert(sumRes.data.summary !== undefined);

        const unauthCronRes = await getJson(`/api/market-prices/sync-cron`);
        assert([401, 403, 503].includes(unauthCronRes.status), `Expected 401/403/503 without CRON_SECRET, got ${unauthCronRes.status}`);
      } finally {
        await new Promise(r => srv.close(r));
        await require('../backend/config/db').pool?.end?.().catch(() => {});
        process.env.DATABASE_URL = prevDbUrl;
      }

      results.push({ test: 'test_db_stale_checkpoint_idempotent_upsert_and_routes', pass: true, rowCount: cntRes.rows[0].cnt });
    } finally {
      await pool.query(`DELETE FROM market_prices WHERE market = $1`, [testMarket]).catch(() => {});
      if (createdLogIds.length > 0) {
        await pool.query(`DELETE FROM market_sync_logs WHERE id = ANY($1::int[])`, [createdLogIds]).catch(() => {});
      }
      await pool.end().catch(() => {});
    }
  }

  console.log('PASS [MANDI_OPT_SUITE]', JSON.stringify(results, null, 2));
}

runTests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('MANDI OPT SUITE FAILED:', err);
    process.exit(1);
  });
