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

const PERMANENT_INVALID_FCM_CODES = new Set([
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token',
    'messaging/mismatched-credential'
]);

function maskTokenForLog(token) {
    const clean = String(token || '').trim();
    if (!clean) return '[empty]';
    if (clean.length <= 12) return `${clean.slice(0, 4)}...[REDACTED]`;
    return `${clean.slice(0, 8)}...${clean.slice(-4)}[REDACTED]`;
}

/**
 * Register or update an FCM device token for an authenticated farmer.
 * Deduplicates by unique `fcm_token`, handles token rotation via `previousToken`,
 * and preserves all other registered devices for the same farmer.
 */
async function registerDeviceToken(farmerId, fcmToken, deviceType = 'web', browserInfo = '', previousToken = null, dbQuery = query) {
    if (!farmerId || !fcmToken) throw new Error('farmerId and fcmToken are required');

    const cleanToken = String(fcmToken).trim();
    if (cleanToken.length < 10 || cleanToken.length > 4096) throw new Error('Invalid FCM token format');

    if (previousToken && typeof previousToken === 'string') {
        const cleanPrev = previousToken.trim();
        if (cleanPrev.length >= 10 && cleanPrev !== cleanToken) {
            await dbQuery(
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
    const res = await dbQuery(sql, [farmerId, cleanToken, deviceType, browserInfo || '']);
    return res.rows[0];
}

/**
 * Deactivate ONLY the specified device FCM token for the owning authenticated farmer.
 * Rejects cross-farmer deletion attempts and handles absent/already-inactive tokens safely.
 */
async function unregisterDeviceToken(farmerId, fcmToken, dbQuery = query) {
    if (!farmerId) throw new Error('Authenticated farmerId is required');
    const cleanToken = typeof fcmToken === 'string' ? fcmToken.trim() : '';
    if (!cleanToken) return { unregistered: false, missingToken: true };

    const ownerRes = await dbQuery(
        `SELECT id, farmer_id, is_active FROM notification_devices WHERE fcm_token = $1 LIMIT 1`,
        [cleanToken]
    );
    const existing = ownerRes?.rows?.[0];
    if (!existing) {
        return { unregistered: true, alreadyRemoved: true };
    }
    if (String(existing.farmer_id) !== String(farmerId)) {
        return { unregistered: false, forbidden: true };
    }

    await dbQuery(
        `UPDATE notification_devices
         SET is_active = FALSE, updated_at = NOW()
         WHERE fcm_token = $1 AND farmer_id = $2`,
        [cleanToken, farmerId]
    );
    return { unregistered: true, alreadyRemoved: existing.is_active === false };
}

/**
 * Mark a confirmed invalid/unregistered FCM token inactive in PostgreSQL.
 */
async function markTokenInactive(fcmToken, dbQuery = query) {
    const clean = typeof fcmToken === 'string' ? fcmToken.trim() : '';
    if (!clean) return false;
    try {
        const res = await dbQuery(
            `UPDATE notification_devices SET is_active = FALSE, updated_at = NOW() WHERE fcm_token = $1 AND is_active = TRUE`,
            [clean]
        );
        return (res?.rowCount || 0) > 0;
    } catch (e) {
        console.error('Error marking token inactive:', e.message);
        return false;
    }
}

/**
 * Retrieve all active FCM tokens for a farmer
 */
async function getFarmerActiveTokens(farmerId, dbQuery = query) {
    if (!farmerId) return [];
    const res = await dbQuery(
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
    tag = null,
    skipPush = false,
    fcmMessaging = null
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

    const hasMockFcm = Boolean(fcmMessaging && typeof fcmMessaging.sendEachForMulticast === 'function');
    const isDryRunPush = process.env.ALERTGUARD_DRY_RUN === 'true';
    const effectiveSkipPush = skipPush || (isDryRunPush && !hasMockFcm);

    // 5. Dispatch FCM Web Push Notification if Firebase (or injected mock) is configured and Push is enabled
    let fcmResult = skipPush
        ? {
            sent: false,
            suppressedByPreference: true,
            ...(isDryRunPush ? { simulatedDryRun: true } : {}),
            attemptedTokens: 0,
            successfulTokens: 0,
            deactivatedTokensCount: 0,
            cleanupAwaited: false,
            reason: 'Push notifications disabled in farmer preferences'
        }
        : (isDryRunPush && !hasMockFcm)
            ? { sent: false, simulatedDryRun: true, attemptedTokens: 0, successfulTokens: 0, deactivatedTokensCount: 0, cleanupAwaited: false, reason: 'ALERTGUARD_DRY_RUN active' }
            : { sent: false, attemptedTokens: 0, successfulTokens: 0, deactivatedTokensCount: 0, cleanupAwaited: false, reason: 'Firebase not configured' };

    if (!effectiveSkipPush && ((isFirebaseConfigured && firebaseApp) || hasMockFcm)) {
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

            const resolvedPushLang = resolveEffectiveLanguage(metadata?.lang || 'en');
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
                    actions: getSwActionLabels(resolvedPushLang),
                    requireInteraction: priority === 'CRITICAL' || priority === 'HIGH',
                    renotify: true,
                    data: {
                        actionUrl: String(actionPath),
                        notificationId: String(record.id),
                        tag: String(computedTag),
                        lang: resolvedPushLang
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
                const messaging = hasMockFcm ? fcmMessaging : getMessaging(firebaseApp);
                const response = await messaging.sendEachForMulticast(fcmPayload);
                const responses = Array.isArray(response?.responses) ? response.responses : [];
                const successCount = Number.isFinite(response?.successCount) ? response.successCount : 0;
                const failureCount = Number.isFinite(response?.failureCount)
                    ? response.failureCount
                    : responses.filter(r => r && !r.success).length;

                fcmResult.sent = true;
                fcmResult.successfulTokens = successCount;
                fcmResult.failedTokens = failureCount;
                fcmResult.reason = null;

                // Update database record to mark push as sent and clear in-flight reservation
                if (successCount > 0) {
                    await query(
                        `UPDATE in_app_notifications 
                         SET metadata = COALESCE(metadata, '{}'::jsonb) || '{"push_sent":true,"push_reserved":false}'::jsonb
                         WHERE id = $1`,
                        [record.id]
                    ).catch(() => {});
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

                // Inspect per-token failures, preserve tokens on transient/server errors,
                // and await cleanup ONLY for Firebase-confirmed permanent invalid-token errors.
                if (failureCount > 0 && responses.length > 0) {
                    const failureCodes = [];
                    const cleanupTasks = [];
                    responses.forEach((resp, idx) => {
                        if (resp && !resp.success) {
                            const errCode = resp.error?.code || 'unknown';
                            const errMsg = resp.error?.message || 'Push delivery failed';
                            failureCodes.push(`${errCode} (${errMsg})`);
                            const failedToken = tokens[idx];
                            if (PERMANENT_INVALID_FCM_CODES.has(errCode) && failedToken) {
                                console.log(`🧹 Deactivating confirmed invalid FCM token (${errCode}): ${maskTokenForLog(failedToken)}`);
                                cleanupTasks.push(markTokenInactive(failedToken));
                            } else {
                                console.warn(`⚠️ Preserving FCM token (${maskTokenForLog(failedToken)}) after transient/non-token error: ${errCode}`);
                            }
                        }
                    });

                    if (cleanupTasks.length > 0) {
                        const cleanupOutcomes = await Promise.allSettled(cleanupTasks);
                        fcmResult.deactivatedTokensCount = cleanupOutcomes.filter(o => o.status === 'fulfilled' && o.value === true).length;
                        fcmResult.cleanupAwaited = true;
                    }
                    fcmResult.failureDetails = failureCodes;
                    if (successCount === 0 && failureCodes.length > 0) {
                        fcmResult.reason = failureCodes.join('; ');
                    }
                }
            } catch (fcmErr) {
                console.error('❌ FCM Multicast Dispatch Error (tokens preserved):', fcmErr.message);
                fcmResult.reason = fcmErr.message;
                await query(
                    `UPDATE in_app_notifications
                     SET metadata = COALESCE(metadata, '{}'::jsonb) || '{"push_reserved":false}'::jsonb
                     WHERE id = $1`,
                    [record.id]
                ).catch(() => {});
                record.metadata = { ...record.metadata, push_reserved: false };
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
async function sendNotificationToUsers(farmerIds, payload = {}) {
    if (!Array.isArray(farmerIds) || farmerIds.length === 0) return [];
    const results = [];
    for (const farmerId of farmerIds) {
        try {
            const res = payload.useDirectSend === true
                ? await sendNotificationToUser(farmerId, payload)
                : await sendSmartNotification(farmerId, payload);
            if (res) results.push(res);
        } catch (err) {
            console.error(`Failed to send notification to farmer ${farmerId}:`, err.message);
        }
    }
    return results;
}

function parseFiniteWeatherValue(val) {
    if (val === undefined || val === null || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
}

/**
 * Resolve effective weather alert thresholds and hazard toggles from farmer preferences
 * without hardcoded overrides or schema invention.
 */
function resolveEffectiveWeatherPreferences(alertPrefs = {}, notifPrefs = {}) {
    const raw = parseAlertPreferencesJson(alertPrefs);
    const nPrefs = (notifPrefs && typeof notifPrefs === 'object') ? notifPrefs : {};
    const tempVal = parseFiniteWeatherValue(raw.temperatureThreshold);
    const humVal = parseFiniteWeatherValue(raw.humidityThreshold);
    const windVal = parseFiniteWeatherValue(raw.windSpeedThreshold);

    const weatherAlertsEnabled = nPrefs.weather_alerts !== undefined
        ? nPrefs.weather_alerts !== false
        : (raw.weatherAlertsEnabled !== false);

    return {
        weatherAlertsEnabled,
        temperatureThreshold: (tempVal !== null && tempVal >= -30 && tempVal <= 100)
            ? tempVal
            : DEFAULT_ALERT_THRESHOLDS.temperatureThreshold,
        humidityThreshold: (humVal !== null && humVal >= 1 && humVal <= 105)
            ? humVal
            : DEFAULT_ALERT_THRESHOLDS.humidityThreshold,
        windSpeedThreshold: (windVal !== null && windVal >= 0.5 && windVal <= 150)
            ? windVal
            : DEFAULT_ALERT_THRESHOLDS.windSpeedThreshold,
        rainAlert: raw.rainAlert !== false,
        windAlert: raw.windAlert !== false,
        heatAlert: raw.heatAlert !== false && raw.temperatureAlert !== false,
        humidityAlert: raw.humidityAlert !== false
    };
}

/**
 * Evaluate each weather condition independently against farmer preferences and IMD rain thresholds.
 * Light rain (< 2.5 mm/h) never suppresses heavy-rain, heat, wind, or humidity evaluation.
 */
function evaluateWeatherConditions(metrics = {}, alertPrefs = {}, notifPrefs = {}) {
    const src = (metrics && typeof metrics === 'object') ? metrics : {};
    const temp = parseFiniteWeatherValue(src.temp);
    const humidity = parseFiniteWeatherValue(src.humidity);
    const wind = parseFiniteWeatherValue(src.wind);
    const rawRain = parseFiniteWeatherValue(src.rainfall);
    const rainfall = (rawRain !== null && rawRain >= 0) ? rawRain : null;
    const isRaining = Boolean(src.isRaining);

    const effectivePrefs = resolveEffectiveWeatherPreferences(alertPrefs, notifPrefs);

    if (temp === null && humidity === null && wind === null && rainfall === null && !isRaining) {
        return {
            suppressed: true,
            reason: 'Missing or invalid weather metrics',
            conditions: [],
            lightRainSuppressed: false,
            effectivePrefs
        };
    }

    if (!effectivePrefs.weatherAlertsEnabled) {
        return {
            suppressed: true,
            reason: 'weather_alerts disabled in preferences',
            conditions: [],
            lightRainSuppressed: false,
            effectivePrefs
        };
    }

    const conditions = [];
    let lightRainSuppressed = false;

    // 1. Rain condition (IMD mm/h thresholds take precedence over coarse weather[].main flag)
    if (effectivePrefs.rainAlert) {
        if (rainfall !== null) {
            const rainEval = evaluateRainAlert(rainfall);
            if (rainEval.sendAlert) {
                const condName = rainEval.classification === 'MODERATE' ? 'moderate_rain' : 'heavy_rain';
                const label = rainEval.classification === 'EXTREME'
                    ? `Torrential rain (${rainfall}mm)`
                    : (rainEval.classification === 'HEAVY'
                        ? `Heavy rain (${rainfall}mm)`
                        : `Rain (${rainfall}mm)`);
                conditions.push({
                    condition: condName,
                    hazardType: 'rain',
                    templateKey: rainEval.templateKey,
                    priority: rainEval.priority,
                    classification: rainEval.classification,
                    measuredValue: rainfall,
                    summary: `${label} detected in your area.`
                });
            } else {
                lightRainSuppressed = true;
            }
        } else if (isRaining) {
            conditions.push({
                condition: 'heavy_rain',
                hazardType: 'rain',
                templateKey: 'WEATHER_RAIN',
                priority: 'HIGH',
                classification: 'OBSERVED_RAIN',
                measuredValue: null,
                summary: 'Rain is detected in your area.'
            });
        }
    }

    // 2. Heat condition (strictly honors farmer's configured temperatureThreshold & heatAlert flag)
    if (effectivePrefs.heatAlert && temp !== null && temp > effectivePrefs.temperatureThreshold) {
        const isExtremeHeat = temp >= Math.max(45, effectivePrefs.temperatureThreshold + 8);
        conditions.push({
            condition: 'temp_high',
            hazardType: 'heat',
            templateKey: 'WEATHER_HEAT',
            priority: isExtremeHeat ? 'CRITICAL' : 'HIGH',
            measuredValue: temp,
            threshold: effectivePrefs.temperatureThreshold,
            summary: `Temperature ${temp}°C exceeds your ${effectivePrefs.temperatureThreshold}°C threshold.`
        });
    }

    // 3. Wind condition (strictly honors farmer's windAlert flag & windSpeedThreshold)
    if (effectivePrefs.windAlert && wind !== null && wind >= effectivePrefs.windSpeedThreshold) {
        const isSevereWind = wind >= Math.max(25, effectivePrefs.windSpeedThreshold + 10);
        conditions.push({
            condition: 'wind_high',
            hazardType: 'wind',
            templateKey: 'WEATHER_WIND',
            priority: isSevereWind ? 'CRITICAL' : 'HIGH',
            measuredValue: wind,
            threshold: effectivePrefs.windSpeedThreshold,
            summary: `Wind ${wind} m/s meets or exceeds your ${effectivePrefs.windSpeedThreshold} m/s threshold.`
        });
    }

    // 4. High Humidity condition (strictly honors farmer's humidityAlert flag & humidityThreshold)
    if (effectivePrefs.humidityAlert && humidity !== null && humidity >= effectivePrefs.humidityThreshold) {
        conditions.push({
            condition: 'humidity_high',
            hazardType: 'humidity',
            templateKey: 'CROP_DISEASE_RISK',
            priority: 'MEDIUM',
            measuredValue: humidity,
            threshold: effectivePrefs.humidityThreshold,
            summary: `Humidity ${humidity}% meets or exceeds your ${effectivePrefs.humidityThreshold}% threshold.`
        });
    }

    return {
        suppressed: false,
        reason: conditions.length === 0
            ? (lightRainSuppressed ? 'Light rain (< 2.5 mm/h) with no other hazard thresholds exceeded' : 'No configured weather thresholds exceeded')
            : null,
        conditions,
        lightRainSuppressed,
        effectivePrefs
    };
}

/**
 * Helper: Send Weather Alert to a Farmer (Preference-Aware, Multi-Condition & Multi-Language)
 * Evaluates each weather hazard independently against farmer's saved preferences and defaults.
 * Never lets light rain (< 2.5 mm/h) suppress other conditions or one failed dispatch abort others.
 */
async function sendWeatherAlert(farmerId, {
    temp = null,
    humidity = null,
    wind = null,
    rainfall = null,
    isRaining = false,
    alertText = null,
    district = '',
    priority = null,
    alertPreferences = undefined,
    notificationPreferences = undefined,
    conditions = null,
    preventSpamHours = 6,
    source = 'ALERT_GUARD'
} = {}) {
    let resolvedAlertPrefs = alertPreferences;
    let resolvedNotifPrefs = notificationPreferences;
    if (resolvedAlertPrefs === undefined || resolvedNotifPrefs === undefined) {
        const unified = await getUnifiedPreferences(farmerId);
        if (resolvedAlertPrefs === undefined) resolvedAlertPrefs = unified.alertPreferences;
        if (resolvedNotifPrefs === undefined) resolvedNotifPrefs = unified.preferences;
    }

    const cleanDistrict = district && String(district).trim() ? String(district).trim() : null;
    const districtSlug = (cleanDistrict || 'all').toLowerCase().replace(/[^a-z0-9]/g, '-');

    const evalOut = Array.isArray(conditions)
        ? {
            suppressed: resolvedNotifPrefs?.weather_alerts === false,
            reason: resolvedNotifPrefs?.weather_alerts === false ? 'weather_alerts disabled in preferences' : null,
            conditions,
            lightRainSuppressed: false
        }
        : evaluateWeatherConditions({ temp, humidity, wind, rainfall, isRaining }, resolvedAlertPrefs, resolvedNotifPrefs);

    if (evalOut.suppressed || !Array.isArray(evalOut.conditions) || evalOut.conditions.length === 0) {
        const reason = evalOut.reason || 'No weather conditions met configured thresholds';
        if (evalOut.lightRainSuppressed) {
            console.log(`ℹ️ Weather alert suppressed for farmer ${farmerId}: ${reason}`);
        }
        return {
            suppressed: true,
            reason,
            conditionResults: [],
            triggeredCount: 0,
            suppressedCount: 1,
            failedCount: 0
        };
    }

    const conditionResults = [];
    let primarySuccess = null;
    let firstSuppressed = null;
    let triggeredCount = 0;
    let suppressedCount = 0;
    let failedCount = 0;

    for (const cond of evalOut.conditions) {
        const condPriority = priority || cond.priority || 'MEDIUM';
        const condRainfall = (cond.hazardType === 'rain' && cond.measuredValue != null)
            ? String(cond.measuredValue)
            : ((rainfall != null && !isNaN(rainfall) && Number(rainfall) > 0) ? String(rainfall) : null);

        const templateVars = {
            district: cleanDistrict,
            hours: '3',
            temp: temp != null ? String(temp) : null,
            wind: wind != null ? String(wind) : null,
            rainfall: condRainfall,
            humidity: humidity != null ? String(humidity) : null,
            condition: cond.condition,
            ...(cond.templateKey === 'CROP_DISEASE_RISK' ? { risk: 'fungal disease risk' } : {})
        };

        try {
            const res = await sendSmartNotification(farmerId, {
                templateKey: cond.templateKey,
                templateVars,
                title: cond.summary || alertText || 'Weather Alert',
                message: cond.summary || alertText || 'Weather conditions require attention in your area.',
                type: 'WEATHER',
                priority: condPriority,
                source,
                actionUrl: '/dashboard.html#weather',
                preventSpamHours,
                tag: `krishi-weather-${districtSlug}-${cond.condition}`,
                metadata: {
                    condition: cond.condition,
                    hazardType: cond.hazardType,
                    temp,
                    humidity,
                    wind,
                    rainfall,
                    isRaining,
                    district: cleanDistrict
                }
            });

            conditionResults.push({ condition: cond.condition, ...res });
            if (res?.suppressed) {
                suppressedCount++;
                if (!firstSuppressed) firstSuppressed = res;
            } else {
                triggeredCount++;
                if (!primarySuccess) primarySuccess = res;
            }
        } catch (condErr) {
            failedCount++;
            conditionResults.push({
                condition: cond.condition,
                failed: true,
                error: condErr?.message || 'Weather notification dispatch failed'
            });
            console.warn(`⚠️ Weather condition (${cond.condition}) dispatch warning for farmer ${farmerId}:`, condErr.message);
        }
    }

    if (primarySuccess) {
        return {
            ...primarySuccess,
            suppressed: false,
            triggeredCount,
            suppressedCount,
            failedCount,
            triggeredConditions: conditionResults.filter(r => !r.suppressed && !r.failed).map(r => r.condition),
            conditionResults
        };
    }

    return {
        suppressed: suppressedCount > 0 || failedCount === 0,
        reason: firstSuppressed?.reason || (failedCount > 0 ? 'All weather condition dispatches failed' : 'Suppressed'),
        notification: firstSuppressed?.notification || null,
        fcm: firstSuppressed?.fcm || null,
        triggeredCount: 0,
        suppressedCount,
        failedCount,
        conditionResults
    };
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
            condition: cleanCondition,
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

const {
    formatTemplate,
    formatCustomNotification,
    localizeStoredNotification,
    validateTemplateVariables,
    getTemplateSeverity,
    getSwActionLabels,
    SUPPORTED_LANGUAGES,
    resolveEffectiveLanguage,
    evaluateRainAlert,
    RAIN_THRESHOLDS
} = require('./notificationTemplates');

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

const DEFAULT_ALERT_THRESHOLDS = {
    temperatureThreshold: 35,
    humidityThreshold: 80,
    windSpeedThreshold: 15,
    rainAlert: true,
    windAlert: true
};

function parseAlertPreferencesJson(raw) {
    if (!raw) return {};
    if (typeof raw === 'string') {
        try { return JSON.parse(raw) || {}; } catch (_) { return {}; }
    }
    return (typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
}

/**
 * Unified Preferences Reader:
 * Combines authoritative `notification_preferences` delivery flags with
 * `farmers.alert_preferences` weather/crop thresholds and `preferred_language`,
 * without silently mutating existing farmer records.
 */
async function getUnifiedPreferences(farmerId) {
    const notifPrefs = await getFarmerNotificationPreferences(farmerId);
    let rawAlertPrefs = {};
    let preferredLanguage = 'en';

    if (farmerId) {
        try {
            const fRes = await query(
                `SELECT alert_preferences, preferred_language FROM farmers WHERE id = $1 LIMIT 1`,
                [farmerId]
            );
            if (fRes.rows.length > 0) {
                rawAlertPrefs = parseAlertPreferencesJson(fRes.rows[0].alert_preferences);
                if (fRes.rows[0].preferred_language) {
                    preferredLanguage = resolveEffectiveLanguage(fRes.rows[0].preferred_language);
                }
            }
        } catch (err) {
            console.warn('⚠️ Could not fetch farmer alert_preferences:', err.message);
        }
    }

    const existingChannels = (rawAlertPrefs.channels && typeof rawAlertPrefs.channels === 'object')
        ? rawAlertPrefs.channels
        : {};
    const pushEnabled = existingChannels.push !== undefined
        ? Boolean(existingChannels.push)
        : (rawAlertPrefs.push_enabled !== undefined ? Boolean(rawAlertPrefs.push_enabled) : true);

    const preferences = {
        ...notifPrefs,
        push_enabled: pushEnabled,
        refresh_interval: rawAlertPrefs.refreshInterval || 'auto'
    };

    const alertPreferences = {
        ...DEFAULT_ALERT_THRESHOLDS,
        ...rawAlertPrefs,
        weatherAlertsEnabled: preferences.weather_alerts !== false,
        cropAlertsEnabled: preferences.crop_alerts !== false,
        mandiAlertsEnabled: preferences.mandi_alerts !== false,
        channels: {
            push: pushEnabled,
            sms: Boolean(preferences.sms_enabled),
            voice: Boolean(preferences.voice_call_enabled)
        }
    };

    return { preferences, alertPreferences, preferredLanguage };
}

/**
 * Sync changes saved via `/api/notifications/preferences` back into `farmers.alert_preferences`
 * (shallow-merged so existing weather thresholds and selectedCrop are never overwritten).
 */
async function syncFromNotificationPreferences(farmerId, incomingBody = {}, updatedNotifPrefs = null) {
    if (!farmerId) return null;
    const body = (incomingBody && typeof incomingBody === 'object') ? incomingBody : {};
    const notif = updatedNotifPrefs || await getFarmerNotificationPreferences(farmerId);

    const fRes = await query(
        `SELECT alert_preferences, preferred_language FROM farmers WHERE id = $1 LIMIT 1`,
        [farmerId]
    );
    if (fRes.rows.length === 0) return null;

    const existingAlert = parseAlertPreferencesJson(fRes.rows[0].alert_preferences);
    const existingChannels = (existingAlert.channels && typeof existingAlert.channels === 'object')
        ? existingAlert.channels
        : {};

    const nextPush = body.push_enabled !== undefined
        ? Boolean(body.push_enabled)
        : (existingChannels.push !== undefined ? Boolean(existingChannels.push) : true);

    const mergedAlert = {
        ...DEFAULT_ALERT_THRESHOLDS,
        ...existingAlert,
        weatherAlertsEnabled: notif.weather_alerts !== false,
        cropAlertsEnabled: notif.crop_alerts !== false,
        mandiAlertsEnabled: notif.mandi_alerts !== false,
        channels: {
            ...existingChannels,
            push: nextPush,
            sms: Boolean(notif.sms_enabled),
            voice: Boolean(notif.voice_call_enabled)
        }
    };

    if (body.weather_alerts !== undefined && body.rainAlert === undefined) {
        mergedAlert.rainAlert = Boolean(notif.weather_alerts);
        mergedAlert.windAlert = Boolean(notif.weather_alerts);
    }
    if (typeof body.refreshInterval === 'string' && ['auto', 'hourly', 'manual'].includes(body.refreshInterval)) {
        mergedAlert.refreshInterval = body.refreshInterval;
    } else if (typeof body.refresh_interval === 'string' && ['auto', 'hourly', 'manual'].includes(body.refresh_interval)) {
        mergedAlert.refreshInterval = body.refresh_interval;
    }

    await query(
        `UPDATE farmers SET alert_preferences = $1, last_activity_at = NOW(), updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(mergedAlert), farmerId]
    );

    return mergedAlert;
}

/**
 * Sync changes saved via `/api/profile`, `/api/farmer/profile`, or `/api/farmer/alerts/:id`
 * safely into both `farmers.alert_preferences` (merged, never overwriting unrelated keys)
 * and authoritative `notification_preferences`.
 */
async function syncFromAlertPreferences(farmerId, incomingAlertPrefs = {}, options = {}) {
    if (!farmerId) return null;
    const incoming = parseAlertPreferencesJson(incomingAlertPrefs);

    const fRes = await query(
        `SELECT alert_preferences, preferred_language FROM farmers WHERE id = $1 LIMIT 1`,
        [farmerId]
    );
    if (fRes.rows.length === 0) return null;

    const existingAlert = parseAlertPreferencesJson(fRes.rows[0].alert_preferences);
    const existingChannels = (existingAlert.channels && typeof existingAlert.channels === 'object')
        ? existingAlert.channels
        : {};
    const incomingChannels = (incoming.channels && typeof incoming.channels === 'object')
        ? incoming.channels
        : {};

    // Build patch for authoritative notification_preferences (only explicit fields)
    const notifPatch = {};
    if (incoming.weatherAlertsEnabled !== undefined) notifPatch.weather_alerts = Boolean(incoming.weatherAlertsEnabled);
    else if (incoming.weather_alerts !== undefined) notifPatch.weather_alerts = Boolean(incoming.weather_alerts);

    if (incoming.cropAlertsEnabled !== undefined) notifPatch.crop_alerts = Boolean(incoming.cropAlertsEnabled);
    else if (incoming.crop_alerts !== undefined) notifPatch.crop_alerts = Boolean(incoming.crop_alerts);

    if (incoming.mandiAlertsEnabled !== undefined) notifPatch.mandi_alerts = Boolean(incoming.mandiAlertsEnabled);
    else if (incoming.mandi_alerts !== undefined) notifPatch.mandi_alerts = Boolean(incoming.mandi_alerts);

    if (incomingChannels.sms !== undefined) notifPatch.sms_enabled = Boolean(incomingChannels.sms);
    else if (incoming.sms_enabled !== undefined) notifPatch.sms_enabled = Boolean(incoming.sms_enabled);

    if (incomingChannels.voice !== undefined) notifPatch.voice_call_enabled = Boolean(incomingChannels.voice);
    else if (incoming.voice_call_enabled !== undefined) notifPatch.voice_call_enabled = Boolean(incoming.voice_call_enabled);

    const updatedNotif = await updateFarmerNotificationPreferences(farmerId, notifPatch);

    let preferredLanguage = resolveEffectiveLanguage(fRes.rows[0].preferred_language);
    const reqLang = options.preferredLanguage || options.preferred_language || incoming.preferredLanguage;
    if (typeof reqLang === 'string' && SUPPORTED_LANGUAGES.includes(reqLang.trim().toLowerCase())) {
        const cleanLang = reqLang.trim().toLowerCase();
        await updateFarmerPreferredLanguage(farmerId, cleanLang);
        preferredLanguage = cleanLang;
    }

    const pushEnabled = incomingChannels.push !== undefined
        ? Boolean(incomingChannels.push)
        : (incoming.push_enabled !== undefined
            ? Boolean(incoming.push_enabled)
            : (existingChannels.push !== undefined ? Boolean(existingChannels.push) : true));

    const mergedAlert = {
        ...DEFAULT_ALERT_THRESHOLDS,
        ...existingAlert,
        ...incoming,
        weatherAlertsEnabled: updatedNotif.weather_alerts !== false,
        cropAlertsEnabled: updatedNotif.crop_alerts !== false,
        mandiAlertsEnabled: updatedNotif.mandi_alerts !== false,
        channels: {
            ...existingChannels,
            ...incomingChannels,
            push: pushEnabled,
            sms: Boolean(updatedNotif.sms_enabled),
            voice: Boolean(updatedNotif.voice_call_enabled)
        }
    };

    await query(
        `UPDATE farmers SET alert_preferences = $1, last_activity_at = NOW(), updated_at = NOW() WHERE id = $2`,
        [JSON.stringify(mergedAlert), farmerId]
    );

    return {
        alertPreferences: mergedAlert,
        preferences: {
            ...updatedNotif,
            push_enabled: pushEnabled,
            refresh_interval: mergedAlert.refreshInterval || 'auto'
        },
        preferredLanguage
    };
}

/**
 * Fetch a farmer's preferred language
 */
async function getFarmerPreferredLanguage(farmerId) {
    if (!farmerId) return 'en';
    try {
        const res = await query(`SELECT preferred_language FROM farmers WHERE id = $1`, [farmerId]);
        if (res.rows.length > 0 && res.rows[0].preferred_language) {
            return resolveEffectiveLanguage(res.rows[0].preferred_language);
        }
    } catch (err) {
        console.warn('⚠️ Could not fetch farmer preferred language:', err.message);
    }
    return 'en';
}

/**
 * Update a farmer's preferred language in PostgreSQL (strictly enforces supported languages)
 */
async function updateFarmerPreferredLanguage(farmerId, lang = 'en') {
    if (!farmerId) return false;
    const cleanLang = String(lang || '').trim().toLowerCase();
    if (!SUPPORTED_LANGUAGES.includes(cleanLang)) {
        return false;
    }
    try {
        await query(`UPDATE farmers SET preferred_language = $1, updated_at = NOW() WHERE id = $2`, [cleanLang, farmerId]);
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
    const t = (type || 'GENERAL').toUpperCase();
    if (p === 'CRITICAL' && prefs.critical_always !== false) {
        // Explicit crop or mandi opt-out still suppresses non-disaster category alerts
        if (t === 'CROP' && prefs.crop_alerts === false) return false;
        if ((t === 'MANDI' || t === 'MARKET') && prefs.mandi_alerts === false) return false;
        return true; // Critical weather & safety alerts bypass non-explicit filters
    }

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
    tag = null,
    skipPush: explicitSkipPush = false,
    fcmMessaging = null
}) {
    if (!farmerId) return null;

    let resolvedLang = null;
    try {
        // 1. Check Unified Farmer Preferences (authoritative delivery gates + push channel opt-in)
        const alertCrop = templateVars?.crop || metadata?.crop || null;
        const unified = await getUnifiedPreferences(farmerId);
        const prefs = unified.preferences;
        if (!isNotificationAllowed(prefs, type, priority, alertCrop)) {
            console.log(`ℹ️ Suppressed notification (${type}/${priority}${alertCrop ? ' for ' + alertCrop : ''}) for farmer ${farmerId} based on preferences.`);
            return { suppressed: true, reason: 'Suppressed based on farmer preferences' };
        }
        const skipPush = Boolean(explicitSkipPush) || prefs.push_enabled === false;

        // Merge templateVars into metadata for dedupe, tag generation & safe read-time localization
        const cleanTemplateVars = {};
        if (templateVars && typeof templateVars === 'object') {
            for (const [k, v] of Object.entries(templateVars)) {
                if (v !== undefined && v !== null && String(v).trim() !== '') {
                    cleanTemplateVars[k] = String(v);
                }
            }
        }
        const mergedMeta = {
            ...(metadata || {}),
            ...(templateKey ? { templateKey, templateVars: cleanTemplateVars } : {}),
            district: templateVars?.district || metadata?.district || '',
            crop: templateVars?.crop || metadata?.crop || '',
            hours: templateVars?.hours !== undefined ? templateVars.hours : metadata?.hours,
            date: metadata?.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        };

        // 2. Resolve Farmer Language & Template (done before quiet check so priority is exact)
        const lang = await getFarmerPreferredLanguage(farmerId);
        resolvedLang = resolveEffectiveLanguage(lang);
        mergedMeta.lang = resolvedLang;

        let finalTitle = title;
        let finalMessage = message;

        if (templateKey) {
            const validation = validateTemplateVariables(templateKey, templateVars);
            if (validation.missing.length > 0) {
                console.warn(`⚠️ Template ${templateKey} missing variables: ${validation.missing.join(', ')}`);
            }
            const localized = formatTemplate(templateKey, resolvedLang, templateVars);
            finalTitle = localized.title || title;
            finalMessage = localized.body || message;
            // Use template severity if no explicit priority was provided
            if (!priority || priority === 'MEDIUM') {
                const tplSeverity = localized.severity || getTemplateSeverity(templateKey);
                const severityToPriority = { CRITICAL: 'CRITICAL', WARNING: 'HIGH', ADVISORY: 'MEDIUM', INFO: 'LOW' };
                priority = severityToPriority[tplSeverity] || priority;
            }
        } else {
            const customLocalized = formatCustomNotification({
                lang: resolvedLang,
                type,
                priority,
                crop: mergedMeta.crop || null,
                district: mergedMeta.district || null,
                schemeName: mergedMeta.schemeName || null,
                title,
                message
            });
            finalTitle = customLocalized.title || title;
            finalMessage = customLocalized.body || message;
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
            tag,
            skipPush,
            fcmMessaging
        });

        // 5. Optional High-Severity Telecom Escalation (SMS & Voice Call IVR only; WhatsApp excluded)
        if ((priority === 'HIGH' || priority === 'CRITICAL') && (prefs.sms_enabled || prefs.voice_call_enabled) && process.env.ALERTGUARD_DRY_RUN !== 'true') {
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
        // Fail-safe fallback preserving recipient language localization
        const rawFallbackLang = resolvedLang || await getFarmerPreferredLanguage(farmerId).catch(() => 'en');
        const fallbackLang = resolveEffectiveLanguage(rawFallbackLang);
        const fallbackOut = templateKey
            ? formatTemplate(templateKey, fallbackLang, templateVars)
            : formatCustomNotification({
                lang: fallbackLang,
                type,
                priority,
                crop: templateVars?.crop || metadata?.crop || null,
                district: templateVars?.district || metadata?.district || null,
                schemeName: metadata?.schemeName || null,
                title,
                message
            });
        return await sendNotificationToUser(farmerId, {
            title: fallbackOut.title || title,
            message: fallbackOut.body || message,
            type,
            priority,
            source,
            actionUrl,
            metadata: {
                ...(metadata || {}),
                lang: fallbackLang,
                ...(templateKey ? { templateKey, templateVars } : {})
            },
            preventSpamHours,
            icon,
            dailyCap,
            tag,
            fcmMessaging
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
    getUnifiedPreferences,
    syncFromNotificationPreferences,
    syncFromAlertPreferences,
    getFarmerPreferredLanguage,
    updateFarmerPreferredLanguage,
    isNotificationAllowed,
    isInQuietHours,
    shouldBypassQuietHours,
    isDuplicateRecentAlert,
    isDuplicateEventAlert,
    resolveEffectiveWeatherPreferences,
    evaluateWeatherConditions,
    PERMANENT_INVALID_FCM_CODES,
    getPublicFirebaseWebConfig,
    localizeStoredNotification,
    getIsFirebaseConfigured: () => isFirebaseConfigured
};

