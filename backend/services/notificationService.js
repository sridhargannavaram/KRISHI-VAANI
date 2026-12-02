const admin = require('firebase-admin');
const { getMessaging } = require('firebase-admin/messaging');
const fs = require('fs');
const path = require('path');
const { query } = require('../config/db');

let firebaseApp = null;
let isFirebaseConfigured = false;

// -------------------------------------------------------------
// 1. Safe, Production-Ready Firebase Admin SDK Initialization
// -------------------------------------------------------------
function initializeFirebaseAdmin() {
    if (firebaseApp) return firebaseApp;

    console.log('🔧 Firebase Admin SDK: Attempting initialization...');

    try {
        // Strategy A: Service Account JSON String in Environment Variable
        if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
            console.log('🔧 Firebase: Trying Strategy A (FIREBASE_SERVICE_ACCOUNT_KEY env var)...');
            let serviceAccount;
            try {
                serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
            } catch (e) {
                // If base64 encoded
                const decoded = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_KEY, 'base64').toString('utf-8');
                serviceAccount = JSON.parse(decoded);
            }
            firebaseApp = admin.initializeApp({
                credential: admin.cert(serviceAccount)
            });
            isFirebaseConfigured = true;
            console.log('✅ Firebase Admin SDK Initialized via FIREBASE_SERVICE_ACCOUNT_KEY env var.');
            return firebaseApp;
        } else {
            console.log('ℹ️ Firebase: Strategy A skipped (FIREBASE_SERVICE_ACCOUNT_KEY not set).');
        }

        // Strategy B: Dedicated Individual Environment Variables
        if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
            console.log('🔧 Firebase: Trying Strategy B (individual FIREBASE_* env vars)...');
            const privateKey = process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n');
            firebaseApp = admin.initializeApp({
                credential: admin.cert({
                    projectId: process.env.FIREBASE_PROJECT_ID,
                    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                    privateKey: privateKey
                })
            });
            isFirebaseConfigured = true;
            console.log('✅ Firebase Admin SDK Initialized via FIREBASE_* individual env vars.');
            return firebaseApp;
        } else {
            console.log('ℹ️ Firebase: Strategy B skipped (missing FIREBASE_CLIENT_EMAIL or FIREBASE_PRIVATE_KEY).');
        }

        // Strategy C: Local serviceAccountKey.json file (DEVELOPMENT ONLY - strictly skipped in production)
        if (process.env.NODE_ENV !== 'production') {
            const localKeyPath = path.join(__dirname, '..', 'serviceAccountKey.json');
            const altLocalKeyPath = path.join(__dirname, '..', 'firebase-admin.json');

            if (fs.existsSync(localKeyPath)) {
                console.log('🔧 Firebase: Trying Strategy C (local development serviceAccountKey.json)...');
                const serviceAccount = JSON.parse(fs.readFileSync(localKeyPath, 'utf8'));
                firebaseApp = admin.initializeApp({
                    credential: admin.cert(serviceAccount)
                });
                isFirebaseConfigured = true;
                console.log('✅ Firebase Admin SDK Initialized via local serviceAccountKey.json (dev).');
                return firebaseApp;
            } else if (fs.existsSync(altLocalKeyPath)) {
                console.log('🔧 Firebase: Trying Strategy C (local development firebase-admin.json)...');
                const serviceAccount = JSON.parse(fs.readFileSync(altLocalKeyPath, 'utf8'));
                firebaseApp = admin.initializeApp({
                    credential: admin.cert(serviceAccount)
                });
                isFirebaseConfigured = true;
                console.log('✅ Firebase Admin SDK Initialized via local firebase-admin.json (dev).');
                return firebaseApp;
            }
        }

        // Strategy D: GOOGLE_APPLICATION_CREDENTIALS default path (DEVELOPMENT ONLY)
        if (process.env.NODE_ENV !== 'production' && process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
            console.log('🔧 Firebase: Trying Strategy D (GOOGLE_APPLICATION_CREDENTIALS)...');
            firebaseApp = admin.initializeApp({
                credential: admin.applicationDefault()
            });
            isFirebaseConfigured = true;
            console.log('✅ Firebase Admin SDK Initialized via GOOGLE_APPLICATION_CREDENTIALS.');
            return firebaseApp;
        }

        // Graceful Unconfigured Mode
        console.log('⚠️ Firebase Admin SDK: Initialization strategies exhausted. Push notifications DISABLED.');
        console.log('💡 In production, provide the FIREBASE_SERVICE_ACCOUNT_KEY environment variable.');
        isFirebaseConfigured = false;
        return null;
    } catch (error) {
        console.warn('⚠️ Firebase Admin SDK Initialization Warning:', error.message);
        isFirebaseConfigured = false;
        return null;
    }
}

// Initialize on module load
initializeFirebaseAdmin();

// -------------------------------------------------------------
// 2. Token & Device Management (PostgreSQL)
// -------------------------------------------------------------

/**
 * Register or update an FCM device token for an authenticated farmer
 */
async function registerDeviceToken(farmerId, fcmToken, deviceType = 'web', browserInfo = '') {
    if (!farmerId || !fcmToken) throw new Error('farmerId and fcmToken are required');

    const cleanToken = fcmToken.trim();
    if (cleanToken.length < 10) throw new Error('Invalid FCM token format');

    const sql = `
        INSERT INTO notification_devices (farmer_id, fcm_token, device_type, browser_info, is_active, updated_at, last_used_at)
        VALUES ($1, $2, $3, $4, TRUE, NOW(), NOW())
        ON CONFLICT (fcm_token)
        DO UPDATE SET
            farmer_id = EXCLUDED.farmer_id,
            device_type = EXCLUDED.device_type,
            browser_info = EXCLUDED.browser_info,
            is_active = TRUE,
            updated_at = NOW(),
            last_used_at = NOW()
        RETURNING id, farmer_id, device_type, is_active, created_at;
    `;
    const res = await query(sql, [farmerId, cleanToken, deviceType, browserInfo || '']);
    return res.rows[0];
}

