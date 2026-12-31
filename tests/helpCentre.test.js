const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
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

const ROOT = path.join(__dirname, '..');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const LANGS = ['en', 'hi', 'kn', 'te', 'ta', 'ml'];

async function main() {
  await runMigration(testUrl);

  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  let farmer = null;

  try {
    // 1. Validate Help Centre static data: 13 topics x 6 languages, assets & target pages on disk
    const helpDataSrc = fs.readFileSync(path.join(ROOT, 'frontend/assets/js/helpCentreData.js'), 'utf8');
    const sandbox = { window: {} };
    new (require('vm').Script)(helpDataSrc).runInNewContext(sandbox);
    const helpData = sandbox.window.KRISHI_HELP_DATA;
    assert(helpData && Array.isArray(helpData.TOPICS_META), 'KRISHI_HELP_DATA.TOPICS_META missing');
    assert.strictEqual(helpData.TOPICS_META.length, 13, 'Must define all 13 Help topics');

    for (const meta of helpData.TOPICS_META) {
      assert(fs.existsSync(path.join(ROOT, 'frontend', meta.img)), `Missing Help screenshot on disk: ${meta.img}`);
      assert(fs.existsSync(path.join(ROOT, 'frontend', meta.link)), `Missing Help link target page: ${meta.link}`);
    }

    const enTopics = helpData.PACKS.en.topics;
    for (const lang of LANGS) {
      const pack = helpData.PACKS[lang];
      assert(pack && pack.ui && Array.isArray(pack.gettingStartedSteps), `Missing pack for ${lang}`);
      assert.strictEqual(pack.gettingStartedSteps.length, 3, `Getting Started must have 3 steps in ${lang}`);
      for (const meta of helpData.TOPICS_META) {
        const t = pack.topics[meta.id];
        assert(t, `Missing topic ${meta.id} in ${lang}`);
        assert(t.title && t.summary && t.whatItDoes && t.whereToFind && t.example && t.caption, `Incomplete topic ${meta.id} in ${lang}`);
        assert(Array.isArray(t.steps) && t.steps.length >= 3, `Need >= 3 steps for ${meta.id} in ${lang}`);
        assert(Array.isArray(t.importantNotes) && t.importantNotes.length >= 1, `Need >= 1 note for ${meta.id} in ${lang}`);
        if (lang !== 'en') {
          assert.notStrictEqual(t.title, enTopics[meta.id].title, `Untranslated title for ${meta.id} in ${lang}`);
          assert.notStrictEqual(t.whatItDoes, enTopics[meta.id].whatItDoes, `Untranslated whatItDoes for ${meta.id} in ${lang}`);
        }
      }
    }

    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    // 2. Public Homepage -> Check nav link, drawer link, footer link & 0 overflow in all 6 languages
    for (const vp of [{ width: 1366, height: 820 }, { width: 1024, height: 768 }, { width: 390, height: 844 }]) {
      await page.setViewport(vp);
      for (const lang of LANGS) {
        await page.goto(`${base}/index.html`, { waitUntil: 'networkidle2', timeout: 25000 });
        await page.evaluate((l) => {
          localStorage.setItem('krishiLang', l);
        }, lang);
        await page.reload({ waitUntil: 'networkidle2', timeout: 25000 });

        const checkHome = await page.evaluate(() => {
          const navHelp = document.getElementById('homeNavHelpLink');
          const drawerHelp = document.getElementById('mobileDrawerHelpLink');
          const footerHelp = document.getElementById('kvFooterHelpLink');
          const headerOv = (() => {
            const h = document.getElementById('homeHeader');
            return h ? (h.scrollWidth - h.clientWidth) : 0;
          })();
          return {
            hasNavHelp: Boolean(navHelp && navHelp.getAttribute('href') === 'help.html'),
            hasDrawerHelp: Boolean(drawerHelp && drawerHelp.getAttribute('href') === 'help.html'),
            hasFooterHelp: Boolean(footerHelp && footerHelp.getAttribute('href') === 'help.html'),
            docOv: document.documentElement.scrollWidth - window.innerWidth,
            headerOv
          };
        });
        assert(checkHome.hasNavHelp && checkHome.hasDrawerHelp && checkHome.hasFooterHelp, `Missing Help link on homepage (${lang}, ${vp.width}px)`);
        assert(checkHome.docOv <= 0, `Homepage overflow at ${vp.width}px (${lang}): ${checkHome.docOv}`);
        assert(checkHome.headerOv <= 2, `Homepage header overflow at ${vp.width}px (${lang}): ${checkHome.headerOv}`);
      }
    }

    // 3. Navigate from Homepage -> help.html and verify 13 topics, 6 languages, images, search & viewports
    await page.setViewport({ width: 1366, height: 860 });
    await page.evaluate(() => localStorage.setItem('krishiLang', 'en'));
    await page.goto(`${base}/index.html`, { waitUntil: 'networkidle2' });
    await page.click('#homeNavHelpLink');
    await page.waitForSelector('.kv-help-topic-card', { timeout: 10000 });

    const brokenImgs = await page.evaluate(async () => {
      const imgs = Array.from(document.querySelectorAll('.kv-help-screenshot'));
      for (const img of imgs) {
        img.scrollIntoView({ behavior: 'instant', block: 'center' });
        if (!img.complete) {
          await new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
            setTimeout(resolve, 4000);
          });
        }
      }
      window.scrollTo(0, 0);
      return imgs
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute('src'));
    });
    assert.strictEqual(brokenImgs.length, 0, `Broken Help screenshots: ${JSON.stringify(brokenImgs)}`);

    for (const lang of LANGS) {
      await page.select('#helpLangSelect', lang);
      await new Promise((r) => setTimeout(r, 120));
      const rendered = await page.evaluate(() => ({
        docLang: document.documentElement.lang,
        cards: document.querySelectorAll('.kv-help-topic-card').length,
        hasGettingStarted: Boolean(document.getElementById('getting-started')),
        firstTitle: document.querySelector('.kv-help-topic-title')?.textContent?.trim() || '',
        backText: document.getElementById('helpBackLabel')?.textContent?.trim() || '',
        backHref: document.getElementById('helpBackLink')?.getAttribute('href') || ''
      }));
      assert.strictEqual(rendered.docLang, lang);
      assert.strictEqual(rendered.cards, 13, `All 13 topic cards must render in ${lang}`);
      assert.strictEqual(rendered.hasGettingStarted, true, 'Getting Started card must render');
      assert.strictEqual(rendered.backHref, 'index.html', 'Public Help Centre Back button must point to index.html');
      if (lang !== 'en') {
        assert(!/Registration and Login/.test(rendered.firstTitle), `Title must be localized in ${lang}`);
      }
    }

    // Check responsive viewports on help.html across mobile, tablet, desktop
    await page.select('#helpLangSelect', 'ta');
    for (const vp of [{ width: 360, height: 800 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1366, height: 860 }]) {
      await page.setViewport(vp);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(ov <= 0, `Horizontal overflow on help.html at ${vp.width}px: ${ov}`);
    }

    // Test search filtering & clearing
    await page.select('#helpLangSelect', 'en');
    await page.type('#helpSearchInput', 'Farm Accounts');
    const searchCount = await page.$$eval('.kv-help-topic-card', (els) => els.length);
    assert(searchCount >= 1 && searchCount < 13, `Search filter failed, got ${searchCount} cards`);
    await page.click('#helpSearchClear');
    const restoredCount = await page.$$eval('.kv-help-topic-card', (els) => els.length);
    assert.strictEqual(restoredCount, 13, 'Clearing search must restore all 13 topics');

    // Test topic navigation link
    await page.click('#helpTocMount [data-help-jump="farm-accounts"]');
    const hashNow = await page.evaluate(() => window.location.hash);
    assert.strictEqual(hashNow, '#topic-farm-accounts');

    // 4. Logged-in Farmer Dashboard -> Help link in top nav, profile menu, mobile drawer, and footer
    const tag = crypto.randomBytes(3).toString('hex');
    farmer = await Farmer.create({
      name: `Help Farmer ${tag}`,
      phone: `989944${Math.floor(1000 + Math.random() * 8999)}`,
      password: 'TestPassword@123',
      state: 'Karnataka',
      district: 'Mandya',
      city: 'Mandya',
      lat: 12.52,
      lng: 76.90,
      isVerified: true
    });
    const tok = jwt.sign({ id: farmer.id, phone: farmer.phone, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '30m' });

    await page.setViewport({ width: 1366, height: 860 });
    await page.goto(`${base}/login.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((t, f) => {
      localStorage.setItem('token', t);
      localStorage.setItem('farmer', JSON.stringify(f));
      localStorage.setItem('krishiLang', 'kn');
    }, tok, farmer);

    for (const pg of ['dashboard.html', 'marketplace.html']) {
      await page.goto(`${base}/${pg}`, { waitUntil: 'networkidle2', timeout: 25000 });
      const authHelpLinks = await page.evaluate(() => ({
        navTab: Boolean(document.querySelector('.header-nav-primary a[href="help.html"]')),
        dropdown: Boolean(document.querySelector('#navProfileDropdown a[href="help.html"]')),
        drawer: Boolean(document.querySelector('#mobileNavDrawer a[href="help.html"]')),
        footer: Boolean(document.getElementById('kvFooterHelpLink'))
      }));
      assert(authHelpLinks.navTab && authHelpLinks.dropdown && authHelpLinks.drawer && authHelpLinks.footer, `Logged-in Help links missing on ${pg}: ${JSON.stringify(authHelpLinks)}`);
    }

    // Open Help from logged-in Dashboard & verify Back to Dashboard points to dashboard.html
    await page.goto(`${base}/dashboard.html`, { waitUntil: 'networkidle2', timeout: 25000 });
    await page.click('.header-nav-primary a[href="help.html"]');
    await page.waitForSelector('.kv-help-topic-card', { timeout: 10000 });
    const loggedInHelp = await page.evaluate(() => ({
      lang: document.documentElement.lang,
      backHref: document.getElementById('helpBackLink')?.getAttribute('href')
    }));
    assert.strictEqual(loggedInHelp.lang, 'kn');
    assert.strictEqual(loggedInHelp.backHref, 'dashboard.html', 'Logged-in Help Centre Back button must return to dashboard.html');

    assert.strictEqual(pageErrors.length, 0, `JS errors found: ${JSON.stringify(pageErrors)}`);
    await ctx.close();
    console.log('HELP_CENTRE_ALL_13_TOPICS_6_LANGS_AND_NAV_PASSED');
  } finally {
    if (farmer && farmer.id) {
      await db.query('DELETE FROM farmers WHERE id = $1', [farmer.id]).catch(() => {});
    }
    await browser.close().catch(() => {});
    server.close();
    await db.pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('HELP_TEST_FAILED:', err);
  process.exit(1);
});
