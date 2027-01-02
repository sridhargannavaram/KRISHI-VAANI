const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const vm = require('vm');
const fs = require('fs');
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
const ARTIFACT_DIR = 'C:\\Users\\gsridhar\\.gemini\\antigravity\\brain\\ff776371-7bec-43e9-866f-6e7a94a5836e';
const LANGS = ['en', 'hi', 'kn', 'te', 'ta', 'ml'];
const ALL_8_PAGES = [
  'index.html',
  'dashboard.html',
  'marketplace.html',
  'crop-alerts.html',
  'farm-accounts.html',
  'news.html',
  'subsidies.html',
  'help.html'
];

function runProductionHostAndConfigUnitCheck() {
  const footerSrc = fs.readFileSync(path.join(ROOT, 'frontend/assets/js/footer.js'), 'utf8');

  function mountInMockEnv(hostname, customConfig) {
    const elements = {};
    const footerMount = {
      id: 'krishiFooter',
      className: '',
      classList: { toggle() {}, add() {}, remove() {} },
      innerHTML: '',
      setAttribute() {},
      querySelector(sel) {
        if (sel === '#kvFooterFeedbackLink') {
          return this.innerHTML.includes('id="kvFooterFeedbackLink"') ? {} : null;
        }
        return null;
      },
      querySelectorAll() { return []; },
      addEventListener() {}
    };
    const fakeDocument = {
      documentElement: { lang: 'en', getAttribute: () => 'en' },
      body: { dataset: {}, appendChild() {}, classList: { add() {}, remove() {} } },
      readyState: 'complete',
      getElementById(id) {
        if (id === 'krishiFooter') return footerMount;
        return elements[id] || null;
      },
      querySelector(sel) {
        if (sel === 'footer#krishiFooter') return footerMount;
        return null;
      },
      createElement() {
        return {
          id: '',
          className: '',
          type: '',
          src: '',
          async: false,
          hidden: false,
          setAttribute() {},
          addEventListener() {},
          querySelector() { return null; },
          querySelectorAll() { return []; }
        };
      },
      addEventListener() {}
    };
    const fakeWindow = {
      location: { pathname: '/index.html', hostname, origin: `https://${hostname}` },
      FOOTER_CONFIG: customConfig || {},
      localStorage: { getItem: () => 'en', setItem() {} },
      addEventListener() {},
      matchMedia: () => ({ matches: false })
    };
    const sandbox = {
      window: fakeWindow,
      document: fakeDocument,
      localStorage: fakeWindow.localStorage,
      console,
      CustomEvent: function (name, opts) { return { name, detail: opts?.detail }; },
      setTimeout,
      clearTimeout
    };
    new vm.Script(footerSrc).runInNewContext(sandbox);
    sandbox.window.renderKrishiFooter();
    return footerMount.innerHTML;
  }

  const prodHtml = mountInMockEnv('krishi-vaanii.vercel.app', {});
  assert(!prodHtml.includes('id="kvFooterFeedbackLink"'), 'Production host must hide Pilot Feedback link by default');
  assert(!prodHtml.includes('id="kvFooterMobileFeedbackLink"'), 'Production host must hide Mobile Pilot Feedback CTA by default');

  const prodIotaHtml = mountInMockEnv('krishi-vaani-iota.vercel.app', {});
  assert(!prodIotaHtml.includes('id="kvFooterFeedbackLink"'), 'Alternate Production host must hide Pilot Feedback link by default');
  assert(!prodIotaHtml.includes('id="kvFooterMobileFeedbackLink"'), 'Alternate Production host must hide Mobile Pilot Feedback CTA by default');

  const prodOverrideHtml = mountInMockEnv('krishi-vaanii.vercel.app', { feedbackUrl: 'https://example.org/feedback' });
  assert(prodOverrideHtml.includes('id="kvFooterFeedbackLink"'), 'Explicit feedbackUrl override should show Feedback link');
  assert(prodOverrideHtml.includes('id="kvFooterMobileFeedbackLink"'), 'Explicit feedbackUrl override should show Mobile Feedback CTA');

  const previewHtml = mountInMockEnv('krishi-vaani-preview-test.vercel.app', {});
  assert(previewHtml.includes('id="kvFooterFeedbackLink"'), 'Preview host must show Pilot Feedback link');
  assert(previewHtml.includes('id="kvFooterMobileFeedbackLink"'), 'Preview host must show Mobile Pilot Feedback CTA');

  const localHtml = mountInMockEnv('127.0.0.1', {});
  assert(localHtml.includes('id="kvFooterFeedbackLink"'), 'Localhost must show Pilot Feedback link');
  assert(localHtml.includes('id="kvFooterMobileFeedbackLink"'), 'Localhost must show Mobile Pilot Feedback CTA');

  const emptyConfigHtml = mountInMockEnv('127.0.0.1', {
    supportEmail: '',
    supportPhone: '',
    whatsappNumber: '',
    officeAddress: '',
    socialLinks: { youtube: '', facebook: '', instagram: '', x: '' }
  });
  assert(!emptyConfigHtml.includes('tel:'), 'Empty supportPhone must not render tel link');
  assert(!emptyConfigHtml.includes('mailto:'), 'Empty supportEmail must not render mailto link');
  assert(!emptyConfigHtml.includes('wa.me'), 'Empty whatsappNumber must not render WhatsApp link');
  assert(!emptyConfigHtml.includes('kv-footer-socials'), 'Empty socialLinks must not render social icons bar');

  const fullConfigHtml = mountInMockEnv('127.0.0.1', {
    supportEmail: 'help@krishivaani.in',
    supportPhone: '+91 80000 12345',
    socialLinks: { youtube: 'https://youtube.com/@krishivaani' }
  });
  assert(fullConfigHtml.includes('mailto:help@krishivaani.in'), 'Verified supportEmail must render');
  assert(fullConfigHtml.includes('tel:+918000012345'), 'Verified supportPhone must render');
  assert(fullConfigHtml.includes('https://youtube.com/@krishivaani'), 'Verified YouTube link must render');
}

