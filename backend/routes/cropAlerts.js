const express = require('express');
const router = express.Router();
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const Farmer = require('../models/Farmer');
const notificationService = require('../services/notificationService');
const { getCurrentWeather, getForecastWeather } = require('../services/weatherService');

const sendAlertLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 5,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { error: 'Too many alert requests. Maximum 5 requests per hour.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Crop sensitivity profiles
const CROP_PROFILES = {
    rice: {
        name: 'Rice (Paddy)',
        rainTolerance: 'HIGH',
        tempMin: 20, tempMax: 38,
        humidityMax: 95,
        windMax: 12,
        rules: [
            { condition: 'temp_high', threshold: 38, msg: 'Extreme heat can cause spikelet sterility in rice. Increase irrigation depth to 5cm.', priority: 'HIGH' },
            { condition: 'temp_low', threshold: 15, msg: 'Cold stress detected. Delay transplanting if possible.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 12, msg: 'Strong winds may cause lodging in rice. Ensure proper drainage.', priority: 'MEDIUM' },
            { condition: 'humidity_high', threshold: 90, msg: 'High humidity increases blast disease risk in rice. Apply fungicide preventively.', priority: 'MEDIUM' },
            { condition: 'heavy_rain', msg: 'Heavy rain expected. Rice is tolerant but ensure bund maintenance to prevent overflow.', priority: 'LOW' }
        ]
    },
    paddy: {
        name: 'Rice (Paddy)',
        rainTolerance: 'HIGH',
        tempMin: 20, tempMax: 38,
        humidityMax: 95,
        windMax: 12,
        rules: [
            { condition: 'temp_high', threshold: 38, msg: 'Extreme heat can cause spikelet sterility in rice. Increase irrigation depth to 5cm.', priority: 'HIGH' },
            { condition: 'temp_low', threshold: 15, msg: 'Cold stress detected. Delay transplanting if possible.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 12, msg: 'Strong winds may cause lodging in rice. Ensure proper drainage.', priority: 'MEDIUM' },
            { condition: 'humidity_high', threshold: 90, msg: 'High humidity increases blast disease risk in rice. Apply fungicide preventively.', priority: 'MEDIUM' },
            { condition: 'heavy_rain', msg: 'Heavy rain expected. Rice is tolerant but ensure bund maintenance to prevent overflow.', priority: 'LOW' }
        ]
    },
    wheat: {
        name: 'Wheat',
        rainTolerance: 'LOW',
        tempMin: 10, tempMax: 30,
        humidityMax: 70,
        windMax: 10,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain expected! Wheat is highly sensitive during harvest. Delay harvesting if grain is not dry.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 32, msg: 'Heat stress affecting wheat grain filling. Irrigate immediately during cooler hours.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 70, msg: 'High humidity increases rust disease risk in wheat. Scout fields and apply fungicide.', priority: 'HIGH' },
            { condition: 'wind_high', threshold: 10, msg: 'Strong winds may cause lodging. Avoid top-dressing nitrogen.', priority: 'MEDIUM' },
            { condition: 'temp_low', threshold: 5, msg: 'Frost risk detected for wheat. Cover young seedlings if possible.', priority: 'MEDIUM' }
        ]
    },
    tomato: {
        name: 'Tomato',
        rainTolerance: 'VERY_LOW',
        tempMin: 15, tempMax: 35,
        humidityMax: 65,
        windMax: 8,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain expected! Protect tomato crops immediately. Avoid irrigation. Ensure drainage.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 65, msg: 'High humidity! Late blight & bacterial wilt risk HIGH. Spray copper fungicide now.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 35, msg: 'Heat stress on tomatoes. Use shade nets and mulching. Irrigate during early morning.', priority: 'HIGH' },
            { condition: 'temp_low', threshold: 10, msg: 'Cold stress may cause fruit damage. Cover plants with polythene at night.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 8, msg: 'Wind may damage tomato stakes. Reinforce supports and staking.', priority: 'MEDIUM' }
        ]
    },
    potato: {
        name: 'Potato',
        rainTolerance: 'VERY_LOW',
        tempMin: 12, tempMax: 28,
        humidityMax: 75,
        windMax: 10,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain expected! Late blight and tuber rot risk is critical. Stop irrigation and ensure earthing up and drainage.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 75, msg: 'High humidity detected! Severe late blight risk for potato. Spray Mancozeb or copper fungicide.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 30, msg: 'High temperatures above 30°C restrict potato tuberization. Irrigate in early morning.', priority: 'HIGH' },
            { condition: 'temp_low', threshold: 5, msg: 'Frost warning! Cover young potato foliage with straw or mulching.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 10, msg: 'Strong winds may cause vine lodging. Check soil ridges.', priority: 'LOW' }
        ]
    },
    onion: {
        name: 'Onion',
        rainTolerance: 'VERY_LOW',
        tempMin: 13, tempMax: 35,
        humidityMax: 70,
        windMax: 12,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain expected! High risk of bulb rot and purple blotch in onion. Ensure swift field drainage.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 70, msg: 'High humidity triggers purple blotch and thrips surge in onion. Apply preventive fungicide.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 38, msg: 'Extreme heat accelerates premature bolting and bulb drying. Irrigate during cooler hours.', priority: 'MEDIUM' },
            { condition: 'temp_low', threshold: 8, msg: 'Cold spell may slow vegetative growth. Avoid stagnant standing water.', priority: 'LOW' },
            { condition: 'wind_high', threshold: 12, msg: 'Strong winds may cause foliar lodging in onion.', priority: 'LOW' }
        ]
    },
    chilli: {
        name: 'Chilli',
        rainTolerance: 'LOW',
        tempMin: 18, tempMax: 38,
        humidityMax: 70,
        windMax: 8,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rainfall alert! Chilli is susceptible to damping off and fruit rot (anthracnose). Provide clear drainage.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 70, msg: 'High humidity increases anthracnose fruit rot and powdery mildew. Spray sulfur/carbendazim.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 38, msg: 'High temperatures cause flower and fruit drop in chilli. Irrigate lightly and spray planofix.', priority: 'HIGH' },
            { condition: 'wind_high', threshold: 8, msg: 'Wind stress may dislodge flowers. Check field staking.', priority: 'MEDIUM' },
            { condition: 'temp_low', threshold: 12, msg: 'Cold nights delay flowering in chilli crops.', priority: 'LOW' }
        ]
    },
    ragi: {
        name: 'Ragi (Finger Millet)',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 35,
        humidityMax: 80,
        windMax: 10,
        rules: [
            { condition: 'temp_high', threshold: 38, msg: 'Extreme heat may affect ragi grain filling. Light irrigation recommended.', priority: 'MEDIUM' },
            { condition: 'heavy_rain', msg: 'Heavy rain may cause waterlogging in ragi fields. Ensure proper drainage channels.', priority: 'MEDIUM' },
            { condition: 'humidity_high', threshold: 85, msg: 'High humidity increases blast disease risk in ragi. Monitor closely.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 12, msg: 'Strong winds detected. Ragi is generally resistant but check for lodging.', priority: 'LOW' }
        ]
    },
    cotton: {
        name: 'Cotton',
        rainTolerance: 'LOW',
        tempMin: 20, tempMax: 40,
        humidityMax: 70,
        windMax: 10,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain expected! Cotton bolls at risk of rotting. Stop irrigation and ensure drainage.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 75, msg: 'High humidity increases bollworm and grey mildew risk. Spray neem-based pesticide.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 42, msg: 'Extreme heat may cause flower shedding in cotton. Irrigate immediately.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 10, msg: 'Strong winds may damage cotton plants. Check supports.', priority: 'MEDIUM' }
        ]
    },
    sugarcane: {
        name: 'Sugarcane',
        rainTolerance: 'HIGH',
        tempMin: 15, tempMax: 40,
        humidityMax: 85,
        windMax: 8,
        rules: [
            { condition: 'wind_high', threshold: 8, msg: 'Strong winds! Sugarcane lodging risk is HIGH. Ensure earthing up is done.', priority: 'HIGH' },
            { condition: 'temp_low', threshold: 10, msg: 'Cold weather may slow sugarcane growth. Avoid irrigation during cold nights.', priority: 'MEDIUM' },
            { condition: 'temp_high', threshold: 42, msg: 'Extreme heat detected. Increase irrigation frequency for sugarcane.', priority: 'MEDIUM' },
            { condition: 'heavy_rain', msg: 'Heavy rain expected. Sugarcane is tolerant but check for waterlogging.', priority: 'LOW' }
        ]
    },
    groundnut: {
        name: 'Groundnut',
        rainTolerance: 'MEDIUM',
        tempMin: 20, tempMax: 35,
        humidityMax: 70,
        windMax: 10,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain expected! Groundnut pods may rot. Ensure field drainage immediately.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 75, msg: 'High humidity increases tikka disease risk in groundnut. Apply fungicide.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 38, msg: 'Heat stress may affect groundnut pegging. Irrigate during cooler hours.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 10, msg: 'Moderate wind risk for groundnut. Monitor field conditions.', priority: 'LOW' }
        ]
    },
    maize: {
        name: 'Maize (Corn)',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 38,
        humidityMax: 80,
        windMax: 12,
        rules: [
            { condition: 'wind_high', threshold: 12, msg: 'Strong winds detected! Lodging risk during tasseling/silking stage. Earthing up recommended.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 40, msg: 'Extreme heat can cause tassel desiccation in maize. Irrigate immediately.', priority: 'HIGH' },
            { condition: 'heavy_rain', msg: 'Waterlogging in young maize causes yellowing. Clear drainage furrows.', priority: 'MEDIUM' },
            { condition: 'humidity_high', threshold: 85, msg: 'High humidity increases turcicum leaf blight risk in maize.', priority: 'LOW' }
        ]
    },
    mustard: {
        name: 'Mustard',
        rainTolerance: 'LOW',
        tempMin: 10, tempMax: 30,
        humidityMax: 70,
        windMax: 8,
        rules: [
            { condition: 'humidity_high', threshold: 70, msg: 'High humidity triggers white rust and aphid infestation in mustard.', priority: 'HIGH' },
            { condition: 'heavy_rain', msg: 'Heavy rain during flowering causes pod shattering in mustard. Avoid irrigation.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 32, msg: 'Heat stress during pod filling reduces oil content. Provide light irrigation.', priority: 'MEDIUM' }
        ]
    },
    soybean: {
        name: 'Soybean',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 36,
        humidityMax: 75,
        windMax: 10,
        rules: [
            { condition: 'heavy_rain', msg: 'Waterlogging causes root rot in soybean. Ensure clear field drainage.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 75, msg: 'High humidity increases yellow mosaic virus and rust risk in soybean.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 38, msg: 'High temperature may lead to pod abortion in soybean. Irrigate in evening.', priority: 'MEDIUM' }
        ]
    },
    banana: {
        name: 'Banana',
        rainTolerance: 'HIGH',
        tempMin: 15, tempMax: 40,
        humidityMax: 90,
        windMax: 7,
        rules: [
            { condition: 'wind_high', threshold: 7, msg: 'Strong wind alert! Banana pseudostems are prone to snapping. Provide bamboo props immediately.', priority: 'HIGH' },
            { condition: 'temp_low', threshold: 12, msg: 'Low temperatures cause chilling injury in banana. Apply mulching.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 85, msg: 'Sigatoka leaf spot risk is high under prolonged humidity. Spray propiconazole.', priority: 'MEDIUM' }
        ]
    },
    sunflower: {
        name: 'Sunflower',
        rainTolerance: 'LOW',
        tempMin: 15, tempMax: 35,
        humidityMax: 70,
        windMax: 8,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain causes head rot in sunflower during maturity. Drain fields rapidly.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 70, msg: 'High humidity promotes Alternaria leaf spot and head rot in sunflower.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 8, msg: 'Strong winds may lodge tall sunflower plants. Avoid heavy irrigation in windy weather.', priority: 'MEDIUM' }
        ]
    },
    coconut: {
        name: 'Coconut',
        rainTolerance: 'HIGH',
        tempMin: 15, tempMax: 40,
        humidityMax: 90,
        windMax: 12,
        rules: [
            { condition: 'humidity_high', threshold: 88, msg: 'Prolonged humidity increases bud rot risk in coconut palms. Inspect crown and clear debris.', priority: 'MEDIUM' },
            { condition: 'temp_high', threshold: 39, msg: 'Intense heat increases moisture stress in palms. Maintain basin mulching and drip irrigation.', priority: 'MEDIUM' },
            { condition: 'heavy_rain', msg: 'Ensure proper palm basin drainage during heavy downpours to prevent root wilt.', priority: 'LOW' }
        ]
    },
    turmeric: {
        name: 'Turmeric',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 35,
        humidityMax: 80,
        windMax: 10,
        rules: [
            { condition: 'heavy_rain', msg: 'Standing water causes rhizome rot in turmeric! Clear drainage channels immediately.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 80, msg: 'High humidity raises leaf blotch risk in turmeric. Scout lower leaves closely.', priority: 'MEDIUM' },
            { condition: 'temp_high', threshold: 36, msg: 'Heat stress above 36°C requires mulching and light irrigation to protect rhizomes.', priority: 'MEDIUM' }
        ]
    },
    pepper: {
        name: 'Black Pepper',
        rainTolerance: 'MEDIUM',
        tempMin: 18, tempMax: 35,
        humidityMax: 85,
        windMax: 8,
        rules: [
            { condition: 'heavy_rain', msg: 'Excess rainwater triggers quick wilt (Phytophthora) in pepper vines. Ensure root-zone drainage.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 85, msg: 'High humidity favors slow wilt and pollu beetle in black pepper vines.', priority: 'MEDIUM' }
        ]
    },
    arecanut: {
        name: 'Arecanut',
        rainTolerance: 'MEDIUM',
        tempMin: 15, tempMax: 38,
        humidityMax: 88,
        windMax: 10,
        rules: [
            { condition: 'heavy_rain', msg: 'Heavy rain & high humidity elevate Koleroga (mahali nut rot) risk in arecanut. Inspect bunches.', priority: 'HIGH' },
            { condition: 'humidity_high', threshold: 85, msg: 'High humidity triggers fruit rot in arecanut palms. Ensure canopy ventilation.', priority: 'MEDIUM' },
            { condition: 'wind_high', threshold: 10, msg: 'Strong winds may snap fruiting arecanut bunches.', priority: 'MEDIUM' }
        ]
    },
    pomegranate: {
        name: 'Pomegranate',
        rainTolerance: 'LOW',
        tempMin: 12, tempMax: 38,
        humidityMax: 70,
        windMax: 10,
        rules: [
            { condition: 'humidity_high', threshold: 70, msg: 'High humidity increases bacterial blight (oil spot) risk in pomegranate. Take preventive care.', priority: 'HIGH' },
            { condition: 'heavy_rain', msg: 'Unseasonal rain during fruiting causes fruit cracking and blight in pomegranate.', priority: 'HIGH' },
            { condition: 'temp_high', threshold: 38, msg: 'Severe heat may scorch pomegranate fruits. Maintain uniform drip irrigation.', priority: 'MEDIUM' }
        ]
    }
};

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
        
        // Fetch current + forecast weather via shared weatherService (with Open-Meteo & DB fallback)
        const [curRes, fcRes] = await Promise.all([
            getCurrentWeather(lat, lon),
            getForecastWeather(lat, lon, 8)
        ]);
        let currentWeather = curRes.data;
        let forecastData = fcRes.data || { list: [] };

        if (!currentWeather) {
            currentWeather = { main: { temp: 28, humidity: 60 }, wind: { speed: 3.5 }, weather: [{ main: 'Clear', description: 'clear sky' }], _isSyntheticFallback: true };
            forecastData = { list: [] };
        }

        const temp = currentWeather.main?.temp || 0;
        const humidity = currentWeather.main?.humidity || 0;
        const windSpeed = currentWeather.wind?.speed || 0;
        const isRaining = currentWeather.weather?.some(w => w.main.toLowerCase().includes('rain')) || false;
        
        // Check next 24h forecast for rain
        const next24h = forecastData.list?.slice(0, 8) || [];
        const rainForecast = next24h.some(item => 
            item.weather?.some(w => w.main.toLowerCase().includes('rain'))
        );
        const heavyRainExpected = isRaining || rainForecast;

        // Generate alerts
        let alerts = [];
        
        for (const rule of profile.rules) {
            let triggered = false;
            
            switch(rule.condition) {
                case 'temp_high':
                    triggered = temp >= rule.threshold;
                    break;
                case 'temp_low':
                    triggered = temp <= rule.threshold;
                    break;
                case 'humidity_high':
                    triggered = humidity >= rule.threshold;
                    break;
                case 'wind_high':
                    triggered = windSpeed >= rule.threshold;
                    break;
                case 'heavy_rain':
                    triggered = heavyRainExpected;
                    break;
            }

            if (triggered) {
                alerts.push({
                    message: rule.msg,
                    priority: rule.priority,
                    condition: rule.condition,
                    actions: getActions(rule.priority)
                });
            }
        }

        // General waterlogging alert
        if (heavyRainExpected && profile.rainTolerance !== 'HIGH') {
            const exists = alerts.some(a => a.condition === 'heavy_rain');
            if (!exists) {
                alerts.push({
                    message: `Waterlogging risk! ${profile.name} has ${profile.rainTolerance} rain tolerance. Check field drainage.`,
                    priority: profile.rainTolerance === 'VERY_LOW' ? 'HIGH' : 'MEDIUM',
                    condition: 'waterlogging',
                    actions: getActions(profile.rainTolerance === 'VERY_LOW' ? 'HIGH' : 'MEDIUM')
                });
            }
        }

        // Sort by priority
        const priorityOrder = { HIGH: 0, MEDIUM: 1, LOW: 2 };
        alerts.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

        res.json({
            crop: profile.name,
            location: location || 'Custom Location',
            locationFallback,
            ...(locationWarning ? { locationWarning } : {}),
            weather: {
                temp, humidity, windSpeed,
                isRaining,
                rainForecast,
                description: currentWeather.weather?.[0]?.description || ''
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

router.post('/analyze', optionalFarmerAuth, analyzeCropAlertsHandler);
router.post('/check-instant', optionalFarmerAuth, analyzeCropAlertsHandler);
router.get('/check-instant', optionalFarmerAuth, analyzeCropAlertsHandler);
router.get('/analyze', optionalFarmerAuth, analyzeCropAlertsHandler);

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
        const generatedTwiml = buildSafeSayTwiml(`Krishi Vaani Urgent Crop Alert: ${cleanMessage}`, 300);

        // SMS body uses sanitized, capped, control-character-free message (capped at 160)
        const smsBody = buildSafeSmsBody(cleanMessage, '🌾 KRISHI VAANI: ', 160);

        const isDryRun = process.env.ALERTGUARD_DRY_RUN === 'true' || process.env.NODE_ENV !== 'production';
        let deliveryStatus = 'in_app_delivered';
        let smsStatus = isDryRun ? 'simulated_dry_run' : 'in_app_only';
        let callStatus = isDryRun ? 'simulated_dry_run' : 'in_app_only';

        try {
            await notificationService.recordNotification({
                farmerId: farmer.id,
                title: `🌾 Crop Alert [${validPriority}]`,
                message: cleanMessage,
                type: 'CROP',
                priority: validPriority,
                source: 'ADVISORY'
            });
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

function getActions(priority) {
    switch(priority) {
        case 'HIGH': return ['SMS', 'Voice Call', 'App Notification'];
        case 'MEDIUM': return ['SMS', 'App Notification'];
        case 'LOW': return ['App Notification'];
        default: return ['App Notification'];
    }
}

module.exports = router;
