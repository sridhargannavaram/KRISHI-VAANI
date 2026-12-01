const cron = require('node-cron');
const axios = require('axios');
const Farmer = require('../models/Farmer');
const notificationService = require('../services/notificationService');
const { evaluateRainAlert, RAIN_THRESHOLDS } = require('../services/notificationTemplates');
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

// Run every hour if long-running
async function runAlertGuardCheck() {
    console.log('🕒 Running AlertGuard Check...');
    const isDryRun = process.env.ALERTGUARD_DRY_RUN === 'true';
    const isProduction = process.env.NODE_ENV === 'production';
    if (isDryRun || !isProduction) {
        console.log(`🧪 Safe mode active (ALERTGUARD_DRY_RUN=${isDryRun}, NODE_ENV=${process.env.NODE_ENV || 'development'}): Simulating alert checks without dispatching real SMS, voice, or push notifications.`);
    }

    const stats = {
        checked: 0,
        alertsTriggered: 0,
        skipped: 0,
        errors: []
    };

    try {
        const farmers = await Farmer.findVerified();
        stats.checked = farmers.length;

        // In-memory weather cache for the current cron execution run
        const weatherRunCache = new Map();

        async function processFarmer(farmer) {
            if (!farmer.location || !farmer.location.coordinates) {
                stats.skipped++;
                return;
            }

            const [lng, lat] = farmer.location.coordinates;
            const coordKey = `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`;
            
            let currentTemp = null;
            let currentHumidity = null;
            let currentWind = null;
            let isRaining = false;

            if (process.env.OPENWEATHER_API_KEY) {
                try {
                    let weatherData;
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
                    let currentRainfall = null;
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
                const safeDistrict = sanitizeText(farmer.district || farmer.city || 'your area', 100);
                const fullMessage = `KRISHI VAANI ALERT for ${safeName}: ` + alertMessages.join(' ');
                const safeTwiml = buildSafeSayTwiml(fullMessage, 300);
                const safeSms = buildSafeSmsBody(fullMessage, '', 160);

                // Format phone with +91 if needed
                let alertPhone = farmer.phone || '';
                if (alertPhone && !alertPhone.startsWith('+')) {
                    alertPhone = '+91' + alertPhone;
                }
                
                const maskedPhone = alertPhone.length > 4 
                    ? alertPhone.slice(0, Math.min(3, alertPhone.length - 4)) + '****' + alertPhone.slice(-4)
                    : '****';
                
                console.log(`🚨 Triggering Alert for ${maskedPhone}: ${fullMessage}`);
                stats.alertsTriggered++;

                if (isDryRun || !isProduction) {
                    console.log(`[SAFE DRY RUN] Would send alert to ${maskedPhone} (${safeName}): ${fullMessage}`);
                    return;
                }

                // 1. PostgreSQL In-App & Firebase Cloud Messaging Web Push Notification
                try {
                    await notificationService.sendWeatherAlert(farmer.id || farmer._id, {
                        temp: currentTemp,
                        humidity: currentHumidity,
                        wind: currentWind,
                        rainfall: currentRainfall,
                        isRaining: isRaining,
                        alertText: fullMessage,
                        district: safeDistrict,
                        priority: rainEval?.priority || (isRaining ? 'HIGH' : 'HIGH')
                    });
                } catch (notifErr) {
                    console.error(`Failed to send push/in-app alert for farmer ${safeName}:`, notifErr.message);
                    stats.errors.push(`Notification failed for ${safeName}: ${notifErr.message}`);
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
