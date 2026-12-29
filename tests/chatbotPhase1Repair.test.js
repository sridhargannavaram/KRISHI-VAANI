/**
 * Krishi Vaani — Chatbot Phase 1 Regression Tests (Mocked HTTP & DB + Zero External Writes)
 * Verifies:
 * 1. Verified Gemini model IDs (gemini-3.1-flash-lite, gemini-flash-lite-latest, etc.) without retired 2.5 models
 * 2. Configurable provider priority (default gemini-first, customizable via env vars, zero-cost free default when no Gemini/Groq key)
 * 3. Rate-limit, 404, and 503 overload cooldown circuit-breaking (0ms skip after cooldown)
 * 4. English plural crop detection (tomatoes, potatoes, chillies, onions, etc.) without false positives ("prices" != "rice")
 * 5. Anti-hallucination guard preventing AI from inventing mandi prices when DB records are unavailable
 */
const assert = require('assert');
const path = require('path');
const express = require('express');
const axios = require('axios');
const jwt = require('jsonwebtoken');

const ROOT = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase1_test_jwt_secret_minimum_32_characters_ok';

const db = require(path.join(ROOT, 'backend/config/db'));
const Farmer = require(path.join(ROOT, 'backend/models/Farmer'));
const llm = require(path.join(ROOT, 'backend/services/llmProviderService'));
const aiRouter = require(path.join(ROOT, 'backend/routes/ai'));

