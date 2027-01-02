const express = require('express');
const router = express.Router();
const { ipKeyGenerator } = require('express-rate-limit');
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');
const notificationService = require('../services/notificationService');
const { SUPPORTED_LANGUAGES, localizeStoredNotification } = require('../services/notificationTemplates');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isProductionEnvironment() {
    return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

// Per-farmer rate limiter for test & self-evaluation endpoints (shared PostgreSQL store)
const farmerActionLimiter = createSharedRateLimiter('rl_v1_notif_action:', {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many notification evaluation/test requests. Please wait 15 minutes.' }
});

// Apply strict isolation & no-cache headers to ALL notification endpoints
router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');
    next();
});

// -------------------------------------------------------------
// 1. GET /api/notifications/firebase-config (Public Web FCM Config)
// -------------------------------------------------------------
router.get('/firebase-config', (req, res) => {
    try {
        const config = notificationService.getPublicFirebaseWebConfig();
        res.json(config);
    } catch (error) {
        console.error('Error fetching Firebase public config:', error);
        res.status(500).json({ error: 'Failed to retrieve Firebase public configuration' });
    }
});

// -------------------------------------------------------------
// 2. POST /api/notifications/register-device (Authenticated FCM Registration)
// -------------------------------------------------------------
router.post('/register-device', requireFarmerAuth, async (req, res) => {
    try {
        const { fcmToken, previousToken, deviceType, browserInfo } = req.body;

        if (!fcmToken || typeof fcmToken !== 'string' || fcmToken.trim().length < 10) {
            return res.status(400).json({ error: 'Valid fcmToken is required.' });
        }

        // Authenticated farmer ID derived STRICTLY from verified JWT
        const farmerId = req.farmerId;

        const device = await notificationService.registerDeviceToken(
            farmerId,
            fcmToken,
            deviceType || 'web',
            browserInfo || req.headers['user-agent'] || '',
            previousToken || null
        );

        res.status(201).json({
            message: 'Device registered successfully for push notifications.',
            device: {
                id: device.id,
                deviceType: device.device_type,
                isActive: device.is_active,
                registeredAt: device.created_at
            }
        });
    } catch (error) {
        console.error('Device Registration Error:', error);
        res.status(500).json({ error: 'Failed to register notification device.' });
    }
});

// -------------------------------------------------------------
// 3. POST /api/notifications/unregister-device (Deactivate Device Token)
// -------------------------------------------------------------
router.post('/unregister-device', requireFarmerAuth, async (req, res) => {
    try {
        const { fcmToken } = req.body || {};
        if (!fcmToken || typeof fcmToken !== 'string' || !fcmToken.trim()) {
            return res.status(400).json({ error: 'fcmToken is required.' });
        }

        const out = await notificationService.unregisterDeviceToken(req.farmerId, fcmToken);
        if (out?.forbidden) {
            return res.status(403).json({ error: 'Forbidden: Cannot unregister another farmer device token.' });
        }
        res.json({
            success: true,
            message: 'Device unregistered successfully.',
            alreadyRemoved: Boolean(out?.alreadyRemoved)
        });
    } catch (error) {
        console.error('Device Unregister Error:', error);
        res.status(500).json({ error: 'Failed to unregister notification device.' });
    }
});

// -------------------------------------------------------------
// 4. GET /api/notifications/history (In-App Notification History)
// -------------------------------------------------------------
router.get('/history', requireFarmerAuth, async (req, res) => {
    try {
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
        const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
        const unreadOnly = req.query.unreadOnly === 'true';
        const daysParam = req.query.days !== undefined ? parseInt(req.query.days, 10) : NaN;
        const days = Number.isFinite(daysParam) && daysParam > 0 ? daysParam : null;

        // Strictly derive farmerId from authenticated JWT (never query/body)
        const farmerId = req.farmerId;
        const requestedLang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : '';
        const targetLang = SUPPORTED_LANGUAGES.includes(requestedLang)
            ? requestedLang
            : await notificationService.getFarmerPreferredLanguage(farmerId);

        const notifications = await notificationService.getNotificationHistory(
            farmerId,
            limit,
            unreadOnly,
            offset,
            days
        );

        const unreadCount = await notificationService.getUnreadNotificationCount(farmerId, days);
        const totalCount = await notificationService.getNotificationCount(farmerId, days, unreadOnly);

        res.json({
            count: notifications.length,
            totalCount,
            unreadCount,
            page: Math.floor(offset / limit) + 1,
            pageSize: limit,
            hasMore: (offset + notifications.length) < totalCount,
            notifications: notifications.map(n => {
                const localized = localizeStoredNotification(n, targetLang);
                return {
                    id: localized.id,
                    title: localized.title,
                    message: localized.message,
                    type: localized.type,
                    priority: localized.priority,
                    source: localized.source,
                    actionUrl: localized.action_url,
                    metadata: localized.metadata,
                    isRead: localized.is_read,
                    createdAt: localized.created_at
                };
            })
        });
    } catch (error) {
        console.error('Notification History Error:', error);
        res.status(500).json({ error: 'Failed to fetch notification history.' });
    }
});

