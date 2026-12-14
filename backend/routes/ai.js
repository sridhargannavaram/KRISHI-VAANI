const express = require('express');
const router = express.Router();
const axios = require('axios');
const rateLimit = require('express-rate-limit');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const { getAgronomicRecommendations, AGRONOMIC_CROP_DATABASE } = require('../services/agronomicEngine');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');

// 20 requests per hour per IP limiter
const aiLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 20,
    message: { success: false, error: 'Too many AI requests from this network. Limit is 20 requests per hour.' },
    standardHeaders: true,
    legacyHeaders: false
});

const ttsLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 60,
    message: { success: false, error: 'Too many audio playback requests. Please wait a moment and try again.' },
    standardHeaders: true,
    legacyHeaders: false
});

// Max input length validation (1000 chars per text parameter)
router.use((req, res, next) => {
    if (req.body && typeof req.body === 'object') {
        for (const [key, value] of Object.entries(req.body)) {
            if (typeof value === 'string' && value.length > 1000) {
                return res.status(400).json({
                    success: false,
                    error: `Input parameter '${key}' exceeds maximum allowed length of 1000 characters.`
                });
            }
        }
    }
    next();
});

// Removed global router.use(aiLimiter) so cached seasonal endpoints do not increment rate limit
router.use(optionalFarmerAuth);

// Use OpenRouter API (supports Gemini and other models)
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

// In-memory cache for AI responses with 2-hour TTL
const aiCache = new Map();
const AI_CACHE_TTL = 2 * 60 * 60 * 1000; // 2 hours

// Chat query cache (1 hour TTL) for fast, identical agricultural query responses
const chatResponseCache = new Map();
const CHAT_CACHE_TTL = 60 * 60 * 1000; // 1 hour

// Weather forecast telemetry cache (15 min TTL) to avoid redundant OpenWeather calls
const forecastTelemetryCache = new Map();
const FORECAST_CACHE_TTL = 15 * 60 * 1000; // 15 mins

// Mandi context cache (15 min TTL) to avoid repeated database queries
const mandiContextCache = new Map();
const MANDI_CACHE_TTL = 15 * 60 * 1000; // 15 mins

// In-flight chat request deduplication (prevents duplicate concurrent submissions)
const inFlightChatRequests = new Map();

function getFromAiCache(key) {
    const cached = aiCache.get(key);
    if (cached && (Date.now() - cached.timestamp) < AI_CACHE_TTL) {
        return cached.data;
    }
    if (cached) aiCache.delete(key);
    return null;
}

function setInAiCache(key, data) {
    if (aiCache.size > 200) {
        const oldestKey = aiCache.keys().next().value;
        if (oldestKey) aiCache.delete(oldestKey);
    }
    aiCache.set(key, { data, timestamp: Date.now() });
}

// Server-side In-memory Map cache for seasonal crop recommendations
// 12-hour TTL keyed by district + month + language
const seasonalServerCache = new Map();
const SEASONAL_CACHE_TTL = 12 * 60 * 60 * 1000; // 12 hours

function getSeasonalCache(key) {
    const cached = seasonalServerCache.get(key);
    if (cached && (Date.now() - cached.timestamp) < SEASONAL_CACHE_TTL) {
        return cached.data;
    }
    if (cached) seasonalServerCache.delete(key);
    return null;
}

function setSeasonalCache(key, data) {
    if (seasonalServerCache.size > 500) {
        const oldestKey = seasonalServerCache.keys().next().value;
        if (oldestKey) seasonalServerCache.delete(oldestKey);
    }
    seasonalServerCache.set(key, { data, timestamp: Date.now() });
}

// Strip any reasoning text ("Here's a thinking process", numbered analysis steps, <think> tags)
function stripReasoningText(rawText) {
    if (!rawText || typeof rawText !== 'string') return '';

    // 1. Strip <think> tags
    let text = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

    // 2. Strip "Here's a thinking process...", "Here is an analysis...", etc.
    text = text.replace(/^(?:Here['']?s|Here is) (?:a |the )?(?:thinking process|thought process|reasoning|analysis|step-by-step analysis)[\s\S]*?\n(?=[\uD83C\uDF3E\uD83C\uDF3D\uD83C\uDF3F]|\d+\.|\*\*Recommended|\*\*1\.|\n)/i, '').trim();

    // 3. Strip standalone "Thinking Process:", "Thought Process:", "Analysis:", "Internal Reasoning:"
    text = text.replace(/^(?:Thinking Process|Thought Process|Reasoning|Internal Analysis|Analysis):?[\s\S]*?\n(?=[\uD83C\uDF3E\uD83C\uDF3D\uD83C\uDF3F]|\d+\.|\*\*Recommended|\*\*1\.|\n)/i, '').trim();

    // 4. If there is a "Recommended Crops" or crop emoji section, strip any preceding reasoning/analysis steps
    const recIndex = text.search(/(?:[\uD83C\uDF3E\uD83C\uDF3D\uD83C\uDF3F]|\*\*Recommended Crops|Recommended Crops|Recommended Seasonal Crops)/i);
    if (recIndex > 0) {
        const preamble = text.slice(0, recIndex).toLowerCase();
        if (preamble.includes('think') || preamble.includes('analyz') || preamble.includes('step') || preamble.includes('reason') || preamble.includes('consider') || preamble.includes('here')) {
            text = text.slice(recIndex).trim();
        }
    } else {
        // Strip numbered analysis steps before the answer (e.g., "1. Analyze...", "2. Consider...")
        text = text.replace(/^(?:\d+[\.\)]\s*(?:Analyze|Consider|Determine|Evaluate|Understand|Assess|Check|Review)[\s\S]*?\n)+/i, '').trim();
    }

    return text;
}

// Normalize regional Indian-script crop inputs so LLMs & Mandi DB always identify the exact crop
const REGIONAL_CROP_MAP = {
    'పత్తి': 'Cotton', 'ప్రత్తి': 'Cotton', 'ಹತ್ತಿ': 'Cotton', 'कपास': 'Cotton', 'பருத்தி': 'Cotton', 'പരുത്തി': 'Cotton',
    'వరి': 'Paddy', 'వడ్లు': 'Paddy', 'ಭತ್ತ': 'Paddy', 'ಬತ್ತ': 'Paddy', 'धान': 'Paddy', 'நெல்': 'Paddy', 'നെല്ല്': 'Paddy',
    'టమాటా': 'Tomato', 'టొమాటో': 'Tomato', 'ಟೊಮ್ಯಾಟೊ': 'Tomato', 'ಟೊಮೆಟೊ': 'Tomato', 'टमाटर': 'Tomato', 'தக்காளி': 'Tomato', 'തക്കാളി': 'Tomato',
    'ఉల్లి': 'Onion', 'ఉల్లిపాయ': 'Onion', 'ಈರುಳ್ಳಿ': 'Onion', 'प्याज': 'Onion', 'வெங்காயம்': 'Onion', 'ഉള്ളി': 'Onion',
    'మిర్చి': 'Green Chilli', 'మెరప': 'Green Chilli', 'ಮೆಣಸಿನಕಾಯಿ': 'Green Chilli', 'मिर्च': 'Green Chilli', 'மிளகாய்': 'Green Chilli', 'മുളക്': 'Green Chilli',
    'రాగి': 'Ragi', 'రాగులు': 'Ragi', 'ರಾಗಿ': 'Ragi', 'रागी': 'Ragi', 'கேழ்வரகு': 'Ragi', 'റാഗി': 'Ragi',
    'కంది': 'Red Gram', 'కందులు': 'Red Gram', 'ತೊಗರಿ': 'Red Gram', 'अरहर': 'Red Gram', 'तुअर': 'Red Gram', 'துவரை': 'Red Gram',
    'వేరుశనగ': 'Groundnut', 'వేరుశెనగ': 'Groundnut', 'ಶೇಂಗಾ': 'Groundnut', 'ಕಡಲೆಕಾಯಿ': 'Groundnut', 'मूंगफली': 'Groundnut', 'நிலக்கடலை': 'Groundnut',
    'మొక్కజొన్న': 'Maize', 'ಜೋಳ': 'Maize', 'ಮೆಕ್ಕೆಜೋಳ': 'Maize', 'मक्का': 'Maize', 'சோளம்': 'Maize', 'ചോളം': 'Maize',
    'గోధుమ': 'Wheat', 'ಗೋಧಿ': 'Wheat', 'गेहूं': 'Wheat', 'கோதுமை': 'Wheat', 'ഗോതമ്പ്': 'Wheat',
    'చెరకు': 'Sugarcane', 'ಕಬ್ಬು': 'Sugarcane', 'गन्ना': 'Sugarcane', 'கரும்பு': 'Sugarcane', 'കരിമ്പ്': 'Sugarcane',
    'బంగాళాదుంప': 'Potato', 'ಆಲೂಗಡ್ಡೆ': 'Potato', 'आलू': 'Potato', 'உருளைக்கிழங்கு': 'Potato', 'ഉരുളക്കിഴങ്ങ്': 'Potato',
    'అరటి': 'Banana', 'ಬಾಳೆ': 'Banana', 'केला': 'Banana', 'வாழை': 'Banana', 'വാഴ': 'Banana'
};

function normalizeRegionalCropName(rawCrop) {
    const raw = (rawCrop || '').trim().replace(/[.\s]+$/g, '');
    if (!raw) return { display: 'General farming', canonical: 'General farming' };
    if (REGIONAL_CROP_MAP[raw]) {
        return { display: raw, canonical: REGIONAL_CROP_MAP[raw] };
    }
    for (const [k, v] of Object.entries(REGIONAL_CROP_MAP)) {
        if (raw.includes(k)) return { display: raw, canonical: v };
    }
    return { display: raw, canonical: raw };
}

// Reject garbled mixed-script outputs or leaked translator/meta commentary
function isCleanRegionalOutput(text, lang) {
    if (!text || typeof text !== 'string' || text.trim().length < 40) return false;
    const trimmed = text.trim();
    if (/\b(?:can['']?t write in|need to rephrase|assuming this is meant|missing context|unable to write|likely ['"]?\w+['"]?)\b/i.test(trimmed)) {
        return false;
    }
    // Reject accidental Arabic, Cyrillic, or CJK token leakage
    if (/[\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF]/.test(trimmed)) {
        return false;
    }
    const scriptRanges = {
        te: /[\u0C00-\u0C7F]/g,
        kn: /[\u0C80-\u0CFF]/g,
        ta: /[\u0B80-\u0BFF]/g,
        ml: /[\u0D00-\u0D7F]/g,
        hi: /[\u0900-\u097F]/g
    };
    if (lang && scriptRanges[lang]) {
        const nativeMatches = trimmed.match(scriptRanges[lang]) || [];
        if (nativeMatches.length < 25) return false;
        const asciiWords = trimmed.match(/[A-Za-z]{4,}/g) || [];
        // Reject outputs that fall back mostly into English sentences
        if (asciiWords.length > 18 && asciiWords.length > nativeMatches.length * 0.25) {
            return false;
        }
    }
    return true;
}

async function callAI(prompt, lang, preferredModel = null) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) return null;

    const langName = lang === 'kn' ? 'Kannada' : lang === 'ta' ? 'Tamil' : lang === 'te' ? 'Telugu' : lang === 'ml' ? 'Malayalam' : lang === 'hi' ? 'Hindi' : 'English';
    const langInstruction = lang && lang !== 'en'
        ? `CRITICAL: Respond 100% in ${langName} (${lang}) native script. Never output English sentences, translator apologies, or foreign scripts.`
        : '';

    const fullPrompt = langInstruction ? `${langInstruction}\n\n${prompt}` : prompt;

    // Live OpenRouter free multilingual instruction-following models (avoid slow VL/reasoning loops)
    const defaultModels = [
        'google/gemma-4-31b-it:free',
        'google/gemma-4-26b-a4b-it:free',
        'openrouter/free'
    ];

    const modelsToTry = preferredModel 
        ? [preferredModel, ...defaultModels.filter(m => m !== preferredModel)]
        : defaultModels;

    const startTime = Date.now();
    for (const model of modelsToTry) {
        if ((Date.now() - startTime) > 14000) break;
        try {
            const response = await axios.post(OPENROUTER_URL, {
                model,
                messages: [{ role: 'user', content: fullPrompt }],
                max_tokens: 1400,
                temperature: 0.3,
                reasoning: { max_tokens: 0 }
            }, {
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                    'HTTP-Referer': 'https://krishi-vaani-iota.vercel.app',
                    'X-Title': 'Krishi Vaani'
                },
                timeout: 7000
            });

            const content = response.data?.choices?.[0]?.message?.content;
            if (content && content.trim()) {
                const cleaned = stripReasoningText(content);
                if (isCleanRegionalOutput(cleaned, lang)) {
                    return cleaned;
                }
                console.warn(`AI model ${model} rejected by language/quality guard for lang=${lang}`);
            }
        } catch (err) {
            console.warn(`AI model ${model} failed:`, err.response?.status || err.message);
            // Try next model
        }
    }
    return null;
}

