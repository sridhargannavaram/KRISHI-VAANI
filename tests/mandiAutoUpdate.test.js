const assert = require('assert');
const fs = require('fs');
const path = require('path');

const {
  syncMandiData,
  getTodayIstDate,
  getScheduledIstTimestamp,
  getNextDailyIstSchedule,
  parseArrivalDate,
  validateAndNormalizeRecord,
  isTestTargetingProductionDb
} = require('../backend/services/mandiSyncService');

async function runTests() {
  const results = [];

  // 1. ParseArrivalDate & Zero/Invalid Price Guard (Never overwrite valid prices)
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

  // 2. Test-job isolation guard (Test jobs cannot modify production DB)
  assert.strictEqual(isTestTargetingProductionDb({
    isTest: true,
    databaseUrl: 'postgresql://prod',
    testDatabaseUrl: 'postgresql://test'
  }), true, 'Test mode must block DB writes unless isolated test write is explicitly enabled');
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

  // 3. IST Schedule Timing (06:00 AM Asia/Kolkata = 00:30 UTC daily)
  const before6AmUtc = new Date('2026-12-28T00:15:00.000Z'); // 05:45 AM IST
  const after6AmUtc = new Date('2026-12-28T01:00:00.000Z');  // 06:30 AM IST
  assert.strictEqual(getTodayIstDate(before6AmUtc), '2026-12-28');
  assert.strictEqual(getScheduledIstTimestamp(before6AmUtc), '2026-12-28T00:30:00.000Z');
  assert.strictEqual(getNextDailyIstSchedule(before6AmUtc), '2026-12-28T00:30:00.000Z');
  assert.strictEqual(getNextDailyIstSchedule(after6AmUtc), '2026-12-29T00:30:00.000Z');

  const vercelJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
  const mandiCron = (vercelJson.crons || []).find(c => c.path === '/api/market-prices/sync-cron');
  assert(mandiCron, 'vercel.json missing /api/market-prices/sync-cron cron entry');
  assert.strictEqual(mandiCron.schedule, '30 0 * * *', 'Mandi cron must run at 30 0 * * * (06:00 AM IST)');
  results.push({ test: 'vercel_schedule_0600_ist', pass: true, schedule: mandiCron.schedule });

  // Helper mock DB recorder
  function makeMockDb({ failUpsert = false, activeLock = false } = {}) {
    const logs = [];
    let upsertedPrices = 0;
    const dbQuery = async (sql, params = []) => {
      const s = String(sql).trim();
      if (s.startsWith('ALTER TABLE')) return { rows: [] };
      if (s.includes('FROM market_sync_logs') && s.includes("status = 'RUNNING'") && s.includes('LIMIT 1')) {
        return { rows: activeLock ? [{ id: 'existing-run-1', trigger_source: 'vercel-cron' }] : [] };
      }
      if (s.startsWith('INSERT INTO market_sync_logs')) {
        const row = { id: `log-${logs.length + 1}`, trigger_source: params[0], status: 'RUNNING', params };
        logs.push(row);
        return { rows: [{ id: row.id }] };
      }
      if (s.startsWith('UPDATE market_sync_logs') && params.length >= 10) {
        const target = logs.find(l => l.id === params[params.length - 1]);
        if (target) {
          target.finalParams = params;
          target.status = s.includes("status = 'SUCCESS'") ? 'SUCCESS' : (s.includes("status = 'FAILED'") ? 'FAILED' : params[0]);
        }
        return { rows: [], rowCount: 1 };
      }
      if (s.startsWith('INSERT INTO market_prices')) {
        if (failUpsert) {
          const e = new Error('Simulated PostgreSQL relation/connection failure');
          e.code = 'ECONNREFUSED';
          throw e;
        }
        // First 2 rows inserted, remaining updated
        const rowCount = s.split('VALUES ')[1].split('ST_MakePoint').length - 1;
        upsertedPrices += rowCount;
        const rows = Array.from({ length: rowCount }, (_, idx) => ({ inserted: idx === 0 }));
        return { rows };
      }
      return { rows: [] };
    };
    return { dbQuery, logs, getUpsertedPrices: () => upsertedPrices };
  }

  // 4. Retry Handling (503 -> 503 -> 200) + Insert/Update counts + SUCCESS log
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
  assert.strictEqual(retryRes.skippedInvalid, 1);
  assert.strictEqual(retryRes.apiStatusCode, 200);
  assert.strictEqual(retryRes.dbStatus, 'SUCCESS');
  assert.strictEqual(retryDb.logs[0].status, 'SUCCESS');
  results.push({ test: 'retry_backoff_and_insert_update_split', pass: true, retries: retryRes.retryCount, inserted: retryRes.inserted, updated: retryRes.updated, skippedInvalid: retryRes.skippedInvalid });

  // 5. API Failure Handling (401 -> no retry, preserves DB, marks FAILED)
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
  assert.strictEqual(failCalls, 1, '401 must not retry');
  assert.strictEqual(apiFailDb.getUpsertedPrices(), 0, 'Valid market prices must remain untouched on API failure');
  assert.strictEqual(apiFailDb.logs[0].status, 'FAILED');
  assert.strictEqual(apiFailRes.apiStatusCode, 401);
  results.push({ test: 'api_failure_preserves_db_and_logs_failed', pass: true, failCalls, apiStatusCode: apiFailRes.apiStatusCode });

  // 6. Empty / All-Zero API Response (SKIPPED, 0 writes)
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
  results.push({ test: 'empty_api_response_preserves_valid_prices', pass: true, dbStatus: emptyRes.dbStatus });

  // 7. Database Failure Handling (Upsert throws -> status FAILED, dbStatus FAILED)
  const brokenDb = makeMockDb({ failUpsert: true });
  const dbFailRes = await syncMandiData({
    maxRecords: 5,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-db-fail-test',
    skipAlertEvaluation: true,
    dbQuery: brokenDb.dbQuery,
    httpGet: async () => ({
      status: 200,
      data: {
        records: [
          { state: 'Karnataka', district: 'Bengaluru', market: 'KR Market', commodity: 'Tomato', arrival_date: '28/12/2026', min_price: '1000', max_price: '1500', modal_price: '1200' }
        ]
      }
    })
  });
  assert.strictEqual(dbFailRes.success, false);
  assert.strictEqual(dbFailRes.dbStatus, 'FAILED');
  assert.strictEqual(brokenDb.logs[0].status, 'FAILED');
  results.push({ test: 'database_failure_logs_failed_no_success_timestamp', pass: true, dbStatus: dbFailRes.dbStatus });

  // 8. Duplicate Execution Protection (Both distributed DB lock and concurrent in-memory mutex)
  const lockDb = makeMockDb({ activeLock: true });
  const dupDbRes = await syncMandiData({
    maxRecords: 5,
    apiKey: 'mock-key-only',
    triggerSource: 'unit-dup-lock-test',
    dbQuery: lockDb.dbQuery,
    httpGet: async () => ({ status: 200, data: { records: [] } })
  });
  assert.strictEqual(dupDbRes.duplicatePrevented, true);
  assert.strictEqual(dupDbRes.skipped, true);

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
        return {
          status: 200,
          data: {
            records: [
              { state: 'Karnataka', district: 'Kolar', market: 'Kolar', commodity: 'Tomato', arrival_date: '28/12/2026', min_price: '900', max_price: '1200', modal_price: '1050' }
            ]
          }
        };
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
  results.push({ test: 'duplicate_execution_prevention', pass: true, dbLockBlocked: dupDbRes.duplicatePrevented, mutexBlocked: secondConcurrentRun.duplicatePrevented });

  console.log('PASS [MANDI_UNIT_SUITE]', JSON.stringify(results, null, 2));
}

runTests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('MANDI UNIT SUITE FAILED:', err);
    process.exit(1);
  });
