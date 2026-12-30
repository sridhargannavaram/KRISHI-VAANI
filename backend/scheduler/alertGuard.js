const crypto = require('crypto');
const cron = require('node-cron');
const axios = require('axios');
const { query } = require('../config/db');
const Farmer = require('../models/Farmer');
const notificationService = require('../services/notificationService');
const { evaluateCropRisk, resolveFarmerCrops, fetchFarmerCropsMap, getActiveSeasonInfo } = require('../services/cropRiskService');
const { sanitizeText, buildSafeSayTwiml, buildSafeSmsBody } = require('../utils/twimlHelper');

const SCHEDULER_LOCK_KEY = 'alertguard_scheduler_lock_v1';
const CHECKPOINT_KEY = 'alertguard_checkpoint_v1';
const RUN_STATUS_KEY = 'alertguard_last_run_v1';
const RUN_HISTORY_KEY = 'alertguard_run_history_v1';

const DEFAULT_LOCK_TTL_SECONDS = 120;
const DEFAULT_CHECKPOINT_TTL_SECONDS = 48 * 3600;
const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_SOFT_DEADLINE_MS = 42000;

function sanitizeErrorMessage(err) {
    const raw = String(err?.message || err || 'Unknown AlertGuard error');
    return raw
        .replace(/appid=[^&\s]+/gi, 'appid=[MASKED]')
        .replace(/api[-_]?key=[^&\s]+/gi, 'api-key=[MASKED]')
        .replace(/\+?\d{10,15}/g, '[PHONE_MASKED]')
        .slice(0, 220);
}

// Lightweight concurrency helper without external dependencies
async function pMap(items, fn, concurrency = 5, shouldStop = null) {
    const results = [];
    let index = 0;

    async function worker() {
        while (index < items.length) {
            if (typeof shouldStop === 'function' && shouldStop()) {
                break;
            }
            const i = index++;
            results[i] = await fn(items[i], i);
        }
    }

    const workers = Array.from(
        { length: Math.min(concurrency, items.length) },
        () => worker()
    );
    await Promise.all(workers);
    return results;
}

/**
 * Atomic PostgreSQL distributed scheduler lock backed by seasonal_cache.
 * Prevents simultaneous runs across Vercel instances and auto-reclaims expired locks.
 */
async function acquireSchedulerLock(dbQuery, {
    runId,
    lockToken,
    ttlSeconds = DEFAULT_LOCK_TTL_SECONDS,
    triggerSource = 'cron'
} = {}) {
    const safeTtl = Math.max(5, Math.min(parseInt(ttlSeconds, 10) || DEFAULT_LOCK_TTL_SECONDS, 600));
    const lockPayload = JSON.stringify({
        runId,
        lockToken,
        triggerSource,
        startedAt: new Date().toISOString()
    });

    const res = await dbQuery(
        `INSERT INTO seasonal_cache (key, payload, expires_at)
         VALUES ($1, $2::jsonb, NOW() + ($3 || ' seconds')::interval)
         ON CONFLICT (key) DO UPDATE
           SET payload = EXCLUDED.payload,
               expires_at = EXCLUDED.expires_at
           WHERE seasonal_cache.expires_at <= NOW()
         RETURNING key, payload, expires_at`,
        [SCHEDULER_LOCK_KEY, lockPayload, String(safeTtl)]
    );

    if (res && res.rowCount > 0) {
        return {
            acquired: true,
            expiresAt: res.rows?.[0]?.expires_at || null
        };
    }

    let activeOwner = null;
    try {
        const curRes = await dbQuery(
            `SELECT payload->>'runId' AS run_id,
                    payload->>'startedAt' AS started_at,
                    expires_at
             FROM seasonal_cache
             WHERE key = $1
             LIMIT 1`,
            [SCHEDULER_LOCK_KEY]
        );
        if (curRes?.rows?.[0]) {
            activeOwner = {
                runId: curRes.rows[0].run_id || null,
                startedAt: curRes.rows[0].started_at || null,
                expiresAt: curRes.rows[0].expires_at || null
            };
        }
    } catch (_) {}

    return {
        acquired: false,
        activeOwner
    };
}

async function renewSchedulerLock(dbQuery, { lockToken, ttlSeconds = DEFAULT_LOCK_TTL_SECONDS } = {}) {
    if (!lockToken) return false;
    const safeTtl = Math.max(5, Math.min(parseInt(ttlSeconds, 10) || DEFAULT_LOCK_TTL_SECONDS, 600));
    try {
        const res = await dbQuery(
            `UPDATE seasonal_cache
             SET expires_at = NOW() + ($2 || ' seconds')::interval
             WHERE key = $1 AND payload->>'lockToken' = $3`,
            [SCHEDULER_LOCK_KEY, String(safeTtl), String(lockToken)]
        );
        return Boolean(res && res.rowCount > 0);
    } catch (_) {
        return false;
    }
}

