const express = require('express');
const router = express.Router();
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');
const { ipKeyGenerator } = require('express-rate-limit');
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');
const notificationService = require('../services/notificationService');
const { isTwilioDispatchEnabled } = require('../services/telecomAlertService');
const { getBrandPrefix, localizeCropName, formatTemplate, resolveEffectiveLanguage, resolveConditionTemplateKey, isRawEnumIdentifier } = require('../services/notificationTemplates');
const { getCurrentWeather, getForecastWeather } = require('../services/weatherService');
const { computeCropLifecycle } = require('../services/agronomyAdvancedService');
const { CROP_PROFILES, evaluateCropRisk, getActiveSeasonInfo } = require('../services/cropRiskService');

const sendAlertLimiter = createSharedRateLimiter('rl_v1_alert_send:', {
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { error: 'Too many alert requests. Maximum 5 requests per hour.' }
});

const analyzeLimiter = createSharedRateLimiter('rl_v1_alert_analyze:', {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 45,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { error: 'Too many crop risk analysis requests. Please wait a few minutes and try again.' }
});

// Canonical CROP_PROFILES imported from services/cropRiskService.js

// Reusable alert analyzer handler supporting POST and GET
const analyzeCropAlertsHandler = async (req, res) => {
    try {
        const crop = req.body?.crop || req.query?.crop;
        let lat = parseFloat(req.body?.lat || req.query?.lat);
        let lon = parseFloat(req.body?.lon || req.query?.lon);
        let location = req.body?.location || req.query?.location;
        let locationFallback = false;
        let locationWarning = null;

        if (isNaN(lat) || isNaN(lon) || lat === 0 || lon === 0) {
            const farmerCoords = req.farmer?.location?.coordinates;
            if (Array.isArray(farmerCoords) && farmerCoords[0] && farmerCoords[1]) {
                lon = parseFloat(farmerCoords[0]);
                lat = parseFloat(farmerCoords[1]);
                if (!location) location = req.farmer.city || req.farmer.district || 'Registered Farm';
            } else {
                lat = 12.9716;
                lon = 77.5946;
                locationFallback = true;
                locationWarning = 'GPS location unavailable; defaulting to Bengaluru reference coordinates.';
            }
        }
        
        if (!crop || !CROP_PROFILES[crop.toLowerCase()]) {
            return res.status(400).json({ 
                error: 'Invalid crop. Supported: ' + Object.keys(CROP_PROFILES).join(', ')
            });
        }

        const profile = CROP_PROFILES[crop.toLowerCase()];
        
        const cropKey = String(crop).toLowerCase().trim();
        const explicitSowingDate = req.body?.sowingDate || req.query?.sowingDate || null;
        const seasonParam = req.body?.season || req.query?.season || getActiveSeasonInfo().key;

        // Fetch weather + forecast + farmer sowing date in parallel
        const [curRes, fcRes, sowRow] = await Promise.all([
            getCurrentWeather(lat, lon),
            getForecastWeather(lat, lon, 8),
            (req.farmerId && cropKey && !explicitSowingDate)
                ? query(
                    `SELECT sowing_date FROM farmer_crops WHERE farmer_id = $1 AND LOWER(crop_name) = LOWER($2) ORDER BY created_at DESC LIMIT 1`,
                    [req.farmerId, cropKey]
                ).catch(() => ({ rows: [] }))
                : Promise.resolve({ rows: [] })
        ]);
        const currentWeather = curRes.data || null;
        const forecastData = fcRes.data || { list: [] };
        const sowingDate = explicitSowingDate || sowRow.rows[0]?.sowing_date || null;
        const lifecycle = sowingDate ? computeCropLifecycle(cropKey, sowingDate) : null;

        const evalRes = evaluateCropRisk({
            cropKey: crop,
            currentWeather,
            forecastData,
            sowingDate,
            currentSeason: seasonParam
        });

        const reqLangRaw = req.body?.lang || req.query?.lang || '';
        const explicitLang = reqLangRaw ? resolveEffectiveLanguage(reqLangRaw) : 'en';
        const temp = evalRes.observedMetrics?.temp ?? currentWeather?.main?.temp ?? null;
        const humidity = evalRes.observedMetrics?.humidity ?? currentWeather?.main?.humidity ?? null;
        const windSpeed = evalRes.observedMetrics?.windSpeed ?? currentWeather?.wind?.speed ?? null;
        const isRaining = evalRes.observedMetrics?.observedRain ?? false;
        const rainForecast = evalRes.predictedMetrics?.rainForecast ?? false;
        const alerts = (evalRes.alerts || []).map(a => {
            let localizedMsg = a.message;
            if (explicitLang !== 'en') {
                const cond = String(a.condition || '').toLowerCase();
                const tplKey = cond === 'heavy_rain' ? 'WEATHER_RAIN' : (cond === 'wind_high' ? 'WEATHER_WIND' : 'CROP_DISEASE_RISK');
                const rendered = formatTemplate(tplKey, explicitLang, {
                    crop: profile.name,
                    risk: a.riskLabel || a.condition,
                    condition: a.condition,
                    district: location || null,
                    humidity: humidity != null ? String(humidity) : null,
                    temp: temp != null ? String(temp) : null,
                    wind: windSpeed != null ? String(windSpeed) : null
                });
                if (rendered?.body) localizedMsg = rendered.body;
            }
            return {
                message: localizedMsg,
                priority: a.priority,
                condition: a.condition,
                ruleCategory: a.ruleCategory,
                observationType: a.observationType,
                actions: getActions(a.priority, explicitLang)
            };
        });

        res.json({
            crop: explicitLang === 'en' ? profile.name : localizeCropName(profile.name, explicitLang),
            cropKey,
            location: location || 'Custom Location',
            locationFallback,
            ...(locationWarning ? { locationWarning } : {}),
            ...(evalRes.insufficientWeather ? { weatherUnavailable: true, weatherWarning: evalRes.reason } : {}),
            ...(lifecycle ? { lifecycle } : {}),
            ...(seasonParam ? { season: seasonParam } : {}),
            ...(evalRes.suppressedRules?.length ? { suppressedStageOrSeasonRules: evalRes.suppressedRules } : {}),
            weather: {
                temp, humidity, windSpeed,
                isRaining,
                rainForecast,
                description: currentWeather?.weather?.[0]?.description || ''
            },
            alerts,
            alertCount: alerts.length,
            highestPriority: alerts.length > 0 ? alerts[0].priority : 'NONE',
            timestamp: new Date().toISOString()
        });

    } catch(error) {
        console.error('Crop Alert Engine Error:', error);
        res.status(500).json({ error: 'Crop alert analysis failed.' });
    }
};

