const assert = require('assert');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');

// SAFETY FIRST: Resolve and isolate TEST_DATABASE_URL BEFORE loading config/db.js or server.js
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'DB pool MUST point strictly to TEST_DATABASE_URL');

const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

async function jsonReq(baseUrl, method, pathStr, token, body) {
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
  const mig = await runMigration(testUrl);
  console.log('MIGRATIONS_OK:', JSON.stringify(mig.applied.map(m => `${m.version}:${m.status}`)));

  // Seed 2 synthetic fake farmers and 1 fake plot in TEST_DATABASE_URL
  const p1 = `+91001${Date.now().toString().slice(-7)}1`;
  const p2 = `+91001${Date.now().toString().slice(-7)}2`;
  const f1 = (await db.query(
    `INSERT INTO farmers (name, phone, password, city) VALUES ($1, $2, 'fake_hash', 'ApiTestVillageA') RETURNING id, name, phone`,
    [`ApiFarmerA_${RUN_ID}`, p1]
  )).rows[0];
  const f2 = (await db.query(
    `INSERT INTO farmers (name, phone, password, city) VALUES ($1, $2, 'fake_hash', 'ApiTestVillageB') RETURNING id, name, phone`,
    [`ApiFarmerB_${RUN_ID}`, p2]
  )).rows[0];
  const plotA = (await db.query(
    `INSERT INTO farm_plots (farmer_id, name, crop_name, area_acres, geojson_polygon, center_lat, center_lng) VALUES ($1, 'ApiPlotA', 'Paddy', 3.0, '{}'::jsonb, 0, 0) RETURNING id`,
    [f1.id]
  )).rows[0];

  const tokenA = jwt.sign({ id: f1.id, phone: f1.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const tokenB = jwt.sign({ id: f2.id, phone: f2.phone }, process.env.JWT_SECRET, { expiresIn: '1h' });
  const adminToken = jwt.sign({ id: f1.id, role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });

  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const results = [];
  const check = (name, ok, evidence) => {
    results.push({ name, status: ok ? 'PASS' : 'FAIL', evidence });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name} -> ${evidence}`);
  };

  try {
    // 1. RLS & anon isolation verified on TEST_DATABASE_URL while backend works
    {
      const c = await db.pool.connect();
      try {
        const rlsRes = await c.query(`
          SELECT relname, relrowsecurity FROM pg_class
          WHERE relnamespace='public'::regnamespace AND relkind='r' AND relname LIKE 'farm_accounts%'
        `);
        assert.strictEqual(rlsRes.rows.length, 6);
        assert.ok(rlsRes.rows.every(r => r.relrowsecurity === true), 'All 6 tables must have RLS enabled');

        const polCnt = (await c.query(`
          SELECT COUNT(*)::int AS cnt FROM pg_policies WHERE schemaname='public' AND tablename LIKE 'farm_accounts%'
        `)).rows[0].cnt;
        assert.strictEqual(polCnt, 0);

        await c.query('BEGIN');
        await c.query('SET LOCAL ROLE anon');
        let anonErr = null;
        try {
          await c.query('SELECT * FROM farm_accounts_harvests LIMIT 1');
        } catch (err) {
          anonErr = `${err.code}:${err.message}`;
        } finally {
          await c.query('ROLLBACK');
        }
        assert.ok(anonErr && anonErr.includes('42501'), 'Anon role must fail with permission denied');
        check('RLS enabled + anon denied + 0 public policies', true, `anonErr="${anonErr}"`);
      } finally {
        c.release();
      }
    }

    // 2. Auth gates (no token -> 401, invalid -> 401, admin token -> 403)
    {
      const noTok = await jsonReq(baseUrl, 'GET', '/api/farm-accounts/summary');
      const badTok = await jsonReq(baseUrl, 'GET', '/api/farm-accounts/summary', 'invalid.jwt.tok');
      const admTok = await jsonReq(baseUrl, 'GET', '/api/farm-accounts/summary', adminToken);
      assert.strictEqual(noTok.status, 401);
      assert.strictEqual(badTok.status, 401);
      assert.strictEqual(admTok.status, 403);
      check('JWT auth gates (401/403)', true, `noTok=${noTok.status}, bad=${badTok.status}, admin=${admTok.status}`);
    }

    // 3. Farmer ID strictly from JWT (request body/query farmerId spoof ignored)
    let h1, h2;
    {
      const r1 = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/harvests', tokenA, {
        farmerId: f2.id,
        farmer_id: f2.id,
        cropName: 'Paddy',
        season: 'Kharif',
        plotId: plotA.id,
        harvestDate: '2026-10-01',
        quantity: 10,
        unit: 'quintal',
        clientTxId: `api_h1_${RUN_ID}`
      });
      assert.strictEqual(r1.status, 201);
      assert.strictEqual(r1.data.harvest.farmer_id, f1.id);
      assert.strictEqual(r1.data.harvest.quantity_kg, '1000.000');
      h1 = r1.data.harvest;

      const r2 = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/harvests', tokenA, {
        cropName: 'Paddy',
        season: 'Kharif',
        harvestDate: '2026-10-10',
        quantity: 8,
        unit: 'quintal',
        clientTxId: `api_h2_${RUN_ID}`
      });
      assert.strictEqual(r2.status, 201);
      h2 = r2.data.harvest;

      const spoofGet = await jsonReq(baseUrl, 'GET', `/api/farm-accounts/records?farmerId=${f1.id}`, tokenB);
      assert.strictEqual(spoofGet.status, 200);
      assert.strictEqual(spoofGet.data.harvests.length, 0);

      check('farmerId taken strictly from JWT (spoof ignored)', true,
        `createdOwner=${h1.farmer_id === f1.id}, farmerBSpoofRead=${spoofGet.data.harvests.length}`);
    }

    // 4. Options, Sale FIFO, Payment, Expense, Own Use/Loss, Summary
    let s1, p1;
    {
      const opt = await jsonReq(baseUrl, 'GET', '/api/farm-accounts/options', tokenA);
      assert.strictEqual(opt.status, 200);
      assert.strictEqual(opt.data.plots.length, 1);

      const saleRes = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/sales', tokenA, {
        farmerId: f2.id,
        cropName: 'Paddy',
        season: 'Kharif',
        saleDate: '2026-10-15',
        quantity: 12,
        unit: 'quintal',
        pricePerUnit: 2000,
        buyerName: 'APMC Trader',
        clientTxId: `api_s1_${RUN_ID}`
      });
      assert.strictEqual(saleRes.status, 201);
      assert.strictEqual(saleRes.data.sale.farmer_id, f1.id);
      assert.strictEqual(saleRes.data.sale.sale_amount_inr, '24000.00');
      assert.strictEqual(saleRes.data.allocations.length, 2);
      s1 = saleRes.data.sale;

      const payRes = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/payments', tokenA, {
        saleId: s1.id,
        amountInr: 15000,
        paymentDate: '2026-10-16',
        method: 'upi',
        note: 'Advance received',
        clientTxId: `api_p1_${RUN_ID}`
      });
      assert.strictEqual(payRes.status, 201);
      p1 = payRes.data.payment;

      const expRes = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/expenses', tokenA, {
        category: 'Fertilizers',
        amountInr: '2500.50',
        expenseDate: '2026-09-10',
        cropName: 'Paddy',
        season: 'Kharif',
        note: 'Urea + DAP',
        clientTxId: `api_e1_${RUN_ID}`
      });
      assert.strictEqual(expRes.status, 201);

      const useRes1 = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/stock-uses', tokenA, {
        useType: 'own_use',
        cropName: 'Paddy',
        season: 'Kharif',
        useDate: '2026-10-17',
        quantity: 50,
        unit: 'kg',
        reason: 'Household rice',
        clientTxId: `api_u1_${RUN_ID}`
      });
      assert.strictEqual(useRes1.status, 201);

      const useRes2 = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/stock-uses', tokenA, {
        useType: 'loss',
        cropName: 'Paddy',
        season: 'Kharif',
        useDate: '2026-10-18',
        quantity: '0.05',
        unit: 'tonne',
        reason: 'Storage dampness',
        clientTxId: `api_u2_${RUN_ID}`
      });
      assert.strictEqual(useRes2.status, 201);

      const sumRes = await jsonReq(baseUrl, 'GET', '/api/farm-accounts/summary', tokenA);
      assert.strictEqual(sumRes.status, 200);
      const row = sumRes.data.rows[0];
      assert.strictEqual(row.harvested_kg, '1800.000');
      assert.strictEqual(row.sold_kg, '1200.000');
      assert.strictEqual(row.own_use_kg, '50.000');
      assert.strictEqual(row.loss_kg, '50.000');
      assert.strictEqual(row.stock_left_kg, '500.000');
      assert.strictEqual(row.sales_amount_inr, '24000.00');
      assert.strictEqual(row.money_received_inr, '15000.00');
      assert.strictEqual(row.money_pending_inr, '9000.00');
      assert.strictEqual(row.expenses_inr, '2500.50');
      assert.strictEqual(row.cash_balance_inr, '12499.50');
      assert.strictEqual(row.sales_minus_expenses_inr, '21499.50');
      assert.strictEqual(sumRes.data.totals.cash_balance_inr, '12499.50');
      assert.ok(sumRes.data.accountingNote.includes('Unsold crop'));

      check('Happy-path APIs (options, harvest, sale, payment, expense, own_use/loss, summary)', true,
        `stockLeft=${row.stock_left_kg}kg, pending=${row.money_pending_inr}, cash=${row.cash_balance_inr}`);
    }

    // 5. Duplicate Save (idempotent 200 & payload conflict 409)
    {
      const retry = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/sales', tokenA, {
        cropName: 'Paddy',
        season: 'Kharif',
        saleDate: '2026-10-15',
        quantity: 12,
        unit: 'quintal',
        pricePerUnit: 2000,
        buyerName: 'APMC Trader',
        clientTxId: `api_s1_${RUN_ID}`
      });
      assert.strictEqual(retry.status, 200);
      assert.strictEqual(retry.data.deduplicated, true);
      assert.strictEqual(retry.data.sale.id, s1.id);

      const conflict = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/sales', tokenA, {
        cropName: 'Paddy',
        season: 'Kharif',
        saleDate: '2026-10-15',
        quantity: 12,
        unit: 'quintal',
        pricePerUnit: 2500,
        buyerName: 'APMC Trader',
        clientTxId: `api_s1_${RUN_ID}`
      });
      assert.strictEqual(conflict.status, 409);
      check('Idempotent duplicate Save & 409 payload conflict', true, `retry=${retry.status}, conflict=${conflict.status}`);
    }

    // 6. Error handling & rule enforcement via HTTP
    {
      const badUnit = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/harvests', tokenA, {
        cropName: 'Paddy', season: 'Kharif', harvestDate: '2026-10-02',
        quantity: 5, unit: 'bushel', clientTxId: `err_u_${RUN_ID}`
      });
      const overSell = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/sales', tokenA, {
        cropName: 'Paddy', season: 'Kharif', saleDate: '2026-10-20',
        quantity: 6, unit: 'quintal', pricePerUnit: 2000, clientTxId: `err_os_${RUN_ID}`
      });
      const overPay = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/payments', tokenA, {
        saleId: s1.id, amountInr: 9500, paymentDate: '2026-10-20', method: 'cash', clientTxId: `err_op_${RUN_ID}`
      });
      const futureHarvest = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/sales', tokenA, {
        cropName: 'Paddy', season: 'Kharif', saleDate: '2026-09-25',
        quantity: 1, unit: 'quintal', pricePerUnit: 2000, clientTxId: `err_fh_${RUN_ID}`
      });
      const delBlock = await jsonReq(baseUrl, 'DELETE', `/api/farm-accounts/harvests/${h1.id}`, tokenA);

      assert.strictEqual(badUnit.status, 400);
      assert.strictEqual(overSell.status, 400);
      assert.strictEqual(overPay.status, 400);
      assert.strictEqual(futureHarvest.status, 400);
      assert.strictEqual(delBlock.status, 405);

      check('Validation, oversell, overpay, future-harvest (400) & DELETE (405)', true,
        `badUnit=${badUnit.status}, overSell=${overSell.status}, overPay=${overPay.status}, future=${futureHarvest.status}, del=${delBlock.status}`);
    }

    // 7. Concurrent simultaneous sales over HTTP (500 kg left; two concurrent 300 kg sales -> 1 x 201, 1 x 400)
    {
      const [c1, c2] = await Promise.all([
        jsonReq(baseUrl, 'POST', '/api/farm-accounts/sales', tokenA, {
          cropName: 'Paddy', season: 'Kharif', saleDate: '2026-10-22',
          quantity: 3, unit: 'quintal', pricePerUnit: 2100, clientTxId: `api_conc1_${RUN_ID}`
        }),
        jsonReq(baseUrl, 'POST', '/api/farm-accounts/sales', tokenA, {
          cropName: 'Paddy', season: 'Kharif', saleDate: '2026-10-22',
          quantity: 3, unit: 'quintal', pricePerUnit: 2100, clientTxId: `api_conc2_${RUN_ID}`
        })
      ]);
      const statuses = [c1.status, c2.status].sort();
      assert.deepStrictEqual(statuses, [201, 400]);
      check('Simultaneous HTTP sales serialization (no oversell)', true, `statuses=${JSON.stringify(statuses)}`);
    }

    // 8. Cancellation rules & Cross-farmer access
    {
      const crossPay = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/payments', tokenB, {
        saleId: s1.id, amountInr: 100, paymentDate: '2026-10-23', method: 'cash', clientTxId: `cross_p_${RUN_ID}`
      });
      const crossCancel = await jsonReq(baseUrl, 'POST', `/api/farm-accounts/sale/${s1.id}/cancel`, tokenB, {
        cancelReason: 'Cross farmer attempt', cancelTxId: `cross_c_${RUN_ID}`
      });
      const crossPlotHarvest = await jsonReq(baseUrl, 'POST', '/api/farm-accounts/harvests', tokenB, {
        cropName: 'Wheat', season: 'Rabi', plotId: plotA.id, harvestDate: '2026-10-01',
        quantity: 5, unit: 'quintal', clientTxId: `cross_pl_${RUN_ID}`
      });

      assert.strictEqual(crossPay.status, 400);
      assert.strictEqual(crossCancel.status, 404);
      assert.strictEqual(crossPlotHarvest.status, 404);

      const blockCancel = await jsonReq(baseUrl, 'POST', `/api/farm-accounts/sale/${s1.id}/cancel`, tokenA, {
        cancelReason: 'Wrong sale', cancelTxId: `c_s_blk_${RUN_ID}`
      });
      assert.strictEqual(blockCancel.status, 400);

      const cancelPay = await jsonReq(baseUrl, 'POST', `/api/farm-accounts/payment/${p1.id}/cancel`, tokenA, {
        cancelReason: 'Reversing payment', cancelTxId: `c_p_${RUN_ID}`
      });
      assert.strictEqual(cancelPay.status, 200);

      const cancelSale = await jsonReq(baseUrl, 'POST', `/api/farm-accounts/sale/${s1.id}/cancel`, tokenA, {
        cancelReason: 'Wrong sale', cancelTxId: `c_s_ok_${RUN_ID}`
      });
      assert.strictEqual(cancelSale.status, 200);

      const sumAfter = await jsonReq(baseUrl, 'GET', '/api/farm-accounts/summary', tokenA);
      // 1800 harvested - 300 (from one winning concurrent sale) - 50 own_use - 50 loss = 1400.000 kg
      assert.strictEqual(sumAfter.data.rows[0].stock_left_kg, '1400.000');

      check('Cross-farmer access blocked & sale cancel returns stock after payment cancel', true,
        `cross=[${crossPay.status},${crossCancel.status},${crossPlotHarvest.status}], stockAfter=${sumAfter.data.rows[0].stock_left_kg}kg`);
    }

    const failed = results.filter(r => r.status === 'FAIL').length;
    console.log(`\nAPI_TEST_SUMMARY: ${results.length - failed} / ${results.length} PASSED, ${failed} FAILED`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await new Promise(resolve => server.close(resolve));
    const c = await db.pool.connect().catch(() => null);
    if (c) {
      try {
        const ids = [f1.id, f2.id];
        const faTbls = [
          'farm_accounts_payments', 'farm_accounts_stock_allocations',
          'farm_accounts_stock_uses', 'farm_accounts_sales',
          'farm_accounts_expenses', 'farm_accounts_harvests'
        ];
        await c.query('BEGIN');
        for (const t of faTbls) await c.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
        for (const t of faTbls) await c.query(`DELETE FROM ${t} WHERE farmer_id = ANY($1::uuid[])`, [ids]);
        for (const t of faTbls) await c.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
        await c.query('DELETE FROM farm_plots WHERE farmer_id = ANY($1::uuid[])', [ids]);
        await c.query('DELETE FROM farmers WHERE id = ANY($1::uuid[])', [ids]);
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
  console.error('FATAL_API_TEST_ERROR:', err);
  process.exit(1);
});