/**
 * Deactivate an FCM device token (e.g. on logout or permission revoke)
 */
async function unregisterDeviceToken(farmerId, fcmToken) {
    if (!fcmToken) return false;
    const sql = `
        UPDATE notification_devices
        SET is_active = FALSE, updated_at = NOW()
        WHERE fcm_token = $1 AND (farmer_id = $2 OR $2 IS NULL);
    `;
    await query(sql, [fcmToken.trim(), farmerId]);
    return true;
}

/**
 * Mark a token inactive when Firebase reports it invalid/unregistered
 */
async function markTokenInactive(fcmToken) {
    if (!fcmToken) return;
    try {
        await query(
            `UPDATE notification_devices SET is_active = FALSE, updated_at = NOW() WHERE fcm_token = $1`,
            [fcmToken.trim()]
        );
    } catch (e) {
        console.error('Error marking token inactive:', e.message);
    }
}

/**
 * Retrieve all active FCM tokens for a farmer
 */
async function getFarmerActiveTokens(farmerId) {
    if (!farmerId) return [];
    const res = await query(
        `SELECT fcm_token FROM notification_devices WHERE farmer_id = $1 AND is_active = TRUE`,
        [farmerId]
    );
    return res.rows.map(r => r.fcm_token);
}

// -------------------------------------------------------------
// 3. In-App Notification History Management (PostgreSQL Source of Truth)
// -------------------------------------------------------------

/**
 * Record an in-app notification in PostgreSQL
 */
async function recordNotification(farmerId, {
    title,
    message,
    type = 'GENERAL',
    priority = 'MEDIUM',
    source = 'SYSTEM',
    actionUrl = '/dashboard.html',
    metadata = {}
}) {
    if (!farmerId || !title || !message) {
        throw new Error('farmerId, title, and message are required');
    }

    const sql = `
        INSERT INTO in_app_notifications (farmer_id, title, message, type, priority, source, action_url, metadata, is_read, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NOW())
        RETURNING id, farmer_id, title, message, type, priority, source, action_url, metadata, is_read, created_at;
    `;
    const res = await query(sql, [
        farmerId,
        title.substring(0, 255),
        message,
        type.toUpperCase(),
        priority.toUpperCase(),
        source.toUpperCase(),
        actionUrl || '/dashboard.html',
        JSON.stringify(metadata || {})
    ]);
    return res.rows[0];
}

/**
 * Fetch notification history for a farmer within parameterized 5-day visibility window
 * Older notifications remain untouched in PostgreSQL (no deletion).
 */
async function getNotificationHistory(farmerId, limit = 20, onlyUnread = false, offset = 0, days = 5) {
    if (!farmerId) return [];
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const offsetNum = Math.max(parseInt(offset, 10) || 0, 0);
    const daysNum = Math.max(parseInt(days, 10) || 5, 1);

    let sql = `
        SELECT id, title, message, type, priority, source, action_url, metadata, is_read, created_at
        FROM in_app_notifications
        WHERE farmer_id = $1
          AND created_at >= NOW() - ($2 * INTERVAL '1 day')
    `;
    const params = [farmerId, daysNum];
    if (onlyUnread) {
        sql += ` AND is_read = FALSE`;
    }
    sql += ` ORDER BY created_at DESC LIMIT $3 OFFSET $4`;
    params.push(limitNum, offsetNum);

    const res = await query(sql, params);
    return res.rows;
}

/**
 * Count unread notifications within the 5-day visibility window
 */
async function getUnreadNotificationCount(farmerId, days = 5) {
    if (!farmerId) return 0;
    const daysNum = Math.max(parseInt(days, 10) || 5, 1);
    const sql = `
        SELECT COUNT(*)::int AS count
        FROM in_app_notifications
        WHERE farmer_id = $1
          AND is_read = FALSE
          AND created_at >= NOW() - ($2 * INTERVAL '1 day')
    `;
    const res = await query(sql, [farmerId, daysNum]);
    return res.rows[0]?.count || 0;
}

/**
 * Count total notifications within the 5-day visibility window
 */
async function getNotificationCount(farmerId, days = 5, onlyUnread = false) {
    if (!farmerId) return 0;
    const daysNum = Math.max(parseInt(days, 10) || 5, 1);
    let sql = `
        SELECT COUNT(*)::int AS count
        FROM in_app_notifications
        WHERE farmer_id = $1
          AND created_at >= NOW() - ($2 * INTERVAL '1 day')
    `;
    if (onlyUnread) {
        sql += ` AND is_read = FALSE`;
    }
    const res = await query(sql, [farmerId, daysNum]);
    return res.rows[0]?.count || 0;
}

/**
 * Mark notification as read
 */
async function markNotificationAsRead(farmerId, notificationId) {
    const res = await query(
        `UPDATE in_app_notifications SET is_read = TRUE WHERE id = $1 AND farmer_id = $2 RETURNING id, is_read`,
        [notificationId, farmerId]
    );
    return res.rows.length > 0;
}

