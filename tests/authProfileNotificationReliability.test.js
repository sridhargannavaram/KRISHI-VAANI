const assert = require('assert');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../backend/config/db');
const app = require('../backend/server');
const Farmer = require('../backend/models/Farmer');
const notificationService = require('../backend/services/notificationService');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Tests must run strictly on TEST_DATABASE_URL');

async function main() {
  await runMigration(testUrl);

  const origNodeEnv = process.env.NODE_ENV;
  const origVercelEnv = process.env.VERCEL_ENV;
  const createdIds = [];
  const server = app.listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const results = [];

  try {
    const suffix = crypto.randomBytes(3).toString('hex');
    const farmerA = await Farmer.create({
      name: `Task8Auth A ${suffix}`,
      phone: `989911${Math.floor(1000 + Math.random() * 8999)}`,
      password: 'TestPassword@123',
      state: 'Karnataka',
      district: 'Tumakuru',
      city: 'Tumakuru',
      isVerified: true
    });
    const farmerB = await Farmer.create({
      name: `Task8Auth B ${suffix}`,
      phone: `989922${Math.floor(1000 + Math.random() * 8999)}`,
      password: 'TestPassword@123',
      state: 'Telangana',
      district: 'Warangal',
      city: 'Warangal',
      isVerified: true
    });
    createdIds.push(farmerA.id, farmerB.id);

    const tokenA = jwt.sign({ id: farmerA.id, phone: farmerA.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const tokenB = jwt.sign({ id: farmerB.id, phone: farmerB.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const adminTok = jwt.sign({ id: farmerA.id, role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    // 1. /api/auth/me auth gates + no-store headers
    const unauthMe = await fetch(`${base}/api/auth/me`);
    assert.strictEqual(unauthMe.status, 401);
    const adminOnFarmerMe = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${adminTok}` }
    });
    assert.strictEqual(adminOnFarmerMe.status, 403);
    results.push({ test: '1_auth_me_jwt_and_role_gates', pass: true });

    // 2. /api/auth/me returns persisted preferred_language for all 6 languages & ignores spoofed farmerId
    for (const lang of ['en', 'hi', 'te', 'kn', 'ta', 'ml']) {
      const okSet = await notificationService.updateFarmerPreferredLanguage(farmerA.id, lang);
      assert.strictEqual(okSet, true);
      const rMe = await fetch(`${base}/api/auth/me?farmerId=${farmerB.id}`, {
        headers: { Authorization: `Bearer ${tokenA}` }
      });
      assert.strictEqual(rMe.status, 200);
      assert(/no-store/i.test(rMe.headers.get('cache-control') || ''));
      const dMe = await rMe.json();
      assert.strictEqual(dMe.success, true);
      assert.strictEqual(dMe.farmer.id, farmerA.id, '/api/auth/me must strictly use verified JWT identity');
      assert.strictEqual(dMe.farmer.preferred_language, lang, `/api/auth/me must return preferred_language=${lang}`);
    }
    results.push({ test: '2_auth_me_all_6_preferred_languages_and_no_spoof', pass: true });

    // 3. Legacy 'mr' in DB resolves to 'en' cleanly in Farmer.findById and /api/auth/me
    await db.query(`UPDATE farmers SET preferred_language = 'mr' WHERE id = $1`, [farmerA.id]);
    const farmerModelLegacy = await Farmer.findById(farmerA.id);
    assert.strictEqual(farmerModelLegacy.preferred_language, 'en', 'Farmer.findById must resolve legacy mr -> en');
    const rMeLegacy = await fetch(`${base}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    const dMeLegacy = await rMeLegacy.json();
    assert.strictEqual(dMeLegacy.farmer.preferred_language, 'en', '/api/auth/me must resolve legacy mr -> en');

    // Also verify unsupported language ('mr' / 'fr') rejected with 400 on /preferences & /language
    for (const badLang of ['mr', 'fr']) {
      const rBadPref = await fetch(`${base}/api/notifications/preferences`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ preferred_language: badLang })
      });
      assert.strictEqual(rBadPref.status, 400);
      const rBadLang = await fetch(`${base}/api/notifications/language`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
        body: JSON.stringify({ language: badLang })
      });
      assert.strictEqual(rBadLang.status, 400);
    }
    results.push({ test: '3_legacy_mr_resolves_en_and_rejects_mr_updates', pass: true });

    // 4. test-mandi-alert (and all test-* routes) protected in Production (NODE_ENV=production & VERCEL_ENV=production)
    const testRoutes = [
      { path: '/api/notifications/test-alert', body: { title: 'Test' } },
      { path: '/api/notifications/test-weather-alert', body: { templateKey: 'WEATHER_RAIN' } },
      { path: '/api/notifications/test-mandi-alert', body: { crop: 'Tomato', mandi: 'Tumakuru', price: 2500, change: 15 } },
      { path: '/api/notifications/test-telecom-alert', body: { crop: 'Tomato' } }
    ];

    for (const envPatch of [{ NODE_ENV: 'production', VERCEL_ENV: undefined }, { NODE_ENV: 'test', VERCEL_ENV: 'production' }]) {
      process.env.NODE_ENV = envPatch.NODE_ENV;
      if (envPatch.VERCEL_ENV === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = envPatch.VERCEL_ENV;

      for (const rt of testRoutes) {
        const unauthRes = await fetch(`${base}${rt.path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rt.body)
        });
        assert.strictEqual(unauthRes.status, 401, `${rt.path} must return 401 without auth`);

        const blockedRes = await fetch(`${base}${rt.path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
          body: JSON.stringify(rt.body)
        });
        assert.strictEqual(blockedRes.status, 403, `${rt.path} must return 403 under ${JSON.stringify(envPatch)}`);
      }
    }

    // Restore test env and confirm legitimate local/test /test-mandi-alert still works
    process.env.NODE_ENV = 'test';
    delete process.env.VERCEL_ENV;
    const localMandiOk = await fetch(`${base}/api/notifications/test-mandi-alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ farmerId: farmerB.id, crop: 'Tomato', mandi: 'Tumakuru', price: 2600, change: 18 })
    });
    assert.strictEqual(localMandiOk.status, 200);
    assert.ok(localMandiOk.headers.get('ratelimit-limit'));
    // Confirm Farmer B received ZERO notifications when Farmer A spoofed farmerId in body
    const histBCheck = await notificationService.getNotificationHistory(farmerB.id, 20);
    assert.strictEqual(histBCheck.length, 0, 'test-mandi-alert must ignore body farmerId and never message Farmer B');
    results.push({ test: '4_test_mandi_alert_prod_guard_and_test_preservation', pass: true });

    // 5. Notification API farmer isolation (preferences, history, read, device registration, logout)
    await fetch(`${base}/api/notifications/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ farmerId: farmerB.id, mandi_alerts: false, preferredLanguage: 'kn' })
    });
    const prefB = await fetch(`${base}/api/notifications/preferences?farmerId=${farmerA.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    }).then(r => r.json());
    assert.strictEqual(prefB.preferredLanguage, 'en', 'Farmer A spoof update must not alter Farmer B language');
    assert.strictEqual(prefB.preferences.mandi_alerts, true, 'Farmer A spoof update must not alter Farmer B preferences');

    const suppressedMandi = await notificationService.sendSmartNotification(farmerA.id, {
      templateKey: 'MANDI_PRICE_SPIKE',
      templateVars: { crop: 'Tomato', price: '2400', mandi: 'Tumakuru', change: '+15' },
      type: 'MARKET',
      priority: 'MEDIUM',
      source: 'UNIT_CHECK',
      preventSpamHours: 0
    });
    assert.strictEqual(suppressedMandi.suppressed, true, 'mandi_alerts=false must suppress MARKET notification');

    const sentA = await notificationService.sendSmartNotification(farmerA.id, {
      templateKey: 'WEATHER_RAIN',
      templateVars: { district: 'Tumakuru', hours: '6' },
      type: 'WEATHER',
      priority: 'HIGH',
      source: 'UNIT_CHECK',
      preventSpamHours: 0
    });
    const notifAId = sentA?.notification?.id;
    assert(notifAId, 'Expected in-app WEATHER notification row for Farmer A');

    // Farmer B cannot read Farmer A notification or mark it read; malformed ID returns 400
    const badUuidRead = await fetch(`${base}/api/notifications/not-a-uuid/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.strictEqual(badUuidRead.status, 400);

    const crossRead = await fetch(`${base}/api/notifications/${notifAId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.strictEqual(crossRead.status, 404);

    // Device token ownership & logout cleanup
    const fcmTokA = `fcm_task8_${suffix}_device_token_123456`;
    const regA = await fetch(`${base}/api/notifications/register-device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ farmerId: farmerB.id, fcmToken: fcmTokA, deviceType: 'web' })
    });
    assert.strictEqual(regA.status, 201);

    const unregCrossB = await fetch(`${base}/api/notifications/unregister-device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ fcmToken: fcmTokA })
    });
    assert.strictEqual(unregCrossB.status, 403);

    const logoutCrossB = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ fcmToken: fcmTokA })
    });
    assert.strictEqual(logoutCrossB.status, 403);

    const logoutOwnerA = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ fcmToken: fcmTokA })
    });
    assert.strictEqual(logoutOwnerA.status, 200);
    const outOwnerData = await logoutOwnerA.json();
    assert.strictEqual(outOwnerData.deviceUnregistered, true);
    results.push({ test: '5_notification_isolation_device_ownership_and_logout', pass: true });

    console.log(JSON.stringify({ ok: true, passed: results.length, results }, null, 2));
  } finally {
    process.env.NODE_ENV = origNodeEnv;
    if (origVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = origVercelEnv;

    server.close();
    for (const fid of createdIds) {
      await db.query('DELETE FROM notification_devices WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM in_app_notifications WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM notification_preferences WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM farmer_activity_logs WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM user_activity_logs WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM farmer_login_history WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM farmers WHERE id = $1', [fid]).catch(() => {});
    }
    await db.pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('❌ Auth, Profile & Notification Reliability tests failed:', err);
  process.exit(1);
});
