const crypto = require('crypto');

const ALLOWED_SEASONS = ['Kharif', 'Rabi', 'Summer', 'Zaid', 'Whole Year'];
const ALLOWED_UNITS = ['kg', 'quintal', 'tonne'];
const ALLOWED_USE_TYPES = ['own_use', 'loss'];
const ALLOWED_PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'cheque', 'mandi_settlement'];
const ALLOWED_EXPENSE_CATEGORIES = [
  'Seeds', 'Fertilizers', 'Pesticides', 'Labour', 'Machinery',
  'Irrigation', 'Land rent', 'Transportation', 'Marketing charges', 'Other expenses'
];

const UNIT_MULTIPLIER_GRAMS = {
  kg: 1000n,
  quintal: 100000n,
  tonne: 1000000n
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class FarmAccountError extends Error {
  constructor(message, status = 400, code = 'VALIDATION_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function parseExactDecimalToScaledBigInt(rawVal, decimals, fieldName, { allowZero = false } = {}) {
  if (rawVal === null || rawVal === undefined || rawVal === '') {
    throw new FarmAccountError(`${fieldName} is required.`, 400);
  }
  const str = String(rawVal).trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new FarmAccountError(`${fieldName} must be a valid decimal number.`, 400);
  }
  if (str.startsWith('-')) {
    throw new FarmAccountError(`${fieldName} cannot be negative.`, 400);
  }
  const [intPart, fracRaw = ''] = str.split('.');
  if (fracRaw.length > decimals) {
    throw new FarmAccountError(`${fieldName} supports at most ${decimals} decimal places.`, 400);
  }
  const paddedFrac = fracRaw.padEnd(decimals, '0');
  const scaled = BigInt(intPart) * (10n ** BigInt(decimals)) + BigInt(paddedFrac || '0');
  if (!allowZero && scaled <= 0n) {
    throw new FarmAccountError(`${fieldName} must be greater than zero.`, 400);
  }
  const cleanNumStr = fracRaw ? `${intPart.replace(/^0+(?=\d)/, '')}.${fracRaw}` : intPart.replace(/^0+(?=\d)/, '');
  return { scaled, str: cleanNumStr };
}

function formatScaledBigInt(scaled, decimals) {
  const neg = scaled < 0n;
  const abs = neg ? -scaled : scaled;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(decimals, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

function normalizeUnit(rawUnit) {
  const u = String(rawUnit || '').trim().toLowerCase();
  if (u === 'qtl' || u === 'quintal' || u === 'quintals') return 'quintal';
  if (u === 'ton' || u === 'tons' || u === 'tonne' || u === 'tonnes' || u === 'mt') return 'tonne';
  if (u === 'kg' || u === 'kgs' || u === 'kilogram' || u === 'kilograms') return 'kg';
  throw new FarmAccountError(`Unsupported unit "${rawUnit}". Allowed: kg, quintal, tonne.`, 400);
}

function convertToKilogramsExact(rawQty, rawUnit) {
  const unit = normalizeUnit(rawUnit);
  const qty = parseExactDecimalToScaledBigInt(rawQty, 3, 'quantity');
  const mgPerUnit = UNIT_MULTIPLIER_GRAMS[unit]; // 10^3 milli-kg for kg; 10^5 for quintal; 10^6 for tonne
  // Since qty.scaled is qty * 10^3, (qty.scaled * (mgPerUnit / 1000n)) gives exact kg * 10^3!
  const factor = mgPerUnit / 1000n;
  const kgScaled3 = qty.scaled * factor;
  return {
    unit,
    inputQtyStr: qty.str,
    kgScaled3,
    kgStr: formatScaledBigInt(kgScaled3, 3)
  };
}

function normalizeSeason(rawSeason) {
  const s = String(rawSeason || '').trim();
  const match = ALLOWED_SEASONS.find(x => x.toLowerCase() === s.toLowerCase());
  if (!match) {
    throw new FarmAccountError(`season must be one of: ${ALLOWED_SEASONS.join(', ')}.`, 400);
  }
  return match;
}

function normalizeCrop(rawCrop) {
  const c = String(rawCrop || '').trim();
  if (!c || c.length > 100) {
    throw new FarmAccountError('Valid crop name is required (max 100 characters).', 400);
  }
  return { cropName: c, cropKey: c.toLowerCase() };
}

function normalizeIsoDate(rawDate, fieldName) {
  if (!rawDate) throw new FarmAccountError(`${fieldName} is required (YYYY-MM-DD).`, 400);
  const s = String(rawDate).trim().slice(0, 10);
  if (!ISO_DATE_RE.test(s)) {
    throw new FarmAccountError(`${fieldName} must be in YYYY-MM-DD format.`, 400);
  }
  const dt = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== s) {
    throw new FarmAccountError(`${fieldName} is not a valid calendar date.`, 400);
  }
  return s;
}

function requireClientTxId(rawId, fieldName = 'clientTxId') {
  const tx = String(rawId || '').trim();
  if (!tx || tx.length > 120) {
    throw new FarmAccountError(`${fieldName} is required (1-120 characters) to prevent duplicate saves.`, 400);
  }
  return tx;
}

function stableHash(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

async function lockIdempotencyKey(client, farmerId, txId) {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`fa_tx:${farmerId}:${txId}`]);
}

async function lockStockBucket(client, farmerId, cropKey, season) {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`fa_stock:${farmerId}:${cropKey}:${season}`]);
}

