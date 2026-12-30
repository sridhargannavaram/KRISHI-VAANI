const assert = require('assert');
const crypto = require('crypto');
const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');

const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;

const db = require('../config/db');
const svc = require('../services/farmAccountsService');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Test MUST target TEST_DATABASE_URL only');

const FA_TABLES = [
  'farm_accounts_harvests',
  'farm_accounts_sales',
  'farm_accounts_stock_uses',
  'farm_accounts_stock_allocations',
  'farm_accounts_payments',
  'farm_accounts_expenses'
];

async function freezeWrites(pool) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`
      CREATE OR REPLACE FUNCTION fn_fa_freeze_writes() RETURNS TRIGGER AS $$
      BEGIN
        RAISE EXCEPTION 'Farm Accounts writes are frozen for rollback on %; existing farmer entries preserved',
          TG_TABLE_NAME USING ERRCODE = 'P0001';
      END;
      $$ LANGUAGE plpgsql;
    `);
    for (const tbl of FA_TABLES) {
      await c.query(`DROP TRIGGER IF EXISTS trg_fa_freeze_writes ON ${tbl}`);
      await c.query(`
        CREATE TRIGGER trg_fa_freeze_writes
        BEFORE INSERT OR UPDATE ON ${tbl}
        FOR EACH ROW EXECUTE FUNCTION fn_fa_freeze_writes()
      `);
    }
    await c.query('COMMIT');
  } catch (err) {
    try { await c.query('ROLLBACK'); } catch (_) {}
    throw err;
  } finally {
    c.release();
  }
}

async function unfreezeWrites(pool) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    for (const tbl of FA_TABLES) {
      await c.query(`DROP TRIGGER IF EXISTS trg_fa_freeze_writes ON ${tbl}`);
    }
    await c.query('DROP FUNCTION IF EXISTS fn_fa_freeze_writes()');
    await c.query('COMMIT');
  } catch (err) {
    try { await c.query('ROLLBACK'); } catch (_) {}
    throw err;
  } finally {
    c.release();
  }
}

async function main() {
  await runMigration(testUrl);

  const runId = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const phone = `+91007${Date.now().toString().slice(-7)}`;
  const farmer = (await db.query(
    `INSERT INTO farmers (name, phone, password, city) VALUES ($1, $2, 'fake_hash', 'RollbackTestCity') RETURNING id`,
    [`RollbackFarmer_${runId}`, phone]
  )).rows[0];

  let passCount = 0;
  const check = (name, ok, detail) => {
    if (!ok) throw new Error(`FAILED: ${name} -> ${detail}`);
    passCount++;
    console.log(`[PASS] ${name} -> ${detail}`);
  };

  try {
    // 1. Seed a "post-launch" farmer entry BEFORE freezing
    const h1 = await svc.recordHarvest(db.pool, farmer.id, {
      cropName: 'Paddy',
      season: 'Kharif',
      harvestDate: '2026-10-01',
      quantity: '10',
      unit: 'quintal',
      clientTxId: `rb_h1_${runId}`
    });
    check('1. Pre-freeze harvest created', h1.harvest && Number(h1.harvest.quantity_kg) === 1000, `id=${h1.harvest.id}`);

    // 2. Apply non-destructive write-freeze triggers
    await freezeWrites(db.pool);

    // 3. Verify backend role (postgres / rolbypassrls) CANNOT INSERT via service or raw SQL
    let insertErr = null;
    try {
      await svc.recordExpense(db.pool, farmer.id, {
        category: 'Seeds',
        amountInr: '500',
        cropName: 'Paddy',
        season: 'Kharif',
        expenseDate: '2026-10-02',
        clientTxId: `rb_e1_${runId}`
      });
    } catch (e) {
      insertErr = `${e.code}:${e.message}`;
    }
    check('2. Postgres backend INSERT blocked while frozen', Boolean(insertErr && insertErr.includes('frozen')), insertErr);

    let saleErr = null;
    try {
      await svc.recordSaleFifo(db.pool, farmer.id, {
        cropName: 'Paddy',
        season: 'Kharif',
        saleDate: '2026-10-02',
        quantity: '2',
        unit: 'quintal',
        pricePerUnit: '2000',
        clientTxId: `rb_s1_${runId}`
      });
    } catch (e) {
      saleErr = `${e.code}:${e.message}`;
    }
    check('3. Postgres backend Sale INSERT blocked while frozen', Boolean(saleErr && saleErr.includes('frozen')), saleErr);

    // 4. Verify postgres backend CANNOT UPDATE existing post-launch row
    let updateErr = null;
    try {
      await db.query(
        `UPDATE farm_accounts_harvests SET status = 'cancelled', cancel_reason = 'test', cancelled_at = NOW(), cancel_tx_id = 'rb_c1' WHERE id = $1`,
        [h1.harvest.id]
      );
    } catch (e) {
      updateErr = `${e.code}:${e.message}`;
    }
    check('4. Postgres backend UPDATE blocked while frozen', Boolean(updateErr && updateErr.includes('frozen')), updateErr);

    // 5. Verify postgres backend CANNOT DELETE & post-launch row is 100% preserved
    let delErr = null;
    try {
      await db.query(`DELETE FROM farm_accounts_harvests WHERE id = $1`, [h1.harvest.id]);
    } catch (e) {
      delErr = `${e.code}:${e.message}`;
    }
    const readBack = await db.query(`SELECT id, quantity_kg, status FROM farm_accounts_harvests WHERE id = $1`, [h1.harvest.id]);
    check(
      '5. DELETE blocked & post-launch entry preserved intact',
      Boolean(delErr) && readBack.rows.length === 1 && Number(readBack.rows[0].quantity_kg) === 1000 && readBack.rows[0].status === 'active',
      `delErr=${delErr}, preservedKg=${readBack.rows[0]?.quantity_kg}, status=${readBack.rows[0]?.status}`
    );

    // 6. Unfreeze and verify normal backend writes resume cleanly
    await unfreezeWrites(db.pool);
    const eAfter = await svc.recordExpense(db.pool, farmer.id, {
      category: 'Seeds',
      amountInr: '500',
      cropName: 'Paddy',
      season: 'Kharif',
      expenseDate: '2026-10-02',
      clientTxId: `rb_e2_${runId}`
    });
    check('6. Unfreeze restores normal postgres writes cleanly', Boolean(eAfter.expense?.id), `expenseId=${eAfter.expense?.id}`);

    console.log(`\nROLLBACK_FREEZE_SUMMARY: ${passCount}/6 PASSED`);
  } finally {
    await unfreezeWrites(db.pool).catch(() => {});
    const c = await db.pool.connect().catch(() => null);
    if (c) {
      try {
        const ids = [farmer.id];
        const faTbls = [
          'farm_accounts_payments', 'farm_accounts_stock_allocations',
          'farm_accounts_stock_uses', 'farm_accounts_sales',
          'farm_accounts_expenses', 'farm_accounts_harvests'
        ];
        await c.query('BEGIN');
        for (const t of faTbls) await c.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
        for (const t of faTbls) await c.query(`DELETE FROM ${t} WHERE farmer_id = ANY($1::uuid[])`, [ids]);
        for (const t of faTbls) await c.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
        await c.query('DELETE FROM farmers WHERE id = ANY($1::uuid[])', [ids]);
        await c.query('COMMIT');
      } catch (_) {
        await c.query('ROLLBACK').catch(() => {});
      } finally {
        c.release();
      }
    }
    await db.pool.end().catch(() => {});
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
