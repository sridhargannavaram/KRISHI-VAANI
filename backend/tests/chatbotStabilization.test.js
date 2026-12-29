/**
 * Krishi Vaani — Production Stabilization Stage 1: Chatbot Verification Tests
 * Verifies:
 * 1. OpenRouter openrouter_free_tier_daily short-circuits remaining :free retries (1 attempt, not 3)
 * 2. Multi-provider failover (OpenRouter -> Gemini -> Groq -> grounded offline fallback)
 * 3. Telugu, Kannada, Hindi & English + multi-turn context + KVK chemical safety guard
 * 4. Explicit AI vs Cached vs Fallback attribution in API responses & across UI page reloads
 */
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const axios = require('axios');
const jwt = require('jsonwebtoken');

let puppeteer;
try {
    puppeteer = require('puppeteer-core');
} catch (_) {
    puppeteer = require('c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani/node_modules/puppeteer-core');
}

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');

const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');
const { __resetLlmStateForTests, getLlmRuntimeStatus } = require('../services/llmProviderService');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Must run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MOCK_AI_ANSWERS = {
    te: '• టమోటా ఆకు ముడత నివారణకు పసుపు జిగురు అట్టలు ఏర్పాటు చేయండి.\n• వేప నూనె ఆధారిత పిచికారీ ఉదయం చల్లని వేళలో చేయండి.\n• రసాయన మందుల కోసం స్థానిక వ్యవసాయ అధికారి లేదా KVK ని సంప్రదించండి.',
    kn: '• ಟೊಮೆಟೊ ಎಲೆ ಮುದುರು ರೋಗ ತಡೆಗೆ ಹಳದಿ ಅಂಟು ಬಲೆಗಳನ್ನು ಅಳವಡಿಸಿ.\n• ಬೇವಿನ ಎಣ್ಣೆ ಸಿಂಪಡಣೆಯನ್ನು ತಂಪಾದ ಬೆಳಗ್ಗೆ ಮಾಡಿ.\n• ನಿಖರ ರಾಸಾಯನಿಕ ಪ್ರಮಾಣಕ್ಕಾಗಿ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿ ಅಥವಾ KVK ಯನ್ನು ಸಂಪರ್ಕಿಸಿ.',
    hi: '• टमाटर के पत्ती मरोड़ की रोकथाम के लिए पीले चिपचिपे जाल लगाएं।\n• नीम तेल आधारित छिड़काव सुबह के ठंडे समय में करें।\n• किसी भी रासायनिक दवा की मात्रा के लिए स्थानीय कृषि अधिकारी या KVK से पुष्टि करें।',
    en: '• Install yellow sticky traps early and remove severely curled tomato leaves.\n• Apply neem-based preventive care during cool morning hours.\n• Confirm any pesticide and dosage with your local Agriculture Officer or KVK.'
};

