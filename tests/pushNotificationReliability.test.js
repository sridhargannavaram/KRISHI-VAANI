const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch (_) {
  puppeteer = require('c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani/node_modules/puppeteer-core');
}

const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../backend/config/db');
const app = require('../backend/server');
const notificationService = require('../backend/services/notificationService');
const { formatTemplate, SUPPORTED_LANGUAGES } = require('../backend/services/notificationTemplates');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Push tests must run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || (
  fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
);

async function main() {
  await runMigration(testUrl);

  const RUN_ID = `push_rel_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdFarmerIds = [];
  const results = [];

  async function createFarmer(suffix, lang = 'en') {
    const phone = `+91007${String(Date.now()).slice(-5)}${String(suffix).padStart(2, '0')}`;
    const res = await db.query(
      `INSERT INTO farmers (name, phone, password, city, state, district, latitude, longitude, is_verified, is_active, preferred_language)
       VALUES ($1, $2, 'hash', 'Bengaluru', 'Karnataka', 'Bengaluru', 12.97, 77.59, TRUE, TRUE, $3)
       RETURNING id`,
      [`Push_Farmer_${RUN_ID}_${suffix}`, phone, lang]
    );
    const id = res.rows[0].id;
    createdFarmerIds.push(id);
    await db.query(
      `INSERT INTO notification_preferences (farmer_id, weather_alerts, crop_alerts, mandi_alerts, critical_always)
       VALUES ($1, TRUE, TRUE, TRUE, TRUE)`,
      [id]
    );
    return id;
  }

  let server = null;
  let browser = null;
  try {
    const farmerA = await createFarmer(1, 'te');
    const farmerB = await createFarmer(2, 'hi');
    const tokA = jwt.sign({ id: farmerA, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const tokB = jwt.sign({ id: farmerB, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1, 2, 3, 6 & 9. Invalid FCM token awaited cleanup + temporary error preservation + partial failure isolation
    const tokValid1 = `fcm_${RUN_ID}_valid_device_1`;
    const tokInvalid = `fcm_${RUN_ID}_expired_unregistered`;
    const tokTempErr = `fcm_${RUN_ID}_temp_503_device`;
    await notificationService.registerDeviceToken(farmerA, tokValid1, 'web', 'Chrome-Desktop');
    await notificationService.registerDeviceToken(farmerA, tokInvalid, 'android', 'Mobile-PWA');
    await notificationService.registerDeviceToken(farmerA, tokTempErr, 'web', 'Firefox-Tablet');

    const cleanupDelayOrder = [];
    const mockFcmMixed = {
      sendEachForMulticast: async (payload) => {
        const responses = payload.tokens.map((t) => {
          if (t === tokValid1) return { success: true, messageId: 'msg-ok-1' };
          if (t === tokInvalid) {
            return { success: false, error: { code: 'messaging/registration-token-not-registered', message: 'NotRegistered' } };
          }
          return { success: false, error: { code: 'messaging/server-unavailable', message: 'Temporary 503' } };
        });
        cleanupDelayOrder.push('multicast_done');
        return {
          successCount: responses.filter(r => r.success).length,
          failureCount: responses.filter(r => !r.success).length,
          responses
        };
      }
    };

    const sendMixed = await notificationService.sendNotificationToUser(farmerA, {
      title: '🌦️ Weather Update',
      message: 'Token cleanup and partial delivery verification.',
      type: 'WEATHER',
      priority: 'HIGH',
      preventSpamHours: 0,
      fcmMessaging: mockFcmMixed
    });
    cleanupDelayOrder.push('send_returned');

    assert.strictEqual(sendMixed.fcm.sent, true);
    assert.strictEqual(sendMixed.fcm.attemptedTokens, 3);
    assert.strictEqual(sendMixed.fcm.successfulTokens, 1);
    assert.strictEqual(sendMixed.fcm.cleanupAwaited, true);
    assert.strictEqual(sendMixed.fcm.deactivatedTokensCount, 1);
    assert.deepStrictEqual(cleanupDelayOrder, ['multicast_done', 'send_returned']);

    // Check DB immediately after sendNotificationToUser resolves (awaited!) -> invalid removed, valid + temp-error preserved
    const activeAfterMixed = await notificationService.getFarmerActiveTokens(farmerA);
    assert.strictEqual(activeAfterMixed.includes(tokInvalid), false, 'Confirmed invalid token must be inactive immediately after awaited cleanup');
    assert.strictEqual(activeAfterMixed.includes(tokValid1), true, 'Healthy token must stay active');
    assert.strictEqual(activeAfterMixed.includes(tokTempErr), true, 'Transient server-error token must NOT be deleted');
    results.push({ test: '1_2_3_6_awaited_cleanup_invalid_vs_transient_preserve', pass: true, remainingActive: activeAfterMixed.length });

    // 7 & 8. Duplicate token registration prevented & token refresh rotates previousToken cleanly while preserving other device
    const dup1 = await notificationService.registerDeviceToken(farmerA, tokValid1, 'web', 'Chrome-Updated');
    const dupCount = await db.query(`SELECT COUNT(*)::int AS c FROM notification_devices WHERE fcm_token = $1`, [tokValid1]);
    assert.strictEqual(dupCount.rows[0].c, 1, 'Duplicate token registration must upsert into single row');
    assert(dup1.id);

    const tokRefreshed = `fcm_${RUN_ID}_valid_device_1_rotated`;
    await fetch(`${baseUrl}/api/notifications/register-device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
      body: JSON.stringify({ fcmToken: tokRefreshed, previousToken: tokValid1, deviceType: 'web' })
    });
    const activeAfterRefresh = await notificationService.getFarmerActiveTokens(farmerA);
    assert.strictEqual(activeAfterRefresh.includes(tokValid1), false, 'Old rotated previousToken must be deactivated');
    assert.strictEqual(activeAfterRefresh.includes(tokRefreshed), true, 'New refreshed token must be active');
    assert.strictEqual(activeAfterRefresh.includes(tokTempErr), true, 'Other device token must remain preserved during rotation');
    results.push({ test: '7_8_dedupe_and_token_refresh_multi_device', pass: true });

    // 9 & 10. Total Firebase failure still saves in-app notification & multi-farmer recipient batch does not abort on one failing farmer
    const fcmTokB = `fcm_${RUN_ID}_farmerB_device`;
    await notificationService.registerDeviceToken(farmerB, fcmTokB, 'web', 'Chrome-B');

    const failThrowFcm = {
      sendEachForMulticast: async () => {
        throw new Error('ECONNRESET: Simulated Firebase outage');
      }
    };
    const inAppDespiteFcmCrash = await notificationService.sendNotificationToUser(farmerA, {
      title: '⚠️ Outage Resilience Test',
      message: 'In-app record must persist even when FCM throws.',
      type: 'WEATHER',
      priority: 'HIGH',
      preventSpamHours: 0,
      fcmMessaging: failThrowFcm
    });
    assert(inAppDespiteFcmCrash.notification && inAppDespiteFcmCrash.notification.id, 'In-app notification must still be saved when FCM fails');
    assert.strictEqual(inAppDespiteFcmCrash.fcm.sent, false);

    // Multi-farmer dispatch where Farmer A has invalid token/failure and Farmer B succeeds
    const farmerATokBad = `fcm_${RUN_ID}_farmerA_bad_multi`;
    await notificationService.registerDeviceToken(farmerA, farmerATokBad, 'web', 'Bad');
    const multiOut = await notificationService.sendNotificationToUsers([farmerA, farmerB], {
      title: '🌾 Multi-Recipient Advisory',
      message: 'Recipient isolation check',
      type: 'CROP',
      priority: 'HIGH',
      preventSpamHours: 0,
      fcmMessaging: {
        sendEachForMulticast: async (p) => {
          if (p.tokens.includes(fcmTokB)) {
            return { successCount: 1, failureCount: 0, responses: p.tokens.map(() => ({ success: true })) };
          }
          return {
            successCount: 0,
            failureCount: p.tokens.length,
            responses: p.tokens.map(() => ({ success: false, error: { code: 'messaging/invalid-registration-token', message: 'Invalid' } }))
          };
        }
      }
    });
    assert.strictEqual(multiOut.length, 2);
    assert.strictEqual(multiOut[1].fcm.successfulTokens, 1, 'Farmer B must still receive push when Farmer A fails');
    results.push({ test: '9_10_failed_recipient_isolation_and_inapp_fallback', pass: true });

    // Re-activate tokRefreshed & tokTempErr for logout test (Farmer A has 2 active tokens)
    await notificationService.registerDeviceToken(farmerA, tokRefreshed, 'web', 'Chrome-Refreshed');
    await notificationService.registerDeviceToken(farmerA, tokTempErr, 'web', 'Firefox-Tablet');

    // 11. Unauthenticated and cross-farmer token deletion rejected cleanly
    const unauthDel = await fetch(`${baseUrl}/api/notifications/unregister-device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fcmToken: fcmTokB })
    });
    assert.strictEqual(unauthDel.status, 401);

    const crossDel = await fetch(`${baseUrl}/api/notifications/unregister-device`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
      body: JSON.stringify({ fcmToken: fcmTokB })
    });
    assert.strictEqual(crossDel.status, 403, 'Farmer A must be rejected (403) when trying to delete Farmer B token');
    assert.strictEqual((await notificationService.getFarmerActiveTokens(farmerB)).includes(fcmTokB), true, 'Farmer B token must remain untouched');
    results.push({ test: '11_unauth_and_cross_farmer_delete_rejected', pass: true });

    // 4 & 5. Logout unregisters ONLY current device token, preserves Farmer A's other device, handles missing/expired/already-removed tokens, and survives cleanup error
    const farmerABeforeLogout = await notificationService.getFarmerActiveTokens(farmerA);
    assert(farmerABeforeLogout.includes(tokRefreshed) && farmerABeforeLogout.includes(tokTempErr));

    const logoutCur = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA}` },
      body: JSON.stringify({ fcmToken: tokRefreshed })
    });
    assert.strictEqual(logoutCur.status, 200);
    const logoutCurBody = await logoutCur.json();
    assert.strictEqual(logoutCurBody.success, true);
    assert.strictEqual(logoutCurBody.deviceUnregistered, true);

    const farmerAAfterLogout = await notificationService.getFarmerActiveTokens(farmerA);
    assert.strictEqual(farmerAAfterLogout.includes(tokRefreshed), false, 'Logged-out current device token must be deactivated');
    assert.strictEqual(farmerAAfterLogout.includes(tokTempErr), true, 'Second device of same farmer must remain active');

    // Already-removed or absent token on logout (with a fresh post-logout session token) still returns 200
    const tokA_v2 = jwt.sign({ id: farmerA, role: 'FARMER', tokenVersion: 2 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const logoutAbsent = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokA_v2}` },
      body: JSON.stringify({ fcmToken: `nonexistent_${RUN_ID}` })
    });
    assert.strictEqual(logoutAbsent.status, 200);

    // Chrome E2E test of frontend logout() calling /api/auth/logout even if backend returns 500 or succeeds
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const logoutTokenForBrowser = `fcm_${RUN_ID}_browser_logout`;
    await notificationService.registerDeviceToken(farmerA, logoutTokenForBrowser, 'web', 'Chrome-E2E');

    const tokA_v3 = jwt.sign({ id: farmerA, role: 'FARMER', tokenVersion: 3 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((fid, authTok, fcmTok) => {
      localStorage.setItem('token', authTok);
      localStorage.setItem('farmer', JSON.stringify({ id: fid, name: 'Test Farmer' }));
      localStorage.setItem(`krishi_notif_${fid}_last_fcm_token`, fcmTok);
      if (window.krishiFCM) {
        window.krishiFCM.currentFCMToken = fcmTok;
      }
    }, farmerA, tokA_v3, logoutTokenForBrowser);

    // Load dashboard & trigger logout
    await page.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((fid, fcmTok) => {
      localStorage.setItem(`krishi_notif_${fid}_last_fcm_token`, fcmTok);
      if (window.krishiFCM) window.krishiFCM.currentFCMToken = fcmTok;
    }, farmerA, logoutTokenForBrowser);

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 8000 }),
      page.evaluate(() => window.logout())
    ]);
    assert(page.url().includes('/index.html'), `Expected redirect to index.html after logout, got ${page.url()}`);
    assert.strictEqual(await notificationService.getFarmerActiveTokens(farmerA).then(list => list.includes(logoutTokenForBrowser)), false, 'Browser logout must deactivate stored device token');

    // Simulated cleanup failure (500 on /api/auth/logout) -> browser logout STILL clears state & redirects cleanly!
    const page2 = await ctx.newPage();
    const tokA_v4 = jwt.sign({ id: farmerA, role: 'FARMER', tokenVersion: 4 }, process.env.JWT_SECRET, { expiresIn: '1h' });
    await page2.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
    await page2.evaluate((fid, authTok, fcmTok) => {
      localStorage.setItem('token', authTok);
      localStorage.setItem('farmer', JSON.stringify({ id: fid, name: 'Test Farmer' }));
      localStorage.setItem(`krishi_notif_${fid}_last_fcm_token`, fcmTok);
    }, farmerA, tokA_v4, tokTempErr);

    await page2.setRequestInterception(true);
    page2.on('request', (req) => {
      if (req.url().includes('/api/auth/logout')) {
        return req.respond({ status: 500, contentType: 'application/json', body: '{"error":"Simulated logout endpoint failure"}' });
      }
      req.continue();
    });
    await page2.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    await page2.evaluate((fid, fcmTok) => {
      localStorage.setItem(`krishi_notif_${fid}_last_fcm_token`, fcmTok);
    }, farmerA, tokTempErr);

    await Promise.all([
      page2.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 8000 }),
      page2.evaluate(() => window.logout())
    ]);
    const remainingStorageTok = await page2.evaluate(() => localStorage.getItem('token'));
    assert.strictEqual(remainingStorageTok, null, 'Auth token must still clear even when logout cleanup endpoint returns 500');
    await ctx.close();
    results.push({ test: '4_5_logout_unregisters_current_device_and_survives_failures', pass: true });

    // 12. Preferences & 6 supported languages intact
    for (const lang of SUPPORTED_LANGUAGES) {
      const msg = formatTemplate('WEATHER_HEAT', lang, { district: 'Bengaluru', hours: '3', temp: '40' });
      assert(msg.title && msg.body);
    }
    assert.deepStrictEqual([...SUPPORTED_LANGUAGES], ['en', 'hi', 'kn', 'te', 'ta', 'ml']);
    const prefsA = await notificationService.getUnifiedPreferences(farmerA);
    assert.strictEqual(prefsA.preferredLanguage, 'te');
    assert.strictEqual(prefsA.preferences.weather_alerts, true);
    results.push({ test: '12_preferences_and_6_languages_intact', pass: true, languages: SUPPORTED_LANGUAGES });

    console.log('PASS [PUSH_NOTIFICATION_RELIABILITY_SUITE]', JSON.stringify(results, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(r => server.close(r));
    if (createdFarmerIds.length > 0) {
      await db.query(`DELETE FROM notification_devices WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM in_app_notifications WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM notification_preferences WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM farmers WHERE id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
    }
    await db.pool?.end?.().catch(() => {});
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('PUSH RELIABILITY SUITE FAILED:', err);
    process.exit(1);
  });
