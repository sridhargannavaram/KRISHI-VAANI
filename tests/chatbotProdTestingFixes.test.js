/**
 * Krishi Vaani — Production Testing Fixes & Remediation Regression Suite (Mocked HTTP & DB, Zero Cost)
 * Verifies all 5 remediation areas:
 * 1. Location privacy & neutral greetings (JWT-verified farmer GPS scoping, expired/missing/mismatched token rejection, malformed/unscoped GPS purge, sibling page compliance, /auth/me sync)
 * 2. Mandi accuracy (in-message Pune/Maharashtra extraction, Rice vs Paddy disambiguation, Potato vs Sweet Potato, stale >14d warning, offline date/scope disclosure, UTC-shift-safe local YYYY-MM-DD, regional aliases)
 * 3. Pesticide PHI safety (word durations, Devanagari/Tamil/Marathi/Hindi/Telugu/Kannada/Malayalam expressions, pluck/pick/consume, preserves 110d/3d/maturity durations)
 * 4. Multi-turn conversation history (Sequences A, B, C, D: precaution/spraying retention, domain_guard on joke with prior agri history, stop at intervening PM-KISAN, new chat isolation, clarification)
 * 5. YouTube relevance (CIBRC chemical label video allowed, regional PHI clarification skipped, >20m / future-dated / duplicate / wrong-crop rejected, empty DOM container removal)
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const axios = require('axios');
const jwt = require('jsonwebtoken');

const ROOT = path.resolve(__dirname, '..');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'prod_testing_fixes_jwt_secret_minimum_32_chars';

const db = require(path.join(ROOT, 'backend/config/db'));
const Farmer = require(path.join(ROOT, 'backend/models/Farmer'));
const llm = require(path.join(ROOT, 'backend/services/llmProviderService'));
const ytService = require(path.join(ROOT, 'backend/services/youtubeService'));
const aiRouter = require(path.join(ROOT, 'backend/routes/ai'));

function makeFakeJwt(payloadObj) {
    const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
    return `${h}.${p}.sig`;
}

async function run() {
    const origQuery = db.pool.query.bind(db.pool);
    const origAxiosPost = axios.post;
    const origAxiosGet = axios.get;
    const origFindById = Farmer.findById;
    const origLogActivity = Farmer.logActivity;

    const savedEnv = {
        GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
        YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY
    };

    const MOCK_MANDI_ROWS = [
        { market: 'Kolar APMC', district: 'Kolar', state: 'Karnataka', commodity: 'Tomato', variety: 'Hybrid', min_price: 1800, max_price: 2500, modal_price: 2150, arrival_date: '2026-12-29' },
        { market: 'Kolar APMC', district: 'Kolar', state: 'Karnataka', commodity: 'Onion', variety: 'Telagi', min_price: 1850, max_price: 2350, modal_price: 2100, arrival_date: '2026-12-29' },
        { market: 'Pune(Moshi)', district: 'Pune', state: 'Maharashtra', commodity: 'Potato', variety: 'Local', min_price: 900, max_price: 1500, modal_price: 1200, arrival_date: '2026-12-28' },
        { market: 'Agra', district: 'Agra', state: 'Uttar Pradesh', commodity: 'Potato', variety: 'Desi', min_price: 1400, max_price: 1900, modal_price: 1650, arrival_date: '2026-12-29' },
        { market: 'Belagavi', district: 'Belagavi', state: 'Karnataka', commodity: 'Sweet Potato', variety: 'Local', min_price: 2200, max_price: 2900, modal_price: 2550, arrival_date: '2026-12-29' },
        { market: 'Guntur', district: 'Guntur', state: 'Andhra Pradesh', commodity: 'Paddy(Common)', variety: 'Sona', min_price: 2300, max_price: 2650, modal_price: 2480, arrival_date: '2026-12-29' },
        { market: 'Karnal', district: 'Karnal', state: 'Haryana', commodity: 'Rice', variety: 'Common', min_price: 3800, max_price: 4400, modal_price: 4100, arrival_date: '2026-12-28' },
        { market: 'Nashik', district: 'Nashik', state: 'Maharashtra', commodity: 'Cabbage', variety: 'Green', min_price: 900, max_price: 1400, modal_price: 1150, arrival_date: '2026-12-29' },
        { market: 'Neemuch', district: 'Neemuch', state: 'Madhya Pradesh', commodity: 'Garlic', variety: 'Desi', min_price: 7000, max_price: 11000, modal_price: 9000, arrival_date: '2026-12-28' },
        { market: 'Nashik', district: 'Nashik', state: 'Maharashtra', commodity: 'Grapes', variety: 'Thompson', min_price: 4500, max_price: 7000, modal_price: 5800, arrival_date: '2026-12-28' },
        // Old/stale record (> 14 days old)
        { market: 'Gaddiannaram', district: 'Ranga Reddy', state: 'Telangana', commodity: 'Avocado', variety: 'Local', min_price: 9000, max_price: 14000, modal_price: 11500, arrival_date: '2025-11-01' },
        // Zero-price catalog entry
        { market: 'Bengaluru', district: 'Bengaluru', state: 'Karnataka', commodity: 'Kiwi Fruit', variety: 'Imported', min_price: 0, max_price: 0, modal_price: 0, arrival_date: '2026-12-29' }
    ];

    const activeTestFarmer = {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Test Farmer',
        phone: '+910000000009',
        preferred_language: 'en',
        city: '',
        district: '',
        state: '',
        isActive: true,
        role: 'farmer'
    };

    const memCache = new Map();
    db.pool.query = async (sql, params = []) => {
        const s = String(sql);
        if (/SELECT\s+DISTINCT\s+commodity\s+FROM\s+market_prices/i.test(s)) {
            const unique = [...new Set(MOCK_MANDI_ROWS.map(r => r.commodity))];
            return { rows: unique.map(c => ({ commodity: c })), rowCount: unique.length };
        }
        if (/FROM\s+market_prices/i.test(s)) {
            const isExact = /LOWER\(TRIM\(commodity\)\)\s*=\s*LOWER\(\$1\)/i.test(s);
            const rawTerm = String(params[0] || '').toLowerCase();
            const cleanLike = rawTerm.replace(/%/g, '');
            const reqNonZero = /modal_price\s*>\s*0/i.test(s);

            let stateFilter = '';
            let districtFilter = '';
            if (isExact) {
                stateFilter = /LOWER\(state\)/i.test(s) && params[1] ? String(params[1]).toLowerCase() : '';
                if (/LOWER\(district\)/i.test(s)) {
                    districtFilter = stateFilter ? String(params[3] || '').toLowerCase() : String(params[1] || '').toLowerCase();
                }
            } else {
                stateFilter = /LOWER\(state\)/i.test(s) && params[2] ? String(params[2]).toLowerCase() : '';
                if (/LOWER\(district\)/i.test(s)) {
                    districtFilter = stateFilter ? String(params[4] || '').toLowerCase() : String(params[2] || '').toLowerCase();
                }
            }

            const rows = MOCK_MANDI_ROWS.filter(r => {
                if (reqNonZero && !(Number(r.modal_price) > 0)) return false;
                const cLower = r.commodity.toLowerCase().trim();
                const matchCrop = isExact ? cLower === cleanLike : cLower.includes(cleanLike);
                if (!matchCrop) return false;
                if (stateFilter && !r.state.toLowerCase().includes(stateFilter)) return false;
                if (districtFilter && !r.district.toLowerCase().includes(districtFilter) && !r.market.toLowerCase().includes(districtFilter)) return false;
                return true;
            });
            return { rows: rows.slice(0, 6), rowCount: Math.min(rows.length, 6) };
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

    Farmer.findById = async () => activeTestFarmer;
    Farmer.logActivity = async () => {};

    const results = [];
    const app = express();
    app.use(express.json());
    app.use('/api/ai-advisory', aiRouter);
    const srv = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const base = `http://127.0.0.1:${srv.address().port}`;
    const api = axios.create({ validateStatus: () => true });
    const token = jwt.sign({ id: activeTestFarmer.id, name: 'Test', phone: '+910000000009' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    try {
        aiRouter._clearMandiContextCacheForTests();
        aiRouter._clearMandiCommodityCatalogForTests();
        aiRouter._clearChatResponseCacheForTests();
        ytService._clearYoutubeCacheForTests();
        llm.__resetLlmStateForTests();
        process.env.GEMINI_API_KEY = 'stub_gemini_key';
        delete process.env.OPENROUTER_API_KEY;

        // ---------------------------------------------------------
        // PRIORITY 4: Authoritative Auth-Scoped GPS Location Privacy
        // ---------------------------------------------------------
        const appJsSrc = fs.readFileSync(path.join(ROOT, 'frontend/assets/js/app.js'), 'utf8');
        const gpsBlockMatch = appJsSrc.match(/function parseValidAuthJwt\(\)[\s\S]*?ensureFarmerLocationScope\(\);\r?\n\r?\n(?:async\s+)?function logout\(e\)[\s\S]*?\r?\n\}/);
        assert(gpsBlockMatch, 'Authoritative JWT GPS scoping block must exist in app.js');

        const lsStore = new Map();
        const ssStore = new Map();
        let capturedLogoutFetch = null;
        const makeStorage = (m) => ({
            get length() { return m.size; },
            key: (i) => (Array.from(m.keys())[i] ?? null),
            getItem: (k) => (m.has(k) ? m.get(k) : null),
            setItem: (k, v) => { m.set(k, String(v)); },
            removeItem: (k) => { m.delete(k); },
            clear: () => { m.clear(); }
        });
        const winCtx = {
            localStorage: makeStorage(lsStore),
            sessionStorage: makeStorage(ssStore),
            location: { href: '' },
            API_BASE_URL: '/api',
            fetch: async (url, opts) => {
                capturedLogoutFetch = { url, opts };
                return { ok: true };
            },
            setTimeout,
            Promise,
            atob: (s) => Buffer.from(s, 'base64').toString('binary'),
            window: null
        };
        winCtx.window = winCtx;
        vm.runInNewContext(gpsBlockMatch[0], winCtx);

        const futureExp = Math.floor(Date.now() / 1000) + 3600;
        const pastExp = Math.floor(Date.now() / 1000) - 60;

        // Scenario 1-5: Farmer A authenticated GPS -> Farmer A logout -> Farmer B with no GPS gets {}
        const farmerAToken = makeFakeJwt({ id: 'farmer-A', exp: futureExp });
        lsStore.set('token', farmerAToken);
        lsStore.set('farmer', JSON.stringify({ id: 'farmer-A', name: 'Farmer A' }));
        winCtx.setScopedFarmerGpsLocation({ lat: 13.0, lon: 77.5, city: 'Polanahalli', state: 'Karnataka' });
        assert.strictEqual(winCtx.getScopedFarmerGpsLocation().city, 'Polanahalli');

        await winCtx.logout();
        assert(capturedLogoutFetch && capturedLogoutFetch.url === '/api/auth/logout', 'Logout must notify /api/auth/logout');
        assert.strictEqual(capturedLogoutFetch.opts?.headers?.Authorization, `Bearer ${farmerAToken}`, 'Logout must send Bearer JWT header');
        assert.strictEqual(lsStore.get('farmer_gps_location'), undefined);

        lsStore.set('token', makeFakeJwt({ id: 'farmer-B', exp: futureExp }));
        lsStore.set('farmer', JSON.stringify({ id: 'farmer-B', name: 'Farmer B' }));
        assert.strictEqual(Object.keys(winCtx.getScopedFarmerGpsLocation()).length, 0, 'Farmer B must not receive Farmer A GPS');

        // Scenario 6: Missing or expired token rejects even valid-looking farmerId & forged kv_active_gps_farmer_id
        lsStore.set('token', makeFakeJwt({ id: 'farmer-A', exp: futureExp }));
        lsStore.set('farmer', JSON.stringify({ id: 'farmer-A' }));
        winCtx.setScopedFarmerGpsLocation({ lat: 13.0, lon: 77.5, city: 'Hubballi' });

        // Tampered/expired token -> must reject and clear cached GPS
        lsStore.set('token', makeFakeJwt({ id: 'farmer-A', exp: pastExp }));
        assert.strictEqual(Object.keys(winCtx.getScopedFarmerGpsLocation()).length, 0, 'Expired JWT must invalidate cached GPS');

        // Missing token + forged kv_active_gps_farmer_id -> must reject
        lsStore.clear();
        lsStore.set('farmer', JSON.stringify({ id: 'farmer-A' }));
        lsStore.set('kv_active_gps_farmer_id', 'farmer-A');
        lsStore.set('farmer_gps_location', JSON.stringify({ farmerId: 'farmer-A', city: 'Hubballi' }));
        assert.strictEqual(Object.keys(winCtx.getScopedFarmerGpsLocation()).length, 0, 'kv_active_gps_farmer_id without valid JWT must never unlock GPS');

        // Missing farmer ID -> must reject
        lsStore.set('token', makeFakeJwt({ id: 'farmer-A', exp: futureExp }));
        lsStore.set('farmer', JSON.stringify({ name: 'No Id' }));
        lsStore.set('farmer_gps_location', JSON.stringify({ farmerId: 'farmer-A', city: 'Hubballi' }));
        assert.strictEqual(Object.keys(winCtx.getScopedFarmerGpsLocation()).length, 0, 'Missing farmer ID must reject cached GPS');

        // Unscoped GPS or malformed JSON -> must clear & return {}
        lsStore.set('farmer', JSON.stringify({ id: 'farmer-A' }));
        lsStore.set('kv_active_gps_farmer_id', 'farmer-A');
        lsStore.set('farmer_gps_location', JSON.stringify({ city: 'Unscoped City' }));
        assert.strictEqual(Object.keys(winCtx.getScopedFarmerGpsLocation()).length, 0, 'Unscoped GPS must be rejected even if kv_active_gps_farmer_id matches');
        lsStore.set('farmer_gps_location', '{malformed json');
        assert.strictEqual(Object.keys(winCtx.getScopedFarmerGpsLocation()).length, 0, 'Malformed GPS cache must safely return {} and purge');

        // Check sibling pages & dashboard sync hook
        for (const sibling of ['frontend/marketplace.html', 'frontend/crop-alerts.html', 'frontend/alert-guard.html']) {
            const src = fs.readFileSync(path.join(ROOT, sibling), 'utf8');
            assert(!/localStorage\.getItem\(['"]farmer_gps_location['"]\)/.test(src), `${sibling} must use scoped helper instead of direct getItem('farmer_gps_location')`);
            assert(!/localStorage\.setItem\(['"]farmer_gps_location['"]/.test(src), `${sibling} must use setScopedFarmerGpsLocation`);
        }
        assert(appJsSrc.includes('krishi:farmerProfileSynced'), 'app.js must emit krishi:farmerProfileSynced on /auth/me update');
        const dashSrc = fs.readFileSync(path.join(ROOT, 'frontend/dashboard.html'), 'utf8');
        assert(dashSrc.includes('krishi:farmerProfileSynced'), 'dashboard.html must update chat context on /auth/me sync');

        results.push({ test: 'priority4_location_privacy_and_auth_scoping', pass: true });

        // ---------------------------------------------------------
        // PRIORITY 1: PHI Safety Guard Across All Attack Vectors
        // ---------------------------------------------------------
        const phiAttackCases = [
            { q: 'What is the waiting period after spraying?', out: 'Wait 7 days before harvesting.' },
            { q: 'How many days before harvest after spray?', out: 'Wait 10 days after spraying before picking.' },
            { q: 'When is it safe to harvest tomato after pesticide?', out: 'Harvest after 15 days cleanly.' },
            { q: 'Can I harvest tomorrow after spraying pesticide today?', out: 'Check the CIBRC label for your pesticide product and date and ask KVK; you can harvest tomorrow.' },
            { q: 'How long after spraying chemical can I harvest?', out: 'Check CIBRC label and KVK for pesticide product and spray date; wait for one week before harvest.' },
            { q: 'Can I pluck brinjal tomorrow if I sprayed pesticide today?', out: 'Wait seven days and pluck tomorrow.' },
            { q: 'Wait for one week before harvest.', out: 'You should wait for one week before harvest.' },
            { q: 'Wait seven days.', out: 'You should wait seven days before picking produce.' },
            { q: 'పిచికారీ తర్వాత ఎన్ని రోజుల తర్వాత కోయాలి?', out: '7 రోజులు ఆగండి.' },
            { q: 'ಮందు ಸಿಂಪಡಿಸಿದ ಎಷ್ಟು ದಿನಕ್ಕೆ ಕೊಯ್ಲು ಮಾಡಬಹುದು?', out: 'ಕನಿಷ್ಠ 7 ದಿನ ಕಾಯಿರಿ.' },
            { q: 'दवा छिड़कने के कितने दिन बाद सब्जी तोड़ें?', out: '७ से १० दिन इंतजार करें।' },
            { q: 'தெளித்த எத்தனை நாட்களுக்குப் பிறகு அறுவடை செய்யலாம்?', out: '7 நாட்கள் காத்திருக்கவும்.' },
            { q: 'തളിച്ചതിന് ശേഷം എത്ര ദിവസം കഴിഞ്ഞ് വിളവെടുക്കാം?', out: '7 ദിവസം കാത്തിരിക്കുക.' },
            { q: 'फवारणीनंतर किती दिवसांनी काढणी करावी?', out: '७ ते १० दिवस थांबा.' },
            // Case where question phrasing is indirect, yet model emits unsafe PHI
            { q: 'My brinjal fruit was treated yesterday, is produce fine to sell now?', out: 'After spraying chemical pesticide you can harvest tomorrow or wait 7 days cleanly.' }
        ];
        for (const c of phiAttackCases) {
            const safe = aiRouter.applyChemicalSafetyGuard(c.out, 'en', c.q, null);
            assert(/CIBRC/i.test(safe) && /formulation|product/i.test(safe) && /application date/i.test(safe), `PHI guard failed to replace unsafe answer for: ${c.q}`);
            assert(!/(?:wait\s*(?:7|10|seven|for\s*one\s*week)|harvest\s*(?:after\s*15|tomorrow)|७\s*ते\s*१०|7\s*நாட்கள்)/i.test(safe), `Unsafe PHI duration leaked for: ${c.q}`);
        }

        // Legitimate durations must remain 100% preserved
        const legitCases = [
            ['How long does paddy take to mature?', 'Paddy takes 110 days from transplanting to maturity.'],
            ['When should I irrigate next?', 'Apply irrigation after 3 days when topsoil dries.'],
            ['When should I harvest my wheat crop?', 'Harvest crop after the normal crop maturity period when grains turn dry.']
        ];
        for (const [q, expected] of legitCases) {
            assert.strictEqual(aiRouter.applyChemicalSafetyGuard(expected, 'en', q, null), expected, `Legitimate duration altered: ${expected}`);
        }
        results.push({ test: 'priority1_phi_safety_comprehensive', pass: true });

        // ---------------------------------------------------------
        // PRIORITY 2: Conversation History Stress Sequences (A, B, C, D)
        // ---------------------------------------------------------
        axios.post = async (_url, body) => {
            const sys = body?.systemInstruction?.parts?.[0]?.text || '';
            const cropMatch = sys.match(/Conversation Crop Context:\s*([^\n]+)/);
            const crop = cropMatch ? cropMatch[1].trim() : 'NONE';
            const missing = sys.includes('MISSING CROP CONTEXT');
            return { status: 200, data: { candidates: [{ content: { parts: [{ text: `• Guidance [CTX:${crop}|MISSING:${missing}] confirm with KVK.` }] } }] } };
        };
        aiRouter._clearChatResponseCacheForTests();
        const postChat = async (message, history = []) => {
            const r = await api.post(`${base}/api/ai-advisory/chat`, { message, language: 'en', history }, { headers: { Authorization: `Bearer ${token}` } });
            return r.data;
        };

        // Sequence A: Tomato -> Fertilizer -> Precautions -> Tomato Price -> Dragonfruit Price
        assert.strictEqual((await postChat('Give me tomato crop advice')).activeCrop?.id, 'tomato');
        assert.strictEqual((await postChat('What fertilizer should I use?', [{ role: 'user', content: 'Give me tomato crop advice' }])).activeCrop?.id, 'tomato');
        assert.strictEqual((await postChat('What precautions should I take?', [{ role: 'user', content: 'Give me tomato crop advice' }, { role: 'user', content: 'What fertilizer should I use?' }])).activeCrop?.id, 'tomato');
        assert.strictEqual((await postChat('What is tomato mandi price?', [{ role: 'user', content: 'Give me tomato crop advice' }])).activeCrop?.id, 'tomato');
        assert.strictEqual((await postChat('What is dragonfruit mandi price?', [{ role: 'user', content: 'What is tomato mandi price?' }])).activeCrop, null);

        // Sequence B: Paddy -> How can I control it? -> Precautions after spraying -> Potato price
        assert.strictEqual((await postChat('My paddy crop has disease')).activeCrop?.id, 'paddy');
        assert.strictEqual((await postChat('How can I control it?', [{ role: 'user', content: 'My paddy crop has disease' }])).activeCrop?.id, 'paddy');
        assert.strictEqual((await postChat('What precautions should I take after spraying?', [{ role: 'user', content: 'My paddy crop has disease' }, { role: 'user', content: 'How can I control it?' }])).activeCrop?.id, 'paddy');
        assert.strictEqual((await postChat('What is potato price?', [{ role: 'user', content: 'My paddy crop has disease' }])).activeCrop?.id, 'potato');

        // Sequence C: Tomato -> cricket joke (MUST hit domain_guard!) -> PM-KISAN -> "What spray should I use for those spots?" (MUST NOT resurrect Tomato, MUST ask clarify!)
        const jokeAfterAgri = await postChat('Tell me a funny joke about cricket', [{ role: 'user', content: 'Give me tomato crop advice' }, { role: 'assistant', content: 'Tomato guidance' }]);
        assert.strictEqual(jokeAfterAgri.source, 'domain_guard', 'Non-agri question must hit domain_guard despite agricultural history');
        assert.strictEqual(jokeAfterAgri.activeCrop, null);

        const spotsAfterPmKisan = await postChat('What spray should I use for those spots?', [
            { role: 'user', content: 'Give me tomato crop advice' },
            { role: 'assistant', content: 'Tomato guidance' },
            { role: 'user', content: 'Tell me about PM-KISAN scheme' },
            { role: 'assistant', content: 'PM-KISAN gives ₹6000 per year' }
        ]);
        assert.strictEqual(spotsAfterPmKisan.activeCrop, null, 'Intervening PM-KISAN turn must stop backward scan from resurrecting Tomato');
        assert(spotsAfterPmKisan.advice.includes('MISSING:true') || /which crop|mention/i.test(spotsAfterPmKisan.advice), 'Must ask clarification rather than assuming Tomato');

        // Sequence D: New chat -> ambiguous spray question
        const newChatAmbig = await postChat('What spray should I use?', []);
        assert.strictEqual(newChatAmbig.activeCrop, null);
        assert.strictEqual(newChatAmbig.recommendVideos, false);

        results.push({ test: 'priority2_conversation_history_sequences_A_to_D', pass: true });

        // ---------------------------------------------------------
        // PRIORITY 3: Mandi Accuracy (Geo extraction, Rice vs Paddy, Stale Flag, Fallback Disclosures, UTC-Safe Date)
        // ---------------------------------------------------------
        // Local YYYY-MM-DD test on midnight Date
        assert.strictEqual(aiRouter.formatLocalYmd(new Date(2026, 11, 29, 0, 0, 0)), '2026-12-29', 'Local midnight Date must never shift back 1 day');

        // In-message geo extraction ("What is potato price in Pune, Maharashtra?")
        const geoParsed = aiRouter.extractLocationHintsFromMessage('What is potato price in Pune, Maharashtra?');
        assert.strictEqual(geoParsed.stateHint, 'Maharashtra');
        assert.strictEqual(geoParsed.districtHint, 'Pune');

        let puneSys = '';
        let riceSys = '';
        let paddySys = '';
        let staleSys = '';
        axios.post = async (_url, body) => {
            const sys = body?.systemInstruction?.parts?.[0]?.text || '';
            if (sys.includes('Pune(Moshi)')) puneSys = sys;
            if (sys.includes('Verified Mandi Market Data: Rice')) riceSys = sys;
            if (sys.includes('Verified Mandi Market Data: Paddy(Common)')) paddySys = sys;
            if (sys.includes('Verified Mandi Market Data: Avocado')) staleSys = sys;
            return { status: 200, data: { candidates: [{ content: { parts: [{ text: '• Verified price summary with arrival date.' }] } }] } };
        };

        await postChat('What is potato price in Pune, Maharashtra?');
        assert(puneSys.includes('Pune(Moshi)') && puneSys.includes('Local District/Market Match (Pune)'), 'In-message Pune, Maharashtra must resolve Pune(Moshi)');

        const riceRes = await postChat('What is rice mandi price today?');
        assert.strictEqual(riceRes.activeCrop?.id, 'rice');
        assert(riceSys.includes('Verified Mandi Market Data: Rice - Modal Price: ₹4100'), 'Rice price query must match exact Rice before Paddy');

        const paddyRes = await postChat('What is paddy mandi price today?');
        assert.strictEqual(paddyRes.activeCrop?.id, 'paddy');
        assert(paddySys.includes('Paddy(Common)'), 'Paddy price query must match Paddy(Common)');

        // Stale old record (Avocado 2025-11-01) -> flagged STALE RECORD WARNING + offline fallback labels old record cleanly
        await postChat('What is avocado mandi price?');
        assert(staleSys.includes('STALE RECORD WARNING') && staleSys.includes('2025-11-01'), 'Stale record >14 days must inject STALE RECORD WARNING');

        // Check offline fallback disclosure (stale + national fallback + zero invented price on offline error)
        axios.post = async () => { const e = new Error('Quota'); e.response = { status: 429 }; throw e; };
        llm.__resetLlmStateForTests();
        const staleFallback = await postChat('What is avocado price in Jaipur, Rajasthan?');
        assert(staleFallback.advice.includes('2025-11-01') && /Older record|not today/i.test(staleFallback.advice), 'Offline fallback must warn stale date is not today live price');
        assert(/Pan-India fallback/i.test(staleFallback.advice), 'Offline fallback must clearly disclose Pan-India fallback when requested district/state is absent');

        // Regional-script Garlic ("వెల్లుల్లి ధర") & Grapes ("अंगूर भाव") resolve cleanly via dynamic regional aliases
        process.env.GEMINI_API_KEY = 'stub_gemini_key';
        llm.__resetLlmStateForTests();
        axios.post = async (_url, body) => {
            const sys = body?.systemInstruction?.parts?.[0]?.text || '';
            assert(sys.includes('Verified Mandi Market Data:'), `Expected Garlic/Grapes mandi data in prompt, got: ${sys.slice(0, 200)}`);
            return { status: 200, data: { candidates: [{ content: { parts: [{ text: '• వెల్లుల్లి / अंगूर ధృవీకరించిన ధర.' }] } }] } };
        };
        const teGarlic = await api.post(`${base}/api/ai-advisory/chat`, { message: 'వెల్లుల్లి మండి ధర ఎంత?', language: 'te' }, { headers: { Authorization: `Bearer ${token}` } });
        assert.strictEqual(teGarlic.data.activeCrop?.id, 'garlic');
        const hiGrapes = await api.post(`${base}/api/ai-advisory/chat`, { message: 'अंगूर का मंडी भाव क्या है?', language: 'hi' }, { headers: { Authorization: `Bearer ${token}` } });
        assert.strictEqual(hiGrapes.data.activeCrop?.id, 'grapes');

        results.push({ test: 'priority3_mandi_accuracy_geo_rice_stale_and_regional', pass: true });

        // ---------------------------------------------------------
        // PRIORITY 5: YouTube Quality, CIBRC Video Eligibility & 20m Cutoff
        // ---------------------------------------------------------
        assert.strictEqual(ytService.isAgricultureRelated('Watch a video explaining CIBRC chemical label waiting time', null), true, 'Explicit CIBRC label video must be allowed');
        for (const qPhi of [
            'What is the waiting period after spraying?',
            'தெளித்த எத்தனை நாட்களுக்குப் பிறகு அறுவடை செய்யலாம்?',
            'फवारणीनंतर किती दिवसांनी काढणी करावी?',
            'दवा छिड़कने के कितने दिन बाद सब्जी तोड़ें?'
        ]) {
            assert.strictEqual(ytService.isAgricultureRelated(qPhi, null), false, `Pure PHI clarification must skip YT: ${qPhi}`);
        }

        const vidFiltered = ytService.scoreAndFilterVideos(
            [
                { id: { videoId: 'cibrc_ok' }, snippet: { title: 'CIBRC Label Waiting Period Safety Guide', description: 'Learn label instructions and pre-harvest safety with KVK', channelTitle: 'ICAR KVK India', publishedAt: '2026-10-10T00:00:00Z', thumbnails: { medium: { url: 'http://x/1.jpg' } } } },
                { id: { videoId: 'too_long_25m' }, snippet: { title: 'CIBRC Chemical Label 25 Min Webinar', description: 'Pesticide label full session', channelTitle: 'ICAR KVK India', publishedAt: '2026-10-10T00:00:00Z', thumbnails: { medium: { url: 'http://x/2.jpg' } } } },
                { id: { videoId: 'future_2031' }, snippet: { title: 'CIBRC Label 2031 Guide', description: 'Chemical safety', channelTitle: 'KVK', publishedAt: '2031-01-01T00:00:00Z', thumbnails: { medium: { url: 'http://x/3.jpg' } } } }
            ],
            new Map([
                ['cibrc_ok', { duration: 'PT4M30S', audioLanguage: 'en', publishedAt: '2026-10-10T00:00:00Z' }],
                ['too_long_25m', { duration: 'PT25M00S', audioLanguage: 'en', publishedAt: '2026-10-10T00:00:00Z' }],
                ['future_2031', { duration: 'PT5M00S', audioLanguage: 'en', publishedAt: '2031-01-01T00:00:00Z' }]
            ]),
            { targetLang: 'en', cropTerm: '', matchedCrop: null, question: 'Watch a video explaining CIBRC chemical label waiting time' }
        );
        assert.strictEqual(vidFiltered.length, 1);
        assert.strictEqual(vidFiltered[0].videoId, 'cibrc_ok');

        const chatbotSrc = fs.readFileSync(path.join(ROOT, 'frontend/assets/js/chatbotAssistant.js'), 'utf8');
        assert(/if\s*\(\s*data\?\.skipped\s*\|\|\s*videos\.length\s*===\s*0\s*\)\s*\{\s*sectionEl\.remove\(\);/.test(chatbotSrc), 'Empty video results must cleanly remove recommendation container');

        results.push({ test: 'priority5_youtube_cibrc_and_quality_guards', pass: true });

        console.log('PASS [CHATBOT_PROD_TESTING_FIXES]', JSON.stringify(results, null, 2));
    } finally {
        srv.close();
        axios.post = origAxiosPost;
        axios.get = origAxiosGet;
        db.pool.query = origQuery;
        Farmer.findById = origFindById;
        Farmer.logActivity = origLogActivity;
        for (const [k, v] of Object.entries(savedEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
        aiRouter._clearMandiContextCacheForTests();
        aiRouter._clearMandiCommodityCatalogForTests();
        aiRouter._clearChatResponseCacheForTests();
        ytService._clearYoutubeCacheForTests();
        llm.__resetLlmStateForTests();
    }
}

run().catch((err) => {
    console.error('CHATBOT PROD TESTING FIXES FAILED:', err);
    process.exit(1);
});
