const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const { resolveTargetConnection, runMigration } = require('../scripts/migrate-farm-accounts');
const svc = require('../services/farmAccountsService');

const RUN_ID = `${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

async function main() {
  // Strictly enforce TEST_DATABASE_URL isolation (refuses to run if missing or same Supabase project as DATABASE_URL)
  const testUrl = resolveTargetConnection('test');
  const migRes = await runMigration(testUrl);
  console.log('MIGRATION_APPLIED:', JSON.stringify({
    version: migRes.version,
    pgVersionNum: migRes.pgVersionNum,
    checksumPrefix: migRes.checksum.slice(0, 12)
  }));

  const pool = new Pool({
    connectionString: testUrl,
    ssl: testUrl.includes('supabase') ? { rejectUnauthorized: false } : false,
    max: 8,
    connectionTimeoutMillis: 15000
  });

  const results = [];
  const record = (num, title, passed, evidence) => {
    results.push({ num, title, status: passed ? 'PASS' : 'FAIL', evidence });
    console.log(`[${passed ? 'PASS' : 'FAIL'}] Test ${num}: ${title} -> ${evidence}`);
  };

  try {
    // Seed 2 synthetic test farmers (plus a plot for farmer1) using fake data only
    const phone1 = `+91000${Date.now().toString().slice(-7)}1`;
    const phone2 = `+91000${Date.now().toString().slice(-7)}2`;
    const f1Res = await pool.query(
      `INSERT INTO farmers (name, phone, password, city) VALUES ($1, $2, 'fake_hash', 'FakeVillageA') RETURNING id`,
      [`FakeFarmerA_${RUN_ID}`, phone1]
    );
    const f2Res = await pool.query(
      `INSERT INTO farmers (name, phone, password, city) VALUES ($1, $2, 'fake_hash', 'FakeVillageB') RETURNING id`,
      [`FakeFarmerB_${RUN_ID}`, phone2]
    );
    var createdFarmerIds = [f1Res.rows[0].id, f2Res.rows[0].id];
    const farmerA = f1Res.rows[0].id;
    const farmerB = f2Res.rows[0].id;

    const p1Res = await pool.query(
      `INSERT INTO farm_plots (farmer_id, name, crop_name, area_acres, geojson_polygon, center_lat, center_lng) VALUES ($1, 'North Plot', 'Paddy', 2.5, '{}'::jsonb, 0, 0) RETURNING id`,
      [farmerA]
    );
    const plotA = p1Res.rows[0].id;

    // ------------------------------------------------------------------------
    // TEST 1: Harvest 10 qtl, then 8 qtl later. Sell 12 qtl -> 10 from first, 2 from second, leaving 6 qtl.
    // ------------------------------------------------------------------------
    let h1, h2, sale1;
    try {
      const rH1 = await svc.recordHarvest(pool, farmerA, {
        cropName: 'Paddy', season: 'Kharif', plotId: plotA,
        harvestDate: '2026-10-01', quantity: 10, unit: 'quintal', clientTxId: `t1_h1_${RUN_ID}`
      });
      h1 = rH1.harvest;
      const rH2 = await svc.recordHarvest(pool, farmerA, {
        cropName: 'Paddy', season: 'Kharif',
        harvestDate: '2026-10-10', quantity: 8, unit: 'quintal', clientTxId: `t1_h2_${RUN_ID}`
      });
      h2 = rH2.harvest;

      const rS1 = await svc.recordSaleFifo(pool, farmerA, {
        cropName: 'Paddy', season: 'Kharif',
        saleDate: '2026-10-15', quantity: 12, unit: 'quintal', pricePerUnit: 2000,
        buyerName: 'Mandi Buyer Fake', clientTxId: `t1_s1_${RUN_ID}`
      });
      sale1 = rS1.sale;

      assert.strictEqual(h1.quantity_kg, '1000.000');
      assert.strictEqual(h2.quantity_kg, '800.000');
      assert.strictEqual(sale1.quantity_kg, '1200.000');
      assert.strictEqual(rS1.allocations.length, 2);

      const allocH1 = rS1.allocations.find(a => a.harvest_id === h1.id);
      const allocH2 = rS1.allocations.find(a => a.harvest_id === h2.id);
      assert.strictEqual(allocH1.allocated_kg, '1000.000');
      assert.strictEqual(allocH2.allocated_kg, '200.000');

      const sum1 = await svc.getSummaryByCropSeason(pool, farmerA);
      const paddy = sum1.find(x => x.crop_key === 'paddy' && x.season === 'Kharif');
      assert.strictEqual(paddy.harvested_kg, '1800.000');
      assert.strictEqual(paddy.sold_kg, '1200.000');
      assert.strictEqual(paddy.stock_left_kg, '600.000');

      record(1, 'FIFO harvest consumption (10 + 8, sell 12 -> 10 + 2, 6 left)', true,
        `allocs=[h1:${allocH1.allocated_kg}kg, h2:${allocH2.allocated_kg}kg], stock_left=${paddy.stock_left_kg}kg`);
    } catch (e) {
      record(1, 'FIFO harvest consumption (10 + 8, sell 12 -> 10 + 2, 6 left)', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 2: Sale at Rs 2,000/qtl = Rs 24,000. Pay Rs 15,000 -> pending = Rs 9,000.
    // ------------------------------------------------------------------------
    let pay1;
    try {
      assert.strictEqual(sale1.sale_amount_inr, '24000.00');
      const rPay1 = await svc.recordPayment(pool, farmerA, {
        saleId: sale1.id, amountInr: 15000, paymentDate: '2026-10-16',
        method: 'upi', note: 'Part settlement', clientTxId: `t2_p1_${RUN_ID}`
      });
      pay1 = rPay1.payment;
      assert.strictEqual(pay1.amount_inr, '15000.00');

      const sum2 = await svc.getSummaryByCropSeason(pool, farmerA);
      const paddy = sum2.find(x => x.crop_key === 'paddy' && x.season === 'Kharif');
      assert.strictEqual(paddy.sales_amount_inr, '24000.00');
      assert.strictEqual(paddy.money_received_inr, '15000.00');
      assert.strictEqual(paddy.money_pending_inr, '9000.00');

      record(2, 'Sale Rs 24,000 minus Rs 15,000 payment = Rs 9,000 pending', true,
        `sale=${paddy.sales_amount_inr}, paid=${paddy.money_received_inr}, pending=${paddy.money_pending_inr}`);
    } catch (e) {
      record(2, 'Sale Rs 24,000 minus Rs 15,000 payment = Rs 9,000 pending', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 3: Try to sell more than stock -> must fail.
    // ------------------------------------------------------------------------
    try {
      let failedMsg = null;
      try {
        await svc.recordSaleFifo(pool, farmerA, {
          cropName: 'Paddy', season: 'Kharif',
          saleDate: '2026-10-17', quantity: 7, unit: 'quintal', pricePerUnit: 2100,
          clientTxId: `t3_over_${RUN_ID}`
        });
      } catch (err) {
        failedMsg = err.message;
      }
      assert.ok(failedMsg && failedMsg.includes('Insufficient stock'), 'Expected insufficient stock rejection');
      const sum3 = await svc.getSummaryByCropSeason(pool, farmerA);
      const paddy = sum3.find(x => x.crop_key === 'paddy' && x.season === 'Kharif');
      assert.strictEqual(paddy.stock_left_kg, '600.000');

      record(3, 'Oversell blocked cleanly', true, `rejected="${failedMsg}", stock_left=${paddy.stock_left_kg}kg`);
    } catch (e) {
      record(3, 'Oversell blocked cleanly', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 4: Try to pay more than pending -> must fail.
    // ------------------------------------------------------------------------
    try {
      let failedMsg = null;
      try {
        await svc.recordPayment(pool, farmerA, {
          saleId: sale1.id, amountInr: '9000.01', paymentDate: '2026-10-17',
          method: 'cash', clientTxId: `t4_overpay_${RUN_ID}`
        });
      } catch (err) {
        failedMsg = err.message;
      }
      assert.ok(failedMsg && failedMsg.includes('exceeds pending balance'), 'Expected pending cap rejection');
      const sum4 = await svc.getSummaryByCropSeason(pool, farmerA);
      const paddy = sum4.find(x => x.crop_key === 'paddy' && x.season === 'Kharif');
      assert.strictEqual(paddy.money_pending_inr, '9000.00');

      record(4, 'Overpayment blocked cleanly', true, `rejected="${failedMsg}", pending=${paddy.money_pending_inr}`);
    } catch (e) {
      record(4, 'Overpayment blocked cleanly', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 5: Two sales of the same stock at the exact same moment -> no overselling.
    // Seed dedicated Wheat harvest of 10 qtl (1000 kg), then fire two simultaneous 6 qtl sales.
    // ------------------------------------------------------------------------
    try {
      await svc.recordHarvest(pool, farmerA, {
        cropName: 'Wheat', season: 'Rabi',
        harvestDate: '2026-04-01', quantity: 10, unit: 'quintal', clientTxId: `t5_w_h_${RUN_ID}`
      });
      const [r1, r2] = await Promise.allSettled([
        svc.recordSaleFifo(pool, farmerA, {
          cropName: 'Wheat', season: 'Rabi', saleDate: '2026-04-10',
          quantity: 6, unit: 'quintal', pricePerUnit: 2500, clientTxId: `t5_c1_${RUN_ID}`
        }),
        svc.recordSaleFifo(pool, farmerA, {
          cropName: 'Wheat', season: 'Rabi', saleDate: '2026-04-10',
          quantity: 6, unit: 'quintal', pricePerUnit: 2500, clientTxId: `t5_c2_${RUN_ID}`
        })
      ]);
      const okCount = [r1, r2].filter(r => r.status === 'fulfilled').length;
      const failCount = [r1, r2].filter(r => r.status === 'rejected').length;
      const failReason = [r1, r2].find(r => r.status === 'rejected')?.reason?.message || '';
      assert.strictEqual(okCount, 1);
      assert.strictEqual(failCount, 1);

      const sum5 = await svc.getSummaryByCropSeason(pool, farmerA);
      const wheat = sum5.find(x => x.crop_key === 'wheat' && x.season === 'Rabi');
      assert.strictEqual(wheat.sold_kg, '600.000');
      assert.strictEqual(wheat.stock_left_kg, '400.000');

      record(5, 'Concurrent simultaneous sales on same stock cause zero overselling', true,
        `fulfilled=${okCount}, rejected=${failCount} ("${failReason}"), stock_left=${wheat.stock_left_kg}kg`);
    } catch (e) {
      record(5, 'Concurrent simultaneous sales on same stock cause zero overselling', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 6: Send the same save twice (sequentially & concurrently) -> only one record.
    // ------------------------------------------------------------------------
    try {
      const expTx = `t6_exp_${RUN_ID}`;
      const [e1, e2] = await Promise.all([
        svc.recordExpense(pool, farmerA, {
          category: 'Seeds', amountInr: '1250.50', expenseDate: '2026-10-01',
          cropName: 'Paddy', season: 'Kharif', note: 'Foundation seed', clientTxId: expTx
        }),
        svc.recordExpense(pool, farmerA, {
          category: 'Seeds', amountInr: '1250.50', expenseDate: '2026-10-01',
          cropName: 'Paddy', season: 'Kharif', note: 'Foundation seed', clientTxId: expTx
        })
      ]);
      const e3 = await svc.recordExpense(pool, farmerA, {
        category: 'Seeds', amountInr: '1250.50', expenseDate: '2026-10-01',
        cropName: 'Paddy', season: 'Kharif', note: 'Foundation seed', clientTxId: expTx
      });
      const expRows = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM farm_accounts_expenses WHERE farmer_id = $1 AND client_tx_id = $2`,
        [farmerA, expTx]
      );
      assert.strictEqual(expRows.rows[0].cnt, 1);
      assert.strictEqual(e1.expense.id, e2.expense.id);
      assert.strictEqual(e3.deduplicated, true);

      // Reusing same clientTxId with different amount must fail
      let conflictErr = null;
      try {
        await svc.recordExpense(pool, farmerA, {
          category: 'Seeds', amountInr: '1999.00', expenseDate: '2026-10-01',
          cropName: 'Paddy', season: 'Kharif', note: 'Foundation seed', clientTxId: expTx
        });
      } catch (err) {
        conflictErr = err.message;
      }
      assert.ok(conflictErr && conflictErr.includes('different record values'));

      record(6, 'Duplicate Save creates only one record (+ changed payload rejected)', true,
        `rowCount=${expRows.rows[0].cnt}, sameId=${e1.expense.id === e2.expense.id}, conflictRejected=true`);
    } catch (e) {
      record(6, 'Duplicate Save creates only one record (+ changed payload rejected)', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 7: A sale (and own_use) cannot use a harvest dated after it.
    // Seed Maize harvest on 2026-11-20; try sale & direct SQL allocation on 2026-11-10.
    // ------------------------------------------------------------------------
    try {
      const mH = (await svc.recordHarvest(pool, farmerA, {
        cropName: 'Maize', season: 'Rabi',
        harvestDate: '2026-11-20', quantity: 5, unit: 'quintal', clientTxId: `t7_m_h_${RUN_ID}`
      })).harvest;

      let svcReject = null;
      try {
        await svc.recordSaleFifo(pool, farmerA, {
          cropName: 'Maize', season: 'Rabi',
          saleDate: '2026-11-10', quantity: 2, unit: 'quintal', pricePerUnit: 1800,
          clientTxId: `t7_m_s_${RUN_ID}`
        });
      } catch (err) {
        svcReject = err.message;
      }
      assert.ok(svcReject && svcReject.includes('Insufficient stock'), 'FIFO must skip later harvest');

      // Also verify DB trigger blocks direct SQL allocation from a future harvest
      let dbTriggerReject = null;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const badSale = (await client.query(
          `INSERT INTO farm_accounts_sales (farmer_id, crop_name, season, sale_date, input_quantity, input_unit, price_per_unit, client_tx_id, payload_hash)
           VALUES ($1, 'Maize', 'Rabi', '2026-11-10', 2, 'quintal', 1800, $2, repeat('a', 64)) RETURNING id`,
          [farmerA, `t7_direct_s_${RUN_ID}`]
        )).rows[0];
        await client.query(
          `INSERT INTO farm_accounts_stock_allocations (farmer_id, crop_key, season, harvest_id, source_type, sale_id, event_date, allocated_kg)
           VALUES ($1, 'maize', 'Rabi', $2, 'sale', $3, '2026-11-10', 200.000)`,
          [farmerA, mH.id, badSale.id]
        );
        await client.query('COMMIT');
      } catch (err) {
        dbTriggerReject = err.message;
        try { await client.query('ROLLBACK'); } catch (_) {}
      } finally {
        client.release();
      }
      assert.ok(dbTriggerReject && dbTriggerReject.includes('harvest is after event'));

      record(7, 'Sale/use cannot consume a harvest dated after it', true,
        `serviceRejected=true, dbTriggerRejected="${dbTriggerReject}"`);
    } catch (e) {
      record(7, 'Sale/use cannot consume a harvest dated after it', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 8: Cancelling sale with payments fails. Cancel payments -> cancel sale returns stock.
    // Uses Paddy sale1 (12 qtl from h1:10 + h2:2) which has active payment pay1 (Rs 15,000).
    // ------------------------------------------------------------------------
    try {
      let blockedErr = null;
      try {
        await svc.cancelRecord(pool, farmerA, {
          recordType: 'sale', id: sale1.id, cancelReason: 'Entered wrong qty', cancelTxId: `t8_cs1_${RUN_ID}`
        });
      } catch (err) {
        blockedErr = err.message;
      }
      assert.ok(blockedErr && blockedErr.includes('active payments'), 'Must block sale cancel with active payments');

      // Cancel payment pay1
      const cPay = await svc.cancelRecord(pool, farmerA, {
        recordType: 'payment', id: pay1.id, cancelReason: 'Reversing test receipt', cancelTxId: `t8_cp1_${RUN_ID}`
      });
      assert.strictEqual(cPay.record.status, 'cancelled');

      // Now cancel sale1 -> must succeed and restore all 1200 kg back to h1 (1000) & h2 (200)
      const cSale = await svc.cancelRecord(pool, farmerA, {
        recordType: 'sale', id: sale1.id, cancelReason: 'Reversing wrong sale', cancelTxId: `t8_cs2_${RUN_ID}`
      });
      assert.strictEqual(cSale.record.status, 'cancelled');

      const sum8 = await svc.getSummaryByCropSeason(pool, farmerA);
      const paddy = sum8.find(x => x.crop_key === 'paddy' && x.season === 'Kharif');
      assert.strictEqual(paddy.sold_kg, '0.000');
      assert.strictEqual(paddy.stock_left_kg, '1800.000');
      assert.strictEqual(paddy.money_received_inr, '0.00');
      assert.strictEqual(paddy.expenses_inr, '1250.50');
      assert.strictEqual(paddy.cash_balance_inr, '-1250.50');

      record(8, 'Cancel sale blocked with active payment; after payment cancel, sale cancel returns stock', true,
        `blocked="${blockedErr}", stock_left_restored=${paddy.stock_left_kg}kg, sold=${paddy.sold_kg}kg`);
    } catch (e) {
      record(8, 'Cancel sale blocked with active payment; after payment cancel, sale cancel returns stock', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 9: Farmer isolation (Farmer B cannot pay, cancel, allocate from, or view Farmer A).
    // ------------------------------------------------------------------------
    try {
      // Seed active sale for Farmer A on Wheat (still 400 kg left)
      const aSale = (await svc.recordSaleFifo(pool, farmerA, {
        cropName: 'Wheat', season: 'Rabi', saleDate: '2026-04-12',
        quantity: 1, unit: 'quintal', pricePerUnit: 2600, clientTxId: `t9_a_s_${RUN_ID}`
      })).sale;

      let crossPayBlocked = null;
      try {
        await svc.recordPayment(pool, farmerB, {
          saleId: aSale.id, amountInr: 500, paymentDate: '2026-04-13',
          method: 'cash', clientTxId: `t9_b_p_${RUN_ID}`
        });
      } catch (err) {
        crossPayBlocked = err.message;
      }
      assert.ok(crossPayBlocked);

      let crossCancelBlocked = null;
      try {
        await svc.cancelRecord(pool, farmerB, {
          recordType: 'sale', id: aSale.id, cancelReason: 'Unauthorized attempt', cancelTxId: `t9_b_c_${RUN_ID}`
        });
      } catch (err) {
        crossCancelBlocked = err.message;
      }
      assert.ok(crossCancelBlocked);

      // Direct SQL composite FK check: Farmer B cannot insert payment referencing Farmer A's sale
      let fkRejected = null;
      try {
        await pool.query(
          `INSERT INTO farm_accounts_payments (farmer_id, sale_id, amount_inr, payment_date, method, client_tx_id, payload_hash)
           VALUES ($1, $2, 100, '2026-04-13', 'cash', $3, repeat('b', 64))`,
          [farmerB, aSale.id, `t9_fk_${RUN_ID}`]
        );
      } catch (err) {
        fkRejected = err.message;
      }
      assert.ok(fkRejected);

      const bSum = await svc.getSummaryByCropSeason(pool, farmerB);
      assert.strictEqual(bSum.length, 0);

      record(9, 'Farmer B cannot pay, cancel, FK-link, or see Farmer A records', true,
        `crossPayBlocked=true, crossCancelBlocked=true, dbTriggerOrFkBlocked=true, farmerBSummaryRows=${bSum.length}`);
    } catch (e) {
      record(9, 'Farmer B cannot pay, cancel, FK-link, or see Farmer A records', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 10: Deleting records must fail across all 6 tables.
    // ------------------------------------------------------------------------
    try {
      const tables = [
        'farm_accounts_harvests',
        'farm_accounts_sales',
        'farm_accounts_stock_uses',
        'farm_accounts_stock_allocations',
        'farm_accounts_payments',
        'farm_accounts_expenses'
      ];
      const blocked = [];
      for (const tbl of tables) {
        let deleted = false;
        try {
          await pool.query(`DELETE FROM ${tbl} WHERE id IS NOT NULL`);
          deleted = true;
        } catch (err) {
          assert.ok(err.message.includes('Deleting rows from'), `Unexpected error on ${tbl}: ${err.message}`);
          blocked.push(tbl);
        }
        assert.strictEqual(deleted, false, `DELETE succeeded unexpectedly on ${tbl}`);
      }
      record(10, 'Hard DELETE fails on all 6 Farm Accounts tables', true, `blockedTables=${blocked.length}/6`);
    } catch (e) {
      record(10, 'Hard DELETE fails on all 6 Farm Accounts tables', false, e.message);
    }

    // ------------------------------------------------------------------------
    // TEST 11: kg, quintal (100 kg), tonne (1000 kg) conversions + own_use/loss + Summary math.
    // ------------------------------------------------------------------------
    try {
      const u1 = svc.convertToKilogramsExact('2.5', 'quintal');
      const u2 = svc.convertToKilogramsExact('1.25', 'tonne');
      const u3 = svc.convertToKilogramsExact('375.5', 'kg');
      assert.strictEqual(u1.kgStr, '250.000');
      assert.strictEqual(u2.kgStr, '1250.000');
      assert.strictEqual(u3.kgStr, '375.500');

      // Seed Cotton harvest: 1 tonne = 1000 kg -> sell 2.5 quintal (250 kg) @ Rs 6000/qtl = Rs 15,000
      // + own_use 50 kg + loss 25.5 kg -> stock left = 1000 - 250 - 50 - 25.5 = 674.500 kg
      // Pay Rs 10,000; Expense Rs 3,500 -> pending = 5,000.00; cash balance = 6,500.00; sales - expenses = 11,500.00
      await svc.recordHarvest(pool, farmerB, {
        cropName: 'Cotton', season: 'Kharif',
        harvestDate: '2026-11-01', quantity: 1, unit: 'tonne', clientTxId: `t11_h_${RUN_ID}`
      });
      const cSale = (await svc.recordSaleFifo(pool, farmerB, {
        cropName: 'Cotton', season: 'Kharif',
        saleDate: '2026-11-05', quantity: 2.5, unit: 'quintal', pricePerUnit: 6000, clientTxId: `t11_s_${RUN_ID}`
      })).sale;
      assert.strictEqual(cSale.quantity_kg, '250.000');
      assert.strictEqual(cSale.sale_amount_inr, '15000.00');

      await svc.recordPayment(pool, farmerB, {
        saleId: cSale.id, amountInr: 10000, paymentDate: '2026-11-06',
        method: 'bank_transfer', clientTxId: `t11_p_${RUN_ID}`
      });
      await svc.recordStockUseFifo(pool, farmerB, {
        useType: 'own_use', cropName: 'Cotton', season: 'Kharif',
        useDate: '2026-11-07', quantity: 50, unit: 'kg', reason: 'Home storage', clientTxId: `t11_u1_${RUN_ID}`
      });
      await svc.recordStockUseFifo(pool, farmerB, {
        useType: 'loss', cropName: 'Cotton', season: 'Kharif',
        useDate: '2026-11-08', quantity: '0.255', unit: 'quintal', reason: 'Moisture spoilage', clientTxId: `t11_u2_${RUN_ID}`
      });
      await svc.recordExpense(pool, farmerB, {
        category: 'Fertilizers', amountInr: 3500, expenseDate: '2026-08-10',
        cropName: 'Cotton', season: 'Kharif', note: 'DAP bags', clientTxId: `t11_e_${RUN_ID}`
      });

      const bSum = await svc.getSummaryByCropSeason(pool, farmerB);
      const cotton = bSum.find(x => x.crop_key === 'cotton' && x.season === 'Kharif');
      assert.strictEqual(cotton.harvested_kg, '1000.000');
      assert.strictEqual(cotton.sold_kg, '250.000');
      assert.strictEqual(cotton.own_use_kg, '50.000');
      assert.strictEqual(cotton.loss_kg, '25.500');
      assert.strictEqual(cotton.stock_left_kg, '674.500');
      assert.strictEqual(cotton.sales_amount_inr, '15000.00');
      assert.strictEqual(cotton.money_received_inr, '10000.00');
      assert.strictEqual(cotton.money_pending_inr, '5000.00');
      assert.strictEqual(cotton.expenses_inr, '3500.00');
      assert.strictEqual(cotton.cash_balance_inr, '6500.00');
      assert.strictEqual(cotton.sales_minus_expenses_inr, '11500.00');

      record(11, 'kg / quintal (100kg) / tonne (1000kg) conversions + summary arithmetic exact', true,
        `1t=${cotton.harvested_kg}kg, 2.5qtl=${cotton.sold_kg}kg, 0.255qtl=${cotton.loss_kg}kg, left=${cotton.stock_left_kg}kg, cash=${cotton.cash_balance_inr}, salesMinusExp=${cotton.sales_minus_expenses_inr}`);
    } catch (e) {
      record(11, 'kg / quintal (100kg) / tonne (1000kg) conversions + summary arithmetic exact', false, e.message);
    }

    const failed = results.filter(r => r.status === 'FAIL').length;
    console.log(`\nSUMMARY: ${results.length - failed} / ${results.length} PASSED, ${failed} FAILED`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (Array.isArray(createdFarmerIds) && createdFarmerIds.length > 0) {
      const c = await pool.connect().catch(() => null);
      if (c) {
        try {
          const faTbls = [
            'farm_accounts_payments', 'farm_accounts_stock_allocations',
            'farm_accounts_stock_uses', 'farm_accounts_sales',
            'farm_accounts_expenses', 'farm_accounts_harvests'
          ];
          await c.query('BEGIN');
          for (const t of faTbls) await c.query(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
          for (const t of faTbls) await c.query(`DELETE FROM ${t} WHERE farmer_id = ANY($1::uuid[])`, [createdFarmerIds]);
          for (const t of faTbls) await c.query(`ALTER TABLE ${t} ENABLE TRIGGER USER`);
          await c.query('DELETE FROM farm_plots WHERE farmer_id = ANY($1::uuid[])', [createdFarmerIds]);
          await c.query('DELETE FROM farmers WHERE id = ANY($1::uuid[])', [createdFarmerIds]);
          await c.query('COMMIT');
        } catch (_) {
          await c.query('ROLLBACK').catch(() => {});
        } finally {
          c.release();
        }
      }
    }
    await pool.end();
  }
}

main().catch(err => {
  console.error('FATAL_TEST_ERROR:', err);
  process.exit(1);
});
