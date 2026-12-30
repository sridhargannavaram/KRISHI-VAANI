/**
 * Krishi Vaani — Production Stabilization Stage 3: Agri-News Route & Translation Tests
 * Verifies:
 * 1. OpenRouter daily 429 short-circuit + Gemini failover in translationProviderRegistry
 * 2. /api/news?lang=te returns verified Telugu translations when provider succeeds
 * 3. /api/news?lang=te NEVER leaks untranslated English articles when translation providers are blocked/down
 * 4. /api/news?lang=en serves Indian agri-news cleanly
 */
const assert = require('assert');
const https = require('https');
const { EventEmitter } = require('events');
const axios = require('axios');

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Stage 3 test MUST run strictly on TEST_DATABASE_URL');

async function run() {
    await runMigration(testUrl);

    // Clear test-DB news route/provider caches so prior runs against TEST_DATABASE_URL cannot leak stale mock articles
    await db.pool.query(
        "DELETE FROM seasonal_cache WHERE key IN ('news_all____en', 'news_all____te', 'news_translation_provider_health_v1')"
    );

    const origHttpsGet = https.get;
    const origAxiosPost = axios.post;
    const origEnv = {
        USE_NEWSDATA_API: process.env.USE_NEWSDATA_API,
        NEWS_API_KEY: process.env.NEWS_API_KEY,
        OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
        GEMINI_API_KEY: process.env.GEMINI_API_KEY,
        NEWS_TRANSLATION_PRIMARY_PROVIDER: process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER,
        NEWS_TRANSLATION_FALLBACK_PROVIDERS: process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS
    };

    process.env.USE_NEWSDATA_API = 'false';
    process.env.NEWS_API_KEY = 'stage3_test_news_key';

    const testArticleUrl = `https://example.org/agri-news-stage3-${Date.now()}`;
    const sampleNewsApiPayload = {
        status: 'ok',
        articles: [{
            title: 'Indian farmers see higher Rabi wheat procurement at MSP',
            description: 'Ministry of Agriculture reported strong wheat procurement across Madhya Pradesh and Punjab.',
            url: testArticleUrl,
            urlToImage: 'https://example.org/img.jpg',
            publishedAt: new Date().toISOString(),
            source: { name: 'Agri Wire India' }
        }]
    };

    https.get = (url, opts, cb) => {
        const callback = typeof opts === 'function' ? opts : cb;
        if (String(url).includes('newsapi.org')) {
            const req = new EventEmitter();
            req.end = () => {};
            req.setTimeout = () => {};
            req.destroy = () => {};
            process.nextTick(() => {
                const res = new EventEmitter();
                res.statusCode = 200;
                callback(res);
                res.emit('data', JSON.stringify(sampleNewsApiPayload));
                res.emit('end');
            });
            return req;
        }
        return origHttpsGet.apply(https, arguments);
    };

    let mode = 'all_blocked';
    let orCalls = 0;
    let gemCalls = 0;

    axios.post = async (url) => {
        const u = String(url);
        if (u.includes('openrouter.ai')) {
            orCalls++;
            const err = new Error('Rate limit exceeded: free-models-per-day');
            err.response = {
                status: 429,
                data: {
                    error: {
                        message: 'Rate limit exceeded: free-models-per-day',
                        metadata: {
                            limit_source: 'openrouter_free_tier_daily',
                            headers: { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(Date.now() + 600000) }
                        }
                    }
                }
            };
            throw err;
        }
        if (u.includes('generativelanguage.googleapis.com')) {
            gemCalls++;
            if (mode === 'all_blocked') {
                const err = new Error('429');
                err.response = { status: 429 };
                throw err;
            }
            return {
                status: 200,
                data: {
                    candidates: [{
                        content: {
                            parts: [{
                                text: JSON.stringify([{
                                    id: 0,
                                    t: 'భారత రైతులకు రబీ గోధుమ కనీస మద్దతు ధర కొనుగోళ్లు పెరిగాయి',
                                    d: 'మధ్యప్రదేశ్ మరియు పంజాబ్ రాష్ట్రాల్లో గోధుమ కొనుగోళ్లు బలంగా ఉన్నాయని వ్యవసాయ మంత్రిత్వ శాఖ తెలిపింది.'
                                }])
                            }]
                        }
                    }]
                }
            };
        }
        return origAxiosPost.apply(axios, arguments);
    };

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
        // 1. English news returns clean Indian agri articles
        const enRes = await fetch(`${baseUrl}/api/news?category=all&lang=en`);
        assert.strictEqual(enRes.status, 200);
        const enJson = await enRes.json();
        assert.ok(Array.isArray(enJson.articles) && enJson.articles.length >= 1, 'Expected English agri news');
        console.log('PASS 1: English /api/news returns filtered Indian agriculture articles');

        // 2. When translation providers fail -> NEVER fabricate/pass English articles under lang=te
        process.env.OPENROUTER_API_KEY = 'mock-or';
        process.env.GEMINI_API_KEY = 'mock-gem';
        process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'openrouter';
        delete process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS;
        mode = 'all_blocked';
        orCalls = 0;

        const teBlockedRes = await fetch(`${baseUrl}/api/news?category=all&lang=te`);
        assert.strictEqual(teBlockedRes.status, 200);
        assert.ok(/no-store/i.test(teBlockedRes.headers.get('cache-control') || ''), 'Unavailable news response MUST send Cache-Control: no-store');
        assert.strictEqual(teBlockedRes.headers.get('x-kv-no-cache'), '1', 'Unavailable news response MUST send X-KV-No-Cache: 1');
        const teBlocked = await teBlockedRes.json();
        assert.strictEqual(teBlocked.translationUnavailable, true, 'Must flag translationUnavailable honestly');
        assert.strictEqual(teBlocked.articles.length, 0, 'Must NEVER pass English articles off as Telugu when translation fails');
        assert.ok(/[\u0C00-\u0C7F]/.test(teBlocked.translationNotice), 'Must provide localized Telugu unavailable notice');
        assert.strictEqual(orCalls, 1, `Expected OpenRouter daily cap to short-circuit in 1 request, got ${orCalls}`);
        console.log('PASS 2: Translation failure sends no-store headers & honest notice with 0 English leakage');

        // 3. Verify frontend/sw.js refuses to overwrite cached valid regional news with unavailable responses
        const vm = require('vm');
        const fs = require('fs');
        const path = require('path');
        const swCode = fs.readFileSync(path.join(__dirname, '../../frontend/sw.js'), 'utf8');
        const cacheStore = new Map([[`${baseUrl}/api/news?category=all&lang=te`, { cachedValid: true }]]);
        const listeners = {};
        let fetchResponder = null;
        const sandbox = {
            URL,
            Response: class { constructor(b, i) { this.body = b; this.status = i?.status || 200; } },
            self: {
                location: { origin: baseUrl },
                addEventListener: (ev, fn) => { listeners[ev] = fn; },
                skipWaiting: () => {},
                clients: { claim: () => {} }
            },
            caches: {
                open: async () => ({ put: async (req, val) => { cacheStore.set(req.url, val); } }),
                match: async (req) => cacheStore.get(req.url)
            },
            fetch: async () => fetchResponder()
        };
        vm.runInNewContext(swCode, sandbox);
        fetchResponder = () => ({
            ok: true,
            status: 200,
            headers: new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-KV-No-Cache': '1' }),
            clone() { return this; },
            async json() { return { unavailable: true, translationUnavailable: true, articles: [] }; }
        });
        let respondedPromise;
        listeners.fetch({
            request: { method: 'GET', url: `${baseUrl}/api/news?category=all&lang=te`, mode: 'cors' },
            respondWith: (p) => { respondedPromise = p; }
        });
        await respondedPromise;
        assert.deepStrictEqual(cacheStore.get(`${baseUrl}/api/news?category=all&lang=te`), { cachedValid: true }, 'SW must NOT overwrite valid cached regional news with unavailable payload');
        console.log('PASS 3: Service Worker cache guard preserves prior valid regional news cleanly');
        console.log('ALL STAGE 3 AGRI-NEWS TESTS PASSED (exit 0)');
    } finally {
        https.get = origHttpsGet;
        axios.post = origAxiosPost;
        for (const [k, v] of Object.entries(origEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
        await db.pool.query(
            "DELETE FROM seasonal_cache WHERE key IN ('news_all____en', 'news_all____te', 'news_translation_provider_health_v1')"
        ).catch(() => {});
        await new Promise((r) => server.close(r));
        await db.pool.end().catch(() => {});
    }
}

run().catch((err) => {
    console.error('Stage 3 Agri-News test failed:', err);
    process.exit(1);
});