/**
 * Mark all notifications as read for a farmer
 */
async function markAllNotificationsAsRead(farmerId) {
    const res = await query(
        `UPDATE in_app_notifications SET is_read = TRUE WHERE farmer_id = $1 AND is_read = FALSE`,
        [farmerId]
    );
    return res.rowCount;
}

// -------------------------------------------------------------
// 4. Duplicate Notification Spam Prevention
// -------------------------------------------------------------

// -------------------------------------------------------------
// 4. Duplicate Notification Spam Prevention
// -------------------------------------------------------------

/**
 * Checks if an identical alert was sent to the farmer within the last N hours
 * Deduplicates by same event (type + district + severity/priority) within 6 hours.
 */
async function isDuplicateRecentAlert(farmerId, title, type, hours = 6, metadata = {}, priority = 'MEDIUM') {
    try {
        const hoursNum = parseInt(hours, 10) || 6;
        const normType = (type || 'GENERAL').toUpperCase();
        const normPriority = (priority || 'MEDIUM').toUpperCase();
        const d = (metadata.district || '').trim().toLowerCase();
        const c = (metadata.crop || '').trim().toLowerCase();

        const sql = `
            SELECT id FROM in_app_notifications
            WHERE farmer_id = $1
              AND type = $2
              AND priority = $3
              AND created_at >= NOW() - ($4 * INTERVAL '1 hour')
              AND (
                  title = $5
                  OR (
                      $6 != '' AND
                      LOWER(COALESCE(metadata->>'district', '')) = $6
                      AND (
                          $7 = '' OR LOWER(COALESCE(metadata->>'crop', '')) = $7
                      )
                  )
              )
            LIMIT 1;
        `;
        const res = await query(sql, [farmerId, normType, normPriority, hoursNum, title, d, c]);
        return res.rows.length > 0;
    } catch (e) {
        return false;
    }
}

/**
 * Dedicated event deduplication helper:
 * Suppresses if identical (type + district + crop + date) occurred within 6 hours
 */
async function isDuplicateEventAlert(farmerId, { type, district = '', crop = '', date = '', hours = 6 } = {}) {
    try {
        const hoursNum = parseInt(hours, 10) || 6;
        const d = (district || '').trim().toLowerCase();
        const c = (crop || '').trim().toLowerCase();
        const dt = (date || '').trim() || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

        const sql = `
            SELECT id FROM in_app_notifications
            WHERE farmer_id = $1
              AND type = $2
              AND created_at >= NOW() - ($3 * INTERVAL '1 hour')
              AND LOWER(COALESCE(metadata->>'district', '')) = $4
              AND LOWER(COALESCE(metadata->>'crop', '')) = $5
              AND (
                  COALESCE(metadata->>'date', '') = $6
                  OR (created_at AT TIME ZONE 'Asia/Kolkata')::date = $6::date
              )
            LIMIT 1;
        `;
        const res = await query(sql, [farmerId, (type || 'GENERAL').toUpperCase(), hoursNum, d, c, dt]);
        return res.rows.length > 0;
    } catch (e) {
        return false;
    }
}

// -------------------------------------------------------------
// 5. Push Notification Dispatch Engine (FCM + In-App DB)
// -------------------------------------------------------------

/**
 * Send notification to a single farmer with in-app history + FCM Web Push
 * Rule: Daily cap of 4 non-critical pushes per farmer per day (IST day).
 * CRITICAL is exempt. In-app history is ALWAYS saved.
 * Newer alert for same event replaces old alert by tag.
 */