async function run() {
    const origQuery = db.pool.query.bind(db.pool);
    const origAxiosPost = axios.post;
    const origFindById = Farmer.findById;
    const origLogActivity = Farmer.logActivity;

    const envKeys = [
        'GEMINI_API_KEY', 'GOOGLE_AI_API_KEY', 'GEMINI_MODEL', 'GEMINI_CHAT_MODEL',
        'OPENROUTER_API_KEY', 'OPENROUTER_PRIMARY_MODEL', 'OPENROUTER_FALLBACK_MODEL',
        'GROQ_API_KEY', 'LLM_API_URL', 'LLM_API_KEY', 'LLM_MODEL',
        'LLM_PRIMARY_PROVIDER', 'CHAT_AI_PRIMARY_PROVIDER', 'LLM_PROVIDER_ORDER',
        'CHAT_AI_PROVIDER_ORDER', 'AI_PROVIDER_ORDER', 'LLM_FALLBACK_PROVIDERS', 'CHAT_AI_FALLBACK_PROVIDERS'
    ];
    const savedEnv = {};
    for (const k of envKeys) savedEnv[k] = process.env[k];

    let mockTomatoRows = [];
    let mockMandiCatalog = [];
    const memCache = new Map();

    db.pool.query = async (sql, params = []) => {
        const s = String(sql);
        if (/FROM\s+market_prices/i.test(s)) {
            if (mockMandiCatalog.length > 0) {
                const rawTerm = String(params[0] || '').toLowerCase();
                const isExact = /LOWER\(TRIM\(commodity\)\)\s*=\s*LOWER\(\$1\)/i.test(s);
                const stateFilter = (!isExact && params[2]) ? String(params[2]).toLowerCase() : (isExact && params[1] ? String(params[1]).toLowerCase() : '');
                const cleanLike = rawTerm.replace(/%/g, '');
                let rows = mockMandiCatalog.filter(r => {
                    const cLower = String(r.commodity || '').trim().toLowerCase();
                    const matchCommodity = isExact ? (cLower === cleanLike) : cLower.includes(cleanLike);
                    if (!matchCommodity) return false;
                    if (stateFilter) {
                        return String(r.state || '').toLowerCase().includes(stateFilter);
                    }
                    return true;
                });
                rows.sort((a, b) => {
                    if (!isExact) {
                        const aPref = String(a.commodity || '').toLowerCase().startsWith(`${cleanLike}(`) ? 0 : 1;
                        const bPref = String(b.commodity || '').toLowerCase().startsWith(`${cleanLike}(`) ? 0 : 1;
                        if (aPref !== bPref) return aPref - bPref;
                    }
                    if (b.arrival_date !== a.arrival_date) return String(b.arrival_date).localeCompare(String(a.arrival_date));
                    return Number(b.modal_price) - Number(a.modal_price);
                });
                rows = rows.slice(0, 6);
                return { rows, rowCount: rows.length };
            }
            const q = String(params[0] || '').toLowerCase().replace(/%/g, '');
            if (q === 'tomato') {
                return { rows: mockTomatoRows, rowCount: mockTomatoRows.length };
            }
            return { rows: [], rowCount: 0 };
        }
        if (/SELECT\s+payload\s+FROM\s+seasonal_cache/i.test(s)) {
            const hit = memCache.get(String(params[0] || ''));
            return hit ? { rows: [{ payload: hit }], rowCount: 1 } : { rows: [], rowCount: 0 };
        }
        if (/INSERT\s+INTO\s+seasonal_cache/i.test(s)) {
            try { memCache.set(String(params[0] || ''), JSON.parse(params[1])); } catch (_) {}
            return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
    };

    Farmer.findById = async (id) => ({
        id, name: 'Phase1 Test Farmer', phone: '+910000000001',
        preferred_language: 'en', isActive: true, role: 'farmer'
    });
    Farmer.logActivity = async () => {};

    const results = [];

    try {
        // 1. Model list & priority order verification
        for (const k of envKeys) delete process.env[k];
        process.env.GEMINI_API_KEY = 'stub_gemini_key';
        process.env.OPENROUTER_API_KEY = 'stub_or_key';
        process.env.GROQ_API_KEY = 'stub_groq_key';

        assert(!llm.DEFAULT_GEMINI_MODELS.includes('gemini-2.5-flash-lite'), 'Retired gemini-2.5-flash-lite must not remain');
        assert(!llm.DEFAULT_GEMINI_MODELS.includes('gemini-2.5-flash'), 'Retired gemini-2.5-flash must not remain');
        assert.strictEqual(llm.DEFAULT_GEMINI_MODELS[0], 'gemini-3.1-flash-lite');
        assert.strictEqual(llm.DEFAULT_GEMINI_MODELS[1], 'gemini-flash-lite-latest');

        const defaultTargets = llm.resolveCandidateTargets();
        assert.strictEqual(defaultTargets[0].provider, 'gemini', 'Default order with Gemini key must prioritize Gemini');
        assert.strictEqual(defaultTargets[0].model, 'gemini-3.1-flash-lite');
        assert(defaultTargets.some(t => t.provider === 'openrouter' && t.model === 'openrouter/free'));

        const p35 = llm.buildGeminiPayload([{ role: 'user', content: 'hi' }], { model: 'gemini-3.5-flash-lite' });
        assert.deepStrictEqual(p35.generationConfig.thinkingConfig, { thinkingLevel: 'minimal' });
        const p31 = llm.buildGeminiPayload([{ role: 'user', content: 'hi' }], { model: 'gemini-3.1-flash-lite' });
        assert.strictEqual(p31.generationConfig.thinkingConfig, undefined);

        process.env.CHAT_AI_PROVIDER_ORDER = 'openrouter,groq,gemini';
        assert.deepStrictEqual(llm.getRequestedProviderOrder().slice(0, 3), ['openrouter', 'groq', 'gemini']);
        assert.strictEqual(llm.resolveCandidateTargets()[0].provider, 'openrouter');
        delete process.env.CHAT_AI_PROVIDER_ORDER;

        // Without Gemini/Groq/Custom keys, default remains OpenRouter free-only
        delete process.env.GEMINI_API_KEY;
        delete process.env.GROQ_API_KEY;
        const freeOnly = llm.resolveCandidateTargets();
        assert(freeOnly.length > 0 && freeOnly.every(t => t.provider === 'openrouter' && llm.isOpenRouterFreeModel(t.model)));
        results.push({ test: 'gemini_model_list_and_configurable_priority', pass: true });

        // 2. Cooldown circuit-breaking (404 permanent-short cooldown, 503 retry -> next model, OpenRouter daily 429 skip)
        process.env.GEMINI_API_KEY = 'stub_gemini_key';
        process.env.OPENROUTER_API_KEY = 'stub_or_key';
        llm.__resetLlmStateForTests();

        const callTrace = [];
        let mode503 = true;
        axios.post = async (url) => {
            const u = String(url);
            callTrace.push(u);
            if (u.includes('gemini-3.1-flash-lite:')) {
                const e = new Error('Not found');
                e.response = { status: 404 };
                throw e;
            }
            if (u.includes('gemini-flash-lite-latest:') && mode503) {
                const e = new Error('Overloaded');
                e.response = { status: 503 };
                throw e;
            }
            if (u.includes('gemini-3.1-flash-lite-preview:')) {
                return {
                    status: 200,
                    data: { candidates: [{ content: { parts: [{ text: '• Inspect paddy leaves early and use sticky traps.' }] } }] }
                };
            }
            if (u.includes('openrouter.ai')) {
                const e = new Error('Daily quota');
                e.response = {
                    status: 429,
                    data: { error: { message: 'free-models-per-day', metadata: { limit_source: 'openrouter_free_tier_daily' } } }
                };
                throw e;
            }
            throw new Error('Unexpected URL ' + u);
        };

        const rFailover = await llm.callWithProviders({
            messages: [{ role: 'user', content: 'Paddy pests guidance' }],
            budgetMs: 12000
        });
        assert.strictEqual(rFailover.ok, true);
        assert.strictEqual(rFailover.provider, 'gemini');
        assert.strictEqual(rFailover.model, 'gemini-3.1-flash-lite-preview');
        // 3.1-flash-lite called once (404 cooldown), flash-lite-latest called twice (1 retry on 503), 3.1-flash-lite-preview succeeded
        assert.strictEqual(callTrace.filter(u => u.includes('gemini-3.1-flash-lite:')).length, 1);
        assert.strictEqual(callTrace.filter(u => u.includes('gemini-flash-lite-latest:')).length, 2);

        const callTrace2Start = callTrace.length;
        mode503 = false;
        const rSecond = await llm.callWithProviders({
            messages: [{ role: 'user', content: 'Second paddy check' }],
            budgetMs: 12000
        });
        assert.strictEqual(rSecond.ok, true);
        const callTrace2 = callTrace.slice(callTrace2Start);
        assert.strictEqual(callTrace2.filter(u => u.includes('gemini-3.1-flash-lite:')).length, 0, '404 model must be skipped immediately on subsequent requests');

        // Verify consecutive 2x OpenRouter 429 triggers short-circuit cooldown without hitting 3rd free target
        llm.__resetLlmStateForTests();
        delete process.env.GEMINI_API_KEY;
        const orTrace = [];
        axios.post = async (url) => {
            orTrace.push(String(url));
            const e = new Error('Rate limit');
            e.response = { status: 429 };
            throw e;
        };
        const rOrCooldown = await llm.callWithProviders({
            messages: [{ role: 'user', content: 'Test rate limit skip' }],
            budgetMs: 10000
        });
        assert.strictEqual(rOrCooldown.ok, false);
        assert.strictEqual(rOrCooldown.fallbackReason, 'rate_limit');
        assert.strictEqual(orTrace.length, 2, 'Two consecutive OpenRouter free 429s must short-circuit 3rd free model');
        results.push({ test: 'cooldown_404_503_and_consecutive_429_skip', pass: true });

        // 3. English plural crop detection + no false positives
        const pluralExpectations = [
            ["What is today's mandi price for tomatoes?", 'tomato'],
            ['Blight on potatoes after rain', 'potato'],
            ['Green chillies leaf curl issue', 'chilli'],
            ['Red chilies market rate', 'chilli'],
            ['Storing harvested onions cleanly', 'onion'],
            ['Bananas yellow leaf spot', 'banana'],
            ['Mangoes hopper spray precautions', 'mango'],
            ['Groundnuts collar rot', 'groundnut'],
            ['Soybeans rust leaves', 'soybean'],
            ['Brinjals fruit borer', 'brinjal'],
            ['Coconuts rhinoceros beetle', 'coconut']
        ];
        for (const [text, expectedId] of pluralExpectations) {
            const detected = aiRouter.detectCropInText(text);
            assert(detected && detected.id === expectedId, `Expected crop=${expectedId} for "${text}", got ${detected?.id || 'null'}`);
        }
        assert.strictEqual(aiRouter.detectCropInText('What are mandi prices today?'), null, '"prices" must never match rice');
        assert.strictEqual(aiRouter.detectCropInText('Government program for farmers'), null, '"program" must never match gram');
        results.push({ test: 'english_plural_crop_detection_no_false_positives', pass: true });

        // 4. Anti-hallucination Mandi price test via Express /api/ai-advisory/chat
        process.env.GEMINI_API_KEY = 'stub_gemini_key';
        delete process.env.OPENROUTER_API_KEY;
        llm.__resetLlmStateForTests();

        const app = express();
        app.use(express.json());
        app.use('/api/ai-advisory', aiRouter);
        const srv = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
        const base = `http://127.0.0.1:${srv.address().port}`;
        const token = jwt.sign({ id: 777, name: 'Phase1 Farmer', phone: '+910000000001' }, process.env.JWT_SECRET, { expiresIn: '1h' });

        try {
            // 4A. When DB has NO tomato records, hallucinated LLM price ("₹25 to ₹45 per kg") MUST be rejected cleanly
            mockTomatoRows = [];
            let capturedSysPromptNoDb = '';
            axios.post = async (_url, body) => {
                capturedSysPromptNoDb = body?.systemInstruction?.parts?.[0]?.text || '';
                return {
                    status: 200,
                    data: {
                        candidates: [{
                            content: { parts: [{ text: 'Today tomato mandi price in Kolar is roughly ₹25 to ₹45 per kg across local markets today.' }] }
                        }]
                    }
                };
            };

            const rNoDb = await axios.create({ validateStatus: () => true }).post(`${base}/api/ai-advisory/chat`, {
                message: "What is today's mandi price for tomatoes?",
                language: 'en',
                location: 'Kolar, Karnataka, India'
            }, { headers: { Authorization: `Bearer ${token}` } });

            assert.strictEqual(rNoDb.status, 200);
            assert.strictEqual(rNoDb.data.activeCrop?.id, 'tomato', 'Must detect plural tomatoes');
            assert(capturedSysPromptNoDb.includes('UNAVAILABLE IN DATABASE'), 'System prompt must forbid invented prices when DB has 0 rows');
            assert.strictEqual(aiRouter.hasInventedMandiPrice(rNoDb.data.advice), false, `Must NEVER leak invented ₹ price, got: ${rNoDb.data.advice}`);
            assert.strictEqual(rNoDb.data.degraded, true);
            assert.strictEqual(rNoDb.data.fallbackReason, 'mandi_data_unavailable');

            // 4B. When DB HAS verified tomato records, DB context is injected & quoted accurately
            mockTomatoRows = [
                { market: 'Kolar', district: 'Kolar', state: 'Karnataka', commodity: 'Tomato', variety: 'Hybrid', min_price: 1800, max_price: 2600, modal_price: 2200, arrival_date: '2026-12-29' }
            ];
            let capturedSysPromptWithDb = '';
            axios.post = async (_url, body) => {
                capturedSysPromptWithDb = body?.systemInstruction?.parts?.[0]?.text || '';
                return {
                    status: 200,
                    data: {
                        candidates: [{
                            content: { parts: [{ text: '• Verified Kolar Tomato modal price is ₹2200 / Quintal (Range: ₹1800 - ₹2600 / Quintal) based on latest market arrivals.' }] }
                        }]
                    }
                };
            };

            const rWithDb = await axios.create({ validateStatus: () => true }).post(`${base}/api/ai-advisory/chat`, {
                message: "What is today's mandi price for tomatoes?",
                language: 'en',
                location: 'Kolar, Karnataka, India'
            }, { headers: { Authorization: `Bearer ${token}` } });

            assert.strictEqual(rWithDb.status, 200);
            assert.strictEqual(rWithDb.data.source, 'ai');
            assert.strictEqual(rWithDb.data.degraded, false);
            assert.strictEqual(rWithDb.data.provider, 'gemini');
            assert(capturedSysPromptWithDb.includes('Verified Mandi Market Data: Tomato'), 'Verified DB rows must be injected into system prompt');
            assert(rWithDb.data.advice.includes('2200'), 'Verified modal price must appear in answer');
            results.push({ test: 'mandi_db_grounding_and_anti_hallucination', pass: true });

            // 5. Exact commodity match priority over partial match (Potato vs Sweet Potato, Onion vs Onion Green, Paddy/Chilli partial fallback)
            aiRouter._clearMandiContextCacheForTests();
            mockMandiCatalog = [
                { market: 'Belgaum APMC', district: 'Belgaum', state: 'Karnataka', commodity: 'Sweet Potato', variety: 'Red', min_price: 5800, max_price: 7500, modal_price: 6683, arrival_date: '2026-12-29' },
                { market: 'Kolar APMC', district: 'Kolar', state: 'Karnataka', commodity: 'Potato', variety: 'Local', min_price: 1800, max_price: 2400, modal_price: 2100, arrival_date: '2026-12-28' },
                { market: 'Agra APMC', district: 'Agra', state: 'Uttar Pradesh', commodity: 'Potato', variety: 'Desi', min_price: 1700, max_price: 2200, modal_price: 1950, arrival_date: '2026-12-29' },
                { market: 'Hubli APMC', district: 'Dharwad', state: 'Karnataka', commodity: 'Onion Green', variety: 'Fresh', min_price: 4500, max_price: 5800, modal_price: 5200, arrival_date: '2026-12-29' },
                { market: 'Lasalgaon APMC', district: 'Nashik', state: 'Maharashtra', commodity: 'Onion', variety: 'Red', min_price: 2900, max_price: 3800, modal_price: 3400, arrival_date: '2026-12-29' },
                { market: 'Kolar APMC', district: 'Kolar', state: 'Karnataka', commodity: 'Tomato', variety: 'Hybrid', min_price: 2000, max_price: 2600, modal_price: 2300, arrival_date: '2026-12-29' },
                { market: 'Raichur APMC', district: 'Raichur', state: 'Karnataka', commodity: 'Paddy(Common)', variety: 'Common', min_price: 2200, max_price: 2400, modal_price: 2300, arrival_date: '2026-12-29' },
                { market: 'Guntur Yard', district: 'Guntur', state: 'Andhra Pradesh', commodity: 'Green Chilli', variety: 'Guntur', min_price: 3600, max_price: 4200, modal_price: 3900, arrival_date: '2026-12-29' }
            ];

            // 5A. Potato query must return exact "Potato" even when "Sweet Potato" has newer date / higher modal_price in Karnataka
            const potatoCtx = await aiRouter.fetchMandiCropContext('potato', 'Karnataka', '');
            assert.strictEqual(potatoCtx.available, true);
            assert.strictEqual(potatoCtx.commodityMatched, 'Potato', 'Potato must match exact Potato before Sweet Potato');
            assert(!potatoCtx.sampleMandiPrices.includes('Belgaum APMC'), 'Sweet Potato rows must not pollute Potato prices');

            // 5B. Sweet Potato query via both fetchMandiCropContext and /chat detects Sweet Potato first
            const sweetCrop = aiRouter.detectCropInText("What is today's mandi price for sweet potato?");
            assert.strictEqual(sweetCrop?.id, 'sweet potato');
            const sweetCtx = await aiRouter.fetchMandiCropContext('sweet potato', 'Karnataka', '');
            assert.strictEqual(sweetCtx.available, true);
            assert.strictEqual(sweetCtx.commodityMatched, 'Sweet Potato');
            assert.strictEqual(sweetCtx.avgModalPrice, '₹6683 / Quintal');

            // 5C. Partial-match fallback works when no exact record exists (Paddy -> Paddy(Common), Chilli -> Green Chilli)
            const paddyCtx = await aiRouter.fetchMandiCropContext('paddy', 'Karnataka', '');
            assert.strictEqual(paddyCtx.available, true);
            assert.strictEqual(paddyCtx.commodityMatched, 'Paddy(Common)');
            const chilliCtx = await aiRouter.fetchMandiCropContext('chilli', 'Karnataka', '');
            assert.strictEqual(chilliCtx.available, true);
            assert.strictEqual(chilliCtx.commodityMatched, 'Green Chilli');

            // 5D. Existing Onion and Tomato exact matching preserved (Onion must beat higher-priced Onion Green, falling back pan-India when absent in state)
            const onionCtx = await aiRouter.fetchMandiCropContext('onion', 'Karnataka', '');
            assert.strictEqual(onionCtx.available, true);
            assert.strictEqual(onionCtx.commodityMatched, 'Onion');
            const tomatoCtx = await aiRouter.fetchMandiCropContext('tomato', 'Karnataka', '');
            assert.strictEqual(tomatoCtx.available, true);
            assert.strictEqual(tomatoCtx.commodityMatched, 'Tomato');
            assert.strictEqual(tomatoCtx.avgModalPrice, '₹2300 / Quintal');

            // 5E. End-to-end /chat check for "What is today's mandi price for potatoes?" confirms exact Potato injected (not Sweet Potato)
            let potatoChatSys = '';
            axios.post = async (_url, body) => {
                potatoChatSys = body?.systemInstruction?.parts?.[0]?.text || '';
                return {
                    status: 200,
                    data: { candidates: [{ content: { parts: [{ text: '• Verified Potato modal price is ₹2100 / Quintal from Kolar APMC arrivals.' }] } }] }
                };
            };
            const rPotatoChat = await axios.create({ validateStatus: () => true }).post(`${base}/api/ai-advisory/chat`, {
                message: "What is today's mandi price for potatoes?",
                language: 'en',
                location: 'Kolar, Karnataka, India'
            }, { headers: { Authorization: `Bearer ${token}` } });
            assert.strictEqual(rPotatoChat.status, 200);
            assert.strictEqual(rPotatoChat.data.activeCrop?.id, 'potato');
            assert(potatoChatSys.includes('Verified Mandi Market Data: Potato - Modal Price: ₹2100 / Quintal'), `Expected exact Potato data in system prompt, got: ${potatoChatSys}`);
            assert(!potatoChatSys.includes('Sweet Potato'), 'System prompt for potato must NOT contain Sweet Potato');

            results.push({ test: 'exact_commodity_priority_potato_sweet_potato_and_partial_fallback', pass: true });
        } finally {
            mockMandiCatalog = [];
            aiRouter._clearMandiContextCacheForTests();
            srv.close();
        }

        console.log('PASS [CHATBOT_PHASE1_REPAIR]', JSON.stringify(results, null, 2));
    } finally {
        axios.post = origAxiosPost;
        db.pool.query = origQuery;
        Farmer.findById = origFindById;
        Farmer.logActivity = origLogActivity;
        for (const k of envKeys) {
            if (savedEnv[k] === undefined) delete process.env[k];
            else process.env[k] = savedEnv[k];
        }
        llm.__resetLlmStateForTests();
    }
}

run().catch((err) => {
    console.error('CHATBOT PHASE 1 REPAIR TESTS FAILED:', err);
    process.exit(1);
});
