/**
 * Krishi Vaani — Production Stabilization Stage 2 Verification Tests
 * Verifies security guards, rate limiters, limit clamping, duplicate DOM cleanup,
 * alert-guard location listener crash fix, admin mobile table visibility, and register state field.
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

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Stage 2 test MUST run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

async function run() {
    await runMigration(testUrl);

    const phone = `+91006${Date.now().toString().slice(-7)}2`;
    const phoneB = `+91006${Date.now().toString().slice(-7)}3`;
    const farmer = (await db.query(
        `INSERT INTO farmers (name, phone, password, city, state, district, preferred_language)
         VALUES ($1, $2, 'fake_hash', 'Mysuru', 'Karnataka', 'Mysuru', 'en')
         RETURNING id, name, phone, city, state, district`,
        [`SecTestA_${RUN_ID}`, phone]
    )).rows[0];
    const farmerB = (await db.query(
        `INSERT INTO farmers (name, phone, password, city, state, district, preferred_language)
         VALUES ($1, $2, 'fake_hash', 'Mandya', 'Karnataka', 'Mandya', 'en')
         RETURNING id, name, phone, city, state, district`,
        [`SecTestB_${RUN_ID}`, phoneB]
    )).rows[0];
    const token = jwt.sign({ id: farmer.id, name: farmer.name, phone: farmer.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });
    const tokenB = jwt.sign({ id: farmerB.id, name: farmerB.name, phone: farmerB.phone }, process.env.JWT_SECRET, { expiresIn: '2h' });

    const origNodeEnv = process.env.NODE_ENV;
    const origCronSecret = process.env.CRON_SECRET;

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    let browser = null;

    try {
        // 1. Notifications: /test-weather-alert and /test-mandi-alert both enforce requireFarmerAuth, farmerActionLimiter, and 403 in production
        process.env.NODE_ENV = 'production';
        const prodWeather = await fetch(`${baseUrl}/api/notifications/test-weather-alert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ templateKey: 'WEATHER_RAIN' })
        });
        assert.strictEqual(prodWeather.status, 403, '/test-weather-alert must return 403 when NODE_ENV=production');

        const unauthMandi = await fetch(`${baseUrl}/api/notifications/test-mandi-alert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ crop: 'Tomato' })
        });
        assert.strictEqual(unauthMandi.status, 401, '/test-mandi-alert must enforce requireFarmerAuth');

        const prodMandi = await fetch(`${baseUrl}/api/notifications/test-mandi-alert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ crop: 'Tomato', mandi: 'Mysuru APMC', price: 2400, change: 12 })
        });
        assert.strictEqual(prodMandi.status, 403, '/test-mandi-alert must return 403 when NODE_ENV=production');
        assert.ok(prodMandi.headers.get('ratelimit-limit'), '/test-mandi-alert must apply farmerActionLimiter');

        // Verify local/test environment still allows authenticated /test-mandi-alert safely
        process.env.NODE_ENV = 'test';
        const testMandi = await fetch(`${baseUrl}/api/notifications/test-mandi-alert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ crop: 'Tomato', mandi: 'Mysuru APMC', price: 2400, change: 12 })
        });
        assert.strictEqual(testMandi.status, 200, 'Authenticated /test-mandi-alert must work in test/local environment');
        assert.ok(testMandi.headers.get('ratelimit-limit'), '/test-mandi-alert must apply farmerActionLimiter in test/local');
        process.env.NODE_ENV = 'production';

        // 2. weather /check-alerts must reject ?secret= query parameter
        process.env.CRON_SECRET = 'stage2_test_cron_secret_123456';
        const querySecretAttempt = await fetch(`${baseUrl}/api/weather/check-alerts?secret=stage2_test_cron_secret_123456`);
        assert.strictEqual(querySecretAttempt.status, 401, 'GET /api/weather/check-alerts?secret=... must return 401');

        const wrongHeaderAttempt = await fetch(`${baseUrl}/api/weather/check-alerts`, {
            headers: { 'x-cron-secret': 'wrong_secret' }
        });
        assert.strictEqual(wrongHeaderAttempt.status, 401, 'Wrong x-cron-secret must return 401');

        // 3. cropAlerts /analyze & /check-instant run optionalFarmerAuth BEFORE analyzeLimiter (per-farmer buckets)
        const fA1 = await fetch(`${baseUrl}/api/crop-alerts/analyze?crop=rice&lat=12.9716&lon=77.5946`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const fA2 = await fetch(`${baseUrl}/api/crop-alerts/check-instant?crop=tomato&lat=12.9716&lon=77.5946`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const fB1 = await fetch(`${baseUrl}/api/crop-alerts/analyze?crop=rice&lat=12.9716&lon=77.5946`, {
            headers: { Authorization: `Bearer ${tokenB}` }
        });
        assert.ok(fA1.headers.get('ratelimit-limit'), '/api/crop-alerts/analyze must apply rateLimit headers');
        const remA1 = Number(fA1.headers.get('ratelimit-remaining'));
        const remA2 = Number(fA2.headers.get('ratelimit-remaining'));
        const remB1 = Number(fB1.headers.get('ratelimit-remaining'));
        assert.strictEqual(remA2, remA1 - 1, 'Farmer A remaining count should decrement per request');
        assert.strictEqual(remB1, Number(fB1.headers.get('ratelimit-limit')) - 1, 'Farmer B on same IP must have an independent bucket from Farmer A');

        // Verify source code checks (admin limit clamping + constant-time cron check)
        const weatherSrc = fs.readFileSync(path.join(__dirname, '../routes/weather.js'), 'utf8');
        assert.ok(weatherSrc.includes('timingSafeEqual') && !weatherSrc.includes('req.query.secret'), 'weather.js must use timingSafeEqual and forbid req.query.secret');
        const adminSrc = fs.readFileSync(path.join(__dirname, '../routes/admin.js'), 'utf8');
        assert.strictEqual((adminSrc.match(/Math\.min\(Math\.max\(parseInt\(req\.query\.limit/g) || []).length, 5, 'All 5 admin limit queries must be bounded');
        console.log('PASS 1: Backend security guards, timingSafeEqual cron check, rate limiter & limit clamping verified');

        // 4. Headless Chrome Frontend Security & Defect Checks
        process.env.NODE_ENV = 'development';
        browser = await puppeteer.launch({
            executablePath: CHROME_PATH,
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });

        // 4A. dashboard.html single #cropDetailsModal + static port API_BASE_URL resolution
        const dashPage = await browser.newPage();
        await dashPage.setRequestInterception(true);
        dashPage.on('request', (req) => {
            if (req.url().includes('/api/weather')) {
                return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ main: { temp: 29, humidity: 60 }, weather: [{ main: 'Clear' }], wind: { speed: 2 } }) });
            }
            req.continue();
        });
        await dashPage.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
        await dashPage.evaluate((tok, f) => {
            localStorage.setItem('token', tok);
            localStorage.setItem('farmer', JSON.stringify(f));
            localStorage.setItem('krishiLang', 'en');
        }, token, farmer);
        await dashPage.goto(`${baseUrl}/dashboard.html`, { waitUntil: 'domcontentloaded' });
        const domCheck = await dashPage.evaluate(() => ({
            modalCount: document.querySelectorAll('#cropDetailsModal').length,
            titleCount: document.querySelectorAll('#cropModalTitle').length,
            imgCount: document.querySelectorAll('#cropModalImg').length
        }));
        assert.strictEqual(domCheck.modalCount, 1, 'dashboard.html must contain exactly 1 #cropDetailsModal');
        assert.strictEqual(domCheck.titleCount, 1, 'dashboard.html must contain exactly 1 #cropModalTitle');
        assert.strictEqual(domCheck.imgCount, 1, 'dashboard.html must contain exactly 1 #cropModalImg');
        await dashPage.close();

        // 4B. alert-guard.html legacy location change must NOT throw TypeError
        const agPage = await browser.newPage();
        const agErrors = [];
        agPage.on('pageerror', (err) => agErrors.push(err.message));
        await agPage.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
        await agPage.evaluate((tok, f) => {
            localStorage.setItem('token', tok);
            localStorage.setItem('farmer', JSON.stringify(f));
        }, token, farmer);
        await agPage.goto(`${baseUrl}/alert-guard.html?legacy=1`, { waitUntil: 'domcontentloaded' });
        await agPage.evaluate(() => {
            window.dispatchEvent(new CustomEvent('krishi:locationUpdated', { detail: { city: 'Hubballi' } }));
        });
        assert.strictEqual(agErrors.length, 0, `alert-guard.html legacy location listener crashed: ${agErrors.join('; ')}`);
        await agPage.close();

        // 4C. admin-dashboard.html @390px mobile retains non-farmer tables
        const adminPage = await browser.newPage();
        await adminPage.setViewport({ width: 390, height: 844 });
        await adminPage.goto(`${baseUrl}/login.html`, { waitUntil: 'domcontentloaded' });
        await adminPage.evaluate(() => {
            localStorage.setItem('admin_token', 'fake_preview_token');
            localStorage.setItem('admin_user', JSON.stringify({ name: 'Audit Admin', role: 'SUPER_ADMIN' }));
        });
        await adminPage.setRequestInterception(true);
        adminPage.on('request', (req) => {
            if (req.url().includes('/api/admin/')) {
                return req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, stats: {}, users: [], listings: [], alerts: [], recentPrices: [], syncLogs: [], logs: [], requests: [] }) });
            }
            req.continue();
        });
        await adminPage.goto(`${baseUrl}/admin-dashboard.html`, { waitUntil: 'domcontentloaded' });
        const tableCheck = await adminPage.evaluate(() => {
            const farmerWrap = document.querySelector('#panel-farmers .data-table-wrap');
            const otherWrap = document.querySelector('#panel-alerts .data-table-wrap') || document.querySelector('#panel-overview .data-table-wrap');
            return {
                farmerTableHiddenOnMobile: farmerWrap ? getComputedStyle(farmerWrap).display === 'none' : null,
                otherTableVisibleOnMobile: otherWrap ? getComputedStyle(otherWrap).display !== 'none' : null
            };
        });
        assert.strictEqual(tableCheck.farmerTableHiddenOnMobile, true, 'Farmers desktop table uses mobile cards on <=820px');
        assert.strictEqual(tableCheck.otherTableVisibleOnMobile, true, 'Other admin panel tables MUST remain visible on mobile');
        await adminPage.close();

        // 4D. register.html sends selected state (isolated browser context with clean storage so 4A/4B token cannot redirect)
        const regContext = await browser.createBrowserContext();
        const regPage = await regContext.newPage();
        try {
            let capturedRegBody = null;
            await regPage.setRequestInterception(true);
            regPage.on('request', (req) => {
                if (req.url().includes('/api/auth/register') && req.method() === 'POST') {
                    capturedRegBody = JSON.parse(req.postData() || '{}');
                    return req.respond({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, token: 't', farmer: { id: 1 } }) });
                }
                req.continue();
            });
            await regPage.goto(`${baseUrl}/register.html`, { waitUntil: 'domcontentloaded' });
            await regPage.type('#name', 'Stage2 Test');
            await regPage.type('#phone', '9876543210');
            await regPage.type('#password', 'StrongPass123!');
            await regPage.select('#stateSelect', 'Karnataka');
            await regPage.type('#city', 'Mysuru');
            await regPage.click('#submitBtn');
            await new Promise((r) => setTimeout(r, 400));
            assert.ok(capturedRegBody && capturedRegBody.state === 'Karnataka', `register.html must include state in payload, got: ${JSON.stringify(capturedRegBody)}`);
        } finally {
            await regContext.close().catch(() => {});
        }

        console.log('PASS 2: Frontend Stage 2 DOM, crash, mobile admin table, and register state fixes verified');
        console.log('ALL STAGE 2 SECURITY & DEFECT FIX TESTS PASSED (exit 0)');
    } finally {
        process.env.NODE_ENV = origNodeEnv;
        if (origCronSecret === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = origCronSecret;
        if (browser) await browser.close().catch(() => {});
        await new Promise((r) => server.close(r));
        await db.query('DELETE FROM farmers WHERE id IN ($1, $2)', [farmer.id, farmerB.id]).catch(() => {});
        await db.pool.end().catch(() => {});
    }
}

run().catch((err) => {
    console.error('Stage 2 test failed:', err);
    process.exit(1);
});
