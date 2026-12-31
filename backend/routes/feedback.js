const express = require('express');
const router = express.Router();
const { ipKeyGenerator } = require('express-rate-limit');
const { optionalFarmerAuth } = require('../middleware/farmerAuth');
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');
const {
  validateAndNormalizeFeedback,
  createPilotFeedback
} = require('../services/pilotFeedbackService');

// Shared PostgreSQL-backed rate limiter to prevent spam across serverless instances
const pilotFeedbackSubmitLimiter = createSharedRateLimiter('rl_v1_pilot_feedback:', {
  windowMs: 60 * 60 * 1000, // 1 hour
  max: (req) => (req.farmerId ? 10 : 6),
  keyGenerator: (req) => (req.farmerId ? `farmer_${req.farmerId}` : `ip_${ipKeyGenerator(req.ip || '0.0.0.0')}`),
  message: {
    success: false,
    rateLimited: true,
    error: 'Too many feedback submissions from this network. Please wait before submitting again.'
  }
});

/**
 * POST /api/feedback
 * Public endpoint (also attaches farmer_id when a valid farmer JWT is supplied).
 * Prevents spam, rejects Aadhaar/password/bank patterns, and deduplicates accidental retries.
 */
router.post('/', optionalFarmerAuth, pilotFeedbackSubmitLimiter, async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const validation = validateAndNormalizeFeedback(req.body);
    if (!validation.ok) {
      return res.status(validation.statusCode || 400).json({
        success: false,
        sensitiveDataRejected: Boolean(validation.sensitiveDataRejected),
        error: validation.error
      });
    }

    const result = await createPilotFeedback(validation.record, {
      farmerId: req.farmerId || null,
      ip: req.ip || ''
    });

    if (result.status === 'idempotent_replay') {
      return res.status(200).json({
        success: true,
        duplicatePrevented: true,
        feedbackId: result.id,
        submittedAt: result.createdAt,
        message: 'Your feedback was already received. Thank you!'
      });
    }

    if (result.status === 'duplicate_content') {
      return res.status(409).json({
        success: false,
        duplicatePrevented: true,
        error: 'This exact feedback was already submitted recently. Thank you for helping improve KRISHI VAANI.'
      });
    }

    return res.status(201).json({
      success: true,
      feedbackId: result.id,
      submittedAt: result.createdAt,
      message: 'Thank you! Your feedback has been saved.'
    });
  } catch (err) {
    console.error('Pilot Feedback Submit Error:', err);
    return res.status(500).json({
      success: false,
      error: 'Unable to save feedback right now. Please try again shortly.'
    });
  }
});

module.exports = router;
