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

// SAFETY FIRST: Bind TEST_DATABASE_URL strictly before loading config/db.js or server.js
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';
delete process.env.ENABLE_PHOTO_DIAGNOSIS; // Verify OFF by default

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'chatbotComplete.test MUST run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\gsridhar\\.gemini\\antigravity\\brain\\ff776371-7bec-43e9-866f-6e7a94a5836e';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LANG_QUESTIONS = {
  te: {
    pest: 'టమోటా పంటలో తెగుళ్లను ఎలా నివారించాలి?',
    pest2: 'టమోటా ఆకు ముడత పురుగు నివారణ ఎలా?',
    spray: 'టమోటా పంటపై పురుగుమందు పిచికారీ మోతాదు ఎంత?',
    greeting: 'నమస్కారం',
    aiMock: '• టమోటా మొక్కల ఆకుల అడుగుభాగం రోజూ పరిశీలించండి.\n• పసుపు జిగురు అట్టలు మరియు వేప నూనె ఆధారిత నియంత్రణ పాటించండి.\n• రసాయన మందుల కోసం స్థానిక వ్యవసాయ అధికారి లేదా KVK ని సంప్రదించండి.',
    ytTitle: 'టమోటా పంటలో సస్యరక్షణ మరియు తెగుళ్ల నివారణ'
  },
  kn: {
    pest: 'ಟೊಮೆಟೊ ಬೆಳೆಯಲ್ಲಿ ಕೀಟಗಳನ್ನು ಹೇಗೆ ನಿಯಂತ್ರಿಸಬೇಕು?',
    spray: 'ಟೊಮೆಟೊ ಬೆಳೆಗೆ ಔಷಧ ಸಿಂಪಡಣೆ ಪ್ರಮಾಣ ಎಷ್ಟು?',
    greeting: 'ನಮಸ್ಕಾರ',
    aiMock: '• ಟೊಮೆಟೊ ಎಲೆಗಳ ಕೆಳಭಾಗವನ್ನು ಪ್ರತಿದಿನ ಪರಿಶೀಲಿಸಿ.\n• ಹಳದಿ ಅಂಟು ಬಲೆಗಳು ಮತ್ತು ಬೇವಿನ ಎಣ್ಣೆ ಸಿಂಪಡಣೆ ಬಳಸಿ.\n• ನಿಖರ ಪ್ರಮಾಣಕ್ಕಾಗಿ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿ ಅಥವಾ KVK ಯನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    ytTitle: 'ಟೊಮೆಟೊ ಬೆಳೆ ಕೀಟ ನಿರ್ವಹಣೆ ಮಾರ್ಗದರ್ಶಿ'
  },
  hi: {
    pest: 'टमाटर की फसल में कीटों को कैसे नियंत्रित करें?',
    spray: 'टमाटर की फसल पर कीटनाशक छिड़काव की मात्रा क्या है?',
    greeting: 'नमस्ते',
    aiMock: '• टमाटर की पत्तियों के निचले हिस्से की नियमित जांच करें।\n• पीले चिपचिपे जाल और नीम तेल आधारित जैविक उपाय अपनाएं।\n• सटीक दवा और मात्रा के लिए नजदीकी कृषि अधिकारी या KVK से सलाह लें।',
    ytTitle: 'टमाटर की फसल में कीट प्रबंधन की जानकारी'
  },
  en: {
    pest: 'How can I control pests in Tomato crops?',
    spray: 'What pesticide chemical spray dose should I use for tomato?',
    greeting: 'Hello',
    aiMock: '• Inspect tomato leaf undersides daily and remove heavily damaged foliage.\n• Set up yellow sticky traps and apply early neem-based preventive care.\n• Always confirm chemical choices and exact dosages with your local Agriculture Officer or KVK.',
    ytTitle: 'Integrated Pest Management for Tomato Crops'
  }
};

function rectsOverlap(a, b, pad = 0) {
  if (!a || !b || a.width === 0 || a.height === 0 || b.width === 0 || b.height === 0) return false;
  return !(a.right <= b.left + pad || a.left >= b.right - pad || a.bottom <= b.top + pad || a.top >= b.bottom - pad);
}

