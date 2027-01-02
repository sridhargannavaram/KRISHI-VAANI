const assert = require('assert');
const crypto = require('crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const admin = require('firebase-admin');
const { getMessaging } = require('firebase-admin/messaging');

const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

// Intentionally ensure ENABLE_TWILIO_DISPATCH is unset (default fail-closed)
delete process.env.ENABLE_TWILIO_DISPATCH;

const db = require('../backend/config/db');
const app = require('../backend/server');
const Farmer = require('../backend/models/Farmer');
const notificationService = require('../backend/services/notificationService');
const telecomAlertService = require('../backend/services/telecomAlertService');
const { runAlertGuardCheck, SCHEDULER_LOCK_KEY, CHECKPOINT_KEY, RUN_STATUS_KEY } = require('../backend/scheduler/alertGuard');
const { dispatchSubsidyLifecycleNotifications } = require('../backend/services/subsidiesSyncService');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Decoupling suite MUST run strictly on TEST_DATABASE_URL');

const NATIVE_SCRIPT_RE = {
  hi: /[\u0900-\u097F]/,
  kn: /[\u0C80-\u0CFF]/,
  te: /[\u0C00-\u0C7F]/,
  ta: /[\u0B80-\u0BFF]/,
  ml: /[\u0D00-\u0D7F]/
};
const RAW_ENUM_RE = /\b(?:WEATHER_[A-Z0-9_]+|CROP_DISEASE_RISK|IRRIGATION_ADVICE|humidity_high|fungal_risk|temp_high|temp_low|wind_high|heavy_rain|moderate_rain|extreme_rain|soil_moisture_low)\b/;

async function main() {
  await runMigration(testUrl);

  const RUN_ID = `decouple_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdFarmerIds = [];
  const results = [];

  // Save & stub external network boundaries: Twilio (axios.post) & Firebase Admin (getMessaging().sendEachForMulticast)
  const origAxiosPost = axios.post;
  const twilioHttpCalls = [];
  axios.post = async (url, ...rest) => {
    if (String(url).includes('twilio.com')) {
      twilioHttpCalls.push({ url: String(url), at: Date.now() });
      throw new Error(`FORBIDDEN TWILIO HTTP CALL ATTEMPTED: ${url}`);
    }
    return origAxiosPost(url, ...rest);
  };

  // Provide realistic non-empty fake Twilio creds in memory so isTwilioConfigured() is true
  const prevTwilioEnv = {
    SID: process.env.TWILIO_ACCOUNT_SID,
    TOKEN: process.env.TWILIO_AUTH_TOKEN,
    FROM: process.env.TWILIO_PHONE_NUMBER,
    DRY: process.env.ALERTGUARD_DRY_RUN,
    NODE_ENV: process.env.NODE_ENV,
    TWILIO_LIVE: process.env.ENABLE_TWILIO_DISPATCH
  };
  process.env.TWILIO_ACCOUNT_SID = 'AC_test_mock_sid_000000000000000000';
  process.env.TWILIO_AUTH_TOKEN = 'test_mock_auth_token_do_not_use';
  process.env.TWILIO_PHONE_NUMBER = '+15005550006';

  const firebaseApp = notificationService.initializeFirebaseAdmin();
  const realMessaging = getMessaging(firebaseApp);
  const messagingProto = Object.getPrototypeOf(realMessaging);
  const origSendEachForMulticast = messagingProto.sendEachForMulticast;
  const capturedFcmPayloads = [];

  messagingProto.sendEachForMulticast = async (payload) => {
    capturedFcmPayloads.push({
      tokens: [...(payload.tokens || [])],
      title: payload.notification?.title,
      body: payload.notification?.body,
      lang: payload.data?.lang,
      type: payload.data?.type,
      priority: payload.data?.priority
    });
    return {
      successCount: (payload.tokens || []).length,
      failureCount: 0,
      responses: (payload.tokens || []).map(() => ({ success: true, messageId: `mock_msg_${Date.now()}` }))
    };
  };

  let server = null;
  try {
    // 1. Fail-closed verification of Twilio safety gate
    assert.strictEqual(telecomAlertService.isTwilioConfigured(), true);
    assert.strictEqual(telecomAlertService.isTwilioDispatchEnabled(), false, 'Twilio MUST be disabled by default when ENABLE_TWILIO_DISPATCH is unset');
    process.env.ENABLE_TWILIO_DISPATCH = 'false';
    assert.strictEqual(telecomAlertService.isTwilioDispatchEnabled(), false);
    delete process.env.ENABLE_TWILIO_DISPATCH;

    // Seed 6 isolated farmers (1 per language), ALL with sms_enabled=TRUE and voice_call_enabled=TRUE!
    const langs = ['en', 'hi', 'kn', 'te', 'ta', 'ml'];
    const farmersByLang = {};
    for (let i = 0; i < langs.length; i++) {
      const lang = langs[i];
      const phone = `+91008${String(Date.now()).slice(-5)}${String(i).padStart(2, '0')}`;
      const r = await db.query(
        `INSERT INTO farmers (
           name, phone, password, city, state, district,
           latitude, longitude, is_verified, is_active, preferred_language, alert_preferences
         )
         VALUES ($1, $2, 'hash', 'Mandya', 'Karnataka', 'Mandya', 12.52, 76.89, TRUE, TRUE, $3, $4::jsonb)
         RETURNING id`,
        [
          `DecoupleFarmer_${RUN_ID}_${lang}`,
          phone,
          lang,
          JSON.stringify({ temperatureThreshold: 32, humidityThreshold: 70, windSpeedThreshold: 10, rainAlert: true })
        ]
      );
      const fid = r.rows[0].id;
      createdFarmerIds.push(fid);
      farmersByLang[lang] = fid;

      await db.query(
        `INSERT INTO notification_preferences (
           farmer_id, weather_alerts, crop_alerts, mandi_alerts, scheme_alerts,
           sms_enabled, voice_call_enabled, daily_paid_cap, critical_always
         )
         VALUES ($1, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, 5, TRUE)`,
        [fid]
      );
      await db.query(`INSERT INTO farmer_crops (farmer_id, crop_name) VALUES ($1, 'Tomato')`, [fid]);
      await db.query(
        `INSERT INTO notification_devices (farmer_id, fcm_token, device_type, is_active) VALUES ($1, $2, 'web', TRUE)`,
        [fid, `fcm_decouple_${RUN_ID}_${lang}`]
      );
    }

    const scopedFarmerModel = {
      countVerified: async () => createdFarmerIds.length,
      findVerifiedBatch: async ({ limit = 25 } = {}) => {
        const res = await db.query(
          `SELECT *,
             TO_CHAR(COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
           FROM farmers WHERE id = ANY($1::uuid[]) ORDER BY created_at ASC, id ASC LIMIT $2`,
          [createdFarmerIds, limit]
        );
        return res.rows.map((row) => {
          const f = Farmer.formatFarmer(row);
          f.cursorCreatedAt = row.cursor_created_at;
          return f;
        });
      },
      findById: Farmer.findById
    };

    // Start local HTTP app server for Notification History verification
    server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Test all 3 ALERTGUARD_DRY_RUN modes: 'true', 'false', and unset (undefined)
    const dryRunModes = [
      { label: 'ALERTGUARD_DRY_RUN=true', set: () => { process.env.ALERTGUARD_DRY_RUN = 'true'; } },
      { label: 'ALERTGUARD_DRY_RUN=false', set: () => { process.env.ALERTGUARD_DRY_RUN = 'false'; } },
      { label: 'ALERTGUARD_DRY_RUN=unset', set: () => { delete process.env.ALERTGUARD_DRY_RUN; } }
    ];

    for (let mIdx = 0; mIdx < dryRunModes.length; mIdx++) {
      const mode = dryRunModes[mIdx];
      mode.set();
      // Test Production-like NODE_ENV behavior where scheduler cron executes without dev bypass
      process.env.NODE_ENV = 'production';
      assert.strictEqual(telecomAlertService.isTwilioDispatchEnabled(), false, `Twilio must remain disabled in ${mode.label}`);

      // Clear previous test notifications/locks so each mode executes cleanly without dedupe collisions
      await db.query(`DELETE FROM in_app_notifications WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]);
      await db.query(`DELETE FROM seasonal_cache WHERE key = ANY($1::text[])`, [[SCHEDULER_LOCK_KEY, CHECKPOINT_KEY, RUN_STATUS_KEY]]);

      const fcmBefore = capturedFcmPayloads.length;

      // (a) Scheduled AlertGuard Weather + Crop alerts (HIGH/CRITICAL priorities!)
      const agStats = await runAlertGuardCheck({
        bypassInProcessCoalesce: true,
        batchSize: 10,
        farmerModel: scopedFarmerModel,
        weatherApiKey: 'mock-owm-key',
        httpGet: async () => ({
          data: {
            dt: Math.floor(Date.now() / 1000),
            main: { temp: 41, humidity: 88 },
            wind: { speed: 16 },
            weather: [{ main: 'Rain' }],
            rain: { '1h': 18 }
          }
        })
      });
      assert.strictEqual(agStats.checked, 6, `${mode.label}: AlertGuard must evaluate all 6 farmers`);
      assert(agStats.weatherAlertsTriggered >= 6, `${mode.label}: AlertGuard weather alerts must execute (${agStats.weatherAlertsTriggered})`);
      assert(agStats.cropAlertsTriggered >= 6, `${mode.label}: AlertGuard crop alerts must execute (${agStats.cropAlertsTriggered})`);

      // (b) CRITICAL priority direct sendSmartNotification to sms+voice opted-in Telugu farmer
      const critRes = await notificationService.sendSmartNotification(farmersByLang.te, {
        templateKey: 'WEATHER_CYCLONE',
        templateVars: { district: 'Mandya' },
        type: 'WEATHER',
        priority: 'CRITICAL',
        source: 'ALERT_GUARD',
        preventSpamHours: 0
      });
      assert.strictEqual(critRes.fcm?.sent, true, `${mode.label}: CRITICAL FCM must send`);
      assert.strictEqual(critRes.fcm?.successfulTokens, 1);

      // (c) Direct dispatchSmsAndVoiceAlert call (e.g. legacy caller) fails closed with 0 HTTP calls
      const directTwilioAttempt = await telecomAlertService.dispatchSmsAndVoiceAlert(farmersByLang.en, {
        phone: '+919876543210',
        crop: 'Tomato',
        message: 'Urgent test check',
        priority: 'CRITICAL',
        lang: 'en',
        smsEnabled: true,
        voiceEnabled: true
      });
      assert.strictEqual(directTwilioAttempt.dryRun, true, `${mode.label}: directSmsAndVoice must stay dryRun`);
      assert.strictEqual(directTwilioAttempt.twilioEnabled, false);
      assert.strictEqual(twilioHttpCalls.length, 0, `${mode.label}: zero Twilio HTTP calls permitted`);

      // (d) Subsidy Lifecycle Notifications across all 6 languages
      const subSummary = await dispatchSubsidyLifecycleNotifications([
        {
          schemeSlug: `decouple-scheme-${RUN_ID}-${mIdx}`,
          schemeName: 'PM-KISAN Mechanization Grant',
          stateScope: 'All India',
          templateKey: 'SUBSIDY_SCHEME_OPENED',
          deadlineText: '31 March 2027'
        }
      ], { targetFarmerIds: createdFarmerIds, persistInAppForTargets: true });
      assert.strictEqual(subSummary.dispatched, 6, `${mode.label}: all 6 farmers must receive subsidy FCM+in-app notification`);
      assert.strictEqual(subSummary.simulated, 0, `${mode.label}: subsidy dispatch must NOT simulate when dryRun is false`);

      // Verify Firebase FCM captured payloads across all 6 languages + CRITICAL + Subsidy + 0 Twilio calls
      const fcmThisMode = capturedFcmPayloads.slice(fcmBefore);
      assert(fcmThisMode.length >= 18, `${mode.label}: expected >=18 Firebase FCM payloads across weather+crop+subsidy+critical (got ${fcmThisMode.length})`);
      for (const lang of langs) {
        const forLang = fcmThisMode.filter(p => p.lang === lang);
        assert(forLang.length >= 3, `${mode.label}: expected >=3 FCM payloads for ${lang}`);
        for (const p of forLang) {
          assert(!RAW_ENUM_RE.test(`${p.title} ${p.body}`), `${mode.label}: Raw enum in FCM (${lang}): ${p.title} | ${p.body}`);
          if (lang !== 'en') {
            assert(NATIVE_SCRIPT_RE[lang].test(p.title) && NATIVE_SCRIPT_RE[lang].test(p.body),
              `${mode.label}: FCM payload missing ${lang} script: ${p.title} | ${p.body}`);
          }
        }
      }

      // (e) Verify in-app Notification History HTTP API returns isolated 6-language localized items
      for (const lang of langs) {
        const tok = jwt.sign({ id: farmersByLang[lang], role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });
        const histRes = await fetch(`${baseUrl}/api/notifications/history?limit=10`, {
          headers: { Authorization: `Bearer ${tok}` }
        });
        assert.strictEqual(histRes.status, 200);
        const histData = await histRes.json();
        assert(histData.notifications.length >= 3, `${mode.label}: expected >=3 stored history items for ${lang}`);
        for (const item of histData.notifications) {
          assert(!RAW_ENUM_RE.test(`${item.title} ${item.message}`), `${mode.label}: Raw enum in history (${lang}): ${item.title} | ${item.message}`);
          if (lang !== 'en') {
            assert(NATIVE_SCRIPT_RE[lang].test(item.title) && NATIVE_SCRIPT_RE[lang].test(item.message),
              `${mode.label}: History item not localized to ${lang}: ${item.title} | ${item.message}`);
          }
        }
      }

      assert.strictEqual(twilioHttpCalls.length, 0, `${mode.label}: Twilio HTTP calls MUST remain strictly 0`);
      results.push({
        mode: mode.label,
        pass: true,
        fcmDispatches: fcmThisMode.length,
        weatherTriggered: agStats.weatherAlertsTriggered,
        cropTriggered: agStats.cropAlertsTriggered,
        subsidyDispatched: subSummary.dispatched,
        twilioHttpCalls: twilioHttpCalls.length
      });
    }

    console.log('PASS [TWILIO_DRY_RUN_DECOUPLING_SUITE]', JSON.stringify(results, null, 2));
  } finally {
    axios.post = origAxiosPost;
    messagingProto.sendEachForMulticast = origSendEachForMulticast;
    process.env.TWILIO_ACCOUNT_SID = prevTwilioEnv.SID || '';
    process.env.TWILIO_AUTH_TOKEN = prevTwilioEnv.TOKEN || '';
    process.env.TWILIO_PHONE_NUMBER = prevTwilioEnv.FROM || '';
    if (prevTwilioEnv.DRY === undefined) delete process.env.ALERTGUARD_DRY_RUN;
    else process.env.ALERTGUARD_DRY_RUN = prevTwilioEnv.DRY;
    if (prevTwilioEnv.NODE_ENV === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevTwilioEnv.NODE_ENV;
    if (prevTwilioEnv.TWILIO_LIVE === undefined) delete process.env.ENABLE_TWILIO_DISPATCH;
    else process.env.ENABLE_TWILIO_DISPATCH = prevTwilioEnv.TWILIO_LIVE;

    if (server) await new Promise(r => server.close(r));
    await db.query(`DELETE FROM seasonal_cache WHERE key = ANY($1::text[])`, [[SCHEDULER_LOCK_KEY, CHECKPOINT_KEY, RUN_STATUS_KEY]]).catch(() => {});
    if (createdFarmerIds.length > 0) {
      await db.query(`DELETE FROM weather_alerts_log WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM notification_devices WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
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
    console.error('TWILIO DRY RUN DECOUPLING SUITE FAILED:', err);
    process.exit(1);
  });