async function sendNotificationToUser(farmerId, {
    title,
    message,
    type = 'GENERAL',
    priority = 'MEDIUM',
    source = 'SYSTEM',
    actionUrl = '/dashboard.html',
    metadata = {},
    preventSpamHours = 6,
    icon = '/assets/images/logo.png',
    dailyCap = 4,
    tag = null
}) {
    if (!farmerId || !title || !message) return null;

    const isCritical = (priority || '').toUpperCase() === 'CRITICAL';

    // 1. Anti-Spam / Dedupe Check: Same event (type + district + severity)
    // must not create a new notification more than once per 6 hours, in-app and push.
    // Fixed: CRITICAL is NOT exempt from event deduplication (prevents 11:02 and 12:02 repetition).
    if (preventSpamHours > 0) {
        const duplicate = await isDuplicateRecentAlert(farmerId, title, type, preventSpamHours, metadata, priority);
        if (duplicate) {
            console.log(`ℹ️ Suppressed duplicate alert "${title}" (${type}/${priority}) for farmer ${farmerId} within ${preventSpamHours}h window.`);
            return { suppressed: true, reason: `Duplicate event alert (${type}/${priority}) within ${preventSpamHours}h window` };
        }
    }

    // 2. Daily Cap Check (Cap = 4 non-critical pushes per farmer per IST day; CRITICAL is exempt)
    let isCapped = false;
    if (!isCritical && dailyCap > 0) {
        try {
            const capRes = await query(
                `SELECT COUNT(*)::int AS cnt FROM in_app_notifications 
                 WHERE farmer_id = $1 
                   AND priority != 'CRITICAL' 
                   AND (metadata->>'push_sent')::boolean = true
                   AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date`,
                [farmerId]
            );
            const pushesSentToday = capRes.rows[0]?.cnt || 0;
            if (pushesSentToday >= dailyCap) {
                console.log(`ℹ️ Daily push cap (${dailyCap}/day IST) reached for farmer ${farmerId} (${pushesSentToday} sent). Saving in-app only.`);
                isCapped = true;
            }
        } catch (capErr) {
            console.warn('⚠️ Daily cap check failed:', capErr.message);
        }
    }

    // 3. PostgreSQL In-App Notification (Always Recorded as Source of Truth)
    const initialMeta = {
        ...(metadata || {}),
        push_sent: false,
        cap_exceeded: isCapped,
        date: metadata?.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    };

    const record = await recordNotification(farmerId, {
        title,
        message,
        type,
        priority,
        source,
        actionUrl,
        metadata: initialMeta
    });

    // If capped, skip push dispatch but keep in-app notification saved
    if (isCapped) {
        return {
            notification: record,
            fcm: {
                sent: false,
                capped: true,
                attemptedTokens: 0,
                successfulTokens: 0,
                reason: `Daily push cap (${dailyCap}/day IST) reached. Saved in-app only.`
            }
        };
    }

    // 4. Deterministic Event Tag (Newer alert for the same event replaces old one by tag)
    const eventDistrict = (metadata?.district || '').toLowerCase().replace(/[^a-z0-9]/g, '-');
    const eventCrop = (metadata?.crop || '').toLowerCase().replace(/[^a-z0-9]/g, '-');
    const computedTag = tag || metadata?.tag || `krishi-${type.toLowerCase()}-${eventDistrict || 'all'}-${eventCrop || 'all'}`;

    // 5. Dispatch FCM Web Push Notification if Firebase is Configured
    let fcmResult = { sent: false, attemptedTokens: 0, successfulTokens: 0, reason: 'Firebase not configured' };

    if (isFirebaseConfigured && firebaseApp) {
        const tokens = await getFarmerActiveTokens(farmerId);
        fcmResult.attemptedTokens = tokens.length;

        if (tokens.length > 0) {
            const baseUrl = (process.env.FRONTEND_URL || 'https://krishi-vaanii.vercel.app').replace(/\/$/, '');
            const safeIcon = (icon && icon.startsWith('http')) ? icon : `${baseUrl}/assets/images/icon-192.png`;
            const safeBadge = `${baseUrl}/assets/images/badge-96.png`;
            const safeActionUrl = (actionUrl && actionUrl.startsWith('http')) 
                ? actionUrl 
                : `${baseUrl}${actionUrl ? (actionUrl.startsWith('/') ? actionUrl : '/' + actionUrl) : '/dashboard.html'}`;

            const fcmPayload = {
                    tokens: tokens,
                    notification: {
                        title: title,
                        body: message
                    },
                    data: {
                        title: String(title),
                        body: String(message),
                        message: String(message),
                        type: String(type),
                        priority: String(priority),
                        actionUrl: String(safeActionUrl),
                        notificationId: String(record.id),
                        source: String(source),
                        tag: String(computedTag),
                        lang: String(metadata?.lang || 'en')
                    },
                    webpush: {
                        headers: {
                            Urgency: priority === 'LOW' ? 'normal' : 'high'
                        },
                        notification: {
                            title: title,
                            body: message,
                            icon: safeIcon,
                            badge: safeBadge,
                            tag: String(computedTag),
                            click_action: String(safeActionUrl),
                            requireInteraction: priority === 'CRITICAL' || priority === 'HIGH',
                            renotify: true,
                            data: {
                                actionUrl: String(safeActionUrl),
                                notificationId: String(record.id),
                                tag: String(computedTag)
                            }
                        },
                        fcmOptions: {
                            link: String(safeActionUrl)
                        }
                    }
                };

            try {
                const messaging = getMessaging(firebaseApp);
                const response = await messaging.sendEachForMulticast(fcmPayload);
                fcmResult.sent = true;
                fcmResult.successfulTokens = response.successCount;
                fcmResult.reason = null;

                // Update database record to mark push as sent
                if (response.successCount > 0) {
                    await query(
                        `UPDATE in_app_notifications 
                         SET metadata = jsonb_set(COALESCE(metadata, '{}'::jsonb), '{push_sent}', 'true'::jsonb) 
                         WHERE id = $1`,
                        [record.id]
                    );
                    record.metadata = { ...record.metadata, push_sent: true };
                }

                // Inspect failures & clean invalid tokens
                if (response.failureCount > 0) {
                    response.responses.forEach((resp, idx) => {
                        if (!resp.success) {
                            const errCode = resp.error?.code;
                            const failedToken = tokens[idx];
                            if (
                                errCode === 'messaging/registration-token-not-registered' ||
                                errCode === 'messaging/invalid-registration-token' ||
                                errCode === 'messaging/mismatched-credential'
                            ) {
                                console.log(`🧹 Deactivating expired/invalid FCM token: ${failedToken?.substring(0, 12)}...`);
                                markTokenInactive(failedToken);
                            }
                        }
                    });
                }
            } catch (fcmErr) {
                console.error('❌ FCM Multicast Dispatch Error:', fcmErr.message);
                fcmResult.reason = fcmErr.message;
            }
        } else {
            fcmResult.reason = 'No active FCM tokens registered for farmer';
        }
    }

    return {
        notification: record,
        fcm: fcmResult
    };
}

/**
 * Send notification to multiple farmers
 */
async function sendNotificationToUsers(farmerIds, payload) {
    if (!Array.isArray(farmerIds) || farmerIds.length === 0) return [];
    const results = [];
    for (const farmerId of farmerIds) {
        try {
            const res = await sendNotificationToUser(farmerId, payload);
            if (res) results.push(res);
        } catch (err) {
            console.error(`Failed to send notification to farmer ${farmerId}:`, err.message);
        }
    }
    return results;
}