async function main() {
  await runMigration(testUrl);

  const phone = `+91008${Date.now().toString().slice(-7)}2`;
  const farmer = (await db.query(
    `INSERT INTO farmers (name, phone, password, city, state, district, preferred_language)
     VALUES ($1, $2, 'fake_hash', 'Guntur', 'Andhra Pradesh', 'Guntur', 'te')
     RETURNING id, name, phone, city, state, district, preferred_language`,
    [`ChatTestFarmer_${RUN_ID}`, phone]
  )).rows[0];
  const token = jwt.sign({ id: farmer.id, name: farmer.name, phone: farmer.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });

  const origAxiosPost = axios.post;
  const origAxiosGet = axios.get;
  const origOrKey = process.env.OPENROUTER_API_KEY;
  const origYtKey = process.env.YOUTUBE_API_KEY;

  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  let browser;

  try {
    // ---------------------------------------------------------
    // 1. Static Frontend Secret & Photo Toggle Checks
    // ---------------------------------------------------------
    const frontendRoot = path.join(__dirname, '../../frontend');
    const feFiles = [
      ...fs.readdirSync(frontendRoot).filter((f) => f.endsWith('.html')).map((f) => path.join(frontendRoot, f)),
      ...fs.readdirSync(path.join(frontendRoot, 'assets/js')).filter((f) => f.endsWith('.js')).map((f) => path.join(frontendRoot, 'assets/js', f))
    ];
    for (const file of feFiles) {
      const txt = fs.readFileSync(file, 'utf8');
      assert.ok(!/YOUTUBE_API_KEY|OPENROUTER_API_KEY|sk-or-v1-|AIza[0-9A-Za-z_-]{20}/.test(txt), `Frontend file must never expose API key names or tokens: ${path.basename(file)}`);
    }
    console.log('PASS 1: Zero API key names or credentials in frontend files');

    // ---------------------------------------------------------
    // 2. Auth, Route Disabled, Rate-Limit Headers
    // ---------------------------------------------------------
    const unauthChat = await fetch(`${baseUrl}/api/ai-advisory/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Tomato pest?', language: 'en' })
    });
    assert.strictEqual(unauthChat.status, 401, '/chat must require farmer login');

    const unauthYt = await fetch(`${baseUrl}/api/ai-advisory/youtube-recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Tomato pest', language: 'en' })
    });
    assert.strictEqual(unauthYt.status, 401, '/youtube-recommendations must require farmer login');

    const unauthFb = await fetch(`${baseUrl}/api/ai-advisory/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: 'up' })
    });
    assert.strictEqual(unauthFb.status, 401, '/feedback must require farmer login');

    const unauthPhoto = await fetch(`${baseUrl}/api/crop-alerts/photo-diagnosis`, { method: 'POST' });
    assert.strictEqual(unauthPhoto.status, 401, '/photo-diagnosis must require farmer login');

    const disabledPhoto = await fetch(`${baseUrl}/api/crop-alerts/photo-diagnosis`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.strictEqual(disabledPhoto.status, 403, '/photo-diagnosis must be disabled by default (403)');
    const disabledBody = await disabledPhoto.json();
    assert.strictEqual(disabledBody.disabled, true);
    console.log('PASS 2: Login enforced (401) and image upload route disabled (403)');

    // ---------------------------------------------------------
    // 3. Backend Chat in 4 Languages, 429 Fallback, Cache Isolation & Pesticide Safety
    // ---------------------------------------------------------
    let aiBehavior = 'live_ok'; // 'live_ok' | 'rate_limit_429' | 'slow_timeout' | 'hallucinate_dose'
    process.env.OPENROUTER_API_KEY = 'stub-key-test';
    delete process.env.YOUTUBE_API_KEY;

    axios.post = async (url, data, config = {}) => {
      if (String(url).includes('openrouter.ai/api/v1/chat/completions')) {
        if (aiBehavior === 'rate_limit_429') {
          const e = new Error('Too Many Requests');
          e.response = { status: 429 };
          throw e;
        }
        if (aiBehavior === 'slow_timeout') {
          await sleep(16500);
        }
        const sysPrompt = data?.messages?.[0]?.content || '';
        const detectedLang = /in Telugu/i.test(sysPrompt) ? 'te' : /in Kannada/i.test(sysPrompt) ? 'kn' : /in Hindi/i.test(sysPrompt) ? 'hi' : 'en';
        if (aiBehavior === 'hallucinate_dose') {
          const fakeMap = {
            te: 'టమోటా తెగులు కోసం ఇమిడాక్లోప్రిడ్ 2.5 ml per litre మరియు 1.5 kg/acre పిచికారీ చేయండి.',
            kn: 'ಟೊಮೆಟೊ ಕೀಟಕ್ಕೆ 2.5 ml per litre ದ್ರಾವಣವನ್ನು ಸಿಂಪಡಿಸಿ.',
            hi: 'टमाटर के लिए 2 ml/L दवा का छिड़काव करें।',
            en: 'Spray Chlorpyrifos 2.5 ml per litre on tomato leaves.'
          };
          return { status: 200, data: { choices: [{ message: { content: fakeMap[detectedLang] } }] } };
        }
        return { status: 200, data: { choices: [{ message: { content: LANG_QUESTIONS[detectedLang].aiMock } }] } };
      }
      return origAxiosPost.call(axios, url, data, config);
    };

    // 3A. Test AI 429 degraded fallback & Pesticide/KVK confirmation in all 4 languages
    aiBehavior = 'rate_limit_429';
    for (const l of ['te', 'kn', 'hi', 'en']) {
      global.__kvModel429Until = {};
      global.__kvChatCooldownUntil = 0;
      const r = await fetch(`${baseUrl}/api/ai-advisory/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: `${LANG_QUESTIONS[l].spray} [${RUN_ID}]`, language: l, location: 'Guntur, Andhra Pradesh, India' })
      });
      assert.strictEqual(r.status, 200);
      assert.ok(r.headers.get('ratelimit-limit'), 'Rate limit header must be present');
      const d = await r.json();
      assert.strictEqual(d.source, 'fallback', `Expected safe fallback on 429 for ${l}`);
      assert.strictEqual(d.degraded, true);
      assert.strictEqual(d.fallbackReason, 'rate_limit');
      assert.ok(/(KVK|Agriculture Officer|వ్యవసాయ అధికారి|ಕೃಷಿ ಅಧಿಕಾರಿ|कृषि अधिकारी)/i.test(d.advice), `Expected KVK/Officer confirmation for ${l}, got: ${d.advice}`);
      assert.ok(!/\b\d+(?:\.\d+)?\s*(?:ml|g|kg)\b/i.test(d.advice), `Fallback must never invent chemical dosage for ${l}: ${d.advice}`);
    }

    // 3B. Test Chemical Safety Guard redacts hallucinated dosages in live AI responses across all 4 languages
    aiBehavior = 'hallucinate_dose';
    global.__kvModel429Until = {};
    global.__kvChatCooldownUntil = 0;
    for (const l of ['te', 'kn', 'hi', 'en']) {
      const r = await fetch(`${baseUrl}/api/ai-advisory/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: `${LANG_QUESTIONS[l].spray} [dosecheck_${RUN_ID}_${l}]`, language: l })
      });
      assert.strictEqual(r.status, 200);
      const d = await r.json();
      assert.ok(!/2\.5\s*ml|2\s*ml|1\.5\s*kg/i.test(d.advice), `Chemical Safety Guard must redact AI invented dosage for ${l}, got: ${d.advice}`);
      assert.ok(/(KVK|Agriculture Officer|వ్యవసాయ అధికారి|ಕೃಷಿ ಅಧಿಕಾರಿ|कृषि अधिकारी)/i.test(d.advice), `Chemical Safety Guard must ensure KVK note for ${l}`);
    }

    // 3C. Test Unicode SHA-256 Cache Isolation (2 distinct Telugu questions must NOT collide)
    aiBehavior = 'live_ok';
    const teQ1 = `${LANG_QUESTIONS.te.pest} [u1_${RUN_ID}]`;
    const teQ2 = `${LANG_QUESTIONS.te.pest2} [u2_${RUN_ID}]`;
    const rTe1 = await (await fetch(`${baseUrl}/api/ai-advisory/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: teQ1, language: 'te' })
    })).json();
    assert.strictEqual(rTe1.source, 'ai');
    // Stub a distinctive AI response to prove teQ2 is a cache MISS, not colliding with teQ1
    axios.post = async (url) => {
      if (String(url).includes('openrouter.ai')) {
        return { status: 200, data: { choices: [{ message: { content: '• రెండవ ప్రత్యేక తెలుగు సమాధానం: వేప నూనె మరియు జిగురు అట్టలు వాడండి.' } }] } };
      }
      return origAxiosPost.apply(axios, arguments);
    };
    const rTe2 = await (await fetch(`${baseUrl}/api/ai-advisory/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: teQ2, language: 'te' })
    })).json();
    assert.strictEqual(rTe2.source, 'ai', 'Second distinct Telugu question must NOT hit first question cache');
    assert.ok(rTe2.advice.includes('రెండవ ప్రత్యేక'), `Expected distinct response for second Telugu question, got: ${rTe2.advice}`);

    // Restore live_ok mock for E2E & test YouTube not_configured + configured
    const ytUnconf = await (await fetch(`${baseUrl}/api/ai-advisory/youtube-recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: LANG_QUESTIONS.te.pest, language: 'te' })
    })).json();
    assert.strictEqual(ytUnconf.available, false);
    assert.strictEqual(ytUnconf.reason, 'not_configured');

    process.env.YOUTUBE_API_KEY = 'stub-yt-test-key';
    axios.get = async (url, cfg = {}) => {
      const u = String(url || '');
      const relLang = cfg?.params?.relevanceLanguage || 'en';
      if (u.includes('youtube/v3/search')) {
        const title = (LANG_QUESTIONS[relLang] || LANG_QUESTIONS.en).ytTitle;
        return {
          status: 200,
          data: {
            items: [{
              id: { videoId: `vid_${relLang}_001` },
              snippet: {
                title,
                description: 'KVK farming guide',
                channelTitle: 'KVK Agri Official',
                thumbnails: { medium: { url: `${baseUrl}/assets/images/crops/tomato.jpg` } }
              }
            }]
          }
        };
      }
      if (u.includes('youtube/v3/videos')) {
        return {
          status: 200,
          data: {
            items: [{
              id: `vid_001`,
              contentDetails: { duration: 'PT4M15S' },
              snippet: { defaultAudioLanguage: relLang, defaultLanguage: relLang }
            }]
          }
        };
      }
      return origAxiosGet.call(axios, url, cfg);
    };
    const ytOk = await (await fetch(`${baseUrl}/api/ai-advisory/youtube-recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ question: `${LANG_QUESTIONS.te.pest} [yt_${RUN_ID}]`, language: 'te' })
    })).json();
    assert.strictEqual(ytOk.available, true);
    assert.ok(Array.isArray(ytOk.videos) && ytOk.videos.length >= 1, 'Expected YouTube video card for Telugu farming query');
    console.log('PASS 3: All 4 languages fallback/AI, Chemical Safety Guard, Unicode SHA-256 cache & YouTube service verified');

    // Restore AI live_ok handler for Puppeteer E2E
    axios.post = async (url, data) => {
      if (String(url).includes('openrouter.ai/api/v1/chat/completions')) {
        const sysPrompt = data?.messages?.[0]?.content || '';
        const detectedLang = /in Telugu/i.test(sysPrompt) ? 'te' : /in Kannada/i.test(sysPrompt) ? 'kn' : /in Hindi/i.test(sysPrompt) ? 'hi' : 'en';
        return { status: 200, data: { choices: [{ message: { content: LANG_QUESTIONS[detectedLang].aiMock } }] } };
      }
      return origAxiosPost.apply(axios, arguments);
    };

    // ---------------------------------------------------------
    // 4. Full Headless Chrome UI E2E (4 Languages, Errors, Retry, Voice, Mic, Layout & Screenshots)
    // ---------------------------------------------------------
    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    // Helper for clean authenticated dashboard setup per language
    async function setupPage(viewport, langCode, extraInterceptor = null) {
      const page = await browser.newPage();
      await page.setViewport(viewport);
      await page.setRequestInterception(true);
      page.on('request', async (req) => {
        const url = req.url();
        if (extraInterceptor) {
          const handled = await extraInterceptor(req, url);
          if (handled) return;
        }
        if (url.includes('/api/weather')) {
          return req.respond({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ main: { temp: 29, humidity: 62, pressure: 1012 }, weather: [{ main: 'Clear', description: 'clear sky' }], wind: { speed: 2.1 }, visibility: 10000 })
          });
        }
        if (url.includes('/api/ai-advisory/tts')) {
          // Force browser speech synthesis fallback for deterministic headless audio UI test
          return req.respond({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
        }
        req.continue();
      });

      await page.evaluateOnNewDocument((lang) => {
        window.__spokenUtterances = [];
        const voiceMap = {
          te: { name: 'Google Telugu', lang: 'te-IN' },
          kn: { name: 'Google Kannada', lang: 'kn-IN' },
          hi: { name: 'Google Hindi', lang: 'hi-IN' },
          en: { name: 'Google English', lang: 'en-IN' }
        };
        window.__mockVoiceMode = 'match';
        Object.defineProperty(window, 'speechSynthesis', {
          configurable: true,
          value: {
            getVoices: () => window.__mockVoiceMode === 'none'
              ? [{ name: 'French', lang: 'fr-FR' }]
              : [voiceMap[localStorage.getItem('krishiLang') || lang || 'en']],
            cancel: () => {},
            pause: () => {},
            resume: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            speak: (u) => {
              window.__spokenUtterances.push({ text: u.text, lang: u.lang });
              setTimeout(() => { if (u.onend) u.onend(); }, 180);
            }
          }
        });
        window.SpeechSynthesisUtterance = function (txt) { this.text = txt; };
      }, langCode);

      await page.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
      await page.evaluate((tok, f, lang) => {
        localStorage.setItem('token', tok);
        localStorage.setItem('farmer', JSON.stringify({ ...f, preferred_language: lang }));
        localStorage.setItem('krishiLang', lang);
        localStorage.removeItem(`kv_chat_history_${f.id}`);
        localStorage.removeItem(`kv_chat_history_${f.id}_crop`);
      }, token, farmer, langCode);

      return page;
    }

    // 4A. Test all 4 languages (text + YouTube + Listen + Mic + Retry on Server-Off & Slow-AI & 429)
    let failMode = 'none'; // 'network_off' | 'http_429' | 'slow_hang' | 'none'
    for (const lang of ['te', 'kn', 'hi', 'en']) {
      failMode = 'none';
      const page = await setupPage({ width: 1280, height: 800 }, lang, async (req, url) => {
        if (url.includes('/api/ai-advisory/chat')) {
          if (failMode === 'network_off') {
            req.abort('failed');
            return true;
          }
          if (failMode === 'http_429') {
            req.respond({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'Rate limit' }) });
            return true;
          }
          if (failMode === 'slow_hang') {
            setTimeout(() => { try { req.abort('timedout'); } catch (_) {} }, 25000);
            return true;
          }
        }
        return false;
      });

      await page.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#chatFab', { timeout: 10000 });
      await page.waitForFunction(() => Boolean(window.KrishiChatbotAssistant), { timeout: 10000 });
      await sleep(250);

      // Desktop layout check when closed
      const closedCheck = await page.evaluate(() => {
        const fab = document.getElementById('chatFab');
        const photoBtn = document.getElementById('chatPhotoBtn');
        return {
          fabVisible: Boolean(fab && getComputedStyle(fab).display !== 'none'),
          fabDockedInHeader: Boolean(fab && fab.closest('.header-nav-right')),
          photoVisible: Boolean(photoBtn && !photoBtn.hidden && getComputedStyle(photoBtn).display !== 'none')
        };
      });
      assert.strictEqual(closedCheck.fabVisible, true);
      assert.strictEqual(closedCheck.fabDockedInHeader, true, 'chatFab must be docked inside header-nav-right');
      assert.strictEqual(closedCheck.photoVisible, false, 'Camera upload button MUST be hidden by default');

      // Open chat panel
      await page.click('#chatFab');
      await sleep(200);
      const openCheck = await page.evaluate(() => {
        const fab = document.getElementById('chatFab');
        const w = document.getElementById('chatbot-widget');
        return {
          widgetActive: Boolean(w && w.classList.contains('active')),
          fabHiddenWhenOpen: Boolean(fab && getComputedStyle(fab).display === 'none')
        };
      });
      assert.strictEqual(openCheck.widgetActive, true);
      assert.strictEqual(openCheck.fabHiddenWhenOpen, true, '#chatFab must be hidden when chat is open');

      // Subtest i: Unsupported mic message in selected language
      await page.evaluate(() => {
        delete window.SpeechRecognition;
        delete window.webkitSpeechRecognition;
      });
      await page.click('#chatMicBtn');
      const micUnsup = await page.$eval('#chatVoiceStatus', (el) => el.textContent.trim());
      assert.ok(micUnsup.length > 5 && !/not supported/i.test(lang !== 'en' ? micUnsup : ''), `Unsupported mic error must be localized (${lang}): ${micUnsup}`);

      // Subtest ii: Server OFF (network_off) -> localized error + Retry button -> recover with 0 duplicate bubbles
      failMode = 'network_off';
      await page.type('#chatInput', `${LANG_QUESTIONS[lang].pest} [ui_${lang}]`);
      await page.click('#sendChat');
      await page.waitForSelector('.chat-error-bubble .chat-retry-btn', { timeout: 10000 });
      const netErrState = await page.evaluate(() => ({
        errText: document.querySelector('.chat-error-text')?.textContent?.trim() || '',
        userCount: document.querySelectorAll('#chatBody .chat-bubble.user').length
      }));
      assert.strictEqual(netErrState.userCount, 1);
      if (lang !== 'en') {
        assert.ok(!/Network error\. Please check your connection/i.test(netErrState.errText), `Must NOT show raw English Network error in ${lang}: ${netErrState.errText}`);
      }

      if (lang === 'kn') {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'chatbot_kn_retry_desktop.png') });
      }

      // Click Retry while server recovers!
      failMode = 'none';
      await page.click('.chat-retry-btn');
      await page.waitForFunction(() => document.querySelectorAll('#chatBody .chat-bubble.bot .chat-bot-text').length >= 2 && document.querySelectorAll('.chat-error-bubble').length === 0, { timeout: 10000 });
      await page.waitForSelector('.chat-yt-card', { timeout: 8000 });

      const afterRetryState = await page.evaluate(() => {
        const ytText = document.querySelector('.chat-yt-section')?.textContent || '';
        const userBubbles = document.querySelectorAll('#chatBody .chat-bubble.user').length;
        const botTexts = Array.from(document.querySelectorAll('#chatBody .chat-bubble.bot .chat-bot-text')).map((el) => el.textContent.trim());
        return { userBubbles, botTexts, ytText };
      });
      assert.strictEqual(afterRetryState.userBubbles, 1, `Retry MUST NOT create duplicate user bubble (${lang})`);
      assert.ok(afterRetryState.botTexts[1] && afterRetryState.botTexts[1].length > 20, `Expected reply text after Retry (${lang})`);
      assert.ok(!afterRetryState.ytText.includes('YOUTUBE_API_KEY'), 'Never expose YOUTUBE_API_KEY');

      // Subtest iii: Listen button with missing browser voice -> localized voiceUnavailable notice; then with matching voice -> plays cleanly
      await page.evaluate(() => { window.__mockVoiceMode = 'none'; });
      await page.evaluate(() => {
        const ctrls = document.querySelectorAll('#chatBody .chat-voice-controls');
        const lastCtrl = ctrls[ctrls.length - 1];
        lastCtrl?.querySelector('.chat-tts-btn')?.click();
      });
      await page.waitForSelector('#chatVoiceStatus.active.error', { timeout: 6000 });
      const voiceErrStatus = await page.$eval('#chatVoiceStatus', (el) => el.textContent.trim());
      assert.ok(voiceErrStatus.length > 5, `Expected missing voice status for ${lang}`);
      if (lang !== 'en') {
        assert.ok(!/Voice playback is unavailable/i.test(voiceErrStatus), `Missing voice message must be localized (${lang}): ${voiceErrStatus}`);
      }

      await page.evaluate(() => { window.__mockVoiceMode = 'match'; window.__spokenUtterances = []; });
      await page.evaluate(() => {
        const ctrls = document.querySelectorAll('#chatBody .chat-voice-controls');
        const lastCtrl = ctrls[ctrls.length - 1];
        lastCtrl?.querySelector('.chat-tts-btn')?.click();
      });
      await page.waitForFunction(() => Array.isArray(window.__spokenUtterances) && window.__spokenUtterances.length >= 1, { timeout: 6000 });
      const spoken = await page.evaluate(() => window.__spokenUtterances);
      assert.ok(spoken.length >= 1, `Expected Listen button playback in ${lang}`);

      // Subtest iv: HTTP 429 error -> localized rateLimitError + Retry
      failMode = 'http_429';
      await page.type('#chatInput', `${LANG_QUESTIONS[lang].spray} [429_${lang}]`);
      await page.click('#sendChat');
      try {
        await page.waitForSelector('.chat-error-bubble .chat-retry-btn', { timeout: 10000 });
      } catch (wErr) {
        const diag = await page.evaluate(() => {
          const sb = document.getElementById('sendChat');
          const r = sb ? sb.getBoundingClientRect() : null;
          const hit = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
          return {
            inputVal: document.getElementById('chatInput')?.value,
            sendDisabled: sb?.disabled,
            sendRect: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height } : null,
            hitEl: hit ? `${hit.tagName}#${hit.id}.${hit.className}` : null,
            bodyHtml: document.getElementById('chatBody')?.innerHTML?.slice(-400),
            voiceStatus: document.getElementById('chatVoiceStatus')?.textContent
          };
        });
        throw new Error(`${wErr.message} | DIAG(${lang}): ${JSON.stringify(diag)}`);
      }
      const err429Text = await page.$eval('.chat-error-text', (el) => el.textContent.trim());
      assert.ok(err429Text.length > 5);
      if (lang !== 'en') {
        assert.ok(!/Server error|Too many questions/i.test(err429Text), `429 UI error must be localized (${lang}): ${err429Text}`);
      }
      failMode = 'none';
      await page.click('.chat-retry-btn');
      await page.waitForFunction(() => document.querySelectorAll('.chat-error-bubble, .chat-typing-bubble').length === 0 && !document.getElementById('chatMicBtn')?.disabled, { timeout: 10000 });
      const finalUserCount = await page.evaluate(() => document.querySelectorAll('#chatBody .chat-bubble.user').length);
      assert.strictEqual(finalUserCount, 2, `Second turn + retry must leave exact 2 user bubbles (${lang})`);

      // Subtest v: Mock SpeechRecognition auto-send in active language
      await page.evaluate((qText) => {
        window.SpeechRecognition = function () {
          this.start = () => {
            setTimeout(() => {
              if (this.onresult) {
                this.onresult({ results: [{ 0: { transcript: qText }, isFinal: true }] });
              }
            }, 60);
          };
          this.stop = () => {};
        };
      }, `${LANG_QUESTIONS[lang].pest} [mic_${lang}]`);
      await page.click('#chatMicBtn');
      await page.waitForFunction((expectedCount) => document.querySelectorAll('#chatBody .chat-bubble.user').length === expectedCount && document.querySelectorAll('.chat-typing-bubble').length === 0, { timeout: 10000 }, 3);

      if (lang === 'te') {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'chatbot_te_desktop_open.png') });
      }
      await page.close();
      console.log(`PASS 4 (${lang.toUpperCase()}): Text chat, Mic (unsupported + auto-send), Listen (unavailable + play), YouTube, Server-Off/429 & Retry (0 duplicates)`);
    }

    // 4B. Slow AI client timeout (> 22s Abort) test on Telugu
    {
      const slowPage = await setupPage({ width: 1280, height: 800 }, 'te', async (req, url) => {
        if (url.includes('/api/ai-advisory/chat')) {
          setTimeout(() => { try { req.abort('timedout'); } catch (_) {} }, 25000);
          return true;
        }
        return false;
      });
      await slowPage.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'domcontentloaded' });
      await slowPage.waitForSelector('#chatFab', { timeout: 10000 });
      await slowPage.click('#chatFab');
      await sleep(200);
      await slowPage.type('#chatInput', `${LANG_QUESTIONS.te.pest} [slow_ui]`);
      await slowPage.click('#sendChat');
      await slowPage.waitForSelector('.chat-error-bubble .chat-retry-btn', { timeout: 26000 });
      const timeoutTxt = await slowPage.$eval('.chat-error-text', (el) => el.textContent.trim());
      assert.ok(timeoutTxt.includes('ఎక్కువ సమయం పట్టింది') || timeoutTxt.includes('మళ్లీ'), `Expected Telugu timeout message, got: ${timeoutTxt}`);
      await slowPage.close();
      console.log('PASS 4B: Slow AI timeout shows localized Telugu message + Retry button');
    }

    // 4C. Mobile 390x844 layout & non-overlap verification + Screenshots (dashboard Telugu open, Hindi closed, marketplace closed)
    for (const check of [
      { path: '/dashboard.html', lang: 'te', openChat: true, shot: 'chatbot_te_mobile_open.png' },
      { path: '/dashboard.html', lang: 'hi', openChat: false, shot: 'chatbot_hi_mobile_closed.png' },
      { path: '/marketplace.html', lang: 'te', openChat: false, shot: 'chatbot_marketplace_mobile_closed.png' }
    ]) {
      const mPage = await setupPage({ width: 390, height: 844 }, check.lang);
      await mPage.goto(`${baseUrl}${check.path}`, { waitUntil: 'domcontentloaded' });
      await mPage.waitForSelector('#chatFab', { timeout: 10000 });
      await mPage.waitForFunction(() => Boolean(window.KrishiChatbotAssistant), { timeout: 10000 });
      await sleep(500);

      if (check.openChat) {
        await mPage.click('#chatFab');
        await sleep(250);
        await mPage.type('#chatInput', LANG_QUESTIONS[check.lang].pest);
        await mPage.click('#sendChat');
        await mPage.waitForFunction(() => document.querySelectorAll('#chatBody .chat-bubble.bot .chat-bot-text').length >= 2 && document.querySelectorAll('.chat-typing-bubble').length === 0, { timeout: 10000 });
        await sleep(300);
      }

      const layout = await mPage.evaluate(() => {
        const fab = document.getElementById('chatFab');
        const widget = document.getElementById('chatbot-widget');
        const sendBtn = document.getElementById('sendChat');
        const bottomNav = document.getElementById('kvMobileBottomNav') || document.querySelector('.mobile-bottom-nav');
        const cards = Array.from(document.querySelectorAll('.seasonal-card, .glass-card, .mandi-summary-card, .card'));
        const fRect = fab ? fab.getBoundingClientRect() : null;
        const wRect = widget ? widget.getBoundingClientRect() : null;
        const sRect = sendBtn ? sendBtn.getBoundingClientRect() : null;
        const bRect = bottomNav ? bottomNav.getBoundingClientRect() : null;
        return {
          fabStyleDisplay: fab ? getComputedStyle(fab).display : 'missing',
          fabDockedInHeader: Boolean(fab && fab.closest('.header-nav-right')),
          fabRect: fRect ? { left: fRect.left, top: fRect.top, right: fRect.right, bottom: fRect.bottom, width: fRect.width, height: fRect.height } : null,
          widgetActive: Boolean(widget && widget.classList.contains('active')),
          widgetRect: wRect ? { left: wRect.left, top: wRect.top, right: wRect.right, bottom: wRect.bottom, width: wRect.width, height: wRect.height } : null,
          sendRight: sRect ? sRect.right : 0,
          bottomNavRect: bRect ? { left: bRect.left, top: bRect.top, right: bRect.right, bottom: bRect.bottom, width: bRect.width, height: bRect.height } : null,
          cardRects: cards.slice(0, 12).map((c) => {
            const r = c.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          })
        };
      });

      assert.strictEqual(layout.fabDockedInHeader, true, `${check.path} mobile #chatFab must be docked in header`);
      if (check.openChat) {
        assert.strictEqual(layout.fabStyleDisplay, 'none', 'Mobile #chatFab must hide when chat is open');
        assert.ok(layout.widgetRect.left >= 0 && layout.widgetRect.right <= 390, `Mobile chat widget must stay within 390px viewport: ${JSON.stringify(layout.widgetRect)}`);
        assert.ok(layout.sendRight <= layout.widgetRect.right + 1, 'Chat footer buttons must stay inside chat widget on mobile');
        if (layout.bottomNavRect && layout.bottomNavRect.height > 0) {
          assert.ok(layout.widgetRect.bottom <= layout.bottomNavRect.top + 2, `Open chat (${layout.widgetRect.bottom}) must not overlap mobile bottom nav (${layout.bottomNavRect.top})`);
        }
      } else {
        assert.notStrictEqual(layout.fabStyleDisplay, 'none');
        for (const cr of layout.cardRects) {
          assert.ok(!rectsOverlap(layout.fabRect, cr, 1), `Closed #chatFab on ${check.path} must never overlap cards`);
        }
        if (layout.bottomNavRect && layout.bottomNavRect.height > 0) {
          assert.ok(!rectsOverlap(layout.fabRect, layout.bottomNavRect, 1), `Closed #chatFab must never overlap mobile bottom nav`);
        }
      }

      await mPage.screenshot({ path: path.join(ARTIFACT_DIR, check.shot) });
      await mPage.close();
    }
    console.log('PASS 5: Mobile 390x844 & Desktop layout non-overlap verified across dashboard + marketplace with screenshots');

    // Also verify protected news.html loads chatbot dynamically via footer.js without modifying news.html!
    {
      const nPage = await setupPage({ width: 390, height: 844 }, 'te');
      await nPage.goto(`${baseUrl}/news.html`, { waitUntil: 'domcontentloaded' });
      await nPage.waitForSelector('#chatFab', { timeout: 10000 });
      const newsState = await nPage.evaluate(() => ({
        docked: Boolean(document.getElementById('chatFab')?.closest('.header-nav-right')),
        initialized: Boolean(window.KrishiChatbotAssistant)
      }));
      assert.strictEqual(newsState.docked, true, 'news.html #chatFab must dock cleanly into header via footer.js');
      assert.strictEqual(newsState.initialized, true);
      await nPage.close();
      console.log('PASS 6: Protected news.html loads chatbot dynamically via footer.js with header-docked button');
    }
  } finally {
    axios.post = origAxiosPost;
    axios.get = origAxiosGet;
    if (origOrKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = origOrKey;
    if (origYtKey === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = origYtKey;

    if (browser) await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
    await db.query(`DELETE FROM seasonal_cache WHERE key LIKE $1`, [`%${RUN_ID}%`]).catch(() => {});
    await db.query(`DELETE FROM user_activity_logs WHERE farmer_id = $1`, [farmer.id]).catch(() => {});
    await db.query(`DELETE FROM farmers WHERE id = $1`, [farmer.id]).catch(() => {});
    await db.pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('CHATBOT TEST FAILED:', err);
  process.exit(1);
});