async function releaseSchedulerLock(dbQuery, { lockToken } = {}) {
    if (!lockToken) return false;
    try {
        const res = await dbQuery(
            `DELETE FROM seasonal_cache
             WHERE key = $1 AND payload->>'lockToken' = $2`,
            [SCHEDULER_LOCK_KEY, String(lockToken)]
        );
        return Boolean(res && res.rowCount > 0);
    } catch (_) {
        return false;
    }
}

async function loadAlertGuardCheckpoint(dbQuery) {
    try {
        const res = await dbQuery(
            `SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW() LIMIT 1`,
            [CHECKPOINT_KEY]
        );
        const payload = res?.rows?.[0]?.payload;
        if (payload && typeof payload === 'object') {
            return payload;
        }
    } catch (_) {}
    return null;
}

async function saveAlertGuardCheckpoint(dbQuery, checkpoint) {
    try {
        await dbQuery(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + ($3 || ' seconds')::interval)
             ON CONFLICT (key) DO UPDATE
               SET payload = EXCLUDED.payload,
                   expires_at = EXCLUDED.expires_at`,
            [CHECKPOINT_KEY, JSON.stringify(checkpoint || {}), String(DEFAULT_CHECKPOINT_TTL_SECONDS)]
        );
        return true;
    } catch (err) {
        console.warn('⚠️ Could not persist AlertGuard checkpoint:', sanitizeErrorMessage(err));
        return false;
    }
}

async function recordAlertGuardRunTelemetry(dbQuery, summary) {
    try {
        const safeSummary = {
            runId: summary.runId,
            startedAt: summary.startedAt,
            completedAt: summary.completedAt,
            durationMs: summary.durationMs,
            triggerSource: summary.triggerSource,
            lockAcquired: summary.lockAcquired,
            duplicatePrevented: Boolean(summary.duplicatePrevented),
            eligibleFarmers: summary.eligibleFarmers,
            farmersProcessed: summary.checked,
            batchesProcessed: summary.batchesProcessed,
            alertsTriggered: summary.alertsTriggered,
            weatherAlertsTriggered: summary.weatherAlertsTriggered,
            cropAlertsTriggered: summary.cropAlertsTriggered,
            weatherAlertsSuppressed: summary.weatherAlertsSuppressed,
            cropAlertsSuppressed: summary.cropAlertsSuppressed,
            dedupedCount: summary.dedupedCount,
            skipped: summary.skipped,
            failedCount: summary.failedCount,
            incomplete: Boolean(summary.incomplete),
            checkpointSaved: Boolean(summary.checkpointSaved),
            resumedFromCursor: summary.resumedFromCursor || null,
            nextCursor: summary.nextCursor || null,
            dryRun: Boolean(summary.dryRun),
            errorCount: Array.isArray(summary.errors) ? summary.errors.length : 0
        };

        await dbQuery(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + INTERVAL '7 days')
             ON CONFLICT (key) DO UPDATE
               SET payload = EXCLUDED.payload,
                   expires_at = EXCLUDED.expires_at`,
            [RUN_STATUS_KEY, JSON.stringify(safeSummary)]
        );

        const histRes = await dbQuery(
            `SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1`,
            [RUN_HISTORY_KEY]
        ).catch(() => ({ rows: [] }));
        const prevList = Array.isArray(histRes?.rows?.[0]?.payload) ? histRes.rows[0].payload : [];
        const updatedList = [safeSummary, ...prevList].slice(0, 10);

        await dbQuery(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + INTERVAL '7 days')
             ON CONFLICT (key) DO UPDATE
               SET payload = EXCLUDED.payload,
                   expires_at = EXCLUDED.expires_at`,
            [RUN_HISTORY_KEY, JSON.stringify(updatedList)]
        );
    } catch (_) {}
}

/**
 * Bounded transient retry helper for OpenWeather API calls respecting serverless execution deadlines.
 */
async function fetchWeatherWithRetry(url, {
    httpGet = null,
    deadlineAt = null,
    maxRetries = 2,
    backoffBaseMs = 200,
    timeoutMs = 4000
} = {}) {
    const getter = typeof httpGet === 'function' ? httpGet : (u, cfg) => axios.get(u, cfg);
    let attempt = 0;
    let lastError = null;

    while (attempt <= maxRetries) {
        if (deadlineAt) {
            const remMs = deadlineAt - Date.now();
            if (remMs < 400) {
                const budgetErr = new Error('Weather fetch aborted: execution budget too low');
                budgetErr.code = 'ETIMEDOUT';
                throw budgetErr;
            }
        }
        attempt++;
        try {
            const effectiveTimeout = deadlineAt
                ? Math.max(400, Math.min(timeoutMs, deadlineAt - Date.now() - 200))
                : timeoutMs;
            const response = await getter(url, { timeout: effectiveTimeout });
            if (!response || typeof response.data !== 'object' || response.data === null) {
                const badErr = new Error('OpenWeather returned invalid payload');
                badErr.nonRetryable = true;
                throw badErr;
            }
            return response.data;
        } catch (err) {
            lastError = err;
            const status = err?.response?.status || null;
            const isTransient = !err.nonRetryable && (
                !status || status === 429 || (status >= 500 && status <= 599) ||
                err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' ||
                err.code === 'ECONNRESET' || err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN'
            );
            if (!isTransient || attempt > maxRetries) {
                break;
            }
            const delayMs = Math.min(1000, Math.pow(2, attempt - 1) * backoffBaseMs);
            if (deadlineAt && (Date.now() + delayMs >= deadlineAt - 350)) {
                break;
            }
            await new Promise((r) => setTimeout(r, delayMs));
        }
    }

    throw lastError;
}

let activeGlobalRunPromise = null;
const activeFarmerRuns = new Map();

// Run every hour if long-running (or controlled single-farmer test when targetFarmerId is passed)
async function runAlertGuardCheck(options = {}) {
    const targetFarmerId = options && options.targetFarmerId ? String(options.targetFarmerId) : null;
    const bypassInProcessCoalesce = Boolean(options && options.bypassInProcessCoalesce);
    if (!targetFarmerId && !bypassInProcessCoalesce && activeGlobalRunPromise) {
        console.log('ℹ️ AlertGuard check already in progress; awaiting active run instead of starting duplicate execution.');
        return await activeGlobalRunPromise;
    }
    if (targetFarmerId && activeFarmerRuns.has(targetFarmerId)) {
        console.log(`ℹ️ Controlled AlertGuard check already active for farmer ${targetFarmerId}; awaiting active run.`);
        return await activeFarmerRuns.get(targetFarmerId);
    }

    const execPromise = executeAlertGuardCheck(options).finally(() => {
        if (!targetFarmerId && !bypassInProcessCoalesce) activeGlobalRunPromise = null;
        else if (targetFarmerId) activeFarmerRuns.delete(targetFarmerId);
    });

    if (!targetFarmerId && !bypassInProcessCoalesce) activeGlobalRunPromise = execPromise;
    else if (targetFarmerId) activeFarmerRuns.set(targetFarmerId, execPromise);

    return await execPromise;
}

async function executeAlertGuardCheck(options = {}) {
    const opts = (options && typeof options === 'object') ? options : {};
    const startedAtMs = Number.isFinite(opts.startedAtMs) ? opts.startedAtMs : Date.now();
    const runId = `ag_${startedAtMs}_${crypto.randomBytes(4).toString('hex')}`;
    const lockToken = crypto.randomBytes(12).toString('hex');
    const targetFarmerId = opts.targetFarmerId ? String(opts.targetFarmerId) : null;
    const isDryRun = process.env.ALERTGUARD_DRY_RUN === 'true';
    const isProduction = process.env.NODE_ENV === 'production';
    const allowControlledDispatch = !isDryRun && Boolean(targetFarmerId && opts.allowControlledDispatch);
    const cropDryRun = isDryRun || Boolean(opts.cropDryRun);
    const skipWeatherAlerts = Boolean(opts.skipWeatherAlerts);

    const dbQuery = typeof opts.dbQuery === 'function' ? opts.dbQuery : query;
    const farmerModel = opts.farmerModel || Farmer;
    const notifSvc = opts.notificationSvc || notificationService;
    const cropsLoader = typeof opts.cropsLoader === 'function' ? opts.cropsLoader : fetchFarmerCropsMap;
    const triggerSource = opts.triggerSource || (targetFarmerId ? 'controlled-single-farmer' : 'scheduler');
    const batchSize = Math.max(1, Math.min(parseInt(opts.batchSize, 10) || DEFAULT_BATCH_SIZE, 100));
    const maxBatches = Number.isFinite(opts.maxBatches) && opts.maxBatches > 0 ? Math.floor(opts.maxBatches) : Infinity;
    const maxFarmersPerRun = Number.isFinite(opts.maxFarmersPerRun) && opts.maxFarmersPerRun > 0 ? Math.floor(opts.maxFarmersPerRun) : Infinity;
    const softDeadlineMs = Number.isFinite(opts.softDeadlineMs)
        ? opts.softDeadlineMs
        : (!targetFarmerId ? DEFAULT_SOFT_DEADLINE_MS : null);
    const deadlineAt = softDeadlineMs ? (startedAtMs + softDeadlineMs) : null;
    const lockTtlSeconds = Number.isFinite(opts.lockTtlSeconds) ? opts.lockTtlSeconds : DEFAULT_LOCK_TTL_SECONDS;
    const allowResume = !targetFarmerId && opts.resume !== false && !opts.resetCheckpoint;

    console.log(targetFarmerId ? `🕒 Running Controlled AlertGuard Check [${runId}] for farmer ${targetFarmerId}...` : `🕒 Running AlertGuard Check [${runId}]...`);
    if ((isDryRun || !isProduction) && !allowControlledDispatch && !opts.notificationSvc) {
        console.log(`🧪 Safe mode active (ALERTGUARD_DRY_RUN=${isDryRun}, NODE_ENV=${process.env.NODE_ENV || 'development'}): Simulating alert checks without dispatching real SMS, voice, or push notifications.`);
    }

    const stats = {
        runId,
        startedAt: new Date(startedAtMs).toISOString(),
        completedAt: null,
        durationMs: 0,
        triggerSource,
        lockAcquired: !targetFarmerId ? false : true,
        duplicatePrevented: false,
        eligibleFarmers: 0,
        checked: 0,
        farmersProcessed: 0,
        batchesProcessed: 0,
        alertsTriggered: 0,
        weatherAlertsTriggered: 0,
        weatherAlertsSuppressed: 0,
        skipped: 0,
        skippedNoLocation: 0,
        skippedNoWeather: 0,
        cropAlertsEvaluated: 0,
        cropAlertsTriggered: 0,
        cropAlertsSuppressed: 0,
        cropSkippedNoCrops: 0,
        dedupedCount: 0,
        failedCount: 0,
        incomplete: false,
        stoppedAtSoftDeadline: false,
        checkpointSaved: false,
        resumedFromCursor: null,
        nextCursor: null,
        dryRun: (cropDryRun || ((isDryRun || !isProduction) && !allowControlledDispatch)) && !opts.forceLiveDispatchForTest,
        errors: [],
        results: [],
        cropResults: []
    };

    let dbLockAcquired = false;

    try {
        if (!targetFarmerId) {
            const lockRes = await acquireSchedulerLock(dbQuery, {
                runId,
                lockToken,
                ttlSeconds: lockTtlSeconds,
                triggerSource
            });
            if (!lockRes.acquired) {
                stats.lockAcquired = false;
                stats.duplicatePrevented = true;
                stats.activeLockOwner = lockRes.activeOwner || null;
                stats.completedAt = new Date().toISOString();
                stats.durationMs = Date.now() - startedAtMs;
                console.warn(`⚠️ AlertGuard run [${runId}] skipped: scheduler lock already held by ${lockRes.activeOwner?.runId || 'active run'}.`);
                return stats;
            }
            dbLockAcquired = true;
            stats.lockAcquired = true;
        }

        // In-memory weather cache for the current execution run
        const weatherRunCache = new Map();

        async function processFarmer(farmer, farmerCropsMap) {
            const fid = String(farmer.id || farmer._id);
            if (!farmer.location || !Array.isArray(farmer.location.coordinates) || !farmer.location.coordinates[0] || !farmer.location.coordinates[1]) {
                stats.skipped++;
                stats.skippedNoLocation++;
                return;
            }

            const [lng, lat] = farmer.location.coordinates;
            const coordKey = `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
            const apiKey = opts.weatherApiKey !== undefined ? opts.weatherApiKey : process.env.OPENWEATHER_API_KEY;

            let weatherData = null;
            let currentTemp = null;
            let currentHumidity = null;
            let currentWind = null;
            let currentRainfall = null;
            let isRaining = false;

            if (apiKey || typeof opts.httpGet === 'function') {
                try {
                    if (weatherRunCache.has(coordKey)) {
                        weatherData = await weatherRunCache.get(coordKey);
                    } else {
                        const effectiveKey = apiKey || 'mock-weather-key';
                        const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${effectiveKey}&units=metric`;
                        const fetchPromise = fetchWeatherWithRetry(url, {
                            httpGet: opts.httpGet,
                            deadlineAt,
                            maxRetries: Number.isFinite(opts.maxWeatherRetries) ? opts.maxWeatherRetries : 2,
                            backoffBaseMs: Number.isFinite(opts.weatherBackoffBaseMs) ? opts.weatherBackoffBaseMs : 150,
                            timeoutMs: 4000
                        }).catch((fetchErr) => {
                            weatherRunCache.delete(coordKey);
                            throw fetchErr;
                        });
                        weatherRunCache.set(coordKey, fetchPromise);
                        weatherData = await fetchPromise;
                    }

                    currentTemp = weatherData.main?.temp != null ? weatherData.main.temp : null;
                    currentHumidity = weatherData.main?.humidity != null ? weatherData.main.humidity : null;
                    currentWind = weatherData.wind?.speed != null ? weatherData.wind.speed : null;

                    const rain1h = weatherData.rain?.['1h'];
                    const rain3h = weatherData.rain?.['3h'];
                    if (rain1h != null && !isNaN(rain1h)) {
                        currentRainfall = Number(rain1h);
                    } else if (rain3h != null && !isNaN(rain3h)) {
                        currentRainfall = Number(rain3h) / 3;
                    }

                    isRaining = weatherData.weather?.some(w => String(w.main || '').toLowerCase().includes('rain')) || false;
                } catch (err) {
                    const msg = sanitizeErrorMessage(err);
                    console.error(`Failed to fetch weather for farmer ${fid}:`, msg);
                    stats.failedCount++;
                    stats.errors.push(`Weather fetch failed (${fid}): ${msg}`);
                    return;
                }
            } else {
                stats.skipped++;
                stats.skippedNoWeather++;
                return;
            }

            if (currentTemp == null && currentHumidity == null && currentWind == null && currentRainfall == null) {
                stats.skipped++;
                stats.skippedNoWeather++;
                return;
            }

            const safeDistrict = sanitizeText(farmer.district || farmer.city || 'your area', 100);

            let farmerNotifPrefs = null;
            try {
                farmerNotifPrefs = await notifSvc.getFarmerNotificationPreferences(fid);
            } catch (prefErr) {
                const msg = sanitizeErrorMessage(prefErr);
                stats.failedCount++;
                stats.errors.push(`Failed loading notification preferences (${fid}): ${msg}`);
                return;
            }

            const evaluateConditionsFn = typeof notifSvc.evaluateWeatherConditions === 'function'
                ? notifSvc.evaluateWeatherConditions
                : notificationService.evaluateWeatherConditions;

            if (!skipWeatherAlerts && farmerNotifPrefs.weather_alerts === false) {
                stats.weatherAlertsSuppressed++;
                if (targetFarmerId) {
                    stats.results.push({ suppressed: true, reason: 'weather_alerts disabled in preferences' });
                }
            } else if (!skipWeatherAlerts) {
                const weatherEval = evaluateConditionsFn(
                    { temp: currentTemp, humidity: currentHumidity, wind: currentWind, rainfall: currentRainfall, isRaining },
                    farmer.alertPreferences,
                    farmerNotifPrefs
                );

                if (weatherEval.suppressed) {
                    stats.weatherAlertsSuppressed++;
                    if (targetFarmerId) {
                        stats.results.push({ suppressed: true, reason: weatherEval.reason });
                    }
                } else if (Array.isArray(weatherEval.conditions) && weatherEval.conditions.length > 0) {
                    const safeName = sanitizeText(farmer.name, 100);
                    const fullMessage = `KRISHI VAANI ALERT for ${safeName}: ` + weatherEval.conditions.map(c => c.summary).join(' ');
                    buildSafeSayTwiml(fullMessage, 300);
                    buildSafeSmsBody(fullMessage, '', 160);

                    const simulateWeather = (isDryRun || !isProduction) && !allowControlledDispatch && !opts.forceLiveDispatchForTest;
                    if (simulateWeather) {
                        stats.alertsTriggered += weatherEval.conditions.length;
                        stats.weatherAlertsTriggered += weatherEval.conditions.length;
                    } else {
                        try {
                            const sendRes = await notifSvc.sendWeatherAlert(fid, {
                                temp: currentTemp,
                                humidity: currentHumidity,
                                wind: currentWind,
                                rainfall: currentRainfall,
                                isRaining,
                                alertText: fullMessage,
                                district: safeDistrict,
                                alertPreferences: farmer.alertPreferences,
                                notificationPreferences: farmerNotifPrefs,
                                conditions: weatherEval.conditions
                            });
                            if (Array.isArray(sendRes?.conditionResults) && sendRes.conditionResults.length > 0) {
                                for (const cr of sendRes.conditionResults) {
                                    if (cr.failed) {
                                        stats.failedCount++;
                                        stats.errors.push(`Weather notification failed (${fid}, ${cr.condition}): ${sanitizeErrorMessage(cr.error)}`);
                                    } else if (cr.suppressed) {
                                        stats.weatherAlertsSuppressed++;
                                        if (String(cr.reason || '').toLowerCase().includes('duplicate')) {
                                            stats.dedupedCount++;
                                        }
                                    } else {
                                        stats.alertsTriggered++;
                                        stats.weatherAlertsTriggered++;
                                    }
                                }
                            } else if (sendRes?.suppressed) {
                                stats.weatherAlertsSuppressed++;
                                if (String(sendRes.reason || '').toLowerCase().includes('duplicate')) {
                                    stats.dedupedCount++;
                                }
                            } else {
                                stats.alertsTriggered++;
                                stats.weatherAlertsTriggered++;
                            }
                            if (targetFarmerId) stats.results.push(sendRes);
                        } catch (notifErr) {
                            const msg = sanitizeErrorMessage(notifErr);
                            console.error(`Failed to send weather alert for farmer ${fid}:`, msg);
                            stats.failedCount++;
                            stats.errors.push(`Weather notification failed (${fid}): ${msg}`);
                        }
                    }
                }
            }

            // Automated Crop-Specific Risk Evaluation
            const resolvedCrops = resolveFarmerCrops(farmer, farmerCropsMap.get(fid) || []);
            const supportedCrops = resolvedCrops.filter(c => c.supported);
            if (supportedCrops.length === 0) {
                stats.cropSkippedNoCrops++;
                return;
            }

            for (const cropItem of supportedCrops) {
                stats.cropAlertsEvaluated++;
                const evalRes = evaluateCropRisk({
                    cropKey: cropItem.profileKey,
                    currentWeather: weatherData,
                    currentRainfall,
                    sowingDate: cropItem.sowingDate || null,
                    currentSeason: getActiveSeasonInfo().key
                });

                if (evalRes.insufficientWeather) {
                    if (targetFarmerId) {
                        stats.cropResults.push({
                            crop: cropItem.cropName,
                            source: cropItem.source,
                            status: 'skipped_insufficient_weather',
                            reason: evalRes.reason
                        });
                    }
                    continue;
                }

                for (const riskAlert of evalRes.alerts) {
                    const allowed = notifSvc.isNotificationAllowed(farmerNotifPrefs, 'CROP', riskAlert.priority, cropItem.cropName);
                    if (!allowed) {
                        stats.cropAlertsSuppressed++;
                        if (targetFarmerId) {
                            stats.cropResults.push({
                                crop: cropItem.cropName,
                                condition: riskAlert.condition,
                                priority: riskAlert.priority,
                                status: 'suppressed_by_preferences'
                            });
                        }
                        continue;
                    }

                    const isSimulatedMode = (cropDryRun || ((isDryRun || !isProduction) && !allowControlledDispatch)) && !opts.forceLiveDispatchForTest;
                    if (isSimulatedMode) {
                        const wouldDup = await notifSvc.isDuplicateRecentAlert(
                            fid,
                            `🌾 ${cropItem.cropName} Alert — ${riskAlert.riskLabel}`,
                            'CROP',
                            12,
                            { district: safeDistrict, crop: cropItem.cropName, condition: riskAlert.condition },
                            riskAlert.priority
                        );
                        if (wouldDup) {
                            stats.cropAlertsSuppressed++;
                            stats.dedupedCount++;
                            if (targetFarmerId) {
                                stats.cropResults.push({
                                    crop: cropItem.cropName,
                                    condition: riskAlert.condition,
                                    priority: riskAlert.priority,
                                    observationType: riskAlert.observationType,
                                    status: 'dry_run_suppressed_duplicate_12h'
                                });
                            }
                        } else {
                            stats.cropAlertsTriggered++;
                            if (targetFarmerId) {
                                stats.cropResults.push({
                                    crop: cropItem.cropName,
                                    source: cropItem.source,
                                    condition: riskAlert.condition,
                                    priority: riskAlert.priority,
                                    observationType: riskAlert.observationType,
                                    measuredValue: riskAlert.measuredValue,
                                    message: riskAlert.message,
                                    status: 'dry_run_eligible'
                                });
                            }
                        }
                    } else {
                        try {
                            const sendRes = await notifSvc.sendCropAlert(fid, {
                                crop: cropItem.cropName,
                                riskType: riskAlert.riskLabel,
                                alertText: riskAlert.message,
                                priority: riskAlert.priority,
                                district: safeDistrict,
                                humidity: currentHumidity,
                                condition: riskAlert.condition,
                                observationType: riskAlert.observationType,
                                preventSpamHours: 12
                            });
                            if (sendRes?.suppressed) {
                                stats.cropAlertsSuppressed++;
                                if (String(sendRes.reason || '').toLowerCase().includes('duplicate')) {
                                    stats.dedupedCount++;
                                }
                            } else {
                                stats.cropAlertsTriggered++;
                            }
                            if (targetFarmerId) {
                                stats.cropResults.push({
                                    crop: cropItem.cropName,
                                    source: cropItem.source,
                                    condition: riskAlert.condition,
                                    priority: riskAlert.priority,
                                    observationType: riskAlert.observationType,
                                    ...sendRes
                                });
                            }
                        } catch (cropNotifErr) {
                            const msg = sanitizeErrorMessage(cropNotifErr);
                            console.error(`Failed to send crop alert (${cropItem.cropName}) for farmer ${fid}:`, msg);
                            stats.failedCount++;
                            stats.errors.push(`Crop alert failed (${fid}, ${cropItem.cropName}): ${msg}`);
                        }
                    }
                }
            }
        }

        if (targetFarmerId) {
            const one = await farmerModel.findById(targetFarmerId);
            const farmers = one ? [one] : [];
            stats.eligibleFarmers = farmers.length;
            stats.checked = farmers.length;
            stats.farmersProcessed = farmers.length;
            if (farmers.length > 0) {
                const cropsMap = await cropsLoader(targetFarmerId, dbQuery);
                stats.batchesProcessed = 1;
                await processFarmer(farmers[0], cropsMap);
            }
        } else {
            if (typeof farmerModel.countVerified === 'function') {
                stats.eligibleFarmers = await farmerModel.countVerified(dbQuery);
            }

            let savedCkpt = allowResume ? await loadAlertGuardCheckpoint(dbQuery) : null;
            let cursorCreatedAt = (savedCkpt?.hasMore && savedCkpt?.cursorId) ? savedCkpt.cursorCreatedAt : null;
            let cursorId = (savedCkpt?.hasMore && savedCkpt?.cursorId) ? savedCkpt.cursorId : null;
            if (cursorId) {
                stats.resumedFromCursor = { createdAt: cursorCreatedAt, id: cursorId };
                console.log(`🔄 Resuming AlertGuard from saved cursor (${cursorId})...`);
            } else if (opts.resetCheckpoint) {
                await saveAlertGuardCheckpoint(dbQuery, {
                    hasMore: false,
                    cursorCreatedAt: null,
                    cursorId: null,
                    updatedAt: new Date().toISOString()
                });
            }

            while (stats.batchesProcessed < maxBatches) {
                if (deadlineAt && Date.now() >= deadlineAt) {
                    stats.incomplete = true;
                    stats.stoppedAtSoftDeadline = true;
                    console.warn(`⏳ AlertGuard stopping cleanly before next batch at execution budget (${Date.now() - startedAtMs}ms).`);
                    break;
                }

                const remainingRunQuota = maxFarmersPerRun - stats.checked;
                if (remainingRunQuota <= 0) {
                    stats.incomplete = true;
                    break;
                }

                const takeCount = Math.min(batchSize, remainingRunQuota);
                if (stats.batchesProcessed > 0) {
                    await renewSchedulerLock(dbQuery, { lockToken, ttlSeconds: lockTtlSeconds });
                }

                let batchRows = [];
                if (typeof farmerModel.findVerifiedBatch === 'function') {
                    batchRows = await farmerModel.findVerifiedBatch({
                        limit: takeCount + 1,
                        cursorCreatedAt,
                        cursorId,
                        dbQuery
                    });
                } else {
                    batchRows = await farmerModel.findVerified();
                }

                if (!Array.isArray(batchRows) || batchRows.length === 0) {
                    await saveAlertGuardCheckpoint(dbQuery, {
                        hasMore: false,
                        cursorCreatedAt: null,
                        cursorId: null,
                        lastCompletedCycleAt: new Date().toISOString(),
                        runId
                    });
                    stats.nextCursor = null;
                    stats.incomplete = false;
                    break;
                }

                const hasMoreBeyondBatch = batchRows.length > takeCount;
                const activeBatch = batchRows.slice(0, takeCount);
                const batchIds = activeBatch.map(f => String(f.id || f._id));
                const batchCropsMap = await cropsLoader(batchIds, dbQuery);

                const completedFlags = new Array(activeBatch.length).fill(false);
                let stoppedMidBatch = false;

                await pMap(activeBatch, async (farmer, idx) => {
                    if (deadlineAt && Date.now() >= deadlineAt) {
                        stoppedMidBatch = true;
                        return;
                    }
                    try {
                        await processFarmer(farmer, batchCropsMap);
                    } catch (farmerErr) {
                        const msg = sanitizeErrorMessage(farmerErr);
                        stats.failedCount++;
                        stats.errors.push(`Farmer processing failure (${farmer.id || farmer._id}): ${msg}`);
                    } finally {
                        completedFlags[idx] = true;
                    }
                }, Math.min(opts.concurrency || 5, activeBatch.length), () => {
                    if (deadlineAt && Date.now() >= deadlineAt) {
                        stoppedMidBatch = true;
                        return true;
                    }
                    return false;
                });

                let lastContiguousIdx = -1;
                while (lastContiguousIdx + 1 < activeBatch.length && completedFlags[lastContiguousIdx + 1]) {
                    lastContiguousIdx++;
                }

                if (lastContiguousIdx >= 0) {
                    stats.batchesProcessed++;
                    stats.checked += (lastContiguousIdx + 1);
                    stats.farmersProcessed = stats.checked;
                    const lastFarmer = activeBatch[lastContiguousIdx];
                    cursorCreatedAt = lastFarmer.cursorCreatedAt || (lastFarmer.createdAt ? new Date(lastFarmer.createdAt).toISOString() : '1970-01-01T00:00:00.000000Z');
                    cursorId = String(lastFarmer.id || lastFarmer._id);
                }

                const remainingUnprocessedInBatch = lastContiguousIdx < activeBatch.length - 1;
                if (stoppedMidBatch || remainingUnprocessedInBatch || hasMoreBeyondBatch) {
                    const nextCkpt = {
                        hasMore: true,
                        cursorCreatedAt,
                        cursorId,
                        updatedAt: new Date().toISOString(),
                        runId
                    };
                    stats.checkpointSaved = await saveAlertGuardCheckpoint(dbQuery, nextCkpt);
                    stats.nextCursor = cursorId ? { createdAt: cursorCreatedAt, id: cursorId } : null;

                    if (stoppedMidBatch || remainingUnprocessedInBatch || stats.batchesProcessed >= maxBatches || stats.checked >= maxFarmersPerRun) {
                        stats.incomplete = true;
                        if (stoppedMidBatch || (deadlineAt && Date.now() >= deadlineAt)) {
                            stats.stoppedAtSoftDeadline = true;
                        }
                        break;
                    }
                } else {
                    await saveAlertGuardCheckpoint(dbQuery, {
                        hasMore: false,
                        cursorCreatedAt: null,
                        cursorId: null,
                        lastCompletedCycleAt: new Date().toISOString(),
                        runId
                    });
                    stats.nextCursor = null;
                    stats.incomplete = false;
                    break;
                }
            }
        }
    } catch (error) {
        const msg = sanitizeErrorMessage(error);
        console.error('AlertGuard Error:', msg);
        stats.failedCount++;
        stats.errors.push(msg);
    } finally {
        stats.completedAt = new Date().toISOString();
        stats.durationMs = Date.now() - startedAtMs;

        if (!targetFarmerId && dbLockAcquired) {
            await recordAlertGuardRunTelemetry(dbQuery, stats);
            await releaseSchedulerLock(dbQuery, { lockToken });
        }
    }

    return stats;
}

const isDryRun = process.env.ALERTGUARD_DRY_RUN === 'true';
const isProduction = process.env.NODE_ENV === 'production';
const isVercel = Boolean(process.env.VERCEL);

const shouldSchedule = !isVercel && isProduction && !isDryRun;

if (shouldSchedule) {
    try {
        cron.schedule('0 * * * *', runAlertGuardCheck);
        console.log('✅ AlertGuard Scheduler Initialized (Production Hourly Cron)');
    } catch (e) {
        console.log('ℹ️ Node-cron scheduler initialization note:', e.message);
    }
} else {
    console.log(`ℹ️ AlertGuard local scheduler SKIPPED (ALERTGUARD_DRY_RUN=${isDryRun}, NODE_ENV=${process.env.NODE_ENV || 'development'}, VERCEL=${isVercel}). Real farmers will not be messaged.`);
}

module.exports = {
    runAlertGuardCheck,
    acquireSchedulerLock,
    renewSchedulerLock,
    releaseSchedulerLock,
    loadAlertGuardCheckpoint,
    saveAlertGuardCheckpoint,
    fetchWeatherWithRetry,
    SCHEDULER_LOCK_KEY,
    CHECKPOINT_KEY,
    RUN_STATUS_KEY,
    RUN_HISTORY_KEY
};