router.post('/analyze', optionalFarmerAuth, analyzeLimiter, analyzeCropAlertsHandler);
router.post('/check-instant', optionalFarmerAuth, analyzeLimiter, analyzeCropAlertsHandler);
router.get('/check-instant', optionalFarmerAuth, analyzeLimiter, analyzeCropAlertsHandler);
router.get('/analyze', optionalFarmerAuth, analyzeLimiter, analyzeCropAlertsHandler);

const { sanitizeText, escapeForXml, buildSafeSayTwiml, buildSafeSmsBody } = require('../utils/twimlHelper');

// Send alert via SMS/Voice
router.post('/send-alert', requireFarmerAuth, sendAlertLimiter, async (req, res) => {
    try {
        const { message, priority } = req.body;
        
        // Reject empty or missing message with 400
        if (!message || typeof message !== 'string' || !message.trim()) {
            return res.status(400).json({ error: 'Message is required and cannot be empty.' });
        }

        const cleanMessage = sanitizeText(message, 300);
        if (!cleanMessage) {
            return res.status(400).json({ error: 'Message is required and cannot be empty.' });
        }

        // Whitelist priority to HIGH, MEDIUM, LOW (default to MEDIUM if unrecognized/invalid)
        const rawPriority = String(priority || 'MEDIUM').toUpperCase().trim();
        const validPriority = ['HIGH', 'MEDIUM', 'LOW'].includes(rawPriority) ? rawPriority : 'MEDIUM';

        // Strictly fetch recipient phone from database using farmerId from verified JWT
        // Ignore any phone or number field sent in the request body
        const farmer = await Farmer.findById(req.farmerId);
        if (!farmer || !farmer.phone) {
            return res.status(400).json({ error: 'Registered farmer phone number not found in profile.' });
        }

        let alertPhone = String(farmer.phone).trim();
        if (!alertPhone.startsWith('+')) {
            alertPhone = '+91' + alertPhone;
        }

        const maskedPhone = alertPhone.replace(/(\+?\d{2,4})\d+(\d{4})/, '$1*****$2');
        console.log(`[CropAlert] Sending alert for farmer ${req.farmerId} to registered phone ${maskedPhone} [Priority: ${validPriority}]`);

        // Sanitize message for XML / TwiML (capped at 300 chars, stripped of control chars, XML escaped)
        const targetLang = resolveEffectiveLanguage(farmer.preferred_language || 'en');
        const brandPrefix = getBrandPrefix(targetLang);

        const twilioLive = isTwilioDispatchEnabled();
        const isDryRun = !twilioLive;
        let deliveryStatus = 'in_app_delivered';
        let smsStatus = twilioLive ? 'enabled' : 'disabled_by_default';
        let callStatus = twilioLive ? 'enabled' : 'disabled_by_default';

        const safeCropLabel = req.body?.crop ? String(req.body.crop).trim().slice(0, 50) : '';
        const safeCondition = req.body?.condition ? String(req.body.condition).trim().slice(0, 40) : '';
        const safeDistrict = req.body?.district ? String(req.body.district).trim().slice(0, 80) : (farmer.district || farmer.city || null);
        const safeHumidity = req.body?.humidity != null && Number.isFinite(Number(req.body.humidity))
            ? String(req.body.humidity)
            : null;
        const safeRainfall = req.body?.rainfall != null && Number.isFinite(Number(req.body.rainfall))
            ? String(req.body.rainfall)
            : null;
        const safeTemp = req.body?.temp != null && Number.isFinite(Number(req.body.temp))
            ? String(req.body.temp)
            : null;
        const safeWind = req.body?.wind != null && Number.isFinite(Number(req.body.wind))
            ? String(req.body.wind)
            : null;
        const safeRisk = req.body?.risk ? String(req.body.risk).trim().slice(0, 60) : null;
        const canonicalCondition = safeCondition || (
            /(irrigat|soil moisture)/i.test(cleanMessage) ? 'irrigation' :
            /(torrential|extreme rain)/i.test(cleanMessage) ? 'extreme_rain' :
            /(moderate rain)/i.test(cleanMessage) ? 'moderate_rain' :
            /(heavy rain|waterlog)/i.test(cleanMessage) ? 'heavy_rain' :
            /(cyclone|severe storm)/i.test(cleanMessage) ? 'cyclone' :
            /(heatwave|extreme heat|high heat)/i.test(cleanMessage) ? 'temp_high' :
            /(wind|lodging)/i.test(cleanMessage) ? 'wind_high' :
            /(leaf|blight|blast|rust|fungal|bacterial|spot|pest|disease|humidity)/i.test(cleanMessage) ? 'humidity_high' :
            ''
        );
        const inferredTemplateKey = resolveConditionTemplateKey(canonicalCondition, cleanMessage);
        const inferredRisk = safeRisk || (
            canonicalCondition ||
            (/blast/i.test(cleanMessage) ? 'blast_disease' :
            /rust/i.test(cleanMessage) ? 'rust_disease' :
            /(fungal|blight|spot|bacterial)/i.test(cleanMessage) ? 'fungal_risk' :
            'field_risk')
        );
        const templateVars = {
            crop: safeCropLabel || null,
            risk: inferredRisk,
            condition: canonicalCondition || null,
            district: safeDistrict,
            hours: req.body?.hours ? String(req.body.hours).trim().slice(0, 10) : '3',
            humidity: safeHumidity,
            rainfall: safeRainfall,
            temp: safeTemp,
            wind: safeWind
        };
        const previewFormatted = inferredTemplateKey ? formatTemplate(inferredTemplateKey, targetLang, templateVars) : null;
        const telecomText = previewFormatted?.body && (isRawEnumIdentifier(cleanMessage) || safeCondition || targetLang !== 'en')
            ? previewFormatted.body
            : cleanMessage;
        const generatedTwiml = buildSafeSayTwiml(`${brandPrefix}: ${telecomText}`, 300);
        const smsBody = buildSafeSmsBody(telecomText, `🌾 ${brandPrefix}: `, 160);

        try {
            const dispatchRes = await notificationService.sendSmartNotification(farmer.id, {
                ...(inferredTemplateKey ? {
                    templateKey: inferredTemplateKey,
                    templateVars
                } : {}),
                title: previewFormatted?.title || (safeCropLabel ? `🌾 ${localizeCropName(safeCropLabel, targetLang)} [${validPriority}]` : `🌾 [${validPriority}]`),
                message: previewFormatted?.body || cleanMessage,
                type: 'CROP',
                priority: validPriority,
                source: 'ADVISORY',
                actionUrl: '/crop-alerts.html',
                metadata: {
                    ...(safeCropLabel ? { crop: safeCropLabel } : {}),
                    ...(canonicalCondition ? { condition: canonicalCondition } : {}),
                    ...(safeDistrict ? { district: safeDistrict } : {}),
                    ...(safeHumidity ? { humidity: safeHumidity } : {})
                },
                preventSpamHours: 6
            });
            if (dispatchRes?.suppressed) {
                deliveryStatus = 'suppressed_by_preferences_or_dedupe';
            } else if (dispatchRes?.fcm?.sent && dispatchRes.fcm.successfulTokens > 0) {
                deliveryStatus = 'push_and_in_app_delivered';
            }
        } catch (notifErr) {
            console.warn('[CropAlert] Notification record notice:', notifErr.message);
        }

        const responsePayload = { 
            success: true, 
            priority: validPriority, 
            deliveryStatus,
            smsStatus,
            callStatus,
            dryRun: isDryRun,
            alertPhone: maskedPhone 
        };
        return res.json(responsePayload);
    } catch(error) {
        console.error('Send Alert Error:', error);
        res.status(500).json({ error: 'Failed to send alert.' });
    }
});

