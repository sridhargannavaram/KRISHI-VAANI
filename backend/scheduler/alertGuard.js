const cron = require('node-cron');
const axios = require('axios');
const Farmer = require('../models/Farmer');
const notificationService = require('../services/notificationService');
const { evaluateRainAlert, RAIN_THRESHOLDS } = require('../services/notificationTemplates');
const { evaluateCropRisk, resolveFarmerCrops, fetchFarmerCropsMap, getActiveSeasonInfo } = require('../services/cropRiskService');
const { sanitizeText, buildSafeSayTwiml, buildSafeSmsBody } = require('../utils/twimlHelper');

// Lightweight concurrency helper without external dependencies
async function pMap(items, fn, concurrency = 5) {
    const results = [];
    let index = 0;

    async function worker() {
        while (index < items.length) {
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

let activeGlobalRunPromise = null;
const activeFarmerRuns = new Map();

// Run every hour if long-running (or controlled single-farmer test when targetFarmerId is passed)
async function runAlertGuardCheck(options = {}) {
    const targetFarmerId = options && options.targetFarmerId ? String(options.targetFarmerId) : null;
    if (!targetFarmerId && activeGlobalRunPromise) {
        console.log('ℹ️ AlertGuard check already in progress; awaiting active run instead of starting duplicate execution.');
        return await activeGlobalRunPromise;
    }
    if (targetFarmerId && activeFarmerRuns.has(targetFarmerId)) {
        console.log(`ℹ️ Controlled AlertGuard check already active for farmer ${targetFarmerId}; awaiting active run.`);
        return await activeFarmerRuns.get(targetFarmerId);
    }

    const execPromise = executeAlertGuardCheck(options).finally(() => {
        if (!targetFarmerId) activeGlobalRunPromise = null;
        else activeFarmerRuns.delete(targetFarmerId);
    });

    if (!targetFarmerId) activeGlobalRunPromise = execPromise;
    else activeFarmerRuns.set(targetFarmerId, execPromise);

    return await execPromise;
}

async function executeAlertGuardCheck(options = {}) {
    const targetFarmerId = options && options.targetFarmerId ? String(options.targetFarmerId) : null;
    const isDryRun = process.env.ALERTGUARD_DRY_RUN === 'true';
    const isProduction = process.env.NODE_ENV === 'production';
    const allowControlledDispatch = !isDryRun && Boolean(targetFarmerId && options && options.allowControlledDispatch);
    const cropDryRun = isDryRun || Boolean(options && options.cropDryRun);
    const skipWeatherAlerts = Boolean(options && options.skipWeatherAlerts);
    console.log(targetFarmerId ? `🕒 Running Controlled AlertGuard Check for farmer ${targetFarmerId}...` : '🕒 Running AlertGuard Check...');
    if ((isDryRun || !isProduction) && !allowControlledDispatch) {
        console.log(`🧪 Safe mode active (ALERTGUARD_DRY_RUN=${isDryRun}, NODE_ENV=${process.env.NODE_ENV || 'development'}): Simulating alert checks without dispatching real SMS, voice, or push notifications.`);
    }

    const stats = {
        checked: 0,
        alertsTriggered: 0,
        skipped: 0,
        cropAlertsEvaluated: 0,
        cropAlertsTriggered: 0,
        cropAlertsSuppressed: 0,
        cropSkippedNoCrops: 0,
        dryRun: cropDryRun || ((isDryRun || !isProduction) && !allowControlledDispatch),
        errors: [],
        results: [],
        cropResults: []
    };

    try {
        let farmers = [];
        if (targetFarmerId) {
            const one = await Farmer.findById(targetFarmerId);
            if (one) farmers = [one];
        } else {
            farmers = await Farmer.findVerified();
        }
        stats.checked = farmers.length;

        const farmerCropsMap = await fetchFarmerCropsMap(targetFarmerId);

        // In-memory weather cache for the current cron execution run
        const weatherRunCache = new Map();

        async function processFarmer(farmer) {
            const fid = String(farmer.id || farmer._id);
            if (!farmer.location || !Array.isArray(farmer.location.coordinates) || !farmer.location.coordinates[0] || !farmer.location.coordinates[1]) {
                stats.skipped++;
                return;
            }

            const [lng, lat] = farmer.location.coordinates;
            const coordKey = `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
            
            let weatherData = null;
            let currentTemp = null;
            let currentHumidity = null;
            let currentWind = null;
            let currentRainfall = null;
            let isRaining = false;

            if (process.env.OPENWEATHER_API_KEY) {
                try {
                    if (weatherRunCache.has(coordKey)) {
                        weatherData = await weatherRunCache.get(coordKey);
                    } else {
                        const fetchPromise = (async () => {
                            const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${process.env.OPENWEATHER_API_KEY}&units=metric`;
                            const response = await axios.get(url, { timeout: 4000 });
                            return response.data;
                        })();
                        weatherRunCache.set(coordKey, fetchPromise);
                        weatherData = await fetchPromise;
                    }
                    
                    currentTemp = weatherData.main?.temp != null ? weatherData.main.temp : null;
                    currentHumidity = weatherData.main?.humidity != null ? weatherData.main.humidity : null;
                    currentWind = weatherData.wind?.speed != null ? weatherData.wind.speed : null;
                    
                    // Real rainfall parsing from rain.1h or rain.3h
                    const rain1h = weatherData.rain?.['1h'];
                    const rain3h = weatherData.rain?.['3h'];
                    if (rain1h != null && !isNaN(rain1h)) {
                        currentRainfall = Number(rain1h);
                    } else if (rain3h != null && !isNaN(rain3h)) {
                        currentRainfall = Number(rain3h) / 3;
                    }
                    
                    isRaining = weatherData.weather?.some(w => w.main.toLowerCase().includes('rain')) || false;
                } catch (err) {
                    console.error(`Failed to fetch weather for farmer ${farmer.name}:`, err.message);
                    stats.errors.push(`Weather fetch failed for ${farmer.name}: ${err.message}`);
                    return;
                }
            } else {
                // No weather API key configured - do not invent fake weather numbers; skip check
                stats.skipped++;
                return;
            }

            if (currentTemp == null && currentHumidity == null && currentWind == null && currentRainfall == null) {
                stats.skipped++;
                return;
            }

            const safeDistrict = sanitizeText(farmer.district || farmer.city || 'your area', 100);

            if (!skipWeatherAlerts) {
                const prefs = farmer.alertPreferences || { temperatureThreshold: 35, humidityThreshold: 80, windSpeedThreshold: 15, rainAlert: true };
                
                let alertMessages = [];
                if (currentTemp != null && currentTemp > prefs.temperatureThreshold) {
                    alertMessages.push(`Temperature ${currentTemp}°C exceeds your ${prefs.temperatureThreshold}°C threshold.`);
                }
                if (currentHumidity != null && currentHumidity >= (prefs.humidityThreshold || 80)) {
                    alertMessages.push(`Humidity ${currentHumidity}% exceeds your ${prefs.humidityThreshold || 80}% threshold.`);
                }
                if (currentWind != null && currentWind >= (prefs.windSpeedThreshold || 15)) {
                    alertMessages.push(`Wind ${currentWind} m/s exceeds your ${prefs.windSpeedThreshold || 15} m/s threshold.`);
                }

                // Rain severity check according to IMD documented thresholds
                let rainEval = null;
                if (currentRainfall != null) {
                    rainEval = evaluateRainAlert(currentRainfall);
                    if (rainEval.sendAlert && prefs.rainAlert) {
                        if (rainEval.classification === 'HEAVY') {
                            alertMessages.push(`Heavy rain (${currentRainfall}mm) is detected in your area.`);
                        } else if (rainEval.classification === 'EXTREME') {
                            alertMessages.push(`Torrential rain (${currentRainfall}mm) is detected in your area.`);
                        } else {
                            alertMessages.push(`Rain (${currentRainfall}mm) is expected in your area.`);
                        }
                    }
                } else if (isRaining && prefs.rainAlert) {
                    alertMessages.push(`Rain is detected in your area.`);
                }

                if (alertMessages.length > 0) {
                    const safeName = sanitizeText(farmer.name, 100);
                    const fullMessage = `KRISHI VAANI ALERT for ${safeName}: ` + alertMessages.join(' ');
                    buildSafeSayTwiml(fullMessage, 300);
                    buildSafeSmsBody(fullMessage, '', 160);

                    let alertPhone = farmer.phone || '';
                    if (alertPhone && !alertPhone.startsWith('+')) {
                        alertPhone = '+91' + alertPhone;
                    }
                    
                    const maskedPhone = alertPhone.length > 4 
                        ? alertPhone.slice(0, Math.min(3, alertPhone.length - 4)) + '****' + alertPhone.slice(-4)
                        : '****';
                    
                    console.log(`🚨 Triggering Alert for ${maskedPhone}: ${fullMessage}`);
                    stats.alertsTriggered++;

                    if ((isDryRun || !isProduction) && !allowControlledDispatch) {
                        console.log(`[SAFE DRY RUN] Would send alert to ${maskedPhone} (${safeName}): ${fullMessage}`);
                    } else {
                        try {
                            const sendRes = await notificationService.sendWeatherAlert(fid, {
                                temp: currentTemp,
                                humidity: currentHumidity,
                                wind: currentWind,
                                rainfall: currentRainfall,
                                isRaining: isRaining,
                                alertText: fullMessage,
                                district: safeDistrict,
                                priority: rainEval?.priority || 'HIGH'
                            });
                            if (targetFarmerId) stats.results.push(sendRes);
                        } catch (notifErr) {
                            console.error(`Failed to send push/in-app alert for farmer ${safeName}:`, notifErr.message);
                            stats.errors.push(`Notification failed for ${safeName}: ${notifErr.message}`);
                        }
                    }
                }
            }

            // 2. Automated Crop-Specific Risk Evaluation (reusing already-fetched weatherData)
            const resolvedCrops = resolveFarmerCrops(farmer, farmerCropsMap.get(fid) || []);
            const supportedCrops = resolvedCrops.filter(c => c.supported);
            if (supportedCrops.length === 0) {
                stats.cropSkippedNoCrops++;
                return;
            }

            let farmerNotifPrefs = null;
            try {
                farmerNotifPrefs = await notificationService.getFarmerNotificationPreferences(fid);
            } catch (prefErr) {
                stats.errors.push(`Failed loading notification preferences for ${farmer.name}: ${prefErr.message}`);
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
                    const allowed = notificationService.isNotificationAllowed(farmerNotifPrefs, 'CROP', riskAlert.priority, cropItem.cropName);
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

                    const isSimulatedMode = cropDryRun || ((isDryRun || !isProduction) && !allowControlledDispatch);
                    if (isSimulatedMode) {
                        const wouldDup = await notificationService.isDuplicateRecentAlert(
                            fid,
                            `🌾 ${cropItem.cropName} Alert — ${riskAlert.riskLabel}`,
                            'CROP',
                            12,
                            { district: safeDistrict, crop: cropItem.cropName, condition: riskAlert.condition },
                            riskAlert.priority
                        );
                        if (wouldDup) {
                            stats.cropAlertsSuppressed++;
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
                            const sendRes = await notificationService.sendCropAlert(fid, {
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
                            console.error(`Failed to send crop alert (${cropItem.cropName}) for ${farmer.name}:`, cropNotifErr.message);
                            stats.errors.push(`Crop alert failed (${cropItem.cropName}): ${cropNotifErr.message}`);
                        }
                    }
                }
            }
        }

        // Process farmers concurrently with a batch limit of 5
        await pMap(farmers, processFarmer, 5);

    } catch (error) {
        console.error('AlertGuard Error:', error);
        stats.errors.push(error.message);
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
    runAlertGuardCheck
};