// -------------------------------------------------------------
// 5. PATCH /api/notifications/:id/read (Mark Single Notification Read)
// -------------------------------------------------------------
router.patch('/:id/read', requireFarmerAuth, async (req, res) => {
    try {
        const { id } = req.params;
        if (!UUID_RE.test(String(id || ''))) {
            return res.status(400).json({ error: 'Invalid notification ID format.' });
        }
        const updated = await notificationService.markNotificationAsRead(req.farmerId, id);
        if (!updated) {
            return res.status(404).json({ error: 'Notification not found or access denied.' });
        }
        res.json({ message: 'Notification marked as read.', id });
    } catch (error) {
        console.error('Mark Read Error:', error);
        res.status(500).json({ error: 'Failed to update notification.' });
    }
});

// -------------------------------------------------------------
// 6. PATCH /api/notifications/read-all (Mark All Notifications Read)
// -------------------------------------------------------------
router.patch('/read-all', requireFarmerAuth, async (req, res) => {
    try {
        const count = await notificationService.markAllNotificationsAsRead(req.farmerId);
        res.json({ message: 'All notifications marked as read.', updatedCount: count });
    } catch (error) {
        console.error('Mark All Read Error:', error);
        res.status(500).json({ error: 'Failed to update notifications.' });
    }
});

// -------------------------------------------------------------
// 7. POST /api/notifications/test-alert (Send a Test Notification to Self)
// -------------------------------------------------------------
router.post('/test-alert', requireFarmerAuth, farmerActionLimiter, async (req, res) => {
    if (isProductionEnvironment()) {
        return res.status(403).json({ success: false, error: 'Test alert endpoints are disabled in production.' });
    }
    try {
        const { title, message, priority = 'LOW' } = req.body;

        // Use smart notification with template for language-aware delivery
        const result = await notificationService.sendSmartNotification(req.farmerId, {
            templateKey: 'TEST_NOTIFICATION',
            title: title || '🌱 Krishi Vaani Test Notification',
            message: message || 'Push notifications are successfully configured on your device!',
            type: 'GENERAL',
            priority: priority || 'LOW',
            source: 'USER_TEST',
            actionUrl: '/dashboard.html',
            preventSpamHours: 0
        });

        res.json({
            message: 'Test notification processed.',
            result: result
        });
    } catch (error) {
        console.error('Test Alert Error:', error);
        res.status(500).json({ error: 'Failed to send test alert.' });
    }
});