// Get supported crops list
router.get('/crops', (req, res) => {
    const crops = Object.entries(CROP_PROFILES).map(([key, val]) => ({
        id: key,
        name: val.name,
        rainTolerance: val.rainTolerance
    }));
    res.json({ crops });
});

const ACTION_CHANNEL_I18N = {
    en: { sms: 'SMS', voice: 'Voice Call', app: 'App Notification' },
    hi: { sms: 'SMS', voice: 'वॉइस कॉल', app: 'ऐप सूचना' },
    kn: { sms: 'SMS', voice: 'ಧ್ವನಿ ಕರೆ', app: 'ಆ್ಯಪ್ ಅಧಿಸೂಚನೆ' },
    te: { sms: 'SMS', voice: 'వాయిస్ కాల్', app: 'యాప్ నోటిఫికేషన్' },
    ta: { sms: 'SMS', voice: 'குரல் அழைப்பு', app: 'செயலி அறிவிப்பு' },
    ml: { sms: 'SMS', voice: 'വോയ്സ് കോൾ', app: 'ആപ്പ് അറിയിപ്പ്' }
};

function getActions(priority, lang = 'en') {
    const l = ACTION_CHANNEL_I18N[lang] || ACTION_CHANNEL_I18N.en;
    switch(priority) {
        case 'HIGH': return [l.sms, l.voice, l.app];
        case 'MEDIUM': return [l.sms, l.app];
        case 'LOW': return [l.app];
        default: return [l.app];
    }
}

module.exports = router;
