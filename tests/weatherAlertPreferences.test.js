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
const notificationService = require('../backend/services/notificationService');
const { formatTemplate, SUPPORTED_LANGUAGES } = require('../backend/services/notificationTemplates');
const weatherService = require('../backend/services/weatherService');
const { runAlertGuardCheck, SCHEDULER_LOCK_KEY, CHECKPOINT_KEY, RUN_STATUS_KEY, RUN_HISTORY_KEY } = require('../backend/scheduler/alertGuard');
const axios = require('axios');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Weather preference tests must run strictly on TEST_DATABASE_URL');

async function main() {
  await runMigration(testUrl);

  const RUN_ID = `wx_pref_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdFarmerIds = [];
  const results = [];

  async function createFarmer({ suffix, alertPrefs = null, weatherAlerts = true, lang = 'en' }) {
    const phone = `+91008${String(Date.now()).slice(-5)}${String(suffix).padStart(2, '0')}`;
    const res = await db.query(
      `INSERT INTO farmers (
         name, phone, password, city, state, district,
         latitude, longitude, is_verified, is_active, preferred_language, alert_preferences
       )
       VALUES ($1, $2, 'hash', 'Tumakuru', 'Karnataka', 'Tumakuru', 13.34, 77.11, TRUE, TRUE, $3, $4::jsonb)
       RETURNING id`,
      [
        `WX_Farmer_${RUN_ID}_${suffix}`,
        phone,
        lang,
        alertPrefs ? JSON.stringify(alertPrefs) : null
      ]
    );
    const id = res.rows[0].id;
    createdFarmerIds.push(id);
    await db.query(
      `INSERT INTO notification_preferences (farmer_id, weather_alerts, crop_alerts, mandi_alerts, critical_always)
       VALUES ($1, $2, TRUE, TRUE, TRUE)`,
      [id, weatherAlerts]
    );
    return id;
  }

  let server = null;
  try {
    // 1. All weather alerts enabled
    const evalAll = notificationService.evaluateWeatherConditions(
      { temp: 38, humidity: 85, wind: 18, rainfall: 12, isRaining: true },
      { temperatureThreshold: 35, humidityThreshold: 80, windSpeedThreshold: 15, rainAlert: true, windAlert: true },
      { weather_alerts: true }
    );
    assert.strictEqual(evalAll.suppressed, false);
    assert.deepStrictEqual(
      evalAll.conditions.map(c => c.condition).sort(),
      ['heavy_rain', 'humidity_high', 'temp_high', 'wind_high']
    );
    results.push({ test: '1_all_weather_alerts_enabled', pass: true, conditions: evalAll.conditions.map(c => c.condition) });

    // 2. All weather alerts disabled
    const evalDisabled = notificationService.evaluateWeatherConditions(
      { temp: 44, humidity: 95, wind: 25, rainfall: 40, isRaining: true },
      { temperatureThreshold: 35, rainAlert: false, windAlert: false },
      { weather_alerts: false }
    );
    assert.strictEqual(evalDisabled.suppressed, true);
    assert.strictEqual(evalDisabled.conditions.length, 0);
    results.push({ test: '2_all_weather_alerts_disabled', pass: true });

    // 3. Farmer with ONLY heavy-rain alerts enabled
    const fRainOnly = await createFarmer({
      suffix: 1,
      alertPrefs: { rainAlert: true, windAlert: false, heatAlert: false, humidityAlert: false, weatherAlertsEnabled: true }
    });
    const rainOnlyOut = await notificationService.sendWeatherAlert(fRainOnly, {
      temp: 42, humidity: 92, wind: 22, rainfall: 14, isRaining: true, district: 'Tumakuru'
    });
    assert.strictEqual(rainOnlyOut.suppressed, false);
    assert.strictEqual(rainOnlyOut.triggeredCount, 1);
    assert.deepStrictEqual(rainOnlyOut.triggeredConditions, ['heavy_rain']);
    results.push({ test: '3_heavy_rain_only_enabled', pass: true, triggered: rainOnlyOut.triggeredConditions });

    // 4. Farmer with ONLY extreme-heat alerts enabled
    const fHeatOnly = await createFarmer({
      suffix: 2,
      alertPrefs: { rainAlert: false, windAlert: false, heatAlert: true, humidityAlert: false, temperatureThreshold: 36 }
    });
    const heatOnlyOut = await notificationService.sendWeatherAlert(fHeatOnly, {
      temp: 41, humidity: 92, wind: 22, rainfall: 18, isRaining: true, district: 'Tumakuru'
    });
    assert.strictEqual(heatOnlyOut.suppressed, false);
    assert.strictEqual(heatOnlyOut.triggeredCount, 1);
    assert.deepStrictEqual(heatOnlyOut.triggeredConditions, ['temp_high']);
    results.push({ test: '4_extreme_heat_only_enabled', pass: true, triggered: heatOnlyOut.triggeredConditions });

    // 5. Custom thresholds honored (both higher threshold suppression and lower threshold triggering even during light rain)
    const fCustomHigh = await createFarmer({
      suffix: 3,
      alertPrefs: { temperatureThreshold: 41, humidityThreshold: 92, windSpeedThreshold: 22, rainAlert: true, windAlert: true }
    });
    const customSuppressed = await notificationService.sendWeatherAlert(fCustomHigh, {
      temp: 39, humidity: 85, wind: 18, rainfall: 0.8, isRaining: true, district: 'Tumakuru'
    });
    assert.strictEqual(customSuppressed.suppressed, true, '39C/85%/18ms must NOT trigger when custom thresholds are 41/92/22 and rainfall is 0.8mm light drizzle');

    const fCustomLow = await createFarmer({
      suffix: 4,
      alertPrefs: { temperatureThreshold: 32, humidityThreshold: 90, windSpeedThreshold: 20, rainAlert: true, windAlert: true }
    });
    const customLowerTrigger = await notificationService.sendWeatherAlert(fCustomLow, {
      temp: 34, humidity: 60, wind: 5, rainfall: 1.2, isRaining: true, district: 'Tumakuru'
    });
    assert.strictEqual(customLowerTrigger.suppressed, false, '34C (> custom 32C) must still trigger even when light rain is 1.2 mm/h');
    assert.deepStrictEqual(customLowerTrigger.triggeredConditions, ['temp_high']);
    results.push({ test: '5_custom_thresholds_honored', pass: true });

    // 6. Missing preferences use safe defaults (35 / 80 / 15 / rainAlert=true / windAlert=true)
    const evalDefaults = notificationService.evaluateWeatherConditions(
      { temp: 34, humidity: 75, wind: 10, rainfall: 1.0, isRaining: false },
      null,
      {}
    );
    assert.strictEqual(evalDefaults.suppressed, false);
    assert.strictEqual(evalDefaults.conditions.length, 0);
    assert.strictEqual(evalDefaults.effectivePrefs.temperatureThreshold, 35);
    assert.strictEqual(evalDefaults.effectivePrefs.humidityThreshold, 80);
    assert.strictEqual(evalDefaults.effectivePrefs.windSpeedThreshold, 15);
    const evalDefaultsHit = notificationService.evaluateWeatherConditions(
      { temp: 37, humidity: 82, wind: 16, rainfall: 10, isRaining: true },
      {},
      {}
    );
    assert.strictEqual(evalDefaultsHit.conditions.length, 4);
    results.push({ test: '6_missing_preferences_safe_defaults', pass: true });

    // 7 & 8. Light rain (< 2.5 mm/h) does NOT prevent moderate/heavy rain check OR extreme-heat / wind evaluation,
    // and light rain with isRaining=true does NOT fake a Heavy Rain alert!
    const lightRainWithHeat = notificationService.evaluateWeatherConditions(
      { temp: 39, humidity: 65, wind: 18, rainfall: 1.1, isRaining: true },
      { temperatureThreshold: 35, windSpeedThreshold: 15, rainAlert: true, windAlert: true },
      { weather_alerts: true }
    );
    assert.deepStrictEqual(
      lightRainWithHeat.conditions.map(c => c.condition).sort(),
      ['temp_high', 'wind_high'],
      'Light drizzle 1.1mm must not suppress heat/wind and must not produce a fake heavy_rain alert'
    );
    results.push({ test: '7_8_light_rain_does_not_suppress_or_fake_heavy_rain', pass: true });

    // 9. Multiple simultaneous weather conditions stored independently in DB
    const fMulti = await createFarmer({
      suffix: 5,
      alertPrefs: { temperatureThreshold: 35, humidityThreshold: 80, windSpeedThreshold: 15, rainAlert: true, windAlert: true }
    });
    const multiOut = await notificationService.sendWeatherAlert(fMulti, {
      temp: 40, humidity: 88, wind: 20, rainfall: 25, isRaining: true, district: 'Dharwad'
    });
    assert.strictEqual(multiOut.triggeredCount, 4, 'All 4 independent conditions must notify cleanly');
    const dbMulti = await db.query(
      `SELECT metadata->>'condition' AS cond, title FROM in_app_notifications WHERE farmer_id = $1 AND type = 'WEATHER'`,
      [fMulti]
    );
    assert.deepStrictEqual(
      dbMulti.rows.map(r => r.cond).sort(),
      ['heavy_rain', 'humidity_high', 'temp_high', 'wind_high']
    );
    results.push({ test: '9_multiple_simultaneous_conditions_independent', pass: true, count: dbMulti.rows.length });

    // 10. Missing or malformed weather data does not cause false alerts
    const malformed1 = notificationService.evaluateWeatherConditions(null, {}, {});
    const malformed2 = notificationService.evaluateWeatherConditions({ temp: 'bad', humidity: NaN, wind: '', rainfall: -5 }, {}, {});
    assert.strictEqual(malformed1.suppressed, true);
    assert.strictEqual(malformed2.suppressed, true);
    assert.strictEqual(malformed2.conditions.length, 0);
    results.push({ test: '10_malformed_or_missing_weather_safe', pass: true });

    // 11. Duplicate weather events deduplicated independently per condition
    const dedupeFirst = await notificationService.sendWeatherAlert(fMulti, {
      temp: 40, humidity: 88, wind: 20, rainfall: 25, isRaining: true, district: 'Dharwad'
    });
    assert.strictEqual(dedupeFirst.suppressed, true);
    assert.strictEqual(dedupeFirst.triggeredCount, 0);
    assert.strictEqual(dedupeFirst.suppressedCount, 4);

    // Distinct district/condition check: different condition on same farmer fires cleanly without collision
    const fSeparateCond = await createFarmer({
      suffix: 6,
      alertPrefs: { temperatureThreshold: 35, humidityThreshold: 80, windSpeedThreshold: 15, rainAlert: true, windAlert: true }
    });
    const firstWindOnly = await notificationService.sendWeatherAlert(fSeparateCond, {
      wind: 19, district: 'Mandya'
    });
    assert.strictEqual(firstWindOnly.triggeredCount, 1);
    const secondHeatOnSameDistrict = await notificationService.sendWeatherAlert(fSeparateCond, {
      temp: 40, district: 'Mandya'
    });
    assert.strictEqual(secondHeatOnSameDistrict.triggeredCount, 1, 'Distinct condition (temp_high vs wind_high) in same district must not be suppressed as duplicate');
    results.push({ test: '11_per_condition_dedupe_isolation', pass: true });

    // 12. All 6 language notification templates verified (no Marathi, localized non-empty titles)
    const renderedTitles = {};
    for (const lang of SUPPORTED_LANGUAGES) {
      const fLang = await createFarmer({ suffix: `L_${lang}`, lang });
      const tplRain = formatTemplate('WEATHER_RAIN', lang, { district: 'Guntur', hours: '3', rainfall: '18' });
      const tplHeat = formatTemplate('WEATHER_HEAT', lang, { district: 'Guntur', hours: '3', temp: '41' });
      const tplWind = formatTemplate('WEATHER_WIND', lang, { district: 'Guntur', hours: '3', wind: '20' });
      assert(tplRain.title && tplRain.body && tplHeat.title && tplWind.title);
      if (lang !== 'en') {
        assert(tplHeat.title !== formatTemplate('WEATHER_HEAT', 'en', { temp: '41' }).title, `Language ${lang} must produce localized title`);
      }
      const resLang = await notificationService.sendWeatherAlert(fLang, { temp: 41, district: 'Guntur' });
      assert.strictEqual(resLang.triggeredCount, 1);
      renderedTitles[lang] = resLang.notification.title;
    }
    assert.strictEqual(SUPPORTED_LANGUAGES.includes('mr'), false);
    results.push({ test: '12_six_language_templates_verified', pass: true, renderedTitles });

    // 13 & 14. Failed dispatch / push failure isolation + AlertGuard compatibility + farmer API route compatibility
    const fBatch1 = await createFarmer({
      suffix: 7,
      alertPrefs: { temperatureThreshold: 32, rainAlert: true, windAlert: true }
    });
    const fBatch2 = await createFarmer({
      suffix: 8,
      alertPrefs: { temperatureThreshold: 35, humidityThreshold: 80, windSpeedThreshold: 15, rainAlert: true, windAlert: true }
    });

    // Multi-condition light-rain check: heat + wind both fire independently under light rain
    const partialFailOut = await notificationService.sendWeatherAlert(fBatch1, {
      temp: 39,
      wind: 20,
      rainfall: 1.2, // light rain
      isRaining: true,
      district: 'Hassan',
      alertPreferences: { temperatureThreshold: 32, windSpeedThreshold: 15, rainAlert: true, windAlert: true },
      notificationPreferences: { weather_alerts: true }
    });
    assert.strictEqual(partialFailOut.triggeredCount, 2, 'Light rain + heat + wind should dispatch heat + wind independently');

    // Simulate failed push / notification dispatch on fBatch1 inside AlertGuard batch -> fBatch2 must STILL receive its alerts!
    let fBatch2WeatherCalls = 0;
    const origAxiosGet = axios.get;
    const origOwm = process.env.OPENWEATHER_API_KEY;
    process.env.OPENWEATHER_API_KEY = 'mock-wx-key';
    axios.get = async (url, cfg) => {
      if (String(url).includes('openweathermap.org')) {
        return {
          data: {
            dt: Math.floor(Date.now() / 1000),
            main: { temp: 39, humidity: 85 },
            wind: { speed: 18 },
            weather: [{ main: 'Rain' }],
            rain: { '1h': 1.2 } // Light drizzle must NOT prevent heat or wind alerts!
          }
        };
      }
      return origAxiosGet(url, cfg);
    };
    try {
      const isoRun = await runAlertGuardCheck({
        bypassInProcessCoalesce: true,
        forceLiveDispatchForTest: true,
        farmerModel: {
          countVerified: async () => 2,
          findVerifiedBatch: async ({ cursorId } = {}) => {
            if (cursorId) return [];
            const r = await db.query(
              `SELECT *, TO_CHAR(COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
               FROM farmers WHERE id = ANY($1::uuid[]) ORDER BY COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz) ASC, id ASC`,
              [[fBatch1, fBatch2]]
            );
            const FarmerModel = require('../backend/models/Farmer');
            return r.rows.map(row => {
              const fm = FarmerModel.formatFarmer(row);
              fm.cursorCreatedAt = row.cursor_created_at;
              return fm;
            });
          }
        },
        notificationSvc: {
          ...notificationService,
          sendWeatherAlert: async (fid, opts) => {
            if (String(fid) === String(fBatch1)) {
              throw new Error('Simulated FCM push gateway failure on farmer 1');
            }
            fBatch2WeatherCalls++;
            return notificationService.sendWeatherAlert(fid, opts);
          }
        }
      });
      assert.strictEqual(isoRun.checked, 2);
      assert(isoRun.failedCount >= 1, 'Failed push/dispatch on farmer 1 must be recorded');
      assert.strictEqual(fBatch2WeatherCalls, 1, 'Failure on farmer 1 must NOT interrupt farmer 2 evaluation');
      // 3 conditions on farmer 2: temp_high (39>35), wind_high (18>=15), humidity_high (85>=80)
      assert.strictEqual(isoRun.weatherAlertsTriggered, 3, `Expected 3 independent weather hazards on farmer 2 under light drizzle, got ${isoRun.weatherAlertsTriggered}`);
    } finally {
      axios.get = origAxiosGet;
      if (origOwm === undefined) delete process.env.OPENWEATHER_API_KEY;
      else process.env.OPENWEATHER_API_KEY = origOwm;
    }

    // API routes compatibility: PUT /api/farmer/alerts/:id (owner only + 403 cross-farmer) & check-instant
    server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const tok1 = jwt.sign({ id: fBatch1, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const crossPut = await fetch(`${baseUrl}/api/farmer/alerts/${fBatch2}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok1}` },
      body: JSON.stringify({ alertPreferences: { temperatureThreshold: 10 } })
    });
    assert.strictEqual(crossPut.status, 403, 'Client cannot override another farmer ID');

    const ownPut = await fetch(`${baseUrl}/api/farmer/alerts/${fBatch1}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok1}` },
      body: JSON.stringify({ alertPreferences: { temperatureThreshold: 36, rainAlert: true, windAlert: false } })
    });
    assert.strictEqual(ownPut.status, 200);
    const ownPutData = await ownPut.json();
    assert.strictEqual(ownPutData.success, true);

    results.push({ test: '13_14_alertguard_and_farmer_routes_compatible', pass: true });

    console.log('PASS [WEATHER_PREFERENCES_SUITE]', JSON.stringify(results, null, 2));
  } finally {
    if (server) await new Promise(r => server.close(r));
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
    console.error('WEATHER PREFERENCES SUITE FAILED:', err);
    process.exit(1);
  });
