const assert = require('assert');
const crypto = require('crypto');
const bcrypt = require('bcrypt');

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch (_) {
  puppeteer = require('c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani/node_modules/puppeteer-core');
}

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');

// SAFETY FIRST: Bind TEST_DATABASE_URL strictly before loading db or server
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Regression test MUST run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  console.log('[STAGE] Running migrations...');
  await runMigration(testUrl);

  const phone = `9899${Date.now().toString().slice(-6)}`;
  const passwordPlain = 'Step5Test@2026';
  const passwordHash = await bcrypt.hash(passwordPlain, 10);

  console.log('[STAGE] Seeding fake test farmer...');
  const farmer = (await db.query(
    `INSERT INTO farmers (name, phone, password, city, state, latitude, longitude, is_verified, is_active, preferred_language)
     VALUES ($1, $2, $3, 'Tumakuru', 'Karnataka', 13.3392, 77.1140, true, true, 'en')
     RETURNING id, name, phone`,
    [`Step5Farmer_${RUN_ID}`, phone, passwordHash]
  )).rows[0];

  // Seed 1 fake sample mandi price row in TEST_DATABASE_URL so marketplace/mandi has real row rendering too
  const fakeMandiRes = await db.query(
    `INSERT INTO market_prices (commodity, state, district, market, min_price, max_price, modal_price, price_date)
     VALUES ($1, 'Karnataka', 'Tumakuru', 'Tumakuru APMC', 2100, 2400, 2250, CURRENT_DATE)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [`Ragi_${RUN_ID.slice(-4)}`]
  ).catch(() => ({ rows: [] }));
  const seededMandiId = fakeMandiRes.rows[0]?.id || null;

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log('[STAGE] Test server listening on', baseUrl);

  const results = [];
  const record = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name} -> ${detail}`);
    if (!ok) process.exitCode = 1;
  };

  let browser;
  const pageErrors = [];
  const leaked4000Requests = [];
  const unexpected5xx = [];
  const observedApiCalls = [];

  try {
    console.log('[STAGE] Launching Chrome...');
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(15000);
    await page.setViewport({ width: 1280, height: 800 });

    page.on('dialog', async d => {
      console.log('[DIALOG]', d.type(), d.message());
      await d.dismiss().catch(() => {});
    });
    page.on('pageerror', err => pageErrors.push(`${page.url()}: ${err.message}`));
    page.on('request', req => {
      const url = req.url();
      if (url.startsWith('http://localhost:4000')) {
        leaked4000Requests.push(`${page.url()} -> ${url}`);
      }
      if (url.startsWith(`${baseUrl}/api/`)) {
        observedApiCalls.push(url.replace(baseUrl, ''));
      }
    });
    page.on('response', resp => {
      const url = resp.url();
      if (url.startsWith(`${baseUrl}/api/`) && resp.status() >= 500) {
        unexpected5xx.push(`${resp.status()} ${url.replace(baseUrl, '')}`);
      }
    });

    // Warm server & DB before login form submit (login.html has a 4s client timeout)
    console.log('[STAGE] Warming API & DB...');
    await fetch(`${baseUrl}/api-status`, { signal: AbortSignal.timeout(8000) }).catch(() => {});

    // 1. Login via UI + verify API_BASE_URL === '/api'
    console.log('[STAGE] 1a goto login.html');
    await page.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
    console.log('[STAGE] 1b eval API_BASE_URL');
    const apiBaseOnLogin = await page.evaluate(() => window.API_BASE_URL);
    console.log('[STAGE] 1c typing credentials');
    await page.type('#phone', phone);
    await page.type('#password', passwordPlain);
    console.log('[STAGE] 1d submitting login');
    await page.click('#loginSubmitBtn');
    await page.waitForFunction(() => window.location.pathname.includes('dashboard.html'), { timeout: 12000 });
    await sleep(1800);
    console.log('[STAGE] 1e logged in ->', page.url());
    const afterLoginUrl = page.url();
    const tokenSaved = await page.evaluate(() => Boolean(localStorage.getItem('token')));
    record(
      '1. Login UI + API_BASE_URL routing',
      apiBaseOnLogin === '/api' && afterLoginUrl.includes('/dashboard.html') && tokenSaved,
      `API_BASE_URL=${apiBaseOnLogin}, landed=${afterLoginUrl}, token=${tokenSaved}`
    );

    // 2. Dashboard checks (profile sync, weather/advisory, notifications bell, Farm Accounts card)
    console.log('[STAGE] 2 Dashboard checks...');
    await sleep(600);
    const dashState = await page.evaluate(() => ({
      navName: document.getElementById('navProfileName')?.textContent?.trim() || '',
      hasCta: Boolean(document.getElementById('btnOpenFarmAccounts')),
      hasSeasonal: Boolean(document.getElementById('seasonalCropsGrid') || document.getElementById('cropsList') || document.body.textContent.includes('Seasonal')),
      hasBell: Boolean(document.getElementById('notificationBellBtn'))
    }));
    await page.click('#notificationBellBtn');
    await sleep(400);
    const notifModalDisplay = await page.$eval('#notificationCenterModal', el => getComputedStyle(el).display);
    const dashApisOk = observedApiCalls.some(u => u.startsWith('/api/auth/me')) && observedApiCalls.some(u => u.startsWith('/api/weather/current'));
    record(
      '2. Dashboard + Notification Center + API calls',
      dashState.hasCta && dashState.hasBell && notifModalDisplay !== 'none' && dashApisOk,
      `farmer=${dashState.navName}, modalDisplay=${notifModalDisplay}, apiSample=${observedApiCalls.slice(0, 6).join(', ')}`
    );

    // 3. Marketplace & Mandi checks
    console.log('[STAGE] 3 Marketplace checks...');
    await page.goto(`${baseUrl}/marketplace.html`, { waitUntil: 'domcontentloaded' });
    await sleep(1400);
    const sellPill = await page.$('#mktQuickTypePills .mkt-type-pill[data-market-type="sell"]');
    if (sellPill) {
      await sellPill.click();
      await sleep(1000);
    }
    const mktApisOk =
      observedApiCalls.some(u => u.startsWith('/api/market-prices/states')) &&
      observedApiCalls.some(u => u.startsWith('/api/market-prices')) &&
      observedApiCalls.some(u => u.startsWith('/api/marketplace/listings'));
    const mktHeading = await page.evaluate(() => document.title);
    record(
      '3. Marketplace & Mandi UI + APIs',
      mktApisOk && mktHeading.length > 0,
      `title="${mktHeading}", marketCalls=${observedApiCalls.filter(u => u.includes('market')).length}`
    );

    // 4. Crop Alerts checks
    console.log('[STAGE] 4 Crop Alerts checks...');
    await page.goto(`${baseUrl}/crop-alerts.html`, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    const cropBtn = await page.$('.crop-btn');
    if (cropBtn) {
      await cropBtn.click();
      await sleep(1200);
    }
    const cropApisOk =
      observedApiCalls.some(u => u.startsWith('/api/weather/forecast')) ||
      observedApiCalls.some(u => u.startsWith('/api/crop-alerts/'));
    record(
      '4. Crop Alerts page + analysis APIs',
      cropApisOk,
      `cropCalls=${observedApiCalls.filter(u => u.includes('crop-alerts') || u.includes('weather/forecast')).length}`
    );

    // 5. Notifications (AlertGuard page + Preferences & History APIs on TEST_DATABASE_URL)
    console.log('[STAGE] 5 Notifications / AlertGuard checks...');
    await page.goto(`${baseUrl}/alert-guard.html`, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    const token = await page.evaluate(() => localStorage.getItem('token'));
    const prefGet = await fetch(`${baseUrl}/api/notifications/preferences`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const prefPut = await fetch(`${baseUrl}/api/notifications/preferences`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ push_enabled: true, min_priority: 'LOW' })
    });
    const histGet = await fetch(`${baseUrl}/api/notifications/history`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    record(
      '5. Notifications & AlertGuard page + APIs',
      prefGet.status === 200 && prefPut.status === 200 && histGet.status === 200,
      `prefGet=${prefGet.status}, prefPut=${prefPut.status}, histGet=${histGet.status}`
    );

    // 6. Agri-News page + API + language switch
    await page.goto(`${baseUrl}/news.html`, { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    const newsCalls = observedApiCalls.filter(u => u.startsWith('/api/news'));
    const newsDirectRes = await fetch(`${baseUrl}/api/news?category=all&lang=en`);
    const langSel = await page.$('#langSelect');
    if (langSel) {
      await page.select('#langSelect', 'te');
      await sleep(300);
    }
    record(
      '6. Agri-News page + /api/news + language switch',
      newsCalls.length > 0 && newsDirectRes.status < 500,
      `browserCalls=${newsCalls.length}, directStatus=${newsDirectRes.status}`
    );

    // 7. Zero localhost:4000 leaks, zero 5xx API errors, zero uncaught JS errors
    record(
      '7. Zero localhost:4000 leaks, 5xx errors, or uncaught page errors',
      leaked4000Requests.length === 0 && unexpected5xx.length === 0 && pageErrors.length === 0,
      `leaked4000=${leaked4000Requests.length}, server5xx=${unexpected5xx.length}, pageErrors=${pageErrors.length}`
    );

    if (leaked4000Requests.length) console.error('Leaked localhost:4000 requests:', leaked4000Requests);
    if (unexpected5xx.length) console.error('Server 5xx errors:', unexpected5xx);
    if (pageErrors.length) console.error('Uncaught page errors:', pageErrors);
  } catch (err) {
    record('Unhandled E2E Error', false, err.stack || err.message);
  } finally {
    console.log('[STAGE] Cleaning up...');
    if (browser) await Promise.race([browser.close(), sleep(2000)]).catch(() => {});
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close();
    if (seededMandiId) {
      await db.query('DELETE FROM market_prices WHERE id = $1', [seededMandiId]).catch(() => {});
    }
    await db.query('DELETE FROM farmers WHERE id = $1', [farmer.id]).catch(() => {});
    await db.pool.end().catch(() => {});
  }

  console.log(`\nEXISTING_FEATURES_SUMMARY: ${results.filter(r => r.ok).length}/${results.length} PASSED`);
}

main();