// -------------------------------------------------------------
// 8. POST /api/notifications/test-weather-alert (Send a Random Weather Alert in Farmer's Language)
// -------------------------------------------------------------
router.post('/test-weather-alert', requireFarmerAuth, farmerActionLimiter, async (req, res) => {
    if (isProductionEnvironment()) {
        return res.status(403).json({ success: false, error: 'Test weather alert endpoints are disabled in production.' });
    }
    try {
        const { templateKey } = req.body;

        // All available template keys with sample variables
        const templates = {
            WEATHER_RAIN:       { templateVars: { district: 'Guntur', hours: '6' },         type: 'WEATHER', priority: 'HIGH' },
            WEATHER_HEAT:       { templateVars: { temp: '42' },                               type: 'WEATHER', priority: 'HIGH' },
            WEATHER_WIND:       { templateVars: { wind: '65' },                               type: 'WEATHER', priority: 'HIGH' },
            WEATHER_CYCLONE:    { templateVars: {},                                            type: 'WEATHER', priority: 'CRITICAL' },
            CROP_DISEASE_RISK:  { templateVars: { crop: 'Paddy', risk: 'Blast disease' },    type: 'CROP',    priority: 'HIGH' },
            IRRIGATION_ADVICE:  { templateVars: { crop: 'Cotton' },                           type: 'CROP',    priority: 'MEDIUM' },
            MANDI_PRICE_SPIKE:  { templateVars: { crop: 'Tomato', price: '2400', mandi: 'Kurnool', change: '+18' }, type: 'MARKET', priority: 'MEDIUM' },
            GOVT_SCHEME:        { templateVars: { schemeName: 'PM Fasal Bima Yojana' },       type: 'GENERAL', priority: 'LOW' }
        };

        // Pick the requested template or a random one
        const keys = Object.keys(templates);
        const chosen = templateKey && templates[templateKey] ? templateKey : keys[Math.floor(Math.random() * keys.length)];
        const { templateVars: baseVars, type, priority } = templates[chosen];
        const reqCrop = typeof req.body?.crop === 'string' && req.body.crop.trim() ? req.body.crop.trim().slice(0, 50) : null;
        const reqDistrict = typeof req.body?.district === 'string' && req.body.district.trim() ? req.body.district.trim().slice(0, 80) : null;
        const templateVars = {
            ...baseVars,
            ...(reqCrop && baseVars.crop !== undefined ? { crop: reqCrop } : {}),
            ...(reqDistrict && (baseVars.district !== undefined || chosen === 'CROP_DISEASE_RISK') ? { district: reqDistrict } : {})
        };

        const result = await notificationService.sendSmartNotification(req.farmerId, {
            templateKey: chosen,
            templateVars,
            type,
            priority,
            source: 'USER_TEST',
            actionUrl: '/dashboard.html',
            preventSpamHours: 0
        });

        res.json({
            message: 'Weather alert notification sent.',
            templateUsed: chosen,
            result
        });
    } catch (error) {
        console.error('Test Weather Alert Error:', error);
        res.status(500).json({ error: 'Failed to send weather alert.' });
    }
});

// -------------------------------------------------------------
// 8b. POST /api/notifications/test-mandi-alert (Test-only Mandi Alert; disabled in Production)
// -------------------------------------------------------------
router.post('/test-mandi-alert', requireFarmerAuth, farmerActionLimiter, async (req, res) => {
    if (isProductionEnvironment()) {
        return res.status(403).json({ success: false, error: 'Test mandi alert endpoints are disabled in production.' });
    }
    try {
        const { crop = 'Tomato', mandi = 'APMC Market', price = 2500, change = 15 } = req.body;
        const result = await notificationService.triggerMandiPriceAlert(req.farmerId, {
            crop,
            mandi,
            price,
            change
        });
        res.json({
            message: result?.suppressed ? 'Alert evaluated and suppressed per preferences.' : 'Mandi price alert processed.',
            crop,
            result
        });
    } catch (error) {
        console.error('Test Mandi Alert Error:', error);
        res.status(500).json({ error: 'Failed to process mandi alert.' });
    }
});

// -------------------------------------------------------------
// 9. GET /api/notifications/preferences (Get Farmer Notification Settings)
// -------------------------------------------------------------
router.get('/preferences', requireFarmerAuth, async (req, res) => {
    try {
        const unified = await notificationService.getUnifiedPreferences(req.farmerId);
        res.json({
            preferences: unified.preferences,
            alertPreferences: unified.alertPreferences,
            preferredLanguage: unified.preferredLanguage
        });
    } catch (error) {
        console.error('Fetch Preferences Error:', error);
        res.status(500).json({ error: 'Failed to fetch notification preferences.' });
    }
});