async function checkExistingByClientTx(client, tableName, farmerId, clientTxId, expectedHash) {
  const res = await client.query(
    `SELECT * FROM ${tableName} WHERE farmer_id = $1 AND client_tx_id = $2 LIMIT 1`,
    [farmerId, clientTxId]
  );
  if (!res.rows[0]) return null;
  const row = res.rows[0];
  if (row.payload_hash !== expectedHash) {
    throw new FarmAccountError(
      'Duplicate save key was reused with different record values.',
      409,
      'IDEMPOTENCY_CONFLICT'
    );
  }
  return row;
}

async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw err;
  } finally {
    client.release();
  }
}

async function recordHarvest(pool, farmerId, input) {
  const { cropName } = normalizeCrop(input.cropName);
  const season = normalizeSeason(input.season);
  const harvestDate = normalizeIsoDate(input.harvestDate, 'harvestDate');
  const { unit, inputQtyStr } = convertToKilogramsExact(input.quantity, input.unit);
  const plotId = input.plotId ? String(input.plotId).trim() : null;
  if (plotId && !UUID_RE.test(plotId)) {
    throw new FarmAccountError('plotId must be a valid UUID.', 400);
  }
  const clientTxId = requireClientTxId(input.clientTxId);
  const payloadHash = stableHash({
    kind: 'harvest', cropName: cropName.toLowerCase(), season, plotId, harvestDate, inputQtyStr, unit
  });

  return withTransaction(pool, async (client) => {
    await lockIdempotencyKey(client, farmerId, clientTxId);
    const existing = await checkExistingByClientTx(client, 'farm_accounts_harvests', farmerId, clientTxId, payloadHash);
    if (existing) return { deduplicated: true, harvest: existing };

    if (plotId) {
      const pRes = await client.query(
        `SELECT id FROM farm_plots WHERE id = $1 AND farmer_id = $2 LIMIT 1`,
        [plotId, farmerId]
      );
      if (!pRes.rows[0]) {
        throw new FarmAccountError('Plot not found for this farmer.', 404, 'CROSS_FARMER_OR_MISSING');
      }
    }

    const ins = await client.query(
      `INSERT INTO farm_accounts_harvests (
        farmer_id, crop_name, season, plot_id, harvest_date, input_quantity, input_unit, client_tx_id, payload_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [farmerId, cropName, season, plotId, harvestDate, inputQtyStr, unit, clientTxId, payloadHash]
    );
    return { deduplicated: false, harvest: ins.rows[0] };
  });
}

async function allocateFifoHarvestSlices(client, farmerId, cropKey, season, eventDate, neededKgScaled3) {
  await lockStockBucket(client, farmerId, cropKey, season);

  const lotsRes = await client.query(
    `SELECT h.id, h.harvest_date, h.quantity_kg,
            COALESCE((
              SELECT SUM(a.allocated_kg)
              FROM farm_accounts_stock_allocations a
              WHERE a.harvest_id = h.id AND a.status = 'active'
            ), 0)::numeric(14,3) AS used_kg
     FROM farm_accounts_harvests h
     WHERE h.farmer_id = $1
       AND h.crop_key = $2
       AND h.season = $3
       AND h.status = 'active'
       AND h.harvest_date <= $4
     ORDER BY h.harvest_date ASC, h.created_at ASC, h.id ASC
     FOR UPDATE`,
    [farmerId, cropKey, season, eventDate]
  );

  let remainingNeeded = neededKgScaled3;
  let totalAvailable = 0n;
  const slices = [];

  for (const lot of lotsRes.rows) {
    const lotKg = parseExactDecimalToScaledBigInt(lot.quantity_kg, 3, 'lot_kg', { allowZero: true }).scaled;
    const usedKg = parseExactDecimalToScaledBigInt(lot.used_kg, 3, 'used_kg', { allowZero: true }).scaled;
    const lotRem = lotKg - usedKg;
    if (lotRem <= 0n) continue;
    totalAvailable += lotRem;
    if (remainingNeeded > 0n) {
      const take = remainingNeeded < lotRem ? remainingNeeded : lotRem;
      slices.push({ harvestId: lot.id, allocatedKgStr: formatScaledBigInt(take, 3) });
      remainingNeeded -= take;
    }
  }

  if (remainingNeeded > 0n) {
    throw new FarmAccountError(
      `Insufficient stock for ${cropKey} (${season}) harvested on or before ${eventDate}: ` +
      `requested ${formatScaledBigInt(neededKgScaled3, 3)} kg, available ${formatScaledBigInt(totalAvailable, 3)} kg.`,
      400,
      'INSUFFICIENT_STOCK'
    );
  }
  return slices;
}

async function recordSaleFifo(pool, farmerId, input) {
  const { cropName, cropKey } = normalizeCrop(input.cropName);
  const season = normalizeSeason(input.season);
  const saleDate = normalizeIsoDate(input.saleDate, 'saleDate');
  const { unit, inputQtyStr, kgScaled3 } = convertToKilogramsExact(input.quantity, input.unit);
  const price = parseExactDecimalToScaledBigInt(input.pricePerUnit, 2, 'pricePerUnit');
  const buyerName = String(input.buyerName || '').trim().slice(0, 150);
  const clientTxId = requireClientTxId(input.clientTxId);

  const payloadHash = stableHash({
    kind: 'sale', cropName: cropKey, season, saleDate, inputQtyStr, unit, pricePerUnit: price.str, buyerName
  });

  return withTransaction(pool, async (client) => {
    await lockIdempotencyKey(client, farmerId, clientTxId);
    const existing = await checkExistingByClientTx(client, 'farm_accounts_sales', farmerId, clientTxId, payloadHash);
    if (existing) {
      const allocRes = await client.query(
        `SELECT * FROM farm_accounts_stock_allocations WHERE sale_id = $1 ORDER BY created_at ASC, id ASC`,
        [existing.id]
      );
      return { deduplicated: true, sale: existing, allocations: allocRes.rows };
    }

    const slices = await allocateFifoHarvestSlices(client, farmerId, cropKey, season, saleDate, kgScaled3);

    const insSale = await client.query(
      `INSERT INTO farm_accounts_sales (
        farmer_id, crop_name, season, sale_date, input_quantity, input_unit, price_per_unit, buyer_name, client_tx_id, payload_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [farmerId, cropName, season, saleDate, inputQtyStr, unit, price.str, buyerName, clientTxId, payloadHash]
    );
    const sale = insSale.rows[0];

    const allocations = [];
    for (const s of slices) {
      const insAlloc = await client.query(
        `INSERT INTO farm_accounts_stock_allocations (
          farmer_id, crop_key, season, harvest_id, source_type, sale_id, event_date, allocated_kg
        ) VALUES ($1, $2, $3, $4, 'sale', $5, $6, $7)
        RETURNING *`,
        [farmerId, cropKey, season, s.harvestId, sale.id, saleDate, s.allocatedKgStr]
      );
      allocations.push(insAlloc.rows[0]);
    }

    return { deduplicated: false, sale, allocations };
  });
}

async function recordStockUseFifo(pool, farmerId, input) {
  const useType = String(input.useType || '').trim();
  if (!ALLOWED_USE_TYPES.includes(useType)) {
    throw new FarmAccountError(`useType must be one of: ${ALLOWED_USE_TYPES.join(', ')}.`, 400);
  }
  const { cropName, cropKey } = normalizeCrop(input.cropName);
  const season = normalizeSeason(input.season);
  const useDate = normalizeIsoDate(input.useDate, 'useDate');
  const { unit, inputQtyStr, kgScaled3 } = convertToKilogramsExact(input.quantity, input.unit);
  const reason = String(input.reason || '').trim();
  if (reason.length < 2) {
    throw new FarmAccountError('Reason is required (at least 2 characters).', 400);
  }
  const clientTxId = requireClientTxId(input.clientTxId);

  const payloadHash = stableHash({
    kind: 'stock_use', useType, cropName: cropKey, season, useDate, inputQtyStr, unit, reason
  });

  return withTransaction(pool, async (client) => {
    await lockIdempotencyKey(client, farmerId, clientTxId);
    const existing = await checkExistingByClientTx(client, 'farm_accounts_stock_uses', farmerId, clientTxId, payloadHash);
    if (existing) {
      const allocRes = await client.query(
        `SELECT * FROM farm_accounts_stock_allocations WHERE stock_use_id = $1 ORDER BY created_at ASC, id ASC`,
        [existing.id]
      );
      return { deduplicated: true, stockUse: existing, allocations: allocRes.rows };
    }

    const slices = await allocateFifoHarvestSlices(client, farmerId, cropKey, season, useDate, kgScaled3);

    const insUse = await client.query(
      `INSERT INTO farm_accounts_stock_uses (
        farmer_id, use_type, crop_name, season, use_date, input_quantity, input_unit, reason, client_tx_id, payload_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [farmerId, useType, cropName, season, useDate, inputQtyStr, unit, reason, clientTxId, payloadHash]
    );
    const stockUse = insUse.rows[0];

    const allocations = [];
    for (const s of slices) {
      const insAlloc = await client.query(
        `INSERT INTO farm_accounts_stock_allocations (
          farmer_id, crop_key, season, harvest_id, source_type, stock_use_id, event_date, allocated_kg
        ) VALUES ($1, $2, $3, $4, 'own_use_or_loss', $5, $6, $7)
        RETURNING *`,
        [farmerId, cropKey, season, s.harvestId, stockUse.id, useDate, s.allocatedKgStr]
      );
      allocations.push(insAlloc.rows[0]);
    }

    return { deduplicated: false, stockUse, allocations };
  });
}

async function recordPayment(pool, farmerId, input) {
  const saleId = String(input.saleId || '').trim();
  if (!UUID_RE.test(saleId)) {
    throw new FarmAccountError('Valid saleId is required.', 400);
  }
  const amount = parseExactDecimalToScaledBigInt(input.amountInr, 2, 'amountInr');
  const paymentDate = normalizeIsoDate(input.paymentDate, 'paymentDate');
  const method = String(input.method || '').trim().toLowerCase();
  if (!ALLOWED_PAYMENT_METHODS.includes(method)) {
    throw new FarmAccountError(`method must be one of: ${ALLOWED_PAYMENT_METHODS.join(', ')}.`, 400);
  }
  const note = String(input.note || '').trim().slice(0, 400);
  const clientTxId = requireClientTxId(input.clientTxId);
  const payloadHash = stableHash({ kind: 'payment', saleId, amountInr: amount.str, paymentDate, method, note });

  return withTransaction(pool, async (client) => {
    await lockIdempotencyKey(client, farmerId, clientTxId);
    const existing = await checkExistingByClientTx(client, 'farm_accounts_payments', farmerId, clientTxId, payloadHash);
    if (existing) return { deduplicated: true, payment: existing };

    const ins = await client.query(
      `INSERT INTO farm_accounts_payments (
        farmer_id, sale_id, amount_inr, payment_date, method, note, client_tx_id, payload_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [farmerId, saleId, amount.str, paymentDate, method, note, clientTxId, payloadHash]
    );
    return { deduplicated: false, payment: ins.rows[0] };
  });
}

async function recordExpense(pool, farmerId, input) {
  const category = String(input.category || '').trim();
  if (!ALLOWED_EXPENSE_CATEGORIES.includes(category)) {
    throw new FarmAccountError(`category must be one of: ${ALLOWED_EXPENSE_CATEGORIES.join(', ')}.`, 400);
  }
  const amount = parseExactDecimalToScaledBigInt(input.amountInr, 2, 'amountInr');
  const expenseDate = normalizeIsoDate(input.expenseDate, 'expenseDate');
  const { cropName, cropKey } = normalizeCrop(input.cropName);
  const season = normalizeSeason(input.season);
  const note = String(input.note || '').trim().slice(0, 400);
  const clientTxId = requireClientTxId(input.clientTxId);
  const payloadHash = stableHash({
    kind: 'expense', category, amountInr: amount.str, expenseDate, cropName: cropKey, season, note
  });

  return withTransaction(pool, async (client) => {
    await lockIdempotencyKey(client, farmerId, clientTxId);
    const existing = await checkExistingByClientTx(client, 'farm_accounts_expenses', farmerId, clientTxId, payloadHash);
    if (existing) return { deduplicated: true, expense: existing };

    const ins = await client.query(
      `INSERT INTO farm_accounts_expenses (
        farmer_id, category, amount_inr, expense_date, crop_name, season, note, client_tx_id, payload_hash
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [farmerId, category, amount.str, expenseDate, cropName, season, note, clientTxId, payloadHash]
    );
    return { deduplicated: false, expense: ins.rows[0] };
  });
}

const CANCEL_TABLE_MAP = {
  harvest: 'farm_accounts_harvests',
  sale: 'farm_accounts_sales',
  stock_use: 'farm_accounts_stock_uses',
  payment: 'farm_accounts_payments',
  expense: 'farm_accounts_expenses'
};

async function cancelRecord(pool, farmerId, { recordType, id, cancelReason, cancelTxId }) {
  const tableName = CANCEL_TABLE_MAP[recordType];
  if (!tableName) throw new FarmAccountError('Invalid recordType for cancellation.', 400);
  if (!UUID_RE.test(String(id || ''))) throw new FarmAccountError('Valid record id is required.', 400);
  const reason = String(cancelReason || '').trim();
  if (reason.length < 3) throw new FarmAccountError('cancelReason must be at least 3 characters.', 400);
  const txId = requireClientTxId(cancelTxId, 'cancelTxId');

  return withTransaction(pool, async (client) => {
    await lockIdempotencyKey(client, farmerId, `cancel:${txId}`);
    const existingCancel = await client.query(
      `SELECT * FROM ${tableName} WHERE farmer_id = $1 AND cancel_tx_id = $2 LIMIT 1`,
      [farmerId, txId]
    );
    if (existingCancel.rows[0]) {
      return { deduplicated: true, record: existingCancel.rows[0] };
    }

    const rowRes = await client.query(
      `SELECT * FROM ${tableName} WHERE id = $1 AND farmer_id = $2 FOR UPDATE`,
      [id, farmerId]
    );
    if (!rowRes.rows[0]) {
      throw new FarmAccountError('Record not found for this farmer.', 404, 'CROSS_FARMER_OR_MISSING');
    }
    if (rowRes.rows[0].status === 'cancelled') {
      throw new FarmAccountError('Record is already cancelled.', 409, 'ALREADY_CANCELLED');
    }

    const upd = await client.query(
      `UPDATE ${tableName}
       SET status = 'cancelled', cancel_reason = $3, cancelled_at = NOW(), cancel_tx_id = $4
       WHERE id = $1 AND farmer_id = $2
       RETURNING *`,
      [id, farmerId, reason, txId]
    );
    return { deduplicated: false, record: upd.rows[0] };
  });
}

async function getSummaryByCropSeason(pool, farmerId) {
  const res = await pool.query(
    `WITH h AS (
       SELECT crop_key, MIN(crop_name) AS crop_name, season,
              SUM(quantity_kg)::numeric(14,3) AS harvested_kg
       FROM farm_accounts_harvests
       WHERE farmer_id = $1 AND status = 'active'
       GROUP BY crop_key, season
     ),
     s AS (
       SELECT crop_key, MIN(crop_name) AS crop_name, season,
              SUM(quantity_kg)::numeric(14,3) AS sold_kg,
              SUM(sale_amount_inr)::numeric(14,2) AS sales_amount_inr
       FROM farm_accounts_sales
       WHERE farmer_id = $1 AND status = 'active'
       GROUP BY crop_key, season
     ),
     p AS (
       SELECT s.crop_key, s.season,
              COALESCE(SUM(pay.amount_inr), 0)::numeric(14,2) AS money_received_inr
       FROM farm_accounts_payments pay
       JOIN farm_accounts_sales s ON s.id = pay.sale_id AND s.farmer_id = pay.farmer_id
       WHERE pay.farmer_id = $1 AND pay.status = 'active' AND s.status = 'active'
       GROUP BY s.crop_key, s.season
     ),
     u AS (
       SELECT crop_key, MIN(crop_name) AS crop_name, season,
              COALESCE(SUM(quantity_kg) FILTER (WHERE use_type = 'own_use'), 0)::numeric(14,3) AS own_use_kg,
              COALESCE(SUM(quantity_kg) FILTER (WHERE use_type = 'loss'), 0)::numeric(14,3) AS loss_kg
       FROM farm_accounts_stock_uses
       WHERE farmer_id = $1 AND status = 'active'
       GROUP BY crop_key, season
     ),
     e AS (
       SELECT crop_key, MIN(crop_name) AS crop_name, season,
              SUM(amount_inr)::numeric(14,2) AS expenses_inr
       FROM farm_accounts_expenses
       WHERE farmer_id = $1 AND status = 'active'
       GROUP BY crop_key, season
     ),
     keys AS (
       SELECT crop_key, season FROM h
       UNION SELECT crop_key, season FROM s
       UNION SELECT crop_key, season FROM u
       UNION SELECT crop_key, season FROM e
     )
     SELECT
       k.crop_key,
       COALESCE(h.crop_name, s.crop_name, u.crop_name, e.crop_name) AS crop_name,
       k.season,
       COALESCE(h.harvested_kg, 0)::numeric(14,3) AS harvested_kg,
       COALESCE(s.sold_kg, 0)::numeric(14,3) AS sold_kg,
       COALESCE(u.own_use_kg, 0)::numeric(14,3) AS own_use_kg,
       COALESCE(u.loss_kg, 0)::numeric(14,3) AS loss_kg,
       (COALESCE(h.harvested_kg, 0) - COALESCE(s.sold_kg, 0) - COALESCE(u.own_use_kg, 0) - COALESCE(u.loss_kg, 0))::numeric(14,3) AS stock_left_kg,
       COALESCE(s.sales_amount_inr, 0)::numeric(14,2) AS sales_amount_inr,
       COALESCE(p.money_received_inr, 0)::numeric(14,2) AS money_received_inr,
       (COALESCE(s.sales_amount_inr, 0) - COALESCE(p.money_received_inr, 0))::numeric(14,2) AS money_pending_inr,
       COALESCE(e.expenses_inr, 0)::numeric(14,2) AS expenses_inr,
       (COALESCE(p.money_received_inr, 0) - COALESCE(e.expenses_inr, 0))::numeric(14,2) AS cash_balance_inr,
       (COALESCE(s.sales_amount_inr, 0) - COALESCE(e.expenses_inr, 0))::numeric(14,2) AS sales_minus_expenses_inr
     FROM keys k
     LEFT JOIN h ON h.crop_key = k.crop_key AND h.season = k.season
     LEFT JOIN s ON s.crop_key = k.crop_key AND s.season = k.season
     LEFT JOIN p ON p.crop_key = k.crop_key AND p.season = k.season
     LEFT JOIN u ON u.crop_key = k.crop_key AND u.season = k.season
     LEFT JOIN e ON e.crop_key = k.crop_key AND e.season = k.season
     ORDER BY crop_name ASC, k.season ASC`,
    [farmerId]
  );
  return res.rows;
}

function sumExactDecimals(values, decimals) {
  const base = 10n ** BigInt(decimals);
  let total = 0n;
  for (const val of values) {
    const s = String(val ?? '0').trim();
    const neg = s.startsWith('-');
    const clean = neg ? s.slice(1) : s;
    const [iPart, fRaw = ''] = clean.split('.');
    const scaled = BigInt(iPart || '0') * base + BigInt(fRaw.slice(0, decimals).padEnd(decimals, '0'));
    total += neg ? -scaled : scaled;
  }
  return formatScaledBigInt(total, decimals);
}

async function getSummaryWithTotals(pool, farmerId) {
  const rows = await getSummaryByCropSeason(pool, farmerId);
  const totals = {
    harvested_kg: sumExactDecimals(rows.map(r => r.harvested_kg), 3),
    sold_kg: sumExactDecimals(rows.map(r => r.sold_kg), 3),
    own_use_kg: sumExactDecimals(rows.map(r => r.own_use_kg), 3),
    loss_kg: sumExactDecimals(rows.map(r => r.loss_kg), 3),
    stock_left_kg: sumExactDecimals(rows.map(r => r.stock_left_kg), 3),
    sales_amount_inr: sumExactDecimals(rows.map(r => r.sales_amount_inr), 2),
    money_received_inr: sumExactDecimals(rows.map(r => r.money_received_inr), 2),
    money_pending_inr: sumExactDecimals(rows.map(r => r.money_pending_inr), 2),
    expenses_inr: sumExactDecimals(rows.map(r => r.expenses_inr), 2),
    cash_balance_inr: sumExactDecimals(rows.map(r => r.cash_balance_inr), 2),
    sales_minus_expenses_inr: sumExactDecimals(rows.map(r => r.sales_minus_expenses_inr), 2)
  };
  return {
    rows,
    totals,
    accountingNote: 'Unsold crop and unpaid family work are not counted.'
  };
}

async function getOptions(pool, farmerId) {
  const [plotsRes, stockRes] = await Promise.all([
    pool.query(
      `SELECT id, name, crop_name, area_acres
       FROM farm_plots
       WHERE farmer_id = $1
       ORDER BY created_at DESC`,
      [farmerId]
    ),
    pool.query(
      `SELECT h.crop_key, MIN(h.crop_name) AS crop_name, h.season,
              SUM(h.quantity_kg)::numeric(14,3) AS harvested_kg,
              (SUM(h.quantity_kg) - COALESCE(SUM(alloc.used_kg), 0))::numeric(14,3) AS stock_left_kg
       FROM farm_accounts_harvests h
       LEFT JOIN (
         SELECT harvest_id, SUM(allocated_kg)::numeric(14,3) AS used_kg
         FROM farm_accounts_stock_allocations
         WHERE farmer_id = $1 AND status = 'active'
         GROUP BY harvest_id
       ) alloc ON alloc.harvest_id = h.id
       WHERE h.farmer_id = $1 AND h.status = 'active'
       GROUP BY h.crop_key, h.season
       ORDER BY crop_name ASC, h.season ASC`,
      [farmerId]
    )
  ]);

  return {
    plots: plotsRes.rows,
    availableStocks: stockRes.rows,
    seasons: ALLOWED_SEASONS,
    units: ALLOWED_UNITS,
    useTypes: ALLOWED_USE_TYPES,
    paymentMethods: ALLOWED_PAYMENT_METHODS,
    expenseCategories: ALLOWED_EXPENSE_CATEGORIES
  };
}

async function listRecords(pool, farmerId, filters = {}) {
  const statusFilter = ['active', 'cancelled'].includes(String(filters.status || '').toLowerCase())
    ? String(filters.status).toLowerCase()
    : 'all';
  const cropKeyFilter = filters.cropName ? String(filters.cropName).trim().toLowerCase() : null;
  const seasonFilter = filters.season ? normalizeSeason(filters.season) : null;
  const typeFilter = filters.type ? String(filters.type).trim().toLowerCase() : null;
  const allowedTypes = ['harvest', 'sale', 'payment', 'expense', 'stock_use'];
  if (typeFilter && !allowedTypes.includes(typeFilter)) {
    throw new FarmAccountError(`type filter must be one of: ${allowedTypes.join(', ')}.`, 400);
  }

  const want = (k) => !typeFilter || typeFilter === k;

  const [harvestsRes, salesRes, paymentsRes, expensesRes, usesRes] = await Promise.all([
    want('harvest')
      ? pool.query(
          `WITH alloc_agg AS (
             SELECT harvest_id, SUM(allocated_kg)::numeric(14,3) AS used_kg
             FROM farm_accounts_stock_allocations
             WHERE farmer_id = $1 AND status = 'active'
             GROUP BY harvest_id
           )
           SELECT h.*, fp.name AS plot_name,
                  COALESCE(a.used_kg, 0)::numeric(14,3) AS used_kg,
                  (h.quantity_kg - COALESCE(a.used_kg, 0))::numeric(14,3) AS stock_left_kg
           FROM farm_accounts_harvests h
           LEFT JOIN farm_plots fp ON fp.id = h.plot_id AND fp.farmer_id = h.farmer_id
           LEFT JOIN alloc_agg a ON a.harvest_id = h.id
           WHERE h.farmer_id = $1
             AND ($2 = 'all' OR h.status = $2)
             AND ($3::text IS NULL OR h.crop_key = $3)
             AND ($4::text IS NULL OR h.season = $4)
           ORDER BY h.harvest_date DESC, h.created_at DESC
           LIMIT 300`,
          [farmerId, statusFilter, cropKeyFilter, seasonFilter]
        )
      : Promise.resolve({ rows: [] }),
    want('sale')
      ? pool.query(
          `WITH pay_agg AS (
             SELECT sale_id, SUM(amount_inr)::numeric(14,2) AS paid_inr
             FROM farm_accounts_payments
             WHERE farmer_id = $1 AND status = 'active'
             GROUP BY sale_id
           ),
           alloc_agg AS (
             SELECT a.sale_id,
                    json_agg(json_build_object(
                      'harvest_id', a.harvest_id,
                      'harvest_date', h.harvest_date,
                      'allocated_kg', a.allocated_kg,
                      'status', a.status
                    ) ORDER BY h.harvest_date ASC, h.created_at ASC) AS allocations
             FROM farm_accounts_stock_allocations a
             JOIN farm_accounts_harvests h ON h.id = a.harvest_id
             WHERE a.farmer_id = $1 AND a.sale_id IS NOT NULL
             GROUP BY a.sale_id
           )
           SELECT s.*,
                  COALESCE(p.paid_inr, 0)::numeric(14,2) AS paid_inr,
                  (s.sale_amount_inr - COALESCE(p.paid_inr, 0))::numeric(14,2) AS pending_inr,
                  COALESCE(al.allocations, '[]'::json) AS allocations
           FROM farm_accounts_sales s
           LEFT JOIN pay_agg p ON p.sale_id = s.id
           LEFT JOIN alloc_agg al ON al.sale_id = s.id
           WHERE s.farmer_id = $1
             AND ($2 = 'all' OR s.status = $2)
             AND ($3::text IS NULL OR s.crop_key = $3)
             AND ($4::text IS NULL OR s.season = $4)
           ORDER BY s.sale_date DESC, s.created_at DESC
           LIMIT 300`,
          [farmerId, statusFilter, cropKeyFilter, seasonFilter]
        )
      : Promise.resolve({ rows: [] }),
    want('payment')
      ? pool.query(
          `SELECT p.*, s.crop_name, s.season, s.sale_date, s.sale_amount_inr, s.buyer_name, s.status AS sale_status
           FROM farm_accounts_payments p
           JOIN farm_accounts_sales s ON s.id = p.sale_id AND s.farmer_id = p.farmer_id
           WHERE p.farmer_id = $1
             AND ($2 = 'all' OR p.status = $2)
             AND ($3::text IS NULL OR s.crop_key = $3)
             AND ($4::text IS NULL OR s.season = $4)
           ORDER BY p.payment_date DESC, p.created_at DESC
           LIMIT 300`,
          [farmerId, statusFilter, cropKeyFilter, seasonFilter]
        )
      : Promise.resolve({ rows: [] }),
    want('expense')
      ? pool.query(
          `SELECT e.*
           FROM farm_accounts_expenses e
           WHERE e.farmer_id = $1
             AND ($2 = 'all' OR e.status = $2)
             AND ($3::text IS NULL OR e.crop_key = $3)
             AND ($4::text IS NULL OR e.season = $4)
           ORDER BY e.expense_date DESC, e.created_at DESC
           LIMIT 300`,
          [farmerId, statusFilter, cropKeyFilter, seasonFilter]
        )
      : Promise.resolve({ rows: [] }),
    want('stock_use')
      ? pool.query(
          `WITH alloc_agg AS (
             SELECT a.stock_use_id,
                    json_agg(json_build_object(
                      'harvest_id', a.harvest_id,
                      'harvest_date', h.harvest_date,
                      'allocated_kg', a.allocated_kg,
                      'status', a.status
                    ) ORDER BY h.harvest_date ASC, h.created_at ASC) AS allocations
             FROM farm_accounts_stock_allocations a
             JOIN farm_accounts_harvests h ON h.id = a.harvest_id
             WHERE a.farmer_id = $1 AND a.stock_use_id IS NOT NULL
             GROUP BY a.stock_use_id
           )
           SELECT u.*,
                  COALESCE(al.allocations, '[]'::json) AS allocations
           FROM farm_accounts_stock_uses u
           LEFT JOIN alloc_agg al ON al.stock_use_id = u.id
           WHERE u.farmer_id = $1
             AND ($2 = 'all' OR u.status = $2)
             AND ($3::text IS NULL OR u.crop_key = $3)
             AND ($4::text IS NULL OR u.season = $4)
           ORDER BY u.use_date DESC, u.created_at DESC
           LIMIT 300`,
          [farmerId, statusFilter, cropKeyFilter, seasonFilter]
        )
      : Promise.resolve({ rows: [] })
  ]);

  return {
    harvests: harvestsRes.rows,
    sales: salesRes.rows,
    payments: paymentsRes.rows,
    expenses: expensesRes.rows,
    stockUses: usesRes.rows
  };
}

module.exports = {
  ALLOWED_SEASONS,
  ALLOWED_UNITS,
  ALLOWED_USE_TYPES,
  ALLOWED_PAYMENT_METHODS,
  ALLOWED_EXPENSE_CATEGORIES,
  FarmAccountError,
  convertToKilogramsExact,
  recordHarvest,
  recordSaleFifo,
  recordStockUseFifo,
  recordPayment,
  recordExpense,
  cancelRecord,
  getSummaryByCropSeason,
  getSummaryWithTotals,
  getOptions,
  listRecords
};