/**
 * Helper: Send Weather Alert to a Farmer (Smart & Multi-Language)
 * Guarantees NO invented numbers (temp, wind, rainfall). Missing numbers use non-numeric template variants.
 */
async function sendWeatherAlert(farmerId, {
    temp = null,
    humidity = null,
    wind = null,
    rainfall = null,
    isRaining = false,
    alertText = null,
    district = '',
    priority = null
}) {
    let templateKey = null;
    let computedPriority = priority;

    // Evaluate rainfall against documented IMD thresholds if numeric rainfall is present
    if (rainfall != null && !isNaN(rainfall)) {
        const rainEval = evaluateRainAlert(rainfall);
        if (!rainEval.sendAlert) {
            console.log(`ℹ️ Weather alert suppressed for farmer ${farmerId}: rainfall ${rainfall} mm/h is light (< 2.5 mm/h).`);
            return { suppressed: true, reason: rainEval.reason };
        }
        templateKey = rainEval.templateKey;
        computedPriority = priority || rainEval.priority;
    } else if (isRaining) {
        templateKey = 'WEATHER_RAIN';
        computedPriority = priority || 'HIGH';
    } else if (temp != null && Number(temp) > 35) {
        templateKey = 'WEATHER_HEAT';
        computedPriority = priority || 'HIGH';
    } else if (wind != null && Number(wind) > 15) {
        templateKey = 'WEATHER_WIND';
        computedPriority = priority || 'HIGH';
    }

    const cleanDistrict = district && String(district).trim() ? String(district).trim() : null;

    return await sendSmartNotification(farmerId, {
        templateKey,
        templateVars: {
            district: cleanDistrict,
            hours: '3',
            temp: temp != null ? String(temp) : null,
            wind: wind != null ? String(wind) : null,
            rainfall: (rainfall != null && !isNaN(rainfall) && Number(rainfall) > 0) ? String(rainfall) : null,
            humidity: humidity != null ? String(humidity) : null
        },
        title: alertText || 'Weather Alert',
        message: alertText || 'Weather conditions require attention in your area.',
        type: 'WEATHER',
        priority: computedPriority || 'MEDIUM',
        source: 'ALERT_GUARD',
        actionUrl: '/dashboard.html#weather',
        metadata: { temp, humidity, wind, rainfall, isRaining, district: cleanDistrict }
    });
}

/**
 * Helper: Send Crop Advisory / Pest Alert to a Farmer (Smart & Multi-Language)
 * Guarantees NO literal word 'Crop' when crop is missing. Uses crop-free template variants.
 */
async function sendCropAlert(farmerId, {
    crop = null,
    riskType = null,
    alertText = null,
    priority = 'MEDIUM',
    district = null,
    humidity = null
}) {
    let cleanCrop = crop && String(crop).trim().toLowerCase() !== 'crop' ? String(crop).trim() : null;
    const cleanRisk = riskType && String(riskType).trim() ? String(riskType).trim() : null;
    const cleanDistrict = district && String(district).trim() ? String(district).trim() : null;

    const title = cleanCrop
        ? `🌾 ${cleanCrop} Alert — ${cleanRisk || 'Field Risk'}`
        : `🌾 Disease Risk Alert — ${cleanRisk || 'Field Risk'}`;

    return await sendSmartNotification(farmerId, {
        templateKey: 'CROP_DISEASE_RISK',
        templateVars: {
            crop: cleanCrop,
            risk: cleanRisk,
            district: cleanDistrict,
            humidity: humidity != null ? String(humidity) : null
        },
        title,
        message: alertText || 'Crop disease risk advisory. See recommended steps in the app.',
        type: 'CROP',
        priority,
        source: 'AGRI_INTEL',
        actionUrl: '/crop-alerts.html',
        metadata: { crop: cleanCrop, riskType: cleanRisk, district: cleanDistrict, humidity }
    });
}

const { formatTemplate, validateTemplateVariables, getTemplateSeverity, SUPPORTED_LANGUAGES, evaluateRainAlert, RAIN_THRESHOLDS } = require('./notificationTemplates');

// -------------------------------------------------------------
// 6. Farmer Notification Preferences & Language Management
// -------------------------------------------------------------

const DEFAULT_PREFERENCES = {
    weather_alerts: true,
    crop_alerts: true,
    mandi_alerts: true,
    ai_advisory: true,
    news_alerts: false,
    scheme_alerts: false,
    critical_always: true,
    quiet_hours_enabled: false,
    quiet_start_hour: 22,
    quiet_end_hour: 6,
    mandi_crop_preferences: []
};

/**
 * Fetch a farmer's notification preferences (with safe defaults)
 */
async function getFarmerNotificationPreferences(farmerId) {
    if (!farmerId) return { ...DEFAULT_PREFERENCES };
    try {
        const res = await query(
            `SELECT weather_alerts, crop_alerts, mandi_alerts, ai_advisory, news_alerts, scheme_alerts, critical_always, quiet_hours_enabled, quiet_start_hour, quiet_end_hour, COALESCE(mandi_crop_preferences, '[]'::jsonb) AS mandi_crop_preferences
             FROM notification_preferences WHERE farmer_id = $1`,
            [farmerId]
        );
        if (res.rows.length > 0) {
            return { ...DEFAULT_PREFERENCES, ...res.rows[0] };
        }
    } catch (err) {
        console.warn('⚠️ Could not fetch farmer notification preferences:', err.message);
    }
    return { ...DEFAULT_PREFERENCES };
}

