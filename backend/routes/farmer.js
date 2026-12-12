const express = require('express');
const router = express.Router();
const axios = require('axios');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');
const notificationService = require('../services/notificationService');
const { getCurrentWeather } = require('../services/weatherService');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');
const { sanitizeText, buildSafeSayTwiml, buildSafeSmsBody } = require('../utils/twimlHelper');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

// Per-user rate limit: 5 instant checks per hour
const checkInstantLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many instant checks. Rate limit is 5 per hour.' },
    standardHeaders: true,
    legacyHeaders: false
});


// In-memory cache & in-flight deduplication for reverse geocoding (~100m precision)
const geocodeCache = new Map();
const inFlightGeocode = new Map();
const GEOCODE_TTL = 30 * 60 * 1000; // 30 minutes

function getGeocodeCacheKey(lat, lon) {
    return `${parseFloat(lat).toFixed(3)}:${parseFloat(lon).toFixed(3)}`;
}

/**
 * Helper: Reverse Geocode via OpenStreetMap Nominatim with retry, timeout & in-memory caching
 */
async function reverseGeocode(lat, lon) {
    const key = getGeocodeCacheKey(lat, lon);
    const cached = geocodeCache.get(key);
    if (cached && Date.now() < cached.expiresAt) {
        return cached.data;
    }

    if (inFlightGeocode.has(key)) {
        return await inFlightGeocode.get(key);
    }

    const fetchPromise = (async () => {
        try {
            const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&accept-language=en&addressdetails=1`;
            const response = await axios.get(url, {
                headers: {
                    'User-Agent': 'KrishiVaani-App/1.0 (Agriculture Telemetry Platform; contact@krishivaani.in)',
                    'Accept': 'application/json'
                },
                timeout: 6000
            });

            const address = response.data?.address || {};
            const state = address.state || address.state_district || '';
            const district = address.district || address.state_district || address.county || '';
            
            // Priority order for Indian urban/rural settlements
            let city = address.city || 
                       address.town || 
                       address.municipality || 
                       address.suburb || 
                       address.neighbourhood || 
                       address.residential || 
                       address.village || 
                       address.hamlet || 
                       address.city_district || 
                       district || 
                       'My Farm';
                       
            // Clean up common suffix noise if present
            if (city && typeof city === 'string') {
                city = city.replace(/ taluku?$/i, '').replace(/ district$/i, '').trim();
            }

            const village = address.village || address.hamlet || address.isolated_dwelling || '';
            const postalCode = address.postcode || '';
            const formattedAddress = response.data?.display_name || '';

            const result = {
                state,
                district,
                city,
                village,
                postalCode,
                formattedAddress,
                raw: address
            };

            geocodeCache.set(key, { data: result, expiresAt: Date.now() + GEOCODE_TTL });
            return result;
        } catch (err) {
            console.warn('⚠️ Nominatim Reverse Geocoding Error:', err.message);
            // Fallback object to avoid hard failure
            return {
                state: '',
                district: '',
                city: 'My Farm',
                village: '',
                postalCode: '',
                formattedAddress: '',
                raw: {}
            };
        } finally {
            inFlightGeocode.delete(key);
        }
    })();

    inFlightGeocode.set(key, fetchPromise);
    return await fetchPromise;
}

// In-memory cache & in-flight deduplication for location search (24 hours TTL)
const locationSearchCache = new Map();
const inFlightSearch = new Map();
const SEARCH_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

// Per-user rate limit for location search: 20 per minute
const locationSearchLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute
    max: 20,
    validate: { keyGeneratorIpFallback: false },
    keyGenerator: (req) => {
        if (req.farmerId) return `farmer_${req.farmerId}`;
        const ipObj = ipKeyGenerator(req);
        return typeof ipObj === 'string' ? ipObj : (ipObj.ip || req.ip || 'ip_unknown');
    },
    message: { success: false, error: 'Too many search requests. Limit is 20 per minute.' },
    standardHeaders: true,
    legacyHeaders: false
});

/**
 * Helper: Search locations via MapTiler (if configured) or Nominatim with 24h caching, proper User-Agent & max 5 results
 */
async function searchLocations(query) {
    let cleanQ = String(query || '').trim();
    if (cleanQ.length > 100) cleanQ = cleanQ.slice(0, 100);
    const cacheKey = cleanQ.toLowerCase();

    const cached = locationSearchCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
        return cached.data;
    }

    if (inFlightSearch.has(cacheKey)) {
        return await inFlightSearch.get(cacheKey);
    }

    const searchPromise = (async () => {
        try {
            const maptilerKey = process.env.MAPTILER_API_KEY;
            let results = [];

            if (maptilerKey) {
                // MapTiler Geocoding API
                const url = `https://api.maptiler.com/geocoding/${encodeURIComponent(cleanQ)}.json?key=${encodeURIComponent(maptilerKey)}&limit=5&country=IN&language=en`;
                const response = await axios.get(url, {
                    headers: {
                        'User-Agent': 'KrishiVaani-App/1.0 (Agriculture Telemetry Platform; contact@krishivaani.in)',
                        'Accept': 'application/json'
                    },
                    timeout: 8000
                });

                const features = response.data?.features || [];
                results = features.slice(0, 5).map(f => {
                    const coords = f.geometry?.coordinates || [0, 0];
                    const lon = coords[0];
                    const lat = coords[1];
                    const displayName = f.place_name || f.text || '';
                    
                    let city = f.text || '';
                    let state = '';
                    let district = '';

                    if (Array.isArray(f.context)) {
                        for (const ctx of f.context) {
                            if (ctx.id && ctx.id.startsWith('region')) state = ctx.text;
                            if (ctx.id && (ctx.id.startsWith('district') || ctx.id.startsWith('county'))) district = ctx.text;
                            if (ctx.id && (ctx.id.startsWith('municipality') || ctx.id.startsWith('place')) && !city) city = ctx.text;
                        }
                    }

                    return {
                        lat: parseFloat(lat),
                        lon: parseFloat(lon),
                        display_name: displayName,
                        city: city || displayName.split(',')[0].trim(),
                        district: district || '',
                        state: state || ''
                    };
                });
            } else {
                // Nominatim Fallback with strict User-Agent
                const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cleanQ)}&format=json&limit=5&countrycodes=in&accept-language=en&addressdetails=1`;
                const response = await axios.get(url, {
                    headers: {
                        'User-Agent': 'KrishiVaani-App/1.0 (Agriculture Telemetry Platform; contact@krishivaani.in)',
                        'Accept': 'application/json'
                    },
                    timeout: 8000
                });

                const rawResults = Array.isArray(response.data) ? response.data : [];
                results = rawResults.slice(0, 5).map(r => {
                    const addr = r.address || {};
                    const city = addr.city || addr.town || addr.municipality || addr.village || addr.suburb || addr.city_district || r.display_name.split(',')[0].trim();
                    const state = addr.state || addr.state_district || '';
                    const district = addr.district || addr.county || addr.state_district || '';

                    return {
                        lat: parseFloat(r.lat),
                        lon: parseFloat(r.lon),
                        display_name: r.display_name,
                        city: city,
                        district: district,
                        state: state
                    };
                });
            }

            locationSearchCache.set(cacheKey, { data: results, expiresAt: Date.now() + SEARCH_CACHE_TTL });
            return results;
        } catch (err) {
            console.warn('⚠️ Location search provider error:', err.message);
            throw err;
        } finally {
            inFlightSearch.delete(cacheKey);
        }
    })();

    inFlightSearch.set(cacheKey, searchPromise);
    return await searchPromise;
}

/**
 * GET /api/farmer/location/search
 * Proxies geocoding search (MapTiler or Nominatim), rate-limited per user/IP (20/min), capped at 100 chars, 24h cached.
 */
router.get('/location/search', optionalFarmerAuth, locationSearchLimiter, async (req, res) => {
    try {
        let q = req.query.q || req.query.query;
        if (!q || !String(q).trim()) {
            return res.status(400).json({ success: false, error: 'Query parameter "q" is required.' });
        }

        q = String(q).trim();
        if (q.length > 100) {
            q = q.slice(0, 100);
        }

        const results = await searchLocations(q);
        res.json({
            success: true,
            query: q,
            count: results.length,
            results
        });
    } catch (err) {
        res.status(502).json({ success: false, error: 'Location search provider temporarily unavailable: ' + err.message, results: [] });
    }
});
router.get('/location/reverse-geocode', optionalFarmerAuth, async (req, res) => {
    try {
        const { lat, lon } = req.query;
        if (lat === undefined || lon === undefined || isNaN(parseFloat(lat)) || isNaN(parseFloat(lon))) {
            return res.status(400).json({ success: false, error: 'Valid latitude and longitude required.' });
        }

        const latitude = parseFloat(lat);
        const longitude = parseFloat(lon);

        if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            return res.status(400).json({ success: false, error: 'Coordinates out of geographical bounds.' });
        }

        const geo = await reverseGeocode(latitude, longitude);
        res.json({
            success: true,
            location: {
                latitude,
                longitude,
                ...geo
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /api/farmer/location
 * Get authenticated farmer's saved location from database
 */
router.get('/location', requireFarmerAuth, async (req, res) => {
    try {
        const farmer = req.farmer;
        const [lng, lat] = farmer.location.coordinates;
        res.json({
            success: true,
            location: {
                latitude: lat,
                longitude: lng,
                accuracy: farmer.accuracy,
                state: farmer.state,
                district: farmer.district,
                city: farmer.city,
                village: farmer.village,
                postalCode: farmer.postalCode,
                formattedAddress: farmer.formattedAddress,
                locationSource: farmer.locationSource,
                locationUpdatedAt: farmer.locationUpdatedAt
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * PUT /api/farmer/location
 * Update farmer's authoritative location, coordinates, address & PostGIS geom
 */
router.put('/location', requireFarmerAuth, async (req, res) => {
    try {
        const latRaw = req.body.lat !== undefined ? req.body.lat : req.body.latitude;
        const lngRaw = req.body.lng !== undefined ? req.body.lng : (req.body.lon !== undefined ? req.body.lon : req.body.longitude);
        const { accuracy, state, district, city, village, postalCode, formattedAddress, source } = req.body;

        if (latRaw === undefined || lngRaw === undefined || isNaN(parseFloat(latRaw)) || isNaN(parseFloat(lngRaw))) {
            return res.status(400).json({ success: false, error: 'Valid latitude and longitude coordinates are required.' });
        }

        const latitude = parseFloat(latRaw);
        const longitude = parseFloat(lngRaw);

        if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            return res.status(400).json({ success: false, error: 'Coordinates out of bounds (-90 to 90 lat, -180 to 180 lon).' });
        }

        let locState = (state || '').trim();
        let locDistrict = (district || '').trim();
        let locCity = (city || '').trim();
        let locVillage = (village || '').trim();
        let locPostal = (postalCode || '').trim();
        let locFormatted = (formattedAddress || '').trim();

        // If location address metadata is incomplete, reverse geocode on server
        if (!locState || !locDistrict || !locCity) {
            const geo = await reverseGeocode(latitude, longitude);
            if (!locState) locState = geo.state;
            if (!locDistrict) locDistrict = geo.district;
            if (!locCity) locCity = geo.city;
            if (!locVillage) locVillage = geo.village;
            if (!locPostal) locPostal = geo.postalCode;
            if (!locFormatted) locFormatted = geo.formattedAddress;
        }

        const validSource = ['GPS', 'MANUAL', 'IP_FALLBACK'].includes(source) ? source : 'GPS';

        const updatedFarmer = await Farmer.updateLocation(req.farmer.id, {
            lat: latitude,
            lng: longitude,
            accuracy: parseFloat(accuracy) || 0,
            state: locState,
            district: locDistrict,
            city: locCity || 'India',
            village: locVillage,
            postalCode: locPostal,
            formattedAddress: locFormatted,
            source: validSource
        });

        if (!updatedFarmer) {
            return res.status(404).json({ success: false, error: 'Farmer account not found.' });
        }

        res.json({
            success: true,
            message: 'Location saved and synchronized successfully.',
            farmer: {
                id: updatedFarmer.id,
                name: updatedFarmer.name,
                phone: updatedFarmer.phone,
                city: updatedFarmer.city,
                state: updatedFarmer.state,
                district: updatedFarmer.district,
                village: updatedFarmer.village,
                postalCode: updatedFarmer.postalCode,
                formattedAddress: updatedFarmer.formattedAddress,
                location: updatedFarmer.location,
                accuracy: updatedFarmer.accuracy,
                locationSource: updatedFarmer.locationSource,
                locationUpdatedAt: updatedFarmer.locationUpdatedAt
            }
        });
    } catch (err) {
        console.error('Location Update Route Error:', err);
        res.status(500).json({ success: false, error: 'Internal server error updating location: ' + err.message });
    }
});

router.put('/alerts/:id', requireFarmerAuth, async (req, res) => {
    try {
        if (String(req.farmerId) !== String(req.params.id)) {
            return res.status(403).json({ error: 'Forbidden: You can only update your own alert preferences.' });
        }
        const farmer = await Farmer.updateAlertPreferences(req.params.id, req.body.alertPreferences);
        if(!farmer) return res.status(404).json({error: 'Farmer not found'});

        // -------------------------------------------------------------
        // IMMEDIATE ALERT EXECUTION LOGIC (Added per user request)
        // -------------------------------------------------------------
        if (!process.env.OPENWEATHER_API_KEY) {
            return res.json({ success: true, farmer, triggered: false, msg: 'Saved. OpenWeather API key missing, skipped immediate check.' });
        }

        const [lng, lat] = farmer.location.coordinates;
        const { data: weather } = await getCurrentWeather(lat, lng);
        if (!weather) {
            return res.json({ success: true, farmer, triggered: false, msg: 'Saved. Live weather unavailable, skipped immediate check.' });
        }
        
        let currentTemp = weather.main?.temp || 0;
        let currentHumidity = weather.main?.humidity || 0;
        let currentWind = weather.wind?.speed || 0;
        let isRaining = weather.weather?.some(w => w.main.toLowerCase().includes('rain')) || false;

        const prefs = farmer.alertPreferences;
        let alertMessages = [];
        
        if (currentTemp >= prefs.temperatureThreshold) alertMessages.push(`High Temp: ${currentTemp}°C.`);
        if (currentHumidity >= prefs.humidityThreshold) alertMessages.push(`High Humidity: ${currentHumidity}%.`);
        if (currentWind >= prefs.windSpeedThreshold) alertMessages.push(`High Wind: ${currentWind} m/s.`);
        if (isRaining && prefs.rainAlert) alertMessages.push(`Heavy rain detected.`);

        if (alertMessages.length > 0) {
            const safeFarmerName = sanitizeText(farmer.name, 100);
            const fullMessage = `KRISHI VAANI IMMEDIATE ALERT for ${safeFarmerName}: ` + alertMessages.join(' ');
            const safeSms = buildSafeSmsBody(fullMessage, '', 160);
            const safeTwiml = buildSafeSayTwiml(fullMessage, 300);
            let smsStatus = 'not_attempted';
            let callStatus = 'not_attempted';
            
            // Format phone with +91 if needed
            let alertPhone = farmer.phone;
            if (!alertPhone.startsWith('+')) {
                alertPhone = '+91' + alertPhone;
            }
            
            const maskedAlertPhone = alertPhone.length > 4 
                ? alertPhone.slice(0, Math.min(3, alertPhone.length - 4)) + '****' + alertPhone.slice(-4)
                : '****';
            console.log(`🚨 ALERT TRIGGERED for ${maskedAlertPhone}: ${fullMessage}`);
            
            if (notificationService) {
                try {
                    const notifRes = await notificationService.sendSmartNotification(farmer.id, {
                        title: 'Krishi Vaani Instant Weather Alert',
                        message: fullMessage,
                        type: 'WEATHER',
                        priority: isRaining ? 'HIGH' : 'MEDIUM',
                        source: 'FARMER_CHECK',
                        actionUrl: '/alert-guard.html',
                        metadata: {
                            temp: currentTemp,
                            humidity: currentHumidity,
                            wind: currentWind,
                            isRaining,
                            district: farmer.district || farmer.city || ''
                        },
                        preventSpamHours: 1
                    });
                    if (notifRes?.suppressed) {
                        smsStatus = 'suppressed_by_preferences';
                        callStatus = 'suppressed';
                    } else {
                        smsStatus = 'delivered_in_app';
                        callStatus = (notifRes?.fcm?.sent && notifRes.fcm.successfulTokens > 0) ? 'push_delivered' : 'in_app_only';
                    }
                } catch (notifErr) {
                    smsStatus = 'notification_error';
                    callStatus = 'notification_error';
                }
            }
            
            console.log(`📊 Alert Result => SMS: ${smsStatus} | Call: ${callStatus}`);
            return res.json({ success: true, farmer, triggered: true, message: fullMessage, smsStatus, callStatus });
        }

        res.json({ success: true, farmer, triggered: false, message: 'Settings saved. Weather is currently within your safe thresholds.' });
    } catch(e) {
        console.error('Farmer Update Error:', e);
        res.status(500).json({error: 'Server error updating alerts'});
    }
});

/**
 * POST /api/farmer/check-instant & GET /api/farmer/check-instant
 * Instant alert evaluation for authenticated farmer with SMS/call dispatch.
 * Requires requireFarmerAuth and per-user rate limit of 5 per hour.
 */
const handleCheckInstant = async (req, res) => {
    try {
        const farmer = req.farmer;
        if (!farmer) {
            return res.status(401).json({ success: false, error: 'Farmer authentication required.' });
        }

        if (!process.env.OPENWEATHER_API_KEY) {
            return res.json({ success: true, farmer, triggered: false, message: 'OpenWeather API key missing, skipped immediate check.' });
        }

        const [lng, lat] = (farmer.location && Array.isArray(farmer.location.coordinates))
            ? farmer.location.coordinates
            : [77.5946, 12.9716];

        const { data: weather } = await getCurrentWeather(lat, lng);
        if (!weather) {
            return res.json({ success: true, farmer, triggered: false, message: 'Live weather unavailable, skipped immediate check.' });
        }

        let currentTemp = weather.main?.temp || 0;
        let currentHumidity = weather.main?.humidity || 0;
        let currentWind = weather.wind?.speed || 0;
        let isRaining = weather.weather?.some(w => w.main.toLowerCase().includes('rain')) || false;

        const prefs = farmer.alertPreferences || {};
        let alertMessages = [];

        if (prefs.temperatureThreshold && currentTemp >= prefs.temperatureThreshold) alertMessages.push(`High Temp: ${currentTemp}°C.`);
        if (prefs.humidityThreshold && currentHumidity >= prefs.humidityThreshold) alertMessages.push(`High Humidity: ${currentHumidity}%.`);
        if (prefs.windSpeedThreshold && currentWind >= prefs.windSpeedThreshold) alertMessages.push(`High Wind: ${currentWind} m/s.`);
        if (isRaining && prefs.rainAlert) alertMessages.push(`Heavy rain detected.`);

        if (alertMessages.length > 0) {
            const safeFarmerName = sanitizeText(farmer.name, 100);
            const fullMessage = `KRISHI VAANI IMMEDIATE ALERT for ${safeFarmerName}: ` + alertMessages.join(' ');
            const safeSms = buildSafeSmsBody(fullMessage, '', 160);
            const safeTwiml = buildSafeSayTwiml(fullMessage, 300);
            let smsStatus = 'not_attempted';
            let callStatus = 'not_attempted';

            let alertPhone = farmer.phone;
            if (!alertPhone.startsWith('+')) {
                alertPhone = '+91' + alertPhone;
            }

            if (notificationService) {
                try {
                    const notifRes = await notificationService.sendSmartNotification(farmer.id, {
                        title: 'Krishi Vaani Instant Weather Alert',
                        message: fullMessage,
                        type: 'WEATHER',
                        priority: isRaining ? 'HIGH' : 'MEDIUM',
                        source: 'FARMER_CHECK',
                        actionUrl: '/alert-guard.html',
                        metadata: {
                            temp: currentTemp,
                            humidity: currentHumidity,
                            wind: currentWind,
                            isRaining,
                            district: farmer.district || farmer.city || ''
                        },
                        preventSpamHours: 1
                    });
                    if (notifRes?.suppressed) {
                        smsStatus = 'suppressed_by_preferences';
                        callStatus = 'suppressed';
                    } else {
                        smsStatus = 'delivered_in_app';
                        callStatus = (notifRes?.fcm?.sent && notifRes.fcm.successfulTokens > 0) ? 'push_delivered' : 'in_app_only';
                    }
                } catch (notifErr) {
                    smsStatus = 'notification_error';
                    callStatus = 'notification_error';
                }
            }

            return res.json({ success: true, farmer, triggered: true, message: fullMessage, smsStatus, callStatus });
        }

        res.json({ success: true, farmer, triggered: false, message: 'Weather is currently within your safe thresholds.' });
    } catch (e) {
        console.error('Instant check error:', e);
        res.status(500).json({ success: false, error: 'Instant check failed: ' + e.message });
    }
};

router.post('/check-instant', requireFarmerAuth, checkInstantLimiter, handleCheckInstant);
router.get('/check-instant', requireFarmerAuth, checkInstantLimiter, handleCheckInstant);

/**
 * Farmer Crops CRUD (backed by farmer_crops table)
 */
router.get('/crops', requireFarmerAuth, async (req, res) => {
    try {
        const result = await query(
            'SELECT id, crop_name, acres, sowing_date, created_at FROM farmer_crops WHERE farmer_id = $1 ORDER BY created_at DESC',
            [req.farmerId]
        );
        res.json({ success: true, crops: result.rows });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Failed to load farmer crops.' });
    }
});

router.post('/crops', requireFarmerAuth, async (req, res) => {
    try {
        const cropName = String(req.body?.cropName || req.body?.crop_name || '').trim().slice(0, 100);
        if (!cropName) {
            return res.status(400).json({ success: false, error: 'cropName is required.' });
        }
        const acres = Math.max(0, parseFloat(req.body?.acres) || 0);
        const sowingDate = req.body?.sowingDate || req.body?.sowing_date || null;

        const inserted = await query(`
            INSERT INTO farmer_crops (farmer_id, crop_name, acres, sowing_date)
            VALUES ($1, $2, $3, $4)
            RETURNING id, crop_name, acres, sowing_date, created_at
        `, [req.farmerId, cropName, acres, sowingDate || null]);

        res.status(201).json({ success: true, crop: inserted.rows[0] });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Failed to save crop.' });
    }
});

router.delete('/crops/:id', requireFarmerAuth, async (req, res) => {
    try {
        const del = await query(
            'DELETE FROM farmer_crops WHERE id = $1 AND farmer_id = $2 RETURNING id',
            [req.params.id, req.farmerId]
        );
        if (del.rowCount === 0) {
            return res.status(404).json({ success: false, error: 'Crop entry not found.' });
        }
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Failed to remove crop.' });
    }
});

module.exports = router;
