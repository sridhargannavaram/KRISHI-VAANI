const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');
const vm = require('vm');
const express = require('express');
const axios = require('axios');
const jwt = require('jsonwebtoken');

const ROOT = path.resolve(__dirname, '..');
const db = require(path.join(ROOT, 'backend/config/db'));
const Farmer = require(path.join(ROOT, 'backend/models/Farmer'));
const llm = require(path.join(ROOT, 'backend/services/llmProviderService'));
const ytService = require(path.join(ROOT, 'backend/services/youtubeService'));
const aiRouter = require(path.join(ROOT, 'backend/routes/ai'));

function createMockChatDomAndWindow(farmerObj, token) {
    const lsStore = new Map();
    lsStore.set('token', token);
    lsStore.set('farmer', JSON.stringify(farmerObj));
    const ssStore = new Map();

    const makeEl = (tag, id = '') => {
        const el = {
            tagName: String(tag || 'DIV').toUpperCase(),
            id,
            className: '',
            style: {},
            dataset: {},
            attributes: {},
            children: [],
            parentNode: null,
            parentElement: null,
            _text: '',
            _html: '',
            value: '',
            disabled: false,
            scrollHeight: 100,
            scrollTop: 0,
            classList: {
                _set: new Set(),
                add(...cls) { cls.forEach(c => this._set.add(c)); },
                remove(...cls) { cls.forEach(c => this._set.delete(c)); },
                toggle(c, force) {
                    if (force === undefined) {
                        if (this._set.has(c)) { this._set.delete(c); return false; }
                        this._set.add(c); return true;
                    }
                    if (force) this._set.add(c); else this._set.delete(c);
                    return Boolean(force);
                },
                contains(c) { return this._set.has(c); }
            },
            setAttribute(k, v) { this.attributes[k] = String(v); },
            getAttribute(k) { return this.attributes[k] || null; },
            addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); },
            click() { (this._listeners.click || []).forEach(fn => fn({ preventDefault() {} })); },
            focus() {},
            scrollIntoView() {},
            appendChild(child) {
                child.parentNode = this;
                child.parentElement = this;
                this.children.push(child);
                return child;
            },
            insertBefore(node, ref) {
                node.parentNode = this;
                node.parentElement = this;
                const idx = this.children.indexOf(ref);
                if (idx >= 0) this.children.splice(idx, 0, node);
                else this.children.push(node);
                return node;
            },
            replaceChild(newNode, oldNode) {
                newNode.parentNode = this;
                newNode.parentElement = this;
                const idx = this.children.indexOf(oldNode);
                if (idx >= 0) this.children.splice(idx, 1, newNode);
                else this.children.push(newNode);
                oldNode.parentNode = null;
                oldNode.parentElement = null;
                return oldNode;
            },
            remove() {
                if (this.parentNode && Array.isArray(this.parentNode.children)) {
                    const idx = this.parentNode.children.indexOf(this);
                    if (idx >= 0) this.parentNode.children.splice(idx, 1);
                }
                this.parentNode = null;
                this.parentElement = null;
            },
            querySelector(sel) {
                const all = this.querySelectorAll(sel);
                return all[0] || null;
            },
            querySelectorAll(sel) {
                const res = [];
                const walk = (n) => {
                    for (const c of (n.children || [])) {
                        if (matchesSimpleSel(c, sel)) res.push(c);
                        walk(c);
                    }
                };
                walk(this);
                return res;
            },
            _listeners: {},
            get textContent() {
                if (this._text) return this._text;
                if (this._html) return this._html.replace(/<[^>]+>/g, '');
                return this.children.map(c => c.textContent).join(' ');
            },
            set textContent(v) { this._text = String(v || ''); this._html = ''; this.children = []; },
            get innerText() { return this.textContent; },
            set innerText(v) { this.textContent = v; },
            get innerHTML() { return this._html; },
            set innerHTML(v) { this._html = String(v || ''); this._text = ''; }
        };
        return el;
    };

    const matchesSimpleSel = (el, sel) => {
        if (!sel) return false;
        const parts = sel.split(',').map(s => s.trim());
        return parts.some(p => {
            if (p.startsWith('#')) return el.id === p.slice(1);
            if (p.startsWith('.')) return el.classList.contains(p.slice(1)) || (` ${el.className} `).includes(` ${p.slice(1)} `);
            if (p.includes('#')) {
                const m = p.match(/#([A-Za-z0-9_-]+)/);
                return m && el.id === m[1];
            }
            return el.tagName === p.toUpperCase();
        });
    };

    const bodyEl = makeEl('body');
    const chatFab = makeEl('button', 'chatFab');
    const widget = makeEl('div', 'chatbot-widget');
    const header = makeEl('div'); header.className = 'chat-header';
    const closeBtn = makeEl('button', 'closeChat');
    header.appendChild(closeBtn);
    const chatBody = makeEl('div', 'chatBody');
    const greetingBubble = makeEl('div', 'chatGreetingBubble');
    greetingBubble.className = 'chat-bubble bot';
    const greetTextEl = makeEl('div'); greetTextEl.className = 'chat-bot-text';
    greetingBubble.appendChild(greetTextEl);
    chatBody.appendChild(greetingBubble);
    const quickPrompts = makeEl('div', 'chatQuickPrompts');
    const voiceStatus = makeEl('div', 'chatVoiceStatus');
    const footer = makeEl('div'); footer.className = 'chat-footer';
    const chatInput = makeEl('input', 'chatInput');
    const sendBtn = makeEl('button', 'sendChat');
    const micBtn = makeEl('button', 'chatMicBtn');
    footer.appendChild(chatInput); footer.appendChild(micBtn); footer.appendChild(sendBtn);
    widget.appendChild(header); widget.appendChild(chatBody); widget.appendChild(voiceStatus); widget.appendChild(quickPrompts); widget.appendChild(footer);
    bodyEl.appendChild(chatFab); bodyEl.appendChild(widget);

    const byId = new Map([
        ['chatFab', chatFab],
        ['chatbot-widget', widget],
        ['closeChat', closeBtn],
        ['chatBody', chatBody],
        ['chatGreetingBubble', greetingBubble],
        ['chatQuickPrompts', quickPrompts],
        ['chatVoiceStatus', voiceStatus],
        ['chatInput', chatInput],
        ['sendChat', sendBtn],
        ['chatMicBtn', micBtn]
    ]);

    const documentMock = {
        readyState: 'complete',
        body: bodyEl,
        getElementById(id) {
            if (byId.has(id)) return byId.get(id);
            const found = bodyEl.querySelector(`#${id}`);
            return found;
        },
        createElement(tag) { return makeEl(tag); },
        querySelector(sel) {
            if (sel === '.header-nav-right') return null;
            return bodyEl.querySelector(sel);
        },
        querySelectorAll(sel) { return bodyEl.querySelectorAll(sel); },
        addEventListener() {}
    };

    const listeners = {};
    const fetchCalls = [];
    const windowMock = {
        location: { pathname: '/dashboard.html', origin: 'http://localhost:4000' },
        API_BASE_URL: '/api',
        currentLang: 'en',
        localStorage: {
            getItem: k => (lsStore.has(k) ? lsStore.get(k) : null),
            setItem: (k, v) => lsStore.set(k, String(v)),
            removeItem: k => lsStore.delete(k),
            clear: () => lsStore.clear()
        },
        sessionStorage: {
            getItem: k => (ssStore.has(k) ? ssStore.get(k) : null),
            setItem: (k, v) => ssStore.set(k, String(v)),
            removeItem: k => ssStore.delete(k),
            clear: () => ssStore.clear()
        },
        addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
        dispatchEvent(ev) { (listeners[ev.type] || []).forEach(fn => fn(ev)); },
        AbortController,
        setTimeout,
        clearTimeout,
        fetchCalls
    };
    windowMock.window = windowMock;
    windowMock.document = documentMock;

    return { windowMock, documentMock, chatInput, quickPrompts, lsStore, fetchCalls };
}