/**
 * Update or insert a farmer's notification preferences
 */
async function updateFarmerNotificationPreferences(farmerId, prefs = {}) {
    if (!farmerId) throw new Error('farmerId is required');

    const weatherAlerts = prefs.weather_alerts !== undefined ? !!prefs.weather_alerts : true;
    const cropAlerts = prefs.crop_alerts !== undefined ? !!prefs.crop_alerts : true;
    const mandiAlerts = prefs.mandi_alerts !== undefined ? !!prefs.mandi_alerts : true;
    const aiAdvisory = prefs.ai_advisory !== undefined ? !!prefs.ai_advisory : true;
    const newsAlerts = prefs.news_alerts !== undefined ? !!prefs.news_alerts : false;
    const schemeAlerts = prefs.scheme_alerts !== undefined ? !!prefs.scheme_alerts : false;
    const criticalAlways = prefs.critical_always !== undefined ? !!prefs.critical_always : true;
    const quietHoursEnabled = prefs.quiet_hours_enabled !== undefined ? !!prefs.quiet_hours_enabled : false;
    const quietStartHour = Number.isInteger(prefs.quiet_start_hour) ? prefs.quiet_start_hour : 22;
    const quietEndHour = Number.isInteger(prefs.quiet_end_hour) ? prefs.quiet_end_hour : 6;

    let mandiCropJson = null;
    if (prefs.mandi_crop_preferences !== undefined) {
        const mandiCropPrefs = [];
        if (Array.isArray(prefs.mandi_crop_preferences)) {
            const seen = new Set();
            for (const item of prefs.mandi_crop_preferences) {
                const cropName = typeof item === 'string' ? item.trim() : (item && item.crop ? String(item.crop).trim() : '');
                if (!cropName) continue;
                const lower = cropName.toLowerCase();
                if (seen.has(lower)) continue; // prevent duplicate crop selections
                seen.add(lower);
                const isEnabled = typeof item === 'object' && item.enabled !== undefined ? !!item.enabled : true;
                const rawTarget = typeof item === 'object' && item.targetPrice !== undefined && item.targetPrice !== null && item.targetPrice !== ''
                    ? Number(item.targetPrice)
                    : null;
                const targetPrice = (rawTarget !== null && Number.isFinite(rawTarget) && rawTarget > 0 && rawTarget <= 1000000)
                    ? Math.round(rawTarget)
                    : null;
                const direction = typeof item === 'object' && (item.direction === 'below' || item.direction === 'above')
                    ? item.direction
                    : 'above';
                const rawPct = typeof item === 'object' && item.pctThreshold !== undefined && item.pctThreshold !== null
                    ? Number(item.pctThreshold)
                    : 10;
                const pctThreshold = (Number.isFinite(rawPct) && rawPct >= 1 && rawPct <= 100) ? Math.round(rawPct) : 10;
                mandiCropPrefs.push({
                    crop: cropName,
                    enabled: isEnabled,
                    ...(targetPrice !== null ? { targetPrice } : {}),
                    direction,
                    pctThreshold
                });
            }
        }
        mandiCropJson = JSON.stringify(mandiCropPrefs);
    }

    const sql = `
        INSERT INTO notification_preferences (
            farmer_id, weather_alerts, crop_alerts, mandi_alerts, ai_advisory, news_alerts, scheme_alerts,
            critical_always, quiet_hours_enabled, quiet_start_hour, quiet_end_hour, mandi_crop_preferences, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, COALESCE($12::jsonb, '[]'::jsonb), NOW())
        ON CONFLICT (farmer_id)
        DO UPDATE SET
            weather_alerts = EXCLUDED.weather_alerts,
            crop_alerts = EXCLUDED.crop_alerts,
            mandi_alerts = EXCLUDED.mandi_alerts,
            ai_advisory = EXCLUDED.ai_advisory,
            news_alerts = EXCLUDED.news_alerts,
            scheme_alerts = EXCLUDED.scheme_alerts,
            critical_always = EXCLUDED.critical_always,
            quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
            quiet_start_hour = EXCLUDED.quiet_start_hour,
            quiet_end_hour = EXCLUDED.quiet_end_hour,
            mandi_crop_preferences = CASE 
                WHEN $12::text IS NOT NULL THEN $12::jsonb 
                ELSE notification_preferences.mandi_crop_preferences 
            END,
            updated_at = NOW()
        RETURNING *;
    `;

    const res = await query(sql, [
        farmerId, weatherAlerts, cropAlerts, mandiAlerts, aiAdvisory, newsAlerts, schemeAlerts,
        criticalAlways, quietHoursEnabled, quietStartHour, quietEndHour, mandiCropJson
    ]);
    return res.rows[0];
}

/**
 * Fetch a farmer's preferred language
 */
async function getFarmerPreferredLanguage(farmerId) {
    if (!farmerId) return 'en';
    try {
        const res = await query(`SELECT preferred_language FROM farmers WHERE id = $1`, [farmerId]);
        if (res.rows.length > 0 && res.rows[0].preferred_language) {
            return res.rows[0].preferred_language;
        }
    } catch (err) {
        console.warn('⚠️ Could not fetch farmer preferred language:', err.message);
    }
    return 'en';
}

/**
 * Update a farmer's preferred language in PostgreSQL
 */