// Helper 1: Fetch 5-day weather forecast from OpenWeather API (with 15m in-memory cache)
async function fetchWeatherForecast(lat, lon) {
    if (!lat || !lon) return null;
    const cacheKey = `${parseFloat(lat).toFixed(2)}:${parseFloat(lon).toFixed(2)}`;
    const cached = forecastTelemetryCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp) < FORECAST_CACHE_TTL) {
        return cached.data;
    }

    const apiKey = process.env.OPENWEATHER_API_KEY;
    if (!apiKey) return null;

    try {
        const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${lat}&lon=${lon}&units=metric&appid=${apiKey}`;
        const response = await axios.get(url, { timeout: 6000 });
        const list = response.data?.list || [];

        if (list.length > 0) {
            const next48Hours = list.slice(0, 16);
            let totalRain = 0;
            let minTemp = 999;
            let maxTemp = -999;
            let rainIntervals = 0;
            let avgHumidity = 0;
            const conditions = new Set();

            next48Hours.forEach(item => {
                const t = item.main?.temp;
                if (t != null) {
                    if (t < minTemp) minTemp = t;
                    if (t > maxTemp) maxTemp = t;
                }
                if (item.main?.humidity) {
                    avgHumidity += item.main.humidity;
                }
                const r = item.rain?.['3h'] || 0;
                totalRain += r;
                if (r > 0 || (item.weather?.[0]?.main || '').toLowerCase().includes('rain')) {
                    rainIntervals++;
                }
                if (item.weather?.[0]?.description) {
                    conditions.add(item.weather[0].description);
                }
            });

            avgHumidity = Math.round(avgHumidity / next48Hours.length);

            const result = {
                available: true,
                tempRange: `${Math.round(minTemp)}°C - ${Math.round(maxTemp)}°C`,
                avgHumidityNext48h: `${avgHumidity}%`,
                forecastConditions: Array.from(conditions).slice(0, 3).join(', '),
                expectedRainfallMm: Math.round(totalRain * 10) / 10,
                rainLikelihood: rainIntervals > 0 
                    ? (rainIntervals >= 4 ? 'High probability of significant rainfall in next 24-48 hours' : 'Possibility of scattered/light showers in next 24-48 hours') 
                    : 'Clear to partly cloudy, no significant rain predicted in next 48 hours'
            };

            forecastTelemetryCache.set(cacheKey, { data: result, timestamp: Date.now() });
            return result;
        }
    } catch (err) {
        console.warn('⚠️ Weather forecast fetch in AI advisory:', err.message);
    }
    return null;
}

// Helper 2: Query Mandi API / PostgreSQL Database for crop price information (with 15m in-memory cache)
async function fetchMandiCropContext(cropName, state = '', district = '') {
    try {
        const cleanCrop = (cropName || '').trim();
        if (!cleanCrop) return { available: false, message: 'Crop name not specified' };

        const cacheKey = `${cleanCrop.toLowerCase()}_${(state || '').toLowerCase()}_${(district || '').toLowerCase()}`;
        const cached = mandiContextCache.get(cacheKey);
        if (cached && (Date.now() - cached.timestamp) < MANDI_CACHE_TTL) {
            return cached.data;
        }

        let sql = `
            SELECT market, district, state, commodity, variety, min_price, max_price, modal_price, arrival_date
            FROM market_prices
            WHERE LOWER(commodity) LIKE LOWER($1) OR LOWER(commodity) = LOWER($2)
        `;
        const params = [`%${cleanCrop}%`, cleanCrop];
        let pIdx = 3;

        if (state) {
            sql += ` AND (LOWER(state) = LOWER($${pIdx}) OR LOWER(state) LIKE LOWER($${pIdx + 1}))`;
            params.push(state, `%${state}%`);
            pIdx += 2;
        }

        sql += ` ORDER BY arrival_date DESC, modal_price DESC LIMIT 6`;

        let res = await query(sql, params);

        // If no results in state, query pan-India arrivals
        if ((!res.rows || res.rows.length === 0) && state) {
            res = await query(`
                SELECT market, district, state, commodity, variety, min_price, max_price, modal_price, arrival_date
                FROM market_prices
                WHERE LOWER(commodity) LIKE LOWER($1) OR LOWER(commodity) = LOWER($2)
                ORDER BY arrival_date DESC, modal_price DESC LIMIT 6
            `, [`%${cleanCrop}%`, cleanCrop]);
        }

        if (res.rows && res.rows.length > 0) {
            const validPrices = res.rows.map(r => parseFloat(r.modal_price) || 0).filter(p => p > 0);
            const avgModal = validPrices.length > 0 ? Math.round(validPrices.reduce((a, b) => a + b, 0) / validPrices.length) : null;
            const minPrices = res.rows.map(r => parseFloat(r.min_price) || 0).filter(p => p > 0);
            const maxPrices = res.rows.map(r => parseFloat(r.max_price) || 0).filter(p => p > 0);
            const minPrice = minPrices.length > 0 ? Math.min(...minPrices) : null;
            const maxPrice = maxPrices.length > 0 ? Math.max(...maxPrices) : null;

            const marketSnippets = res.rows.slice(0, 3).map(r => `${r.market} (${r.district || r.state}): ₹${r.modal_price}/Qtl [${r.variety || 'Standard'}]`).join(' | ');

            const result = {
                available: true,
                commodityMatched: res.rows[0].commodity,
                avgModalPrice: avgModal ? `₹${avgModal} / Quintal` : 'Price on request',
                priceRange: minPrice && maxPrice ? `₹${minPrice} - ₹${maxPrice} / Quintal` : (avgModal ? `₹${avgModal} / Quintal` : 'Variable'),
                sampleMandiPrices: marketSnippets,
                latestArrivalDate: res.rows[0].arrival_date,
                recordsCount: res.rows.length
            };

            mandiContextCache.set(cacheKey, { data: result, timestamp: Date.now() });
            return result;
        }
    } catch (err) {
        console.warn('⚠️ Mandi context fetch in AI advisory:', err.message);
    }
    return {
        available: false,
        message: 'No specific mandi price record found for this commodity in recent state arrivals. Market rates may vary locally.'
    };
}

// Helper 3: Current Indian Agricultural Season
function getAgriSeasonContext() {
    const monthIndex = new Date().getMonth();
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const currentMonth = monthNames[monthIndex];

    if (monthIndex >= 5 && monthIndex <= 9) { // June - Oct
        return {
            seasonName: 'Kharif Season (Monsoon Cropping Period)',
            currentMonth: currentMonth,
            climateType: 'Warm, humid conditions with southwest monsoon rains',
            suitableCropTypes: 'Paddy, Ragi / Finger Millet, Maize, Jowar, Bajra, Soybean, Groundnut, Cotton, Pulses (Tur/Arhar, Urad, Moong), Vegetables',
            managementFocus: 'Drainage management, timely weeding, monsoon pest/fungal disease monitoring, split nitrogen application'
        };
    } else if (monthIndex >= 10 || monthIndex <= 2) { // Nov - March
        return {
            seasonName: 'Rabi Season (Winter Cropping Period)',
            currentMonth: currentMonth,
            climateType: 'Moderate to cool temperatures with low relative humidity',
            suitableCropTypes: 'Wheat, Barley, Bengal Gram / Chana, Mustard, Peas, Sunflower, Winter Vegetables, Potato',
            managementFocus: 'Irrigation scheduling, frost protection if applicable, aphid/powdery mildew management'
        };
    } else { // April - May
        return {
            seasonName: 'Zaid Season (Summer Cropping Period)',
            currentMonth: currentMonth,
            climateType: 'Hot, dry conditions with high evapotranspiration',
            suitableCropTypes: 'Watermelon, Muskmelon, Cucumber, Summer Moong, Okra, Fodder crops',
            managementFocus: 'Mulching, drip/micro-irrigation, heat stress mitigation, pest scouting (whiteflies/mites)'
        };
    }
}

// Helper 4: Regional Soil, Water & Environmental Context
function getSoilWaterEnvironmentalContext(state, district) {
    const locCombined = `${district || ''} ${state || ''}`.toLowerCase();
    let regionalZone = 'Peninsular Indian Agricultural Agro-Climatic Zone';
    let typicalSoil = 'Red sandy loam, red loamy, medium black, or mixed alluvial soils depending on exact micro-watershed.';

    if (locCombined.includes('karnataka') || locCombined.includes('bengaluru') || locCombined.includes('mysuru') || locCombined.includes('mandya') || locCombined.includes('kolar') || locCombined.includes('tumakuru')) {
        regionalZone = 'Southern Dry / Eastern Transitional Agro-Climatic Zone of Karnataka';
        typicalSoil = 'Red sandy loams to red clay loams (Alfisols/Inceptisols), slightly acidic to neutral pH (6.0 - 7.2), moderate organic carbon, well-drained.';
    } else if (locCombined.includes('tamil nadu') || locCombined.includes('coimbatore') || locCombined.includes('salem') || locCombined.includes('thanjavur') || locCombined.includes('madurai')) {
        regionalZone = 'Southern Plateau and Cauvery Delta / Coastal Agro-Climatic Zone';
        typicalSoil = 'Red soils, black clay loams, and riverine alluvium with neutral to mildly alkaline pH (6.5 - 8.0).';
    } else if (locCombined.includes('andhra') || locCombined.includes('telangana') || locCombined.includes('guntur') || locCombined.includes('kurnool') || locCombined.includes('warangal')) {
        regionalZone = 'Southern Semi-Arid Deccan Plateau Agro-Climatic Zone';
        typicalSoil = 'Red chalka soils, medium to deep black cotton soils (Vertisols), neutral to calcareous.';
    } else if (locCombined.includes('maharashtra') || locCombined.includes('pune') || locCombined.includes('nashik') || locCombined.includes('nagpur') || locCombined.includes('aurangabad')) {
        regionalZone = 'Western Plateau and Hills / Vidarbha Agro-Climatic Zone';
        typicalSoil = 'Deep black cotton soil (Vertisols), high water holding capacity, cracking clay texture.';
    } else if (locCombined.includes('kerala') || locCombined.includes('palakkad') || locCombined.includes('wayanad')) {
        regionalZone = 'Humid Tropical Western Ghats & Coastal Plain';
        typicalSoil = 'Laterite and coastal alluvium, acidic pH (5.0 - 6.5), high organic matter.';
    }

    return {
        regionalZone: regionalZone,
        typicalRegionalSoil: typicalSoil,
        fieldSoilTestAvailability: 'UNAVAILABLE: Specific field-level laboratory Soil Health Card data (exact N-P-K in kg/ha, exact pH, EC, organic carbon %) is not available for this plot. Advise standard crop soil requirements and recommend farmer get a Soil Health Card lab test.',
        waterSourceQualityAvailability: 'UNAVAILABLE: Specific farm-level water test data (borewell TDS, salinity, EC, groundwater depth) is not available. Advise standard irrigation practices based on weather & forecast rain.'
    };
}

// Main AI advisory endpoint (Crop Advisor)
router.post('/', aiLimiter, requireFarmerAuth, async (req, res) => {
    try {
        const { weatherData, cropInfo, message, location, language, lat, lon, city, district, state } = req.body;
        const locName = location || [city, district, state].filter(Boolean).join(', ') || 'India';
        const { display: cropDisplay, canonical: canonicalCrop } = normalizeRegionalCropName(cropInfo);
        const cropName = cropDisplay;
        const promptCropLabel = canonicalCrop.toLowerCase() !== cropDisplay.toLowerCase()
            ? `${cropDisplay} (${canonicalCrop})`
            : cropDisplay;
        const todayKey = new Date().toISOString().split('T')[0];
        const cacheKey = `advice_v2_${canonicalCrop.toLowerCase()}_${locName.toLowerCase().trim()}_${language || 'en'}_${todayKey}`;

        const cachedAdvice = getFromAiCache(cacheKey);
        if (cachedAdvice) {
            return res.json({ advice: cachedAdvice, _cached: true });
        }

        const langMap = { 'en': 'English', 'kn': 'Kannada', 'ta': 'Tamil', 'te': 'Telugu', 'ml': 'Malayalam', 'hi': 'Hindi' };
        const targetLang = langMap[language] || 'English';

        // Extract GPS coordinates
        const latitude = lat || weatherData?.coord?.lat;
        const longitude = lon || weatherData?.coord?.lon;
        const coordsStr = latitude && longitude ? `${parseFloat(latitude).toFixed(4)}°N, ${parseFloat(longitude).toFixed(4)}°E` : 'GPS Verified Location';

        // Current weather metrics
        const temp = weatherData?.main?.temp != null ? Math.round(weatherData.main.temp) : 'unknown';
        const feelsLike = weatherData?.main?.feels_like != null ? Math.round(weatherData.main.feels_like) : temp;
        const humidity = weatherData?.main?.humidity != null ? weatherData.main.humidity : 'unknown';
        const weatherDesc = weatherData?.weather?.[0]?.description || 'unknown';
        const windSpeed = weatherData?.wind?.speed != null ? weatherData.wind.speed : 'unknown';
        const pressure = weatherData?.main?.pressure || 'unknown';

        // Collect all telemetry in parallel: OpenWeather Forecast, Mandi API, Season, Soil/Water context
        const [forecastInfo, mandiInfo] = await Promise.all([
            fetchWeatherForecast(latitude, longitude),
            fetchMandiCropContext(canonicalCrop, state, district)
        ]);

        const seasonInfo = getAgriSeasonContext();
        const soilEnv = getSoilWaterEnvironmentalContext(state, district);

        const langReportHeaders = {
            en: {
                crop: 'Crop',
                location: 'Location',
                weather: 'Weather',
                humidity: 'Humidity',
                suitability: 'Crop Suitability',
                soilWater: 'Soil & Water',
                weatherImpact: 'Weather Impact',
                actions: 'What to Do Now',
                risks: 'Risks to Watch',
                market: 'Market Information'
            },
            kn: {
                crop: 'ಬೆಳೆ',
                location: 'ಸ್ಥಳ',
                weather: 'ಹವಾಮಾನ',
                humidity: 'ತೇವಾಂಶ',
                suitability: 'ಬೆಳೆಯ ಸೂಕ್ತತೆ',
                soilWater: 'ಮಣ್ಣು ಮತ್ತು ನೀರು',
                weatherImpact: 'ಹವಾಮಾನ ಪರಿಣಾಮ',
                actions: 'ಈಗ ಮಾಡಬೇಕಾದ ಕೆಲಸಗಳು',
                risks: 'ಎಚ್ಚರಿಕೆ ವಹಿಸಬೇಕಾದ ಅಪಾಯಗಳು',
                market: 'ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ'
            },
            te: {
                crop: 'పంట',
                location: 'ప్రాంతం',
                weather: 'వాతావరణం',
                humidity: 'తేమ',
                suitability: 'పంట అనుకూలత',
                soilWater: 'నేల మరియు నీరు',
                weatherImpact: 'వాతావరణ ప్రభావం',
                actions: 'ఇప్పుడు చేయవలసిన పనులు',
                risks: 'గమనించవలసిన సమస్యలు',
                market: 'మార్కెట్ సమాచారం'
            },
            ta: {
                crop: 'பயிர்',
                location: 'இடம்',
                weather: 'வானிலை',
                humidity: 'ஈரப்பதம்',
                suitability: 'பயிர் பொருத்தம்',
                soilWater: 'மண் மற்றும் நீர்',
                weatherImpact: 'வானிலை தாக்கம்',
                actions: 'இப்போது செய்ய வேண்டியவை',
                risks: 'கவனிக்க வேண்டிய பாதிப்புகள்',
                market: 'சந்தை நிலவரம்'
            },
            ml: {
                crop: 'വിള',
                location: 'സ്ഥലം',
                weather: 'കാലാവസ്ഥ',
                humidity: 'ഈർപ്പം',
                suitability: 'കൃഷി അനുയോജ്യത',
                soilWater: 'മണ്ണും ജലവും',
                weatherImpact: 'കാലാവസ്ഥ സ്വാധീനം',
                actions: 'ഇപ്പോൾ ചെയ്യേണ്ട കാര്യങ്ങൾ',
                risks: 'ശ്രദ്ധിക്കേണ്ട രോഗങ്ങളും കീടങ്ങളും',
                market: 'വിപണി വിവരം'
            },
            hi: {
                crop: 'फसल',
                location: 'स्थान',
                weather: 'मौसम',
                humidity: 'नमी',
                suitability: 'फसल की उपयुक्तता',
                soilWater: 'मिट्टी और जल प्रबंधन',
                weatherImpact: 'मौसम का प्रभाव',
                actions: 'अभी क्या करें',
                risks: 'संभावित खतरे',
                market: 'मंडी और बाजार जानकारी'
            }
        };

        const rh = langReportHeaders[language] || langReportHeaders['en'];

        const prompt = `You are a Senior Agricultural Extension Officer writing a concise, practical, human-like field advisory report for a farmer.

FIELD DATA:
- Crop: ${promptCropLabel}
- Location: ${locName} (${coordsStr})
- Agro-Climatic Zone: ${soilEnv.regionalZone}
- Current Weather: ${temp}°C, Humidity ${humidity}%, Wind ${windSpeed} m/s, Sky: ${weatherDesc}
- Forecast (48h): Temperature ${forecastInfo ? forecastInfo.tempRange : 'stable'}, Rainfall: ${forecastInfo ? `${forecastInfo.expectedRainfallMm} mm (${forecastInfo.rainLikelihood})` : 'Data not available'}
- Season: ${seasonInfo.seasonName} (${seasonInfo.currentMonth})
- Mandi API Data: ${mandiInfo.available ? `Modal Price: ${mandiInfo.avgModalPrice}, Range: ${mandiInfo.priceRange}` : 'Unavailable for recent state arrivals'}
- Field-level Soil/Water Lab Tests: Unavailable

ADVISORY FORMAT:
Write a clean, practical advisory in ${targetLang} following this exact plain-text structure (keep all headings verbatim):

${rh.crop}: ${cropName}
${rh.location}: ${locName}
${rh.weather}: ${temp}°C | ${rh.humidity}: ${humidity}%

${rh.suitability}
[1-2 clear sentences in ${targetLang} assessing suitability for ${promptCropLabel} given location, season, and weather.]

${rh.soilWater}
[1-2 clear sentences in ${targetLang}: explain that field lab soil/water test data is unavailable and recommend a Soil Health Card test from local KVK/Agriculture Officer before choosing fertilizer doses.]

${rh.weatherImpact}
[1-2 clear sentences in ${targetLang}: explain how ${temp}°C, ${humidity}% humidity, and 48h forecast affect ${promptCropLabel}.]

${rh.actions}
1. [First practical action in ${targetLang}]
2. [Second practical action in ${targetLang}]
3. [Third practical action in ${targetLang}]
4. [Recommendation in ${targetLang} to confirm chemical/pesticide doses with local KVK or Agriculture Officer]

${rh.risks}
- [Key pest, disease, or weather risk to monitor in ${targetLang}]
- [Secondary risk precaution in ${targetLang}]

${rh.market}
[Write 1-2 clear sentences in ${targetLang}: ${mandiInfo.available ? `mention modal price ${mandiInfo.avgModalPrice} (${mandiInfo.priceRange}) and 1 grading tip` : 'note that recent mandi arrival rates are currently unavailable for this state and suggest checking the Marketplace tab + proper grading'}.]

STRICT QUALITY RULES:
1. Write EVERY sentence strictly in ${targetLang} native script cleanly and naturally — NEVER include English helper notes, apologies, parenthetical translations of thoughts, Spanish/Arabic/French words, or phrases like "missing context" / "need to rephrase".
2. NO RAW MARKDOWN SYMBOLS (#, ##, **, *, ---) and NO EMOJIS.
3. Start directly with "${rh.crop}: ${cropName}". Complete every section cleanly through "${rh.market}".`;

        let adviceText = await callAI(prompt, language);
        
        if (!adviceText) {
            adviceText = generateOfflineFallback(weatherData, cropInfo, language, locName);
        }

        if (adviceText) {
            setInAiCache(cacheKey, adviceText);
        }

        if (req.farmerId) {
            Farmer.logActivity(req.farmerId, 'AI_ADVISORY', { 
                query: (message || '').substring(0, 100), 
                crop: cropInfo 
            }).catch(() => {});
        }

        res.json({ advice: adviceText });
    } catch (error) {
        console.error('AI Advisory Error:', error);
        res.status(500).json({ error: 'Failed to generate AI advice.' });
    }
});

// Category Normalizer (Task 14B)
function normalizeCategory(value) {
    if (!value || typeof value !== 'string') return 'other';
    const s = value.toLowerCase().trim().replace(/[-_]+/g, ' ');
    if (/\b(cereal|cereals|grain|grains)\b/.test(s)) return 'cereals';
    if (/\b(pulse|pulses|legume|legumes|dal|lentil|lentils)\b/.test(s)) return 'pulses';
    if (/\b(vegetable|vegetables|veggie|veggies)\b/.test(s)) return 'vegetables';
    if (/\b(fruit|fruits|orchard)\b/.test(s)) return 'fruits';
    if (/\b(oilseed|oilseeds|oil\s*seed|oil\s*seeds)\b/.test(s)) return 'oilseeds';
    if (/\b(fodder|fodders|forage|forages|pasture|silage)\b/.test(s)) return 'fodder';
    return 'other';
}

// Built-in seasonal crop fallback for Kharif, Rabi, and Zaid seasons (Item 4)
function getBuiltinSeasonalFallback(monthNum = new Date().getMonth(), state = '', district = '', lang = 'en') {
    // Kharif: Jun (5) - Oct (9)
    // Rabi: Oct (9) - Mar (2)
    // Zaid: Mar (2) - Jun (5)
    let seasonKey = 'rabi';
    if (monthNum >= 5 && monthNum <= 8) { // Jun - Sep
        seasonKey = 'kharif';
    } else if (monthNum >= 2 && monthNum <= 4) { // Mar - May
        seasonKey = 'zaid';
    } else { // Oct - Feb
        seasonKey = 'rabi';
    }

    const loc = [district, state].filter(Boolean).join(', ') || 'India';

    const fallbackData = {
        kharif: {
            summary: `Recommended Kharif season crops for ${loc} with favorable monsoon moisture and warm temperatures.`,
            crops: [
                { id: "fallback-paddy", name: "Paddy (Rice)", category: "cereals", sowingWindow: "Jun - Jul", reason: "Thrives in abundant monsoon water and high humidity." },
                { id: "fallback-maize", name: "Maize", category: "cereals", sowingWindow: "Jun - Jul", reason: "Fast-growing cereal with high regional market demand." },
                { id: "fallback-ragi", name: "Finger Millet (Ragi)", category: "cereals", sowingWindow: "Jun - Jul", reason: "Nutritious drought-hardy millets suited for rainfed red soils." },
                { id: "fallback-tur", name: "Tur / Arhar (Pigeon Pea)", category: "pulses", sowingWindow: "Jun - Jul", reason: "Deep-rooted drought-resilient pulse that enriches soil nitrogen." },
                { id: "fallback-moong", name: "Green Gram (Moong)", category: "pulses", sowingWindow: "Jun - Jul", reason: "Short duration 60-70 day pulse suitable for early Kharif." },
                { id: "fallback-urad", name: "Black Gram (Urad)", category: "pulses", sowingWindow: "Jun - Jul", reason: "Excellent pulse for well-drained loamy soils with high protein yield." },
                { id: "fallback-okra", name: "Okra (Bhindi)", category: "vegetables", sowingWindow: "Jun - Aug", reason: "High yielding vegetable with steady local market price." },
                { id: "fallback-brinjal", name: "Brinjal (Eggplant)", category: "vegetables", sowingWindow: "Jun - Jul", reason: "Versatile solanaceous crop with prolonged harvesting period." },
                { id: "fallback-papaya", name: "Papaya", category: "fruits", sowingWindow: "Jun - Aug", reason: "Quick yielding tropical fruit with continuous domestic cash returns." },
                { id: "fallback-banana", name: "Banana", category: "fruits", sowingWindow: "Jun - Jul", reason: "Heavy yielding commercial fruit thriving in warm humid monsoon." },
                { id: "fallback-groundnut", name: "Groundnut", category: "oilseeds", sowingWindow: "Jun - Jul", reason: "Flourishes in sandy loam soils during monsoon." },
                { id: "fallback-soybean", name: "Soybean", category: "oilseeds", sowingWindow: "Jun - Jul", reason: "High oil content crop suitable for warm humid weather." },
                { id: "fallback-sorghum", name: "Fodder Sorghum", category: "fodder", sowingWindow: "Jun - Jul", reason: "Fast green biomass generation for cattle nutrition." },
                { id: "fallback-fodder-cowpea", name: "Fodder Cowpea", category: "fodder", sowingWindow: "Jun - Jul", reason: "Protein-rich leguminous green forage for livestock." }
            ]
        },
        rabi: {
            summary: `Recommended Rabi season crops for ${loc} suited for cooling temperatures and residual soil moisture.`,
            crops: [
                { id: "fallback-wheat", name: "Wheat", category: "cereals", sowingWindow: "Oct - Nov", reason: "Ideal for mild winter temperatures and cool vegetative stage." },
                { id: "fallback-barley", name: "Barley (Jau)", category: "cereals", sowingWindow: "Oct - Nov", reason: "Hardy cereal requiring minimal water and tolerant to saline soils." },
                { id: "fallback-chana", name: "Bengal Gram (Chickpea / Chana)", category: "pulses", sowingWindow: "Oct - Nov", reason: "Deep rooting pulse well-adapted to post-monsoon moisture." },
                { id: "fallback-horsegram", name: "Horse Gram (Kulthi)", category: "pulses", sowingWindow: "Oct - Nov", reason: "Extremely hardy post-paddy pulse for southern and central regions." },
                { id: "fallback-lentil", name: "Lentil (Masur)", category: "pulses", sowingWindow: "Oct - Nov", reason: "Cold-tolerant pulse crop that enriches soil nitrogen in winter." },
                { id: "fallback-potato", name: "Potato", category: "vegetables", sowingWindow: "Oct - Nov", reason: "Tubers develop well under sunny days and cool nights." },
                { id: "fallback-tomato", name: "Tomato", category: "vegetables", sowingWindow: "Oct - Dec", reason: "High value winter vegetable crop with strong APMC returns." },
                { id: "fallback-carrot", name: "Carrot", category: "vegetables", sowingWindow: "Oct - Nov", reason: "Root vegetable thriving in cool weather and loose fertile soils." },
                { id: "fallback-guava", name: "Guava (Amrood)", category: "fruits", sowingWindow: "Oct - Dec", reason: "Winter flush produces crisp, sweet fruit with high APMC demand." },
                { id: "fallback-pomegranate", name: "Pomegranate (Anar)", category: "fruits", sowingWindow: "Oct - Nov", reason: "Thrives in dry sunny days and cool nights, yielding premium fruit." },
                { id: "fallback-mustard", name: "Mustard", category: "oilseeds", sowingWindow: "Oct - Nov", reason: "Major Rabi oilseed requiring cool climate and low irrigation." },
                { id: "fallback-sunflower", name: "Sunflower", category: "oilseeds", sowingWindow: "Oct - Nov", reason: "Photo-insensitive oilseed crop with drought tolerance." },
                { id: "fallback-safflower", name: "Safflower (Kusum)", category: "oilseeds", sowingWindow: "Oct - Nov", reason: "Deep-rooted oilseed extracting subsoil moisture in post-monsoon fields." },
                { id: "fallback-oat", name: "Fodder Oat", category: "fodder", sowingWindow: "Oct - Nov", reason: "Nutritious multi-cut green fodder for dairy cattle in winter." },
                { id: "fallback-berseem", name: "Berseem (Egyptian Clover)", category: "fodder", sowingWindow: "Oct - Nov", reason: "High protein palatable green forage for milk-yielding animals." }
            ]
        },
        zaid: {
            summary: `Recommended Zaid / Summer season crops for ${loc} suited for warm weather with assured irrigation.`,
            crops: [
                { id: "fallback-summer-maize", name: "Summer Maize", category: "cereals", sowingWindow: "Feb - Mar", reason: "High biomass yield under warm sunny days with controlled irrigation." },
                { id: "fallback-summer-bajra", name: "Pearl Millet (Bajra)", category: "cereals", sowingWindow: "Feb - Mar", reason: "High temperature tolerance with rapid grain and stover accumulation." },
                { id: "fallback-summer-moong", name: "Summer Moong", category: "pulses", sowingWindow: "Mar - Apr", reason: "Restores soil fertility before Kharif and provides quick cash return." },
                { id: "fallback-cowpea-zaid", name: "Cowpea (Lobia)", category: "pulses", sowingWindow: "Mar - Apr", reason: "Tolerates high summer temperatures and serves as dual pod/fodder crop." },
                { id: "fallback-cucumber", name: "Cucumber", category: "vegetables", sowingWindow: "Feb - Apr", reason: "Fast maturing summer vegetable requiring micro-irrigation." },
                { id: "fallback-okra-summer", name: "Summer Okra", category: "vegetables", sowingWindow: "Feb - Mar", reason: "Heat tolerant vegetable with continuous harvesting cycles." },
                { id: "fallback-bittergourd", name: "Bitter Gourd", category: "vegetables", sowingWindow: "Feb - Apr", reason: "Profitable summer climber vegetable under drip fertigation." },
                { id: "fallback-watermelon", name: "Watermelon", category: "fruits", sowingWindow: "Feb - Mar", reason: "Hot dry weather enhances sugar accumulation and market appeal." },
                { id: "fallback-muskmelon", name: "Muskmelon", category: "fruits", sowingWindow: "Feb - Mar", reason: "Short duration cucurbit crop with high summer demand." },
                { id: "fallback-sesame", name: "Summer Sesame (Til)", category: "oilseeds", sowingWindow: "Feb - Mar", reason: "Requires warm dry weather and minimal supplementary water." },
                { id: "fallback-summer-sunflower", name: "Summer Sunflower", category: "oilseeds", sowingWindow: "Feb - Mar", reason: "High seed filling under bright summer sunshine." },
                { id: "fallback-fodder-maize", name: "Fodder Maize", category: "fodder", sowingWindow: "Mar - Apr", reason: "Reliable source of green forage during peak summer scarcity." },
                { id: "fallback-sudangrass", name: "Sorghum Sudan Grass", category: "fodder", sowingWindow: "Mar - Apr", reason: "Multiple cutting drought-resilient summer cattle forage." }
            ]
        }
    };

    return fallbackData[seasonKey] || fallbackData.rabi;
}

// Allowed structured categories
const ALLOWED_SEASONAL_CATEGORIES = new Set(['cereals', 'pulses', 'vegetables', 'fruits', 'oilseeds', 'fodder']);

// Extract and validate structured JSON response
function validateAndCleanStructuredResponse(rawText, fallbackObj) {
    const asFallback = () => ({ ...(fallbackObj || {}), usedFallback: true });
    if (!rawText || typeof rawText !== 'string') return asFallback();

    let jsonStr = rawText
        .replace(/```(?:json)?/gi, '')
        .replace(/```/g, '')
        .trim();

    const firstBrace = jsonStr.indexOf('{');
    const lastBrace = jsonStr.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
        return asFallback();
    }

    jsonStr = jsonStr.slice(firstBrace, lastBrace + 1);

    let parsed;
    try {
        parsed = JSON.parse(jsonStr);
    } catch (e) {
        return asFallback();
    }

    if (!parsed || typeof parsed !== 'object') return asFallback();

    // Validate summary: max 200 chars
    let summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    if (summary.length > 200) summary = summary.slice(0, 200);
    if (!summary) summary = fallbackObj.summary;

    // Validate crops: array of 6 to 10 crops
    if (!Array.isArray(parsed.crops)) return asFallback();

    const validCrops = [];
    parsed.crops.forEach((crop, idx) => {
        if (!crop || typeof crop !== 'object') return;

        let name = typeof crop.name === 'string' ? crop.name.trim() : '';
        if (!name) return;
        if (name.length > 300) name = name.slice(0, 300);

        let category = normalizeCategory(crop.category);

        let id = typeof crop.id === 'string' && crop.id.trim() ? crop.id.trim() : `crop-${idx + 1}`;
        if (id.length > 300) id = id.slice(0, 300);

        let sowingWindow = typeof crop.sowingWindow === 'string' ? crop.sowingWindow.trim() : 'Seasonal';
        if (sowingWindow.length > 300) sowingWindow = sowingWindow.slice(0, 300);

        let reason = typeof crop.reason === 'string' ? crop.reason.trim() : '';
        if (reason.length > 300) reason = reason.slice(0, 300);

        validCrops.push({
            id,
            name,
            category,
            sowingWindow,
            reason
        });
    });

    if (validCrops.length < 6) {
        return asFallback();
    }

    return {
        summary,
        crops: validCrops.slice(0, 10),
        usedFallback: false
    };
}

// User input sanitizer (length-capped at 100 chars, stripped of newlines for prompt injection protection)
function sanitizePromptField(val) {
    if (!val || typeof val !== 'string') return '';
    return val.replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
}

// Database cache helpers for seasonal_cache (12-hour TTL)
async function getSeasonalDbCache(key) {
    try {
        const res = await query('SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW()', [key]);
        if (res.rows && res.rows.length > 0) {
            return res.rows[0].payload;
        }
    } catch (err) {
        console.warn('seasonal_cache read note:', err.message);
    }
    return null;
}

async function setSeasonalDbCache(key, payload) {
    try {
        const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000); // 12 hours
        await query(`
            INSERT INTO seasonal_cache (key, payload, expires_at)
            VALUES ($1, $2, $3)
            ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at
        `, [key, JSON.stringify(payload), expiresAt]);
    } catch (err) {
        console.warn('seasonal_cache write note:', err.message);
    }
}

// Automatic seasonal crop recommendation endpoint with structured JSON output and DB caching
const SEASONAL_MEM_CACHE_TTL_MS = 15 * 60 * 1000;
const seasonalMemCache = new Map();

function getSeasonalMemCache(key) {
    const item = seasonalMemCache.get(key);
    if (!item) return null;
    if (Date.now() - item.ts > SEASONAL_MEM_CACHE_TTL_MS) {
        seasonalMemCache.delete(key);
        return null;
    }
    return item.payload;
}

function setSeasonalMemCache(key, payload) {
    seasonalMemCache.set(key, { payload, ts: Date.now() });
    if (seasonalMemCache.size > 200) {
        const oldest = seasonalMemCache.keys().next().value;
        if (oldest) seasonalMemCache.delete(oldest);
    }
}

router.post('/seasonal', async (req, res) => {
    try {
        const { weatherData, location, state, district, language, season, mode, skipAi } = req.body || {};
        const safeDistrict = sanitizePromptField(district);
        const safeState = sanitizePromptField(state);
        const safeLocation = sanitizePromptField(location);
        const lang = (language || 'en').toLowerCase().trim().slice(0, 10);
        const monthNum = new Date().getMonth();
        const currentMonth = new Date().toLocaleString('default', { month: 'long' });

        let seasonName = sanitizePromptField(season);
        if (!seasonName) {
            seasonName = 'Kharif';
            if (monthNum >= 9 || monthNum <= 1) seasonName = 'Rabi';
            else if (monthNum >= 2 && monthNum <= 4) seasonName = 'Zaid';
        }

        const tempRaw = weatherData?.main?.temp ?? weatherData?.temp;
        const humRaw = weatherData?.main?.humidity ?? weatherData?.humidity;
        const temp = tempRaw != null && !isNaN(Number(tempRaw)) ? Math.round(Number(tempRaw)) : 28;
        const humidity = humRaw != null && !isNaN(Number(humRaw)) ? Math.round(Number(humRaw)) : 65;
        const tempBucket = Math.round(temp / 5) * 5;
        const humBucket = Math.round(humidity / 15) * 15;
        const wxCond = String(weatherData?.weather?.[0]?.main || weatherData?.weatherMain || weatherData?.condition || 'normal')
            .toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 24) || 'normal';

        const districtKey = (safeDistrict || safeLocation || 'all').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        const stateKey = (safeState || 'all').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        const seasonKey = seasonName.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
        const seasonalCacheKey = `seasonal_${districtKey}_${stateKey}_${seasonKey}_${lang}_t${tempBucket}_h${humBucket}_${wxCond}`;

        // 1. Check fast in-memory cache first, then database 12-hour cache. Cache hits bypass rate limiter completely.
        const cachedPayload = getSeasonalMemCache(seasonalCacheKey) || await getSeasonalDbCache(seasonalCacheKey);
        if (cachedPayload && cachedPayload.crops && cachedPayload.crops.length >= 6 && cachedPayload.source !== 'non_ai_fallback') {
            setSeasonalMemCache(seasonalCacheKey, cachedPayload);
            const clientKey = req.ip.includes(':') ? '::/56' : req.ip;
            const info = await aiLimiter.getKey(clientKey).catch(() => null);
            const hits = info ? info.totalHits : 0;
            res.setHeader('RateLimit-Limit', '20');
            res.setHeader('RateLimit-Remaining', String(Math.max(0, 20 - hits)));
            return res.json({
                success: true,
                summary: cachedPayload.summary,
                crops: cachedPayload.crops,
                recommendation: cachedPayload.summary,
                source: cachedPayload.source || 'ai',
                _cached: true,
                _cacheTTL: '12h'
            });
        }

        // Fast instant non-AI path when caller explicitly requests non-AI advice first
        if (skipAi === true || mode === 'fallback') {
            const instantFallback = getBuiltinSeasonalFallback(monthNum, safeState, safeDistrict, lang);
            return res.json({
                success: true,
                summary: instantFallback.summary,
                crops: instantFallback.crops,
                recommendation: instantFallback.summary,
                source: 'non_ai_fallback'
            });
        }

        // 2. Cache miss: evaluate via aiLimiter allowing up to 15 seconds for AI
        aiLimiter(req, res, async () => {
            const fallbackData = getBuiltinSeasonalFallback(monthNum, safeState, safeDistrict, lang);
            try {
                const locDisplay = safeLocation || [safeDistrict, safeState, 'India'].filter(Boolean).join(', ') || 'India';

                const prompt = `You are an expert agricultural scientist for Indian farming.
Current Month: ${currentMonth} (Agricultural Season: ${seasonName})
Farmer Location: ${locDisplay}
Current Weather: ${temp}°C, Humidity: ${humidity}%, Condition: ${wxCond}

Return ONLY a JSON object recommending 6 to 8 seasonal crops for ${locDisplay} in ${currentMonth}.
Do NOT output reasoning. Output ONLY JSON.
Allowed categories: "cereals", "pulses", "vegetables", "fruits", "oilseeds", "fodder".

Schema:
{
  "summary": "<regional seasonal summary, maximum 200 characters>",
  "crops": [
    {
      "id": "c1",
      "name": "Crop Name",
      "category": "cereals",
      "sowingWindow": "Oct-Nov",
      "reason": "Brief reason"
    }
  ]
}`;

                const apiKey = process.env.OPENROUTER_API_KEY;
                const logSeasonalAiFailure = ({ model, statusCode, durationMs, emptyContent }) => {
                    console.warn('[seasonal-ai-failure]', JSON.stringify({
                        model: String(model || 'unknown'),
                        statusCode: statusCode ?? null,
                        durationMs: Number.isFinite(durationMs) ? durationMs : null,
                        emptyContent: Boolean(emptyContent)
                    }));
                };
                let aiOutcome = { status: 'no_key', raw: null };

                if (apiKey) {
                    const aiController = new AbortController();
                    const AI_CUTOFF_MS = 15000;

                    const fetchAiPromise = (async () => {
                        const modelsToTry = [
                            'google/gemma-4-31b-it:free',
                            'google/gemma-4-26b-a4b-it:free',
                            'openrouter/free'
                        ];
                        for (const m of modelsToTry) {
                            if (aiController.signal.aborted) break;
                            const modelStartMs = Date.now();
                            try {
                                const aiRes = await axios.post(OPENROUTER_URL, {
                                    model: m,
                                    messages: [{ role: 'user', content: prompt }],
                                    response_format: { type: 'json_object' },
                                    max_tokens: 1200
                                }, {
                                    headers: {
                                        'Authorization': `Bearer ${apiKey}`,
                                        'Content-Type': 'application/json',
                                        'HTTP-Referer': 'https://krishi-vaani-iota.vercel.app',
                                        'X-Title': 'Krishi Vaani'
                                    },
                                    timeout: AI_CUTOFF_MS,
                                    signal: aiController.signal
                                });
                                const durationMs = Date.now() - modelStartMs;
                                const rawContent = aiRes.data?.choices?.[0]?.message?.content;
                                const content = (typeof rawContent === 'string' && rawContent.trim()) ? rawContent : null;
                                if (content) {
                                    return {
                                        status: 'ok',
                                        raw: content,
                                        model: m,
                                        statusCode: aiRes.status || 200,
                                        durationMs
                                    };
                                }
                                logSeasonalAiFailure({
                                    model: m,
                                    statusCode: aiRes.status || 200,
                                    durationMs,
                                    emptyContent: true
                                });
                            } catch (err) {
                                const durationMs = Date.now() - modelStartMs;
                                const statusCode = err?.response?.status ?? (aiController.signal.aborted ? 408 : (err?.code || 'ERR'));
                                logSeasonalAiFailure({
                                    model: m,
                                    statusCode,
                                    durationMs,
                                    emptyContent: true
                                });
                                if (aiController.signal.aborted) break;
                            }
                        }
                        return { status: 'failed', raw: null };
                    })();

                    let cutoffTimer = null;
                    const timeoutPromise = new Promise((resolve) => {
                        cutoffTimer = setTimeout(() => {
                            try { aiController.abort(); } catch (_) {}
                            resolve({ status: 'timeout', raw: null });
                        }, AI_CUTOFF_MS);
                    });

                    aiOutcome = await Promise.race([fetchAiPromise, timeoutPromise]);
                    clearTimeout(cutoffTimer);
                } else {
                    logSeasonalAiFailure({
                        model: 'none',
                        statusCode: 'NO_API_KEY',
                        durationMs: 0,
                        emptyContent: true
                    });
                }

                if (aiOutcome.status !== 'ok' || !aiOutcome.raw) {
                    return res.json({
                        success: true,
                        summary: fallbackData.summary,
                        crops: fallbackData.crops,
                        recommendation: fallbackData.summary,
                        source: 'non_ai_fallback',
                        aiTimedOut: aiOutcome.status === 'timeout',
                        aiFailed: true
                    });
                }

                // Extract, validate, and clean structured JSON
                const validated = validateAndCleanStructuredResponse(aiOutcome.raw, fallbackData);

                if (validated.usedFallback) {
                    logSeasonalAiFailure({
                        model: aiOutcome.model || 'unknown',
                        statusCode: aiOutcome.statusCode || 200,
                        durationMs: aiOutcome.durationMs,
                        emptyContent: false
                    });
                    return res.json({
                        success: true,
                        summary: fallbackData.summary,
                        crops: fallbackData.crops,
                        recommendation: fallbackData.summary,
                        source: 'non_ai_fallback',
                        aiFailed: true
                    });
                }

                const aiPayload = {
                    summary: validated.summary,
                    crops: validated.crops,
                    source: 'ai'
                };

                // Cache ONLY genuine successful AI answers in memory & PostgreSQL seasonal_cache
                setSeasonalMemCache(seasonalCacheKey, aiPayload);
                await setSeasonalDbCache(seasonalCacheKey, aiPayload);

                res.json({
                    success: true,
                    summary: aiPayload.summary,
                    crops: aiPayload.crops,
                    recommendation: aiPayload.summary,
                    source: 'ai'
                });
            } catch (innerErr) {
                console.error('Seasonal AI Execution Error:', innerErr);
                res.json({
                    success: true,
                    summary: fallbackData.summary,
                    crops: fallbackData.crops,
                    recommendation: fallbackData.summary,
                    source: 'non_ai_fallback'
                });
            }
        });
    } catch (error) {
        console.error('Seasonal API Error:', error);
        const fallbackData = getBuiltinSeasonalFallback(new Date().getMonth(), '', '', 'en');
        res.json({
            success: true,
            summary: fallbackData.summary,
            crops: fallbackData.crops,
            recommendation: fallbackData.summary
        });
    }
});

// Helper: Compact weather summary to eliminate prompt token bloat
function formatWeatherCompact(weatherData) {
    if (!weatherData || typeof weatherData !== 'object') return 'Weather: Normal seasonal conditions';
    const temp = weatherData.main?.temp != null ? `${Math.round(weatherData.main.temp)}°C` : (weatherData.temp ? `${weatherData.temp}°C` : '');
    const humidity = weatherData.main?.humidity != null ? `${weatherData.main.humidity}%` : (weatherData.humidity ? `${weatherData.humidity}%` : '');
    const desc = weatherData.weather?.[0]?.description || weatherData.weatherDesc || weatherData.weatherMain || '';
    const wind = weatherData.wind?.speed != null ? `${Math.round(weatherData.wind.speed * 3.6)} km/h` : (weatherData.windSpeedKmH ? `${weatherData.windSpeedKmH} km/h` : '');
    const parts = [temp ? `Temp: ${temp}` : '', humidity ? `Humidity: ${humidity}` : '', desc ? `Sky: ${desc}` : '', wind ? `Wind: ${wind}` : ''].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : 'Weather: Normal seasonal conditions';
}

// Helper: Detect crop in user message
function detectCropInText(text) {
    if (!text || typeof text !== 'string') return null;
    const lower = text.toLowerCase();
    if (Array.isArray(AGRONOMIC_CROP_DATABASE)) {
        for (const crop of AGRONOMIC_CROP_DATABASE) {
            if (crop.id && lower.includes(crop.id.toLowerCase())) return crop;
            if (crop.slug && lower.includes(crop.slug.toLowerCase())) return crop;
            if (crop.names) {
                for (const n of Object.values(crop.names)) {
                    if (n && lower.includes(n.toLowerCase())) return crop;
                }
            }
        }
    }
    const synonyms = {
        'tomato': 'tomato', 'tamatar': 'tomato', 'ಟೊಮೆಟೊ': 'tomato', 'టమోటా': 'tomato', 'தக்காளி': 'tomato',
        'chilli': 'chilli', 'chili': 'chilli', 'mirchi': 'chilli', 'ಮೆಣಸಿನಕಾಯಿ': 'chilli', 'మిరప': 'chilli', 'மிளகாய்': 'chilli',
        'onion': 'onion', 'pyaz': 'onion', 'ಈರುಳ್ಳಿ': 'onion', 'ఉల్లిపాయ': 'onion', 'வெங்காயம்': 'onion',
        'potato': 'potato', 'aloo': 'potato', 'ಆಲೂಗಡ್ಡೆ': 'potato', 'బంగాళాదుంప': 'potato', 'உருளைக்கிழங்கு': 'potato',
        'wheat': 'wheat', 'gehu': 'wheat', 'ಗೋಧಿ': 'wheat', 'గోధుమ': 'wheat', 'கோதுமை': 'wheat',
        'paddy': 'paddy', 'rice': 'paddy', 'dhan': 'paddy', 'ಭತ್ತ': 'paddy', 'వరి': 'paddy', 'நெல்': 'paddy',
        'ragi': 'ragi', 'finger millet': 'ragi', 'ರಾಗಿ': 'ragi', 'రాగులు': 'ragi', 'கேழ்வரகு': 'ragi',
        'cotton': 'cotton', 'kapas': 'cotton', 'ಹತ್ತಿ': 'cotton', 'పత్తి': 'cotton', 'பருத்தி': 'cotton',
        'maize': 'maize', 'corn': 'maize', 'makka': 'maize', 'ಮೆಕ್ಕೆಜೋಳ': 'maize', 'మొక్కజొన్న': 'maize', 'மக்காச்சோளம்': 'maize',
        'sugarcane': 'sugarcane', 'ganna': 'sugarcane', 'ಕಬ್ಬು': 'sugarcane', 'చెరకు': 'sugarcane', 'கரும்பு': 'sugarcane',
        'groundnut': 'groundnut', 'peanut': 'groundnut', 'ಕಡಲೆಕಾಯಿ': 'groundnut', 'వేరుశనగ': 'groundnut', 'வேர்க்கடலை': 'groundnut'
    };
    for (const [syn, targetId] of Object.entries(synonyms)) {
        if (lower.includes(syn)) {
            if (Array.isArray(AGRONOMIC_CROP_DATABASE)) {
                const found = AGRONOMIC_CROP_DATABASE.find(c => c.id === targetId || c.slug === targetId);
                if (found) return found;
            }
            return { id: targetId, names: { en: syn } };
        }
    }
    return null;
}

// Dedicated Chatbot Agent endpoint (Optimized: Sub-second response, deduplicated, grounded)
router.post('/chat', aiLimiter, requireFarmerAuth, async (req, res) => {
    try {
        const { message, language, weatherData, location, history } = req.body;
        
        if (!message || !message.trim()) {
            return res.status(400).json({ error: 'Message is required.' });
        }

        const cleanMsg = message.trim();
        const clientLang = language || 'en';
        const langMap = { 'en': 'English', 'kn': 'Kannada', 'ta': 'Tamil', 'te': 'Telugu', 'ml': 'Malayalam', 'hi': 'Hindi', 'mr': 'Marathi' };
        const targetLang = langMap[clientLang] || 'English';
        const locName = location || 'India';

        // 1. In-flight request deduplication (prevents rapid double-submits)
        const inFlightKey = `${req.farmerId || req.ip}_${cleanMsg}`;
        if (inFlightChatRequests.has(inFlightKey)) {
            const existingResult = await inFlightChatRequests.get(inFlightKey);
            return res.json(existingResult);
        }

        // 2. Safe Cache lookup for identical general agricultural queries (1 hour TTL)
        const chatCacheKey = `chat_${clientLang}_${cleanMsg.toLowerCase().replace(/[^a-z0-9]/gi, '_').slice(0, 80)}`;
        const cachedAnswer = chatResponseCache.get(chatCacheKey);
        if (cachedAnswer && (Date.now() - cachedAnswer.timestamp) < CHAT_CACHE_TTL) {
            return res.json({ advice: cachedAnswer.data, source: 'cache' });
        }

        // Persistent DB cache fallback across serverless cold starts
        try {
            const dbChat = await query(
                'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW()',
                [chatCacheKey]
            );
            if (dbChat.rows[0]?.payload?.advice) {
                chatResponseCache.set(chatCacheKey, { data: dbChat.rows[0].payload.advice, timestamp: Date.now() });
                return res.json({ advice: dbChat.rows[0].payload.advice, source: 'db_cache' });
            }
        } catch (_) {}

        // Create in-flight execution promise
        const executeChat = async () => {
            // Detect crop and check if mandi price was queried
            const matchedCrop = detectCropInText(cleanMsg);
            const isPriceQuery = /(mandi|price|rate|cost|bhav|market|ಬೆಲೆ|ದರ|ಧಾರಣೆ|भाव|दर|ధర|விலை)/i.test(cleanMsg);
            let mandiSnippet = '';
            let mandiData = null;

            if (isPriceQuery && matchedCrop) {
                mandiData = await fetchMandiCropContext(matchedCrop.id || matchedCrop.names?.en, '', '');
                if (mandiData && mandiData.available) {
                    mandiSnippet = `Verified Mandi Market Data: ${mandiData.commodityMatched} - Modal Price: ${mandiData.avgModalPrice} (Range: ${mandiData.priceRange}). Sample Arrivals: ${mandiData.sampleMandiPrices}.`;
                }
            }

            const compactWeather = formatWeatherCompact(weatherData);

            // Grounded, compact system prompt
            const systemPrompt = `You are Krishi AI, an expert, friendly Indian agricultural scientist and extension officer.
Goal: Provide accurate, direct, practical farming guidance for Indian farmers.
Location: ${locName}
Observed Weather: ${compactWeather}
${mandiSnippet ? mandiSnippet + '\n' : ''}
RULES:
1. Language: Answer entirely in ${targetLang} using native script.
2. Grounded & Factual: Never fabricate weather conditions, crop diseases, prices, or agricultural facts.
3. Precautions: Never give untested chemical pesticide or fertilizer doses. Advise contacting local KVK or Agriculture Officer for exact chemical dosages.
4. Format: Direct, concise, structured (2-4 clear bullet points).
5. Clarification: If the user query is ambiguous, give practical general guidance and ask targeted clarification.`;

            // Prepare messages with conversation history (last 4-6 turns)
            const messages = [{ role: 'system', content: systemPrompt }];
            if (Array.isArray(history)) {
                const validHistory = history
                    .filter(h => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string')
                    .slice(-6)
                    .map(h => ({
                        role: h.role,
                        content: h.content.trim().slice(0, 300)
                    }));
                messages.push(...validHistory);
            }
            messages.push({ role: 'user', content: cleanMsg });

            let chatResult = null;
            let aiError = null;
            const apiKey = process.env.OPENROUTER_API_KEY;

            if (apiKey) {
                // Live multilingual free models cascade
                const chatModels = [
                    'google/gemma-4-31b-it:free',
                    'google/gemma-4-26b-a4b-it:free',
                    'openrouter/free'
                ];

                const chatStart = Date.now();
                for (const model of chatModels) {
                    if ((Date.now() - chatStart) > 12000) break;
                    try {
                        const response = await axios.post(OPENROUTER_URL, {
                            model,
                            messages,
                            max_tokens: 800,
                            temperature: 0.35,
                            reasoning: { max_tokens: 0 }
                        }, {
                            headers: {
                                'Authorization': `Bearer ${apiKey}`,
                                'Content-Type': 'application/json',
                                'HTTP-Referer': 'https://krishi-vaani-iota.vercel.app',
                                'X-Title': 'Krishi Vaani Agent'
                            },
                            timeout: 6500
                        });
                        const content = response.data?.choices?.[0]?.message?.content;
                        if (content && content.trim()) {
                            const cleanedChat = stripReasoningText(content);
                            if (isCleanRegionalOutput(cleanedChat, clientLang)) {
                                chatResult = cleanedChat;
                                break;
                            }
                            console.warn(`Chat model ${model} rejected by language/quality guard for lang=${clientLang}`);
                        }
                    } catch (err) {
                        aiError = err.response?.status || err.message;
                        console.warn(`Chat model ${model} failed:`, aiError);
                    }
                }
            }

            // Intelligent agronomic grounded fallback when LLM is unavailable
            if (!chatResult) {
                chatResult = getEnhancedChatFallback(cleanMsg, clientLang, weatherData, locName, mandiData, matchedCrop);
            }

            // Cache non-empty responses for common general questions
            if (chatResult && chatResult.length > 20 && !cleanMsg.includes('?')) {
                chatResponseCache.set(chatCacheKey, { data: chatResult, timestamp: Date.now() });
                if (!aiError) {
                    query(
                        `INSERT INTO seasonal_cache (key, payload, expires_at)
                         VALUES ($1, $2::jsonb, NOW() + INTERVAL '1 hour')
                         ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                        [chatCacheKey, JSON.stringify({ advice: chatResult })]
                    ).catch(() => {});
                }
            }

            return { advice: chatResult, source: chatResult && !aiError ? 'ai' : 'fallback' };
        };

        const executionPromise = executeChat();
        inFlightChatRequests.set(inFlightKey, executionPromise);
        
        const finalResult = await executionPromise;
        inFlightChatRequests.delete(inFlightKey);

        res.json(finalResult);
    } catch (error) {
        console.error('Chat API Error:', error.response?.data || error.message);
        res.status(500).json({ error: 'AI service is temporarily unavailable. Please try again shortly.' });
    }
});

