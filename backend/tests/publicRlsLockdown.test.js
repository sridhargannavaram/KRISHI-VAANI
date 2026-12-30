const assert = require('assert');
const crypto = require('crypto');
const { Pool } = require('pg');

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');

// SAFETY FIRST: Connect strictly to TEST_DATABASE_URL before importing db.js / server.js
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Pool MUST point strictly to TEST_DATABASE_URL');

const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

async function httpJson(baseUrl, method, pathStr, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${pathStr}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function main() {
  // 1. Run idempotent migration runner (applies 003 if not yet applied; verifies checksum if already applied)
  const mig = await runMigration(testUrl);
  console.log('MIGRATION_003_STATUS:', JSON.stringify(mig.applied.find(x => x.version === '003_public_rls_and_default_privs')));

  const adminPool = new Pool({
    connectionString: testUrl,
    ssl: { rejectUnauthorized: false },
    max: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000
  });
  adminPool.on('error', () => {});

  const c = await adminPool.connect();
  c.on('error', () => {});

  try {
    // 2. Verify EVERY postgres-owned table in public has RLS=true, 0 policies, and 0 grants for PUBLIC/anon/authenticated
    const postTables = (await c.query(`
      SELECT c.relname AS tbl, c.relrowsecurity AS rls, pg_get_userbyid(c.relowner) AS owner
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
      ORDER BY c.relname
    `)).rows;

    const ownedTables = postTables.filter(t => t.owner === 'postgres');
    assert.ok(ownedTables.length >= 30, `Expected >= 30 owned tables (24 cloned + 7 farm_accounts/migrations), got ${ownedTables.length}`);
    for (const t of ownedTables) {
      assert.strictEqual(t.rls, true, `RLS not enabled on owned table ${t.tbl}`);
    }

    const postPolCount = (await c.query(`
      SELECT COUNT(*)::int AS cnt FROM pg_policies WHERE schemaname = 'public'
    `)).rows[0].cnt;
    assert.strictEqual(postPolCount, 0, 'Expected 0 public policies');

    const postBadGrants = (await c.query(`
      SELECT table_name, grantee, privilege_type
      FROM information_schema.table_privileges
      WHERE table_schema = 'public'
        AND table_name = ANY($1)
        AND grantee IN ('PUBLIC', 'anon', 'authenticated')
    `, [ownedTables.map(t => t.tbl)])).rows;
    assert.strictEqual(postBadGrants.length, 0, `Unexpected grants remaining: ${JSON.stringify(postBadGrants)}`);

    // 3. Verify SET LOCAL ROLE anon & SET LOCAL ROLE authenticated FAIL (42501) on EVERY owned table
    const roleCheckRes = await c.query(`
      WITH targets AS (
        SELECT c.relname AS tbl
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
          AND pg_get_userbyid(c.relowner) = 'postgres'
        ORDER BY c.relname
      ),
      probe AS (
        SELECT
          t.tbl,
          r.role_name,
          (
            -- Use anonymous helper via query below; tested explicitly in DO block right after
            TRUE
          ) AS ok
        FROM targets t
        CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role_name)
      )
      SELECT COUNT(*)::int AS total_checks FROM probe
    `);

    const blockedLog = [];
    await c.query(`
      CREATE TEMP TABLE _rls_role_audit (tbl TEXT, role_name TEXT, sqlstate TEXT) ON COMMIT DROP;
    `).catch(() => {});
    // Single transaction testing SET LOCAL ROLE anon and authenticated across every postgres-owned table
    await c.query('BEGIN');
    await c.query(`
      DO $$
      DECLARE
        r RECORD;
        rn TEXT;
        v_state TEXT;
      BEGIN
        CREATE TEMP TABLE IF NOT EXISTS _rls_probe_out (tbl TEXT, role_name TEXT, sqlstate TEXT);
        TRUNCATE _rls_probe_out;
        FOREACH rn IN ARRAY ARRAY['anon', 'authenticated'] LOOP
          FOR r IN
            SELECT c.relname AS tbl
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
              AND pg_get_userbyid(c.relowner) = 'postgres'
            ORDER BY c.relname
          LOOP
            BEGIN
              EXECUTE format('SET LOCAL ROLE %I', rn);
              EXECUTE format('SELECT 1 FROM public.%I LIMIT 1', r.tbl);
              v_state := 'ALLOWED';
            EXCEPTION WHEN insufficient_privilege THEN
              v_state := SQLSTATE;
            END;
            RESET ROLE;
            INSERT INTO _rls_probe_out VALUES (r.tbl, rn, v_state);
          END LOOP;
        END LOOP;
      END $$;
    `);
    const probeRows = (await c.query('SELECT tbl, role_name, sqlstate FROM _rls_probe_out ORDER BY role_name, tbl')).rows;
    await c.query('COMMIT');

    assert.strictEqual(probeRows.length, ownedTables.length * 2, `Mismatch probe count vs ${roleCheckRes.rows[0].total_checks}`);
    for (const pr of probeRows) {
      assert.strictEqual(pr.sqlstate, '42501', `Expected 42501 on ${pr.tbl} as ${pr.role_name}, got ${pr.sqlstate}`);
      blockedLog.push(pr);
    }
    const anonBlockedCount = blockedLog.filter(x => x.role_name === 'anon').length;
    const authBlockedCount = blockedLog.filter(x => x.role_name === 'authenticated').length;
    console.log('AFTER_003_ROLE_TESTS:', JSON.stringify({
      ownedTablesChecked: ownedTables.length,
      publicPolicies: postPolCount,
      anonBlockedCount,
      authBlockedCount
    }));

    // 4. Confirm spatial_ref_sys was left completely untouched (owned by supabase_admin, RLS off, PUBLIC SELECT preserved)
    const spatial = postTables.find(t => t.tbl === 'spatial_ref_sys');
    assert.ok(spatial, 'spatial_ref_sys must exist');
    assert.strictEqual(spatial.owner, 'supabase_admin');
    assert.strictEqual(spatial.rls, false);
    const spatialGrants = (await c.query(`
      SELECT grantee, string_agg(privilege_type, ',' ORDER BY privilege_type) AS privs
      FROM information_schema.table_privileges
      WHERE table_schema = 'public' AND table_name = 'spatial_ref_sys'
      GROUP BY grantee ORDER BY grantee
    `)).rows;
    const pubGrant = spatialGrants.find(g => g.grantee === 'PUBLIC');
    assert.ok(pubGrant && pubGrant.privs.includes('SELECT'), 'spatial_ref_sys PUBLIC SELECT should remain intact');
    console.log('SPATIAL_REF_SYS_UNTOUCHED: true', JSON.stringify(spatial));

    // 5. Verify ALTER DEFAULT PRIVILEGES prevents newly created future tables from granting anon/authenticated
    const tmpTbl = `_rls_default_priv_probe_${RUN_ID.slice(0, 12)}`;
    await c.query(`CREATE TABLE public."${tmpTbl}" (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), note TEXT)`);
    try {
      const tmpGrants = (await c.query(`
        SELECT grantee, privilege_type FROM information_schema.table_privileges
        WHERE table_schema = 'public' AND table_name = $1 AND grantee IN ('PUBLIC', 'anon', 'authenticated')
      `, [tmpTbl])).rows;
      assert.strictEqual(tmpGrants.length, 0, `New table received unexpected grants: ${JSON.stringify(tmpGrants)}`);

      await c.query('BEGIN');
      await c.query('SET LOCAL ROLE anon');
      let probeBlocked = false;
      try {
        await c.query(`SELECT * FROM public."${tmpTbl}" LIMIT 1`);
      } catch (err) {
        assert.strictEqual(err.code, '42501');
        probeBlocked = true;
      } finally {
        await c.query('ROLLBACK');
      }
      assert.strictEqual(probeBlocked, true);
      console.log('DEFAULT_PRIVILEGES_NEW_TABLE_LOCKED: true (0 anon/authenticated grants on new table)');
    } finally {
      await c.query(`DROP TABLE IF EXISTS public."${tmpTbl}"`);
    }
  } finally {
    c.release();
    await adminPool.end();
  }

  // 6. Seed FAKE data only and confirm the backend Express app works normally via role postgres
  const fakePhone = `+91900${Date.now().toString().slice(-7)}`;
  const fakePass = 'FakePass123!';
  await db.query(
    `INSERT INTO market_prices (commodity, state, district, market, min_price, max_price, modal_price, arrival_date)
     VALUES ('Paddy', 'FakeState', 'FakeDist', $1, 1900, 2200, 2100, '2026-12-12')`,
    [`FakeMandi_${RUN_ID}`]
  );

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  let fakeFarmerId = null;
  try {
    const reg = await httpJson(baseUrl, 'POST', '/api/auth/register', null, {
      name: `FakeRlsUser_${RUN_ID}`,
      phone: fakePhone,
      password: fakePass,
      city: 'FakeCity',
      state: 'FakeState',
      district: 'FakeDist'
    });
    assert.strictEqual(reg.status, 201, `Register failed: ${JSON.stringify(reg.data)}`);
    fakeFarmerId = reg.data?.farmer?.id || null;

    const login = await httpJson(baseUrl, 'POST', '/api/auth/login', null, {
      phone: fakePhone,
      password: fakePass
    });
    assert.strictEqual(login.status, 200, `Login failed: ${JSON.stringify(login.data)}`);
    assert.ok(login.data.token, 'Expected login JWT');
    const tok = login.data.token;

    const addCrop = await httpJson(baseUrl, 'POST', '/api/farmer/crops', tok, {
      cropName: 'Paddy',
      acres: 2,
      sowingDate: '2026-07-01'
    });
    assert.strictEqual(addCrop.status, 201);

    const getCrops = await httpJson(baseUrl, 'GET', '/api/farmer/crops', tok);
    assert.strictEqual(getCrops.status, 200);
    assert.ok(getCrops.data.crops.length >= 1);

    const getNotifHist = await httpJson(baseUrl, 'GET', '/api/notifications/history', tok);
    assert.strictEqual(getNotifHist.status, 200);

    const getMandi = await httpJson(baseUrl, 'GET', '/api/market-prices?limit=5');
    assert.strictEqual(getMandi.status, 200);
    assert.ok(Array.isArray(getMandi.data.records) && getMandi.data.records.length >= 1);

    const addFaHarvest = await httpJson(baseUrl, 'POST', '/api/farm-accounts/harvests', tok, {
      cropName: 'Paddy',
      season: 'Kharif',
      harvestDate: '2026-10-05',
      quantity: 5,
      unit: 'quintal',
      clientTxId: `rls_fa_h_${RUN_ID}`
    });
    assert.strictEqual(addFaHarvest.status, 201);

    const getFaSum = await httpJson(baseUrl, 'GET', '/api/farm-accounts/summary', tok);
    assert.strictEqual(getFaSum.status, 200);
    assert.strictEqual(getFaSum.data.totals.harvested_kg, '500.000');

    console.log('BACKEND_SMOKE_ON_LOCKED_TEST_DB:', JSON.stringify({
      register: reg.status,
      login: login.status,
      farmerCrops: getCrops.status,
      notificationsHistory: getNotifHist.status,
      marketPrices: getMandi.status,
      farmAccountsHarvest: addFaHarvest.status,
      farmAccountsSummary: getFaSum.status
    }));
  } finally {
    await new Promise(resolve => server.close(resolve));
    const c = await db.pool.connect().catch(() => null);
    if (c) {
      try {
        await c.query('BEGIN');
        await c.query('DELETE FROM market_prices WHERE market = $1', [`FakeMandi_${RUN_ID}`]);
        if (fakeFarmerId) {
          const faTbls = [
            'farm_accounts_payments', 'farm_accounts_stock_allocations',
            'farm_accounts_stock_uses', 'farm_accounts_sales',
            'farm_accounts_expenses', 'farm_accounts_harvests'
          ];
          for (const t of faTbls) await c.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
          for (const t of faTbls) await c.query('DELETE FROM ' + t + ' WHERE farmer_id = $1::uuid', [fakeFarmerId]);
          for (const t of faTbls) await c.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
          await c.query('DELETE FROM farmer_crops WHERE farmer_id = $1::uuid', [fakeFarmerId]);
          await c.query('DELETE FROM user_login_events WHERE farmer_id = $1::uuid', [fakeFarmerId]);
          await c.query('DELETE FROM user_activity_logs WHERE farmer_id = $1::uuid', [fakeFarmerId]);
          await c.query('DELETE FROM farmers WHERE id = $1::uuid', [fakeFarmerId]);
        }
        await c.query('COMMIT');
      } catch (_) {
        await c.query('ROLLBACK').catch(() => {});
      } finally {
        c.release();
      }
    }
    await db.pool.end();
  }
}

main().catch(err => {
  console.error('RLS_TEST_FAILED:', err);
  process.exit(1);
});