// -------------------------------------------------------------
// 9. PUT /api/notifications/preferences (Update Farmer Notification Settings)
// -------------------------------------------------------------
router.put('/preferences', requireFarmerAuth, async (req, res) => {
    try {
        const body = req.body || {};
        const rawLang = body.preferred_language ?? body.preferredLanguage ?? body.language;
        if (rawLang !== undefined && rawLang !== null && String(rawLang).trim() !== '') {
            const cleanLang = String(rawLang).trim().toLowerCase();
            if (!SUPPORTED_LANGUAGES.includes(cleanLang)) {
                return res.status(400).json({
                    success: false,
                    unsupportedLanguage: true,
                    error: 'Selected language is not supported. Supported languages: en, hi, te, kn, ta, ml.'
                });
            }
        }
        const updated = await notificationService.updateFarmerNotificationPreferences(req.farmerId, body);
        if (rawLang !== undefined && rawLang !== null && String(rawLang).trim() !== '') {
            await notificationService.updateFarmerPreferredLanguage(req.farmerId, String(rawLang).trim().toLowerCase());
        }
        await notificationService.syncFromNotificationPreferences(req.farmerId, body, updated);
        const unified = await notificationService.getUnifiedPreferences(req.farmerId);
        res.json({
            message: 'Notification preferences updated successfully.',
            preferences: unified.preferences,
            alertPreferences: unified.alertPreferences,
            preferredLanguage: unified.preferredLanguage
        });
    } catch (error) {
        console.error('Update Preferences Error:', error);
        res.status(500).json({ error: 'Failed to update notification preferences.' });
    }
});

// -------------------------------------------------------------
// 10. PATCH /api/notifications/language (Sync Language Preference)
// -------------------------------------------------------------
router.patch('/language', requireFarmerAuth, async (req, res) => {
    try {
        const rawLang = req.body?.language;
        const cleanLang = String(rawLang || 'en').trim().toLowerCase();
        if (!SUPPORTED_LANGUAGES.includes(cleanLang)) {
            return res.status(400).json({
                success: false,
                unsupportedLanguage: true,
                error: 'Selected language is not supported. Supported languages: en, hi, te, kn, ta, ml.'
            });
        }
        await notificationService.updateFarmerPreferredLanguage(req.farmerId, cleanLang);
        res.json({ message: 'Preferred language synced successfully.', language: cleanLang });
    } catch (error) {
        console.error('Language Sync Error:', error);
        res.status(500).json({ error: 'Failed to sync preferred language.' });
    }
});

// -------------------------------------------------------------
// 8c. Public Signed IVR Audio Endpoint + SMS/Voice Test Trigger (No WhatsApp)
// -------------------------------------------------------------
const {
    verifyAndTakeClipMeta,
    synthesizeClipMp3,
    dispatchSmsAndVoiceAlert,
    isTwilioConfigured
} = require('../services/telecomAlertService');

router.get('/voice-audio/:tokenFile', async (req, res) => {
    try {
        const cleanToken = String(req.params.tokenFile || '').replace(/\.mp3$/i, '');
        const meta = verifyAndTakeClipMeta(cleanToken);
        if (!meta) {
            return res.status(404).send('Voice clip token invalid or expired.');
        }
        const mp3Buf = await synthesizeClipMp3(meta.text, meta.lang);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'no-store');
        res.send(mp3Buf);
    } catch (err) {
        console.error('IVR voice audio error:', err.message);
        res.status(500).send('Audio synthesis failed.');
    }
});

router.post('/test-telecom-alert', requireFarmerAuth, farmerActionLimiter, async (req, res) => {
    if (isProductionEnvironment()) {
        return res.status(403).json({ success: false, error: 'Test telecom endpoint is disabled in production.' });
    }
    try {
        const Farmer = require('../models/Farmer');
        const farmer = await Farmer.findById(req.farmerId);
        if (!farmer || !farmer.phone) {
            return res.status(400).json({ success: false, error: 'Registered farmer phone not found.' });
        }
        const prefs = await notificationService.getFarmerNotificationPreferences(req.farmerId);
        const lang = await notificationService.getFarmerPreferredLanguage(req.farmerId);
        const sampleMsg = String(req.body?.message || 'Krishi Vaani Urgent Advisory: Check spray wind and morning mandi prices.').slice(0, 280);
        const channel = String(req.body?.channel || 'BOTH').toUpperCase();

        const result = await dispatchSmsAndVoiceAlert(req.farmerId, {
            phone: farmer.phone,
            crop: req.body?.crop || 'Tomato',
            message: sampleMsg,
            priority: 'HIGH',
            lang,
            smsEnabled: channel === 'SMS' || channel === 'BOTH' ? true : Boolean(prefs.sms_enabled),
            voiceEnabled: channel === 'VOICE' || channel === 'BOTH' ? true : Boolean(prefs.voice_call_enabled),
            dailyCap: prefs.daily_paid_cap || 2,
            forceSimulate: process.env.ALERTGUARD_DRY_RUN === 'true' || req.body?.dryRun !== false
        });

        res.json({
            success: true,
            twilioConfigured: isTwilioConfigured(),
            result
        });
    } catch (err) {
        console.error('Test telecom alert error:', err.message);
        res.status(500).json({ success: false, error: 'Failed to evaluate SMS / Voice alert.' });
    }
});