// Intelligent, grounded agronomic fallback generator
function getEnhancedChatFallback(message, lang, weatherData, locName, mandiData, matchedCrop) {
    const crop = matchedCrop || detectCropInText(message);
    const compactWeather = formatWeatherCompact(weatherData);

    // 1. Mandi Price query fallback
    if (mandiData && mandiData.available) {
        if (lang === 'kn') {
            return `ಕೃಷಿ AI ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:\n• ಸರಕು: ${mandiData.commodityMatched}\n• ಸರಾಸರಿ ಬೆಲೆ: ${mandiData.avgModalPrice}\n• ಬೆಲೆ ವ್ಯಾಪ್ತಿ: ${mandiData.priceRange}\n• ಮಾರುಕಟ್ಟೆಗಳು: ${mandiData.sampleMandiPrices}\n(ದಿನದ ಆಧಾರದ ಮೇಲೆ ದರಗಳು ಬದಲಾಗಬಹುದು).`;
        }
        if (lang === 'te') {
            return `కృషి AI మార్కెట్ సమాచారం:\n• పంట: ${mandiData.commodityMatched}\n• సగటు ధర: ${mandiData.avgModalPrice}\n• ధర శ్రేణి: ${mandiData.priceRange}\n• మార్కెట్లు: ${mandiData.sampleMandiPrices}\n(మార్కెట్ రాకల ఆధారంగా ధరలు మారవచ్చు).`;
        }
        if (lang === 'hi') {
            return `कृषि AI मंडी भाव:\n• फसल: ${mandiData.commodityMatched}\n• औसत भाव: ${mandiData.avgModalPrice}\n• भाव दायरा: ${mandiData.priceRange}\n• मंडियां: ${mandiData.sampleMandiPrices}\n(बाजार आवक के अनुसार दरों में उतार-चढ़ाव संभव है)।`;
        }
        return `Krishi AI Market Advisory:\n• Commodity: ${mandiData.commodityMatched}\n• Average Modal Price: ${mandiData.avgModalPrice}\n• Price Range: ${mandiData.priceRange}\n• Recent Markets: ${mandiData.sampleMandiPrices}\n(Rates may fluctuate based on daily arrivals).`;
    }

    // 2. Specific crop agronomic guidance from verified AGRONOMIC_CROP_DATABASE
    if (crop) {
        const cropName = (crop.names && crop.names[lang]) ? crop.names[lang] : (crop.names?.en || crop.id);
        const sowing = (crop.sowing && crop.sowing[lang]) ? crop.sowing[lang] : (crop.sowing?.en || 'Seasonal window');
        const soil = (crop.soil && crop.soil[lang]) ? crop.soil[lang] : (crop.soil?.en || 'Well-drained fertile soil');
        const tip = (crop.aiTip && crop.aiTip[lang]) ? crop.aiTip[lang] : (crop.aiTip?.en || 'Ensure timely weed and water management.');
        const spacing = crop.spacing ? `• Spacing: ${crop.spacing}` : '';

        if (lang === 'kn') {
            return `ಕೃಷಿ AI ಕೃಷಿ ಸಲಹೆ (${cropName}):\n• ಬಿತ್ತನೆ ಸಮಯ: ${sowing}\n• ಮಣ್ಣು: ${soil}\n• ಹವಾಮಾನ ಸ್ಥಿತಿ: ${compactWeather}\n• ವೈಜ್ಞಾನಿಕ ಶಿಫಾರಸು: ${tip}\n• ಸುರಕ್ಷತೆ: ಕೀಟನಾಶಕಗಳ ನಿಖರ ಪ್ರಮಾಣಕ್ಕೆ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
        }
        if (lang === 'te') {
            return `కృషి AI వ్యవసాయ సలహా (${cropName}):\n• విత్తే సమయం: ${sowing}\n• నేల: ${soil}\n• వాతావరణం: ${compactWeather}\n• శాస్త్రీయ సూచన: ${tip}\n• జాగ్రత్త: రసాయన మందుల మోతాదు కోసం స్థానిక కేవీకే లేదా వ్యవసాయ అధికారిని సంప్రదించండి.`;
        }
        if (lang === 'hi') {
            return `कृषि AI फसल सलाह (${cropName}):\n• बुवाई का समय: ${sowing}\n• मिट्टी: ${soil}\n• स्थानीय मौसम: ${compactWeather}\n• वैज्ञानिक सलाह: ${tip}\n• सावधानी: रासायनिक दवाओं के सटीक छिड़काव के लिए स्थानीय कृषि विज्ञान केंद्र (KVK) से संपर्क करें।`;
        }
        return `Krishi AI Advisory for ${cropName}:\n• Sowing Window: ${sowing}\n• Soil Requirements: ${soil}\n• Local Weather: ${compactWeather}\n• Agronomic Tip: ${tip}\n• Safe Farming: Consult local KVK or Agriculture Officer for exact chemical dosages.`;
    }

    // 3. Weather-focused query fallback
    if (/(rain|weather|temperature|spray|irrigation|ಮಳೆ|ಹವಾಮಾನ|వర్షం|వాతావరణం|बारिश|मौसम)/i.test(message)) {
        if (lang === 'kn') {
            return `ಕೃಷಿ AI ಹವಾಮಾನ ಸಲಹೆ:\n• ಪ್ರಸ್ತುತ ವಾತಾವರಣ: ${compactWeather}\n• ನೀರಾವರಿ: ಮಳೆಯ ಮುನ್ಸೂಚನೆ ಗಮನಿಸಿ ನೀರು ನಿರ್ವಹಣೆ ಮಾಡಿ.\n• ಸಿಂಪಡಣೆ: ಗಾಳಿಯ ವೇಗ ೧೫ ಕಿಮೀ/ಗಂಟೆಗಿಂತ ಹೆಚ್ಚಿದ್ದರೆ ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ.`;
        }
        if (lang === 'te') {
            return `కృషి AI వాతావరణ సలహా:\n• ప్రస్తుత వాతావరణం: ${compactWeather}\n• నీటిపారుదల: వర్ష సూచనను గమనించి నీరు పెట్టండి.\n• స్ప్రేయింగ్: గాలి వేగం ఎక్కువగా ఉంటే పురుగుమందుల పిచికారీని వాయిదా వేయండి.`;
        }
        if (lang === 'hi') {
            return `कृषि AI मौसम सलाह:\n• वर्तमान मौसम: ${compactWeather}\n• सिंचाई: बारिश के पूर्वानुमान को ध्यान में रखकर सिंचाई करें।\n• छिड़काव: तेज हवा चलने पर कीटनाशक छिड़काव स्थगित रखें।`;
        }
        return `Krishi AI Weather Advisory:\n• Current Weather: ${compactWeather}\n• Irrigation: Plan watering based on rain forecast.\n• Spraying: Avoid chemical spraying if wind exceeds 15 km/h or rain is imminent.`;
    }

    // 4. General fallback
    const genericFallbacks = {
        te: 'కృషి AI: మీ పంటకు తగిన నీటిపారుదల మరియు పోషక నిర్వహణను అనుసరించండి. దయచేసి నిర్దిష్ట పంట లేదా సమస్యను పేర్కొనండి.',
        kn: 'ಕೃಷಿ AI: ನಿಮ್ಮ ಬೆಳೆಗೆ ಸೂಕ್ತ ನೀರಾವರಿ ಮತ್ತು ಪೋಷಕಾಂಶ ನಿರ್ವಹಣೆ ಮಾಡಿ. ದಯವಿಟ್ಟು ನಿರ್ದಿಷ್ಟ ಬೆಳೆ ಅಥವಾ ರೋಗಲಕ್ಷಣ ತಿಳಿಸಿ.',
        ta: 'கிருஷி AI: உங்கள் பயிருக்கு சரியான நீர்ப்பாசனம் மற்றும் ஊட்டச்சத்து மேலாண்மையைப் பின்பற்றுங்கள். தயவுசெய்து குறிப்பிட்ட பயிரைக் குறிப்பிடவும்.',
        ml: 'കൃഷി AI: നിങ്ങളുടെ വിളയ്ക്ക് അനുയോജ്യമായ ജലസೇചനവും വളപ്രಯೋಗവും നടത്തുക. ദയവായി നിർദ്ദിഷ്ട വിള പരാമർശിക്കുക.',
        hi: 'कृषि AI: अपनी फसल के लिए उचित सिंचाई और पोषण प्रबंधन का पालन करें। कृपया अपनी विशिष्ट फसल या समस्या का नाम बताएं।',
        mr: 'कृषी AI: पिकासाठी योग्य पाणी व खत व्यवस्थापन करा. कृपया आपल्या पिकाचे नाव किंवा लक्षण सांगा.',
        en: 'Krishi AI: Ensure optimal irrigation and soil management for your crops. Please mention your specific crop or farming question for tailored guidance.'
    };
    return genericFallbacks[lang] || genericFallbacks['en'];
}

// Intelligent offline fallback for AI Advisory
function generateOfflineFallback(weatherData, cropInfo, lang = 'en', locName = '') {
    const monthLocale = { kn: 'kn-IN', te: 'te-IN', ta: 'ta-IN', ml: 'ml-IN', hi: 'hi-IN' }[lang] || 'en-IN';
    const currentMonth = new Date().toLocaleString(monthLocale, { month: 'long' });
    let temp = weatherData?.main?.temp ? Math.round(weatherData.main.temp) : 28;
    let humidity = weatherData?.main?.humidity || 65;
    const locationDisplay = locName || 'India';
    
    if (cropInfo) {
        if (lang === 'kn') {
            return `ಬೆಳೆ: ${cropInfo}
ಸ್ಥಳ: ${locationDisplay}
ಹವಾಮಾನ: ${temp}°C | ತೇವಾಂಶ: ${humidity}%

ಬೆಳೆಯ ಸೂಕ್ತತೆ
ಪ್ರಸ್ತುತ ${currentMonth} ತಿಂಗಳಲ್ಲಿ ${cropInfo} ಬೆಳೆಗೆ ತಾಪಮಾನ ಮತ್ತು ವಾತಾವರಣ ಅನುಕೂಲಕರವಾಗಿದೆ.

ಮಣ್ಣು ಮತ್ತು ನೀರು
ನಿರ್ದಿಷ್ಟ ಭೂಮಿಯ ಮಣ್ಣು ಮತ್ತು ನೀರಿನ ಪರೀಕ್ಷಾ ವರದಿ ಲಭ್ಯವಿಲ್ಲ. ಪೋಷಕಾಂಶ ನಿರ್ವಹಣೆಗಾಗಿ ಕೃಷಿ ಇಲಾಖೆ ಅಥವಾ ಕೆವಿಕೆಯಲ್ಲಿ ಮಣ್ಣಿನ ಆರೋಗ್ಯ ಕಾರ್ಡ್ ಪರೀಕ್ಷೆ ಮಾಡಿಸಿಕೊಳ್ಳಿ.

ಹವಾಮಾನ ಪರಿಣಾಮ
ಪ್ರಸ್ತುತ ${temp}°C ತಾಪಮಾನ ಮತ್ತು ${humidity}% ತೇವಾಂಶವಿದೆ. ಮಳೆಯ ಮುನ್ಸೂಚನೆ ಗಮನಿಸಿ ನೀರಾವರಿ ನಿರ್ವಹಣೆ ಮಾಡಿ.

ಈಗ ಮಾಡಬೇಕಾದ ಕೆಲಸಗಳು
1. ಜಮೀನಿನಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ಕಾಲುವೆಗಳನ್ನು ಸಿದ್ಧಪಡಿಸಿ.
2. ಶಿಫಾರಸು ಮಾಡಿದ ಪ್ರಮಾಣದಲ್ಲಿ ಸಾವಯವ ಗೊಬ್ಬರ ಬಳಸಿ.
3. ಬಿತ್ತನೆಗೆ ಮುನ್ನ ಜೈವಿಕ ಬೀಜೋಪಚಾರ ಮಾಡಿ.
4. ನಿರ್ದಿಷ್ಟ ಔಷಧ ಪ್ರಮಾಣಕ್ಕೆ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿಗಳನ್ನು ಸಂಪರ್ಕಿಸಿ.

ಎಚ್ಚರಿಕೆ ವಹಿಸಬೇಕಾದ ಅಪಾಯಗಳು
- ಹೆಚ್ಚಿನ ತೇವಾಂಶದಿಂದ ಬರುವ ಶಿಲೀಂಧ್ರ ರೋಗಗಳ ಬಗ್ಗೆ ನಿಗಾ ವಹಿಸಿ.
- ಜಮೀನಿನಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ಎಚ್ಚರವಹಿಸಿ.

ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ
ಸ್ಥಳೀಯ ಮಂಡಿಗಳಲ್ಲಿ ಗುಣಮಟ್ಟದ ಗ್ರೇಡಿಂಗ್ ಮತ್ತು ತೇವಾಂಶ ನಿಯಂತ್ರಣದಿಂದ ಉತ್ತಮ ಬೆಲೆ ಪಡೆಯಬಹುದು.`;
        }
        if (lang === 'te') {
            return `పంట: ${cropInfo}
ప్రాంతం: ${locationDisplay}
వాతావరణం: ${temp}°C | తేమ: ${humidity}%

పంట అనుకూలత
ప్రస్తుత ${currentMonth} సీజన్ లో ${cropInfo} పంట సాగుకు వాతావరణ పరిస్థితులు అనుకూలంగా ఉన్నాయి.

నేల మరియు నీరు
క్షేత్ర స్థాయి నేల మరియు నీటి పరీక్ష డేటా అందుబాటులో లేదు. ఎరువుల వాడకానికి ముందు స్థానిక కేవీకే లేదా వ్యవసాయ శాఖ ద్వారా భూసార పరీక్ష చేయించుకోండి.

వాతావరణ ప్రభావం
ప్రస్తుత ${temp}°C ఉష్ణోగ్రత మరియు ${humidity}% తేమ పంట ఎదుగుదలకు సహకరిస్తాయి.

ఇప్పుడు చేయవలసిన పనులు
1. పొలంలో నీరు నిల్వ ఉండకుండా మురుగు కాలువలు శుభ్రం చేయండి.
2. తగినంత పశువుల ఎరువు లేదా వర్మీకంపోస్ట్ వాడండి.
3. నాణ్యమైన విత్తన శుద్ధి తప్పనిసరిగా చేయండి.
4. రసాయన మోతాదుల కోసం స్థానిక వ్యవసాయ అధికారిని సంప్రదించండి.

గమనించవలసిన సమస్యలు
- అధిక తేమ వల్ల వచ్చే శిలీంధ్ర తెగుళ్లను గమనించండి.
- నీటి నిల్వ సమస్య రాకుండా జాగ్రత్త పడండి.

మార్కెట్ సమాచారం
నాణ్యమైన గ్రేడింగ్ మరియు తేమ శాతం నియంత్రణతో మార్కెట్ లో మంచి ధర లభిస్తుంది.`;
        }
        if (lang === 'ta') {
            return `பயிர்: ${cropInfo}
இடம்: ${locationDisplay}
வானிலை: ${temp}°C | ஈரப்பதம்: ${humidity}%

பயிர் பொருத்தம்
தற்போதைய ${currentMonth} பருவத்தில் ${cropInfo} சாகுபடிக்கு உகந்த சூழல் நிலவுகிறது.

மண் மற்றும் நீர்
நிலத்திற்கான மண் மற்றும் நீர் ஆய்வக பரிசோதனை விவரங்கள் கிடைக்கப்பெறவில்லை. உர நிர்வாகத்திற்கு முன் மண்வள அட்டை பரிசோதனை செய்ய பரிந்துரைக்கப்படுகிறது.

வானிலை தாக்கம்
தற்போதைய ${temp}°C வெப்பநிலை மற்றும் ${humidity}% ஈரப்பதம் வளர்ச்சிக்கு ஏற்றது.

இப்போது செய்ய வேண்டியவை
1. நிலத்தில் தண்ணீர் தேங்காமல் வடிகால் வசதி செய்யவும்.
2. பரிந்துரைக்கப்பட்ட அளவு மக்கிய தொழுவுரம் இடவும்.
3. விதை நேர்த்தி செய்து விதைக்கவும்.
4. குறிப்பிட்ட மருந்து அளவுகளுக்கு உள்ளூர் வேளாண்மை அலுவலரை அணுகவும்.

கவனிக்க வேண்டிய பாதிப்புகள்
- அதிக ஈரப்பதத்தால் ஏற்படும் பூஞ்சை நோய்களை கண்காணிக்கவும்.
- நிலத்தில் தண்ணீர் தேங்க விடாதீர்கள்.

சந்தை நிலவரம்
சரியான தரம் பிரித்தல் மற்றும் ஈரப்பத கட்டுப்பாடு மூலம் சந்தையில் நல்ல விலை பெறலாம்.`;
        }
        if (lang === 'ml') {
            return `വിള: ${cropInfo}
സ്ഥലം: ${locationDisplay}
കാലാവസ്ഥ: ${temp}°C | ഈർപ്പം: ${humidity}%

കൃഷി അനുയോജ്യത
നിലവിലെ ${currentMonth} മാസത്തിൽ ${cropInfo} കൃഷിക്ക് അനുയോജ്യമായ അന്തരീക്ഷമാണ്.

മണ്ണും ജലവും
മണ്ണ്-ജല പരിശോധന റിപ്പോർട്ട് ലഭ്യമല്ല. കൃത്യമായ വളപ്രയോഗത്തിന് മുൻപ് സോയിൽ ഹെൽത്ത് കാർഡ് പരിശോധന നടത്തുക.

കാലാവസ്ഥ സ്വാധീനം
നിലവിലെ ${temp}°C താപനിലയും ${humidity}% ഈർപ്പവും വളർച്ചയ്ക്ക് അനുകൂലമാണ്.

ഇപ്പോൾ ചെയ്യേണ്ട കാര്യങ്ങൾ
1. തടങ്ങളിൽ വെള്ളം കെട്ടിനിൽക്കാതെ ഡ്രെയിനേജ് ചാലുകൾ വൃത്തിയാക്കുക.
2. ജൈവവളങ്ങൾ അല്ലെങ്കിൽ കമ്പോസ്റ്റ് ആവശ്യാനുസരണം ചേർക്കുക.
3. വിത്ത് പാകുന്നതിന് മുൻപ് ട്രൈക്കോഡെർമ ഉപയോഗിച്ച് വിത്ത് സംസ്കരണം നടത്തുക.
4. മരുന്നുകളുടെ അളവിന് കൃഷിഭവനുമായി ബന്ധപ്പെടുക.

ശ്രദ്ധിക്കേണ്ട രോഗങ്ങളും കീടങ്ങളും
- ഈർപ്പം കൂടുമ്പോൾ കുമിൾ രോഗങ്ങൾ ഉണ്ടാകാതെ ശ്രദ്ധിക്കുക.
- വേരുകളിൽ വെള്ളം കെട്ടിക്കിടക്കാൻ അനുവദിക്കരുത്.

വിപണി വിവരം
ഗുണമേന്മ അനുസരിച്ച് തരംതിരിച്ച് വിൽക്കുന്നത് വഴി വിപണിയിൽ ഉയർന്ന വില ലഭിക്കും.`;
        }
        if (lang === 'hi') {
            return `फसल: ${cropInfo}
स्थान: ${locationDisplay}
मौसम: ${temp}°C | नमी: ${humidity}%

फसल की उपयुक्तता
वर्तमान ${currentMonth} माह में ${cropInfo} की खेती के लिए मौसम और तापमान अनुकूल है।

मिट्टी और जल प्रबंधन
सटीक उर्वरक प्रबंधन के लिए मृदा स्वास्थ्य कार्ड जांच अवश्य कराएं।

मौसम का प्रभाव
वर्तमान ${temp}°C तापमान और ${humidity}% नमी फसल की प्रारंभिक वृद्धि के लिए उपयुक्त है।

अभी क्या करें
1. खेत में जलभराव रोकने के लिए उचित जल निकासी नालियां बनाएं।
2. अंतिम जुताई के समय अच्छी तरह सड़ी हुई गोबर की खाद मिलाएं।
3. बुवाई से पहले बीजोपचार अवश्य करें।
4. दवाओं की सही मात्रा के लिए स्थानीय कृषि विज्ञान केंद्र से संपर्क करें।

संभावित खतरे
- अधिक नमी में फफूंद जनित रोगों पर नजर रखें।
- खेत में पानी रुकने न दें।

मंडी और बाजार जानकारी
फसल की उचित ग्रेडिंग और नमी नियंत्रण करने पर नजदीकी मंडियों में बेहतर भाव मिलता है।`;
        }
        return `Crop: ${cropInfo}
Location: ${locationDisplay}
Weather: ${temp}°C | Humidity: ${humidity}%

Crop Suitability
Current conditions in ${currentMonth} are favorable for growing ${cropInfo} with steady vegetative growth potential.

Soil & Water
Obtain a Soil Health Card test from your local KVK before applying major fertilizer doses.

Weather Impact
Current temperature of ${temp}°C and humidity of ${humidity}% support healthy crop development.

What to Do Now
1. Clear drainage channels to prevent water stagnation in the root zone.
2. Apply well-decomposed organic manure or FYM during soil preparation.
3. Complete recommended bio-fertilizer seed treatment before sowing.
4. Consult your local KVK or Agriculture Officer for exact dosage recommendations.

Risks to Watch
- Monitor for fungal leaf spots under high relative humidity.
- Prevent water accumulation around plant roots.

Market Information
Cleaning, grading, and maintaining proper moisture levels will help achieve optimal prices in nearby mandis.`;
    }
    
    // If no cropInfo, fallback to seasonal recommendations
    return generateSeasonalRecommendations(weatherData, locationDisplay, '', '', lang);
}

// Comprehensive State-aware, Season-aware, Weather-adaptive Seasonal Recommendations
function generateSeasonalRecommendations(weatherData, locName = '', state = '', district = '', lang = 'en') {
    const currentMonth = new Date().toLocaleString('default', { month: 'long' });
    const monthNum = new Date().getMonth();
    const temp = weatherData?.main?.temp ? Math.round(weatherData.main.temp) : 28;
    const humidity = weatherData?.main?.humidity || 65;

    // Detect Season
    let seasonKey = 'kharif';
    let seasonNameEn = 'Kharif';
    if (monthNum >= 9 || monthNum <= 1) {
        seasonKey = 'rabi';
        seasonNameEn = 'Rabi';
    } else if (monthNum >= 2 && monthNum <= 4) {
        seasonKey = 'summer';
        seasonNameEn = 'Summer';
    }

    // Detect State/Region
    const combinedLoc = `${district} ${state} ${locName}`.toLowerCase();
    let regionKey = 'karnataka';
    let displayLoc = state || 'Karnataka';

    if (combinedLoc.includes('maharashtra') || combinedLoc.includes('pune') || combinedLoc.includes('nagpur') || combinedLoc.includes('nashik') || combinedLoc.includes('kolhapur')) {
        regionKey = 'maharashtra';
        displayLoc = 'Maharashtra';
    } else if (combinedLoc.includes('andhra') || combinedLoc.includes('telangana') || combinedLoc.includes('hyderabad') || combinedLoc.includes('guntur') || combinedLoc.includes('vijayawada') || combinedLoc.includes('kurnool')) {
        regionKey = 'andhra_telangana';
        displayLoc = state || 'Andhra Pradesh / Telangana';
    } else if (combinedLoc.includes('tamil') || combinedLoc.includes('chennai') || combinedLoc.includes('coimbatore') || combinedLoc.includes('madurai') || combinedLoc.includes('thanjavur')) {
        regionKey = 'tamil_nadu';
        displayLoc = 'Tamil Nadu';
    } else if (combinedLoc.includes('kerala') || combinedLoc.includes('kochi') || combinedLoc.includes('thiruvananthapuram') || combinedLoc.includes('palakkad') || combinedLoc.includes('wayanad')) {
        regionKey = 'kerala';
        displayLoc = 'Kerala';
    } else if (combinedLoc.includes('punjab') || combinedLoc.includes('haryana') || combinedLoc.includes('uttar pradesh') || combinedLoc.includes('bihar') || combinedLoc.includes('rajasthan') || combinedLoc.includes('madhya pradesh') || combinedLoc.includes('delhi')) {
        regionKey = 'north_india';
        displayLoc = state || 'North India';
    } else if (combinedLoc.includes('karnataka') || combinedLoc.includes('bengaluru') || combinedLoc.includes('mysuru') || combinedLoc.includes('belagavi') || combinedLoc.includes('dharwad') || combinedLoc.includes('mandya') || combinedLoc.includes('tumakuru') || combinedLoc.includes('udupi')) {
        regionKey = 'karnataka';
        displayLoc = 'Karnataka';
    }

    // Curated Agronomic Data Matrix per Region & Season (8 Diverse Crops per Region)
    const CROPS_DB = {
        karnataka: {
            kharif: {
                en: [
                    'Paddy (Rice - Jyothi / Jaya) - Ideal for medium rainfall zones with assured water drainage.',
                    'Ragi (Finger Millet - GPU-28 / ML-365) - Highly drought-tolerant, optimal for current temperatures and soil conditions.',
                    'Tur Dal (Pigeon Pea - BRG-2) - High-value pulse crop, excellent for intercropping with Ragi or Maize.',
                    'Arecanut (Mangala / Sumangala) - High value plantation crop flourishing in humid coastal & malnad soils.',
                    'Black Pepper (Panniyur-1) - Excellent companion crop with arecanut; thrives in high humidity.',
                    'Groundnut (KCG-2 / TMV-2) - Well-aerated sandy loam soils in the region promote peg penetration.',
                    'Okra (Bhindi - Arka Anamika) - Fast-growing vegetable well suited to current warm weather.',
                    'Maize (Corn - Deccan-103) - Strong industrial and poultry feed demand with robust yields.'
                ],
                kn: [
                    'ಭತ್ತ (ಜ್ಯೋತಿ / ಜಯ) - ಮಧ್ಯಮ ಮಳೆ ಹಾಗೂ ಕಾಲುವೆ ನೀರಾವರಿ ಪ್ರದೇಶಗಳಿಗೆ ಅತ್ಯುತ್ತಮ ಆಯ್ಕೆ.',
                    'ರಾಗಿ (GPU-28 / ML-365) - ಮುಂಗಾರು ಹಂಗಾಮಿಗೆ ಅತ್ಯಂತ ಸೂಕ್ತ, ಕಡಿಮೆ ನೀರು ಸಾಕು ಮತ್ತು ಅಧಿಕ ಇಳುವರಿ ನೀಡುತ್ತದೆ.',
                    'ತೊಗರಿ ಬೇಳೆ (BRG-2) - ರಾಗಿ ಅಥವಾ ಮುಸುಕಿನ ಜೋಳದೊಂದಿಗೆ ಉತ್ತಮ ಮಿಶ್ರ ಬೆಳೆಯಾಗಿದ್ದು ಮಣ್ಣಿನ ಸಾರ ಹೆಚ್ಚಿಸುತ್ತದೆ.',
                    'ಅಡಿಕೆ (ಮಂಗಳ / ಸುಮಂಗಳ) - ಮಲೆನಾಡು ಹಾಗೂ ಕರಾವಳಿ ತೇವಾಂಶ ಪ್ರದೇಶಗಳಲ್ಲಿ ಉತ್ತಮ ಆದಾಯ ನೀಡುವ ಬೆಳೆ.',
                    'ಕಾಳುಮೆಣಸು (ಪನ್ನಿಯೂರು-1) - ಅಡಿಕೆ ತೋಟಗಳಲ್ಲಿ ಮಿಶ್ರಬೆಳೆಯಾಗಿ ಸಮೃದ್ಧವಾಗಿ ಬೆಳೆಯುತ್ತದೆ.',
                    'ಕಡಲೆಕಾಯಿ (KCG-2) - ಮರಳು ಮಿಶ್ರಿತ ಗೋಡು ಮಣ್ಣಿಗೆ ಅತ್ಯಂತ ಸೂಕ್ತವಾದ ಎಣ್ಣೆಕಾಳು ಬೆಳೆ.',
                    'ಬೆಂಡೆಕಾಯಿ (ಅರ್ಕ ಅನಾಮಿಕ) - ಕಡಿಮೆ ಅವಧಿಯಲ್ಲಿ ನಿರಂತರ ಆದಾಯ ನೀಡುವ ತರಕಾರಿ ಬೆಳೆ.',
                    'ಮೆಕ್ಕೆಜೋಳ (ಡೆಕ್ಕನ್-103) - ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ನಿರಂತರ ಬೇಡಿಕೆ ಇರುವ ಪ್ರಮುಖ ಏಕದಳ ಧಾನ್ಯ.'
                ],
                tip: {
                    en: 'Perform seed treatment with Trichoderma (4g/kg) and Azospirillum bio-fertilizers before sowing to enhance seedling vigor.',
                    kn: 'ಬಿತ್ತನೆ ಮಾಡುವ ಮುನ್ನ ಬೀಜಗಳಿಗೆ ಟ್ರೈಕೋಡರ್ಮಾ (೪ ಗ್ರಾಂ/ಕೆಜಿ) ಹಾಗೂ ಅಜೋಸ್ಪಿರಿಲಮ್ ಜೈವಿಕ ಗೊಬ್ಬರದಿಂದ ಬೀಜೋಪಚಾರ ಮಾಡಿ.'
                },
                caution: {
                    en: `Current humidity is ${humidity}%. Ensure clean drainage channels around fields to avoid root rot and fungal leaf blight.`,
                    kn: `ಪ್ರಸ್ತುತ ತೇವಾಂಶವು ${humidity}% ಇದೆ. ಬೇರು ಕೊಳೆ ರೋಗ ಮತ್ತು ಶಿಲೀಂಧ್ರ ಬಾಧೆ ತಡೆಯಲು ಜಮೀನಿನಲ್ಲಿ ನೀರು ನಿಲ್ಲದಂತೆ ಬಸಿದು ಹೋಗಲು ಕಾಲುವೆ ಮಾಡಿ.`
                }
            }
        },
        andhra_telangana: {
            kharif: {
                en: [
                    'Paddy (BPT-5204 Samba Mahsuri / MTU-1010) - High market premium rice varieties for current season.',
                    'Cotton (Bt Hybrid) - Suitable for black and red soils under current monsoon pattern.',
                    'Chilli (Guntur Sannam LCA-334) - Famous commercial spice crop thriving in Guntur / Krishna belts.',
                    'Red Gram (LRG-41 / Asha) - Ideal sole crop or intercrop with Maize/Cotton.',
                    'Maize (DKC-9108) - Rapid biomass growth and stable returns across Telangana & Coastal AP.',
                    'Turmeric (IISR Pratibha) - Flourishes in fertile loams with high monsoon moisture.',
                    'Green Gram (Moong - WGG-42) - Short duration pulse restoring soil nitrogen fertility.',
                    'Sesame (Swetha / Til) - Drought hardy oilseed fitting late Kharif rotation.'
                ],
                te: [
                    'వరి (సాంబ మసూరి BPT-5204 / MTU-1010) - మార్కెట్లో మంచి ధర పలికే ఖరీఫ్ వరి రకాలు.',
                    'పత్తి (Bt హైబ్రిడ్) - ప్రస్తుత వర్షపాత పరిస్థితులకు నల్లరేగడి నేలలకు అనుకూలమైన రకం.',
                    'మిరప (గుంటూరు సన్నం LCA-334) - వాణిజ్యపరంగా అత్యధిక లాభాలనిచ్చే ప్రముఖ పంట.',
                    'కంది (LRG-41 / ఆశా) - పత్తి లేదా మక్కజొన్నతో అంతర పంటగా సాగుకు అనుకూలం.',
                    'మొక్కజొన్న (DKC-9108) - తక్కువ సమయంలో మంచి దిగుబడినిచ్చే పంట.',
                    'పసుపు (ప్రతిభ) - ప్రస్తుత తేమకు మొలక బాగా వచ్చి నాణ్యమైన దుంపలు ఏర్పడతాయి.',
                    'పెసలు (WGG-42) - స్వల్పకాలిక పప్పుధాన్య పంటగా నేల సారాన్ని పెంచుతుంది.',
                    'నువ్వులు (శ్వేత) - తక్కువ నీటితో పండే శ్రేష్టమైన నూనెగింజల పంట.'
                ],
                tip: {
                    en: 'Ensure seed treatment with Imidacloprid and Carbendazim to protect against early sucking pests.',
                    te: 'మొలక దశలో రసం పీల్చే పురుగుల నివారణకు విత్తన శుద్ధి తప్పనిసరిగా చేయండి.'
                },
                caution: {
                    en: 'Avoid stagnant water in cotton and red gram fields during heavy rainfall spells.',
                    te: 'భారీ వర్షాలు పడినప్పుడు పత్తి, కంది చేలల్లో నీరు నిల్వ ఉండకుండా వెంటనే తీసివేయండి.'
                }
            }
        },
        north_india: {
            kharif: {
                en: [
                    'Paddy (Basmati Pusa 1121 / 1509) - Premium export grain quality suited for current monsoon window.',
                    'Cotton (Bt Cotton - RCH-650) - Well-suited to Punjab & Haryana canal-irrigated alluvial plains.',
                    'Moong (Green Gram - SML-668 / PAU-911) - Short duration 60-day pulse restoring soil health.',
                    'Maize (PMH-1 / Pioneer P3522) - Core grain crop with high yield potential and feed demand.',
                    'Arhar / Tur (Pigeon Pea - PAU 881) - Heat-tolerant pulse fitting semi-arid agro-climatic zones.',
                    'Okra (Bhindi - Punjab Padmini) - Warm season vegetable with strong local mandi demand.',
                    'Brinjal (Eggplant - Punjab Barsati) - Resilient vegetable suited to loamy soils.',
                    'Sesame (Til - Punjab Til No.1) - Excellent high-oil return crop for sunny late monsoon weather.'
                ],
                hi: [
                    'धान (बासमती पूसा 1121 / 1509) - उत्कृष्ट गुणवत्ता व मंडियों में बेहतरीन भाव देने वाली किस्म।',
                    'कपास (Bt हाइब्रिड - RCH-650) - नहरी सिंचित क्षेत्रों के लिए सर्वोत्तम नकदी फसल।',
                    'मूंग (SML-668 / PAU-911) - 60 दिनों में पकने वाली दलहनी फसल, मिट्टी की उर्वरता बढ़ाती है।',
                    'मक्का (PMH-1 / बायो-9681) - खरीफ मौसम की मजबूत फसल, दाना व चारे दोनों के लिए उत्तम।',
                    'अरहर / तुअर (PAU 881) - कम पानी में अधिक पैदावार देने वाली दलहन फसल।',
                    'भिंडी (पंजाब पद्मिनी) - वर्तमान मौसम के अनुकूल निरंतर फल देने वाली सब्जी।',
                    'बैंगन (पंजाब बरसाती) - दोमट मिट्टी के लिए उपयुक्त व रोग प्रतिरोधी फसल।',
                    'तिल (पंजाब तिल नं. 1) - कम लागत में अधिक मुनाफा देने वाली तिलहनी फसल।'
                ],
                tip: {
                    en: 'Adopt direct seeded rice (DSR) or optimal puddle transplanting with 20x15cm spacing to maximize tillering.',
                    hi: 'लेजर लैंड लेवलिंग और 20x15 सेमी की दूरी पर रोपाई कर कल्लों की संख्या व पैदावार बढ़ाएं।'
                },
                caution: {
                    en: 'Watch for sheath blight in dense paddy stands during warm humid periods.',
                    hi: 'उमस और गर्मी में धान में शीथ ब्लाइट (झुलसा) रोग पर सतर्क नजर रखें।'
                }
            }
        },
        maharashtra: {
            kharif: {
                en: [
                    'Soybean (JS-335 / JS-9305) - Core Kharif oilseed crop with excellent market liquidity.',
                    'Cotton (Bt Hybrid) - Suitable for medium to deep black cotton soil (Vertisols).',
                    'Tur / Arhar (BDN-711 / BSMR-736) - Leading pulse crop with high wilt resistance.',
                    'Jowar (Sorghum - Maldandi / CSH-14) - Traditional drought-hardy staple with high fodder value.',
                    'Bajra (Pearl Millet - ICTP-8203) - Thrives in semi-arid zones with low irrigation need.',
                    'Groundnut (TAG-24 / SB-11) - Highly productive oilseed in light to medium black soils.',
                    'Onion (Bhima Super / Red) - World-renowned Nashik/Pune belt commercial vegetable.',
                    'Tomato (Abhinav / Arka Rakshak) - High commercial returns in Western Maharashtra vegetable belt.'
                ],
                hi: [
                    'सोयाबीन (JS-335 / JS-9305) - प्रमुख खरीफ फसल, मंडियों में निरंतर मांग और अच्छा भाव।',
                    'कपास (Bt हाइब्रिड) - काली मिट्टी के लिए उपयुक्त, बेहतर पैदावार।',
                    'तुअर / अरहर (BDN-711) - उकठा प्रतिरोधी एवं अधिक उत्पादन देने वाली किस्म।',
                    'ज्वार (मालदंडी / CSH-14) - कम पानी में दाना और पौष्टिक चारा देने वाली फसल।',
                    'बाजरा (ICTP-8203) - सूखा सहनशील एवं कम लागत में भरपूर उत्पादन।',
                    'मूंगफली (TAG-24 / SB-11) - मध्यम काली मिट्टी के लिए अत्यधिक उपयुक्त तिलहन।',
                    'प्याज (भीमा सुपर / रेड) - महाराष्ट्र की प्रसिद्ध नकदी सब्जी फसल।',
                    'टमाटर (अभिनव / अर्का रक्षक) - नासिक-पुणे बेल्ट में भरपूर मुनाफा देने वाला टमाटर।'
                ],
                tip: {
                    en: 'Ensure broad bed furrow (BBF) planting for soybean to handle excess rain and moisture stress.',
                    hi: 'सोयाबीन में जलभराव व सूखे से बचाव के लिए बीबीएफ (BBF) विधि से बुवाई करें।'
                },
                caution: {
                    en: `Current humidity is ${humidity}%. Watch for stem fly and girdle beetle infestation in young crops.`,
                    hi: `वर्तमान आर्द्रता ${humidity}% है। गर्डल बीटल और तना मक्खी के प्रकोप पर सतर्क नजर रखें।`
                }
            }
        },
        tamil_nadu: {
            kharif: {
                en: [
                    'Paddy (ADT-43 / CO-51 / CR-1009) - High-yielding varieties suited for current Kuruvai / Samba planting.',
                    'Black Gram (Urad - VBN-8) - Rapid maturity pulse crop ideal for Cauvery delta soils.',
                    'Green Gram (Moong - CO-8) - Short duration catch crop providing rapid returns.',
                    'Sugarcane (Co-86032) - Major delta cash crop flourishing in deep alluvial loams.',
                    'Sesame (Til - TMV-7) - Well-suited oilseed for warm sunny weather in lighter delta loams.',
                    'Banana (Poovan / Rasthali) - High profit perennial plantation crop in fertile delta.',
                    'Bitter Gourd (Pavakkai - CO-1) - Fast-yielding vegetable vine with strong market demand.',
                    'Coconut (West Coast Tall) - Coastal and deltaic signature plantation crop.'
                ],
                ta: [
                    'நெல் (ADT-43 / CO-51) - நடப்பு குருவை / சம்பா பருவத்திற்கு ஏற்ற அதிக விளைச்சல் தரும் ரகங்கள்.',
                    'உளுந்து (VBN-8) - குறுகிய காலத்தில் அறுவடைக்கு வரும் தரமான பயறு வகை.',
                    'பாசிப்பயறு (CO-8) - நெல் தரிசு மற்றும் குறுகிய காலத்தில் நல்ல பலன் தரும் பயிர்.',
                    'கரும்பு (Co-86032) - வளமான வண்டல் மண்ணுக்கு ஏற்ற முதன்மை பணப்பயிர்.',
                    'எள் (TMV-7) - குறைந்த நீர்தேவை கொண்ட சிறந்த எண்ணெய் வித்து பயிர்.',
                    'வாழை (பூவன் / ரஸ்தாளி) - டெல்டா பகுதிகளில் ஆண்டு முழுவதும் நல்ல வருமானம் தரும் பழப்பயிர்.',
                    'பாகற்காய் (CO-1) - அதிக சந்தை மதிப்பும் மருத்துவ குணமும் கொண்ட கொடி காய்கறி.',
                    'தென்னை (வெஸ்ட் கோஸ்ட் டால்) - தமிழ்நாட்டின் முதன்மை நீண்டகால தோட்டப்பயிர்.'
                ],
                tip: {
                    en: 'Incorporate green manure (Daincha/Sunnhemp) into paddy fields during puddled soil preparation.',
                    ta: 'நெல் நடவுக்கு முன் தக்கைப்பூண்டு அல்லது சணப்பை போன்ற பசுந்தாள் உரங்களை மடக்கி உழவும்.'
                },
                caution: {
                    en: 'Monitor paddy nurseries for blast and leaf folder activity under humid weather.',
                    ta: 'ஈரப்பதமான வானிலையில் நெல் நாற்றங்காலில் குலைநோய் மற்றும் இலைசுருட்டு புழுவை கண்காணிக்கவும்.'
                }
            }
        },
        kerala: {
            kharif: {
                en: [
                    'Paddy (Uma / Jyothi) - High-performing Virippu season varieties resilient to waterlogging.',
                    'Banana (Nendran / Robusta) - Profitable plantation crop suited for fertile alluvial soils.',
                    'Black Pepper (Panniyur-1) - High-value spice vine flourishing in humid tropical climate.',
                    'Ginger (Maran / Rio-de-Janeiro) - Premium rhizome spice crop suited to monsoon warmth.',
                    'Coconut (Kera Sankara / WCT) - State signature crop thriving in coastal humid conditions.',
                    'Arecanut (South Kanara / Mangala) - Highly remunerative plantation crop for laterite valleys.',
                    'Cardamom (Malabar / Mysore) - Queen of spices suited to high-range shaded plantation microclimates.',
                    'Nutmeg (IISR Viswashree) - Lucrative spice tree intercropped inside coconut/areca gardens.'
                ],
                ml: [
                    'നെല്ല് (ഉമ / ജ്യോതി) - വിരിപ്പ് കൃഷിക്ക് ഏറ്റവും അനുയോജ്യമായ കൂടുതൽ വിളവ് തരുന്ന ഇനങ്ങൾ.',
                    'വാഴ (നേന്ത്രൻ / റോബസ്റ്റ) - നല്ല നീർവാർച്ചയുള്ള മണ്ണിൽ മികച്ച ആദായം തരുന്ന വിള.',
                    'കുരുമുളക് (പന്നിയൂർ-1) - ഈർപ്പമുള്ള കാലാവസ്ഥയിൽ മികച്ച വിളവ് തരുന്ന സുഗന്ധവ്യഞ്ജനം.',
                    'ഇഞ്ചി (മാരൻ / റിയോ ഡി ജനീറോ) - ഉയർന്ന വിപണി മൂല്യമുള്ള സുഗന്ധവ്യഞ്ജന വിള.',
                    'തെങ്ങ് (കേരശങ്കര) - കേരളത്തിന്റെ തനത് പ്രധാന നാണ്യവിള.',
                    'അടയ്ക്ക (മംഗള) - ഉയർന്ന ആദಾಯം നൽകുന്ന പ്രധാന തോട്ടവിള.',
                    'ಏಲಕ್ಕಿ (Malabar) - ತೇವಾಂಶಭರಿತ ನೆರಳಿನ ತೋಟಗಳಿಗೆ ಸೂಕ್ತವಾದ ಮಸಾಲೆ ಬೆಳೆ.',
                    'ജാതിക്ക (വിശ്വശ്രീ) - തെങ്ങിൻ തോപ്പുകളിൽ ഇടവിളയായി നടാവുന്ന മികച്ച വിള.'
                ],
                tip: {
                    en: 'Ensure earthing up and adequate drainage trenches around banana and ginger beds.',
                    ml: 'വാഴയ്ക്കും ഇഞ്ചിക്കും തടങ്ങളിൽ വെള്ളം കെട്ടിക്കിടക്കാതെ ചാലുകൾ കീറി നീർവാർച്ച ഉറപ്പാക്കുക.'
                },
                caution: {
                    en: 'Apply Trichoderma-enriched manure to prevent rhizome rot in ginger during monsoons.',
                    ml: 'ഇഞ്ചിയിൽ മൂടുചീയൽ രോഗം തടയാൻ ട്രൈക്കോഡെർമ ചേർത്ത ചാണകപ്പൊടി ഉപയോഗിക്കുക.'
                }
            }
        }
    };

    // Retrieve region data, fallback to Karnataka if specific region season missing
    const regionData = CROPS_DB[regionKey] || CROPS_DB.karnataka;
    const seasonData = regionData[seasonKey] || regionData.kharif || CROPS_DB.karnataka.kharif;

    // Resolve language text
    const cropsList = seasonData[lang] || seasonData['en'] || CROPS_DB.karnataka.kharif['en'];
    const farmingTip = seasonData.tip?.[lang] || seasonData.tip?.['en'] || CROPS_DB.karnataka.kharif.tip['en'];
    const cautionText = seasonData.caution?.[lang] || seasonData.caution?.['en'] || CROPS_DB.karnataka.kharif.caution['en'];

    const formattedCrops = cropsList.map((crop, idx) => `${idx + 1}. ${crop}`).join('\n');

    // Multilingual Headings
    if (lang === 'kn') {
        return `🌾 **${currentMonth} ತಿಂಗಳಿಗೆ ಶಿಫಾರಸು ಮಾಡಲಾದ ಬೆಳೆಗಳು (${displayLoc}):**\n${formattedCrops}\n\n🌿 **ರೈತರ ಸಲಹೆ:** ${farmingTip}\n\n⚠️ **ಎಚ್ಚರಿಕೆ:** ${cautionText}`;
    }

    if (lang === 'te') {
        return `🌾 **${currentMonth} నెల కొరకు సిఫార్సు చేయబడిన పంటలు (${displayLoc}):**\n${formattedCrops}\n\n🌿 **రైతు సూచన:** ${farmingTip}\n\n⚠️ **హెచ్చరిక:** ${cautionText}`;
    }

    if (lang === 'ta') {
        return `🌾 **${currentMonth} மாதத்திற்கான பரிந்துரைக்கப்பட்ட பயிர்கள் (${displayLoc}):**\n${formattedCrops}\n\n🌿 **விவசாய குறிப்பு:** ${farmingTip}\n\n⚠️ **எச்சரிக்கை:** ${cautionText}`;
    }

    if (lang === 'ml') {
        return `🌾 **${currentMonth} മാസത്തിൽ ശുപാർശ ചെയ്യുന്ന സീസണൽ വിളകൾ (${displayLoc}):**\n${formattedCrops}\n\n🌿 **കർഷക നിർദ്ദേശം:** ${farmingTip}\n\n⚠️ **മുന്നറിയിപ്പ്:** ${cautionText}`;
    }

    if (lang === 'hi') {
        return `🌾 **${currentMonth} के लिए अनुशंसित मौसमी फसलें (${displayLoc}):**\n${formattedCrops}\n\n🌿 **किसान सलाह:** ${farmingTip}\n\n⚠️ **सावधानी:** ${cautionText}`;
    }

    return `🌾 **Recommended Crops for ${currentMonth} (${seasonNameEn} Season - ${displayLoc}):**\n${formattedCrops}\n\n🌿 **Farming Tip:** ${farmingTip}\n\n⚠️ **Caution:** ${cautionText}`;
}

const NEURAL_VOICE_MAP = {
    en: 'en-IN-NeerjaNeural',
    te: 'te-IN-ShrutiNeural',
    kn: 'kn-IN-SapnaNeural',
    hi: 'hi-IN-SwaraNeural',
    ta: 'ta-IN-PallaviNeural',
    ml: 'ml-IN-SobhanaNeural',
    mr: 'mr-IN-AarohiNeural'
};

const TTS_DEGREE_C_WORD = {
    en: ' degrees Celsius',
    te: ' డిగ్రీల సెల్సియస్',
    kn: ' ಡಿಗ್ರಿ ಸೆಲ್ಸಿಯಸ್',
    hi: ' डिग्री सेल्सियस',
    ta: ' டிகிரி செல்சியஸ்',
    ml: ' ഡിഗ്രി സെൽഷ്യസ്',
    mr: ' अंश सेल्सिअस'
};

const TTS_CACHE_TTL_MS = 60 * 60 * 1000;
const TTS_CACHE_MAX_ENTRIES = 80;
const ttsAudioCache = new Map();

function formatSpeechNaturalText(rawText, lang = 'en') {
    const safeLang = NEURAL_VOICE_MAP[lang] ? lang : 'en';
    const degreeWord = TTS_DEGREE_C_WORD[safeLang] || TTS_DEGREE_C_WORD.en;
    let text = String(rawText || '')
        .replace(/[`*_~#>]/g, ' ')
        .replace(/[•|]/g, ', ')
        .replace(/(\d+)\s*°\s*C\b/gi, `$1${degreeWord}`)
        .replace(/(\d+)\s*°/g, safeLang === 'en' ? '$1 degrees' : `$1${degreeWord}`)
        .replace(/\bKVK\b/g, 'K V K')
        .replace(/\bIMD\b/g, 'I M D')
        .replace(/\bNPK\b/g, 'N P K')
        .replace(/\bMSP\b/g, 'M S P')
        .replace(/\bAPMC\b/g, 'A P M C')
        .replace(/\s*\/\s*/g, safeLang === 'en' ? ' or ' : ', ')
        .replace(/\s+/g, ' ')
        .trim();

    if (text.length > 900) {
        const sliced = text.slice(0, 900);
        const lastBreak = Math.max(sliced.lastIndexOf('.'), sliced.lastIndexOf('।'), sliced.lastIndexOf(','));
        text = (lastBreak > 450 ? sliced.slice(0, lastBreak + 1) : sliced).trim();
    }

    // Escape XML reserved characters before SSML wrapping
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function getCachedTtsAudio(key) {
    const entry = ttsAudioCache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > TTS_CACHE_TTL_MS) {
        ttsAudioCache.delete(key);
        return null;
    }
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, entry);
    return entry.buffer;
}

function setCachedTtsAudio(key, buffer) {
    if (!buffer || !buffer.length) return;
    ttsAudioCache.set(key, { buffer, createdAt: Date.now() });
    while (ttsAudioCache.size > TTS_CACHE_MAX_ENTRIES) {
        const oldestKey = ttsAudioCache.keys().next().value;
        ttsAudioCache.delete(oldestKey);
    }
}

async function synthesizeNeuralSpeech({ text, lang = 'en', rate = '-5%' }) {
    const safeLang = NEURAL_VOICE_MAP[lang] ? lang : 'en';
    const voice = NEURAL_VOICE_MAP[safeLang];
    const safeRate = typeof rate === 'string' && /^[+-]?\d{1,2}%$/.test(rate.trim()) ? rate.trim() : '-5%';

    const tts = new MsEdgeTTS();
    const TTS_TIMEOUT_MS = 3000;

    return new Promise(async (resolve, reject) => {
        let settled = false;
        const chunks = [];
        const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            try { tts.close(); } catch (_) {}
            reject(new Error('Neural TTS synthesis timed out after 3000ms'));
        }, TTS_TIMEOUT_MS);

        const finishWithError = (err) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { tts.close(); } catch (_) {}
            reject(err);
        };

        try {
            await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
            if (settled) return;
            const { audioStream } = tts.toStream(text, { rate: safeRate });
            audioStream.on('data', (chunk) => chunks.push(chunk));
            audioStream.on('error', finishWithError);
            audioStream.on('end', () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                try { tts.close(); } catch (_) {}
                const buffer = Buffer.concat(chunks);
                if (!buffer.length) {
                    return reject(new Error('Neural TTS returned empty audio'));
                }
                resolve({ buffer, voice });
            });
        } catch (err) {
            finishWithError(err);
        }
    });
}