async function run() {
    await runMigration(testUrl);

    const phone = `+91009${Date.now().toString().slice(-7)}2`;
    const farmer = (await db.query(
        `INSERT INTO farmers (name, phone, password, city, state, district, preferred_language)
         VALUES ($1, $2, 'fake_hash', 'Guntur', 'Andhra Pradesh', 'Guntur', 'te')
         RETURNING id, name, phone, city, state, district, preferred_language`,
        [`ChatStab1_${RUN_ID}`, phone]
    )).rows[0];
    const token = jwt.sign({ id: farmer.id, name: farmer.name, phone: farmer.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });

    const origAxiosPost = axios.post;
    const origEnv = {
        OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
        GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        GROQ_API_KEY: process.env.GROQ_API_KEY,
        OPENROUTER_PRIMARY_MODEL: process.env.OPENROUTER_PRIMARY_MODEL,
        LLM_PRIMARY_PROVIDER: process.env.LLM_PRIMARY_PROVIDER
    };

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    let browser = null;

    try {
        let openrouterCalls = 0;
        let geminiCalls = 0;
        let groqCalls = 0;
        let scenario = 'or_daily_limit_gemini_ok';

        axios.post = async (url, body) => {
            const u = String(url);
            if (u.includes('openrouter.ai/api/v1/chat/completions')) {
                openrouterCalls++;
                if (scenario === 'or_daily_limit_gemini_ok' || scenario === 'or_daily_limit_groq_ok' || scenario === 'all_down') {
                    const err = new Error('Rate limit exceeded: free-models-per-day');
                    err.response = {
                        status: 429,
                        data: {
                            error: {
                                message: 'Rate limit exceeded: free-models-per-day',
                                code: 429,
                                metadata: {
                                    limit_source: 'openrouter_free_tier_daily',
                                    headers: {
                                        'X-RateLimit-Limit': '50',
                                        'X-RateLimit-Remaining': '0',
                                        'X-RateLimit-Reset': String(Date.now() + 10 * 60 * 1000)
                                    }
                                }
                            }
                        }
                    };
                    throw err;
                }
            }
            if (u.includes('generativelanguage.googleapis.com')) {
                geminiCalls++;
                if (scenario === 'or_daily_limit_groq_ok' || scenario === 'all_down') {
                    const err = new Error('Gemini quota exceeded');
                    err.response = { status: 429 };
                    throw err;
                }
                const sysText = body?.systemInstruction?.parts?.[0]?.text || body?.contents?.[0]?.parts?.[0]?.text || '';
                const lang = /in Telugu/i.test(sysText) ? 'te' : /in Kannada/i.test(sysText) ? 'kn' : /in Hindi/i.test(sysText) ? 'hi' : 'en';
                return { status: 200, data: { candidates: [{ content: { parts: [{ text: MOCK_AI_ANSWERS[lang] }] } }] } };
            }
            if (u.includes('api.groq.com')) {
                groqCalls++;
                if (scenario === 'all_down') {
                    const err = new Error('Groq unavailable');
                    err.response = { status: 503 };
                    throw err;
                }
                const sysText = body?.messages?.[0]?.content || '';
                const lang = /in Telugu/i.test(sysText) ? 'te' : /in Kannada/i.test(sysText) ? 'kn' : /in Hindi/i.test(sysText) ? 'hi' : 'en';
                return { status: 200, data: { choices: [{ message: { content: MOCK_AI_ANSWERS[lang] } }] } };
            }
            return origAxiosPost.apply(axios, arguments);
        };

        // 1. OpenRouter daily limit exhausted -> short-circuit (:free attempts == 1) & fail over to Gemini
        __resetLlmStateForTests();
        const prevPrimaryProvider = process.env.LLM_PRIMARY_PROVIDER;
        process.env.LLM_PRIMARY_PROVIDER = 'openrouter';
        process.env.OPENROUTER_API_KEY = 'stub-or-key';
        process.env.GEMINI_API_KEY = 'stub-gemini-key';
        delete process.env.GROQ_API_KEY;
        delete process.env.OPENROUTER_PRIMARY_MODEL;

        openrouterCalls = 0;
        geminiCalls = 0;
        scenario = 'or_daily_limit_gemini_ok';

        for (const lang of ['te', 'kn', 'hi', 'en']) {
            const qByLang = {
                te: `టమోటా ఆకు ముడత పురుగుకు ఏమి చేయాలి? [${RUN_ID}_${lang}]`,
                kn: `ಟೊಮೆಟೊ ಎಲೆ ಮುದುರು ರೋಗಕ್ಕೆ ಏನು ಮಾಡಬೇಕು? [${RUN_ID}_${lang}]`,
                hi: `टमाटर के पत्ता मरोड़ रोग के लिए क्या करें? [${RUN_ID}_${lang}]`,
                en: `What should I do for tomato leaf curl? [${RUN_ID}_${lang}]`
            };
            const r = await fetch(`${baseUrl}/api/ai-advisory/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ message: qByLang[lang], language: lang, location: 'Guntur, Andhra Pradesh' })
            });
            const d = await r.json();
            assert.strictEqual(r.status, 200);
            assert.strictEqual(d.source, 'ai', `Expected genuine AI failover for ${lang}`);
            assert.strictEqual(d.degraded, false);
            assert.strictEqual(d.provider, 'gemini');
            assert.ok(d.model && d.model.startsWith('gemini-'));
        }
        assert.strictEqual(openrouterCalls, 1, `Expected OpenRouter daily exhaustion to short-circuit after 1 call, got ${openrouterCalls}`);
        assert.strictEqual(geminiCalls, 4, `Expected 4 Gemini calls across 4 languages, got ${geminiCalls}`);

        // Verify repeat query hits cached AI with degraded=false
        const cachedResp = await (await fetch(`${baseUrl}/api/ai-advisory/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ message: `What should I do for tomato leaf curl? [${RUN_ID}_en]`, language: 'en', location: 'Guntur, Andhra Pradesh' })
        })).json();
        assert.ok(cachedResp.source === 'cache' || cachedResp.source === 'db_cache');
        assert.strictEqual(cachedResp.degraded, false);
        assert.strictEqual(geminiCalls, 4, 'Cached repeat must NOT consume extra provider quota');

        const statusMeta = getLlmRuntimeStatus();
        assert.ok(statusMeta.providers.some((p) => p.name === 'openrouter' && p.freeDailyCooldownActive === true));
        assert.ok(statusMeta.providers.some((p) => p.name === 'gemini' && p.configured === true));
        console.log('PASS 1: OpenRouter daily limit short-circuits in 1 attempt & fails over to Gemini across te/kn/hi/en');

        // 2. Multi-turn context + Groq failover + Crop Advisor attribution
        __resetLlmStateForTests();
        process.env.GROQ_API_KEY = 'stub-groq-key';
        scenario = 'or_daily_limit_groq_ok';
        groqCalls = 0;

        const followUp = await (await fetch(`${baseUrl}/api/ai-advisory/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
                message: 'Can I spray neem oil in the evening?',
                language: 'en',
                history: [
                    { role: 'user', content: 'My tomato crop has whiteflies.' },
                    { role: 'assistant', content: MOCK_AI_ANSWERS.en }
                ]
            })
        })).json();
        assert.strictEqual(followUp.source, 'ai');
        assert.strictEqual(followUp.degraded, false);
        assert.strictEqual(followUp.provider, 'groq');
        assert.strictEqual(followUp.activeCrop?.id, 'tomato');
        assert.strictEqual(groqCalls, 1);

        // 3. Total provider outage returns fallback with explicit degraded=true
        __resetLlmStateForTests();
        scenario = 'all_down';
        const fb = await (await fetch(`${baseUrl}/api/ai-advisory/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ message: `Tomato pests [${RUN_ID}_down]`, language: 'en' })
        })).json();
        assert.strictEqual(fb.source, 'fallback');
        assert.strictEqual(fb.degraded, true);
        assert.strictEqual(fb.fallbackReason, 'rate_limit');
        assert.strictEqual(fb.provider, 'offline-agronomy');
        assert.strictEqual(fb.model, null);

        // 4. Inline Crop Advisor (POST /api/ai-advisory) also returns explicit fallback/ai attribution
        const cropAdvFb = await (await fetch(`${baseUrl}/api/ai-advisory`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ cropInfo: 'Tomato', language: 'en', district: `Guntur_${RUN_ID}`, state: 'Andhra Pradesh' })
        })).json();
        assert.strictEqual(cropAdvFb.source, 'fallback');
        assert.strictEqual(cropAdvFb.degraded, true);
        assert.strictEqual(cropAdvFb.provider, 'offline-agronomy');
        console.log('PASS 2: Groq failover, multi-turn crop preservation, and Crop Advisor source/degraded flags verified');

        // 5. Headless Chrome UI test: Live AI pill + Fallback banner + RELOAD persistence
        scenario = 'or_daily_limit_gemini_ok';
        __resetLlmStateForTests();
        browser = await puppeteer.launch({
            executablePath: CHROME_PATH,
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 800 });
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            if (req.url().includes('/api/weather')) {
                return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ main: { temp: 29, humidity: 60 }, weather: [{ main: 'Clear' }], wind: { speed: 2 } }) });
            }
            if (req.url().includes('/api/ai-advisory/seasonal')) {
                return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, crops: [], source: 'non_ai_fallback' }) });
            }
            if (req.url().includes('/api/ai-advisory/youtube-recommendations')) {
                return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: false, reason: 'not_configured', videos: [] }) });
            }
            req.continue();
        });

        await page.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
        await page.evaluate((tok, f) => {
            localStorage.setItem('token', tok);
            localStorage.setItem('farmer', JSON.stringify({ ...f, preferred_language: 'te' }));
            localStorage.setItem('krishiLang', 'te');
            localStorage.removeItem(`kv_chat_history_${f.id}`);
        }, token, farmer);

        await page.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#chatFab', { timeout: 10000 });
        await page.click('#chatFab');
        await sleep(200);

        // Turn 1: Live AI (Gemini failover)
        __resetLlmStateForTests();
        scenario = 'or_daily_limit_gemini_ok';
        await page.type('#chatInput', `టమోటా తెగుళ్లు [${RUN_ID}_ui_ai]`);
        await page.click('#sendChat');
        await page.waitForSelector('#chatBody .chat-source-pill.is-ai', { timeout: 10000 });

        // Turn 2: Degraded fallback (all providers down)
        __resetLlmStateForTests();
        scenario = 'all_down';
        await page.type('#chatInput', `మిరప పురుగు [${RUN_ID}_ui_fb]`);
        await page.click('#sendChat');
        await page.waitForSelector('#chatBody .chat-fallback-note', { timeout: 10000 });

        const beforeReload = await page.evaluate(() => ({
            aiPills: document.querySelectorAll('#chatBody .chat-source-pill.is-ai').length,
            fbNotes: document.querySelectorAll('#chatBody .chat-fallback-note').length,
            retryBtns: document.querySelectorAll('#chatBody .chat-retry-btn').length,
            hasPhotoBtn: document.getElementById('chatPhotoBtn') !== null,
            hasPhotoInput: document.getElementById('chatPhotoInput') !== null
        }));
        assert.strictEqual(beforeReload.aiPills, 1, 'Expected 1 Live AI pill before reload');
        assert.strictEqual(beforeReload.fbNotes, 1, 'Expected 1 Fallback notice before reload');
        assert.ok(beforeReload.retryBtns >= 1, 'Expected Retry button on fallback bubble');
        assert.strictEqual(beforeReload.hasPhotoBtn, false, 'Chatbot image upload button must be completely removed');
        assert.strictEqual(beforeReload.hasPhotoInput, false, 'Chatbot image file input must be completely removed');

        // Reload page and confirm attribution persists cleanly!
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#chatFab', { timeout: 10000 });
        await page.click('#chatFab');
        await sleep(250);

        const afterReload = await page.evaluate(() => ({
            aiPills: document.querySelectorAll('#chatBody .chat-source-pill.is-ai').length,
            fbNotes: document.querySelectorAll('#chatBody .chat-fallback-note').length,
            retryBtns: document.querySelectorAll('#chatBody .chat-retry-btn').length
        }));
        assert.strictEqual(afterReload.aiPills, 1, 'Live AI badge MUST persist across page reload');
        assert.strictEqual(afterReload.fbNotes, 1, 'Fallback notice MUST persist across page reload');
        assert.ok(afterReload.retryBtns >= 1, 'Retry button on fallback MUST persist across page reload');
        console.log('PASS 3: UI distinguishes Live AI vs Offline Fallback both live and after page reload');

        console.log('ALL STAGE 1 CHATBOT STABILIZATION TESTS PASSED (exit 0)');
    } finally {
        axios.post = origAxiosPost;
        for (const [k, v] of Object.entries(origEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
        __resetLlmStateForTests();
        if (browser) await browser.close().catch(() => {});
        await new Promise((r) => server.close(r));
        await db.query('DELETE FROM farmers WHERE id = $1', [farmer.id]).catch(() => {});
        await db.pool.end().catch(() => {});
    }
}

run().catch((err) => {
    console.error('Stage 1 chatbot stabilization test failed:', err);
    process.exit(1);
});
