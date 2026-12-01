/**
 * backend/routes/advisory.js
 * 
 * GET /api/advisory/today?lat=&lon=
 * Real, weather-driven daily agricultural status endpoint.
 * Requires farmer authentication.
 */

const express = require('express');
const router = express.Router();
const { query } = require('../config/db');
const { requireFarmerAuth } = require('../middleware/farmerAuth');
const { evaluateAgronomicRules, getSeason } = require('../services/agronomicRules');
const { generateAdvisoryCards } = require('../services/advisoryTemplateService');
const { getAdvisoryWeather, getAdvisoryForecast48h } = require('../services/weatherService');

/**
 * GET /api/advisory/today
 */
router.get('/today', requireFarmerAuth, async (req, res) => {
    try {
        const farmerId = req.farmerId;

        // Fetch farmer profile & planted crops in parallel
        const [farmerRes, cropsRes] = await Promise.all([
            query(`
                SELECT id, name, city, district, state, latitude, longitude, alert_preferences
                FROM farmers 
                WHERE id = $1
            `, [farmerId]),
            query(`
                SELECT crop_name, sowing_date, acres
                FROM farmer_crops
                WHERE farmer_id = $1
                ORDER BY created_at DESC
                LIMIT 5
            `, [farmerId]).catch(() => ({ rows: [] }))
        ]);
        const farmer = farmerRes.rows[0] || {};
        const dbCrops = cropsRes.rows || [];

        let lat = parseFloat(req.query.lat);
        let lon = parseFloat(req.query.lon);

        if (isNaN(lat) || isNaN(lon) || lat === 0 || lon === 0) {
            lat = parseFloat(farmer.latitude) || 12.9716;
            lon = parseFloat(farmer.longitude) || 77.5946;
        }

        // Parse alert_preferences for crops and sowing date
        let alertPrefs = farmer.alert_preferences;
        if (typeof alertPrefs === 'string') {
            try { alertPrefs = JSON.parse(alertPrefs); } catch(e) { alertPrefs = {}; }
        }

        const prefCrops = Array.isArray(alertPrefs?.crops) ? alertPrefs.crops : (alertPrefs?.selectedCrop ? [alertPrefs.selectedCrop] : []);
        const dbCropNames = dbCrops.map(c => c.crop_name).filter(Boolean);
        const savedCrops = dbCropNames.length > 0 ? dbCropNames : (prefCrops.length > 0 ? prefCrops : (req.query.crop ? [req.query.crop] : []));
        const primaryCrop = savedCrops[0] || req.query.crop || 'General Crop';
        const sowingDate = dbCrops[0]?.sowing_date || alertPrefs?.sowingDate || req.query.sowingDate || null;
        const district = farmer.district || farmer.city || 'Local District';

        const farmerContext = {
            crop: primaryCrop,
            sowingDate: sowingDate,
            district: district,
            state: farmer.state || ''
        };

        // Parallel fetch current weather & 48h forecast via shared weatherService
        const [currentWeather, forecast48h] = await Promise.all([
            getAdvisoryWeather(lat, lon),
            getAdvisoryForecast48h(lat, lon)
        ]);

        // Evaluate deterministic agronomic rules
        const rules = evaluateAgronomicRules(currentWeather, forecast48h, farmerContext);

        // Generate full multilingual card bundles (7 languages)
        const cardsBundle = generateAdvisoryCards(rules);

        // Determine if forecast was valid
        const forecastAvailable = Array.isArray(forecast48h) && forecast48h.length > 0;

        // Structured response containing raw numbers and verified rule outputs
        return res.json({
            success: true,
            location: {
                lat,
                lon,
                district,
                state: farmer.state || '',
                city: farmer.city || ''
            },
            season: rules.season,
            crop: {
                name: primaryCrop,
                stage: rules.crop.stage,
                daysSinceSowing: rules.crop.daysSinceSowing,
                specificDisease: rules.crop.specificDisease
            },
            forecastAvailable,
            updatedAt: new Date().toISOString(),
            raw: {
                current: {
                    temp: currentWeather.temp,
                    humidity: currentWeather.humidity,
                    windSpeedKmH: currentWeather.windSpeedKmH,
                    weatherMain: currentWeather.weatherMain,
                    rain1hMm: currentWeather.rain1hMm,
                    source: currentWeather.source
                },
                forecast24h: {
                    rainMm: rules.rain.next24h.totalMm,
                    maxProbPercent: rules.rain.next24h.maxProb,
                    category: rules.rain.next24h.category,
                    timeWindow: rules.rain.next24h.timeWindow,
                    maxTemp: rules.heat.dayMaxTemp,
                    minTemp: rules.heat.dayMinTemp
                },
                forecast48h: {
                    rainMm: rules.rain.next48h.totalMm,
                    maxProbPercent: rules.rain.next48h.maxProb,
                    category: rules.rain.next48h.category,
                    timeWindow: rules.rain.next48h.timeWindow
                },
                windMax48hKmH: rules.wind.max48hKmH,
                avgHumidity: rules.humidity_disease.avgHumidity,
                highHumidityHours: rules.humidity_disease.highHumHours
            },
            rules: {
                rainRisk: rules.rain.riskLevel,
                heatLevel: rules.heat.heatLevel,
                coldStress: rules.heat.coldStress,
                diseaseLevel: rules.humidity_disease.diseaseLevel,
                windDamageRisk: rules.wind.damageRisk,
                sprayingAllowed: rules.wind.sprayingAllowed,
                sprayingWindow: rules.spraying_window,
                irrigation: rules.irrigation,
                severity: rules.severity
            },
            cards: cardsBundle
        });
    } catch (err) {
        console.error('Error in GET /api/advisory/today:', err);
        return res.status(500).json({
            success: false,
            error: 'Failed to generate daily agricultural status advisory'
        });
    }
});

module.exports = router;