router.post('/tts', ttsLimiter, async (req, res) => {
    try {
        const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
        const lang = NEURAL_VOICE_MAP[req.body?.lang] ? req.body.lang : 'en';
        const rate = typeof req.body?.rate === 'string' ? req.body.rate : '-5%';
        const formattedText = formatSpeechNaturalText(rawText, lang);

        if (!formattedText || formattedText.length < 2) {
            return res.status(400).json({ success: false, error: 'Speech text is required.' });
        }

        const voice = NEURAL_VOICE_MAP[lang];
        const cacheKey = `${lang}|${rate}|${formattedText}`;
        const cached = getCachedTtsAudio(cacheKey);
        if (cached) {
            res.set({
                'Content-Type': 'audio/mpeg',
                'Cache-Control': 'private, max-age=3600',
                'X-TTS-Voice': voice,
                'X-TTS-Cache': 'HIT'
            });
            return res.send(cached);
        }

        const { buffer } = await synthesizeNeuralSpeech({ text: formattedText, lang, rate });
        setCachedTtsAudio(cacheKey, buffer);

        res.set({
            'Content-Type': 'audio/mpeg',
            'Cache-Control': 'private, max-age=3600',
            'X-TTS-Voice': voice,
            'X-TTS-Cache': 'MISS'
        });
        return res.send(buffer);
    } catch (err) {
        console.error('Neural TTS error:', err.message);
        return res.status(502).json({ success: false, error: 'Neural voice temporarily unavailable' });
    }
});

router.stripReasoningText = stripReasoningText;
router.normalizeCategory = normalizeCategory;
router.getBuiltinSeasonalFallback = getBuiltinSeasonalFallback;
router.formatSpeechNaturalText = formatSpeechNaturalText;
module.exports = router;