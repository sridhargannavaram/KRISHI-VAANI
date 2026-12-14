const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const axios = require('axios');

let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch (_) {
  puppeteer = require('c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani/node_modules/puppeteer-core');
}

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');

// SAFETY FIRST: Bind TEST_DATABASE_URL before importing config/db.js or server.js
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'perfStep1.test MUST run strictly against TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await runMigration(testUrl);

  const phone = `+91009${Date.now().toString().slice(-7)}1`;
  const farmer = (await db.query(
    `INSERT INTO farmers (name, phone, password, city, state, district)
     VALUES ($1, $2, 'fake_hash', 'Mandya', 'Karnataka', 'Mandya')
     RETURNING id, name, phone, city, state, district`,
    [`PerfFarmer_${RUN_ID}`, phone]
  )).rows[0];
  const token = jwt.sign({ id: farmer.id, name: farmer.name, phone: farmer.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let browser;
  const origFetch = global.fetch;

  try {
    // ---------------------------------------------------------
    // 1. Public Market Price 5-min caching vs Private no-store
    // ---------------------------------------------------------
    const mp1 = await origFetch(`${baseUrl}/api/market-prices?limit=5`);
    assert.strictEqual(mp1.status, 200);
    assert.ok((mp1.headers.get('cache-control') || '').includes('s-maxage=300'), `Expected public s-maxage=300, got ${mp1.headers.get('cache-control')}`);
    assert.strictEqual(mp1.headers.get('x-mandi-cache'), 'MISS');
    const mp1Json = await mp1.json();

    const mp2 = await origFetch(`${baseUrl}/api/market-prices?limit=5`);
    assert.strictEqual(mp2.status, 200);
    assert.strictEqual(mp2.headers.get('x-mandi-cache'), 'HIT');
    const mp2Json = await mp2.json();
    assert.deepStrictEqual(mp2Json.totalRecords, mp1Json.totalRecords);

    const st1 = await origFetch(`${baseUrl}/api/market-prices/states`);
    assert.strictEqual(st1.headers.get('x-mandi-cache'), 'MISS');
    const st2 = await origFetch(`${baseUrl}/api/market-prices/states`);
    assert.strictEqual(st2.headers.get('x-mandi-cache'), 'HIT');

    // Authenticated requests NEVER use public HTTP cache
    const mpAuth = await origFetch(`${baseUrl}/api/market-prices?limit=5`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.strictEqual(mpAuth.status, 200);
    const ccAuth = mpAuth.headers.get('cache-control') || '';
    assert.ok(ccAuth.includes('private') && ccAuth.includes('no-store'), `Authenticated mandi response must be private, no-store, got: ${ccAuth}`);
    assert.strictEqual(mpAuth.headers.get('x-mandi-cache'), 'BYPASS');

    // Listings (authenticated or not) NEVER publicly cached
    const lstAuth = await origFetch(`${baseUrl}/api/market-prices/listings`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.strictEqual(lstAuth.status, 200);
    assert.ok((lstAuth.headers.get('cache-control') || '').includes('no-store'));
    assert.strictEqual(lstAuth.headers.get('x-mandi-cache'), 'BYPASS');

    // Farm Accounts records parallel query endpoint sanity check
    const faRes = await origFetch(`${baseUrl}/api/farm-accounts/records`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.strictEqual(faRes.status, 200);
    const faData = await faRes.json();
    assert.strictEqual(faData.success, true);
    assert.ok(Array.isArray(faData.harvests) && Array.isArray(faData.sales) && Array.isArray(faData.payments) && Array.isArray(faData.expenses) && Array.isArray(faData.stockUses));
    console.log('TEST 1 PASS: Public 5-min market cache vs private/auth no-store & parallel Farm Accounts reads');

    // ---------------------------------------------------------
    // 2. Seasonal AI: 3s timeout -> non-AI fallback & 4-part cache key
    // ---------------------------------------------------------
    // Stub axios.post for OpenRouter calls only
    let openRouterCalls = 0;
    let simulateSlowAi = true;
    const origAxiosPost = axios.post;
    const origKey = process.env.OPENROUTER_API_KEY;
    process.env.OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || 'test-key-for-stubbed-fetch';

    axios.post = async (url, data, config = {}) => {
      const urlStr = String(url || '');
      if (urlStr.includes('openrouter.ai/api/v1/chat/completions')) {
        openRouterCalls += 1;
        if (simulateSlowAi) {
          return await new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error('late')), 8000);
            if (config.signal) {
              config.signal.addEventListener('abort', () => {
                clearTimeout(t);
                const err = new Error('Aborted');
                err.name = 'AbortError';
                reject(err);
              }, { once: true });
            }
          });
        }
        const mockCrops = ['Ragi', 'Paddy', 'Maize', 'Groundnut', 'Tomato', 'Turmeric'].map((name, idx) => ({
          id: `c${idx + 1}`,
          name,
          category: 'cereals',
          sowingWindow: 'Jun-Jul',
          reason: `${name} suits district weather.`
        }));
        return {
          status: 200,
          data: {
            choices: [{
              message: {
                content: JSON.stringify({
                  crops: mockCrops,
                  summary: 'Fast AI seasonal advice for test.'
                })
              }
            }]
          }
        };
      }
      return origAxiosPost.call(axios, url, data, config);
    };

    const uniqueDistrict = `PerfDist_${RUN_ID}`;
    const tSlow0 = Date.now();
    const slowSeasonal = await origFetch(`${baseUrl}/api/ai-advisory/seasonal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        district: uniqueDistrict,
        state: 'Karnataka',
        season: 'Kharif',
        language: 'en',
        weatherData: { temp: 28, humidity: 65, condition: 'Clear' }
      })
    });
    const slowMs = Date.now() - tSlow0;
    assert.strictEqual(slowSeasonal.status, 200);
    const slowBody = await slowSeasonal.json();
    assert.strictEqual(slowBody.source, 'non_ai_fallback');
    assert.strictEqual(slowBody.aiTimedOut, true);
    assert.ok(Array.isArray(slowBody.crops) && slowBody.crops.length >= 6);
    assert.ok(slowMs >= 2800 && slowMs < 4200, `Expected ~3000ms non-AI cutoff, got ${slowMs}ms`);

    // Now test fast AI + cache key sensitivity (district, season, language, weather)
    simulateSlowAi = false;
    openRouterCalls = 0;

    const basePayload = {
      district: `${uniqueDistrict}_cache`,
      state: 'Karnataka',
      season: 'Kharif',
      language: 'kn',
      weatherData: { temp: 27, humidity: 64, condition: 'Clear' }
    };

    const c1 = await (await origFetch(`${baseUrl}/api/ai-advisory/seasonal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload)
    })).json();
    assert.ok(!c1._cached, 'First seasonal response should not be from cache');
    assert.strictEqual(openRouterCalls, 1);

    const c2 = await (await origFetch(`${baseUrl}/api/ai-advisory/seasonal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload)
    })).json();
    assert.strictEqual(c2._cached, true);
    assert.strictEqual(openRouterCalls, 1, 'Same district+season+language+weather must hit cache');

    const cDiffSeason = await (await origFetch(`${baseUrl}/api/ai-advisory/seasonal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...basePayload, season: 'Rabi' })
    })).json();
    assert.ok(!cDiffSeason._cached);
    assert.strictEqual(openRouterCalls, 2);

    const cDiffLang = await (await origFetch(`${baseUrl}/api/ai-advisory/seasonal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...basePayload, language: 'te' })
    })).json();
    assert.ok(!cDiffLang._cached);
    assert.strictEqual(openRouterCalls, 3);

    const cDiffWeather = await (await origFetch(`${baseUrl}/api/ai-advisory/seasonal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...basePayload, weatherData: { temp: 36, humidity: 30, condition: 'Rain' } })
    })).json();
    assert.ok(!cDiffWeather._cached);
    assert.strictEqual(openRouterCalls, 4);

    if (origKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = origKey;
    axios.post = origAxiosPost;
    console.log(`TEST 2 PASS: Seasonal AI timed out cleanly at ${slowMs}ms & 4-part cache verified (calls=${openRouterCalls})`);

    // Clean up seasonal DB cache rows created for this test run
    await db.query(`DELETE FROM seasonal_cache WHERE key LIKE $1`, [`%${uniqueDistrict.toLowerCase()}%`]);

    // 2B. Backend /tts fails fast within ~3s when Edge TTS unreachable/slow
    const ttsT0 = Date.now();
    const ttsRes = await origFetch(`${baseUrl}/api/ai-advisory/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Test voice latency', lang: 'en' })
    });
    const ttsMs = Date.now() - ttsT0;
    assert.ok(ttsMs <= 4200, `Backend /tts must fail fast around 3000ms when offline/slow, took ${ttsMs}ms (status=${ttsRes.status})`);
    console.log(`TEST 2B PASS: Backend /tts bounded (${ttsMs}ms, status=${ttsRes.status})`);

    // ---------------------------------------------------------
    // 3. Static HTML check & Browser tests: Voice 3s fallback/missing-voice & Lazy loading
    // ---------------------------------------------------------
    const cropAlertsHtml = fs.readFileSync(path.join(__dirname, '../../frontend/crop-alerts.html'), 'utf8');
    assert.ok(!cropAlertsHtml.includes('<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js'), 'crop-alerts.html must not eagerly include Chart.js');

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    // 3A. Voice 3s timeout -> browser fallback vs missing voice notice
    const vPage = await browser.newPage();
    await vPage.setRequestInterception(true);
    vPage.on('request', async (req) => {
      if (req.url().includes('/api/ai-advisory/tts')) {
        // Delay 6s so client 3000ms abort triggers!
        setTimeout(() => {
          try {
            req.respond({ status: 503, contentType: 'application/json', body: '{"error":"slow"}' });
          } catch (_) {}
        }, 6000);
        return;
      }
      req.continue();
    });
    await vPage.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
    await vPage.addScriptTag({ url: `${baseUrl}/assets/js/krishiVoice.js` });

    // Subcase 1: Browser HAS a Kannada voice -> falls back cleanly at ~3s without showing missing-voice toast
    const voiceOkResult = await vPage.evaluate(async () => {
      window.__spoken = [];
      const fakeVoices = [{ name: 'Google Kannada', lang: 'kn-IN', localService: false }];
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => fakeVoices,
          cancel: () => {},
          pause: () => {},
          resume: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          speak: (u) => {
            window.__spoken.push({ text: u.text, lang: u.lang });
            if (u.onend) setTimeout(u.onend, 10);
          }
        }
      });
      window.SpeechSynthesisUtterance = function (txt) { this.text = txt; };
      const t0 = Date.now();
      window.KrishiVoice.speak({ text: 'నమస్కారం రైతు', lang: 'kn' });
      await new Promise((r) => setTimeout(r, 3400));
      return {
        elapsed: Date.now() - t0,
        spoken: window.__spoken,
        toastVisible: Boolean(document.getElementById('kvVoiceNoticeToast') && document.getElementById('kvVoiceNoticeToast').style.display !== 'none')
      };
    });
    assert.ok(voiceOkResult.spoken.length >= 1, `Expected browser speech fallback after 3s timeout, got ${JSON.stringify(voiceOkResult)}`);
    assert.strictEqual(voiceOkResult.spoken[0].lang, 'kn-IN');
    assert.strictEqual(voiceOkResult.toastVisible, false);

    // Subcase 2: Browser ONLY has English voice when requesting Telugu -> MUST NOT read in English, MUST show notice!
    const voiceMissingResult = await vPage.evaluate(async () => {
      window.__spoken = [];
      const enOnlyVoices = [{ name: 'Microsoft David', lang: 'en-US', localService: true }];
      window.speechSynthesis.getVoices = () => enOnlyVoices;
      let eventMsg = null;
      window.addEventListener('krishi:voiceUnavailable', (e) => { eventMsg = e.detail; }, { once: true });
      window.KrishiVoice.speak({ text: 'తెలుగు వార్త', lang: 'te' });
      await new Promise((r) => setTimeout(r, 3400));
      const toast = document.getElementById('kvVoiceNoticeToast');
      return {
        spoken: window.__spoken,
        eventMsg,
        toastVisible: Boolean(toast && toast.style.display !== 'none'),
        toastText: toast ? toast.textContent : ''
      };
    });
    assert.strictEqual(voiceMissingResult.spoken.length, 0, 'Must NOT speak Telugu with English voice');
    assert.strictEqual(voiceMissingResult.toastVisible, true, 'Expected missing-voice notice toast');
    assert.ok(voiceMissingResult.toastText.includes('తెలుగు'), `Expected Telugu notice, got: ${voiceMissingResult.toastText}`);
    await vPage.close();
    console.log('TEST 3 PASS: Voice 3s client cutoff + strict language browser fallback & missing-voice notice');

    // 3B. Lazy Loading verification on dashboard.html and marketplace.html
    // Dashboard: top-of-viewport mobile load must NOT fetch Leaflet or Chart.js eagerly
    const dPage = await browser.newPage();
    await dPage.setViewport({ width: 390, height: 844 });
    const dReqs = [];
    dPage.on('request', (req) => dReqs.push(req.url()));
    await dPage.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
    await dPage.evaluate((t, f) => {
      localStorage.setItem('token', t);
      localStorage.setItem('farmer', JSON.stringify(f));
      localStorage.setItem('krishiLang', 'en');
    }, token, farmer);
    await dPage.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'networkidle2' });
    await sleep(400);
    const eagerLeafletDash = dReqs.filter((u) => u.includes('leaflet') || u.includes('chart.umd.js'));
    assert.strictEqual(eagerLeafletDash.length, 0, `Dashboard must not eagerly load Leaflet/Chart on initial viewport, loaded: ${eagerLeafletDash.join(', ')}`);
    // Trigger map demand by clicking #dashMapContainer
    await dPage.click('#dashMapContainer');
    await dPage.waitForFunction(() => typeof window.L !== 'undefined' && typeof window.L.map === 'function', { timeout: 15000 });
    await dPage.close();

    // Marketplace: initial load must NOT load Leaflet or Chart.js
    const mPage = await browser.newPage();
    await mPage.setViewport({ width: 390, height: 844 });
    const mReqs = [];
    await mPage.setRequestInterception(true);
    mPage.on('request', (req) => {
      const url = req.url();
      mReqs.push(url);
      if (url.includes('/api/market-prices/state-comparison')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            commodity: 'Tomato',
            totalStates: 2,
            minDate: '2026-12-10',
            maxDate: '2026-12-14',
            states: [
              { state: 'Karnataka', modal_price: 2400, min_price: 2000, max_price: 2800, markets_count: 5, earliest_arrival_date: '2026-12-10', latest_arrival_date: '2026-12-14', price_unit: 'Rs/Quintal' },
              { state: 'Maharashtra', modal_price: 1900, min_price: 1600, max_price: 2200, markets_count: 4, earliest_arrival_date: '2026-12-10', latest_arrival_date: '2026-12-14', price_unit: 'Rs/Quintal' }
            ]
          })
        });
      }
      if (url.includes('/api/market-prices/compare')) {
        return req.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            commodity: 'Tomato',
            markets: [
              { market: 'Mandya', district: 'Mandya', state: 'Karnataka', commodity: 'Tomato', variety: 'Local', modal_price: 2400, min_price: 2000, max_price: 2800, price_unit: 'Rs/Quintal', arrival_date: '2026-12-14', latitude: 12.5218, longitude: 76.8951 }
            ]
          })
        });
      }
      req.continue();
    });
    await mPage.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
    await mPage.evaluate((t, f) => {
      localStorage.setItem('token', t);
      localStorage.setItem('farmer', JSON.stringify(f));
    }, token, farmer);
    await mPage.goto(`${baseUrl}/marketplace.html`, { waitUntil: 'networkidle2' });
    await sleep(400);
    const eagerMkt = mReqs.filter((u) => u.includes('leaflet') || u.includes('chart.umd.js'));
    assert.strictEqual(eagerMkt.length, 0, `Marketplace must not eagerly load Leaflet/Chart, loaded: ${eagerMkt.join(', ')}`);
    // Switch to Price Trends tab -> triggers state comparison Chart.js lazy load
    const trendsBtn = await mPage.$('#mandiTab_trends');
    assert.ok(trendsBtn, 'Price Trends tab button #mandiTab_trends must exist');
    await trendsBtn.click();
    await mPage.waitForFunction(() => typeof window.Chart !== 'undefined', { timeout: 15000 });
    // Trigger detail modal map -> triggers Leaflet lazy load on demand
    await mPage.evaluate(() => {
      if (typeof window.openPriceDetailModal === 'function') {
        window.openPriceDetailModal({
          commodity: 'Tomato',
          market: 'Mandya',
          district: 'Mandya',
          state: 'Karnataka',
          modal_price: 2400,
          min_price: 2000,
          max_price: 2800,
          arrival_date: '2026-12-14',
          latitude: 12.5218,
          longitude: 76.8951
        });
      } else if (typeof window.kvLoadLeaflet === 'function') {
        window.kvLoadLeaflet();
      }
    });
    await mPage.waitForFunction(() => typeof window.L !== 'undefined' && typeof window.L.map === 'function', { timeout: 15000 });
    await mPage.close();
    console.log('TEST 4 PASS: Zero eager Leaflet/Chart.js requests on initial load; demand loading confirmed');

  } finally {
    global.fetch = origFetch;
    if (browser) await browser.close();
    server.close();
    await db.query(`DELETE FROM farmers WHERE id = $1`, [farmer.id]).catch(() => {});
    await db.pool.end();
  }
}

main().catch((err) => {
  console.error('perfStep1.test FAILED:', err);
  process.exit(1);
});