async function main() {
  runProductionHostAndConfigUnitCheck();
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
    const tag = crypto.randomBytes(3).toString('hex');
    farmer = await Farmer.create({
      name: `Footer Tester ${tag}`,
      phone: `989955${Math.floor(1000 + Math.random() * 8999)}`,
      password: 'TestPassword@123',
      state: 'Karnataka',
      district: 'Mandya',
      city: 'Mandya',
      lat: 12.52,
      lng: 76.90,
      isVerified: true
    });
    const tok = jwt.sign({ id: farmer.id, phone: farmer.phone, tokenVersion: 1 }, process.env.JWT_SECRET, { expiresIn: '30m' });

    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(`${page.url()}: ${e.message}`));

    // Helper for running structural/responsive checks on a list of pages
    const checkedHrefs = new Set();
    const yearStr = String(new Date().getFullYear());
    const viewports = [
      { width: 1366, height: 860 },
      { width: 768, height: 1024 },
      { width: 430, height: 932 },
      { width: 390, height: 844 },
      { width: 375, height: 812 },
      { width: 360, height: 800 }
    ];

    async function verifyPageList(pageList, expectedAuthPage = false) {
      for (const pg of pageList) {
        await page.setViewport({ width: 1366, height: 860 });
        await page.goto(`${base}/${pg}`, { waitUntil: 'networkidle2', timeout: 30000 });
        await page.waitForSelector('#krishiFooter .kv-footer-grid', { timeout: 10000 });

        const inspect = await page.evaluate((expectedYear) => {
          const footer = document.getElementById('krishiFooter');
          const sections = Array.from(footer.querySelectorAll('[data-footer-key]')).map((el) => el.getAttribute('data-footer-key'));
          const links = Array.from(footer.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'));
          const ids = Array.from(document.querySelectorAll('[id]')).map((el) => el.id);
          const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
          const eyebrowSvg = footer.querySelector('.kv-footer-cta-eyebrow svg');
          const eyebrowRect = eyebrowSvg ? eyebrowSvg.getBoundingClientRect() : { width: 0, height: 0 };
          const text = footer.textContent || '';
          return {
            path: window.location.pathname,
            hasCta: Boolean(footer.querySelector('.kv-footer-cta-band')),
            hasBrand: Boolean(footer.querySelector('.kv-footer-brand-col')),
            logoLoaded: Boolean(footer.querySelector('.kv-footer-logo')?.naturalWidth > 0),
            eyebrowSvgSize: Math.max(eyebrowRect.width, eyebrowRect.height),
            hasExplore: Boolean(footer.querySelector('[data-footer-key="exploreHeading"]')),
            hasResources: Boolean(footer.querySelector('[data-footer-key="resourcesHeading"]')),
            hasSupport: Boolean(footer.querySelector('#kvFooterSupportCol [data-footer-key="supportHeading"]')),
            hasLegal: Boolean(footer.querySelector('[data-footer-key="legalHeading"]')),
            hasLangSelect: Boolean(document.getElementById('kvFooterLangSelect')),
            hasInstallBtn: Boolean(document.getElementById('kvInstallAppBtn')),
            hasBackToTop: Boolean(document.getElementById('kvFooterBackToTop')),
            hasYear: text.includes(expectedYear),
            hasVersion: text.includes('KRISHI VAANI v1.11'),
            links,
            dupIds,
            sectionCount: sections.length
          };
        }, yearStr);

        if (!expectedAuthPage && pg === 'index.html') {
          assert(inspect.path.endsWith('/index.html') || inspect.path === '/', `Public index.html unexpectedly redirected to ${inspect.path}`);
        }
        assert(inspect.hasCta, `${pg}: Missing CTA band`);
        assert(inspect.eyebrowSvgSize > 0 && inspect.eyebrowSvgSize <= 20, `${pg}: Eyebrow SVG oversized (${inspect.eyebrowSvgSize}px)`);
        assert(inspect.hasBrand && inspect.hasExplore && inspect.hasResources && inspect.hasSupport && inspect.hasLegal, `${pg}: Missing required footer columns: ${JSON.stringify(inspect)}`);
        assert(inspect.hasLangSelect && inspect.hasInstallBtn && inspect.hasBackToTop, `${pg}: Missing footer controls`);
        assert(inspect.hasYear && inspect.hasVersion, `${pg}: Missing copyright year (${yearStr}) or version v1.11`);
        assert.strictEqual(inspect.dupIds.length, 0, `${pg}: Duplicate DOM IDs detected: ${inspect.dupIds.join(', ')}`);

        for (const href of inspect.links) {
          if (!href.startsWith('#') && !href.startsWith('http') && !href.startsWith('mailto:') && !href.startsWith('tel:')) {
            checkedHrefs.add(href.split('#')[0]);
          }
        }

        for (const vp of viewports) {
          await page.setViewport(vp);
          const ov = await page.evaluate(() => {
            const footer = document.getElementById('krishiFooter');
            return {
              docOv: document.documentElement.scrollWidth - window.innerWidth,
              footerOv: footer ? (footer.scrollWidth - footer.clientWidth) : 0
            };
          });
          assert(ov.docOv <= 0 && ov.footerOv <= 0, `${pg} horizontal overflow at ${vp.width}px: ${JSON.stringify(ov)}`);
        }
      }
    }

    // 1A. Public pages (before login so index.html is genuinely public)
    const PUBLIC_PAGES = ['index.html', 'help.html'];
    await verifyPageList(PUBLIC_PAGES, false);

    // 2. Verify every internal footer href returns HTTP 200 (0 404s)
    for (const relPath of checkedHrefs) {
      const res = await fetch(`${base}/${relPath}`);
      assert.strictEqual(res.status, 200, `Footer link target returned HTTP ${res.status}: ${relPath}`);
    }
    assert(checkedHrefs.size >= 8, `Expected at least 8 unique internal footer page targets, got ${checkedHrefs.size}`);

    // 3. Test 6-language reactivity & zero untranslated labels via #kvFooterLangSelect on public index.html
    await page.setViewport({ width: 1366, height: 900 });
    await page.goto(`${base}/index.html`, { waitUntil: 'networkidle2', timeout: 30000 });
    const enSnapshot = await page.evaluate(() => {
      const out = {};
      document.querySelectorAll('#krishiFooter [data-footer-key]').forEach((el) => {
        const k = el.getAttribute('data-footer-key');
        const span = el.querySelector(':scope > span');
        out[k] = (span ? span.textContent : el.textContent).trim();
      });
      return out;
    });

    for (const lang of LANGS) {
      await page.select('#kvFooterLangSelect', lang);
      await new Promise((r) => setTimeout(r, 150));
      const curSnapshot = await page.evaluate(() => {
        const out = { lang: document.documentElement.lang, keys: {} };
        document.querySelectorAll('#krishiFooter [data-footer-key]').forEach((el) => {
          const k = el.getAttribute('data-footer-key');
          const span = el.querySelector(':scope > span');
          out.keys[k] = (span ? span.textContent : el.textContent).trim();
        });
        return out;
      });
      assert.strictEqual(curSnapshot.lang, lang, `Document lang mismatch after switching footer select to ${lang}`);
      if (lang !== 'en') {
        const criticalKeys = ['ctaTitle', 'exploreHeading', 'resourcesHeading', 'supportHeading', 'legalHeading', 'linkDashboard', 'linkHelpCentre', 'backToTop', 'disclaimerText'];
        for (const ck of criticalKeys) {
          assert(curSnapshot.keys[ck] && curSnapshot.keys[ck] !== enSnapshot[ck], `Footer key "${ck}" remained untranslated in ${lang}: "${curSnapshot.keys[ck]}"`);
        }
      }
    }

    // 4. Dedicated Mobile-First Accordion, Typography, Touch/Keyboard & Bottom Nav Checks (<600px vs >=600px)
    await page.select('#kvFooterLangSelect', 'en');
    await new Promise((r) => setTimeout(r, 150));

    for (const mw of [360, 375, 390, 430]) {
      await page.setViewport({ width: mw, height: 844 });
      await new Promise((r) => setTimeout(r, 150));

      const mobileState = await page.evaluate(() => {
        const footer = document.getElementById('krishiFooter');
        const ctaBand = footer.querySelector('.kv-footer-cta-band');
        const mission = footer.querySelector('.kv-footer-mission');
        const mobActions = footer.querySelector('.kv-footer-mobile-actions');
        const helpBtn = document.getElementById('kvFooterMobileHelpBtn');
        const chatBtn = document.getElementById('kvFooterMobileChatBtn');
        const fbBtn = document.getElementById('kvFooterMobileFeedbackLink');
        const triggers = Array.from(footer.querySelectorAll('.kv-footer-acc-trigger'));
        const panels = Array.from(footer.querySelectorAll('.kv-footer-acc-panel'));
        const langSelect = document.getElementById('kvFooterLangSelect');
        const rectObj = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return { w: r.width, h: r.height, display: cs.display, minH: cs.minHeight };
        };
        return {
          url: window.location.href,
          ctaHidden: getComputedStyle(ctaBand).display === 'none',
          missionHidden: getComputedStyle(mission).display === 'none',
          mobActionsVisible: getComputedStyle(mobActions).display !== 'none',
          helpRect: rectObj(helpBtn),
          chatRect: rectObj(chatBtn),
          fbRect: rectObj(fbBtn),
          langFontSize: parseFloat(getComputedStyle(langSelect).fontSize),
          triggerMeta: triggers.map((b) => ({
            id: b.id,
            expanded: b.getAttribute('aria-expanded'),
            tabIndex: b.getAttribute('tabindex'),
            h: b.getBoundingClientRect().height,
            fs: parseFloat(getComputedStyle(b).fontSize)
          })),
          allPanelsHidden: panels.every((p) => p.hidden === true),
          footerHeightCollapsed: footer.getBoundingClientRect().height
        };
      });

      assert(mobileState.ctaHidden, `${mw}px: Desktop CTA band must be hidden on <600px mobile`);
      assert(mobileState.missionHidden, `${mw}px: Redundant mission block must be hidden on <600px mobile`);
      assert(mobileState.mobActionsVisible, `${mw}px: Mobile priority CTA actions must be visible`);
      assert(mobileState.helpRect && mobileState.helpRect.h >= 44, `${mw}px: Help Centre CTA height < 44px: ${JSON.stringify(mobileState.helpRect)} url=${mobileState.url}`);
      assert(mobileState.chatRect && mobileState.chatRect.h >= 44, `${mw}px: Ask Krishi Assistant CTA height < 44px: ${JSON.stringify(mobileState.chatRect)}`);
      assert(mobileState.fbRect && mobileState.fbRect.h >= 44, `${mw}px: Give Feedback CTA height < 44px: ${JSON.stringify(mobileState.fbRect)}`);
      assert(mobileState.langFontSize >= 14, `${mw}px: Language select font size too small (${mobileState.langFontSize}px)`);
      assert(mobileState.allPanelsHidden, `${mw}px: Mobile accordion panels must start collapsed`);
      for (const tm of mobileState.triggerMeta) {
        assert.strictEqual(tm.expanded, 'false', `${mw}px: Accordion ${tm.id} must start collapsed`);
        assert.strictEqual(tm.tabIndex, null, `${mw}px: Mobile accordion trigger ${tm.id} must remain focusable`);
        assert(tm.h >= 44, `${mw}px: Accordion header ${tm.id} tap height < 44px (${tm.h})`);
        assert(tm.fs >= 14 && tm.fs <= 18, `${mw}px: Accordion header ${tm.id} font size out of range (${tm.fs}px)`);
      }
      assert(mobileState.footerHeightCollapsed < 720, `${mw}px: Collapsed mobile footer should stay compact (<720px), got ${mobileState.footerHeightCollapsed}px`);
    }

    // Test interactive accordion touch/click & keyboard (ArrowDown, ArrowUp, Enter) at 390px
    await page.setViewport({ width: 390, height: 844 });
    await page.click('#kvFooterAccBtnExplore');
    const afterClickOpen = await page.evaluate(() => {
      const btn = document.getElementById('kvFooterAccBtnExplore');
      const panel = document.getElementById('kvFooterPanelExplore');
      const links = Array.from(panel.querySelectorAll('.kv-footer-link'));
      return {
        expanded: btn.getAttribute('aria-expanded'),
        panelHidden: panel.hidden,
        linkCount: links.length,
        minTapHeight: Math.min(...links.map((a) => a.getBoundingClientRect().height)),
        linkFontSizes: links.map((a) => parseFloat(getComputedStyle(a).fontSize)),
        docOv: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    assert.strictEqual(afterClickOpen.expanded, 'true', 'Explore accordion must expand on click');
    assert.strictEqual(afterClickOpen.panelHidden, false, 'Explore panel must unhide on click');
    assert.strictEqual(afterClickOpen.linkCount, 10, 'Explore panel must show all 10 feature links');
    assert(afterClickOpen.minTapHeight >= 44, `Expanded accordion link tap height < 44px: ${afterClickOpen.minTapHeight}`);
    assert(afterClickOpen.linkFontSizes.every((s) => s >= 14 && s <= 16), `Expanded link font sizes must be 14-16px, got ${JSON.stringify(afterClickOpen.linkFontSizes)}`);
    assert(afterClickOpen.docOv <= 0, `Horizontal overflow with expanded Explore accordion: ${afterClickOpen.docOv}`);

    // Keyboard navigation between accordions + Enter toggle
    await page.focus('#kvFooterAccBtnExplore');
    await page.keyboard.press('ArrowDown');
    const focusedAfterDown = await page.evaluate(() => document.activeElement?.id);
    assert.strictEqual(focusedAfterDown, 'kvFooterAccBtnResources', 'ArrowDown must move focus to Farmer Resources accordion');
    await page.keyboard.press('Enter');
    const resExpanded = await page.evaluate(() => document.getElementById('kvFooterAccBtnResources').getAttribute('aria-expanded'));
    assert.strictEqual(resExpanded, 'true', 'Enter key must toggle Farmer Resources accordion open');
    await page.keyboard.press('Enter');
    const resCollapsed = await page.evaluate(() => document.getElementById('kvFooterAccBtnResources').getAttribute('aria-expanded'));
    assert.strictEqual(resCollapsed, 'false', 'Second Enter key press must collapse Farmer Resources accordion');
    await page.click('#kvFooterAccBtnExplore'); // Collapse Explore back before collapsed screenshots

    // 5. Capture Mobile & Tablet Screenshots across 360px, 375px, 390px, 430px, 768px + Light/Dark Themes + Desktop regression check
    // 360px Public Light (EN, collapsed)
    await page.setViewport({ width: 360, height: 800 });
    await page.evaluate(() => {
      localStorage.setItem('krishiTheme', 'light');
      document.documentElement.setAttribute('data-theme', 'light');
      document.getElementById('krishiFooter').scrollIntoView({ behavior: 'instant', block: 'end' });
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_mobile_360_en.png') });

    // 375px Public Light (TA - longer script test)
    await page.setViewport({ width: 375, height: 812 });
    await page.select('#kvFooterLangSelect', 'ta');
    await new Promise((r) => setTimeout(r, 200));
    await page.evaluate(() => {
      document.getElementById('krishiFooter').scrollIntoView({ behavior: 'instant', block: 'end' });
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_mobile_375_ta.png') });

    // 390px Public Dark (ML - expanded Support & Legal accordions, fullPage capture!)
    await page.setViewport({ width: 390, height: 844 });
    await page.select('#kvFooterLangSelect', 'ml');
    await new Promise((r) => setTimeout(r, 200));
    await page.click('#kvFooterAccBtnSupport');
    await page.evaluate(() => {
      localStorage.setItem('krishiTheme', 'dark');
      document.documentElement.setAttribute('data-theme', 'dark');
      document.getElementById('krishiFooter').scrollIntoView({ behavior: 'instant', block: 'end' });
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_mobile_390_dark_ml_open.png') });
    await page.click('#kvFooterAccBtnSupport'); // collapse cleanly

    // 430px Public Light (HI, collapsed)
    await page.setViewport({ width: 430, height: 932 });
    await page.select('#kvFooterLangSelect', 'hi');
    await new Promise((r) => setTimeout(r, 200));
    await page.evaluate(() => {
      localStorage.setItem('krishiTheme', 'light');
      document.documentElement.setAttribute('data-theme', 'light');
      document.getElementById('krishiFooter').scrollIntoView({ behavior: 'instant', block: 'end' });
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_mobile_430_hi.png') });

    // 768px Tablet verify open directory mode & capture (TE)
    await page.setViewport({ width: 768, height: 1024 });
    await page.select('#kvFooterLangSelect', 'te');
    await new Promise((r) => setTimeout(r, 250));
    const tabletState = await page.evaluate(() => ({
      ctaVisible: getComputedStyle(document.querySelector('.kv-footer-cta-band')).display !== 'none',
      mobActionsHidden: getComputedStyle(document.querySelector('.kv-footer-mobile-actions')).display === 'none',
      allPanelsVisible: Array.from(document.querySelectorAll('.kv-footer-acc-panel')).every((p) => !p.hidden),
      triggersDisabled: Array.from(document.querySelectorAll('.kv-footer-acc-trigger')).every((b) => b.getAttribute('tabindex') === '-1')
    }));
    assert(tabletState.ctaVisible && tabletState.mobActionsHidden && tabletState.allPanelsVisible && tabletState.triggersDisabled, `Tablet 768px must preserve multi-column open layout: ${JSON.stringify(tabletState)}`);
    await page.evaluate(() => {
      document.getElementById('krishiFooter').scrollIntoView({ behavior: 'instant', block: 'end' });
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_tablet_home_te.png') });

    // Desktop 1366px unchanged verification & screenshot
    await page.select('#kvFooterLangSelect', 'en');
    await page.setViewport({ width: 1366, height: 900 });
    await new Promise((r) => setTimeout(r, 250));
    await page.evaluate(() => {
      document.getElementById('krishiFooter').scrollIntoView({ behavior: 'instant', block: 'end' });
    });
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_desktop_home_en.png') });

    // 6. Test Policy Modal (Privacy / Terms / Disclaimer) and Back-to-Top scrolling on public index.html
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await new Promise((r) => setTimeout(r, 250));
    await page.click('#krishiFooter button[data-footer-policy="privacy"]');
    const privacyOpen = await page.evaluate(() => {
      const m = document.getElementById('kvFooterPolicyModal');
      return {
        isOpen: m.classList.contains('is-open'),
        title: document.getElementById('kvFooterPolicyTitle').textContent.trim(),
        bodyLen: document.getElementById('kvFooterPolicyBody').textContent.trim().length
      };
    });
    assert(privacyOpen.isOpen && privacyOpen.bodyLen > 40, `Privacy modal failed to open properly: ${JSON.stringify(privacyOpen)}`);
    await page.click('#kvFooterPolicyCloseX');
    const modalClosed = await page.evaluate(() => !document.getElementById('kvFooterPolicyModal').classList.contains('is-open'));
    assert.strictEqual(modalClosed, true, 'Policy modal failed to close');

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await new Promise((r) => setTimeout(r, 200));
    const scrollBefore = await page.evaluate(() => window.scrollY);
    assert(scrollBefore > 200, `Expected page scrolled down before clicking Back to Top, got ${scrollBefore}`);
    await page.click('#kvFooterBackToTop');
    await page.waitForFunction(() => window.scrollY <= 5, { timeout: 5000 });

    // 1B. Seed auth session & verify all authenticated farmer pages
    await page.setViewport({ width: 1366, height: 860 });
    await page.goto(`${base}/login.html`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((t, f) => {
      localStorage.setItem('token', t);
      localStorage.setItem('farmer', JSON.stringify(f));
      localStorage.setItem('krishiLang', 'en');
    }, tok, farmer);

    await verifyPageList(['dashboard.html', 'marketplace.html', 'crop-alerts.html', 'farm-accounts.html', 'news.html', 'subsidies.html', 'help.html'], true);

    // Authenticated Dashboard Mobile 390px: verify fullPage capture + ZERO overlap with #kvMobileBottomNav
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(`${base}/dashboard.html`, { waitUntil: 'networkidle2', timeout: 30000 });
    await page.waitForSelector('#krishiFooter .kv-footer-grid', { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 400));
    const bottomNavCheck = await page.evaluate(() => {
      const footer = document.getElementById('krishiFooter');
      const backTop = document.getElementById('kvFooterBackToTop');
      const nav = document.querySelector('.kv-mobile-bottom-nav, #kvMobileBottomNav');
      footer.scrollIntoView({ behavior: 'instant', block: 'end' });
      const btRect = backTop.getBoundingClientRect();
      const navRect = nav ? nav.getBoundingClientRect() : null;
      return {
        hasClass: footer.classList.contains('kv-footer-has-bottom-nav'),
        navFound: Boolean(navRect),
        btBottom: btRect.bottom,
        navTop: navRect ? navRect.top : null
      };
    });
    assert(bottomNavCheck.navFound && bottomNavCheck.hasClass, `Dashboard mobile bottom nav clearance missing: ${JSON.stringify(bottomNavCheck)}`);
    assert(bottomNavCheck.btBottom <= bottomNavCheck.navTop - 6, `Back-to-Top overlaps mobile bottom nav: ${JSON.stringify(bottomNavCheck)}`);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_mobile_dashboard_390_en.png') });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_mobile_dashboard_390_full.png'), fullPage: true });

    // Authenticated Desktop Dashboard Dark (EN) unchanged check
    await page.setViewport({ width: 1366, height: 900 });
    await page.evaluate(() => {
      localStorage.setItem('krishiTheme', 'dark');
      document.documentElement.setAttribute('data-theme', 'dark');
      document.getElementById('krishiFooter').scrollIntoView({ behavior: 'instant', block: 'end' });
    });
    await new Promise((r) => setTimeout(r, 350));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'footer_desktop_dashboard_dark.png') });

    assert.strictEqual(pageErrors.length, 0, `JS errors detected: ${JSON.stringify(pageErrors)}`);
    await ctx.close();
    console.log('FOOTER_ENTERPRISE_VERIFICATION_PASSED');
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
  console.error('FOOTER_ENTERPRISE_TEST_FAILED:', err);
  process.exit(1);
});
