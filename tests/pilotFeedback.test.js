const assert = require('assert');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const puppeteer = require('puppeteer-core');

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

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Tests must run strictly on TEST_DATABASE_URL');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function validPayload(overrides = {}) {
  return {
    clientSubmissionId: crypto.randomUUID(),
    formLanguage: 'en',
    preferredAppLanguage: 'en',
    meta: {
      farmerName: 'Test Pilot Farmer',
      villageDistrict: 'Mandya, Karnataka',
      testDate: '31/12/2026',
      deviceType: 'Android Mobile'
    },
    ratings: {
      reg_login: 5,
      dashboard: 4,
      mandi: 5,
      weather: 4,
      crop_alerts: 5,
      notif_lang: 5,
      news_subsidies: 4,
      marketplace: 4
    },
    comments: {
      mandi: 'Clear mandi rates'
    },
    problems: [0],
    otherProblem: '',
    suggestions: 'Add more vegetable varieties.',
    overallSatisfaction: 5,
    recommend: 'yes',
    website: '',
    ...overrides
  };
}

async function main() {
  await runMigration(testUrl);

  const createdFeedbackIds = [];
  let farmer = null;
  let adminId = null;
  const testRunTag = `pf_${crypto.randomBytes(4).toString('hex')}`;

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  try {
    // 1. Verify RLS lockdown on pilot_feedback
    const rlsRes = await db.query(
      `SELECT relrowsecurity FROM pg_class WHERE relname = 'pilot_feedback' LIMIT 1`
    );
    assert.strictEqual(rlsRes.rows[0]?.relrowsecurity, true, 'pilot_feedback RLS must be enabled');
    const privRes = await db.query(
      `SELECT grantee FROM information_schema.table_privileges
       WHERE table_name = 'pilot_feedback' AND grantee IN ('anon', 'authenticated', 'PUBLIC')`
    );
    assert.strictEqual(privRes.rows.length, 0, 'anon/authenticated/PUBLIC must have zero privileges on pilot_feedback');

    // Clear any leftover rate limit keys for localhost test IP
    await db.query(`DELETE FROM seasonal_cache WHERE key LIKE 'rl_v1_pilot_feedback:%'`);

    // Create disposable test farmer + disposable admin on TEST DB
    farmer = await Farmer.create({
      name: `Pilot Farmer ${testRunTag}`,
      phone: `989955${Math.floor(1000 + Math.random() * 8999)}`,
      password: 'TestPassword@123',
      state: 'Karnataka',
      district: 'Mandya',
      village: 'Maddur',
      city: 'Maddur',
      lat: 12.58,
      lng: 77.04,
      isVerified: true
    });
    const farmerToken = jwt.sign({ id: farmer.id, phone: farmer.phone, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });

    const admRes = await db.query(
      `INSERT INTO admins (name, email, mobile, password_hash, role, is_active)
       VALUES ($1, $2, $3, $4, 'ADMIN', true)
       RETURNING id`,
      [`Test Admin ${testRunTag}`, `${testRunTag}@krishivaani.test`, `9199${Math.floor(100000 + Math.random() * 899999)}`, 'not_used_for_login']
    );
    adminId = admRes.rows[0].id;
    const adminToken = jwt.sign({ id: adminId, role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    // 2. Anonymous feedback submission (Telugu + CSV injection test string)
    const anonPayload = validPayload({
      formLanguage: 'te',
      preferredAppLanguage: 'te',
      suggestions: `=SUM(1,1) మండి ధరలు బాగున్నాయి [${testRunTag}]`
    });
    const anonRes = await fetch(`${base}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(anonPayload)
    });
    assert.strictEqual(anonRes.status, 201, 'Anonymous Telugu submission must return 201');
    const anonJson = await anonRes.json();
    assert.strictEqual(anonJson.success, true);
    assert(anonJson.feedbackId, 'Submission must return feedbackId');
    createdFeedbackIds.push(anonJson.feedbackId);

    // 3. Idempotent replay (same clientSubmissionId -> 200 duplicatePrevented, no extra row)
    const replayRes = await fetch(`${base}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(anonPayload)
    });
    assert.strictEqual(replayRes.status, 200);
    const replayJson = await replayRes.json();
    assert.strictEqual(replayJson.duplicatePrevented, true);
    assert.strictEqual(replayJson.feedbackId, anonJson.feedbackId);

    // 4. Duplicate content cooldown (new UUID, identical payload -> 409)
    const dupContentPayload = { ...anonPayload, clientSubmissionId: crypto.randomUUID() };
    const dupRes = await fetch(`${base}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dupContentPayload)
    });
    assert.strictEqual(dupRes.status, 409, 'Identical content within 24h must return 409');
    const dupJson = await dupRes.json();
    assert.strictEqual(dupJson.duplicatePrevented, true);

    // 5. Validation & Privacy safeguards (Aadhaar, password credential, IFSC, honeypot, invalid rating)
    await db.query(`DELETE FROM seasonal_cache WHERE key LIKE 'rl_v1_pilot_feedback:%'`);
    const sensitiveCases = [
      validPayload({ suggestions: 'My Aadhaar is 2345 6789 0123' }),
      validPayload({ suggestions: 'password: MySecret123' }),
      validPayload({ otherProblem: 'IFSC SBIN0001234 account issue' }),
      validPayload({ website: 'http://spam-bot.invalid' }),
      validPayload({ ratings: { mandi: 9 } })
    ];
    for (const bad of sensitiveCases) {
      const badRes = await fetch(`${base}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bad)
      });
      assert.strictEqual(badRes.status, 400, `Blocked case must return 400: ${JSON.stringify(bad)}`);
    }

    // 6. Authenticated farmer submission (Hindi form + Tamil preferred language preserved)
    const authPayload = validPayload({
      formLanguage: 'hi',
      preferredAppLanguage: 'ta',
      suggestions: `बहुत उपयोगी ऐप है [${testRunTag}]`,
      overallSatisfaction: 4,
      recommend: 'maybe'
    });
    const authRes = await fetch(`${base}/api/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${farmerToken}`
      },
      body: JSON.stringify(authPayload)
    });
    assert.strictEqual(authRes.status, 201, 'Authenticated submission must return 201');
    const authJson = await authRes.json();
    createdFeedbackIds.push(authJson.feedbackId);

    const storedAuthRow = await db.query(
      `SELECT farmer_id, form_language, preferred_app_language, source_ip_hash
       FROM public.pilot_feedback WHERE id = $1`,
      [authJson.feedbackId]
    );
    assert.strictEqual(storedAuthRow.rows[0].farmer_id, farmer.id);
    assert.strictEqual(storedAuthRow.rows[0].preferred_app_language, 'ta');
    assert(/^[0-9a-f]{64}$/.test(storedAuthRow.rows[0].source_ip_hash), 'source_ip_hash must store SHA-256 hex digest, not raw IP');

    // 7. Rate limit enforcement (anonymous IP cap = 6 per hour)
    await db.query(`DELETE FROM seasonal_cache WHERE key LIKE 'rl_v1_pilot_feedback:%'`);
    let got429 = false;
    for (let i = 0; i < 8; i++) {
      const rlRes = await fetch(`${base}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validPayload({ suggestions: `Rate test ${i} ${testRunTag}` }))
      });
      const rlJson = await rlRes.json();
      if (rlJson.feedbackId) createdFeedbackIds.push(rlJson.feedbackId);
      if (rlRes.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.strictEqual(got429, true, 'Anonymous feedback endpoint must enforce 429 rate limit');

    // 8. Admin authorization checks (unauthenticated 401, farmer 403, admin 200 JSON + sanitized CSV)
    const unauthAdmin = await fetch(`${base}/api/admin/feedback`);
    assert.strictEqual(unauthAdmin.status, 401, 'Unauthenticated admin feedback GET must return 401');

    const farmerAdmin = await fetch(`${base}/api/admin/feedback`, {
      headers: { 'Authorization': `Bearer ${farmerToken}` }
    });
    assert.strictEqual(farmerAdmin.status, 403, 'Farmer token must receive 403 on admin feedback GET');

    const adminListRes = await fetch(`${base}/api/admin/feedback?lang=te&search=${encodeURIComponent(testRunTag)}`, {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    assert.strictEqual(adminListRes.status, 200);
    const adminListJson = await adminListRes.json();
    assert.strictEqual(adminListJson.success, true);
    assert(adminListJson.summary.totalAll >= 2);
    assert.strictEqual(adminListJson.items.length, 1);
    assert.strictEqual(adminListJson.items[0].id, anonJson.feedbackId);

    const csvRes = await fetch(`${base}/api/admin/feedback/export?search=${encodeURIComponent(testRunTag)}`, {
      headers: { 'Authorization': `Bearer ${adminToken}` }
    });
    assert.strictEqual(csvRes.status, 200);
    assert(csvRes.headers.get('content-type').includes('text/csv'), 'Export must return text/csv');
    const csvBuf = Buffer.from(await csvRes.arrayBuffer());
    assert(csvBuf[0] === 0xef && csvBuf[1] === 0xbb && csvBuf[2] === 0xbf, 'CSV export raw bytes must start with UTF-8 BOM (EF BB BF)');
    const csvText = csvBuf.slice(3).toString('utf8');
    assert(csvText.includes(`"'=SUM(1,1)`), 'CSV export must neutralize formula injection starting with =');
    assert(csvText.includes('बहुत उपयोगी ऐप है'), 'CSV export must preserve Unicode Hindi text');

    // 9. Headless Chrome UI, responsive viewports, 4-lang form, 6-lang homepage/footer integration, and browser submit
    await db.query(`DELETE FROM seasonal_cache WHERE key LIKE 'rl_v1_pilot_feedback:%'`);
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // Start from homepage in Tamil (ta), confirm feedback link navigates to feedback.html & preserves krishiLang='ta'
    await page.setViewport({ width: 1366, height: 820 });
    await page.goto(`${base}/index.html`, { waitUntil: 'networkidle2' });
    await page.evaluate(() => { localStorage.setItem('krishiLang', 'ta'); });
    await page.reload({ waitUntil: 'networkidle2' });

    const ctaHref = await page.$eval('#ctaFeedbackLink', (el) => el.getAttribute('href'));
    const footerHref = await page.$eval('#kvFooterFeedbackLink', (el) => el.getAttribute('href'));
    assert.strictEqual(ctaHref, 'feedback.html');
    assert.strictEqual(footerHref, 'feedback.html');

    await page.click('#ctaFeedbackLink');
    await page.waitForSelector('#pilotFeedbackForm', { timeout: 10000 });

    const preservedLang = await page.evaluate(() => localStorage.getItem('krishiLang'));
    assert.strictEqual(preservedLang, 'ta', 'Visiting feedback.html must preserve Tamil krishiLang');
    const fallbackNoticeText = await page.$eval('.kv-fb-notice', (el) => el.textContent.trim());
    assert(fallbackNoticeText.length > 10, 'Fallback notice must appear when opening from ta/ml');

    for (const vp of [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1366, height: 820 }
    ]) {
      await page.setViewport(vp);
      for (const l of ['en', 'hi', 'kn', 'te']) {
        await page.click(`.kv-fb-lang-pill[data-fb-lang="${l}"]`);
        const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(ov <= 0, `Horizontal overflow on feedback.html at ${vp.width}px in ${l}: ${ov}`);
      }
    }

    // Submit real browser form in Kannada -> persisted to TEST_DATABASE_URL
    await page.setViewport({ width: 390, height: 844 });
    await page.click('.kv-fb-lang-pill[data-fb-lang="kn"]');
    await page.click('[data-fb-rate-id="mandi"][data-fb-rate-val="5"]');
    await page.click('[data-fb-overall-val="5"]');
    await page.type('#fbSuggestions', `ಬ್ರೌಸರ್ ಪರೀಕ್ಷೆ ${testRunTag}`);
    await page.click('#fbSubmitBtn');
    await page.waitForSelector('.kv-fb-success-card', { timeout: 10000 });
    const uiFeedbackId = await page.$eval('.kv-fb-ref code', (el) => el.textContent.trim());
    assert(uiFeedbackId.length > 10, 'Browser confirmation screen must show saved feedback reference ID');
    createdFeedbackIds.push(uiFeedbackId);

    // Check Tamil/Malayalam homepage desktop nav still has zero horizontal overflow
    for (const l of ['ta', 'ml']) {
      await page.setViewport({ width: 1366, height: 820 });
      await page.evaluate((lang) => localStorage.setItem('krishiLang', lang), l);
      await page.goto(`${base}/index.html`, { waitUntil: 'networkidle2' });
      const homeOv = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(homeOv <= 0, `Homepage desktop overflow in ${l}: ${homeOv}`);
    }

    assert.strictEqual(pageErrors.length, 0, `Unexpected page errors: ${JSON.stringify(pageErrors)}`);
    await ctx.close();

    console.log('PILOT_FEEDBACK_ALL_INTEGRATION_AND_UI_TESTS_PASSED');
  } finally {
    if (createdFeedbackIds.length > 0) {
      await db.query(`DELETE FROM public.pilot_feedback WHERE id = ANY($1::uuid[])`, [createdFeedbackIds]).catch(() => {});
    }
    await db.query(`DELETE FROM seasonal_cache WHERE key LIKE 'rl_v1_pilot_feedback:%'`).catch(() => {});
    if (adminId) {
      await db.query(`DELETE FROM admins WHERE id = $1`, [adminId]).catch(() => {});
    }
    if (farmer && farmer.id) {
      await db.query(`DELETE FROM farmers WHERE id = $1`, [farmer.id]).catch(() => {});
    }
    await browser.close().catch(() => {});
    server.close();
    await db.pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('TEST_FAILED:', err);
  process.exit(1);
});
