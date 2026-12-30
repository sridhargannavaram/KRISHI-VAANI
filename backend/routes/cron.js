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

function resolveCronTriggerSource(req) {
    const ua = String(req?.headers?.['user-agent'] || '').trim().toLowerCase();
    return ua.startsWith('vercel-cron/') ? 'vercel-cron' : 'manual-cron-secret';
}

function buildCronRunOptions(req, startTime) {
    const batchSizeParam = parseInt(req.query?.batchSize, 10);
    const softDeadlineParam = parseInt(req.query?.softDeadlineMs, 10);
    return {
        batchSize: (!isNaN(batchSizeParam) && batchSizeParam > 0) ? Math.min(batchSizeParam, 100) : 25,
        softDeadlineMs: (!isNaN(softDeadlineParam) && softDeadlineParam >= 5000) ? Math.min(softDeadlineParam, 45000) : 42000,
        triggerSource: resolveCronTriggerSource(req),
        resume: req.query?.resume !== 'false',
        startedAtMs: startTime
    };
}

/**
 * GET /api/cron/alerts
 * Triggered automatically by Vercel Cron (Authorization: Bearer <CRON_SECRET>)
 */
router.get('/alerts', verifyCronSecret, async (req, res) => {
    const startTime = Date.now();
    try {
        console.log('⏰ /api/cron/alerts triggered with verified CRON_SECRET');
        const runOpts = buildCronRunOptions(req, startTime);
        const stats = await runAlertGuardCheck(runOpts);
        res.json({
            success: stats.lockAcquired !== false || Boolean(stats.duplicatePrevented),
            timestamp: new Date().toISOString(),
            source: runOpts.triggerSource,
            durationMs: Date.now() - startTime,
            stats
        });
    } catch (err) {
        console.error('Error in /api/cron/alerts:', err);
        res.status(500).json({
            success: false,
            error: 'Failed to complete AlertGuard check'
        });
    }
});

// POST /api/cron/alerts
router.post('/alerts', verifyCronSecret, async (req, res) => {
    const startTime = Date.now();
    try {
        const runOpts = buildCronRunOptions(req, startTime);
        const stats = await runAlertGuardCheck(runOpts);
        res.json({
            success: stats.lockAcquired !== false || Boolean(stats.duplicatePrevented),
            timestamp: new Date().toISOString(),
            source: runOpts.triggerSource,
            durationMs: Date.now() - startTime,
            stats
        });
    } catch (err) {
        console.error('Error in POST /api/cron/alerts:', err);
        res.status(500).json({
            success: false,
            error: 'Failed to complete AlertGuard check'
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
        const runOpts = buildCronRunOptions(req, startTime);
        const stats = await runAlertGuardCheck(runOpts);
        res.json({
            success: stats.lockAcquired !== false || Boolean(stats.duplicatePrevented),
            timestamp: new Date().toISOString(),
            source: runOpts.triggerSource,
            endpoint: 'weather-alerts',
            durationMs: Date.now() - startTime,
            stats
        });
    } catch (err) {
        console.error('Error in /api/cron/weather-alerts:', err);
        res.status(500).json({
            success: false,
            error: 'Failed to complete weather alert check'
        });
    }
});

module.exports = router;
