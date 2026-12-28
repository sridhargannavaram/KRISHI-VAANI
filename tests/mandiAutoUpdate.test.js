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

  console.log('PASS [MANDI_OPT_SUITE]', JSON.stringify(results, null, 2));
}

runTests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('MANDI OPT SUITE FAILED:', err);
    process.exit(1);
  });
