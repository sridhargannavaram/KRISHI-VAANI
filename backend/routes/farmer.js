const express = require('express');
const router = express.Router();
const axios = require('axios');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');
const notificationService = require('../services/notificationService');
const { getCurrentWeather } = require('../services/weatherService');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');
const { sanitizeText, buildSafeSayTwiml, buildSafeSmsBody } = require('../utils/twimlHelper');
const { ipKeyGenerator } = require('express-rate-limit');
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');

// Per-user rate limit: 5 instant checks per hour (shared PostgreSQL store)
const checkInstantLimiter = createSharedRateLimiter('rl_v1_farmer_instant:', {
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many instant checks. Rate limit is 5 per hour.' }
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

// Per-user rate limit for location search: 20 per minute (shared PostgreSQL store)
const locationSearchLimiter = createSharedRateLimiter('rl_v1_farmer_loc:', {
    windowMs: 60 * 1000, // 1 minute
    max: 20,
    validate: { keyGeneratorIpFallback: false },
    keyGenerator: (req) => {
        if (req.farmerId) return `farmer_${req.farmerId}`;
        const ipObj = ipKeyGenerator(req);
        return typeof ipObj === 'string' ? ipObj : (ipObj.ip || req.ip || 'ip_unknown');
    },
    message: { success: false, error: 'Too many search requests. Limit is 20 per minute.' }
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
        console.error('Location Search Route Error:', err);
        res.status(502).json({ success: false, error: 'Location search provider temporarily unavailable.', results: [] });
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
        console.error('Reverse Geocode Route Error:', err);
        res.status(500).json({ success: false, error: 'Failed to resolve location coordinates.' });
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
        console.error('Get Farmer Location Route Error:', err);
        res.status(500).json({ success: false, error: 'Failed to load farmer location.' });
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
        res.status(500).json({ success: false, error: 'Internal server error updating location.' });
    }
});

function extractWeatherMetrics(weather = {}) {
    const temp = (weather?.main?.temp !== undefined && weather?.main?.temp !== null && Number.isFinite(Number(weather.main.temp)))
        ? Number(weather.main.temp)
        : null;
    const humidity = (weather?.main?.humidity !== undefined && weather?.main?.humidity !== null && Number.isFinite(Number(weather.main.humidity)))
        ? Number(weather.main.humidity)
        : null;
    const wind = (weather?.wind?.speed !== undefined && weather?.wind?.speed !== null && Number.isFinite(Number(weather.wind.speed)))
        ? Number(weather.wind.speed)
        : null;
    let rainfall = null;
    const rain1h = weather?.rain?.['1h'];
    const rain3h = weather?.rain?.['3h'];
    if (rain1h !== undefined && rain1h !== null && Number.isFinite(Number(rain1h))) {
        rainfall = Number(rain1h);
    } else if (rain3h !== undefined && rain3h !== null && Number.isFinite(Number(rain3h))) {
        rainfall = Number(rain3h) / 3;
    }
    const isRaining = weather?.weather?.some(w => String(w.main || '').toLowerCase().includes('rain')) || false;
    return { temp, humidity, wind, rainfall, isRaining };
}

async function runImmediateWeatherCheckForFarmer(farmer, syncPreferences = null) {
    const [lng, lat] = (farmer.location && Array.isArray(farmer.location.coordinates) && farmer.location.coordinates[0] && farmer.location.coordinates[1])
        ? farmer.location.coordinates
        : [77.5946, 12.9716];

    const { data: weather } = await getCurrentWeather(lat, lng);
    if (!weather) {
        return { weatherUnavailable: true, triggered: false };
    }

    const metrics = extractWeatherMetrics(weather);
    const notifPrefs = syncPreferences || await notificationService.getFarmerNotificationPreferences(farmer.id);
    const evalOut = notificationService.evaluateWeatherConditions(metrics, farmer.alertPreferences, notifPrefs);

    if (evalOut.suppressed) {
        return { suppressed: true, triggered: false, reason: evalOut.reason };
    }
    if (!evalOut.conditions || evalOut.conditions.length === 0) {
        return { suppressed: false, triggered: false, reason: evalOut.reason };
    }

    const safeFarmerName = sanitizeText(farmer.name, 100);
    const summaryText = evalOut.conditions.map(c => c.summary).join(' ');
    const fullMessage = `KRISHI VAANI IMMEDIATE ALERT for ${safeFarmerName}: ${summaryText}`;
    buildSafeSmsBody(fullMessage, '', 160);
    buildSafeSayTwiml(fullMessage, 300);

    const sendRes = await notificationService.sendWeatherAlert(farmer.id, {
        ...metrics,
        alertText: fullMessage,
        district: farmer.district || farmer.city || '',
        alertPreferences: farmer.alertPreferences,
        notificationPreferences: notifPrefs,
        conditions: evalOut.conditions,
        preventSpamHours: 1,
        source: 'FARMER_CHECK'
    });

    if (sendRes?.suppressed && !sendRes.triggeredCount) {
        return {
            triggered: false,
            suppressed: true,
            message: fullMessage,
            smsStatus: 'suppressed_by_preferences',
            callStatus: 'suppressed'
        };
    }

    const hasPush = Boolean(sendRes?.fcm?.sent && sendRes.fcm.successfulTokens > 0);
    return {
        triggered: true,
        suppressed: false,
        message: fullMessage,
        triggeredConditions: sendRes?.triggeredConditions || evalOut.conditions.map(c => c.condition),
        smsStatus: 'delivered_in_app',
        callStatus: hasPush ? 'push_delivered' : 'in_app_only'
    };
}

router.put('/alerts/:id', requireFarmerAuth, async (req, res) => {
    try {
        if (String(req.farmerId) !== String(req.params.id)) {
            return res.status(403).json({ error: 'Forbidden: You can only update your own alert preferences.' });
        }
        const incomingAlertPrefs = req.body?.alertPreferences;
        if (!incomingAlertPrefs || typeof incomingAlertPrefs !== 'object' || Array.isArray(incomingAlertPrefs)) {
            return res.status(400).json({ error: 'alertPreferences must be an object.' });
        }
        const syncRes = await notificationService.syncFromAlertPreferences(req.params.id, incomingAlertPrefs);
        const farmer = await Farmer.findById(req.params.id);
        if(!farmer) return res.status(404).json({error: 'Farmer not found'});

        if (syncRes?.preferences?.weather_alerts === false) {
            return res.json({
                success: true,
                farmer,
                notificationPreferences: syncRes.preferences,
                triggered: false,
                suppressed: true,
                msg: 'Saved. Weather alerts are currently disabled in your preferences.'
            });
        }

        // -------------------------------------------------------------
        // IMMEDIATE ALERT EXECUTION LOGIC (Preference-Aware)
        // -------------------------------------------------------------
        if (!process.env.OPENWEATHER_API_KEY) {
            return res.json({ success: true, farmer, notificationPreferences: syncRes?.preferences, triggered: false, msg: 'Saved. OpenWeather API key missing, skipped immediate check.' });
        }

        const evalRes = await runImmediateWeatherCheckForFarmer(farmer, syncRes?.preferences);
        if (evalRes.weatherUnavailable) {
            return res.json({ success: true, farmer, triggered: false, msg: 'Saved. Live weather unavailable, skipped immediate check.' });
        }
        if (evalRes.triggered) {
            return res.json({
                success: true,
                farmer,
                triggered: true,
                triggeredConditions: evalRes.triggeredConditions,
                message: evalRes.message,
                smsStatus: evalRes.smsStatus,
                callStatus: evalRes.callStatus
            });
        }

        res.json({ success: true, farmer, triggered: false, suppressed: Boolean(evalRes.suppressed), message: 'Settings saved. Weather is currently within your safe thresholds.' });
    } catch(e) {
        console.error('Farmer Update Error:', e);
        res.status(500).json({error: 'Server error updating alerts'});
    }
});

/**
 * POST /api/farmer/check-instant & GET /api/farmer/check-instant
 * Instant alert evaluation for authenticated farmer.
 * Requires requireFarmerAuth and per-user rate limit of 5 per hour.
 */
const handleCheckInstant = async (req, res) => {
    try {
        const farmer = req.farmer;
        if (!farmer) {
            return res.status(401).json({ success: false, error: 'Farmer authentication required.' });
        }

        const unified = await notificationService.getUnifiedPreferences(farmer.id);
        if (unified?.preferences?.weather_alerts === false) {
            return res.json({
                success: true,
                farmer,
                triggered: false,
                suppressed: true,
                message: 'Weather alerts are currently disabled in your preferences.'
            });
        }

        if (!process.env.OPENWEATHER_API_KEY) {
            return res.json({ success: true, farmer, triggered: false, message: 'OpenWeather API key missing, skipped immediate check.' });
        }

        const evalRes = await runImmediateWeatherCheckForFarmer(farmer, unified?.preferences);
        if (evalRes.weatherUnavailable) {
            return res.json({ success: true, farmer, triggered: false, message: 'Live weather unavailable, skipped immediate check.' });
        }
        if (evalRes.triggered) {
            return res.json({
                success: true,
                farmer,
                triggered: true,
                triggeredConditions: evalRes.triggeredConditions,
                message: evalRes.message,
                smsStatus: evalRes.smsStatus,
                callStatus: evalRes.callStatus
            });
        }

        res.json({ success: true, farmer, triggered: false, suppressed: Boolean(evalRes.suppressed), message: 'Weather is currently within your safe thresholds.' });
    } catch (e) {
        console.error('Instant check error:', e);
        res.status(500).json({ success: false, error: 'Instant check failed. Please try again later.' });
    }
};

router.post('/check-instant', requireFarmerAuth, checkInstantLimiter, handleCheckInstant);
router.get('/check-instant', requireFarmerAuth, checkInstantLimiter, handleCheckInstant);

/**
 * Farmer Crops CRUD (backed by PostgreSQL `farmer_crops` table + safe `cropMetadata` in `farmers.alert_preferences`)
 */
const CROP_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidIsoCalendarDate(val) {
    if (typeof val !== 'string') return false;
    const m = val.trim().match(ISO_DATE_RE);
    if (!m) return false;
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    if (y < 1950 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === mo && dt.getUTCDate() === d;
}

function formatDateOnly(val) {
    if (!val) return null;
    if (val instanceof Date) return val.toISOString().slice(0, 10);
    const s = String(val).trim();
    return s ? s.slice(0, 10) : null;
}

function parseCropPayload(body = {}, { partial = false, existing = null } = {}) {
    const src = (body && typeof body === 'object' && !Array.isArray(body)) ? body : {};
    const hasName = src.cropName !== undefined || src.crop_name !== undefined;
    const rawName = hasName ? src.cropName ?? src.crop_name : (partial ? existing?.crop_name : '');
    const cropName = String(rawName || '').trim();

    if (!cropName || cropName.length < 2 || cropName.length > 100 || /[<>\x00-\x1f]/.test(cropName)) {
        return { error: 'Please provide a valid crop name (2 to 100 characters).' };
    }

    const hasAcres = src.acres !== undefined;
    let acres = partial && existing ? (Number(existing.acres) || 0) : 0;
    if (hasAcres && src.acres !== '' && src.acres !== null) {
        const parsedAcres = Number(src.acres);
        if (!Number.isFinite(parsedAcres) || parsedAcres < 0 || parsedAcres > 100000) {
            return { error: 'Acreage must be a valid non-negative number (0 to 100,000).' };
        }
        acres = Math.round(parsedAcres * 100) / 100;
    } else if (hasAcres && (src.acres === '' || src.acres === null)) {
        acres = 0;
    }

    const hasSowing = src.sowingDate !== undefined || src.sowing_date !== undefined;
    let sowingDate = partial && existing ? formatDateOnly(existing.sowing_date) : null;
    if (hasSowing) {
        const rawSow = src.sowingDate ?? src.sowing_date;
        if (rawSow === null || rawSow === '') {
            sowingDate = null;
        } else {
            const cleanSow = String(rawSow).trim();
            if (!isValidIsoCalendarDate(cleanSow)) {
                return { error: 'Sowing date must be a valid YYYY-MM-DD date.' };
            }
            sowingDate = cleanSow;
        }
    }

    const hasVariety = src.variety !== undefined;
    let variety = partial && existing ? String(existing.variety || '') : '';
    if (hasVariety) {
        const cleanVar = String(src.variety || '').trim();
        if (cleanVar.length > 100 || /[<>\x00-\x1f]/.test(cleanVar)) {
            return { error: 'Variety must be at most 100 valid characters.' };
        }
        variety = cleanVar;
    }

    const hasHarvest = src.expectedHarvestDate !== undefined || src.expected_harvest_date !== undefined;
    let expectedHarvestDate = partial && existing ? formatDateOnly(existing.expected_harvest_date) : null;
    if (hasHarvest) {
        const rawHarv = src.expectedHarvestDate ?? src.expected_harvest_date;
        if (rawHarv === null || rawHarv === '') {
            expectedHarvestDate = null;
        } else {
            const cleanHarv = String(rawHarv).trim();
            if (!isValidIsoCalendarDate(cleanHarv)) {
                return { error: 'Expected harvest date must be a valid YYYY-MM-DD date.' };
            }
            expectedHarvestDate = cleanHarv;
        }
    }

    if (sowingDate && expectedHarvestDate && expectedHarvestDate < sowingDate) {
        return { error: 'Expected harvest date cannot be earlier than sowing date.' };
    }

    return { cropName, acres, sowingDate, variety, expectedHarvestDate };
}

function parseAlertPrefsObject(raw) {
    if (!raw) return {};
    if (typeof raw === 'string') {
        try { return JSON.parse(raw) || {}; } catch (_) { return {}; }
    }
    return (typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
}

async function getFarmerCropMetadataMap(farmerId) {
    const res = await query('SELECT alert_preferences FROM farmers WHERE id = $1 LIMIT 1', [farmerId]);
    const prefs = parseAlertPrefsObject(res.rows[0]?.alert_preferences);
    return (prefs.cropMetadata && typeof prefs.cropMetadata === 'object' && !Array.isArray(prefs.cropMetadata))
        ? { ...prefs.cropMetadata }
        : {};
}

async function updateFarmerCropMetadataEntry(farmerId, cropId, entry) {
    const res = await query('SELECT alert_preferences FROM farmers WHERE id = $1 LIMIT 1', [farmerId]);
    if (res.rows.length === 0) return {};
    const prefs = parseAlertPrefsObject(res.rows[0].alert_preferences);
    const cropMetadata = (prefs.cropMetadata && typeof prefs.cropMetadata === 'object' && !Array.isArray(prefs.cropMetadata))
        ? { ...prefs.cropMetadata }
        : {};

    if (!entry) {
        delete cropMetadata[cropId];
    } else {
        const cleanMeta = {};
        if (entry.variety) cleanMeta.variety = entry.variety;
        if (entry.expectedHarvestDate) cleanMeta.expected_harvest_date = entry.expectedHarvestDate;
        if (Object.keys(cleanMeta).length > 0) {
            cropMetadata[cropId] = cleanMeta;
        } else {
            delete cropMetadata[cropId];
        }
    }

    const nextPrefs = { ...prefs, cropMetadata };
    await query(
        'UPDATE farmers SET alert_preferences = $1, last_activity_at = NOW(), updated_at = NOW() WHERE id = $2',
        [JSON.stringify(nextPrefs), farmerId]
    );
    return cropMetadata;
}

function formatCropRecord(row, metaMap = {}) {
    if (!row) return null;
    const meta = metaMap[row.id] || {};
    const sowing = formatDateOnly(row.sowing_date);
    const expectedHarvest = formatDateOnly(meta.expected_harvest_date);
    const acresNum = Number(row.acres) || 0;
    const variety = meta.variety ? String(meta.variety) : '';
    return {
        id: row.id,
        farmer_id: row.farmer_id,
        crop_name: row.crop_name,
        cropName: row.crop_name,
        acres: acresNum,
        sowing_date: sowing,
        sowingDate: sowing,
        variety,
        expected_harvest_date: expectedHarvest,
        expectedHarvestDate: expectedHarvest,
        created_at: row.created_at
    };
}

router.get('/crops', requireFarmerAuth, async (req, res) => {
    try {
        const [result, metaMap] = await Promise.all([
            query(
                'SELECT id, farmer_id, crop_name, acres, sowing_date, created_at FROM farmer_crops WHERE farmer_id = $1 ORDER BY created_at DESC',
                [req.farmerId]
            ),
            getFarmerCropMetadataMap(req.farmerId)
        ]);
        const crops = result.rows.map(r => formatCropRecord(r, metaMap));
        const totalAcres = Math.round(crops.reduce((sum, c) => sum + (Number(c.acres) || 0), 0) * 100) / 100;
        res.json({ success: true, count: crops.length, totalAcres, crops });
    } catch (e) {
        console.error('Get farmer crops error:', e.message);
        res.status(500).json({ success: false, error: 'Failed to load farmer crops.' });
    }
});

router.post('/crops', requireFarmerAuth, async (req, res) => {
    try {
        const parsed = parseCropPayload(req.body, { partial: false });
        if (parsed.error) {
            return res.status(400).json({ success: false, error: parsed.error });
        }

        const dupRes = await query(
            'SELECT id, farmer_id, crop_name, acres, sowing_date, created_at FROM farmer_crops WHERE farmer_id = $1 AND LOWER(crop_name) = LOWER($2) LIMIT 1',
            [req.farmerId, parsed.cropName]
        );
        if (dupRes.rows.length > 0) {
            return res.status(409).json({
                success: false,
                error: `${parsed.cropName} is already saved in your crops. Edit the existing entry instead.`,
                existingCrop: formatCropRecord(dupRes.rows[0])
            });
        }

        const inserted = await query(`
            INSERT INTO farmer_crops (farmer_id, crop_name, acres, sowing_date)
            VALUES ($1, $2, $3, $4)
            RETURNING id, farmer_id, crop_name, acres, sowing_date, created_at
        `, [req.farmerId, parsed.cropName, parsed.acres, parsed.sowingDate]);

        const row = inserted.rows[0];
        const metaMap = await updateFarmerCropMetadataEntry(req.farmerId, row.id, {
            variety: parsed.variety,
            expectedHarvestDate: parsed.expectedHarvestDate
        });

        res.status(201).json({ success: true, crop: formatCropRecord(row, metaMap) });
    } catch (e) {
        console.error('Create farmer crop error:', e.message);
        res.status(500).json({ success: false, error: 'Failed to save crop.' });
    }
});

router.post('/crops/import', requireFarmerAuth, async (req, res) => {
    try {
        const rawList = req.body?.crops;
        if (!Array.isArray(rawList)) {
            return res.status(400).json({ success: false, error: 'crops array is required.' });
        }

        const existingRes = await query(
            'SELECT id, farmer_id, crop_name, acres, sowing_date, created_at FROM farmer_crops WHERE farmer_id = $1 ORDER BY created_at DESC',
            [req.farmerId]
        );
        const existingNames = new Set(existingRes.rows.map(r => String(r.crop_name || '').trim().toLowerCase()));
        let importedCount = 0;
        let skippedCount = 0;
        const imported = [];

        for (const item of rawList.slice(0, 25)) {
            const payload = typeof item === 'string' ? { cropName: item } : (item || {});
            const parsed = parseCropPayload(payload, { partial: false });
            if (parsed.error) {
                skippedCount++;
                continue;
            }
            const norm = parsed.cropName.toLowerCase();
            if (existingNames.has(norm)) {
                skippedCount++;
                continue;
            }
            existingNames.add(norm);

            const ins = await query(`
                INSERT INTO farmer_crops (farmer_id, crop_name, acres, sowing_date)
                VALUES ($1, $2, $3, $4)
                RETURNING id, farmer_id, crop_name, acres, sowing_date, created_at
            `, [req.farmerId, parsed.cropName, parsed.acres, parsed.sowingDate]);
            const row = ins.rows[0];
            let metaMap = {};
            if (parsed.variety || parsed.expectedHarvestDate) {
                metaMap = await updateFarmerCropMetadataEntry(req.farmerId, row.id, {
                    variety: parsed.variety,
                    expectedHarvestDate: parsed.expectedHarvestDate
                });
            }
            imported.push(formatCropRecord(row, metaMap));
            importedCount++;
        }

        const [finalRes, metaMap] = await Promise.all([
            query(
                'SELECT id, farmer_id, crop_name, acres, sowing_date, created_at FROM farmer_crops WHERE farmer_id = $1 ORDER BY created_at DESC',
                [req.farmerId]
            ),
            getFarmerCropMetadataMap(req.farmerId)
        ]);
        const crops = finalRes.rows.map(r => formatCropRecord(r, metaMap));
        res.json({ success: true, importedCount, skippedCount, imported, crops });
    } catch (e) {
        console.error('Import farmer crops error:', e.message);
        res.status(500).json({ success: false, error: 'Failed to import legacy crops.' });
    }
});

router.put('/crops/:id', requireFarmerAuth, async (req, res) => {
    try {
        const cropId = String(req.params.id || '').trim();
        if (!CROP_UUID_RE.test(cropId)) {
            return res.status(400).json({ success: false, error: 'Invalid crop ID format.' });
        }

        const [foundRes, existingMeta] = await Promise.all([
            query('SELECT id, farmer_id, crop_name, acres, sowing_date, created_at FROM farmer_crops WHERE id = $1 LIMIT 1', [cropId]),
            getFarmerCropMetadataMap(req.farmerId)
        ]);
        if (foundRes.rows.length === 0) {
            return res.status(404).json({ success: false, error: 'Crop entry not found.' });
        }
        const existingRow = foundRes.rows[0];
        if (String(existingRow.farmer_id) !== String(req.farmerId)) {
            return res.status(403).json({ success: false, error: 'Forbidden: You can only edit your own crops.' });
        }

        const existingFormatted = formatCropRecord(existingRow, existingMeta);
        const parsed = parseCropPayload(req.body, { partial: true, existing: existingFormatted });
        if (parsed.error) {
            return res.status(400).json({ success: false, error: parsed.error });
        }

        const dupRes = await query(
            'SELECT id FROM farmer_crops WHERE farmer_id = $1 AND LOWER(crop_name) = LOWER($2) AND id <> $3 LIMIT 1',
            [req.farmerId, parsed.cropName, cropId]
        );
        if (dupRes.rows.length > 0) {
            return res.status(409).json({ success: false, error: `${parsed.cropName} is already saved in another crop entry.` });
        }

        const updRes = await query(`
            UPDATE farmer_crops
            SET crop_name = $1, acres = $2, sowing_date = $3
            WHERE id = $4 AND farmer_id = $5
            RETURNING id, farmer_id, crop_name, acres, sowing_date, created_at
        `, [parsed.cropName, parsed.acres, parsed.sowingDate, cropId, req.farmerId]);

        const nextMeta = await updateFarmerCropMetadataEntry(req.farmerId, cropId, {
            variety: parsed.variety,
            expectedHarvestDate: parsed.expectedHarvestDate
        });

        res.json({ success: true, crop: formatCropRecord(updRes.rows[0], nextMeta) });
    } catch (e) {
        console.error('Update farmer crop error:', e.message);
        res.status(500).json({ success: false, error: 'Failed to update crop.' });
    }
});

router.delete('/crops/:id', requireFarmerAuth, async (req, res) => {
    try {
        const cropId = String(req.params.id || '').trim();
        if (!CROP_UUID_RE.test(cropId)) {
            return res.status(400).json({ success: false, error: 'Invalid crop ID format.' });
        }

        const foundRes = await query('SELECT id, farmer_id FROM farmer_crops WHERE id = $1 LIMIT 1', [cropId]);
        if (foundRes.rows.length === 0) {
            return res.status(404).json({ success: false, error: 'Crop entry not found.' });
        }
        if (String(foundRes.rows[0].farmer_id) !== String(req.farmerId)) {
            return res.status(403).json({ success: false, error: 'Forbidden: You can only remove your own crops.' });
        }

        await query('DELETE FROM farmer_crops WHERE id = $1 AND farmer_id = $2', [cropId, req.farmerId]);
        await updateFarmerCropMetadataEntry(req.farmerId, cropId, null);
        res.json({ success: true, deletedId: cropId });
    } catch (e) {
        console.error('Delete farmer crop error:', e.message);
        res.status(500).json({ success: false, error: 'Failed to remove crop.' });
    }
});

module.exports = router;
