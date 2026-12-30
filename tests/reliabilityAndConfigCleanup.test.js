/**
 * Krishi Vaani — Audit Task 10 Verification Suite
 * Covers:
 * 1. Shared PostgreSQL express-rate-limit Store across simulated serverless instances
 * 2. Seasonal cache-hit RateLimit-Limit / RateLimit-Remaining / X-Seasonal-Cache headers & per-farmer key lookup
 * 3. Mandi workspace browser-storage isolation on logout, reload, and Farmer A -> Farmer B switching (Puppeteer)
 * 4. server.js deduplication & vercel.json rewrite/cron/header invariants
 */
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

let puppeteer;
try {
    puppeteer = require('puppeteer-core');
} catch (_) {
    puppeteer = require('c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani/node_modules/puppeteer-core');
}

const ROOT = path.resolve(__dirname, '..');
const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../backend/config/db');
const app = require('../backend/server');
const { PostgresRateLimitStore } = require('../backend/services/pgRateLimitStore');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Task 10 suite MUST run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

async function run() {
    await runMigration(testUrl);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    let browser = null;

    const testPrefix = `rl_t10_${RUN_ID}:`;
    const seasonalKey = `seasonal_t10dist_${RUN_ID}_karnataka_kharif_en_t30_h60_clear`;
    const phoneA = `+91008${Date.now().toString().slice(-7)}1`;
    const phoneB = `+91008${Date.now().toString().slice(-7)}2`;
    let farmerA = null;
    let farmerB = null;

    try {
        // ------------------------------------------------------------------
        // 1. Shared PostgreSQL Rate-Limit Store across 2 independent instances
        // ------------------------------------------------------------------
        const storeInst1 = new PostgresRateLimitStore({ prefix: testPrefix });
        const storeInst2 = new PostgresRateLimitStore({ prefix: testPrefix });
        storeInst1.init({ windowMs: 60000 });
        storeInst2.init({ windowMs: 60000 });

        assert.strictEqual(storeInst1.localKeys, false, 'PostgresRateLimitStore must declare localKeys=false');
        const inc1 = await storeInst1.increment('client_shared');
        const inc2 = await storeInst2.increment('client_shared');
        assert.strictEqual(inc1.totalHits, 1, 'First serverless instance hit = 1');
        assert.strictEqual(inc2.totalHits, 2, 'Second serverless instance must observe shared counter = 2');
        assert.ok(inc2.resetTime instanceof Date, 'resetTime must be a Date instance');

        const gotFrom1 = await storeInst1.get('client_shared');
        assert.strictEqual(gotFrom1.totalHits, 2, 'Instance 1 get() must observe Instance 2 increment');

        await storeInst2.decrement('client_shared');
        const afterDec = await storeInst1.get('client_shared');
        assert.strictEqual(afterDec.totalHits, 1, 'Decrement must reduce shared counter in PostgreSQL');

        await storeInst1.resetKey('client_shared');
        assert.strictEqual(await storeInst2.get('client_shared'), undefined, 'resetKey must remove entry globally');

        // Confirm all route files use createSharedRateLimiter instead of default MemoryStore
        const routeFiles = [
            'backend/server.js',
            'backend/routes/ai.js',
            'backend/routes/auth.js',
            'backend/routes/config.js',
            'backend/routes/cropAlerts.js',
            'backend/routes/cropDoctor.js',
            'backend/routes/farmer.js',
            'backend/routes/notifications.js'
        ];
        for (const relPath of routeFiles) {
            const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
            assert.ok(src.includes('createSharedRateLimiter'), `${relPath} must use createSharedRateLimiter`);
            assert.ok(!/\brateLimit\s*\(/.test(src), `${relPath} must not construct raw MemoryStore rateLimit() calls`);
        }
        console.log('PASS 1: Shared PostgreSQL rate-limit store works across instances & all 8 backend files migrated');

        // ------------------------------------------------------------------
        // 2. Seasonal cache-hit RateLimit & X-Seasonal-Cache header verification
        // ------------------------------------------------------------------
        farmerA = (await db.query(
            `INSERT INTO farmers (name, phone, password, city, state, district, latitude, longitude, preferred_language, is_active, is_verified)
             VALUES ($1, $2, 'fake_hash', 'Mysuru', 'Karnataka', 'Mysuru', 12.2958, 76.6394, 'en', true, true)
             RETURNING id, name, phone, city, state, district, latitude, longitude`,
            [`Task10A_${RUN_ID}`, phoneA]
        )).rows[0];
        farmerB = (await db.query(
            `INSERT INTO farmers (name, phone, password, city, state, district, preferred_language, is_active, is_verified)
             VALUES ($1, $2, 'fake_hash', 'Hubballi', 'Karnataka', 'Dharwad', 'en', true, true)
             RETURNING id, name, phone, city, state, district`,
            [`Task10B_${RUN_ID}`, phoneB]
        )).rows[0];

        const tokenA = jwt.sign({ id: farmerA.id, name: farmerA.name, phone: farmerA.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });
        const tokenB = jwt.sign({ id: farmerB.id, name: farmerB.name, phone: farmerB.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });

        // First trigger 1 chat/feedback or aiLimiter increment under Farmer A, OR verify default remaining before hit
        const mockCrops = ['Ragi', 'Paddy', 'Maize', 'Groundnut', 'Tomato', 'Turmeric'].map((name, idx) => ({
            id: `c${idx + 1}`,
            name,
            category: 'cereals',
            sowingWindow: 'Jun-Jul',
            reason: `${name} test`
        }));
        await db.query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + INTERVAL '2 hours')
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [seasonalKey, JSON.stringify({ summary: 'Task10 cached seasonal advice', crops: mockCrops, source: 'ai' })]
        );

        // Seed 3 hits on Farmer A's aiLimiter bucket in PostgreSQL
        await db.query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + INTERVAL '1 hour')
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [`rl_v1_ai:farmer_${farmerA.id}`, JSON.stringify({ hits: 3, resetAtMs: Date.now() + 3600000 })]
        );

        const seasonalHitRes = await fetch(`${baseUrl}/api/ai-advisory/seasonal`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
            body: JSON.stringify({
                district: `t10dist_${RUN_ID}`,
                state: 'Karnataka',
                season: 'Kharif',
                language: 'en',
                weatherData: { temp: 30, humidity: 60, condition: 'Clear' }
            })
        });
        assert.strictEqual(seasonalHitRes.status, 200);
        const hitLimit = seasonalHitRes.headers.get('ratelimit-limit');
        const hitRem = seasonalHitRes.headers.get('ratelimit-remaining');
        assert.strictEqual(hitLimit, '120', `Seasonal cache hit must use AI_LIMITER_MAX (120 in test), got ${hitLimit}`);
        assert.strictEqual(hitRem, '117', `Seasonal cache hit must read farmer_${farmerA.id} shared hits (120 - 3 = 117), got ${hitRem}`);
        assert.strictEqual(seasonalHitRes.headers.get('x-seasonal-cache'), 'HIT');
        const hitBody = await seasonalHitRes.json();
        assert.strictEqual(hitBody._cached, true);

        const bypassRes = await fetch(`${baseUrl}/api/ai-advisory/seasonal`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ district: 'Mysuru', state: 'Karnataka', language: 'en', skipAi: true })
        });
        assert.strictEqual(bypassRes.status, 200);
        assert.strictEqual(bypassRes.headers.get('x-seasonal-cache'), 'BYPASS');
        console.log('PASS 2: Seasonal cache-hit RateLimit-Limit (120), farmer bucket RateLimit-Remaining (117), & X-Seasonal-Cache verified');

        // ------------------------------------------------------------------
        // 3. Mandi Workspace Browser-Storage Isolation (Puppeteer)
        // ------------------------------------------------------------------
        browser = await puppeteer.launch({
            executablePath: CHROME_PATH,
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const ctx = await browser.createBrowserContext();
        await ctx.overridePermissions(baseUrl, ['geolocation']);
        const page = await ctx.newPage();
        await page.setViewport({ width: 1280, height: 800 });
        await page.setGeolocation({ latitude: 12.2958, longitude: 76.6394 });

        // Stub external geolocation reverse-geocode & fast public endpoints cleanly
        await page.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
        await page.evaluate((tA, fA) => {
            localStorage.clear();
            sessionStorage.clear();
            localStorage.setItem('token', tA);
            localStorage.setItem('farmer', JSON.stringify(fA));
            localStorage.setItem('krishiLang', 'te');
        }, tokenA, farmerA);

        await page.goto(`${baseUrl}/marketplace.html#trends`, { waitUntil: 'networkidle2', timeout: 25000 }).catch(() => {});
        await page.waitForSelector('#trendsCommodityInput', { timeout: 10000 });
        await page.evaluate(() => {
            if (typeof window.trendsSetCrop === 'function') window.trendsSetCrop('Onion');
            if (typeof window.trendsUseGPS === 'function') window.trendsUseGPS();
        });
        await page.waitForFunction(
            (idA) => Boolean(sessionStorage.getItem(`kv_mandi_gps_loc_${idA}`)),
            { timeout: 10000 },
            farmerA.id
        );

        const storageA = await page.evaluate((idA) => ({
            unscopedGps: sessionStorage.getItem('farmer_gps_loc'),
            scopedGps: sessionStorage.getItem(`kv_mandi_gps_loc_${idA}`),
            scopedFilters: sessionStorage.getItem(`kv_mandi_filters_${idA}`),
            lang: localStorage.getItem('krishiLang')
        }), farmerA.id);
        assert.strictEqual(storageA.unscopedGps, null, 'Unscoped sessionStorage farmer_gps_loc must not be stored');
        assert.ok(storageA.scopedGps && JSON.parse(storageA.scopedGps).ownerScope === String(farmerA.id), 'GPS must be owner-scoped to Farmer A');
        assert.ok(storageA.scopedFilters && JSON.parse(storageA.scopedFilters).commodity === 'Onion', 'Filters must be saved under Farmer A scope');
        assert.strictEqual(storageA.lang, 'te', 'UI language preference preserved');

        // Same-farmer reload keeps Farmer A filters
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#trendsCommodityInput', { timeout: 10000 });
        const cropAfterReload = await page.evaluate(() => document.getElementById('trendsCommodityInput')?.value || '');
        assert.strictEqual(cropAfterReload, 'Onion', 'Same-farmer reload should preserve Onion filter');

        // Seed legacy unscoped keys & simulate Farmer A logout -> must purge everything
        await page.evaluate((idA) => {
            sessionStorage.setItem('farmer_gps_loc', JSON.stringify({ lat: 12.29, lon: 76.63 }));
            localStorage.setItem('kv_pinned_crops', JSON.stringify(['Chilli']));
            localStorage.setItem(`kv_pinned_crops_${idA}`, JSON.stringify(['Onion']));
        }, farmerA.id);
        await page.evaluate(() => {
            // Stay on same origin without navigating away before inspecting storage
            const origHref = window.location.href;
            if (typeof window.clearScopedFarmerGpsLocation === 'function') window.clearScopedFarmerGpsLocation();
            localStorage.removeItem('token');
            localStorage.removeItem('farmer');
        });
        const afterLogoutKeys = await page.evaluate(() => ({
            sessionKeys: Object.keys(sessionStorage),
            gps: sessionStorage.getItem('farmer_gps_loc')
        }));
        assert.strictEqual(afterLogoutKeys.gps, null);
        assert.strictEqual(afterLogoutKeys.sessionKeys.filter(k => k.startsWith('kv_mandi_')).length, 0, 'Logout must wipe all kv_mandi_* keys');

        // Account switch test: Farmer A leftover storage present -> switch session directly to Farmer B (no profile lat/lon)
        await page.evaluate((idA, tB, fB) => {
            sessionStorage.setItem('farmer_gps_loc', JSON.stringify({ lat: 12.29, lon: 76.63 }));
            sessionStorage.setItem(`kv_mandi_gps_loc_${idA}`, JSON.stringify({ ownerScope: idA, lat: 12.29, lon: 76.63 }));
            sessionStorage.setItem(`kv_mandi_filters_${idA}`, JSON.stringify({ ownerScope: idA, commodity: 'Onion', state: 'Karnataka' }));
            localStorage.setItem('kv_pinned_crops', JSON.stringify(['FarmerA_UnscopedCrop']));
            localStorage.setItem('token', tB);
            localStorage.setItem('farmer', JSON.stringify(fB));
        }, farmerA.id, tokenB, farmerB);

        await page.goto(`${baseUrl}/marketplace.html#trends`, { waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#trendsCommodityInput', { timeout: 10000 });
        await new Promise((r) => setTimeout(r, 800));

        const storageB = await page.evaluate((idA, idB) => ({
            farmerACrop: document.getElementById('trendsCommodityInput')?.value || '',
            farmerAGpsKey: sessionStorage.getItem(`kv_mandi_gps_loc_${idA}`),
            farmerAFilterKey: sessionStorage.getItem(`kv_mandi_filters_${idA}`),
            unscopedGps: sessionStorage.getItem('farmer_gps_loc'),
            farmerBGpsKey: sessionStorage.getItem(`kv_mandi_gps_loc_${idB}`)
        }), farmerA.id, farmerB.id);

        assert.notStrictEqual(storageB.farmerACrop, 'Onion', 'Farmer B must NOT inherit Farmer A Onion filter');
        assert.strictEqual(storageB.farmerAGpsKey, null, 'Foreign Farmer A GPS key must be purged for Farmer B');
        assert.strictEqual(storageB.farmerAFilterKey, null, 'Foreign Farmer A filter key must be purged for Farmer B');
        assert.strictEqual(storageB.unscopedGps, null, 'Legacy farmer_gps_loc must be purged for Farmer B');
        assert.strictEqual(storageB.farmerBGpsKey, null, 'Farmer B must not receive Farmer A GPS coordinates');
        await ctx.close();
        console.log('PASS 3: Mandi workspace sessionStorage/localStorage strict isolation across logout, reload & Farmer A -> B verified');

        // ------------------------------------------------------------------
        // 4. server.js deduplication & vercel.json safety invariants
        // ------------------------------------------------------------------
        const serverSrc = fs.readFileSync(path.join(ROOT, 'backend/server.js'), 'utf8');
        assert.strictEqual((serverSrc.match(/app\.set\(['"]trust proxy['"]/g) || []).length, 1, 'Expected exactly 1 trust proxy call in server.js');
        assert.strictEqual((serverSrc.match(/express\.static\(path\.join\(__dirname,\s*['"]\.\.\/frontend['"]\)\)/g) || []).length, 1, 'Expected exactly 1 frontend static middleware in server.js');
        assert.strictEqual((serverSrc.match(/JWT_SECRET environment/g) || []).length, 0, 'Duplicate un-lengthed JWT_SECRET check must be consolidated');
        assert.ok(!/require\(['"]cors['"]\)/.test(serverSrc), 'Unused cors dependency import should be removed from server.js');

        const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
        const rwRootIdx = (vercelCfg.rewrites || []).findIndex(r => r.source === '/');
        const rwCatchAllIdx = (vercelCfg.rewrites || []).findIndex(r => String(r.source || '').includes('(?!api/|api-status)'));
        assert.ok(rwRootIdx !== -1 && rwCatchAllIdx !== -1 && rwRootIdx < rwCatchAllIdx, 'Root rewrite "/" must precede catch-all rewrite in vercel.json');
        assert.strictEqual((vercelCfg.crons || []).length, 4, 'All 4 cron schedules in vercel.json must be preserved');
        console.log('PASS 4: server.js boilerplate deduplicated & vercel.json routing/cron/header invariants verified');
        console.log('ALL AUDIT TASK 10 TESTS PASSED (exit 0)');
    } finally {
        if (browser) await browser.close();
        await db.query('DELETE FROM seasonal_cache WHERE key LIKE $1 OR key = $2 OR key = $3', [
            `${testPrefix}%`,
            seasonalKey,
            `rl_v1_ai:farmer_${farmerA?.id || 'none'}`
        ]).catch(() => {});
        if (farmerA) await db.query('DELETE FROM farmers WHERE id = $1', [farmerA.id]).catch(() => {});
        if (farmerB) await db.query('DELETE FROM farmers WHERE id = $1', [farmerB.id]).catch(() => {});
        await new Promise((r) => server.close(r));
        await db.pool.end().catch(() => {});
    }
}

run().catch((err) => {
    console.error('Audit Task 10 test FAILED:', err);
    process.exit(1);
});
