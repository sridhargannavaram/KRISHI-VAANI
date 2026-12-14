/**
 * Krishi Vaani — Chatbot Phase 2 Multi-Turn Conversation Classification & Safety Regression Tests
 * Runs strictly against TEST_DATABASE_URL without mocking OpenRouter fallback behavior.
 */
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const { resolveTargetConnection } = require(path.join(ROOT, 'backend/scripts/migrate-farm-accounts'));

function requireDep(subPath, fallbackPkg) {
  const candidates = [
    path.join(ROOT, subPath),
    path.join('c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani', subPath)
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return require(p);
  }
  return require(fallbackPkg);
}

const axios = requireDep('backend/node_modules/axios', 'axios');
const jwt = requireDep('node_modules/jsonwebtoken', 'jsonwebtoken');
const puppeteer = requireDep('node_modules/puppeteer-core', 'puppeteer-core');
const { Pool } = requireDep('backend/node_modules/pg', 'pg');

const testUrl = resolveTargetConnection('test');
const liveUrl = (process.env.DATABASE_URL || '').trim();
assert(testUrl && testUrl.startsWith('postgres'), 'TEST_DATABASE_URL must be set');
assert.notStrictEqual(testUrl, liveUrl, 'TEST_DATABASE_URL must differ from DATABASE_URL');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await axios.get(url, { timeout: 1500 });
      if (r.status === 200) return r.data;
    } catch (_) {}
    await sleep(300);
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

