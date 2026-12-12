const admin = require('firebase-admin');
const { getMessaging } = require('firebase-admin/messaging');
const fs = require('fs');
const path = require('path');
const { query, pool } = require('../config/db');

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
                credential: admin.cert(serviceAccount),
                projectId: serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID || undefined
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
                }),
                projectId: process.env.FIREBASE_PROJECT_ID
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
                    credential: admin.cert(serviceAccount),
                    projectId: serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID || undefined
                });
                isFirebaseConfigured = true;
                console.log('✅ Firebase Admin SDK Initialized via local serviceAccountKey.json (dev).');
                return firebaseApp;
            } else if (fs.existsSync(altLocalKeyPath)) {
                console.log('🔧 Firebase: Trying Strategy C (local development firebase-admin.json)...');
                const serviceAccount = JSON.parse(fs.readFileSync(altLocalKeyPath, 'utf8'));
                firebaseApp = admin.initializeApp({
                    credential: admin.cert(serviceAccount),
                    projectId: serviceAccount.project_id || process.env.FIREBASE_PROJECT_ID || undefined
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
                credential: admin.applicationDefault(),
                projectId: process.env.FIREBASE_PROJECT_ID || undefined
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
async function registerDeviceToken(farmerId, fcmToken, deviceType = 'web', browserInfo = '', previousToken = null) {
    if (!farmerId || !fcmToken) throw new Error('farmerId and fcmToken are required');

    const cleanToken = fcmToken.trim();
    if (cleanToken.length < 10) throw new Error('Invalid FCM token format');

    if (previousToken && typeof previousToken === 'string') {
        const cleanPrev = previousToken.trim();
        if (cleanPrev.length >= 10 && cleanPrev !== cleanToken) {
            await query(
                `UPDATE notification_devices
                 SET is_active = FALSE, updated_at = NOW()
                 WHERE fcm_token = $1 AND farmer_id = $2`,
                [cleanPrev, farmerId]
            );
        }
    }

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
        RETURNING id, farmer_id, fcm_token, device_type, is_active, created_at, updated_at;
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
}, dbQuery = query) {
    if (!farmerId || !title || !message) {
        throw new Error('farmerId, title, and message are required');
    }

    const sql = `
        INSERT INTO in_app_notifications (farmer_id, title, message, type, priority, source, action_url, metadata, is_read, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NOW())
        RETURNING id, farmer_id, title, message, type, priority, source, action_url, metadata, is_read, created_at;
    `;
    const res = await dbQuery(sql, [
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
 * Fetch notification history for a farmer with optional day window & pagination
 * Older notifications remain untouched in PostgreSQL (no deletion).
 */
async function getNotificationHistory(farmerId, limit = 20, onlyUnread = false, offset = 0, days = null) {
    if (!farmerId) return [];
    const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
    const offsetNum = Math.max(parseInt(offset, 10) || 0, 0);
    const daysParsed = days !== null && days !== undefined ? parseInt(days, 10) : NaN;
    const useDaysFilter = Number.isFinite(daysParsed) && daysParsed > 0;

    let sql = `
        SELECT id, title, message, type, priority, source, action_url, metadata, is_read, created_at
        FROM in_app_notifications
        WHERE farmer_id = $1
    `;
    const params = [farmerId];
    if (useDaysFilter) {
        params.push(daysParsed);
        sql += ` AND created_at >= NOW() - ($${params.length} * INTERVAL '1 day')`;
    }
    if (onlyUnread) {
        sql += ` AND is_read = FALSE`;
    }
    params.push(limitNum, offsetNum);
    sql += ` ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`;

    const res = await query(sql, params);
    return res.rows;
}

/**
 * Count unread notifications (optionally bounded by day window)
 */
async function getUnreadNotificationCount(farmerId, days = null) {
    if (!farmerId) return 0;
    const daysParsed = days !== null && days !== undefined ? parseInt(days, 10) : NaN;
    const useDaysFilter = Number.isFinite(daysParsed) && daysParsed > 0;
    const params = [farmerId];
    let sql = `
        SELECT COUNT(*)::int AS count
        FROM in_app_notifications
        WHERE farmer_id = $1
          AND is_read = FALSE
    `;
    if (useDaysFilter) {
        params.push(daysParsed);
        sql += ` AND created_at >= NOW() - ($${params.length} * INTERVAL '1 day')`;
    }
    const res = await query(sql, params);
    return res.rows[0]?.count || 0;
}

/**
 * Count total notifications (optionally bounded by day window)
 */
async function getNotificationCount(farmerId, days = null, onlyUnread = false) {
    if (!farmerId) return 0;
    const daysParsed = days !== null && days !== undefined ? parseInt(days, 10) : NaN;
    const useDaysFilter = Number.isFinite(daysParsed) && daysParsed > 0;
    const params = [farmerId];
    let sql = `
        SELECT COUNT(*)::int AS count
        FROM in_app_notifications
        WHERE farmer_id = $1
    `;
    if (useDaysFilter) {
        params.push(daysParsed);
        sql += ` AND created_at >= NOW() - ($${params.length} * INTERVAL '1 day')`;
    }
    if (onlyUnread) {
        sql += ` AND is_read = FALSE`;
    }
    const res = await query(sql, params);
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
async function isDuplicateRecentAlert(farmerId, title, type, hours = 6, metadata = {}, priority = 'MEDIUM', dbQuery = query) {
    try {
        const hoursNum = parseInt(hours, 10) || 6;
        const normType = (type || 'GENERAL').toUpperCase();
        const normPriority = (priority || 'MEDIUM').toUpperCase();
        const d = (metadata.district || '').trim().toLowerCase();
        const c = (metadata.crop || '').trim().toLowerCase();
        const cond = (metadata.condition || '').trim().toLowerCase();

        const sql = `
            SELECT id FROM in_app_notifications
            WHERE farmer_id = $1
              AND type = $2
              AND priority = $3
              AND created_at >= NOW() - ($4 * INTERVAL '1 hour')
              AND (
                  (title = $5 AND ($8 = '' OR LOWER(COALESCE(metadata->>'condition', '')) = $8))
                  OR (
                      $6 != '' AND
                      LOWER(COALESCE(metadata->>'district', '')) = $6
                      AND (
                          $7 = '' OR LOWER(COALESCE(metadata->>'crop', '')) = $7
                      )
                      AND (
                          $8 = '' OR LOWER(COALESCE(metadata->>'condition', '')) IN ('', $8)
                      )
                  )
              )
            LIMIT 1;
        `;
        const res = await dbQuery(sql, [farmerId, normType, normPriority, hoursNum, title, d, c, cond]);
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

    const normType = (type || 'GENERAL').toUpperCase();
    const normPriority = (priority || 'MEDIUM').toUpperCase();
    const isCritical = normPriority === 'CRITICAL';
    const districtKey = (metadata?.district || '').trim().toLowerCase();
    const cropKey = (metadata?.crop || '').trim().toLowerCase();
    const condKey = (metadata?.condition || '').trim().toLowerCase();
    const dedupeEntity = (cropKey || condKey)
        ? `${districtKey}|${cropKey}|${condKey}`
        : `${String(title).trim().toLowerCase()}|${districtKey}`;
    const dedupeIdentity = `notif:${farmerId}:${normType}:${normPriority}:${dedupeEntity}`;

    let isCapped = false;
    let record = null;

    // Atomic multi-instance PostgreSQL transaction using transaction-scoped advisory lock
    // (compatible with PgBouncer port 6543 transaction pooling; modifies zero table schemas or history).
    const client = await pool.connect();
    const txQuery = (sqlText, params) => client.query(sqlText, params);
    try {
        await client.query('BEGIN');
        await client.query(
            `SELECT pg_advisory_xact_lock(hashtext('krishi_notif_farmer'), hashtext($1))`,
            [String(farmerId)]
        );

        // 1. Anti-Spam / Dedupe Check inside transaction lock (CRITICAL is NOT exempt from dedupe)
        if (preventSpamHours > 0) {
            const duplicate = await isDuplicateRecentAlert(
                farmerId, title, normType, preventSpamHours, metadata, normPriority, txQuery
            );
            if (duplicate) {
                await client.query('COMMIT');
                console.log(`ℹ️ Suppressed duplicate alert "${title}" (${normType}/${normPriority}) for farmer ${farmerId} within ${preventSpamHours}h window.`);
                return { suppressed: true, reason: `Duplicate event alert (${normType}/${normPriority}) within ${preventSpamHours}h window` };
            }
        }

        // 2. Daily Cap Check (Cap = 4 non-critical pushes per farmer per IST day; CRITICAL is exempt)
        // Counts both completed pushes (push_sent=true) and in-flight reserved slots (push_reserved=true)
        // inside this farmer's advisory lock so concurrent multi-type bursts cannot exceed dailyCap.
        if (!isCritical && dailyCap > 0) {
            try {
                const capRes = await txQuery(
                    `SELECT COUNT(*)::int AS cnt FROM in_app_notifications 
                     WHERE farmer_id = $1 
                       AND priority != 'CRITICAL' 
                       AND (
                           (metadata->>'push_sent')::boolean = true
                           OR (
                               (metadata->>'push_reserved')::boolean = true
                               AND created_at >= NOW() - INTERVAL '2 minutes'
                           )
                       )
                       AND (created_at AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date`,
                    [farmerId]
                );
                const pushesSentOrReservedToday = capRes.rows[0]?.cnt || 0;
                if (pushesSentOrReservedToday >= dailyCap) {
                    console.log(`ℹ️ Daily push cap (${dailyCap}/day IST) reached for farmer ${farmerId} (${pushesSentOrReservedToday} sent/reserved). Saving in-app only.`);
                    isCapped = true;
                }
            } catch (capErr) {
                console.warn('⚠️ Daily cap check failed:', capErr.message);
            }
        }

        const reservePushSlot = !isCapped && !isCritical && dailyCap > 0;

        // 3. PostgreSQL In-App Notification (Atomic insert inside per-farmer advisory-locked transaction)
        const initialMeta = {
            ...(metadata || {}),
            dedupe_key: dedupeIdentity,
            push_sent: false,
            push_reserved: reservePushSlot,
            cap_exceeded: isCapped,
            date: metadata?.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        };

        record = await recordNotification(farmerId, {
            title,
            message,
            type: normType,
            priority: normPriority,
            source,
            actionUrl,
            metadata: initialMeta
        }, txQuery);

        await client.query('COMMIT');
    } catch (txErr) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        throw txErr;
    } finally {
        client.release();
    }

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
            const configuredUrl = String(process.env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
            const hasPublicHttps = /^https:\/\//i.test(configuredUrl) && !/localhost|127\.0\.0\.1/i.test(configuredUrl);
            const actionPath = (actionUrl && typeof actionUrl === 'string')
                ? (actionUrl.startsWith('http') ? actionUrl : (actionUrl.startsWith('/') ? actionUrl : '/' + actionUrl))
                : '/dashboard.html';
            const iconPath = (icon && typeof icon === 'string')
                ? (icon.startsWith('http') ? icon : (icon.startsWith('/') ? icon : '/' + icon))
                : '/assets/images/icon-192.png';

            const safeIcon = (hasPublicHttps && !iconPath.startsWith('http')) ? `${configuredUrl}/assets/images/icon-192.png` : iconPath;
            const safeBadge = hasPublicHttps ? `${configuredUrl}/assets/images/badge-96.png` : '/assets/images/badge-96.png';
            const safeActionUrl = (hasPublicHttps && !actionPath.startsWith('http')) ? `${configuredUrl}${actionPath}` : actionPath;

            const webpushPayload = {
                headers: {
                    Urgency: priority === 'LOW' ? 'normal' : 'high'
                },
                notification: {
                    title: title,
                    body: message,
                    icon: safeIcon,
                    badge: safeBadge,
                    tag: String(computedTag),
                    requireInteraction: priority === 'CRITICAL' || priority === 'HIGH',
                    renotify: true,
                    data: {
                        actionUrl: String(actionPath),
                        notificationId: String(record.id),
                        tag: String(computedTag)
                    }
                }
            };
            if (hasPublicHttps && /^https:\/\//i.test(safeActionUrl)) {
                webpushPayload.notification.click_action = String(safeActionUrl);
                webpushPayload.fcmOptions = { link: String(safeActionUrl) };
            }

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
                    actionUrl: String(actionPath),
                    notificationId: String(record.id),
                    source: String(source),
                    tag: String(computedTag),
                    lang: String(metadata?.lang || 'en')
                },
                webpush: webpushPayload
            };

            try {
                const messaging = getMessaging(firebaseApp);
                const response = await messaging.sendEachForMulticast(fcmPayload);
                fcmResult.sent = true;
                fcmResult.successfulTokens = response.successCount;
                fcmResult.reason = null;

                // Update database record to mark push as sent and clear in-flight reservation
                if (response.successCount > 0) {
                    await query(
                        `UPDATE in_app_notifications 
                         SET metadata = COALESCE(metadata, '{}'::jsonb) || '{"push_sent":true,"push_reserved":false}'::jsonb
                         WHERE id = $1`,
                        [record.id]
                    );
                    record.metadata = { ...record.metadata, push_sent: true, push_reserved: false };
                } else {
                    await query(
                        `UPDATE in_app_notifications 
                         SET metadata = COALESCE(metadata, '{}'::jsonb) || '{"push_reserved":false}'::jsonb
                         WHERE id = $1`,
                        [record.id]
                    ).catch(() => {});
                    record.metadata = { ...record.metadata, push_reserved: false };
                }

                // Inspect failures & clean invalid tokens
                if (response.failureCount > 0) {
                    const failureCodes = [];
                    response.responses.forEach((resp, idx) => {
                        if (!resp.success) {
                            const errCode = resp.error?.code || 'unknown';
                            const errMsg = resp.error?.message || 'Push delivery failed';
                            failureCodes.push(`${errCode} (${errMsg})`);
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
                    fcmResult.failureDetails = failureCodes;
                    if (response.successCount === 0 && failureCodes.length > 0) {
                        fcmResult.reason = failureCodes.join('; ');
                    }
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

    // Check non-rain meteorological hazards independently so light drizzle never suppresses heat/wind alerts
    const hasHeatHazard = temp != null && Number(temp) > 35;
    const hasWindHazard = wind != null && Number(wind) > 15;
    const hasHumidityHazard = humidity != null && Number(humidity) >= 80;

    // Evaluate rainfall against documented IMD thresholds if numeric rainfall is present
    if (rainfall != null && !isNaN(rainfall)) {
        const rainEval = evaluateRainAlert(rainfall);
        if (rainEval.sendAlert) {
            templateKey = rainEval.templateKey;
            computedPriority = priority || rainEval.priority;
        } else if (!hasHeatHazard && !hasWindHazard && !hasHumidityHazard && !isRaining) {
            console.log(`ℹ️ Weather alert suppressed for farmer ${farmerId}: rainfall ${rainfall} mm/h is light (< 2.5 mm/h).`);
            return { suppressed: true, reason: rainEval.reason };
        }
    }
    if (!templateKey) {
        if (isRaining) {
            templateKey = 'WEATHER_RAIN';
            computedPriority = priority || 'HIGH';
        } else if (hasHeatHazard) {
            templateKey = 'WEATHER_HEAT';
            computedPriority = priority || 'HIGH';
        } else if (hasWindHazard) {
            templateKey = 'WEATHER_WIND';
            computedPriority = priority || 'HIGH';
        } else if (hasHumidityHazard) {
            templateKey = 'CROP_DISEASE_RISK';
            computedPriority = priority || 'MEDIUM';
        }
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
    humidity = null,
    condition = null,
    observationType = 'OBSERVED',
    preventSpamHours = 12,
    tag = null
}) {
    let cleanCrop = crop && String(crop).trim().toLowerCase() !== 'crop' ? String(crop).trim() : null;
    const cleanRisk = riskType && String(riskType).trim() ? String(riskType).trim() : null;
    const cleanDistrict = district && String(district).trim() ? String(district).trim() : null;
    const cleanCondition = condition && String(condition).trim() ? String(condition).trim() : null;
    const templateHumidity = (!cleanCondition || cleanCondition === 'humidity_high') && humidity != null
        ? String(humidity)
        : null;

    const title = cleanCrop
        ? `🌾 ${cleanCrop} Alert — ${cleanRisk || 'Field Risk'}`
        : `🌾 Disease Risk Alert — ${cleanRisk || 'Field Risk'}`;

    const districtSlug = (cleanDistrict || 'all').toLowerCase().replace(/[^a-z0-9]/g, '-');
    const cropSlug = (cleanCrop || 'all').toLowerCase().replace(/[^a-z0-9]/g, '-');
    const condSlug = (cleanCondition || cleanRisk || 'risk').toLowerCase().replace(/[^a-z0-9]/g, '-');

    return await sendSmartNotification(farmerId, {
        templateKey: 'CROP_DISEASE_RISK',
        templateVars: {
            crop: cleanCrop,
            risk: cleanRisk,
            district: cleanDistrict,
            humidity: templateHumidity
        },
        title,
        message: alertText || 'Crop disease risk advisory. See recommended steps in the app.',
        type: 'CROP',
        priority,
        source: 'AGRI_INTEL',
        actionUrl: '/crop-alerts.html',
        preventSpamHours,
        tag: tag || `krishi-crop-${districtSlug}-${cropSlug}-${condSlug}`,
        metadata: {
            crop: cleanCrop,
            riskType: cleanRisk,
            condition: cleanCondition,
            observationType,
            advisoryDetail: alertText || null,
            district: cleanDistrict,
            humidity
        }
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
    mandi_crop_preferences: [],
    sms_enabled: false,
    voice_call_enabled: false,
    daily_paid_cap: 2
};

/**
 * Fetch a farmer's notification preferences (with safe defaults)
 */
async function getFarmerNotificationPreferences(farmerId) {
    if (!farmerId) return { ...DEFAULT_PREFERENCES };
    try {
        const res = await query(
            `SELECT weather_alerts, crop_alerts, mandi_alerts, ai_advisory, news_alerts, scheme_alerts, critical_always, quiet_hours_enabled, quiet_start_hour, quiet_end_hour, COALESCE(mandi_crop_preferences, '[]'::jsonb) AS mandi_crop_preferences, COALESCE(sms_enabled, FALSE) AS sms_enabled, COALESCE(voice_call_enabled, FALSE) AS voice_call_enabled, COALESCE(daily_paid_cap, 2) AS daily_paid_cap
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

    const existing = await getFarmerNotificationPreferences(farmerId);

    const weatherAlerts = prefs.weather_alerts !== undefined ? !!prefs.weather_alerts : (existing.weather_alerts !== undefined ? !!existing.weather_alerts : true);
    const cropAlerts = prefs.crop_alerts !== undefined ? !!prefs.crop_alerts : (existing.crop_alerts !== undefined ? !!existing.crop_alerts : true);
    const mandiAlerts = prefs.mandi_alerts !== undefined ? !!prefs.mandi_alerts : (existing.mandi_alerts !== undefined ? !!existing.mandi_alerts : true);
    const aiAdvisory = prefs.ai_advisory !== undefined ? !!prefs.ai_advisory : (existing.ai_advisory !== undefined ? !!existing.ai_advisory : true);
    const newsAlerts = prefs.news_alerts !== undefined ? !!prefs.news_alerts : (existing.news_alerts !== undefined ? !!existing.news_alerts : false);
    const schemeAlerts = prefs.scheme_alerts !== undefined ? !!prefs.scheme_alerts : (existing.scheme_alerts !== undefined ? !!existing.scheme_alerts : false);
    const criticalAlways = prefs.critical_always !== undefined ? !!prefs.critical_always : (existing.critical_always !== undefined ? !!existing.critical_always : true);
    const quietHoursEnabled = prefs.quiet_hours_enabled !== undefined ? !!prefs.quiet_hours_enabled : (existing.quiet_hours_enabled !== undefined ? !!existing.quiet_hours_enabled : false);
    const quietStartHour = Number.isInteger(prefs.quiet_start_hour) ? prefs.quiet_start_hour : (Number.isInteger(existing.quiet_start_hour) ? existing.quiet_start_hour : 22);
    const quietEndHour = Number.isInteger(prefs.quiet_end_hour) ? prefs.quiet_end_hour : (Number.isInteger(existing.quiet_end_hour) ? existing.quiet_end_hour : 6);
    const smsEnabled = prefs.sms_enabled !== undefined ? !!prefs.sms_enabled : (existing.sms_enabled !== undefined ? !!existing.sms_enabled : false);
    const voiceCallEnabled = prefs.voice_call_enabled !== undefined ? !!prefs.voice_call_enabled : (existing.voice_call_enabled !== undefined ? !!existing.voice_call_enabled : false);
    const dailyPaidCap = Math.max(1, Math.min(10, parseInt(prefs.daily_paid_cap ?? existing.daily_paid_cap, 10) || 2));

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
            critical_always, quiet_hours_enabled, quiet_start_hour, quiet_end_hour, mandi_crop_preferences,
            sms_enabled, voice_call_enabled, daily_paid_cap, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, COALESCE($12::jsonb, '[]'::jsonb), $13, $14, $15, NOW())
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
            sms_enabled = EXCLUDED.sms_enabled,
            voice_call_enabled = EXCLUDED.voice_call_enabled,
            daily_paid_cap = EXCLUDED.daily_paid_cap,
            mandi_crop_preferences = CASE 
                WHEN $12::text IS NOT NULL THEN $12::jsonb 
                ELSE notification_preferences.mandi_crop_preferences 
            END,
            updated_at = NOW()
        RETURNING *;
    `;

    const res = await query(sql, [
        farmerId, weatherAlerts, cropAlerts, mandiAlerts, aiAdvisory, newsAlerts, schemeAlerts,
        criticalAlways, quietHoursEnabled, quietStartHour, quietEndHour, mandiCropJson,
        smsEnabled, voiceCallEnabled, dailyPaidCap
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
        const coreResult = await sendNotificationToUser(farmerId, {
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

        // 5. Optional High-Severity Telecom Escalation (SMS & Voice Call IVR only; WhatsApp excluded)
        if ((priority === 'HIGH' || priority === 'CRITICAL') && (prefs.sms_enabled || prefs.voice_call_enabled)) {
            try {
                const { dispatchSmsAndVoiceAlert } = require('./telecomAlertService');
                const fRes = await query('SELECT phone, preferred_language FROM farmers WHERE id = $1 LIMIT 1', [farmerId]);
                const fRow = fRes.rows[0];
                if (fRow && fRow.phone) {
                    await dispatchSmsAndVoiceAlert(farmerId, {
                        phone: fRow.phone,
                        crop: mergedMeta.crop || 'General',
                        message: `${finalTitle}: ${finalMessage}`,
                        priority,
                        lang: mergedMeta.lang || fRow.preferred_language || 'en',
                        smsEnabled: Boolean(prefs.sms_enabled),
                        voiceEnabled: Boolean(prefs.voice_call_enabled),
                        dailyCap: prefs.daily_paid_cap || 2
                    });
                }
            } catch (telecomErr) {
                console.warn('⚠️ Telecom escalation notice:', telecomErr.message);
            }
        }

        return coreResult;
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

