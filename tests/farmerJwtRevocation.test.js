/**
 * Krishi Vaani — Task 38 Farmer JWT Session Revocation Suite
 * Verifies database-backed token_version invalidation on password change & logout,
 * safe legacy unversioned token handling, per-farmer isolation, and Admin auth continuity.
 */
const assert = require('assert');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../backend/config/db');
const app = require('../backend/server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'JWT revocation test MUST target TEST_DATABASE_URL only');

async function jsonReq(url, options = {}) {
    const res = await fetch(url, options);
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (_) { body = { raw: text }; }
    return { status: res.status, body };
}

async function run() {
    await runMigration(testUrl);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const runId = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const phoneA = `+91006${Date.now().toString().slice(-7)}1`;
    const phoneB = `+91006${Date.now().toString().slice(-7)}2`;
    const passA1 = 'FirstPass@2026!';
    const passA2 = 'SecondPass@2026!';
    const passB = 'FarmerBPass@2026!';
    const adminEmail = `sec_admin_${runId}@example.com`;
    const adminMobile = `+91005${Date.now().toString().slice(-7)}9`;
    const adminPass = 'AdminPass@2026!';

    let farmerAId = null;
    let farmerBId = null;
    let adminId = null;
    let listingId = null;

    try {
        // Seed disposable Admin for admin continuity verification
        const adminHash = await bcrypt.hash(adminPass, 10);
        const adminRow = (await db.query(
            `INSERT INTO admins (name, email, mobile, password_hash, role, is_active)
             VALUES ($1, $2, $3, $4, 'ADMIN', true)
             RETURNING id`,
            [`TestAdmin_${runId}`, adminEmail, adminMobile, adminHash]
        )).rows[0];
        adminId = adminRow.id;

        // 1. Register Farmer A & Farmer B via real endpoints -> verify tokenVersion === 1
        const regA = await jsonReq(`${baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: `JwtFarmerA_${runId}`, phone: phoneA, password: passA1, city: 'Bengaluru', state: 'Karnataka' })
        });
        assert.strictEqual(regA.status, 201, `Register Farmer A failed: ${JSON.stringify(regA.body)}`);
        farmerAId = regA.body?.farmer?.id;
        assert.ok(farmerAId, 'Farmer A ID missing');
        const decRegA = jwt.decode(regA.body.token);
        assert.strictEqual(decRegA.tokenVersion, 1, 'Registration token must carry tokenVersion=1');

        const regB = await jsonReq(`${baseUrl}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: `JwtFarmerB_${runId}`, phone: phoneB, password: passB, city: 'Mysuru', state: 'Karnataka' })
        });
        assert.strictEqual(regB.status, 201, 'Register Farmer B failed');
        farmerBId = regB.body?.farmer?.id;
        const tokenB = regB.body.token;
        console.log('[PASS] 1. Farmer registration issues versioned JWT (tokenVersion=1)');

        // 2. Normal login & valid token access
        const loginA1 = await jsonReq(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: phoneA, password: passA1 })
        });
        assert.strictEqual(loginA1.status, 200, 'Normal login must succeed');
        const tokenA1 = loginA1.body.token;
        assert.strictEqual(jwt.decode(tokenA1).tokenVersion, 1, 'Login token must carry tokenVersion=1');

        const meOk = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${tokenA1}` }
        });
        assert.strictEqual(meOk.status, 200, 'Valid farmer token must access /api/auth/me');

        // Legacy unversioned token (tokenVersion omitted) accepted ONLY while token_version === 1
        const legacyTokA = jwt.sign({ id: farmerAId, phone: phoneA }, process.env.JWT_SECRET, { expiresIn: '1h' });
        const legacyBefore = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${legacyTokA}` }
        });
        assert.strictEqual(legacyBefore.status, 200, 'Pre-revocation unversioned token must still work while token_version === 1');

        // Create a marketplace listing to test optionalFarmerAuth contact_phone masking after revocation
        const createList = await jsonReq(`${baseUrl}/api/market-prices/listings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenB}` },
            body: JSON.stringify({ type: 'SELL', commodity: 'Tomato', quantityQtl: 4, pricePerQtl: 1900 })
        });
        assert.strictEqual(createList.status, 201, 'Seed listing failed');
        listingId = createList.body?.listing?.id;
        console.log('[PASS] 2. Normal login, protected route access, and legacy pre-revocation compatibility verified');

        // 3. Password change revokes old tokens (both versioned v1 and legacy unversioned)
        const pwdChange = await jsonReq(`${baseUrl}/api/auth/change-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenA1}` },
            body: JSON.stringify({ currentPassword: passA1, newPassword: passA2 })
        });
        assert.strictEqual(pwdChange.status, 200, `Password change failed: ${JSON.stringify(pwdChange.body)}`);

        const oldAfterPwd = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${tokenA1}` }
        });
        assert.strictEqual(oldAfterPwd.status, 401, 'Old token (v1) must be rejected with 401 after password change');

        const regTokAfterPwd = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${regA.body.token}` }
        });
        assert.strictEqual(regTokAfterPwd.status, 401, 'Earlier registration token (v1) must also be rejected after password change');

        const legacyAfterPwd = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${legacyTokA}` }
        });
        assert.strictEqual(legacyAfterPwd.status, 401, 'Legacy unversioned token must be rejected after password change bumps token_version');

        // optionalFarmerAuth must NOT treat revoked tokenA1 as authenticated (contact_phone remains masked)
        const listWithRevoked = await jsonReq(`${baseUrl}/api/market-prices/listings/${listingId}`, {
            headers: { 'Authorization': `Bearer ${tokenA1}` }
        });
        assert.strictEqual(listWithRevoked.status, 200);
        assert.ok(String(listWithRevoked.body?.listing?.contact_phone || '').includes('*'), 'optionalFarmerAuth must treat revoked token as anonymous and mask contact_phone');
        console.log('[PASS] 3. Password change revokes prior versioned and legacy tokens across required and optional auth');

        // 4. Newly issued token after password change works (tokenVersion === 2)
        const loginA2 = await jsonReq(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: phoneA, password: passA2 })
        });
        assert.strictEqual(loginA2.status, 200, 'Re-login with new password must succeed');
        const tokenA2 = loginA2.body.token;
        assert.strictEqual(jwt.decode(tokenA2).tokenVersion, 2, 'New token after password change must have tokenVersion=2');

        const meAfterRelogin = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${tokenA2}` }
        });
        assert.strictEqual(meAfterRelogin.status, 200, 'Newly issued token (v2) must work cleanly');

        // Verify Farmer B was unaffected by Farmer A's password change
        const meBStillOk = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${tokenB}` }
        });
        assert.strictEqual(meBStillOk.status, 200, 'Farmer B session must remain completely unaffected by Farmer A password change');
        console.log('[PASS] 4. New token (v2) works and Farmer B remains isolated');

        // 5. Logout revokes active token (v2) and subsequent login issues v3
        const logoutA = await jsonReq(`${baseUrl}/api/auth/logout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenA2}` },
            body: JSON.stringify({})
        });
        assert.strictEqual(logoutA.status, 200, 'Logout must return 200');
        assert.strictEqual(logoutA.body?.success, true, 'Logout response format must stay preserved');

        const oldAfterLogout = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${tokenA2}` }
        });
        assert.strictEqual(oldAfterLogout.status, 401, 'Old token (v2) must be rejected with 401 after logout');

        const loginA3 = await jsonReq(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone: phoneA, password: passA2 })
        });
        assert.strictEqual(loginA3.status, 200, 'Login after logout must succeed');
        const tokenA3 = loginA3.body.token;
        assert.strictEqual(jwt.decode(tokenA3).tokenVersion, 3, 'Token issued after logout must carry tokenVersion=3');

        const meA3 = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${tokenA3}` }
        });
        assert.strictEqual(meA3.status, 200, 'Token v3 after logout must work cleanly');

        // Farmer B still unaffected by Farmer A logout
        const meBAfterLogoutA = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${tokenB}` }
        });
        assert.strictEqual(meBAfterLogoutA.status, 200, 'Farmer B must remain unaffected by Farmer A logout');
        console.log('[PASS] 5. Logout revokes active JWT, fresh login issues v3, and cross-farmer isolation holds');

        // 6. Admin authentication remains functional and unaffected
        const admLogin = await jsonReq(`${baseUrl}/api/auth/admin/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: adminEmail, password: adminPass })
        });
        assert.strictEqual(admLogin.status, 200, `Admin login failed: ${JSON.stringify(admLogin.body)}`);
        const adminTok = admLogin.body.token;
        const admMe = await jsonReq(`${baseUrl}/api/auth/admin/me`, {
            headers: { 'Authorization': `Bearer ${adminTok}` }
        });
        assert.strictEqual(admMe.status, 200, 'Admin /me must succeed');
        const admDash = await jsonReq(`${baseUrl}/api/admin/dashboard`, {
            headers: { 'Authorization': `Bearer ${adminTok}` }
        });
        assert.strictEqual(admDash.status, 200, 'Admin dashboard must remain accessible');
        console.log('[PASS] 6. Admin authentication and session remain unaffected');

        // 7. Missing, invalid, and tampered tokenVersion handling
        const noTok = await jsonReq(`${baseUrl}/api/auth/me`);
        assert.strictEqual(noTok.status, 401, 'Missing token must return 401');

        const badTok = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': 'Bearer invalid.jwt.token' }
        });
        assert.strictEqual(badTok.status, 401, 'Invalid token must return 401');

        const wrongVerTok = jwt.sign({ id: farmerAId, phone: phoneA, role: 'FARMER', tokenVersion: 999 }, process.env.JWT_SECRET, { expiresIn: '1h' });
        const wrongVerRes = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${wrongVerTok}` }
        });
        assert.strictEqual(wrongVerRes.status, 401, 'Mismatched tokenVersion must return 401');

        const malformedVerTok = jwt.sign({ id: farmerAId, phone: phoneA, role: 'FARMER', tokenVersion: 'abc' }, process.env.JWT_SECRET, { expiresIn: '1h' });
        const malformedVerRes = await jsonReq(`${baseUrl}/api/auth/me`, {
            headers: { 'Authorization': `Bearer ${malformedVerTok}` }
        });
        assert.strictEqual(malformedVerRes.status, 401, 'Non-integer tokenVersion must return 401');
        console.log('[PASS] 7. Missing, invalid, and tampered tokenVersion tokens rejected with 401');

        console.log('\n🎉 ALL TASK 38 JWT SESSION REVOCATION TESTS PASSED.');
    } finally {
        await new Promise((r) => server.close(r));
        if (listingId) {
            await db.query('DELETE FROM marketplace_listings WHERE id = $1', [listingId]).catch(() => {});
        }
        const fIds = [farmerAId, farmerBId].filter(Boolean);
        if (fIds.length) {
            await db.query('DELETE FROM user_login_events WHERE farmer_id = ANY($1::uuid[])', [fIds]).catch(() => {});
            await db.query('DELETE FROM user_activity_logs WHERE farmer_id = ANY($1::uuid[])', [fIds]).catch(() => {});
            await db.query('DELETE FROM farmers WHERE id = ANY($1::uuid[])', [fIds]).catch(() => {});
        }
        if (adminId) {
            await db.query('DELETE FROM admins WHERE id = $1', [adminId]).catch(() => {});
        }
        await db.pool.end();
    }
}

run().catch((err) => {
    console.error('❌ Task 38 JWT test failed:', err);
    process.exit(1);
});