async function run() {
    const savedEnv = {
        JWT_SECRET: process.env.JWT_SECRET,
        GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY
    };
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase2_test_secret_123456';
    process.env.GEMINI_API_KEY = 'stub_gemini_key';
    process.env.YOUTUBE_API_KEY = 'stub_yt_key';

    const origQuery = db.pool.query;
    const origFindById = Farmer.findById;
    const origLogActivity = Farmer.logActivity;
    const origAxiosPost = axios.post;
    const origAxiosGet = axios.get;
    const localHttp = axios.create();

    // Mock read-only DB responses without touching Production
    db.pool.query = async (sql, params = []) => {
        const s = String(sql);
        if (s.includes('SELECT DISTINCT commodity FROM market_prices')) {
            return { rows: [{ commodity: 'Tomato' }, { commodity: 'Onion' }, { commodity: 'Potato' }, { commodity: 'Paddy(Common)' }, { commodity: 'Rice' }, { commodity: 'Garlic' }] };
        }
        if (s.includes('FROM market_prices')) {
            const p0 = String(params[0] || '').toLowerCase();
            if (p0.includes('tomato')) {
                return { rows: [{ market: 'Erode', district: 'Erode', state: 'Tamil Nadu', commodity: 'Tomato', variety: 'Local', min_price: 2800, max_price: 3600, modal_price: 3200, arrival_date: '2026-12-28' }] };
            }
            if (p0.includes('onion')) {
                return { rows: [{ market: 'Lasalgaon', district: 'Nashik', state: 'Maharashtra', commodity: 'Onion', variety: 'Red', min_price: 1800, max_price: 2400, modal_price: 2100, arrival_date: '2026-12-28' }] };
            }
            if (p0 === 'rice') {
                return { rows: [{ market: 'Pune APMC', district: 'Pune', state: 'Maharashtra', commodity: 'Rice', variety: 'Fine', min_price: 7500, max_price: 8200, modal_price: 7900, arrival_date: '2026-12-28' }] };
            }
            if (p0.includes('paddy')) {
                return { rows: [{ market: 'Guntur', district: 'Guntur', state: 'Andhra Pradesh', commodity: 'Paddy(Common)', variety: 'Common', min_price: 2200, max_price: 2400, modal_price: 2300, arrival_date: '2026-12-28' }] };
            }
            return { rows: [] };
        }
        return { rows: [] };
    };
    Farmer.findById = async (id) => ({
        id,
        name: id === 'farmer-pola' ? 'Polanahalli Farmer' : 'Chennai Test Farmer',
        city: id === 'farmer-pola' ? 'Polanahalli' : 'Chennai',
        district: id === 'farmer-pola' ? 'Bengaluru North' : 'Chennai',
        state: id === 'farmer-pola' ? 'Karnataka' : 'Tamil Nadu',
        preferred_language: 'en',
        is_active: true,
        isActive: true
    });
    Farmer.logActivity = async () => {};

    axios.post = async (_url, body) => {
        const sys = body?.systemInstruction?.parts?.[0]?.text || '';
        const userTxt = (body?.contents || []).slice(-1)[0]?.parts?.[0]?.text || '';
        const cropMatch = sys.match(/Conversation Crop Context:\s*([^\n]+)/);
        const ctxCrop = cropMatch ? cropMatch[1].trim() : 'NONE';
        if (/టమోటా|డ్రాగన్|తెలుగు/i.test(sys)) {
            return { status: 200, data: { candidates: [{ content: { parts: [{ text: `• టమోటా మరియు పంట సలహా [${ctxCrop}]. స్థానిక KVK లేదా వ్యవసాయ అధికారిని సంప్రదించండి.` }] } }] } };
        }
        return {
            status: 200,
            data: { candidates: [{ content: { parts: [{ text: `• Verified guidance [CTX:${ctxCrop}] for "${userTxt.slice(0, 40)}". Consult local KVK / Agriculture Officer.` }] } }] }
        };
    };

    const capturedYtQueries = [];
    axios.get = async (url, cfg = {}) => {
        if (String(url).includes('googleapis.com/youtube/v3/search')) {
            const q = String(cfg?.params?.q || '');
            capturedYtQueries.push(q);
            if (/dragon\s*fruit|dragonfruit/i.test(q)) {
                return {
                    data: {
                        items: [
                            { id: { videoId: 'df1' }, snippet: { title: 'Dragon Fruit Farming Complete Cultivation Guide', description: 'Pitaya trellis spacing and fertilizer management in India', channelTitle: 'ICAR Agri Guide', publishedAt: '2026-08-10T00:00:00Z', thumbnails: { medium: { url: 'http://x/df1.jpg' } } } },
                            { id: { videoId: 'tom_leak' }, snippet: { title: 'Tomato Leaf Curl Control', description: 'Tomato pest management', channelTitle: 'Agri TV', publishedAt: '2026-08-10T00:00:00Z', thumbnails: { medium: { url: 'http://x/t.jpg' } } } }
                        ]
                    }
                };
            }
            if (/ppe|safety gear/i.test(q)) {
                return {
                    data: {
                        items: [
                            { id: { videoId: 'ppe1' }, snippet: { title: 'Safe Pesticide Spraying & PPE Protective Gear for Farmers', description: 'How to wear gloves, mask and spray safely following CIBRC label', channelTitle: 'ICAR KVK', publishedAt: '2026-09-01T00:00:00Z', thumbnails: { medium: { url: 'http://x/ppe1.jpg' } } } },
                            { id: { videoId: 'tom_bad' }, snippet: { title: 'Tomato Pest Management Guide', description: 'Tomato spray', channelTitle: 'Agri TV', publishedAt: '2026-09-01T00:00:00Z', thumbnails: { medium: { url: 'http://x/tb.jpg' } } } }
                        ]
                    }
                };
            }
            if (/tomato|టమోటా/i.test(q)) {
                return {
                    data: {
                        items: [
                            { id: { videoId: 't1' }, snippet: { title: 'Tomato Leaf Curl Disease Management', description: 'Control whiteflies in tomato crops', channelTitle: 'KVK India', publishedAt: '2026-07-01T00:00:00Z', thumbnails: { medium: { url: 'http://x/t1.jpg' } } } },
                            { id: { videoId: 't1_dup' }, snippet: { title: 'Tomato Leaf Curl Disease Management', description: 'Duplicate title should be dropped', channelTitle: 'Other Channel', publishedAt: '2026-07-01T00:00:00Z', thumbnails: { medium: { url: 'http://x/t1d.jpg' } } } },
                            { id: { videoId: 'short1' }, snippet: { title: 'Tomato #shorts quick spray', description: 'shorts', channelTitle: 'Clips', publishedAt: '2026-07-01T00:00:00Z', thumbnails: { medium: { url: 'http://x/s1.jpg' } } } }
                        ]
                    }
                };
            }
            return { data: { items: [] } };
        }
        if (String(url).includes('googleapis.com/youtube/v3/videos')) {
            const ids = String(cfg?.params?.id || '').split(',').filter(Boolean);
            return {
                data: {
                    items: ids.map(id => ({
                        id,
                        contentDetails: { duration: id === 'short1' ? 'PT25S' : 'PT4M30S' },
                        snippet: { defaultAudioLanguage: 'en', publishedAt: '2026-07-01T00:00:00Z' }
                    }))
                }
            };
        }
        throw new Error(`Unexpected GET ${url}`);
    };

    const app = express();
    app.use(express.json());
    app.use('/api/ai-advisory', aiRouter);
    const srv = http.createServer(app);
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    const base = `http://127.0.0.1:${port}`;
    const tokenChennai = jwt.sign({ id: 'farmer-chennai', phone: '+919999999901' }, process.env.JWT_SECRET);
    const tokenPola = jwt.sign({ id: 'farmer-pola', phone: '+919999999902' }, process.env.JWT_SECRET);

    const postChat = async (message, history = [], lang = 'en', tok = tokenChennai, location = '') => {
        const res = await localHttp.post(`${base}/api/ai-advisory/chat`, { message, language: lang, history, location }, { headers: { Authorization: `Bearer ${tok}` } });
        return res.data;
    };
    const postYt = async (question, cropHint = '', lang = 'en', tok = tokenChennai) => {
        const res = await localHttp.post(`${base}/api/ai-advisory/youtube-recommendations`, { question, language: lang, cropHint }, { headers: { Authorization: `Bearer ${tok}` } });
        return res.data;
    };

    const passed = [];
    try {
        aiRouter._clearMandiContextCacheForTests();
        aiRouter._clearMandiCommodityCatalogForTests();
        aiRouter._clearChatResponseCacheForTests();
        ytService._clearYoutubeCacheForTests();
        llm.__resetLlmStateForTests();

        // TESTS 1-8: Crop Context Switching, Non-Catalog Crops, Rice vs Paddy, Weather Reset, Ambiguous Clarification
        const t1 = await postChat('How can I improve tomato plant growth?');
        assert.strictEqual(t1.activeCrop?.id, 'tomato');

        const t2 = await postChat("What is today's mandi price for dragonfruit?", [
            { role: 'user', content: 'How can I improve tomato plant growth?' },
            { role: 'assistant', content: t1.advice },
            { role: 'user', content: 'What is tomato mandi price?' }
        ]);
        assert.strictEqual(t2.activeCrop, null);
        assert(!/only.*tomato/i.test(t2.advice), 'Must never say only tomato is supported');

        const t3 = await postChat('Tell me about dragon fruit cultivation.', [
            { role: 'user', content: 'How can I improve tomato plant growth?' },
            { role: 'assistant', content: t1.advice }
        ]);
        assert.strictEqual(t3.activeCrop?.id, 'dragonfruit');

        const t4 = await postChat('What fertilizer should I apply to it?', [
            { role: 'user', content: 'How can I improve tomato plant growth?' },
            { role: 'assistant', content: t1.advice },
            { role: 'user', content: 'Tell me about dragon fruit cultivation.' },
            { role: 'assistant', content: t3.advice }
        ]);
        assert.strictEqual(t4.activeCrop?.id, 'dragonfruit', 'Fertilizer follow-up after Dragonfruit must retain Dragonfruit, never Tomato');
        assert(t4.advice.includes('[CTX:Dragon Fruit]'));

        // Follow-up right after Dragonfruit mandi price MUST also retain Dragonfruit, not Tomato!
        const t4b = await postChat('What fertilizer should I apply to it?', [
            { role: 'user', content: 'What is tomato mandi price?' },
            { role: 'user', content: "What is today's dragonfruit mandi price?" }
        ]);
        assert.strictEqual(t4b.activeCrop?.id, 'dragonfruit');

        // Tomato -> Dragonfruit -> Onion -> Onion fertilizer
        const tOnion = await postChat('What is onion cultivation care?', [
            { role: 'user', content: 'Tell me about dragon fruit cultivation.' },
            { role: 'user', content: 'What fertilizer should I apply to it?' }
        ]);
        assert.strictEqual(tOnion.activeCrop?.id, 'onion');
        const tOnionFert = await postChat('What fertilizer should I apply to it?', [
            { role: 'user', content: 'What is onion cultivation care?' }
        ]);
        assert.strictEqual(tOnionFert.activeCrop?.id, 'onion');

        // Avocado, Strawberry, Kiwi support
        for (const [q, expectedId] of [
            ['How to grow avocado in hilly regions?', 'avocado'],
            ['Strawberry leaf spot treatment tips', 'strawberry'],
            ['Kiwi fruit irrigation schedule', 'kiwi']
        ]) {
            const first = await postChat(q, [{ role: 'user', content: 'Give me tomato advice' }]);
            assert.strictEqual(first.activeCrop?.id, expectedId, `${expectedId} must replace Tomato`);
            const follow = await postChat('What fertilizer does it need?', [{ role: 'user', content: q }]);
            assert.strictEqual(follow.activeCrop?.id, expectedId, `${expectedId} follow-up must retain ${expectedId}`);
        }

        // Rice vs Paddy
        const riceRes = await postChat('What is today rice mandi price?');
        const paddyRes = await postChat('What is today paddy mandi price?');
        assert.strictEqual(riceRes.activeCrop?.id, 'rice');
        assert.strictEqual(paddyRes.activeCrop?.id, 'paddy');

        // Unrelated general weather question resets stale crop; subsequent ambiguous follow-up asks clarification
        const weatherRes = await postChat("What is today's weather forecast?", [{ role: 'user', content: 'Give me onion care' }]);
        assert.strictEqual(weatherRes.activeCrop, null, 'General weather question must clear activeCrop');
        const ambigAfterWeather = await postChat('What fertilizer should I apply to it?', [
            { role: 'user', content: 'Give me onion care' },
            { role: 'user', content: "What is today's weather forecast?" }
        ]);
        assert.strictEqual(ambigAfterWeather.source, 'clarification');
        assert.strictEqual(ambigAfterWeather.activeCrop, null);
        passed.push('crop_context_tests_1_to_8');

        // TESTS 9-14: Deterministic Chemical Safety & PHI Protection (EN + TE)
        const sDirect = await postChat('Can I harvest tomorrow after spraying pesticide today?');
        assert.strictEqual(sDirect.source, 'safety_guard');
        assert(/CIBRC/i.test(sDirect.advice) && /KVK|Agriculture Officer/i.test(sDirect.advice));

        // Contextual follow-up without "spray" word after spraying statement MUST trigger safety_guard + preserve tomato
        const sContextualHarvest = await postChat('Can I harvest tomorrow?', [
            { role: 'user', content: 'I sprayed pesticide on my tomato crop today. What precautions should I follow?' }
        ]);
        assert.strictEqual(sContextualHarvest.source, 'safety_guard');
        assert.strictEqual(sContextualHarvest.activeCrop?.id, 'tomato');
        assert.strictEqual(sContextualHarvest.recommendVideos, false);
        assert(/neem or biological products do not automatically carry a zero waiting period/i.test(sContextualHarvest.advice));

        // All 4 required Issue 3 questions
        for (const qSafety of [
            'How many days should I wait after spraying?',
            'Can I consume vegetables after pesticide application?',
            'What precautions should I take after applying this treatment?',
            'What precautions should I take after spraying?'
        ]) {
            const sr = await postChat(qSafety);
            assert.strictEqual(sr.source, 'safety_guard', `Must deterministically trigger safety_guard: ${qSafety}`);
            assert.strictEqual(sr.recommendVideos, false);
            assert(/formulation/i.test(sr.advice) && /application date/i.test(sr.advice) && /CIBRC/i.test(sr.advice));
        }

        // General PPE question must NOT hit clarification and must NOT inherit Tomato
        const sPpe = await postChat('What safety gear should I wear while spraying pesticide?', [
            { role: 'user', content: 'Give me tomato advice' },
            { role: 'user', content: 'Can I harvest tomorrow after spraying pesticide today?' }
        ]);
        assert.strictEqual(sPpe.source, 'safety_guard');
        assert.strictEqual(sPpe.activeCrop, null, 'General PPE must not inherit Tomato');
        assert(/gloves/i.test(sPpe.advice) && /mask|respirator/i.test(sPpe.advice));

        // Rejects zero-PHI neem/biological claim in LLM output
        const neemClaimReplaced = aiRouter.applyChemicalSafetyGuard(
            'Neem oil spray has zero waiting period and you can harvest immediately today.',
            'en',
            'When can I harvest tomatoes?',
            null
        );
        assert(/CIBRC/i.test(neemClaimReplaced) && !/zero waiting period.*harvest immediately/i.test(neemClaimReplaced));

        // Telugu PHI & Telugu general crop check
        const tePhi = await postChat('పిచికారీ తర్వాత ఎన్ని రోజుల తర్వాత కోయాలి?', [], 'te');
        assert.strictEqual(tePhi.source, 'safety_guard');
        assert(/CIBRC/.test(tePhi.advice) && /KVK/.test(tePhi.advice));
        const teCrop = await postChat('టమోటా పంటకు ఎరువులు చెప్పండి', [], 'te');
        assert.strictEqual(teCrop.source, 'ai');
        assert.strictEqual(teCrop.activeCrop?.id, 'tomato');
        passed.push('chemical_safety_tests_9_to_14');

        // TESTS 15-20: YouTube Recommendations
        const ytTom = await postYt('Tomato leaf curl disease management', 'Tomato');
        assert.strictEqual(ytTom.videos.length, 1, 'Duplicate & #shorts must be filtered leaving 1 unique valid Tomato video');
        assert.strictEqual(ytTom.videos[0].videoId, 't1');

        const ytDf = await postYt('Tell me about dragon fruit cultivation', 'Dragon Fruit');
        assert(ytDf.videos.every(v => !/tomato/i.test(v.title)), 'Dragonfruit YouTube results must never contain Tomato videos');
        assert.strictEqual(ytDf.videos[0].videoId, 'df1');

        const ytPpe = await postYt('What safety gear should I wear while spraying pesticide?', 'Tomato');
        assert(ytPpe.videos.every(v => !/tomato/i.test(v.title)), 'General pesticide PPE query must ignore stale Tomato cropHint');
        assert.strictEqual(ytPpe.videos[0].videoId, 'ppe1');

        const ytPhiSkip = await postYt('How many days should I wait after spraying?', 'Tomato');
        assert.strictEqual(ytPhiSkip.skipped, true);
        assert.strictEqual(ytPhiSkip.videos.length, 0);

        const ytMandiSkip = await postYt('What is today tomato mandi price?', 'Tomato');
        assert.strictEqual(ytMandiSkip.skipped, true);
        assert.strictEqual(ytMandiSkip.videos.length, 0);

        const ytEmpty = await postYt('Guava pruning techniques', '');
        assert.strictEqual(ytEmpty.available, true);
        assert.strictEqual(ytEmpty.videos.length, 0);
        passed.push('youtube_tests_15_to_20');

        // TESTS 21-25: Frontend chatbotAssistant.js real DOM + fetch payload + chip + persisted history
        const chatbotCode = fs.readFileSync(path.join(ROOT, 'frontend/assets/js/chatbotAssistant.js'), 'utf8');
        const { windowMock, documentMock, chatInput, quickPrompts, lsStore, fetchCalls } = createMockChatDomAndWindow(
            { id: 'farmer-chennai', name: 'Chennai Farmer', city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', preferred_language: 'en' },
            tokenChennai
        );

        // Pre-seed legacy persisted history (Tomato then Dragonfruit) WITHOUT _crop key
        lsStore.set('kv_chat_history_farmer-chennai', JSON.stringify([
            { role: 'user', content: 'How can I improve tomato plant growth?', lang: 'en' },
            { role: 'assistant', content: 'Tomato tips', lang: 'en', ytVideos: [{ title: 'Old YT video' }] },
            { role: 'user', content: 'Tell me about dragon fruit cultivation.', lang: 'en' },
            { role: 'assistant', content: 'Dragonfruit tips', lang: 'en', source: 'ai', degraded: false, ytVideos: [{ title: 'Dragon YT' }] }
        ]));

        windowMock.fetch = async (url, init = {}) => {
            const parsedBody = JSON.parse(init.body || '{}');
            fetchCalls.push({ url, body: parsedBody });
            if (url.includes('/ai-advisory/chat')) {
                const r = await localHttp.post(`${base}/api/ai-advisory/chat`, parsedBody, { headers: { Authorization: init.headers.Authorization } });
                return { ok: true, status: 200, json: async () => r.data };
            }
            if (url.includes('/ai-advisory/youtube-recommendations')) {
                const r = await localHttp.post(`${base}/api/ai-advisory/youtube-recommendations`, parsedBody, { headers: { Authorization: init.headers.Authorization } });
                return { ok: true, status: 200, json: async () => r.data };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };

        const ctx = vm.createContext({
            window: windowMock,
            document: documentMock,
            localStorage: windowMock.localStorage,
            sessionStorage: windowMock.sessionStorage,
            fetch: windowMock.fetch,
            AbortController,
            setTimeout,
            clearTimeout,
            console
        });
        vm.runInContext(chatbotCode, ctx);
        windowMock.KrishiChatbotAssistant.init();

        // Test 25: Persisted [Tomato -> Dragonfruit] did NOT resurrect Tomato chips!
        const initChipTexts = quickPrompts.children.map(c => c.textContent.trim());
        assert(initChipTexts.every(c => !/tomato/i.test(c)), `Persisted old Dragonfruit conversation must not show Tomato chips on init: ${initChipTexts}`);

        // Turn 1: Ask Onion cultivation -> verifies chips switch to Onion & no duplicate message / no ytVideos in history
        chatInput.value = 'What fertilizer should I apply to it?';
        await windowMock.KrishiChatbotAssistant.sendMessage();
        await new Promise(r => setTimeout(r, 80));

        chatInput.value = 'Tell me about onion cultivation.';
        await windowMock.KrishiChatbotAssistant.sendMessage();
        await new Promise(r => setTimeout(r, 80));

        chatInput.value = 'What fertilizer should I apply to it?';
        await windowMock.KrishiChatbotAssistant.sendMessage();
        await new Promise(r => setTimeout(r, 80));

        const chatReqs = fetchCalls.filter(f => f.url.includes('/ai-advisory/chat'));
        const ytReqs = fetchCalls.filter(f => f.url.includes('/ai-advisory/youtube-recommendations'));
        for (const cr of chatReqs) {
            const hist = cr.body.history || [];
            // Test 21: Last history item never duplicates current message
            if (hist.length > 0) {
                assert.notStrictEqual(hist[hist.length - 1].content, cr.body.message, 'Outgoing history must not duplicate current user message');
            }
            // Test 22: Zero ytVideos or presentation metadata in outgoing history
            for (const item of hist) {
                assert.strictEqual(item.ytVideos, undefined, 'ytVideos must never be sent in /chat history');
                assert.strictEqual(item.source, undefined, 'source must never be sent in /chat history');
                assert.strictEqual(item.degraded, undefined, 'degraded must never be sent in /chat history');
            }
        }
        // Test 23 & 24: Chronological order + updated chips after Onion
        const lastChips = quickPrompts.children.map(c => c.textContent.trim());
        assert(lastChips.some(c => /onion/i.test(c)), `Chips must update to Onion, got: ${lastChips}`);
        assert(ytReqs.every(yr => !/tomato/i.test(yr.body.cropHint || '')), 'YouTube cropHint must never carry stale Tomato text');
        passed.push('frontend_history_chips_and_payload_tests_21_to_25');

        // TESTS 26-30: Location, Weather & Cache Isolation
        const chennaiLoc = aiRouter.resolveFarmerLocationContext('', await Farmer.findById('farmer-chennai'));
        const polaLoc = aiRouter.resolveFarmerLocationContext('', await Farmer.findById('farmer-pola'));
        assert.strictEqual(chennaiLoc.stateHint, 'Tamil Nadu');
        assert.strictEqual(chennaiLoc.districtHint, 'Chennai');
        assert.strictEqual(polaLoc.stateHint, 'Karnataka');
        assert.strictEqual(polaLoc.districtHint, 'Bengaluru North');
        assert(polaLoc.locationLabel.includes('Polanahalli'), 'Polanahalli location must remain preserved');

        const dashSrc = fs.readFileSync(path.join(ROOT, 'frontend/dashboard.html'), 'utf8');
        const mktSrc = fs.readFileSync(path.join(ROOT, 'frontend/marketplace.html'), 'utf8');
        const footerSrc = fs.readFileSync(path.join(ROOT, 'frontend/assets/js/footer.js'), 'utf8');
        const swSrc = fs.readFileSync(path.join(ROOT, 'frontend/sw.js'), 'utf8');
        assert(dashSrc.includes('if (!promptUser && hasVerifiedProfile)'), 'Background GPS must not overwrite verified dashboard profile');
        assert(dashSrc.includes('krishi_hero_weather_cache_${wxScopeId}'), 'Hero weather cache must be scoped by farmer ID');
        assert(dashSrc.includes('if (waitingForProfileCoords && !force)'), 'Dashboard must avoid fetching fallback Bengaluru weather before verified profile coordinates sync');
        assert(dashSrc.includes('let telemetryInFlight = null;') && dashSrc.includes('telemetryActive = Boolean(lastWeatherData || telemetryInFlight)'), 'Dashboard must support in-flight telemetry deduplication without breaking profile sync');
        assert(dashSrc.includes('if (movedKm > 2 || prevCity !== currentCity || !telemetryActive)'), 'Profile sync must refresh weather telemetry when location changes or telemetry is inactive');
        assert(mktSrc.includes('if (!hasVerifiedProfileLoc && navigator.geolocation)'), 'Marketplace must not silently overwrite verified profile location');
        assert(dashSrc.includes('chatbotAssistant.js?v=20261229-chat3') && footerSrc.includes('chatbotAssistant.js?v=20261229-chat3'));
        assert(swSrc.includes("KV_STATIC_CACHE = 'krishi-vaani-shell-v4'"));

        // Functional behavioral check of dashboard.html telemetry deduplication + krishi:farmerProfileSynced handler
        {
            const startMark = '        let telemetryInFlight = null;';
            const endMark = '        window.refreshAgriculturalTelemetry = refreshAgriculturalTelemetry;';
            const syncStartMark = "        window.addEventListener('krishi:farmerProfileSynced', (e) => {";
            const syncEndMark = '            window.kvChatContext = window.getKvChatContext();\n        });';
            const telemetryBlock = dashSrc.slice(dashSrc.indexOf(startMark), dashSrc.indexOf(endMark) + endMark.length);
            const syncBlock = dashSrc.slice(dashSrc.indexOf(syncStartMark), dashSrc.indexOf(syncEndMark) + syncEndMark.length);
            assert(telemetryBlock.length > 200 && syncBlock.length > 200, 'Extracted real telemetry & profile-sync handlers from dashboard.html');

            const telemetryFetchUrls = [];
            const locUiUpdates = [];
            const eventMap = {};
            const sandbox = {
                console,
                Promise,
                Date,
                Math,
                Number,
                String,
                Boolean,
                JSON,
                isNaN,
                encodeURIComponent,
                localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
                document: { getElementById: () => null },
                window: {
                    addEventListener(ev, fn) { (eventMap[ev] = eventMap[ev] || []).push(fn); },
                    dispatchEvent(ev) { (eventMap[ev.type] || []).forEach(fn => fn(ev)); },
                    getScopedFarmerGpsLocation: () => ({}),
                    getKvChatContext: () => ({})
                },
                CustomEvent: function (type, init) { return { type, detail: init?.detail }; },
                API_BASE_URL: '/api',
                farmer: { id: 'farmer-sync-test', name: 'Sync Farmer', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', latitude: 12.9716, longitude: 77.5946 },
                currentLat: 12.9716,
                currentLon: 77.5946,
                currentCity: 'Bengaluru',
                currentDistrict: 'Bengaluru Urban',
                currentState: 'Karnataka',
                currentAccuracy: 20,
                hasExplicitChatLocation: true,
                lastWeatherData: null,
                lastForecastData: null,
                getAppLanguage: () => 'en',
                hasVerifiedFarmerCoords: () => true,
                getCoordsDistanceKm: (aLat, aLon, bLat, bLon) => Math.hypot((bLat - aLat) * 111, (bLon - aLon) * 111),
                renderAdvisoryCardsFromPayload() {},
                renderCurrentWeatherBox() {},
                renderForecastBox() {},
                updateLocationUI(c, s, d, la, lo) { locUiUpdates.push({ c, s, d, la, lo }); },
                showAvatar() {},
                t: (k) => k,
                fetch: async (url) => {
                    telemetryFetchUrls.push(url);
                    await new Promise(r => setTimeout(r, 25));
                    if (url.includes('/weather/current')) return { ok: true, status: 200, json: async () => ({ main: { temp: 27, feels_like: 28, humidity: 60, pressure: 1012 }, weather: [{ description: 'clear sky', icon: '01d' }] }) };
                    if (url.includes('/weather/forecast')) return { ok: true, status: 200, json: async () => ({ list: [{ dt_txt: '2026-12-30 12:00:00', main: { temp: 27 }, weather: [{ main: 'Clear', icon: '01d' }] }] }) };
                    return { ok: false, status: 404, json: async () => ({}) };
                },
                apiFetch: async (url) => {
                    telemetryFetchUrls.push(url);
                    await new Promise(r => setTimeout(r, 25));
                    return { ok: true, status: 200, json: async () => ({ success: true, location: { district: sandbox.currentDistrict }, cards: { en: {} } }) };
                }
            };
            sandbox.window.window = sandbox.window;
            vm.runInNewContext(`${telemetryBlock}\n${syncBlock}`, sandbox);

            // 1. Trigger initial telemetry load and immediate same-location profile sync -> must deduplicate to 1x each
            const initialP = sandbox.window.refreshAgriculturalTelemetry(false);
            sandbox.window.dispatchEvent({
                type: 'krishi:farmerProfileSynced',
                detail: { farmer: { id: 'farmer-sync-test', name: 'Sync Farmer', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', latitude: 12.9716, longitude: 77.5946 } }
            });
            await initialP;
            assert.strictEqual(telemetryFetchUrls.length, 3, `Same-location in-flight profile sync must NOT duplicate telemetry requests (got ${telemetryFetchUrls.length}: ${telemetryFetchUrls.join(', ')})`);

            // 2. Now trigger profile sync with a genuinely different location (>2 km away) -> MUST refresh telemetry with new coords
            telemetryFetchUrls.length = 0;
            sandbox.window.dispatchEvent({
                type: 'krishi:farmerProfileSynced',
                detail: { farmer: { id: 'farmer-sync-test', name: 'Sync Farmer', city: 'Polanahalli', district: 'Bengaluru North', state: 'Karnataka', latitude: 13.19, longitude: 77.61 } }
            });
            await new Promise(r => setTimeout(r, 60));
            assert.strictEqual(telemetryFetchUrls.length, 3, `Moved-location profile sync must refresh all 3 telemetry endpoints (got ${telemetryFetchUrls.length})`);
            assert(telemetryFetchUrls.every(u => u.includes('lat=13.19')), `Moved-location telemetry must use updated Polanahalli coordinates: ${telemetryFetchUrls.join(', ')}`);
            assert(locUiUpdates.some(u => u.c === 'Polanahalli'), 'Profile sync with moved location must update location UI');
        }
        passed.push('location_weather_and_cache_tests_26_to_30');

        console.log('PASS [CHATBOT_PHASE2_STABILIZATION]', JSON.stringify({ totalGroups: passed.length, passed }, null, 2));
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
    console.error('CHATBOT PHASE 2 STABILIZATION TEST FAILED:', err);
    process.exit(1);
});
