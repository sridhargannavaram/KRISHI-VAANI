const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { runAlertGuardCheck } = require('../scheduler/alertGuard');

// Helper middleware to strictly verify CRON_SECRET using constant-time comparison
function verifyCronSecret(req, res, next) {
    const authHeader = req.headers['authorization'];
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const providedSecret = bearerToken || req.headers['x-cron-secret'];

    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || !providedSecret) {
        return res.status(401).json({
            success: false,
            error: 'Unauthorized: Valid CRON_SECRET is required to trigger cron tasks.'
        });
    }

    const a = Buffer.from(String(providedSecret), 'utf8');
    const b = Buffer.from(String(cronSecret), 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({
            success: false,
            error: 'Unauthorized: Valid CRON_SECRET is required to trigger cron tasks.'
        });
    }
    next();
}

/**
 * GET /api/cron/alerts
 * Triggered automatically by Vercel Cron (Authorization: Bearer <CRON_SECRET>)
 */
router.get('/alerts', verifyCronSecret, async (req, res) => {
    try {
        console.log('⏰ /api/cron/alerts triggered with verified CRON_SECRET');
        const stats = await runAlertGuardCheck();
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            source: 'vercel-cron',
            stats
        });
    } catch (err) {
        console.error('Error in /api/cron/alerts:', err);
        res.status(500).json({
            success: false,
            error: 'Failed to complete AlertGuard check',
            message: err.message
        });
    }
});

// POST /api/cron/alerts
router.post('/alerts', verifyCronSecret, async (req, res) => {
    try {
        const stats = await runAlertGuardCheck();
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            stats
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: err.message
        });
    }
});

/**
 * GET /api/cron/weather-alerts
 * Alias for /alerts — can be used as the Vercel Cron target
 */
router.get('/weather-alerts', verifyCronSecret, async (req, res) => {
    const startTime = Date.now();
    try {
        console.log('⏰ /api/cron/weather-alerts triggered with verified CRON_SECRET');
        const stats = await runAlertGuardCheck();
        res.json({
            success: true,
            timestamp: new Date().toISOString(),
            source: 'vercel-cron',
            endpoint: 'weather-alerts',
            durationMs: Date.now() - startTime,
            stats
        });
    } catch (err) {
        console.error('Error in /api/cron/weather-alerts:', err);
        res.status(500).json({
            success: false,
            error: 'Failed to complete weather alert check',
            message: err.message
        });
    }
});

module.exports = router;