async function run() {
  const pool = new Pool({ connectionString: testUrl, ssl: { rejectUnauthorized: false } });
  const phone = `+91007${Date.now().toString().slice(-7)}2`;
  const farmer = (await pool.query(
    `INSERT INTO farmers (name, phone, password, city, state, district, preferred_language)
     VALUES ($1, $2, 'fake_hash', 'Guntur', 'Andhra Pradesh', 'Guntur', 'en')
     ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name
     RETURNING id, name, phone, city, state, district, preferred_language`,
    [`Phase2Reg_${Date.now()}`, phone]
  )).rows[0];
  const token = jwt.sign({ id: farmer.id, name: farmer.name, phone: farmer.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });

  const testPort = 4111;
  const baseUrl = `http://127.0.0.1:${testPort}`;
  const mainRoot = 'c:\\Users\\gsridhar\\OneDrive - Chanakya University\\Recordings\\krishi vaani';
  const nodePathEntries = [
    path.join(ROOT, 'node_modules'),
    path.join(ROOT, 'backend/node_modules'),
    path.join(mainRoot, 'node_modules'),
    path.join(mainRoot, 'backend/node_modules')
  ].join(path.delimiter);

  const serverProc = spawn(process.execPath, [path.join(ROOT, 'backend/server.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_PATH: nodePathEntries,
      DATABASE_URL: testUrl,
      NODE_ENV: 'development',
      PORT: String(testPort),
      ALERTGUARD_DRY_RUN: 'true',
      JWT_SECRET: process.env.JWT_SECRET
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let browser = null;
  const reportRows = [];

  try {
    await waitForServer(`${baseUrl}/api-status`);
    const postChat = async (payload) => {
      const t0 = Date.now();
      const res = await axios.post(`${baseUrl}/api/ai-advisory/chat`, payload, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 25000
      });
      return { res, ms: Date.now() - t0 };
    };

    const greetingHistory = [
      { role: 'user', content: 'hi' },
      {
        role: 'assistant',
        content: 'Hello! I am Krishi AI. Ask me about your crops, pest or disease control, soil nutrition, irrigation, weather, or mandi prices.'
      }
    ];

    const t1 = await postChat({ message: 'hi', language: 'en' });
    assert.strictEqual(t1.res.status, 200);
    assert.strictEqual(t1.res.data.source, 'greeting');
    reportRows.push({ case: 'Greeting ("hi")', status: t1.res.status, source: t1.res.data.source, ms: t1.ms });

    const t2 = await postChat({
      message: "What is the weather's effect on agriculture?",
      language: 'en',
      history: greetingHistory,
      weatherData: { main: { temp: 30, humidity: 55 }, wind: { speed: 2.5 }, weather: [{ main: 'Clear' }] }
    });
    assert.strictEqual(t2.res.status, 200);
    assert.strictEqual(t2.res.data.activeCrop, null, 'Assistant greeting containing "prices" must NOT match Paddy (Rice)');
    assert(!/Paddy|Field Scouting/i.test(t2.res.data.advice), 'Weather query after greeting must NOT return Paddy pest fallback');
    assert(/Weather|Irrigation|Spraying|temperature|rain|wind/i.test(t2.res.data.advice), 'Must return weather-related advisory');
    reportRows.push({
      case: 'Weather after greeting',
      status: t2.res.status,
      source: t2.res.data.source,
      degraded: Boolean(t2.res.data.degraded),
      fallbackReason: t2.res.data.fallbackReason || null,
      ms: t2.ms
    });

    const t3 = await postChat({
      message: "What is the weather's effect on agriculture?",
      language: 'en',
      history: [
        { role: 'user', content: 'How can I control pests in tomato crops?' },
        { role: 'assistant', content: 'Inspect Tomato leaves daily and use IPM traps.' }
      ],
      weatherData: { main: { temp: 31, humidity: 60 }, wind: { speed: 3.0 }, weather: [{ main: 'Clouds' }] }
    });
    assert.strictEqual(t3.res.status, 200);
    assert(/Weather|Irrigation|Spraying|temperature|rain|wind/i.test(t3.res.data.advice), 'Current explicit weather query must win over prior Tomato pest turn');
    assert(!/Tomato|Field Scouting/i.test(t3.res.data.advice), 'Weather query must not be hijacked by prior Tomato turn');
    reportRows.push({
      case: 'Weather after Tomato pest turn',
      status: t3.res.status,
      source: t3.res.data.source,
      degraded: Boolean(t3.res.data.degraded),
      ms: t3.ms
    });

    const t4 = await postChat({
      message: 'How can I control pests in tomato crops?',
      language: 'en',
      history: [
        ...greetingHistory,
        { role: 'user', content: "What is the weather's effect on agriculture?" },
        { role: 'assistant', content: t2.res.data.advice }
      ]
    });
    assert.strictEqual(t4.res.status, 200);
    assert(t4.res.data.activeCrop && /tomato/i.test(t4.res.data.activeCrop.id), 'Active crop must resolve to tomato');
    assert(/Tomato/i.test(t4.res.data.advice), 'Must mention Tomato');
    assert(/(IPM|sticky traps|pest|scouting|neem)/i.test(t4.res.data.advice), 'Must return pest control advice');
    reportRows.push({
      case: 'Tomato pest after weather turn',
      status: t4.res.status,
      source: t4.res.data.source,
      degraded: Boolean(t4.res.data.degraded),
      ms: t4.ms
    });

    const t5 = await postChat({
      message: 'Can I use neem oil?',
      language: 'en',
      history: [
        { role: 'user', content: 'How can I control pests in tomato crops?' },
        { role: 'assistant', content: t4.res.data.advice }
      ]
    });
    assert.strictEqual(t5.res.status, 200);
    assert(t5.res.data.activeCrop && /tomato/i.test(t5.res.data.activeCrop.id), 'Follow-up must retain Tomato from user turn');
    assert(/Tomato/i.test(t5.res.data.advice), 'Neem oil follow-up must target Tomato');
    reportRows.push({
      case: 'Follow-up ("Can I use neem oil?") retains Tomato',
      status: t5.res.status,
      source: t5.res.data.source,
      degraded: Boolean(t5.res.data.degraded),
      ms: t5.ms
    });

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.evaluateOnNewDocument((t, f, bUrl) => {
      window.API_BASE_URL = bUrl + '/api';
      localStorage.setItem('token', t);
      localStorage.setItem('krishi_token', t);
      localStorage.setItem('farmerToken', t);
      localStorage.setItem('farmer', JSON.stringify(f));
      localStorage.setItem('krishi_farmer', JSON.stringify(f));
      localStorage.setItem('krishiLang', 'en');
      localStorage.setItem('krishi_lang', 'en');
      localStorage.setItem('kv_lang', 'en');
    }, token, farmer, baseUrl);

    await page.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#chatFab', { timeout: 10000 });
    await page.click('#chatFab');
    await page.waitForSelector('#chatbot-widget.active', { timeout: 5000 });

    const sendInUi = async (text) => {
      const before = await page.$$eval('#chatBody .chat-bubble.bot:not(.chat-typing-bubble)', els => els.length);
      await page.type('#chatInput', text);
      await page.click('#sendChat');
      await page.waitForFunction(
        (n) => document.querySelectorAll('#chatBody .chat-bubble.bot:not(.chat-typing-bubble)').length > n,
        { timeout: 25000 },
        before
      );
      return page.$$eval('#chatBody .chat-bubble.bot:not(.chat-typing-bubble)', els => {
        const last = els[els.length - 1];
        return {
          text: last.querySelector('.chat-bot-text')?.innerText || last.innerText,
          hasDegradedBanner: Boolean(last.querySelector('.chat-fallback-note'))
        };
      });
    };

    const ui1 = await sendInUi('hi');
    assert(/Hello! I am Krishi AI/i.test(ui1.text), 'UI greeting must render');
    assert.strictEqual(ui1.hasDegradedBanner, false, 'Greeting should not show degraded AI banner');

    const ui2 = await sendInUi("What is the weather's effect on agriculture?");
    assert(/Weather|Irrigation|Spraying/i.test(ui2.text), 'UI weather question after greeting must render Weather Advisory');
    assert(!/Paddy|Field Scouting/i.test(ui2.text), 'UI weather question must NOT show Paddy pest fallback');

    const ui3 = await sendInUi('How can I control pests in tomato crops?');
    assert(/Tomato/i.test(ui3.text) && /(pest|IPM|sticky traps)/i.test(ui3.text), 'UI tomato pest turn must render Tomato IPM advice');

    console.log('\n=== CHATBOT PHASE 2 REGRESSION RESULTS (TEST_DATABASE_URL) ===');
    reportRows.forEach((r) => console.log('PASS', JSON.stringify(r)));
    console.log('PASS Chrome multi-turn E2E ("hi" -> weather -> tomato pest) + degraded banner check:', {
      ui1GreetingOk: true,
      ui2WeatherOk: true,
      ui2DegradedBanner: ui2.hasDegradedBanner,
      ui3TomatoPestOk: true,
      ui3DegradedBanner: ui3.hasDegradedBanner
    });
    console.log('ALL PHASE 2 REGRESSION TESTS PASSED (exit 0)');
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (!serverProc.killed) serverProc.kill('SIGTERM');
    await pool.query('DELETE FROM user_activity_logs WHERE farmer_id = $1', [farmer.id]).catch(() => {});
    await pool.query('DELETE FROM farmers WHERE id = $1', [farmer.id]).catch(() => {});
    await pool.end().catch(() => {});
  }
}

run().catch((err) => {
  console.error('PHASE 2 REGRESSION FAILED:', err);
  process.exit(1);
});
