const express = require('express');
const defaultDb = require('../config/db');
const { requireFarmerAuth: defaultRequireFarmerAuth } = require('../middleware/farmerAuth');
const svc = require('../services/farmAccountsService');

function sendError(res, err) {
  if (err instanceof svc.FarmAccountError) {
    return res.status(err.status).json({
      success: false,
      error: err.message,
      code: err.code
    });
  }
  if (err && (err.code === 'P0001' || err.code === '23514' || err.code === '23503' || err.code === '22P02')) {
    return res.status(400).json({
      success: false,
      error: err.message || 'Invalid Farm Accounts operation.'
    });
  }
  if (err && err.code === '23505') {
    return res.status(409).json({
      success: false,
      error: 'Duplicate transaction detected.'
    });
  }
  console.error('Farm Accounts API error:', err?.message || err);
  return res.status(500).json({
    success: false,
    error: 'Internal server error processing Farm Accounts request.'
  });
}

function createFarmAccountsRouter({ pool = defaultDb.pool, requireFarmerAuth = defaultRequireFarmerAuth } = {}) {
  const router = express.Router();

  // Security Rule: Every endpoint requires farmer JWT; farmerId ALWAYS comes strictly from req.farmerId (never request body/query/params).
  router.use(requireFarmerAuth);

  router.get('/options', async (req, res) => {
    try {
      const data = await svc.getOptions(pool, req.farmerId);
      return res.json({ success: true, ...data });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.get('/records', async (req, res) => {
    try {
      const data = await svc.listRecords(pool, req.farmerId, {
        type: req.query.type,
        cropName: req.query.cropName,
        season: req.query.season,
        status: req.query.status
      });
      return res.json({ success: true, ...data });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.get('/summary', async (req, res) => {
    try {
      const data = await svc.getSummaryWithTotals(pool, req.farmerId);
      return res.json({ success: true, ...data });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/harvests', async (req, res) => {
    try {
      const out = await svc.recordHarvest(pool, req.farmerId, {
        cropName: req.body?.cropName,
        season: req.body?.season,
        plotId: req.body?.plotId,
        harvestDate: req.body?.harvestDate,
        quantity: req.body?.quantity,
        unit: req.body?.unit,
        clientTxId: req.body?.clientTxId
      });
      return res.status(out.deduplicated ? 200 : 201).json({ success: true, ...out });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/sales', async (req, res) => {
    try {
      const out = await svc.recordSaleFifo(pool, req.farmerId, {
        cropName: req.body?.cropName,
        season: req.body?.season,
        saleDate: req.body?.saleDate,
        quantity: req.body?.quantity,
        unit: req.body?.unit,
        pricePerUnit: req.body?.pricePerUnit,
        buyerName: req.body?.buyerName,
        clientTxId: req.body?.clientTxId
      });
      return res.status(out.deduplicated ? 200 : 201).json({ success: true, ...out });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/payments', async (req, res) => {
    try {
      const out = await svc.recordPayment(pool, req.farmerId, {
        saleId: req.body?.saleId,
        amountInr: req.body?.amountInr,
        paymentDate: req.body?.paymentDate,
        method: req.body?.method,
        note: req.body?.note,
        clientTxId: req.body?.clientTxId
      });
      return res.status(out.deduplicated ? 200 : 201).json({ success: true, ...out });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/expenses', async (req, res) => {
    try {
      const out = await svc.recordExpense(pool, req.farmerId, {
        category: req.body?.category,
        amountInr: req.body?.amountInr,
        expenseDate: req.body?.expenseDate,
        cropName: req.body?.cropName,
        season: req.body?.season,
        note: req.body?.note,
        clientTxId: req.body?.clientTxId
      });
      return res.status(out.deduplicated ? 200 : 201).json({ success: true, ...out });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/stock-uses', async (req, res) => {
    try {
      const out = await svc.recordStockUseFifo(pool, req.farmerId, {
        useType: req.body?.useType,
        cropName: req.body?.cropName,
        season: req.body?.season,
        useDate: req.body?.useDate,
        quantity: req.body?.quantity,
        unit: req.body?.unit,
        reason: req.body?.reason,
        clientTxId: req.body?.clientTxId
      });
      return res.status(out.deduplicated ? 200 : 201).json({ success: true, ...out });
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post('/:recordType/:id/cancel', async (req, res) => {
    try {
      const out = await svc.cancelRecord(pool, req.farmerId, {
        recordType: req.params.recordType,
        id: req.params.id,
        cancelReason: req.body?.cancelReason,
        cancelTxId: req.body?.cancelTxId
      });
      return res.json({ success: true, ...out });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // Rule: Wrong entries are cancelled, never deleted
  router.delete('*', (req, res) => {
    return res.status(405).json({
      success: false,
      error: 'Deleting records is not allowed. Wrong entries must be cancelled instead.'
    });
  });

  return router;
}

module.exports = createFarmAccountsRouter();
module.exports.createFarmAccountsRouter = createFarmAccountsRouter;
