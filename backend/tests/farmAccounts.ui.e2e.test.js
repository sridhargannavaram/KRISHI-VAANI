const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch (_) {
  puppeteer = require('c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani/node_modules/puppeteer-core');
}

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');

// SAFETY FIRST: Strictly bind TEST_DATABASE_URL before importing db/server
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'UI E2E test MUST use TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = process.env.ARTIFACT_DIR || 'C:\\Users\\gsridhar\\.gemini\\antigravity\\brain\\ff776371-7bec-43e9-866f-6e7a94a5836e';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function clearAndType(page, selector, val) {
  await page.$eval(selector, (el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.type(selector, String(val));
}

async function clickTab(page, tabName) {
  await page.$eval(`.fa-tab-btn[data-tab="${tabName}"]`, (el) => {
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await sleep(60);
  await page.click(`.fa-tab-btn[data-tab="${tabName}"]`);
  await page.waitForSelector(`#panel-${tabName}.active`, { timeout: 5000 });
}

async function waitForBanner(page, expectedKind) {
  await page.waitForSelector(`#faBanner.is-visible.is-${expectedKind}`, { timeout: 10000 });
  return page.$eval('#faBannerText', el => el.textContent.trim());
}

async function main() {
  await runMigration(testUrl);

  const phone = `+91009${Date.now().toString().slice(-7)}`;
  const farmer = (await db.query(
    `INSERT INTO farmers (name, phone, password, city, state, is_active)
     VALUES ($1, $2, 'fake_hash', 'TestTumakuru', 'Karnataka', true)
     RETURNING id, name, phone`,
    [`UiTestFarmer_${RUN_ID}`, phone]
  )).rows[0];
  await db.query(
    `INSERT INTO farm_plots (farmer_id, name, crop_name, area_acres, geojson_polygon, center_lat, center_lng) VALUES ($1, 'Demo Plot A', 'Paddy', 2.5, '{}'::jsonb, 0, 0)`,
    [farmer.id]
  );

  const token = jwt.sign({ id: farmer.id, phone: farmer.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  let browser;
  const results = [];
  const pass = (name, detail) => {
    results.push({ name, ok: true, detail });
    console.log(`[PASS] ${name} -> ${detail}`);
  };
  const fail = (name, detail) => {
    results.push({ name, ok: false, detail });
    console.error(`[FAIL] ${name} -> ${detail}`);
  };

  const consoleErrors = [];
  const pageErrors = [];

  try {
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) console.log('[NAV]', frame.url());
    });
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', resp => {
      if (resp.status() >= 400 && !resp.url().includes('/api/farm-accounts/')) {
        consoleErrors.push(`HTTP ${resp.status()} ${resp.url()}`);
      }
    });
    page.on('pageerror', err => pageErrors.push(err.message));

    // Seed localStorage token & farmer session on login.html first (no auto-redirect race)
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((tok, f) => {
      localStorage.setItem('token', tok);
      localStorage.setItem('farmer', JSON.stringify({ id: f.id, name: f.name, phone: f.phone }));
      localStorage.setItem('krishiLang', 'en');
    }, token, farmer);

    // 1. Verify Dashboard link & CTA card lead to farm-accounts.html
    await page.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'networkidle2' });
    await sleep(600);
    const dashUrl = page.url();
    const hasNavAndCta = await page.evaluate(() => {
      const nav = document.querySelector('.header-nav-primary a[href="farm-accounts.html"]');
      const cta = document.getElementById('btnOpenFarmAccounts');
      return Boolean(nav && cta);
    });
    assert.ok(hasNavAndCta, `Dashboard must have nav link and CTA card to farm-accounts.html (url=${dashUrl})`);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_dashboard_link.png') });

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle2' }),
      page.click('#btnOpenFarmAccounts')
    ]);
    assert.ok(page.url().includes('/farm-accounts.html'), 'Dashboard CTA must navigate to farm-accounts.html');
    pass('1. Dashboard -> Farm Accounts navigation', page.url());

    // 2. Record 2 Harvests (10 quintal then 8 quintal later)
    await clickTab(page, 'harvest');
    await clearAndType(page, '#hCrop', 'Paddy');
    await page.select('#hSeason', 'Kharif');
    await page.$eval('#hDate', el => { el.value = '2026-10-01'; el.dispatchEvent(new Event('change')); });
    await clearAndType(page, '#hQty', '10');
    await page.select('#hUnit', 'quintal');
    // Rapid double-click test on Submit button
    await Promise.all([
      page.click('#hSubmitBtn'),
      page.click('#hSubmitBtn')
    ]);
    const hMsg1 = await waitForBanner(page, 'success');
    await sleep(300);

    await clickTab(page, 'harvest');
    await clearAndType(page, '#hCrop', 'Paddy');
    await page.select('#hSeason', 'Kharif');
    await page.$eval('#hDate', el => { el.value = '2026-10-15'; el.dispatchEvent(new Event('change')); });
    await clearAndType(page, '#hQty', '8');
    await page.select('#hUnit', 'quintal');
    await page.click('#hSubmitBtn');
    const hMsg2 = await waitForBanner(page, 'success');
    await sleep(300);

    const kpiAfterHarvest = await page.$eval('#faKpiHarvestedVal', el => el.textContent.trim());
    assert.ok(kpiAfterHarvest.includes('1,800.000 kg'), `Expected 1,800.000 kg, got ${kpiAfterHarvest}`);
    pass('2. Harvest entries & double-click save guard', `msg1="${hMsg1}", msg2="${hMsg2}", kpi=${kpiAfterHarvest}`);

    // 3. Record Sale of 12 quintal @ ₹2,000/qtl = ₹24,000 & screenshot Add Sale form
    await clickTab(page, 'sale');
    await page.waitForSelector('#faSaleStockChips .fa-stock-chip', { timeout: 5000 });
    await page.click('#faSaleStockChips .fa-stock-chip');
    await page.$eval('#sDate', el => { el.value = '2026-10-20'; el.dispatchEvent(new Event('change')); });
    await clearAndType(page, '#sBuyer', 'Tumakuru Mandi Buyer');
    await clearAndType(page, '#sQty', '12');
    await page.select('#sUnit', 'quintal');
    await clearAndType(page, '#sPrice', '2000');
    await sleep(250);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_form_desktop.png') });
    await page.click('#sSubmitBtn');
    const sMsg = await waitForBanner(page, 'success');
    await sleep(300);

    // Try overselling 10 quintal when only 6 remains -> expect clear inline error
    await clickTab(page, 'sale');
    await page.click('#faSaleStockChips .fa-stock-chip');
    await page.$eval('#sDate', el => { el.value = '2026-10-21'; el.dispatchEvent(new Event('change')); });
    await clearAndType(page, '#sQty', '10');
    await page.select('#sUnit', 'quintal');
    await clearAndType(page, '#sPrice', '2000');
    await page.click('#sSubmitBtn');
    const oversellMsg = await waitForBanner(page, 'error');
    assert.ok(/stock|insufficient|available/i.test(oversellMsg), `Expected stock error, got "${oversellMsg}"`);
    pass('3. Sale FIFO + Oversell UI error banner', `sale="${sMsg}", oversellErr="${oversellMsg}"`);

    // 4. Record Payment of ₹15,000 (cash) -> pending must be ₹9,000
    await clickTab(page, 'payment');
    await page.type('#pAmount', '15000');
    await page.$eval('#pDate', el => { el.value = '2026-10-22'; el.dispatchEvent(new Event('change')); });
    await page.select('#pMethod', 'cash');
    await page.click('#pSubmitBtn');
    await waitForBanner(page, 'success');
    await sleep(250);
    const pendingVal = await page.$eval('#faKpiPendingVal', el => el.textContent.trim());
    assert.ok(pendingVal.includes('9,000.00'), `Expected ₹9,000.00 pending, got ${pendingVal}`);
    pass('4. Payment & Pending update', `pending=${pendingVal}`);

    // 5. Record Paid Expense (Seeds ₹5,000) & Own Use (1 quintal = 100 kg)
    await clickTab(page, 'expense');
    await page.select('#eCategory', 'Seeds');
    await page.type('#eAmount', '5000');
    await page.type('#eCrop', 'Paddy');
    await page.select('#eSeason', 'Kharif');
    await page.$eval('#eDate', el => { el.value = '2026-10-23'; el.dispatchEvent(new Event('change')); });
    await page.click('#eSubmitBtn');
    await waitForBanner(page, 'success');
    await sleep(250);

    await clickTab(page, 'stock_use');
    await page.click('.fa-toggle-choice[data-use-type="own_use"]');
    await page.type('#uCrop', 'Paddy');
    await page.select('#uSeason', 'Kharif');
    await page.type('#uQty', '1');
    await page.select('#uUnit', 'quintal');
    await page.$eval('#uDate', el => { el.value = '2026-10-24'; el.dispatchEvent(new Event('change')); });
    await page.type('#uReason', 'Family home consumption');
    await page.click('#uSubmitBtn');
    await waitForBanner(page, 'success');
    await sleep(300);

    const summarySnapshot = await page.evaluate(() => ({
      stockLeft: document.getElementById('faKpiStockLeftVal').textContent.trim(),
      cashBalance: document.getElementById('faKpiCashBalVal').textContent.trim(),
      note: document.getElementById('faAccountingNoteText').textContent.trim(),
      cardText: document.getElementById('faSummaryCards').textContent
    }));
    assert.ok(summarySnapshot.stockLeft.includes('500.000 kg'), `Expected 500.000 kg stock left, got ${summarySnapshot.stockLeft}`);
    assert.ok(summarySnapshot.cashBalance.includes('10,000.00'), `Expected ₹10,000.00 cash balance, got ${summarySnapshot.cashBalance}`);
    assert.ok(summarySnapshot.note.includes('Unsold crop and unpaid family work are not counted'));
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(150);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_summary_desktop.png') });
    pass('5. Summary math + disclaimer rendered', JSON.stringify(summarySnapshot));

    // 6. Records view + Cancel blocked for sale with payment + Cancel Payment -> Cancel Sale
    await clickTab(page, 'records');
    await sleep(300);
    const recordsText = await page.$eval('#faRecordsList', el => el.textContent);
    assert.ok(!recordsText.includes('undefined'), `Records must never show undefined: ${recordsText.slice(0, 200)}`);
    assert.ok(recordsText.includes('1.000 quintal (100.000 kg)'), 'Own use entry must show 1.000 quintal (100.000 kg)');
    assert.ok(recordsText.includes('12.000 quintal @ ₹2,000.00/quintal'), 'Sale entry must show rate per quintal');
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(150);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_records_desktop.png') });

    // Try cancelling the active sale first -> must show inline error
    await page.click('button[data-action="open-cancel"][data-type="sale"]');
    const saleCardCancelInp = await page.$('input.fa-cancel-reason-input[id^="cancelReason-sale-"]');
    await saleCardCancelInp.type('Wrong buyer entry');
    await page.click('button[data-action="confirm-cancel"][data-type="sale"]');
    const saleCancelErr = await waitForBanner(page, 'error');
    assert.ok(/payment/i.test(saleCancelErr), `Expected payment-exists error cancelling sale, got "${saleCancelErr}"`);

    // Cancel the payment, then cancel the sale -> stock returns!
    await page.click('button[data-action="open-cancel"][data-type="payment"]');
    const payInp = await page.$('input.fa-cancel-reason-input[id^="cancelReason-payment-"]');
    await payInp.type('Reversing wrong payment');
    await page.click('button[data-action="confirm-cancel"][data-type="payment"]');
    await waitForBanner(page, 'success');
    await sleep(300);

    await page.click('button[data-action="open-cancel"][data-type="sale"]');
    const saleInp2 = await page.$('input.fa-cancel-reason-input[id^="cancelReason-sale-"]');
    await saleInp2.type('Reversing wrong sale');
    await page.click('button[data-action="confirm-cancel"][data-type="sale"]');
    await waitForBanner(page, 'success');
    await sleep(300);

    const stockAfterCancel = await page.$eval('#faKpiStockLeftVal', el => el.textContent.trim());
    assert.ok(stockAfterCancel.includes('1,700.000 kg'), `Expected 1,700.000 kg after cancelling 12qtl sale, got ${stockAfterCancel}`);
    pass('6. Records Cancel guard & stock restoration', `blocked="${saleCancelErr}", stockAfter="${stockAfterCancel}"`);

    // Re-add one clean sale & payment so Telugu + Mobile screenshots show rich realistic data
    await clickTab(page, 'sale');
    await page.click('#faSaleStockChips .fa-stock-chip');
    await page.$eval('#sDate', el => { el.value = '2026-10-25'; el.dispatchEvent(new Event('change')); });
    await clearAndType(page, '#sBuyer', 'Bengaluru APMC');
    await clearAndType(page, '#sQty', '10');
    await page.select('#sUnit', 'quintal');
    await clearAndType(page, '#sPrice', '2100');
    await page.click('#sSubmitBtn');
    await waitForBanner(page, 'success');
    await sleep(250);

    await clickTab(page, 'payment');
    await clearAndType(page, '#pAmount', '12000');
    await page.$eval('#pDate', el => { el.value = '2026-10-26'; el.dispatchEvent(new Event('change')); });
    await page.click('#pSubmitBtn');
    await waitForBanner(page, 'success');
    await sleep(300);

    // 7. Language switch verification (Telugu + Hindi + Kannada)
    for (const lang of ['te', 'hi', 'kn']) {
      await page.select('#langSelect', lang);
      await sleep(250);
      const title = await page.$eval('#faHeroTitle', el => el.textContent.trim());
      const note = await page.$eval('#faAccountingNoteText', el => el.textContent.trim());
      assert.ok(title && title !== 'Farm Accounts', `Expected translated title for ${lang}, got ${title}`);
      assert.ok(note && !note.includes('Unsold crop'), `Expected translated disclaimer for ${lang}, got ${note}`);
    }
    await page.select('#langSelect', 'te');
    await sleep(300);
    await clickTab(page, 'summary');
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(150);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_telugu_desktop.png') });
    await page.select('#langSelect', 'en');
    await sleep(250);
    pass('7. Multilingual live switching (te, hi, kn)', 'Titles, tabs & accounting disclaimer translated');

    // 8. Mobile 390x844 responsive check + button height + single-row bottom nav check
    await page.setViewport({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(350);
    const mobileMetrics = await page.evaluate(() => {
      const overflowX = document.documentElement.scrollWidth > window.innerWidth + 2;
      const tabHeights = Array.from(document.querySelectorAll('.fa-tab-btn')).map(b => b.getBoundingClientRect().height);
      const minTabH = Math.min(...tabHeights);
      const bottomNavH = document.getElementById('kvMobileBottomNav')?.getBoundingClientRect().height || 0;
      const mobHarvested = document.getElementById('faKpiHarvestedVal')?.textContent?.trim() || '';
      return { overflowX, minTabH, bottomNavH, mobHarvested };
    });
    assert.strictEqual(mobileMetrics.overflowX, false, 'Mobile viewport must have zero horizontal overflow');
    assert.ok(mobileMetrics.minTabH >= 48, `Touch tab height must be >= 48px, got ${mobileMetrics.minTabH}`);
    assert.ok(mobileMetrics.bottomNavH > 0 && mobileMetrics.bottomNavH <= 80, `Mobile bottom nav must stay single-row (<=80px), got ${mobileMetrics.bottomNavH}`);
    assert.ok(mobileMetrics.mobHarvested.includes('1,800.000 kg'), `Mobile KPI must show 1,800.000 kg, got ${mobileMetrics.mobHarvested}`);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_mobile_summary_390.png') });

    await clickTab(page, 'harvest');
    await sleep(250);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_mobile_390.png') });
    pass('8. Mobile 390x844 layout & touch buttons', JSON.stringify(mobileMetrics));

    // Confirm zero runtime pageErrors
    assert.strictEqual(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join(' | ')}`);
    pass('9. Zero uncaught page errors', `consoleErrors=${consoleErrors.length}`);
  } catch (err) {
    if (browser) {
      const pages = await browser.pages().catch(() => []);
      if (pages[0]) {
        await pages[0].screenshot({ path: path.join(ARTIFACT_DIR, 'farm_accounts_debug_fail.png') }).catch(() => {});
      }
    }
    fail('UI E2E Test Execution', err.stack || err.message);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise(resolve => server.close(resolve));
    const c = await db.pool.connect().catch(() => null);
    if (c) {
      try {
        const ids = [farmer.id];
        const faTbls = [
          'farm_accounts_payments', 'farm_accounts_stock_allocations',
          'farm_accounts_stock_uses', 'farm_accounts_sales',
          'farm_accounts_expenses', 'farm_accounts_harvests'
        ];
        await c.query('BEGIN');
        for (const t of faTbls) await c.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
        for (const t of faTbls) await c.query(`DELETE FROM ${t} WHERE farmer_id = ANY($1::uuid[])`, [ids]);
        for (const t of faTbls) await c.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
        await c.query('DELETE FROM farm_plots WHERE farmer_id = ANY($1::uuid[])', [ids]);
        await c.query('DELETE FROM farmers WHERE id = ANY($1::uuid[])', [ids]);
        await c.query('COMMIT');
      } catch (_) {
        await c.query('ROLLBACK').catch(() => {});
      } finally {
        c.release();
      }
    }
    await db.pool.end().catch(() => {});
  }

  console.log('\n=== SUMMARY ===');
  console.log(`Passed: ${results.filter(r => r.ok).length}/${results.length}`);
  if (consoleErrors.length) {
    console.log('Console errors noted:', consoleErrors);
  }
}

main();
