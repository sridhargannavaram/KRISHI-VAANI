const assert = require('assert');
const crypto = require('crypto');
const http = require('http');

const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';
process.env.CRON_SECRET = process.env.CRON_SECRET || 'test_cron_secret_for_alertguard_checks';

const db = require('../backend/config/db');
const app = require('../backend/server');
const Farmer = require('../backend/models/Farmer');
const notificationService = require('../backend/services/notificationService');
const telecomAlertService = require('../backend/services/telecomAlertService');
const {
  runAlertGuardCheck,
  acquireSchedulerLock,
  releaseSchedulerLock,
  loadAlertGuardCheckpoint,
  fetchWeatherWithRetry,
  SCHEDULER_LOCK_KEY,
  CHECKPOINT_KEY,
  RUN_STATUS_KEY,
  RUN_HISTORY_KEY
} = require('../backend/scheduler/alertGuard');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'AlertGuard tests must run strictly on TEST_DATABASE_URL');

async function main() {
  await runMigration(testUrl);

  const RUN_ID = `ag_suite_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdFarmerIds = [];
  const results = [];

  // Guard spy: ensure zero Twilio client dispatches happen during AlertGuard tests
  const origTwilioConfigured = telecomAlertService.isTwilioConfigured;
  let twilioDispatchCalled = 0;
  const origDispatchSmsVoice = telecomAlertService.dispatchSmsAndVoiceAlert;
  telecomAlertService.dispatchSmsAndVoiceAlert = async (...args) => {
    twilioDispatchCalled++;
    return origDispatchSmsVoice(...args);
  };

  async function seedSyntheticFarmers(count = 7) {
    const ids = [];
    for (let i = 0; i < count; i++) {
      const phone = `+91009${String(Date.now()).slice(-5)}${String(i).padStart(2, '0')}`;
      const res = await db.query(
        `INSERT INTO farmers (
           name, phone, password, city, state, district,
           latitude, longitude, is_verified, is_active, preferred_language, alert_preferences
         )
         VALUES ($1, $2, 'hash', 'Bengaluru', 'Karnataka', $3, $4, $5, TRUE, TRUE, 'en', $6::jsonb)
         RETURNING id, created_at`,
        [
          `AG_Test_Farmer_${RUN_ID}_${i}`,
          phone,
          i % 2 === 0 ? 'Tumakuru' : 'Mysuru',
          13.0 + (i * 0.1),
          77.0 + (i * 0.1),
          JSON.stringify({ temperatureThreshold: 32, humidityThreshold: 75, windSpeedThreshold: 10, rainAlert: true })
        ]
      );
      const fid = res.rows[0].id;
      ids.push(fid);
      createdFarmerIds.push(fid);
      await db.query(
        `INSERT INTO notification_preferences (farmer_id, weather_alerts, crop_alerts, mandi_alerts, critical_always)
         VALUES ($1, $2, $3, TRUE, TRUE)`,
        [fid, i !== 1, i !== 2]
      );
      await db.query(
        `INSERT INTO farmer_crops (farmer_id, crop_name) VALUES ($1, 'Tomato')`,
        [fid]
      );
    }
    return ids;
  }

  function makeScopedFarmerModel(scopedIds) {
    const allowedSet = new Set(scopedIds.map(String));
    return {
      countVerified: async (dbQuery = db.query) => {
        const r = await dbQuery(
          `SELECT COUNT(*)::int AS total FROM farmers WHERE id = ANY($1::uuid[]) AND is_verified = TRUE AND is_active = TRUE`,
          [Array.from(allowedSet)]
        );
        return parseInt(r.rows[0]?.total, 10) || 0;
      },
      findVerifiedBatch: async ({ limit = 25, cursorCreatedAt = null, cursorId = null, dbQuery = db.query } = {}) => {
        const safeLimit = Math.max(1, Math.min(parseInt(limit, 10) || 25, 500));
        const hasCursor = Boolean(cursorCreatedAt && cursorId);
        const r = await dbQuery(`
          SELECT *,
            TO_CHAR(COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
          FROM farmers
          WHERE id = ANY($1::uuid[])
            AND is_verified = TRUE
            AND is_active = TRUE
            AND (
              $2::timestamptz IS NULL
              OR $3::uuid IS NULL
              OR (COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz), id) > ($2::timestamptz, $3::uuid)
            )
          ORDER BY COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz) ASC, id ASC
          LIMIT $4
        `, [Array.from(allowedSet), hasCursor ? cursorCreatedAt : null, hasCursor ? cursorId : null, safeLimit]);
        return r.rows.map((row) => {
          const f = Farmer.formatFarmer(row);
          f.cursorCreatedAt = row.cursor_created_at;
          return f;
        });
      },
      findById: Farmer.findById
    };
  }

  let server = null;
  try {
    // Clear any stale scheduler keys in TEST_DATABASE_URL
    await db.query(`DELETE FROM seasonal_cache WHERE key = ANY($1::text[])`, [[SCHEDULER_LOCK_KEY, CHECKPOINT_KEY, RUN_STATUS_KEY]]);

    const farmerIds = await seedSyntheticFarmers(7);
    const scopedModel = makeScopedFarmerModel(farmerIds);
    const hotWeatherPayload = {
      data: {
        dt: Math.floor(Date.now() / 1000),
        main: { temp: 39, humidity: 88 },
        wind: { speed: 14 },
        weather: [{ main: 'Clear' }],
        rain: {}
      }
    };

    // 1. Normal scheduler run across multi-batch dataset (7 farmers, batchSize=3 -> 3 batches [3, 3, 1])
    const run1 = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 3,
      farmerModel: scopedModel,
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => hotWeatherPayload
    });
    assert.strictEqual(run1.lockAcquired, true);
    assert.strictEqual(run1.duplicatePrevented, false);
    assert.strictEqual(run1.eligibleFarmers, 7);
    assert.strictEqual(run1.checked, 7);
    assert.strictEqual(run1.batchesProcessed, 3);
    assert.strictEqual(run1.incomplete, false);
    assert.strictEqual(run1.nextCursor, null);
    assert.strictEqual(run1.weatherAlertsSuppressed, 1, 'Farmer 1 has weather_alerts=false');
    assert(run1.cropAlertsSuppressed >= 1, 'Farmer 2 has crop_alerts=false');
    results.push({ test: '1_6_9_normal_multi_batch_and_preferences_respected', pass: true, checked: run1.checked, batches: run1.batchesProcessed });

    // 2 & 3. Lock released after success & concurrent DB lock contention prevents duplicate execution
    const lockAfterSuccess = await db.query(`SELECT key FROM seasonal_cache WHERE key = $1`, [SCHEDULER_LOCK_KEY]);
    assert.strictEqual(lockAfterSuccess.rows.length, 0, 'Scheduler lock must be released after successful run');

    const [c1, c2] = await Promise.all([
      runAlertGuardCheck({
        bypassInProcessCoalesce: true,
        batchSize: 3,
        farmerModel: scopedModel,
        weatherApiKey: 'mock-owm-key',
        httpGet: async () => {
          await new Promise(r => setTimeout(r, 120));
          return hotWeatherPayload;
        }
      }),
      (async () => {
        await new Promise(r => setTimeout(r, 35));
        return runAlertGuardCheck({
          bypassInProcessCoalesce: true,
          batchSize: 3,
          farmerModel: scopedModel,
          weatherApiKey: 'mock-owm-key',
          httpGet: async () => hotWeatherPayload
        });
      })()
    ]);
    const winners = [c1, c2].filter(r => r.lockAcquired === true);
    const blocked = [c1, c2].filter(r => r.duplicatePrevented === true);
    assert.strictEqual(winners.length, 1, 'Strictly one concurrent instance may acquire PostgreSQL lock');
    assert.strictEqual(blocked.length, 1, 'Second concurrent instance must abort with duplicatePrevented=true');

    // Also verify in-process promise coalescing remains intact for existing callers
    const [ip1, ip2] = await Promise.all([
      runAlertGuardCheck({ farmerModel: scopedModel, weatherApiKey: 'mock-owm-key', httpGet: async () => hotWeatherPayload }),
      runAlertGuardCheck({ farmerModel: scopedModel, weatherApiKey: 'mock-owm-key', httpGet: async () => hotWeatherPayload })
    ]);
    assert.strictEqual(ip1, ip2, 'In-process concurrent calls must still share single execution promise');
    results.push({ test: '2_3_concurrent_db_lock_and_release_after_success', pass: true });

    // 4. Lock release after failure
    const failingModel = {
      countVerified: async () => 5,
      findVerifiedBatch: async () => { throw new Error('Simulated PostgreSQL transient read failure'); }
    };
    const failRun = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      farmerModel: failingModel,
      weatherApiKey: 'mock-owm-key'
    });
    assert.strictEqual(failRun.lockAcquired, true);
    assert(failRun.errors.length > 0 && failRun.failedCount >= 1);
    const lockAfterFail = await db.query(`SELECT key FROM seasonal_cache WHERE key = $1`, [SCHEDULER_LOCK_KEY]);
    assert.strictEqual(lockAfterFail.rows.length, 0, 'Scheduler lock must be released even after failure');
    results.push({ test: '4_lock_released_after_failure', pass: true });

    // 5. Recovery from expired/abandoned lock
    await db.query(
      `INSERT INTO seasonal_cache (key, payload, expires_at)
       VALUES ($1, '{"runId":"abandoned-crash-run","lockToken":"dead"}'::jsonb, NOW() - INTERVAL '5 minutes')
       ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
      [SCHEDULER_LOCK_KEY]
    );
    const recoverRun = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 7,
      farmerModel: scopedModel,
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => hotWeatherPayload
    });
    assert.strictEqual(recoverRun.lockAcquired, true, 'Expired/abandoned lock must be safely reclaimed');
    assert.strictEqual(recoverRun.checked, 7);
    results.push({ test: '5_abandoned_expired_lock_recovery', pass: true });

    // 6, 7 & 8. Budget stop + persistent continuation + new farmer registered mid-cycle is NOT skipped
    const seenAcrossContinuation = new Set();
    const trackingModel = {
      countVerified: scopedModel.countVerified,
      findVerifiedBatch: async (args) => {
        const rows = await scopedModel.findVerifiedBatch(args);
        return rows;
      }
    };
    const partialRun = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 3,
      maxBatches: 1,
      farmerModel: trackingModel,
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => hotWeatherPayload,
      notificationSvc: {
        ...notificationService,
        getFarmerNotificationPreferences: async (fid) => {
          seenAcrossContinuation.add(fid);
          return notificationService.getFarmerNotificationPreferences(fid);
        }
      }
    });
    assert.strictEqual(partialRun.checked, 3);
    assert.strictEqual(partialRun.incomplete, true);
    assert.strictEqual(partialRun.checkpointSaved, true);
    assert(partialRun.nextCursor && partialRun.nextCursor.id);

    // Register an 8th farmer after Run 1 pauses -> must be picked up on Run 2 continuation
    const midRes = await db.query(
      `INSERT INTO farmers (
         name, phone, password, city, state, district,
         latitude, longitude, is_verified, is_active, preferred_language, alert_preferences
       )
       VALUES ($1, $2, 'hash', 'Bengaluru', 'Karnataka', 'Bengaluru', 13.75, 77.75, TRUE, TRUE, 'en', '{"temperatureThreshold":32}'::jsonb)
       RETURNING id`,
      [`AG_Test_MidCycle_${RUN_ID}`, `+91009${String(Date.now()).slice(-5)}99`]
    );
    const midFarmerId = midRes.rows[0].id;
    createdFarmerIds.push(midFarmerId);
    const expandedModel = makeScopedFarmerModel([...farmerIds, midFarmerId]);

    const resumeRun = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 3,
      farmerModel: expandedModel,
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => hotWeatherPayload,
      notificationSvc: {
        ...notificationService,
        getFarmerNotificationPreferences: async (fid) => {
          seenAcrossContinuation.add(fid);
          return notificationService.getFarmerNotificationPreferences(fid);
        }
      }
    });
    assert.strictEqual(resumeRun.incomplete, false);
    assert.strictEqual(resumeRun.nextCursor, null);
    assert(resumeRun.resumedFromCursor && resumeRun.resumedFromCursor.id === partialRun.nextCursor.id);
    // Farmer 1 has no weather skip before pref load, so all 8 verified farmers were evaluated across partial + resume
    assert(seenAcrossContinuation.has(midFarmerId), 'Mid-cycle new farmer must be processed during continuation');
    assert.strictEqual(partialRun.checked + resumeRun.checked, 8, 'Every farmer across batches (including new farmer) processed cleanly');

    // Verify real un-scoped Farmer.countVerified & Farmer.findVerifiedBatch work against TEST_DATABASE_URL
    const realCount = await Farmer.countVerified(db.query);
    const realBatch1 = await Farmer.findVerifiedBatch({ limit: 2, dbQuery: db.query });
    assert(realCount >= 8 && realBatch1.length === 2);

    // 7b. Explicit softDeadlineMs budget stop mid-cycle & lossless resume
    const budgetRun1 = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 2,
      concurrency: 1,
      softDeadlineMs: 900,
      farmerModel: expandedModel,
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => {
        await new Promise(r => setTimeout(r, 320));
        return hotWeatherPayload;
      }
    });
    assert.strictEqual(budgetRun1.stoppedAtSoftDeadline, true, 'Tight softDeadlineMs must stop execution cleanly within budget');
    assert.strictEqual(budgetRun1.incomplete, true);
    assert.strictEqual(budgetRun1.checkpointSaved, true);
    assert(budgetRun1.checked >= 1 && budgetRun1.checked < 8);
    assert(budgetRun1.nextCursor && budgetRun1.nextCursor.id);

    const budgetRun2 = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 4,
      farmerModel: expandedModel,
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => hotWeatherPayload
    });
    assert.strictEqual(budgetRun2.incomplete, false);
    assert.strictEqual(budgetRun1.checked + budgetRun2.checked, 8, 'Soft-deadline stop + resume must process all 8 farmers cleanly');
    results.push({ test: '7_8_continuation_soft_deadline_and_no_skipped_farmers', pass: true, run1Checked: partialRun.checked, run2Checked: resumeRun.checked, budget1: budgetRun1.checked, budget2: budgetRun2.checked });

    // 10 & 11. Failed push/notification on one farmer does NOT abort batch, and retry does NOT duplicate notifications
    const batchOf3Ids = [farmerIds[0], farmerIds[3], farmerIds[4]];
    const deliveredTo = [];
    const batchIsolationRes = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 5,
      forceLiveDispatchForTest: true,
      farmerModel: makeScopedFarmerModel(batchOf3Ids),
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => hotWeatherPayload,
      notificationSvc: {
        ...notificationService,
        sendWeatherAlert: async (fid, payload) => {
          if (String(fid) === String(batchOf3Ids[0])) {
            throw new Error('Simulated invalid push token / dispatch failure for farmer 0');
          }
          deliveredTo.push(fid);
          return notificationService.sendWeatherAlert(fid, payload);
        },
        sendCropAlert: async (fid, payload) => notificationService.sendCropAlert(fid, payload)
      }
    });
    assert.strictEqual(batchIsolationRes.checked, 3);
    assert(batchIsolationRes.failedCount >= 1);
    assert.strictEqual(deliveredTo.length, 2, 'Remaining 2 farmers in batch must still receive alerts despite 1st farmer failure');

    const beforeRetryCount = (await db.query(
      `SELECT COUNT(*)::int AS c FROM in_app_notifications WHERE farmer_id = $1`,
      [batchOf3Ids[1]]
    )).rows[0].c;

    // Immediate retry pass across same farmers -> deduplicated inside notificationService PostgreSQL transaction!
    const retryDedupeRes = await runAlertGuardCheck({
      bypassInProcessCoalesce: true,
      batchSize: 5,
      forceLiveDispatchForTest: true,
      farmerModel: makeScopedFarmerModel([batchOf3Ids[1]]),
      weatherApiKey: 'mock-owm-key',
      httpGet: async () => hotWeatherPayload
    });
    const afterRetryCount = (await db.query(
      `SELECT COUNT(*)::int AS c FROM in_app_notifications WHERE farmer_id = $1`,
      [batchOf3Ids[1]]
    )).rows[0].c;
    assert.strictEqual(afterRetryCount, beforeRetryCount, 'Retry run must produce 0 duplicate notifications in DB');
    assert(retryDedupeRes.dedupedCount >= 1, 'Retry run must accurately increment dedupedCount telemetry');
    results.push({ test: '10_11_push_failure_isolation_and_retry_dedupe', pass: true, dedupedCount: retryDedupeRes.dedupedCount });

    // 12. Existing notification deduplication window accuracy (weather 6h, crop 12h, scheme 24h)
    const schemeFarmer = farmerIds[5];
    await db.query(
      `INSERT INTO in_app_notifications (farmer_id, title, message, type, priority, source, metadata, created_at)
       VALUES ($1, 'PM-KISAN Window Opened', 'Open now', 'SCHEME', 'MEDIUM', 'SUBSIDY_SYNC', '{"district":"Tumakuru"}'::jsonb, NOW() - INTERVAL '23 hours')`,
      [schemeFarmer]
    );
    const dupAt23h = await notificationService.isDuplicateRecentAlert(schemeFarmer, 'PM-KISAN Window Opened', 'SCHEME', 24, { district: 'Tumakuru' }, 'MEDIUM');
    assert.strictEqual(dupAt23h, true, '24h dedupe must suppress repeat within 23 hours');
    await db.query(
      `UPDATE in_app_notifications SET created_at = NOW() - INTERVAL '25 hours' WHERE farmer_id = $1 AND type = 'SCHEME'`,
      [schemeFarmer]
    );
    const dupAt25h = await notificationService.isDuplicateRecentAlert(schemeFarmer, 'PM-KISAN Window Opened', 'SCHEME', 24, { district: 'Tumakuru' }, 'MEDIUM');
    assert.strictEqual(dupAt25h, false, '24h dedupe must allow alert again after 25 hours');
    results.push({ test: '12_notification_deduplication_window', pass: true });

    // 13. Bounded weather retry test (429 -> 200) & zero Twilio requests
    let weatherAttempts = 0;
    const weatherRetryOut = await fetchWeatherWithRetry('https://mock.owm/test', {
      backoffBaseMs: 5,
      maxRetries: 2,
      httpGet: async () => {
        weatherAttempts++;
        if (weatherAttempts === 1) {
          const e = new Error('429 rate limited');
          e.response = { status: 429 };
          throw e;
        }
        return { data: { main: { temp: 30 } } };
      }
    });
    assert.strictEqual(weatherAttempts, 2);
    assert.strictEqual(weatherRetryOut.main.temp, 30);
    assert.strictEqual(twilioDispatchCalled, 0, 'Zero Twilio requests allowed during AlertGuard runs in ALERTGUARD_DRY_RUN=true');
    results.push({ test: '13_weather_retry_and_zero_twilio_calls', pass: true, weatherAttempts, twilioDispatchCalled });

    // 14. Existing /api/cron/alerts and /api/cron/weather-alerts HTTP compatibility
    server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    const { port } = server.address();
    const getCron = (reqPath, headers = {}) => new Promise((resolve, reject) => {
      const req = http.get(`http://127.0.0.1:${port}${reqPath}`, { headers }, (res) => {
        let body = '';
        res.on('data', c => { body += c; });
        res.on('end', () => {
          try { resolve({ status: res.statusCode, data: JSON.parse(body || '{}') }); }
          catch (_) { resolve({ status: res.statusCode, raw: body }); }
        });
      });
      req.on('error', reject);
    });

    const unauth = await getCron('/api/cron/alerts');
    assert.strictEqual(unauth.status, 401);

    // Pre-hold scheduler lock briefly so live /api/cron/alerts route exercises CRON_SECRET + DB lock return without spamming external weather APIs
    const manualToken = 'route-test-lock-token';
    await acquireSchedulerLock(db.query, { runId: 'route-test-active', lockToken: manualToken, ttlSeconds: 20 });
    try {
      const authLockResp = await getCron('/api/cron/alerts', { Authorization: `Bearer ${process.env.CRON_SECRET}` });
      assert.strictEqual(authLockResp.status, 200);
      assert.strictEqual(authLockResp.data.success, true);
      assert.strictEqual(authLockResp.data.stats.duplicatePrevented, true);

      const aliasResp = await getCron('/api/cron/weather-alerts', { Authorization: `Bearer ${process.env.CRON_SECRET}` });
      assert.strictEqual(aliasResp.status, 200);
      assert.strictEqual(aliasResp.data.endpoint, 'weather-alerts');
    } finally {
      await releaseSchedulerLock(db.query, { lockToken: manualToken });
    }

    // Check run telemetry stored in seasonal_cache contains zero raw phone numbers
    const telemetryRes = await db.query(`SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1`, [RUN_STATUS_KEY]);
    const telemetryText = JSON.stringify(telemetryRes.rows[0]?.payload || {});
    assert(!telemetryText.includes('+91'), 'Operational run telemetry must never contain raw phone numbers');
    results.push({ test: '14_cron_endpoints_and_sanitized_telemetry', pass: true });

    console.log('PASS [ALERTGUARD_RELIABILITY_SUITE]', JSON.stringify(results, null, 2));
  } finally {
    telecomAlertService.dispatchSmsAndVoiceAlert = origDispatchSmsVoice;
    if (server) {
      await new Promise(r => server.close(r));
    }
    await db.query(`DELETE FROM seasonal_cache WHERE key = ANY($1::text[])`, [[SCHEDULER_LOCK_KEY, CHECKPOINT_KEY, RUN_STATUS_KEY, RUN_HISTORY_KEY]]).catch(() => {});
    if (createdFarmerIds.length > 0) {
      await db.query(`DELETE FROM in_app_notifications WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM notification_preferences WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM farmer_crops WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM farmers WHERE id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
    }
    await db.pool?.end?.().catch(() => {});
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('ALERTGUARD RELIABILITY SUITE FAILED:', err);
    process.exit(1);
  });
