const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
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
const {
  NOTIFICATION_TEMPLATES,
  SUPPORTED_LANGUAGES,
  RISK_LABELS_I18N,
  localizeRiskLabel,
  localizeCropName,
  formatTemplate,
  formatCustomNotification,
  localizeStoredNotification
} = require('../backend/services/notificationTemplates');
const { dispatchSmsAndVoiceAlert } = require('../backend/services/telecomAlertService');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Localization tests must run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || (
  fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe')
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
);

const NATIVE_SCRIPT_RE = {
  hi: /[\u0900-\u097F]/,
  kn: /[\u0C80-\u0CFF]/,
  te: /[\u0C00-\u0C7F]/,
  ta: /[\u0B80-\u0BFF]/,
  ml: /[\u0D00-\u0D7F]/
};

async function main() {
  await runMigration(testUrl);

  const RUN_ID = `nloc_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const createdFarmerIds = [];
  const results = [];

  async function createFarmer(suffix, lang = 'en') {
    const rand4 = String(Math.floor(1000 + Math.random() * 8999));
    const phone = `+91006${String(Date.now()).slice(-4)}${String(suffix).padStart(2, '0')}${rand4.slice(0, 1)}`;
    const res = await db.query(
      `INSERT INTO farmers (name, phone, password, city, state, district, latitude, longitude, is_verified, is_active, preferred_language)
       VALUES ($1, $2, 'hash', 'Bengaluru North', 'Karnataka', 'Bengaluru North', 13.08, 77.59, TRUE, TRUE, $3)
       RETURNING id`,
      [`LocFarmer_${RUN_ID}_${suffix}`, phone, lang]
    );
    const id = res.rows[0].id;
    createdFarmerIds.push(id);
    await db.query(
      `INSERT INTO notification_preferences (farmer_id, weather_alerts, crop_alerts, mandi_alerts, scheme_alerts, critical_always, mandi_crop_preferences)
       VALUES ($1, TRUE, TRUE, TRUE, TRUE, TRUE, '[{"crop":"Tomato","enabled":true}]'::jsonb)`,
      [id]
    );
    return id;
  }

  let server = null;
  let browser = null;
  try {
    // -----------------------------------------------------------------------
    // 1. All 6 languages x all templates + dynamic values + risk labels + fallbacks
    // -----------------------------------------------------------------------
    const sampleVarsByTemplate = {
      WEATHER_RAIN: { district: 'Bengaluru North', hours: '3', rainfall: '18' },
      WEATHER_RAIN_MODERATE: { district: 'Bengaluru North', hours: '3', rainfall: '5' },
      WEATHER_RAIN_EXTREME: { district: 'Bengaluru North', rainfall: '42' },
      WEATHER_HEAT: { district: 'Bengaluru North', temp: '42' },
      WEATHER_WIND: { district: 'Bengaluru North', wind: '28' },
      WEATHER_CYCLONE: { district: 'Bengaluru North' },
      CROP_DISEASE_RISK: { crop: 'Tomato', risk: 'fungal / humidity disease', district: 'Bengaluru North', humidity: '82' },
      IRRIGATION_ADVICE: { crop: 'Tomato', district: 'Bengaluru North' },
      MANDI_PRICE_SPIKE: { crop: 'Tomato', mandi: 'Tumakuru', price: '2400', change: '+18' },
      MANDI_PRICE_DROP: { crop: 'Tomato', mandi: 'Tumakuru', price: '1400', change: '-15' },
      GOVT_SCHEME: { schemeName: 'PM Fasal Bima Yojana' },
      SUBSIDY_SCHEME_OPENED: { schemeName: 'PM Fasal Bima Yojana', deadlineText: '28 Feb 2027' },
      SUBSIDY_DEADLINE_EXTENDED: { schemeName: 'PM Fasal Bima Yojana', deadlineText: '28 Feb 2027' },
      SUBSIDY_WINDOW_CLOSED: { schemeName: 'PM Fasal Bima Yojana', deadlineText: '28 Feb 2027' },
      SUBSIDY_DEADLINE_REMINDER: { schemeName: 'PM Fasal Bima Yojana', deadlineText: '28 Feb 2027', daysRemaining: '3' },
      SUBSIDY_OFFICIAL_ANNOUNCEMENT: { schemeName: 'PM Fasal Bima Yojana', summary: 'e-KYC' },
      TEST_NOTIFICATION: {},
      WELCOME: {},
      GENERIC_ALERT: {}
    };

    const templateMatrix = {};
    for (const lang of SUPPORTED_LANGUAGES) {
      templateMatrix[lang] = {};
      for (const tplKey of Object.keys(NOTIFICATION_TEMPLATES)) {
        const vars = sampleVarsByTemplate[tplKey] || {};
        const rendered = formatTemplate(tplKey, lang, vars);
        assert(rendered.title && rendered.body, `${tplKey}/${lang} must render non-empty title & body`);
        assert(!/\{|\}|undefined|null|NaN/.test(rendered.title + rendered.body), `${tplKey}/${lang} leaked placeholder/undefined`);
        if (lang !== 'en') {
          assert(NATIVE_SCRIPT_RE[lang].test(rendered.title), `${tplKey}/${lang} title must use ${lang} script`);
          assert(NATIVE_SCRIPT_RE[lang].test(rendered.body), `${tplKey}/${lang} body must use ${lang} script`);
          assert(!/fungal\s*\/\s*humidity\s*disease|fungal disease risk|heat stress/i.test(rendered.body), `${tplKey}/${lang} leaked raw English risk text: ${rendered.body}`);
        }
        if (vars.crop) {
          const localizedCrop = localizeCropName(vars.crop, lang);
          assert(rendered.body.includes(localizedCrop), `${tplKey}/${lang} must localize crop (${localizedCrop}): ${rendered.body}`);
        }
        if (vars.district) assert(rendered.body.includes(vars.district), `${tplKey}/${lang} must preserve district`);
        if (vars.humidity) assert(rendered.body.includes(vars.humidity), `${tplKey}/${lang} must preserve humidity`);
        if (vars.mandi) assert(rendered.body.includes(vars.mandi), `${tplKey}/${lang} must preserve mandi`);
        if (vars.price) assert(rendered.body.includes(vars.price), `${tplKey}/${lang} must preserve price`);
        if (vars.schemeName) assert(rendered.body.includes(vars.schemeName), `${tplKey}/${lang} must preserve schemeName`);
        templateMatrix[lang][tplKey] = rendered;
      }

      // Verify all risk labels translate cleanly
      for (const canonicalRisk of Object.keys(RISK_LABELS_I18N)) {
        const label = localizeRiskLabel(RISK_LABELS_I18N[canonicalRisk].en, lang, canonicalRisk);
        assert(label && label.length > 0);
        if (lang !== 'en') assert(NATIVE_SCRIPT_RE[lang].test(label), `Risk label ${canonicalRisk}/${lang} must be localized`);
      }

      // Unknown template & missing variables graceful fallback
      const unknownFallback = formatTemplate('NON_EXISTENT_TEMPLATE_KEY', lang, {});
      assert.strictEqual(unknownFallback.title, formatTemplate('GENERIC_ALERT', lang, {}).title);
      assert.strictEqual(unknownFallback.body, formatTemplate('GENERIC_ALERT', lang, {}).body);

      const missingVarOut = formatTemplate('CROP_DISEASE_RISK', lang, {});
      assert(!/\{|\}|undefined|\bcrop\b/i.test(missingVarOut.title + missingVarOut.body), `${lang} missing-var fallback leaked placeholder or literal "crop"`);
    }
    // Unsupported language falls back cleanly to English
    assert.strictEqual(
      formatTemplate('WEATHER_HEAT', 'xx_unsupported', { district: 'Bengaluru North', temp: '40' }).title,
      formatTemplate('WEATHER_HEAT', 'en', { district: 'Bengaluru North', temp: '40' }).title
    );
    results.push({ test: '1_all_6_languages_all_templates_and_fallbacks', pass: true, templateCount: Object.keys(NOTIFICATION_TEMPLATES).length });

    // -----------------------------------------------------------------------
    // 2. Multi-recipient same-event dispatch: each farmer gets their OWN language & FCM payload
    // -----------------------------------------------------------------------
    const farmersByLang = {};
    const fcmCapturesByToken = new Map();
    for (let i = 0; i < SUPPORTED_LANGUAGES.length; i++) {
      const lang = SUPPORTED_LANGUAGES[i];
      const fid = await createFarmer(10 + i, lang);
      farmersByLang[lang] = fid;
      const tok = `fcm_${RUN_ID}_multi_${lang}`;
      await notificationService.registerDeviceToken(fid, tok, 'web', `Chrome-${lang}`);
    }

    const mockFcm = {
      sendEachForMulticast: async (payload) => {
        for (const t of payload.tokens) {
          fcmCapturesByToken.set(t, payload);
        }
        return { successCount: payload.tokens.length, failureCount: 0, responses: payload.tokens.map(() => ({ success: true })) };
      }
    };

    const recipientIds = SUPPORTED_LANGUAGES.map(l => farmersByLang[l]);
    const multiDispatch = await notificationService.sendNotificationToUsers(recipientIds, {
      templateKey: 'CROP_DISEASE_RISK',
      templateVars: {
        crop: 'Tomato',
        risk: 'fungal / humidity disease',
        condition: 'humidity_high',
        district: 'Bengaluru North',
        humidity: '82'
      },
      type: 'CROP',
      priority: 'HIGH',
      source: 'AGRI_INTEL',
      actionUrl: '/crop-alerts.html',
      preventSpamHours: 0,
      fcmMessaging: mockFcm
    });
    assert.strictEqual(multiDispatch.length, SUPPORTED_LANGUAGES.length);

    for (const lang of SUPPORTED_LANGUAGES) {
      const fid = farmersByLang[lang];
      const rows = await notificationService.getNotificationHistory(fid, 5);
      assert.strictEqual(rows.length, 1, `Farmer ${lang} must have 1 stored notification`);
      const expected = formatTemplate('CROP_DISEASE_RISK', lang, {
        crop: 'Tomato',
        risk: 'fungal / humidity disease',
        condition: 'humidity_high',
        district: 'Bengaluru North',
        humidity: '82'
      });
      assert.strictEqual(rows[0].title, expected.title, `DB title mismatch for ${lang}`);
      assert.strictEqual(rows[0].message, expected.body, `DB body mismatch for ${lang}`);
      assert(rows[0].message.includes(localizeCropName('Tomato', lang)) && rows[0].message.includes('Bengaluru North') && rows[0].message.includes('82'));

      const tok = `fcm_${RUN_ID}_multi_${lang}`;
      const capturedFcm = fcmCapturesByToken.get(tok);
      assert(capturedFcm, `FCM payload must be generated for ${lang}`);
      assert.strictEqual(capturedFcm.notification.title, expected.title, `FCM notification.title mismatch for ${lang}`);
      assert.strictEqual(capturedFcm.notification.body, expected.body, `FCM notification.body mismatch for ${lang}`);
      assert.strictEqual(capturedFcm.webpush.notification.title, expected.title);
      assert.strictEqual(capturedFcm.webpush.notification.body, expected.body);
      assert.strictEqual(capturedFcm.data.lang, lang, `FCM data.lang must be ${lang}`);
      assert.strictEqual(capturedFcm.data.title, expected.title);
      assert.strictEqual(capturedFcm.data.body, expected.body);
    }
    results.push({ test: '2_multi_recipient_6_languages_in_app_and_fcm_isolated', pass: true });

    // -----------------------------------------------------------------------
    // 3. Language preference change updates subsequent notifications & preserves existing history
    // -----------------------------------------------------------------------
    server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const fSwitch = farmersByLang.te;
    const tokSwitch = jwt.sign({ id: fSwitch, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    // Insert a legacy English notification WITHOUT metadata.templateKey to test non-destructive historical localization
    const legacyTitle = '🔬 Tomato Disease Risk';
    const legacyBody = 'High fungal / humidity disease risk for Tomato in Bengaluru North (82% humidity).';
    const legacyIns = await db.query(
      `INSERT INTO in_app_notifications (farmer_id, title, message, type, priority, source, action_url, metadata, is_read, created_at)
       VALUES ($1, $2, $3, 'CROP', 'HIGH', 'AGRI_INTEL', '/crop-alerts.html', $4::jsonb, FALSE, NOW() - INTERVAL '2 hours')
       RETURNING id`,
      [fSwitch, legacyTitle, legacyBody, JSON.stringify({ crop: 'Tomato', district: 'Bengaluru North', humidity: 82, condition: 'humidity_high' })]
    );
    const legacyId = legacyIns.rows[0].id;

    // Fetch history while farmer is Telugu -> both historical English row & stored row must return Telugu, while DB row stays intact!
    const histTeRes = await fetch(`${baseUrl}/api/notifications/history?limit=10`, {
      headers: { Authorization: `Bearer ${tokSwitch}` }
    });
    assert.strictEqual(histTeRes.status, 200);
    const histTeData = await histTeRes.json();
    const legacyReturnedTe = histTeData.notifications.find(n => n.id === legacyId);
    assert(legacyReturnedTe, 'Legacy notification must appear in /history');
    assert(NATIVE_SCRIPT_RE.te.test(legacyReturnedTe.title), `Legacy title should localize to Telugu: ${legacyReturnedTe.title}`);
    assert(NATIVE_SCRIPT_RE.te.test(legacyReturnedTe.message), `Legacy message should localize to Telugu: ${legacyReturnedTe.message}`);
    assert(legacyReturnedTe.message.includes(localizeCropName('Tomato', 'te')) && legacyReturnedTe.message.includes('Bengaluru North') && legacyReturnedTe.message.includes('82'));
    assert(!/fungal|Tomato/i.test(legacyReturnedTe.message), 'Localized Telugu history must not leak English "fungal" or "Tomato"');

    // Verify PostgreSQL row was NOT modified or overwritten
    const dbCheckLegacy = await db.query(`SELECT title, message FROM in_app_notifications WHERE id = $1`, [legacyId]);
    assert.strictEqual(dbCheckLegacy.rows[0].title, legacyTitle, 'Existing DB notification title must stay intact');
    assert.strictEqual(dbCheckLegacy.rows[0].message, legacyBody, 'Existing DB notification message must stay intact');

    // Switch farmer language via PATCH /api/notifications/language to Kannada ('kn')
    const patchKn = await fetch(`${baseUrl}/api/notifications/language`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSwitch}` },
      body: JSON.stringify({ language: 'kn' })
    });
    assert.strictEqual(patchKn.status, 200);

    // Subsequent notifications must be stored in Kannada
    const afterSwitchWeather = await notificationService.sendWeatherAlert(fSwitch, {
      temp: 42,
      district: 'Bengaluru North',
      preventSpamHours: 0
    });
    assert.strictEqual(afterSwitchWeather.triggeredCount, 1);
    assert.strictEqual(afterSwitchWeather.notification.title, formatTemplate('WEATHER_HEAT', 'kn', { district: 'Bengaluru North', temp: '42' }).title);

    const afterSwitchMandi = await notificationService.triggerMandiPriceAlert(fSwitch, {
      crop: 'Tomato',
      mandi: 'Tumakuru',
      price: 2500,
      change: 16
    });
    assert(afterSwitchMandi && afterSwitchMandi.notification);
    assert(NATIVE_SCRIPT_RE.kn.test(afterSwitchMandi.notification.title));
    assert(NATIVE_SCRIPT_RE.kn.test(afterSwitchMandi.notification.message));

    // Subsidy notification dispatch must also localize into farmer's Kannada
    const afterSwitchSubsidy = await notificationService.sendSmartNotification(fSwitch, {
      templateKey: 'SUBSIDY_DEADLINE_REMINDER',
      templateVars: { schemeName: 'PM Fasal Bima Yojana', deadlineText: '28 Feb 2027', daysRemaining: '3' },
      type: 'SCHEME',
      priority: 'HIGH',
      source: 'SUBSIDIES_LIFECYCLE',
      actionUrl: '/subsidies.html',
      preventSpamHours: 0
    });
    assert(afterSwitchSubsidy && afterSwitchSubsidy.notification);
    assert(NATIVE_SCRIPT_RE.kn.test(afterSwitchSubsidy.notification.title));
    assert(afterSwitchSubsidy.notification.body || afterSwitchSubsidy.notification.message);
    assert(afterSwitchSubsidy.notification.message.includes('PM Fasal Bima Yojana'));

    // Custom /crop-alerts/send-alert route must also localize into farmer's Kannada
    const customCropSend = await fetch(`${baseUrl}/api/crop-alerts/send-alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokSwitch}` },
      body: JSON.stringify({
        crop: 'Tomato',
        condition: 'humidity_high',
        district: 'Bengaluru North',
        humidity: 82,
        message: 'High fungal / humidity disease risk for Tomato in Bengaluru North (82% humidity).',
        priority: 'HIGH'
      })
    });
    assert.strictEqual(customCropSend.status, 200);
    const customCropJson = await customCropSend.json();
    assert.strictEqual(customCropJson.success, true);

    // Read/unread functionality still works
    const markOne = await fetch(`${baseUrl}/api/notifications/${legacyId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokSwitch}` }
    });
    assert.strictEqual(markOne.status, 200);
    const unreadAfterOne = await notificationService.getUnreadNotificationCount(fSwitch);
    assert(unreadAfterOne >= 1);
    const markAll = await fetch(`${baseUrl}/api/notifications/read-all`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${tokSwitch}` }
    });
    assert.strictEqual(markAll.status, 200);
    assert.strictEqual(await notificationService.getUnreadNotificationCount(fSwitch), 0);

    // Pre-resolution catch fallback must retrieve recipient language (ta) rather than defaulting to 'en'
    let thrownOnce = false;
    const oneShotThrowingMeta = {};
    Object.defineProperty(oneShotThrowingMeta, 'district', {
      enumerable: true,
      get() {
        if (!thrownOnce) {
          thrownOnce = true;
          throw new Error('Simulated error before language resolution');
        }
        return 'Bengaluru North';
      }
    });
    const fFallbackTa = farmersByLang.ta;
    const fallbackTaRes = await notificationService.sendSmartNotification(fFallbackTa, {
      templateKey: 'WEATHER_HEAT',
      templateVars: { district: 'Bengaluru North', temp: '41' },
      type: 'WEATHER',
      priority: 'HIGH',
      metadata: oneShotThrowingMeta,
      preventSpamHours: 0
    });
    assert(fallbackTaRes && fallbackTaRes.notification, 'Catch fallback must still save notification');
    assert.strictEqual(fallbackTaRes.notification.metadata.lang, 'ta', 'Catch fallback must resolve farmer preferred_language=ta');
    assert.strictEqual(
      fallbackTaRes.notification.title,
      formatTemplate('WEATHER_HEAT', 'ta', { district: 'Bengaluru North', temp: '41' }).title
    );

    // Unsupported DB language falls back to English in catch path as well
    const fUnsupported = await createFarmer(88, 'xx');
    let thrownUnsupported = false;
    const oneShotUnsupportedMeta = {};
    Object.defineProperty(oneShotUnsupportedMeta, 'district', {
      enumerable: true,
      get() {
        if (!thrownUnsupported) {
          thrownUnsupported = true;
          throw new Error('Simulated error before unsupported lang resolution');
        }
        return 'Bengaluru North';
      }
    });
    const fallbackEnRes = await notificationService.sendSmartNotification(fUnsupported, {
      templateKey: 'WEATHER_HEAT',
      templateVars: { district: 'Bengaluru North', temp: '41' },
      type: 'WEATHER',
      priority: 'HIGH',
      metadata: oneShotUnsupportedMeta,
      preventSpamHours: 0
    });
    assert.strictEqual(fallbackEnRes.notification.metadata.lang, 'en');
    assert.strictEqual(
      fallbackEnRes.notification.title,
      formatTemplate('WEATHER_HEAT', 'en', { district: 'Bengaluru North', temp: '41' }).title
    );

    results.push({ test: '3_language_switch_subsequent_alerts_history_and_read_unread', pass: true });

    // -----------------------------------------------------------------------
    // 4. Service Worker browser notification options across all 6 languages
    // -----------------------------------------------------------------------
    const swCode = fs.readFileSync(path.join(__dirname, '../frontend/firebase-messaging-sw.js'), 'utf8');
    const swSandbox = {
      self: { location: { search: '', origin: 'http://127.0.0.1' }, addEventListener: () => {}, registration: { showNotification: () => {} } },
      importScripts: () => {},
      URLSearchParams,
      console
    };
    vm.runInNewContext(swCode, swSandbox);
    for (const lang of SUPPORTED_LANGUAGES) {
      const expected = formatTemplate('CROP_DISEASE_RISK', lang, { crop: 'Tomato', risk: 'fungal / humidity disease', district: 'Bengaluru North', humidity: '82' });
      const opts = swSandbox.buildNotificationOptions({
        lang,
        body: expected.body,
        actionUrl: '/crop-alerts.html',
        notificationId: '123'
      }, 'HIGH');
      assert.strictEqual(opts.body, expected.body);
      assert.strictEqual(opts.actions.length, 2);
      if (lang !== 'en') {
        assert(NATIVE_SCRIPT_RE[lang].test(opts.actions[0].title), `SW view action must be ${lang}`);
        assert(NATIVE_SCRIPT_RE[lang].test(opts.actions[1].title), `SW dismiss action must be ${lang}`);
      }
    }
    results.push({ test: '4_service_worker_browser_notification_6_languages', pass: true });

    // -----------------------------------------------------------------------
    // 5. Real headless Chrome E2E: setAppLanguage sync + Notification Center modal + CropAlertsHub
    // -----------------------------------------------------------------------
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();

    const fBrowser = farmersByLang.en;
    const tokBrowser = jwt.sign({ id: fBrowser, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    await page.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((fid, tok) => {
      localStorage.setItem('token', tok);
      localStorage.setItem('farmer', JSON.stringify({ id: fid, name: 'Test Farmer', preferred_language: 'en' }));
      localStorage.setItem('krishiLang', 'en');
    }, fBrowser, tokBrowser);

    await page.goto(`${baseUrl}/crop-alerts.html#guard`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.setAppLanguage === 'function' && typeof window.krishiFCM !== 'undefined');

    // Switch UI language to Telugu -> verify PATCH /api/notifications/language persists 'te' to DB!
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/notifications/language') && r.request().method() === 'PATCH' && r.status() === 200),
      page.evaluate(() => window.setAppLanguage('te'))
    ]);
    const dbLangAfterUiSwitch = await notificationService.getFarmerPreferredLanguage(fBrowser);
    assert.strictEqual(dbLangAfterUiSwitch, 'te', 'UI language switch must sync preferred_language=te to PostgreSQL');

    // Open Notification Center modal -> verify Telugu title, message, categories, and action button
    await page.evaluate(() => window.krishiFCM.openNotificationCenter());
    await page.waitForSelector('.notif-card-title', { timeout: 8000 });
    const teModalSnapshot = await page.evaluate(() => ({
      headerTitle: document.getElementById('notifCenterTitle')?.innerText || '',
      chips: Array.from(document.querySelectorAll('.notif-chip')).map(c => c.innerText.trim()),
      cardTitle: document.querySelector('.notif-card-title')?.innerText || '',
      cardBody: document.querySelector('.notif-card-body')?.innerText || '',
      actionBtn: document.querySelector('.notif-card-footer button')?.innerText || ''
    }));
    assert(NATIVE_SCRIPT_RE.te.test(teModalSnapshot.headerTitle), 'Modal header must be Telugu');
    assert(teModalSnapshot.chips.every(c => NATIVE_SCRIPT_RE.te.test(c)), `All category chips must be Telugu: ${teModalSnapshot.chips.join(', ')}`);
    assert(NATIVE_SCRIPT_RE.te.test(teModalSnapshot.cardTitle), `Card title must be Telugu: ${teModalSnapshot.cardTitle}`);
    assert(NATIVE_SCRIPT_RE.te.test(teModalSnapshot.cardBody), `Card body must be Telugu: ${teModalSnapshot.cardBody}`);
    assert(teModalSnapshot.cardBody.includes(localizeCropName('Tomato', 'te')) && teModalSnapshot.cardBody.includes('Bengaluru North') && teModalSnapshot.cardBody.includes('82'));
    assert(!/View Alerts|Open Mandi|Read News|\bOpen\b/i.test(teModalSnapshot.actionBtn), `Action button must not be English: ${teModalSnapshot.actionBtn}`);
    assert(NATIVE_SCRIPT_RE.te.test(teModalSnapshot.actionBtn), `Action button must be Telugu: ${teModalSnapshot.actionBtn}`);

    // Switch language dynamically to Malayalam while modal is open -> modal updates to Malayalam!
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/notifications/history') && r.url().includes('lang=ml') && r.status() === 200),
      page.evaluate(() => window.setAppLanguage('ml'))
    ]);
    await page.waitForFunction(() => /[\u0D00-\u0D7F]/.test(document.querySelector('.notif-card-body')?.innerText || ''), { timeout: 6000 });
    const mlModalSnapshot = await page.evaluate(() => ({
      cardTitle: document.querySelector('.notif-card-title')?.innerText || '',
      cardBody: document.querySelector('.notif-card-body')?.innerText || '',
      actionBtn: document.querySelector('.notif-card-footer button')?.innerText || ''
    }));
    assert(NATIVE_SCRIPT_RE.ml.test(mlModalSnapshot.cardTitle) && NATIVE_SCRIPT_RE.ml.test(mlModalSnapshot.cardBody));
    assert(NATIVE_SCRIPT_RE.ml.test(mlModalSnapshot.actionBtn));

    // Verify foreground toast helper displays localized message
    await page.evaluate(() => {
      window.krishiFCM.handleForegroundMessage({
        notification: { title: '🔬 Tomato తెగులు ప్రమాదం', body: 'Bengaluru North లో 82% తేమ వల్ల Tomato కు శిలీంధ్ర / తేమ తెగులు ప్రమాదం.' },
        data: { lang: 'te', priority: 'HIGH', actionUrl: '/crop-alerts.html' }
      });
    });

    // Verify CropAlertsHub alert history renders localized priority, source badge & message in Telugu
    await page.evaluate(() => window.CropAlertsHub.loadAlertHistory('te', { force: true }));
    await page.waitForFunction(() => /[\u0C00-\u0C7F]/.test(document.getElementById('alertHistoryList')?.innerText || ''), { timeout: 6000 });
    const historyHtmlText = await page.evaluate(() => document.getElementById('alertHistoryList')?.innerText || '');
    assert(NATIVE_SCRIPT_RE.te.test(historyHtmlText), 'CropAlertsHub alert history must render in Telugu');

    // Mobile (390px) & Desktop (1366px) Notification Center rendering across all 6 languages
    for (const vp of [{ width: 390, height: 844 }, { width: 1366, height: 860 }]) {
      await page.setViewport(vp);
      for (const l of SUPPORTED_LANGUAGES) {
        await page.evaluate((lang) => window.setAppLanguage(lang), l);
        await new Promise(r => setTimeout(r, 120));
        await page.evaluate(() => window.krishiFCM.openNotificationCenter());
        await page.waitForSelector('.notif-modal-box', { timeout: 5000 });
        const uiCheck = await page.evaluate(() => ({
          title: document.getElementById('notifCenterTitle')?.innerText || '',
          ov: document.documentElement.scrollWidth - window.innerWidth
        }));
        if (l !== 'en') assert(NATIVE_SCRIPT_RE[l].test(uiCheck.title), `Modal title at ${vp.width}px must be ${l}`);
        assert(uiCheck.ov <= 0, `Horizontal overflow on Notification Center at ${vp.width}px (${l}): ${uiCheck.ov}`);
        await page.evaluate(() => window.krishiFCM.closeNotificationCenter());
        await new Promise(r => setTimeout(r, 100));
      }
    }

    // -----------------------------------------------------------------------
    // 6. Extended regression checks: crop names, subsidy fallbacks, custom alerts, SMS prefix, signup & login sync
    // -----------------------------------------------------------------------
    // 6a. Crop & Subsidy fallbacks in all 5 regional languages
    for (const l of SUPPORTED_LANGUAGES.filter(x => x !== 'en')) {
      for (const c of ['Tomato', 'Rice (Paddy)', 'Wheat', 'Potato', 'Onion']) {
        const locCrop = localizeCropName(c, l);
        assert(NATIVE_SCRIPT_RE[l].test(locCrop), `Crop ${c} must translate to ${l}: ${locCrop}`);
      }
      const sRem = formatTemplate('SUBSIDY_DEADLINE_REMINDER', l, { schemeName: 'PM-KISAN' });
      const sOpen = formatTemplate('SUBSIDY_SCHEME_OPENED', l, { schemeName: 'PM-KISAN' });
      const sAnn = formatTemplate('SUBSIDY_OFFICIAL_ANNOUNCEMENT', l, { schemeName: 'PM-KISAN' });
      assert(!/\bfew\b|official portal schedule|latest notice/i.test(`${sRem.title} ${sRem.body} ${sOpen.body} ${sAnn.body}`), `Subsidy fallback leaked English in ${l}`);
    }

    // 6b. POST /api/crop-alerts/send-alert without explicit condition still localizes into recipient's DB language
    const tokMl = jwt.sign({ id: farmersByLang.ml, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const sendNoCondRes = await fetch(`${baseUrl}/api/crop-alerts/send-alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokMl}` },
      body: JSON.stringify({
        crop: 'Rice',
        district: 'Thrissur',
        message: 'Inspect lower leaves carefully for bacterial leaf spot.',
        priority: 'HIGH'
      })
    });
    assert.strictEqual(sendNoCondRes.status, 200);
    const mlHistLatest = (await notificationService.getNotificationHistory(farmersByLang.ml, 1))[0];
    assert(NATIVE_SCRIPT_RE.ml.test(mlHistLatest.title) && NATIVE_SCRIPT_RE.ml.test(mlHistLatest.message), 'Crop alert without condition must localize cleanly');
    assert(!/Inspect lower leaves|\bRice\b|സാധ്യത സാധ്യത/i.test(mlHistLatest.message), `Must not leave English crop/advice or duplicate risk word in Malayalam: ${mlHistLatest.message}`);

    // 6c. Localized SMS prefix (dry-run simulation)
    const smsTe = await dispatchSmsAndVoiceAlert(farmersByLang.te, {
      phone: '9876543210',
      crop: 'Tomato',
      message: 'భారీ వర్షం హెచ్చరిక',
      priority: 'HIGH',
      lang: 'te',
      smsEnabled: true,
      forceSimulate: true
    });
    assert(smsTe.sms.preview.startsWith('కృషి వాణి: '), `SMS preview must use localized Telugu prefix: ${smsTe.sms.preview}`);

    // 6d. Registration persists selected language & login overwrites stale browser krishiLang with DB preferred_language
    const regPhone = `98997${String(Math.floor(10000 + Math.random() * 89999))}`;
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `RegLang_${RUN_ID}`,
        phone: regPhone,
        password: 'TestPassword@123',
        state: 'Karnataka',
        city: 'Mandya',
        preferredLanguage: 'kn'
      })
    });
    assert.strictEqual(regRes.status, 201);
    const regData = await regRes.json();
    createdFarmerIds.push(regData.farmer.id);
    assert.strictEqual(regData.farmer.preferred_language, 'kn', 'Registration must persist preferred_language=kn');

    // Unsupported language during registration safely falls back to English
    const regUnsupportedPhone = `98998${String(Math.floor(10000 + Math.random() * 89999))}`;
    const regUnsupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: `RegUnsup_${RUN_ID}`,
        phone: regUnsupportedPhone,
        password: 'TestPassword@123',
        state: 'Karnataka',
        city: 'Mandya',
        preferredLanguage: 'zz_invalid'
      })
    });
    assert.strictEqual(regUnsupRes.status, 201);
    const regUnsupData = await regUnsupRes.json();
    createdFarmerIds.push(regUnsupData.farmer.id);
    assert.strictEqual(regUnsupData.farmer.preferred_language, 'en', 'Unsupported signup language must fall back to English');

    // Browser test on login.html: logout previous session, set stale krishiLang='en', login as kn DB user -> DB preferred_language must win!
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('krishiLang', 'en'); });
    await page.goto(`${baseUrl}/login.html`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('#phone', { timeout: 6000 });
    await page.evaluate(() => localStorage.setItem('krishiLang', 'en'));
    await page.type('#phone', regPhone);
    await page.type('#password', 'TestPassword@123');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
      page.click('#loginSubmitBtn')
    ]);
    await page.waitForFunction(() => document.documentElement.lang === 'kn', { timeout: 6000 });
    const postLoginState = await page.evaluate(() => ({
      krishiLang: localStorage.getItem('krishiLang'),
      docLang: document.documentElement.lang,
      farmerLang: JSON.parse(localStorage.getItem('farmer') || '{}').preferred_language
    }));
    assert.strictEqual(postLoginState.krishiLang, 'kn', 'Login must sync localStorage.krishiLang to DB preferred_language');
    assert.strictEqual(postLoginState.docLang, 'kn');
    assert.strictEqual(postLoginState.farmerLang, 'kn');

    // Reload browser -> saved preference persists after refresh
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.lang === 'kn', { timeout: 6000 });
    assert.strictEqual(await page.evaluate(() => document.documentElement.lang), 'kn', 'Language must persist across refresh');

    await ctx.close();

    // 7. Comprehensive raw-enum sanitization across all condition/risk enums & all 6 languages + canonical metadata preservation
    const {
      formatCustomNotification: formatCustomNotifFn,
      localizeStoredNotification: localizeStoredFn
    } = require('../backend/services/notificationTemplates');
    const allConditionAndRiskEnums = [
      'WEATHER_RAIN', 'WEATHER_RAIN_MODERATE', 'WEATHER_RAIN_EXTREME',
      'WEATHER_HEAT', 'WEATHER_WIND', 'WEATHER_CYCLONE',
      'CROP_DISEASE_RISK', 'IRRIGATION_ADVICE',
      'humidity_high', 'fungal_risk', 'temp_high', 'temp_low',
      'wind_high', 'heavy_rain', 'moderate_rain', 'extreme_rain',
      'cyclone', 'waterlogging', 'soil_moisture_low', 'irrigation',
      'blast_disease', 'rust_disease', 'blight_disease', 'pest_risk',
      'field_risk', 'UNKNOWN_INTERNAL_ENUM_XYZ'
    ];
    const RAW_ENUM_RE = /\b(?:WEATHER_[A-Z0-9_]+|CROP_DISEASE_RISK|IRRIGATION_ADVICE|UNKNOWN_INTERNAL_ENUM_XYZ|humidity_high|fungal_risk|temp_high|temp_low|wind_high|heavy_rain|moderate_rain|extreme_rain|soil_moisture_low|blast_disease|rust_disease|blight_disease|pest_risk|field_risk)\b/;

    for (const lang of SUPPORTED_LANGUAGES) {
      for (const enumCode of allConditionAndRiskEnums) {
        const localizedRisk = localizeRiskLabel(enumCode, lang, enumCode);
        assert(!RAW_ENUM_RE.test(localizedRisk), `Raw enum leaked in localizeRiskLabel(${enumCode}, ${lang}): ${localizedRisk}`);
        const renderedTpl = formatTemplate('CROP_DISEASE_RISK', lang, {
          crop: 'Tomato',
          district: 'Mandya',
          risk: enumCode,
          condition: enumCode
        });
        assert(!RAW_ENUM_RE.test(renderedTpl.title) && !RAW_ENUM_RE.test(renderedTpl.body),
          `Raw enum leaked in CROP_DISEASE_RISK (${enumCode}, ${lang}): ${renderedTpl.body}`);
        const customOut = formatCustomNotifFn({
          lang,
          type: 'CROP',
          priority: 'HIGH',
          crop: 'Tomato',
          district: 'Mandya',
          title: `Alert ${enumCode}`,
          message: `Condition ${enumCode} observed`
        });
        assert(!RAW_ENUM_RE.test(customOut.title) && !RAW_ENUM_RE.test(customOut.body),
          `Raw enum leaked in formatCustomNotification (${enumCode}, ${lang}): ${customOut.title} | ${customOut.body}`);
        const legacyStored = localizeStoredFn({
          title: '🔬 Tomato Disease Risk',
          message: `High ${enumCode} risk for Tomato in Mandya. See recommended steps in the app.`,
          type: 'CROP',
          priority: 'HIGH',
          metadata: { lang, templateKey: 'CROP_DISEASE_RISK', templateVars: { crop: 'Tomato', district: 'Mandya', risk: enumCode, condition: enumCode } }
        }, lang);
        assert(!RAW_ENUM_RE.test(legacyStored.title) && !RAW_ENUM_RE.test(legacyStored.message),
          `Raw enum leaked in localizeStoredNotification (${enumCode}, ${lang}): ${legacyStored.message}`);
      }
    }

    // Live HTTP POST /api/crop-alerts/send-alert with enum condition strings across all 6 isolated farmers
    const liveEnumCases = [
      { lang: 'en', crop: 'Tomato', condition: 'WEATHER_RAIN', message: 'Heavy rain risk for Tomato in Mandya.' },
      { lang: 'hi', crop: 'Wheat', condition: 'IRRIGATION_ADVICE', message: 'IRRIGATION_ADVICE check for Wheat in Mandya.' },
      { lang: 'kn', crop: 'Rice', condition: 'CROP_DISEASE_RISK', message: 'CROP_DISEASE_RISK alert for Rice in Mandya.' },
      { lang: 'te', crop: 'Onion', condition: 'WEATHER_HEAT', message: 'WEATHER_HEAT warning in Mandya.' },
      { lang: 'ta', crop: 'Cotton', condition: 'WEATHER_WIND', message: 'WEATHER_WIND warning in Mandya.' },
      { lang: 'ml', crop: 'Tomato', condition: 'fungal_risk', message: 'fungal_risk alert for Tomato in Mandya.' }
    ];
    for (const c of liveEnumCases) {
      const fId = farmersByLang[c.lang];
      const fTok = jwt.sign({ id: fId, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });
      const patchRes = await fetch(`${baseUrl}/api/notifications/language`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fTok}` },
        body: JSON.stringify({ language: c.lang })
      });
      assert.strictEqual(patchRes.status, 200);
      const sendRes = await fetch(`${baseUrl}/api/crop-alerts/send-alert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${fTok}` },
        body: JSON.stringify({ crop: c.crop, district: 'Mandya', condition: c.condition, message: c.message })
      });
      assert.strictEqual(sendRes.status, 200, `Live enum send-alert failed for ${c.lang}`);
      const hRes = await fetch(`${baseUrl}/api/notifications/history?limit=1`, {
        headers: { Authorization: `Bearer ${fTok}` }
      });
      const hData = await hRes.json();
      const latest = hData.notifications[0];
      assert(latest, `Expected latest notification for ${c.lang}`);
      assert(!RAW_ENUM_RE.test(latest.title) && !RAW_ENUM_RE.test(latest.message),
        `Live notification exposed raw enum (${c.lang}, ${c.condition}): ${latest.title} | ${latest.message}`);
      if (c.lang !== 'en') {
        assert(NATIVE_SCRIPT_RE[c.lang].test(latest.title) && NATIVE_SCRIPT_RE[c.lang].test(latest.message),
          `Live notification missing ${c.lang} script: ${latest.title} | ${latest.message}`);
      } else {
        assert(/[A-Za-z]{4,}/.test(latest.title) && /[A-Za-z]{4,}/.test(latest.message),
          `Live English notification invalid: ${latest.title} | ${latest.message}`);
      }
      // Canonical backend metadata.condition preserved!
      assert.strictEqual(latest.metadata?.condition, c.condition, `Canonical metadata.condition altered for ${c.condition}`);
    }

    results.push({ test: '5_chrome_e2e_language_sync_modal_actions_and_history', pass: true });
    results.push({ test: '6_crop_subsidy_sms_signup_login_lifecycle_fixes', pass: true });
    results.push({ test: '7_zero_raw_enum_exposure_all_conditions_all_6_langs', pass: true, enumsTested: allConditionAndRiskEnums.length });

    console.log('PASS [NOTIFICATION_LOCALIZATION_SUITE]', JSON.stringify(results, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) await new Promise(r => server.close(r));
    if (createdFarmerIds.length > 0) {
      await db.query(`DELETE FROM notification_devices WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM in_app_notifications WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM notification_preferences WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM weather_alerts_log WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
      await db.query(`DELETE FROM farmers WHERE id = ANY($1::uuid[])`, [createdFarmerIds]).catch(() => {});
    }
    await db.pool?.end?.().catch(() => {});
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('NOTIFICATION LOCALIZATION SUITE FAILED:', err);
    process.exit(1);
  });