// -------------------------------------------------------------
// 8d. POST /api/notifications/evaluate-weather-self (Controlled Single-Farmer Check)
// Evaluates ONLY req.farmerId against live OpenWeather thresholds without broadcasting to all farmers.
// -------------------------------------------------------------
router.post('/evaluate-weather-self', requireFarmerAuth, farmerActionLimiter, async (req, res) => {
    try {
        const { runAlertGuardCheck } = require('../scheduler/alertGuard');
        const isGlobalDryRun = process.env.ALERTGUARD_DRY_RUN === 'true';
        const stats = await runAlertGuardCheck({
            targetFarmerId: req.farmerId,
            allowControlledDispatch: !isGlobalDryRun
        });
        return res.json({
            success: true,
            checked: stats.checked,
            alertsTriggered: stats.alertsTriggered,
            skipped: stats.skipped,
            errors: stats.errors,
            results: stats.results || []
        });
    } catch (err) {
        console.error('Controlled self weather eval error:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to evaluate weather alert for your farm.' });
    }
});

// -------------------------------------------------------------
// 8e. POST /api/notifications/evaluate-mandi-self (Controlled Single-Farmer Mandi Target Check)
// Evaluates ONLY req.farmerId's saved Mandi targets/prefs against market_prices without affecting other farmers.
// -------------------------------------------------------------
router.post('/evaluate-mandi-self', requireFarmerAuth, farmerActionLimiter, async (req, res) => {
    try {
        const { evaluateFarmerPriceTargetsAfterSync } = require('../services/mandiSyncService');
        const evalRes = await evaluateFarmerPriceTargetsAfterSync({
            targetFarmerId: req.farmerId
        });
        return res.json({
            success: true,
            ...evalRes
        });
    } catch (err) {
        console.error('Controlled self mandi eval error:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to evaluate Mandi alert rules.' });
    }
});

// -------------------------------------------------------------
// 8f. POST /api/notifications/evaluate-crop-self (Controlled Single-Farmer Crop-Risk Check)
// Evaluates ONLY req.farmerId's registered crops against weather conditions; supports dryRun mode.
// -------------------------------------------------------------
router.post('/evaluate-crop-self', requireFarmerAuth, farmerActionLimiter, async (req, res) => {
    try {
        const { runAlertGuardCheck } = require('../scheduler/alertGuard');
        const isGlobalDryRun = process.env.ALERTGUARD_DRY_RUN === 'true';
        const dryRun = isGlobalDryRun
            ? true
            : (req.body?.dryRun !== undefined ? Boolean(req.body.dryRun) : true);

        const stats = await runAlertGuardCheck({
            targetFarmerId: req.farmerId,
            allowControlledDispatch: !isGlobalDryRun && !dryRun,
            cropDryRun: dryRun,
            skipWeatherAlerts: true
        });
        return res.json({
            success: true,
            dryRun,
            checked: stats.checked,
            skipped: stats.skipped,
            cropAlertsEvaluated: stats.cropAlertsEvaluated,
            cropAlertsTriggered: stats.cropAlertsTriggered,
            cropAlertsSuppressed: stats.cropAlertsSuppressed,
            cropSkippedNoCrops: stats.cropSkippedNoCrops,
            errors: stats.errors,
            cropResults: stats.cropResults || []
        });
    } catch (err) {
        console.error('Controlled self crop eval error:', err.message);
        return res.status(500).json({ success: false, error: 'Failed to evaluate crop alerts for your farm.' });
    }
});

module.exports = router;