async function updateFarmerPreferredLanguage(farmerId, lang = 'en') {
    if (!farmerId) return false;
    const validLang = SUPPORTED_LANGUAGES.includes(lang) ? lang : 'en';
    try {
        await query(`UPDATE farmers SET preferred_language = $1, updated_at = NOW() WHERE id = $2`, [validLang, farmerId]);
        return true;
    } catch (err) {
        console.error('Failed to update farmer preferred language:', err.message);
        return false;
    }
}

/**
 * Check if a notification type & priority is allowed by farmer's preferences
 */
function isNotificationAllowed(prefs, type = 'GENERAL', priority = 'MEDIUM', crop = null) {
    const p = (priority || 'MEDIUM').toUpperCase();
    if (p === 'CRITICAL' && prefs.critical_always !== false) {
        return true; // Critical disaster & safety alerts always bypass filters
    }

    const t = (type || 'GENERAL').toUpperCase();
    switch (t) {
        case 'WEATHER':
            return prefs.weather_alerts !== false;
        case 'CROP':
            return prefs.crop_alerts !== false;
        case 'MANDI':
        case 'MARKET': {
            if (prefs.mandi_alerts === false) return false;
            // Per-crop preference check: if farmer has configured specific crop preferences
            if (crop) {
                const cropList = Array.isArray(prefs.mandi_crop_preferences) ? prefs.mandi_crop_preferences : [];
                if (cropList.length > 0) {
                    const normCrop = String(crop).trim().toLowerCase();
                    const matched = cropList.find(c => String(c.crop || '').trim().toLowerCase() === normCrop);
                    // Unselected crops do not trigger alerts; disabled crops do not receive alerts
                    if (!matched || matched.enabled !== true) {
                        return false;
                    }
                } else {
                    // Farmer has not selected any crops yet (unselected crops do not trigger alerts)
                    return false;
                }
            }
            return true;
        }
        case 'AI':
        case 'IRRIGATION':
            return prefs.ai_advisory !== false;
        case 'NEWS':
            return prefs.news_alerts === true;
        case 'SCHEME':
            return prefs.scheme_alerts === true;
        default:
            return true;
    }
}

/**
 * Check if current time falls in farmer's Quiet Hours (computed in IST UTC+5:30)
 */
function isInQuietHours(prefs) {
    if (!prefs || !prefs.quiet_hours_enabled) return false;

    // Explicitly compute current hour in Indian Standard Time (Asia/Kolkata)
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        hour12: false
    });
    const istHour = parseInt(formatter.format(new Date()), 10) % 24;

    const start = prefs.quiet_start_hour !== undefined ? prefs.quiet_start_hour : 22; // 10 PM
    const end = prefs.quiet_end_hour !== undefined ? prefs.quiet_end_hour : 6;      // 6 AM

    if (start > end) {
        // Overnight quiet hours (e.g. 22 to 6)
        return istHour >= start || istHour < end;
    } else {
        return istHour >= start && istHour < end;
    }
}

/**
 * Check if a notification priority & type qualifies to bypass quiet hours
 * Rules:
 * 1. CRITICAL always bypasses quiet hours
 * 2. HIGH weather alerts within 3 hours bypass quiet hours
 * 3. MEDIUM and LOW (and non-imminent HIGH) are held
 */
function shouldBypassQuietHours(priority, type, metadata = {}) {
    const p = (priority || '').toUpperCase();
    if (p === 'CRITICAL') return true;
    if (p === 'HIGH' && (type || '').toUpperCase() === 'WEATHER') {
        const h = metadata?.hours !== undefined ? Number(metadata.hours) : null;
        if (h === null || isNaN(h) || h <= 3 || metadata?.isImminent || metadata?.within3Hours) {
            return true;
        }
    }
    return false;
}

/**
 * Smart Notification Wrapper:
 * Applies farmer preferences, quiet hours filter, and multi-language template resolution
 * before delegating to the existing, verified sendNotificationToUser() core.
 */
