/**
 * Krishi Vaani — Task 37 Backend Security Hardening Regression Suite
 * Covers:
 * 1. Anonymous POST /api/subsidies/ask shared rate limiting (HTTP 429) without blocking authenticated farmers
 * 2. Authenticated POST /api/market-prices/listings shared rate limiting (HTTP 429) with per-farmer isolation
 * 3. Internal error message protection across auth, farmer, admin, weather, and cron HTTP 500 responses
 * 4. Existing authentication & cross-farmer ownership (IDOR) protections remain intact
 */
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const axios = require('axios');

const ROOT = path.resolve(__dirname, '..');
const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.CRON_SECRET = process.env.CRON_SECRET || 'test_cron_secret_32_characters_long_xx';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../backend/config/db');
const app = require('../backend/server');
const Farmer = require('../backend/models/Farmer');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Security test MUST run strictly against TEST_DATABASE_URL');

async function jsonRequest(url, options = {}) {
    const res = await fetch(url, options);
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (_) { body = { raw: text }; }
    return { status: res.status, headers: res.headers, body };
}

async function run() {
    await runMigration(testUrl);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const runId = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const testIp = `198.51.100.${(Date.now() % 200) + 10}`;
    const phoneA = `+91009${Date.now().toString().slice(-7)}1`;
    const phoneB = `+91009${Date.now().toString().slice(-7)}2`;
    let farmerA = null;
    let farmerB = null;

    try {
        farmerA = (await db.query(
            `INSERT INTO farmers (name, phone, password, city, state, district, is_active)
             VALUES ($1, $2, 'hash_unused', 'Bengaluru', 'Karnataka', 'Bengaluru Urban', true)
             RETURNING id, name, phone`,
            [`SecFarmerA_${runId}`, phoneA]
        )).rows[0];

        farmerB = (await db.query(
            `INSERT INTO farmers (name, phone, password, city, state, district, is_active)
             VALUES ($1, $2, 'hash_unused', 'Mysuru', 'Karnataka', 'Mysuru', true)
             RETURNING id, name, phone`,
            [`SecFarmerB_${runId}`, phoneB]
        )).rows[0];

        const tokenA = jwt.sign({ id: farmerA.id, phone: farmerA.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });
        const tokenB = jwt.sign({ id: farmerB.id, phone: farmerB.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });

        // ------------------------------------------------------------------
        // 1. Anonymous POST /api/subsidies/ask shared rate limit (15 / 15 min)
        // ------------------------------------------------------------------
        // Use fast validation payload after 1 valid question so external LLM APIs are not hammered
        const validAsk = await jsonRequest(`${baseUrl}/api/subsidies/ask`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': testIp
            },
            body: JSON.stringify({ question: 'PM KISAN eligibility', lang: 'en' })
        });
        assert.notStrictEqual(validAsk.status, 429, 'First legitimate anonymous /api/subsidies/ask must not be 429');

        for (let i = 2; i <= 15; i++) {
            const r = await jsonRequest(`${baseUrl}/api/subsidies/ask`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Forwarded-For': testIp
                },
                body: JSON.stringify({ question: '', lang: 'en' })
            });
            assert.notStrictEqual(r.status, 429, `Anonymous /api/subsidies/ask request #${i} must remain within limit (got ${r.status})`);
        }

        const anonAsk16 = await jsonRequest(`${baseUrl}/api/subsidies/ask`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': testIp
            },
            body: JSON.stringify({ question: '', lang: 'en' })
        });
        assert.strictEqual(anonAsk16.status, 429, `16th anonymous /api/subsidies/ask must return HTTP 429 (got ${anonAsk16.status})`);
        assert.strictEqual(anonAsk16.body?.success, false, '429 response must include success: false');
        assert.ok(String(anonAsk16.body?.error || '').length > 0, '429 response must include a clear error message');

        // Authenticated farmer from the same IP retains separate farmer-scoped quota
        const authAsk = await jsonRequest(`${baseUrl}/api/subsidies/ask`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Forwarded-For': testIp,
                'Authorization': `Bearer ${tokenA}`
            },
            body: JSON.stringify({ question: '', lang: 'en' })
        });
        assert.notStrictEqual(authAsk.status, 429, 'Authenticated farmer must not be blocked by exhausted anonymous IP quota');
        console.log('[PASS] 1. Anonymous /api/subsidies/ask shared rate limit enforces HTTP 429 while isolating farmers');

        // ------------------------------------------------------------------
        // 2. Authenticated POST /api/market-prices/listings rate limit (15 / hr)
        // ------------------------------------------------------------------
        const unauthListing = await jsonRequest(`${baseUrl}/api/market-prices/listings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'SELL', commodity: 'Tomato', quantityQtl: 5, pricePerQtl: 1800 })
        });
        assert.strictEqual(unauthListing.status, 401, 'Unauthenticated marketplace listing creation must still return 401');

        let firstListingId = null;
        for (let i = 1; i <= 15; i++) {
            const createRes = await jsonRequest(`${baseUrl}/api/market-prices/listings`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${tokenA}`
                },
                body: JSON.stringify({
                    type: 'SELL',
                    commodity: 'Tomato',
                    variety: `Local_${i}`,
                    quantityQtl: 5,
                    pricePerQtl: 1800,
                    description: `Security test listing ${runId} #${i}`
                })
            });
            assert.strictEqual(createRes.status, 201, `Authenticated listing #${i} for Farmer A must return 201 (got ${createRes.status})`);
            if (i === 1) firstListingId = createRes.body?.listing?.id;
        }
        assert.ok(firstListingId, 'Created listing ID should be returned');

        const farmerAListing16 = await jsonRequest(`${baseUrl}/api/market-prices/listings`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${tokenA}`
            },
            body: JSON.stringify({
                type: 'SELL',
                commodity: 'Tomato',
                quantityQtl: 5,
                pricePerQtl: 1800
            })
        });
        assert.strictEqual(farmerAListing16.status, 429, `16th listing by Farmer A within 1h must return HTTP 429 (got ${farmerAListing16.status})`);
        assert.strictEqual(farmerAListing16.body?.success, false, 'Listing 429 response must include success: false');

        // Farmer B must have an independent listing quota
        const farmerBListing1 = await jsonRequest(`${baseUrl}/api/market-prices/listings`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${tokenB}`
            },
            body: JSON.stringify({
                type: 'BUY',
                commodity: 'Onion',
                quantityQtl: 3,
                pricePerQtl: 2200,
                description: `Farmer B independent listing ${runId}`
            })
        });
        assert.strictEqual(farmerBListing1.status, 201, `Farmer B must not be rate-limited by Farmer A quota (got ${farmerBListing1.status})`);
        console.log('[PASS] 2. Authenticated POST /api/market-prices/listings enforces per-farmer HTTP 429');

        // ------------------------------------------------------------------
        // 3. Existing authentication & cross-farmer ownership (IDOR) checks
        // ------------------------------------------------------------------
        const crossUpdate = await jsonRequest(`${baseUrl}/api/market-prices/listings/${firstListingId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${tokenB}`
            },
            body: JSON.stringify({ pricePerQtl: 999 })
        });
        assert.strictEqual(crossUpdate.status, 403, `Farmer B updating Farmer A listing must return 403 (got ${crossUpdate.status})`);

        const crossDelete = await jsonRequest(`${baseUrl}/api/market-prices/listings/${firstListingId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${tokenB}` }
        });
        assert.strictEqual(crossDelete.status, 403, `Farmer B deleting Farmer A listing must return 403 (got ${crossDelete.status})`);

        const crossProfile = await jsonRequest(`${baseUrl}/api/profile/${farmerA.id}`, {
            headers: { 'Authorization': `Bearer ${tokenB}` }
        });
        assert.strictEqual(crossProfile.status, 403, `Cross-farmer /api/profile/:id must return 403 (got ${crossProfile.status})`);

        const farmerOnAdmin = await jsonRequest(`${baseUrl}/api/admin/dashboard`, {
            headers: { 'Authorization': `Bearer ${tokenA}` }
        });
        assert.strictEqual(farmerOnAdmin.status, 403, `Farmer JWT accessing /api/admin/dashboard must return 403 (got ${farmerOnAdmin.status})`);
        console.log('[PASS] 3. Cross-farmer ownership & Admin privilege guards remain enforced');

        // ------------------------------------------------------------------
        // 4. Static + Live HTTP 500 / 502 Internal Error Detail Protection
        // ------------------------------------------------------------------
        const protectedRouteFiles = [
            'backend/routes/auth.js',
            'backend/routes/farmer.js',
            'backend/routes/admin.js',
            'backend/routes/weather.js',
            'backend/routes/cron.js',
            'backend/routes/mandi.js',
            'backend/routes/subsidies.js'
        ];
        for (const relPath of protectedRouteFiles) {
            const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
            for (const m of src.matchAll(/res\.status\((500|502)\)\.json\(([\s\S]{0,220}?)\)/g)) {
                assert.ok(
                    !/(err|error|e)\??\.message/.test(m[2]),
                    `${relPath} must not expose raw error.message in HTTP ${m[1]} response: ${m[2].trim()}`
                );
            }
        }

        // Live simulated 500 on /api/auth/heartbeat must not leak thrown internal message
        const origHeartbeat = Farmer.updateHeartbeat;
        const secretMarker = 'SECRET_INTERNAL_PG_HOST_STRING_9911';
        Farmer.updateHeartbeat = async () => { throw new Error(secretMarker); };
        try {
            const hbErr = await jsonRequest(`${baseUrl}/api/auth/heartbeat`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${tokenA}` }
            });
            assert.strictEqual(hbErr.status, 500, `Simulated failure on /api/auth/heartbeat should return 500 (got ${hbErr.status})`);
            assert.strictEqual(hbErr.body?.success, false, '500 response must include success: false');
            assert.ok(!JSON.stringify(hbErr.body).includes(secretMarker), 'Client HTTP 500 response must NOT expose internal error text');
        } finally {
            Farmer.updateHeartbeat = origHeartbeat;
        }

        // Live simulated 502 on /api/farmer/location/search must not leak provider error text
        const origAxiosGet = axios.get;
        const geoSecretMarker = 'SECRET_MAPTILER_PROVIDER_URL_KEY_7731';
        axios.get = async () => { throw new Error(geoSecretMarker); };
        try {
            const geoErr = await jsonRequest(`${baseUrl}/api/farmer/location/search?q=LocFail_${encodeURIComponent(runId)}`);
            assert.strictEqual(geoErr.status, 502, `Simulated geocoder failure on /api/farmer/location/search should return 502 (got ${geoErr.status})`);
            assert.strictEqual(geoErr.body?.success, false, '502 response must include success: false');
            assert.ok(!JSON.stringify(geoErr.body).includes(geoSecretMarker), 'Client HTTP 502 response must NOT expose provider error text');
        } finally {
            axios.get = origAxiosGet;
        }
        console.log('[PASS] 4. HTTP 500 & 502 responses across routes suppress internal error details');

        console.log('\n🎉 ALL TASK 37 SECURITY HARDENING CHECKS PASSED.');
    } finally {
        await new Promise((r) => server.close(r));
        if (farmerA || farmerB) {
            const ids = [farmerA?.id, farmerB?.id].filter(Boolean);
            if (ids.length) {
                await db.query('DELETE FROM marketplace_listings WHERE farmer_id = ANY($1::uuid[])', [ids]).catch(() => {});
                await db.query('DELETE FROM farmers WHERE id = ANY($1::uuid[])', [ids]).catch(() => {});
            }
        }
        await db.query(
            `DELETE FROM seasonal_cache
             WHERE key = $1 OR key = $2 OR key = $3 OR key = $4`,
            [
                `rl_v1_subsidies_ask:anon_${testIp}`,
                `rl_v1_subsidies_ask:farmer_${farmerA?.id}`,
                `rl_v1_mandi_listing_create:farmer_${farmerA?.id}`,
                `rl_v1_mandi_listing_create:farmer_${farmerB?.id}`
            ]
        ).catch(() => {});
        await db.pool.end();
    }
}

run().catch((err) => {
    console.error('❌ Task 37 security test failed:', err);
    process.exit(1);
});
