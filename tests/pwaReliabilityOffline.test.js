const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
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

const ROOT = path.join(__dirname, '..');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function main() {
  await runMigration(testUrl);

  const suffix = crypto.randomBytes(3).toString('hex');
  const farmerA = await Farmer.create({
    name: `PwaFarmer A ${suffix}`,
    phone: `989933${Math.floor(1000 + Math.random() * 8999)}`,
    password: 'TestPassword@123',
    state: 'Karnataka',
    district: 'Bengaluru Rural',
    city: 'Doddaballapura',
    lat: 13.29,
    lng: 77.54,
    isVerified: true
  });
  const farmerB = await Farmer.create({
    name: `PwaFarmer B ${suffix}`,
    phone: `989944${Math.floor(1000 + Math.random() * 8999)}`,
    password: 'TestPassword@123',
    state: 'Telangana',
    district: 'Warangal',
    city: 'Warangal',
    lat: 17.97,
    lng: 79.59,
    isVerified: true
  });

  const tokenA = jwt.sign({ id: farmerA.id, phone: farmerA.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const tokenB = jwt.sign({ id: farmerB.id, phone: farmerB.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const openSockets = new Set();
  let simulateNetworkCut = false;
  const server = app.listen(0, '127.0.0.1');
  server.on('connection', (sock) => {
    if (simulateNetworkCut) {
      sock.destroy();
      return;
    }
    openSockets.add(sock);
    sock.on('close', () => openSockets.delete(sock));
  });
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });

  const results = [];

  try {
    // 1. Static checks: manifest, SW precache URLs on disk & HTTP 200, no-cache headers, and API cache whitelist
    const manifestRes = await fetch(`${base}/manifest.json`);
    assert.strictEqual(manifestRes.status, 200);
    const manifest = await manifestRes.json();
    assert.strictEqual(manifest.display, 'standalone');
    assert.strictEqual(manifest.start_url, '/dashboard.html');
    for (const ic of (manifest.icons || [])) {
      const iconRes = await fetch(`${base}${ic.src}`);
      assert.strictEqual(iconRes.status, 200, `Manifest icon must serve 200: ${ic.src}`);
    }

    const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const swHeaderRule = (vercelCfg.headers || []).find(h => h.source === '/sw.js');
    const fcmHeaderRule = (vercelCfg.headers || []).find(h => h.source === '/firebase-messaging-sw.js');
    assert(swHeaderRule, 'vercel.json must define no-cache headers for /sw.js');
    assert(fcmHeaderRule, 'vercel.json must define no-cache headers for /firebase-messaging-sw.js');
    const hasNoCacheHdr = (rule) => rule.headers.some(x => x.key === 'Cache-Control' && /no-cache/i.test(x.value) && /no-store/i.test(x.value));
    assert(hasNoCacheHdr(swHeaderRule), '/sw.js in vercel.json must send no-cache, no-store');
    assert(hasNoCacheHdr(fcmHeaderRule), '/firebase-messaging-sw.js in vercel.json must send no-cache, no-store');

    for (const swPath of ['/sw.js', '/firebase-messaging-sw.js']) {
      const swHttp = await fetch(`${base}${swPath}`);
      assert.strictEqual(swHttp.status, 200);
      const cc = swHttp.headers.get('cache-control') || '';
      assert(/no-cache/i.test(cc) && /no-store/i.test(cc) && /must-revalidate/i.test(cc), `${swPath} must return strict no-cache headers, got: ${cc}`);
      assert.strictEqual(swHttp.headers.get('service-worker-allowed'), '/', `${swPath} must allow root scope`);
    }

    const swSrc = fs.readFileSync(path.join(ROOT, 'frontend/sw.js'), 'utf8');
    assert(!swSrc.includes("'/api/market-prices/filters')"), 'Nonexistent exact /api/market-prices/filters cache entry must be removed');
    assert(!swSrc.includes("pathname.startsWith('/api/weather')"), 'Overly broad /api/weather prefix must be replaced by exact public weather endpoints');

    // Extract APP_SHELL_URLS and verify every single asset exists on disk and serves HTTP 200
    const swVm = { URL, self: { location: { origin: base }, addEventListener: () => {} }, Response };
    vm.runInNewContext(`${swSrc}\n;this.__APP_SHELL_URLS = APP_SHELL_URLS;`, swVm);
    assert(Array.isArray(swVm.__APP_SHELL_URLS) && swVm.__APP_SHELL_URLS.includes('/subsidies.html'));
    assert(swVm.__APP_SHELL_URLS.includes('/offline.html'));
    assert(swVm.__APP_SHELL_URLS.includes('/assets/js/chatbotAssistant.js'));
    assert(swVm.__APP_SHELL_URLS.includes('/assets/js/mandiWorkspace.js'));
    for (const u of swVm.__APP_SHELL_URLS) {
      const r = await fetch(`${base}${u}`);
      assert.strictEqual(r.status, 200, `Precached APP_SHELL_URLS item failed (${r.status}): ${u}`);
    }
    results.push({ test: '1_manifest_headers_precache_assets_and_whitelist', pass: true, precacheCount: swVm.__APP_SHELL_URLS.length });

    // 2. Unit check on SW cache upgrade & obsolete cache cleanup (preserves unrelated caches)
    const fakeCachesMap = new Map([
      ['krishi-vaani-shell-v2', true],
      ['krishi-vaani-api-v3', true],
      ['third-party-unrelated-cache', true],
      ['krishi-vaani-shell-v4', true],
      ['krishi-vaani-api-v4', true]
    ]);
    const swListeners = {};
    vm.runInNewContext(swSrc, {
      URL,
      Response,
      self: {
        location: { origin: base },
        addEventListener: (ev, fn) => { swListeners[ev] = fn; },
        skipWaiting: () => Promise.resolve(),
        clients: { claim: () => Promise.resolve() }
      },
      caches: {
        keys: async () => Array.from(fakeCachesMap.keys()),
        delete: async (k) => fakeCachesMap.delete(k),
        open: async () => ({ put: async () => {}, add: async () => {} }),
        match: async () => null
      },
      fetch: async () => new Response('ok', { status: 200 })
    });
    let activatePromise = null;
    swListeners.activate({ waitUntil: (p) => { activatePromise = p; } });
    await activatePromise;
    assert(!fakeCachesMap.has('krishi-vaani-shell-v2'), 'Obsolete v2 cache must be deleted');
    assert(!fakeCachesMap.has('krishi-vaani-api-v3'), 'Obsolete v3 cache must be deleted');
    assert(fakeCachesMap.has('krishi-vaani-shell-v4'), 'Current static cache must remain');
    assert(fakeCachesMap.has('krishi-vaani-api-v4'), 'Current API cache must remain');
    assert(fakeCachesMap.has('third-party-unrelated-cache'), 'Unrelated browser caches must never be deleted');
    results.push({ test: '2_cache_upgrade_and_obsolete_cleanup', pass: true });

    // 3. Real Chrome SW registration, first-time install, offline public pages + uncached /offline.html fallback, and online recovery
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.goto(`${base}/index.html`, { waitUntil: 'networkidle2', timeout: 25000 });

    const swRegInfo = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const cacheKeys = await caches.keys();
      const shellCache = await caches.open('krishi-vaani-shell-v4');
      const shellKeys = (await shellCache.keys()).map(r => new URL(r.url).pathname);
      return {
        hasController: Boolean(navigator.serviceWorker.controller),
        scriptURL: reg.active ? reg.active.scriptURL : '',
        cacheKeys,
        hasOfflineHtml: shellKeys.includes('/offline.html'),
        hasSubsidiesHtml: shellKeys.includes('/subsidies.html'),
        hasNewsHtml: shellKeys.includes('/news.html'),
        hasManifest: shellKeys.includes('/manifest.json')
      };
    });
    assert(swRegInfo.scriptURL.includes('/sw.js') || swRegInfo.scriptURL.includes('/firebase-messaging-sw.js'), `SW must be active, got: ${JSON.stringify(swRegInfo)}`);
    assert(swRegInfo.cacheKeys.includes('krishi-vaani-shell-v4'), 'First-time install must create krishi-vaani-shell-v4');
    assert(swRegInfo.hasOfflineHtml && swRegInfo.hasSubsidiesHtml && swRegInfo.hasNewsHtml && swRegInfo.hasManifest);

    // Reload once so SW cleanly controls page before testing offline navigation
    await page.reload({ waitUntil: 'networkidle2', timeout: 25000 });
    const isControlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
    assert.strictEqual(isControlled, true, 'Service worker must control client after reload');

    // Visit subsidies.html online first so public API response caches cleanly
    await page.goto(`${base}/subsidies.html`, { waitUntil: 'networkidle2', timeout: 25000 });
    await page.waitForSelector('#subsidiesGrid .subsidy-card', { timeout: 10000 });

    // Also make authenticated private API calls as Farmer A while controlled by SW -> MUST NOT enter CacheStorage
    await page.evaluate(async (tok, fid) => {
      localStorage.setItem('token', tok);
      localStorage.setItem('farmer', JSON.stringify({ id: fid, name: 'PwaFarmer A' }));
      await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${tok}` } });
      await fetch('/api/farmer/crops', { headers: { Authorization: `Bearer ${tok}` } });
      await fetch('/api/notifications/preferences', { headers: { Authorization: `Bearer ${tok}` } });
      await fetch('/api/subsidies/assistant-context', { headers: { Authorization: `Bearer ${tok}` } });
      await fetch(`/api/weather/farmer/${fid}`, { headers: { Authorization: `Bearer ${tok}` } });
    }, tokenA, farmerA.id);

    const apiCacheKeysOnline = await page.evaluate(async () => {
      const apiCache = await caches.open('krishi-vaani-api-v4');
      return (await apiCache.keys()).map(r => new URL(r.url).pathname);
    });
    for (const privPath of ['/api/auth/me', '/api/farmer/crops', '/api/notifications/preferences', '/api/subsidies/assistant-context', `/api/weather/farmer/${farmerA.id}`]) {
      assert(!apiCacheKeysOnline.includes(privPath), `Private/auth API must NEVER be cached in SW CacheStorage: ${privPath}`);
    }
    assert(apiCacheKeysOnline.includes('/api/subsidies'), 'Public /api/subsidies read should be cached cleanly');

    // Helper that disconnects BOTH Chrome renderer (setOfflineMode) AND physical TCP transport
    // so the Chromium Service Worker thread hits real network disconnection without mocks.
    async function setBrowserTrulyOffline(offline) {
      simulateNetworkCut = offline;
      if (offline) {
        for (const s of openSockets) {
          try { s.destroy(); } catch (_) {}
        }
        openSockets.clear();
      }
      await page.setOfflineMode(offline);
    }

    // Switch Chrome genuinely OFFLINE
    await setBrowserTrulyOffline(true);

    // Offline load of supported public page (/subsidies.html)
    await page.goto(`${base}/subsidies.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    const offlineSubState = await page.evaluate(async () => {
      await new Promise(r => setTimeout(r, 600));
      return {
        onLine: navigator.onLine,
        hasOfflineToast: Boolean(document.getElementById('kvOfflineToast')),
        cardsCount: document.querySelectorAll('#subsidiesGrid .subsidy-card').length
      };
    });
    assert.strictEqual(offlineSubState.onLine, false, 'Browser must report offline state');
    assert.strictEqual(offlineSubState.hasOfflineToast, true, 'Offline banner must clearly indicate saved/offline mode');
    assert(offlineSubState.cardsCount >= 17, 'Cached public subsidies page must render saved catalog cleanly offline');

    // Offline load of an uncached HTML route -> SW catch must serve /offline.html without fabricated live data
    await page.goto(`${base}/nonexistent-public-page.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
    const offlineFallbackText = await page.evaluate(() => document.body.innerText || '');
    assert(/You are currently offline/i.test(offlineFallbackText) && /not simulated/i.test(offlineFallbackText), `Expected safe offline.html fallback, got: ${offlineFallbackText}`);

    // Reconnect ONLINE -> offline.html auto-reloads cleanly on 'online' event, then verify /index.html live recovery
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => null),
      setBrowserTrulyOffline(false)
    ]);
    await page.goto(`${base}/index.html`, { waitUntil: 'networkidle2', timeout: 25000 });
    const onlineRecoverState = await page.evaluate(() => ({
      onLine: navigator.onLine,
      hasOfflineToast: Boolean(document.getElementById('kvOfflineToast')),
      hasTitle: Boolean(document.title && document.title.length > 0)
    }));
    assert.strictEqual(onlineRecoverState.onLine, true);
    assert.strictEqual(onlineRecoverState.hasOfflineToast, false, 'Offline banner must disappear once back online');
    results.push({ test: '3_sw_registration_offline_fallback_and_online_recovery', pass: true, offlineSubState, onlineRecoverState });

    // 4. Logout & Farmer A -> Farmer B account switching purge API caches and GPS state cleanly
    await page.evaluate(async (tokA, fA) => {
      localStorage.setItem('token', tokA);
      localStorage.setItem('farmer', JSON.stringify(fA));
      if (typeof window.setScopedFarmerGpsLocation === 'function') {
        window.setScopedFarmerGpsLocation({ lat: 13.29, lon: 77.54, city: 'Doddaballapura' });
      }
      // Verify /api/subsidies was cached in krishi-vaani-api-v4 before logout
      const c = await caches.open('krishi-vaani-api-v4');
      await c.put('/api/test-sentinel', new Response('sentinel'));
    }, tokenA, farmerA);

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }),
      page.evaluate(() => { if (typeof logout === 'function') return logout(); })
    ]);
    await new Promise(r => setTimeout(r, 300));

    const postLogoutCheck = await page.evaluate(async () => {
      const keys = await caches.keys();
      return {
        token: localStorage.getItem('token'),
        gps: localStorage.getItem('farmer_gps_location'),
        hasApiCache: keys.some(k => k.startsWith('krishi-vaani-api-'))
      };
    });
    assert.strictEqual(postLogoutCheck.token, null);
    assert.strictEqual(postLogoutCheck.gps, null);
    assert.strictEqual(postLogoutCheck.hasApiCache, false, 'Logout must purge krishi-vaani-api-* caches cleanly');

    // Verify cached dashboard.html offline after logout cannot bypass authentication or show Farmer A data
    await setBrowserTrulyOffline(true);
    await page.goto(`${base}/dashboard.html`, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 300));
    const offlineAuthCheck = await page.evaluate(() => ({
      href: window.location.href,
      bodyText: document.body ? document.body.innerText : ''
    }));
    assert(!offlineAuthCheck.href.endsWith('/dashboard.html') || /login\.html|offline/i.test(offlineAuthCheck.href + offlineAuthCheck.bodyText), `Logged-out offline /dashboard.html must redirect to login or safe offline gate, got: ${offlineAuthCheck.href}`);
    assert(!offlineAuthCheck.bodyText.includes(farmerA.name) && !offlineAuthCheck.bodyText.includes(farmerA.phone), 'Logged-out offline page must never show Farmer A profile data');
    await setBrowserTrulyOffline(false);

    // Also test direct Farmer A -> Farmer B switch without explicit logout click
    await page.evaluate(async (tokA, fA, tokB, fB) => {
      localStorage.setItem('token', tokA);
      localStorage.setItem('farmer', JSON.stringify(fA));
      localStorage.setItem('kv_active_gps_farmer_id', fA.id);
      const c = await caches.open('krishi-vaani-api-v4');
      await c.put('/api/switch-sentinel', new Response('farmerA-stale'));
      // Switch credentials to Farmer B and run app scope check
      localStorage.setItem('token', tokB);
      localStorage.setItem('farmer', JSON.stringify(fB));
      if (typeof window.getScopedFarmerGpsLocation === 'function') {
        window.getScopedFarmerGpsLocation();
      }
    }, tokenA, farmerA, tokenB, farmerB);
    await new Promise(r => setTimeout(r, 300));

    const postSwitchKeys = await page.evaluate(async () => caches.keys());
    assert(!postSwitchKeys.some(k => k.startsWith('krishi-vaani-api-')), 'Account switch must purge previous farmer API cache');
    results.push({ test: '4_private_api_isolation_logout_and_account_switch_cleanup', pass: true });

    await ctx.close();
    console.log(JSON.stringify({ ok: true, passed: results.length, results }, null, 2));
  } finally {
    await browser.close().catch(() => {});
    server.close();
    for (const fid of [farmerA.id, farmerB.id]) {
      await db.query('DELETE FROM farmer_activity_logs WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM user_activity_logs WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM farmer_login_history WHERE farmer_id = $1', [fid]).catch(() => {});
      await db.query('DELETE FROM farmers WHERE id = $1', [fid]).catch(() => {});
    }
    await db.pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('❌ PWA Reliability & Offline tests failed:', err);
  process.exit(1);
});
