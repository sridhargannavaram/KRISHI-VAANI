const express = require('express');
const router = express.Router();
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');

// Rate limit: 60 per minute per IP (shared PostgreSQL store)
const mapConfigLimiter = createSharedRateLimiter('rl_v1_config_map:', {
    windowMs: 60 * 1000,
    max: 60,
    message: { error: 'Too many map configuration requests.' }
});

/**
 * GET /api/config/map
 * Returns MapTiler configuration for client-side Leaflet tile loading.
 * Strictly avoids logging the key or caching the key in logs.
 */
router.get('/map', mapConfigLimiter, (req, res) => {
    const key = process.env.MAPTILER_API_KEY;
    if (!key || !key.trim() || key.trim() === 'undefined' || key.trim() === 'null') {
        return res.status(200).json({
            tileUrl: null,
            provider: 'none'
        });
    }

    const cleanKey = key.trim();
    return res.status(200).json({
        tileUrl: `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${cleanKey}`,
        attribution: '© MapTiler © OpenStreetMap contributors',
        provider: 'maptiler'
    });
});

module.exports = router;