async function sendSmartNotification(farmerId, {
    templateKey = null,
    templateVars = {},
    title,
    message,
    type = 'GENERAL',
    priority = 'MEDIUM',
    source = 'SYSTEM',
    actionUrl = '/dashboard.html',
    metadata = {},
    preventSpamHours = 6,
    icon = '/assets/images/logo.png',
    dailyCap = 4,
    tag = null
}) {
    if (!farmerId) return null;

    try {
        // 1. Check Farmer Preferences
        const alertCrop = templateVars?.crop || metadata?.crop || null;
        const prefs = await getFarmerNotificationPreferences(farmerId);
        if (!isNotificationAllowed(prefs, type, priority, alertCrop)) {
            console.log(`ℹ️ Suppressed notification (${type}/${priority}${alertCrop ? ' for ' + alertCrop : ''}) for farmer ${farmerId} based on preferences.`);
            return { suppressed: true, reason: 'Suppressed based on farmer preferences' };
        }

        // Merge templateVars into metadata for dedupe & tag generation
        const mergedMeta = {
            ...(metadata || {}),
            district: templateVars?.district || metadata?.district || '',
            crop: templateVars?.crop || metadata?.crop || '',
            hours: templateVars?.hours !== undefined ? templateVars.hours : metadata?.hours,
            date: metadata?.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        };

        // 2. Resolve Farmer Language & Template (done before quiet check so priority is exact)
        let finalTitle = title;
        let finalMessage = message;

        if (templateKey) {
            const lang = await getFarmerPreferredLanguage(farmerId);
            mergedMeta.lang = lang;
            const validation = validateTemplateVariables(templateKey, templateVars);
            if (validation.missing.length > 0) {
                console.warn(`⚠️ Template ${templateKey} missing variables: ${validation.missing.join(', ')}`);
            }
            const localized = formatTemplate(templateKey, lang, templateVars);
            finalTitle = localized.title || title;
            finalMessage = localized.body || message;
            // Use template severity if no explicit priority was provided
            if (!priority || priority === 'MEDIUM') {
                const tplSeverity = localized.severity || getTemplateSeverity(templateKey);
                const severityToPriority = { CRITICAL: 'CRITICAL', WARNING: 'HIGH', ADVISORY: 'MEDIUM', INFO: 'LOW' };
                priority = severityToPriority[tplSeverity] || priority;
            }
        }

        // 3. Check Quiet Hours
        // Rule: CRITICAL bypasses; HIGH weather alert within 3h bypasses; MEDIUM/LOW are held
        if (isInQuietHours(prefs)) {
            const bypass = shouldBypassQuietHours(priority, type, mergedMeta);
            if (!bypass) {
                console.log(`🌙 Notification (${type}/${priority}) held for farmer ${farmerId} during quiet hours.`);
                // Record in-app notification with held status, but suppress intrusive push
                mergedMeta.held_during_quiet_hours = true;
                const heldRecord = await recordNotification(farmerId, {
                    title: finalTitle,
                    message: finalMessage,
                    type,
                    priority,
                    source,
                    actionUrl,
                    metadata: mergedMeta
                });
                return {
                    held: true,
                    notification: heldRecord,
                    reason: `Held during quiet hours (${priority} priority held)`
                };
            }
        }

        // 4. Delegate to sendNotificationToUser Core
        return await sendNotificationToUser(farmerId, {
            title: finalTitle,
            message: finalMessage,
            type,
            priority,
            source,
            actionUrl,
            metadata: mergedMeta,
            preventSpamHours,
            icon,
            dailyCap,
            tag
        });
    } catch (err) {
        console.error('⚠️ Smart notification fallback to direct send:', err.message);
        // Fail-safe fallback to ensure no critical notification is ever lost
        return await sendNotificationToUser(farmerId, {
            title,
            message,
            type,
            priority,
            source,
            actionUrl,
            metadata,
            preventSpamHours,
            icon,
            dailyCap,
            tag
        });
    }
}

// -------------------------------------------------------------
// 7. Public Firebase Web Configuration (Safe Placeholders & Env Exposure)
// -------------------------------------------------------------
function getPublicFirebaseWebConfig() {
    const apiKey = (process.env.FIREBASE_API_KEY && process.env.FIREBASE_API_KEY !== 'PLACEHOLDER_FIREBASE_API_KEY')
        ? process.env.FIREBASE_API_KEY
        : '';

    const vapidKey = (process.env.FIREBASE_VAPID_KEY && process.env.FIREBASE_VAPID_KEY !== 'PLACEHOLDER_PUBLIC_VAPID_KEY')
        ? process.env.FIREBASE_VAPID_KEY
        : '';

    const hasConfig = !!(apiKey && vapidKey);
    return {
        hasConfig: hasConfig,
        isConfigured: hasConfig,
        apiKey: apiKey,
        authDomain: process.env.FIREBASE_AUTH_DOMAIN || '',
        projectId: process.env.FIREBASE_PROJECT_ID || '',
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
        messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
        appId: process.env.FIREBASE_APP_ID || '',
        vapidKey: vapidKey
    };
}

/**
 * Trigger a verified Mandi Price Movement alert for a farmer
 * Evaluates per-crop alert preferences and dispatches Web Push & In-App notification
 */
async function triggerMandiPriceAlert(farmerId, { crop, mandi, price, change, previousPrice }) {
    if (!farmerId || !crop || !mandi) {
        throw new Error('farmerId, crop, and mandi are required');
    }
    const changeNum = parseFloat(change) || 0;
    const templateKey = changeNum >= 0 ? 'MANDI_PRICE_SPIKE' : 'MANDI_PRICE_DROP';
    const changeStr = changeNum >= 0 ? `+${Math.abs(changeNum)}` : `-${Math.abs(changeNum)}`;

    return await sendSmartNotification(farmerId, {
        templateKey,
        templateVars: {
            crop,
            mandi,
            price: String(price),
            change: changeStr
        },
        type: 'MANDI',
        priority: Math.abs(changeNum) >= 15 ? 'HIGH' : 'MEDIUM',
        source: 'MANDI_MARKET',
        actionUrl: '/marketplace.html#trends',
        metadata: {
            crop,
            mandi,
            price,
            change: changeStr,
            previousPrice
        },
        preventSpamHours: 6,
        tag: `mandi_${crop.toLowerCase()}_${mandi.toLowerCase()}`
    });
}

module.exports = {
    initializeFirebaseAdmin,
    registerDeviceToken,
    unregisterDeviceToken,
    markTokenInactive,
    getFarmerActiveTokens,
    recordNotification,
    getNotificationHistory,
    getUnreadNotificationCount,
    getNotificationCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    sendNotificationToUser,
    sendNotificationToUsers,
    sendWeatherAlert,
    sendCropAlert,
    sendSmartNotification,
    triggerMandiPriceAlert,
    getFarmerNotificationPreferences,
    updateFarmerNotificationPreferences,
    getFarmerPreferredLanguage,
    updateFarmerPreferredLanguage,
    isNotificationAllowed,
    isInQuietHours,
    shouldBypassQuietHours,
    isDuplicateRecentAlert,
    isDuplicateEventAlert,
    getPublicFirebaseWebConfig,
    getIsFirebaseConfigured: () => isFirebaseConfigured
};

