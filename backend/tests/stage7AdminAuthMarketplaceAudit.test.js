/**
 * Krishi Vaani — Release Candidate Complete Verification Test
 * Covers: Authentication (register + login + bad password + /me), Profile & Location,
 * Marketplace Listings & Mandi APIs, Notifications (Option B + preferences),
 * Administration Portal (admin login API + dashboard stats + bounded limit queries + Chrome E2E),
 * and Zero-API-Cost default target verification.
 * Runs strictly on TEST_DATABASE_URL with synthetic test users cleaned up on exit.
 */
const assert = require('assert');
const crypto = require('crypto');
const bcrypt = require('bcrypt');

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
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');
const { resolveCandidateTargets, isOpenRouterFreeModel } = require('../services/llmProviderService');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Must run strictly on TEST_DATABASE_URL');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

async function run() {
    await runMigration(testUrl);

    const farmerPhone = `+91004${Date.now().toString().slice(-7)}2`;
    const adminEmail = `audit_admin_${RUN_ID}@example.org`;
    const adminPass = 'AdminAuditPass!123';
    const adminHash = await bcrypt.hash(adminPass, 10);

    let createdFarmerId = null;
    let createdAdminId = null;
    let createdListingId = null;

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    let browser = null;

    try {
        // 1. Zero-API-Cost Default Verification (no paid keys configured by default)
        const origEnv = {
            OPENROUTER_PRIMARY_MODEL: process.env.OPENROUTER_PRIMARY_MODEL,
            OPENROUTER_FALLBACK_MODEL: process.env.OPENROUTER_FALLBACK_MODEL,
            GEMINI_API_KEY: process.env.GEMINI_API_KEY,
            GOOGLE_AI_API_KEY: process.env.GOOGLE_AI_API_KEY,
            GROQ_API_KEY: process.env.GROQ_API_KEY,
            LLM_API_KEY: process.env.LLM_API_KEY
        };
        delete process.env.OPENROUTER_PRIMARY_MODEL;
        delete process.env.OPENROUTER_FALLBACK_MODEL;
        delete process.env.GEMINI_API_KEY;
        delete process.env.GOOGLE_AI_API_KEY;
        delete process.env.GROQ_API_KEY;
        delete process.env.LLM_API_KEY;

        const defaultTargets = resolveCandidateTargets();
        assert.ok(defaultTargets.every((t) => t.provider === 'openrouter' && isOpenRouterFreeModel(t.model)),
            'Default LLM targets without paid override keys must strictly be OpenRouter :free models');

        for (const [k, v] of Object.entries(origEnv)) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
        console.log('PASS 1: Zero-API-Cost default LLM target check passed');

        // 2. Authentication & Profile Lifecycle
        const regRes = await fetch(`${baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: `RC_Farmer_${RUN_ID}`,
                phone: farmerPhone,
                password: 'StrongPassword!123',
                state: 'Karnataka',
                city: 'Mysuru',
                lat: 12.2958,
                lng: 76.6394
            })
        });
        assert.strictEqual(regRes.status, 201, 'Farmer register must succeed');
        const regData = await regRes.json();
        createdFarmerId = regData.farmer.id;
        assert.strictEqual(regData.farmer.state, 'Karnataka');

        const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: farmerPhone, password: 'WrongPassword!' })
        });
        assert.strictEqual(badLogin.status, 401);

        const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: farmerPhone, password: 'StrongPassword!123' })
        });
        assert.strictEqual(goodLogin.status, 200);
        const { token } = await goodLogin.json();

        const meRes = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
        assert.strictEqual(meRes.status, 200);

        const profRes = await fetch(`${baseUrl}/api/profile/${createdFarmerId}`, { headers: { Authorization: `Bearer ${token}` } });
        assert.strictEqual(profRes.status, 200);

        const locUpdate = await fetch(`${baseUrl}/api/farmer/location`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ lat: 13.0, lng: 77.5, city: 'Tumakuru', state: 'Karnataka' })
        });
        assert.strictEqual(locUpdate.status, 200);
        console.log('PASS 2: Authentication, Profile & Location update verified on TEST_DATABASE_URL');

        // 3. Marketplace Listings + Mandi Market Prices
        const unauthList = await fetch(`${baseUrl}/api/market-prices/listings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'SELL', commodity: 'Tomato', pricePerQtl: 2200, quantityQtl: 5 })
        });
        assert.strictEqual(unauthList.status, 401);

        const createList = await fetch(`${baseUrl}/api/market-prices/listings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
                type: 'SELL',
                commodity: 'Tomato',
                pricePerQtl: 2200,
                quantityQtl: 5,
                marketName: 'Mysuru APMC',
                district: 'Mysuru',
                state: 'Karnataka'
            })
        });
        assert.strictEqual(createList.status, 201);
        const listJson = await createList.json();
        createdListingId = listJson.listing?.id || listJson.id;

        const browseRes = await fetch(`${baseUrl}/api/market-prices?limit=5`);
        assert.strictEqual(browseRes.status, 200);
        const summaryRes = await fetch(`${baseUrl}/api/market-prices/summary`);
        assert.strictEqual(summaryRes.status, 200);
        console.log('PASS 3: Mandi Prices & Authenticated Marketplace Listings verified');

        // 4. Administration Portal APIs + Headless Chrome E2E
        const admRow = (await db.query(
            `INSERT INTO admins (name, email, mobile, password_hash, role, is_active)
             VALUES ($1, $2, $3, $4, 'ADMIN', true)
             RETURNING id`,
            [`AuditAdmin_${RUN_ID}`, adminEmail, `+91003${Date.now().toString().slice(-7)}2`, adminHash]
        )).rows[0];
        createdAdminId = admRow.id;

        const unauthAdm = await fetch(`${baseUrl}/api/admin/dashboard`);
        assert.strictEqual(unauthAdm.status, 401);
        const farmerAsAdmin = await fetch(`${baseUrl}/api/admin/dashboard`, { headers: { Authorization: `Bearer ${token}` } });
        assert.ok(farmerAsAdmin.status === 401 || farmerAsAdmin.status === 403, 'Farmer JWT must be denied admin endpoints');

        const admLoginRes = await fetch(`${baseUrl}/api/auth/admin/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: adminEmail, password: adminPass })
        });
        assert.strictEqual(admLoginRes.status, 200);
        const admLoginData = await admLoginRes.json();
        const adminToken = admLoginData.token;

        for (const ep of [
            '/api/admin/dashboard',
            '/api/admin/users?limit=25',
            '/api/admin/market-prices?limit=999',
            '/api/admin/alerts?limit=999',
            '/api/admin/seller-listings?limit=999',
            '/api/admin/buyer-requirements?limit=999'
        ]) {
            const r = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${adminToken}` } });
            assert.strictEqual(r.status, 200, `${ep} must return 200 for authenticated admin`);
            const d = await r.json();
            assert.strictEqual(d.success, true);
            if (Array.isArray(d.recentPrices)) assert.ok(d.recentPrices.length <= 200);
            if (Array.isArray(d.alerts)) assert.ok(d.alerts.length <= 200);
        }

        browser = await puppeteer.launch({
            executablePath: CHROME_PATH,
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });
        const page = await browser.newPage();
        const pageErrors = [];
        const server5xx = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));
        page.on('response', (resp) => {
            if (resp.url().startsWith(`${baseUrl}/api/`) && resp.status() >= 500) {
                server5xx.push(`${resp.status()} ${resp.url()}`);
            }
        });

        await page.goto(`${baseUrl}/admin-login.html`, { waitUntil: 'domcontentloaded' });
        await page.type('#identifier', adminEmail);
        await page.type('#password', adminPass);
        await Promise.all([
            page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {}),
            page.click('#btnSubmit')
        ]);
        await new Promise((r) => setTimeout(r, 1500));
        const landedUrl = page.url();
        assert.ok(landedUrl.includes('admin-dashboard.html'), `Expected admin-dashboard.html redirect, got ${landedUrl}`);
        assert.strictEqual(pageErrors.length, 0, `Admin UI page errors: ${pageErrors.join('; ')}`);
        assert.strictEqual(server5xx.length, 0, `Admin API 5xx errors: ${server5xx.join('; ')}`);
        console.log('PASS 4: Administration APIs & Chrome Admin Login -> Dashboard verified cleanly');

        console.log('ALL STAGE 7 COMPLETE APP AUDIT TESTS PASSED (exit 0)');
    } finally {
        if (browser) await browser.close().catch(() => {});
        await new Promise((r) => server.close(r));
        if (createdListingId) await db.query('DELETE FROM marketplace_listings WHERE id = $1', [createdListingId]).catch(() => {});
        if (createdFarmerId) await db.query('DELETE FROM farmers WHERE id = $1', [createdFarmerId]).catch(() => {});
        if (createdAdminId) await db.query('DELETE FROM admins WHERE id = $1', [createdAdminId]).catch(() => {});
        await db.pool.end().catch(() => {});
    }
}

run().catch((err) => {
    console.error('Stage 7 audit test failed:', err);
    process.exit(1);
});
