const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const axios = require('axios');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
const { getAgronomicRecommendations, AGRONOMIC_CROP_DATABASE } = require('../services/agronomicEngine');
const { searchAgriculturalVideos } = require('../services/youtubeService');
const { callWithProviders } = require('../services/llmProviderService');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');

// AI rate limiter (per-farmer when authenticated, per-IP fallback)
const aiLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: process.env.NODE_ENV === 'production' ? 30 : 120,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many AI requests. Please wait a bit before asking again.' },
    standardHeaders: true,
    legacyHeaders: false
});

const ttsLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 60,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many audio playback requests. Please wait a moment and try again.' },
    standardHeaders: true,
    legacyHeaders: false
});

const youtubeLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 40,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many video recommendation lookups. Please try again later.' },
    standardHeaders: true,
    legacyHeaders: false
});

const feedbackLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 60,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many feedback submissions. Please try again later.' },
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

// Mandi context & dynamic commodity discovery caches
const mandiContextCache = new Map();
const MANDI_CACHE_TTL = 15 * 60 * 1000; // 15 mins
const mandiCommodityCatalogCache = { list: null, timestamp: 0 };
const MANDI_CATALOG_TTL = 60 * 60 * 1000; // 1 hour

function normalizeCommodityAlias(name) {
    return String(name || '')
        .toLowerCase()
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^a-z0-9\s-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

async function loadDistinctMandiCommodities() {
    if (mandiCommodityCatalogCache.list && (Date.now() - mandiCommodityCatalogCache.timestamp) < MANDI_CATALOG_TTL) {
        return mandiCommodityCatalogCache.list;
    }
    try {
        const res = await query(
            `SELECT DISTINCT commodity FROM market_prices WHERE commodity IS NOT NULL AND TRIM(commodity) <> '' ORDER BY commodity ASC LIMIT 400`
        );
        const list = (res.rows || [])
            .map(r => String(r.commodity || '').trim())
            .filter(Boolean);
        if (list.length > 0) {
            mandiCommodityCatalogCache.list = list;
            mandiCommodityCatalogCache.timestamp = Date.now();
        }
        return list;
    } catch (_) {
        return mandiCommodityCatalogCache.list || [];
    }
}

const REGIONAL_DB_COMMODITY_ALIASES = {
    garlic: ['garlic', 'వెల్లుల్లి', 'ಬೆಳ್ಳುಳ್ಳಿ', 'लहसुन', 'लसूण', 'பூண்டு', 'വെളുത്തുള്ളി'],
    grapes: ['grape', 'grapes', 'ద్రాక్ష', 'ದ್ರಾಕ್ಷಿ', 'अंगूर', 'द्राक्षे', 'திராட்சை', 'മുന്തിരി'],
    cabbage: ['cabbage', 'క్యాబేజీ', 'ಎಲೆಕೋಸು', 'पत्तागोभी', 'गोभी', 'कोबी', 'முட்டைக்கோஸ்', 'കാബേജ്'],
    cauliflower: ['cauliflower', 'కాలీఫ్లవర్', 'ಹೂಕೋಸು', 'फूलगोभी', 'फ्लॉवर', 'காலிஃபிளவர்'],
    carrot: ['carrot', 'క్యారెట్', 'ಕ್ಯಾರೆಟ್', 'गाजर', 'கேரட்', 'കാരറ്റ്'],
    ginger: ['ginger', 'అల్లం', 'ಶುಂಠಿ', 'अदरक', 'आले', 'இஞ்சி', 'ഇഞ്ചി'],
    apple: ['apple', 'ఆపిల్', 'ಸೇಬು', 'सेब', 'सफरचंद', 'ஆப்பிள்', 'ആപ്പിൾ'],
    pomegranate: ['pomegranate', 'దానిమ్మ', 'ದಾಳಿಂಬೆ', 'अनार', 'डाळिंब', 'மாதுளை', 'മാതളം'],
    coriander: ['coriander', 'కొత్తిమీర', 'ಕೊತ್ತಂಬರಿ', 'धनिया', 'कोथिंबीर', 'கொத்தமல்லி'],
    lemon: ['lemon', 'lime', 'నిమ్మ', 'ನಿಂಬೆ', 'नींबू', 'लिंबू', 'எலுமிச்சை'],
    mustard: ['mustard', 'ఆవాలు', 'ಸಾಸಿವೆ', 'सरसों', 'मोहरी', 'கடுகு', 'കടുക്']
};

function detectDynamicMandiCommodity(text, commodities = []) {
    if (!text || typeof text !== 'string' || !Array.isArray(commodities) || commodities.length === 0) return null;
    const lower = text.toLowerCase();
    const candidates = [];

    for (const rawName of commodities) {
        const trimmed = String(rawName || '').trim();
        if (!trimmed) continue;
        const base = normalizeCommodityAlias(trimmed);
        const variants = new Set([trimmed.toLowerCase(), base]);
        if (base && /^[a-z\s-]+$/.test(base) && base.length >= 3) {
            if (!base.endsWith('s')) variants.add(`${base}s`);
            if (!base.endsWith('es')) variants.add(`${base}es`);
            if (base.endsWith('s') && base.length > 4) variants.add(base.slice(0, -1));
        }
        const regList = REGIONAL_DB_COMMODITY_ALIASES[base];
        if (regList) regList.forEach(r => variants.add(r));

        for (const v of variants) {
            if (v && v.length >= 2 && containsCropTerm(lower, v)) {
                candidates.push({ rawName: trimmed, matchedTerm: v, exactBoost: lower.includes(trimmed.toLowerCase()) ? 1 : 0 });
            }
        }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (b.matchedTerm.length - a.matchedTerm.length) || (b.exactBoost - a.exactBoost));
    const best = candidates[0].rawName;
    const baseLabel = best.replace(/\s*\([^)]+\)\s*$/, '').trim();
    return { id: best.toLowerCase(), rawCommodity: best, names: { en: baseLabel || best } };
}

function extractRequestedCommodityName(cleanMsg = '') {
    const raw = String(cleanMsg || '').trim();
    if (!raw) return '';
    const stripped = raw
        .replace(/['’]s\b/gi, ' ')
        .replace(/[?!.,'’"]/g, ' ')
        .replace(/\b(what|is|are|the|current|today|todays|latest|live|present|rate|rates|price|prices|cost|mandi|market|apmc|bhav|quintal|per|kg|for|of|in|at|near|me|my|district|state|india|please|tell|give|show|check|can|you|could|i|get|know|about|now|also|then|again|only|its|this|that)\b/gi, ' ')
        .replace(/(ధర|ధరలు|మండి|మార్కెట్|ఎంత|ఈరోజు|బెಲೆ|ಬೆಲೆ|ದರ|ದರಗಳು|ಮಂಡಿ|ಎಷ್ಟು|भाव|मंडी|बाजार|दर|क्या|आज|விலை|சந்தை|என்ன|വില|മണ്ഡി|എത്ര|बाजारभाव|भाव|आजचा)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    // Strip trailing in-message location phrases (e.g., "in Pune Maharashtra")
    const withoutGeo = stripped.replace(/\b(?:in|at|from)\s+[a-z\s,]+$/i, '').trim();
    const candidate = withoutGeo || stripped;
    if (candidate && /^[\p{L}\p{M}\s-]{2,40}$/u.test(candidate)) {
        return candidate.replace(/\b\w/g, c => c.toUpperCase());
    }
    return '';
}

const MANDI_FRESHNESS_THRESHOLD_DAYS = 14;

function formatLocalYmd(d) {
    if (!d) return '';
    if (typeof d === 'string') {
        const m = d.match(/^(\d{4}-\d{2}-\d{2})/);
        if (m) return m[1];
    }
    const parsed = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(parsed.getTime())) return String(d).slice(0, 10);
    // Use local calendar parts so midnight local Date objects never shift back 1 day in UTC
    const y = parsed.getFullYear();
    const mo = String(parsed.getMonth() + 1).padStart(2, '0');
    const da = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${mo}-${da}`;
}

function computeMandiAgeDays(ymdStr) {
    if (!ymdStr || !/^\d{4}-\d{2}-\d{2}$/.test(ymdStr)) return null;
    const [y, m, d] = ymdStr.split('-').map(Number);
    const now = new Date();
    const recUtc = Date.UTC(y, m - 1, d);
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.max(0, Math.round((todayUtc - recUtc) / (24 * 60 * 60 * 1000)));
}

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
    const langName = lang === 'kn' ? 'Kannada' : lang === 'ta' ? 'Tamil' : lang === 'te' ? 'Telugu' : lang === 'ml' ? 'Malayalam' : lang === 'hi' ? 'Hindi' : 'English';
    const langInstruction = lang && lang !== 'en'
        ? `CRITICAL: Respond 100% in ${langName} (${lang}) native script. Never output English sentences, translator apologies, or foreign scripts.`
        : '';

    const fullPrompt = langInstruction ? `${langInstruction}\n\n${prompt}` : prompt;

    const result = await callWithProviders({
        messages: [{ role: 'user', content: fullPrompt }],
        maxTokens: 1400,
        temperature: 0.3,
        preferredModel,
        budgetMs: 14000,
        perModelTimeoutMs: 7500,
        validateResponse: (content) => {
            const cleaned = stripReasoningText(content);
            if (isCleanRegionalOutput(cleaned, lang)) {
                return { valid: true, value: cleaned };
            }
            console.warn(`AI output rejected by language/quality guard for lang=${lang}`);
            return { valid: false, reason: 'quality_guard' };
        }
    });

    if (result.ok) {
        return {
            text: result.validated,
            provider: result.provider,
            model: result.model,
            fallbackReason: null
        };
    }

    return {
        text: null,
        provider: 'offline-agronomy',
        model: null,
        fallbackReason: result.fallbackReason || 'ai_unavailable'
    };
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

        const cleanState = String(state || '').trim();
        const cleanDistrict = String(district || '').trim();
        const cacheKey = `${cleanCrop.toLowerCase()}_${cleanState.toLowerCase()}_${cleanDistrict.toLowerCase()}`;
        const cached = mandiContextCache.get(cacheKey);
        if (cached && (Date.now() - cached.timestamp) < MANDI_CACHE_TTL) {
            return cached.data;
        }

        const runMandiQuery = async (exactOnly, targetState, targetDistrict = '') => {
            const params = exactOnly ? [cleanCrop] : [`%${cleanCrop}%`, `${cleanCrop}(%`];
            let sql = exactOnly
                ? `
                    SELECT market, district, state, commodity, variety, min_price, max_price, modal_price, arrival_date
                    FROM market_prices
                    WHERE LOWER(TRIM(commodity)) = LOWER($1)
                      AND modal_price IS NOT NULL AND modal_price > 0
                `
                : `
                    SELECT market, district, state, commodity, variety, min_price, max_price, modal_price, arrival_date
                    FROM market_prices
                    WHERE LOWER(commodity) LIKE LOWER($1)
                      AND modal_price IS NOT NULL AND modal_price > 0
                `;
            let pIdx = params.length + 1;

            if (targetState) {
                sql += ` AND (LOWER(state) = LOWER($${pIdx}) OR LOWER(state) LIKE LOWER($${pIdx + 1}))`;
                params.push(targetState, `%${targetState}%`);
                pIdx += 2;
            }
            if (targetDistrict) {
                sql += ` AND (LOWER(district) = LOWER($${pIdx}) OR LOWER(district) LIKE LOWER($${pIdx + 1}) OR LOWER(market) LIKE LOWER($${pIdx + 1}))`;
                params.push(targetDistrict, `%${targetDistrict}%`);
                pIdx += 2;
            }

            sql += exactOnly
                ? ` ORDER BY arrival_date DESC, modal_price DESC LIMIT 6`
                : ` ORDER BY CASE WHEN LOWER(commodity) LIKE LOWER($2) THEN 0 ELSE 1 END ASC, arrival_date DESC, modal_price DESC LIMIT 6`;

            return await query(sql, params);
        };

        const runWithGeoCascade = async (exactOnly) => {
            if (cleanState && cleanDistrict) {
                const resDistrict = await runMandiQuery(exactOnly, cleanState, cleanDistrict);
                if (resDistrict.rows && resDistrict.rows.length > 0) return { res: resDistrict, scope: 'district' };
            }
            if (cleanState) {
                const resState = await runMandiQuery(exactOnly, cleanState, '');
                if (resState.rows && resState.rows.length > 0) return { res: resState, scope: 'state' };
            }
            if (cleanDistrict && !cleanState) {
                const resDistOnly = await runMandiQuery(exactOnly, '', cleanDistrict);
                if (resDistOnly.rows && resDistOnly.rows.length > 0) return { res: resDistOnly, scope: 'district' };
            }
            const resNational = await runMandiQuery(exactOnly, '', '');
            const scope = (cleanState || cleanDistrict) ? 'national_fallback' : 'national';
            return { res: resNational, scope };
        };

        // 1. Prefer exact commodity match first so "Sweet Potato" never ranks above "Potato"
        let matched = await runWithGeoCascade(true);

        // 2. Fall back to partial matching only when no exact commodity record exists (e.g., Paddy -> Paddy(Common))
        if (!matched.res?.rows || matched.res.rows.length === 0) {
            matched = await runWithGeoCascade(false);
        }

        const res = matched.res;
        if (res && res.rows && res.rows.length > 0) {
            const validRows = res.rows.filter(r => parseFloat(r.modal_price) > 0);
            if (validRows.length === 0) {
                return {
                    available: false,
                    message: 'No verified non-zero mandi price records found for this commodity in recent arrivals.'
                };
            }
            const validPrices = validRows.map(r => parseFloat(r.modal_price));
            const avgModal = Math.round(validPrices.reduce((a, b) => a + b, 0) / validPrices.length);
            const minPrices = validRows.map(r => parseFloat(r.min_price) || 0).filter(p => p > 0);
            const maxPrices = validRows.map(r => parseFloat(r.max_price) || 0).filter(p => p > 0);
            const minPrice = minPrices.length > 0 ? Math.min(...minPrices) : null;
            const maxPrice = maxPrices.length > 0 ? Math.max(...maxPrices) : null;

            const latestArrivalYmd = formatLocalYmd(validRows[0].arrival_date);
            const ageDays = computeMandiAgeDays(latestArrivalYmd);
            const isStale = ageDays !== null && ageDays > MANDI_FRESHNESS_THRESHOLD_DAYS;

            const marketSnippets = validRows
                .slice(0, 3)
                .map(r => `${r.market} (${r.district || r.state}, ${formatLocalYmd(r.arrival_date) || 'latest'}): ₹${r.modal_price}/Qtl [${r.variety || 'Standard'}]`)
                .join(' | ');

            const result = {
                available: true,
                commodityMatched: validRows[0].commodity,
                avgModalPrice: `₹${avgModal} / Quintal`,
                priceRange: minPrice && maxPrice ? `₹${minPrice} - ₹${maxPrice} / Quintal` : `₹${avgModal} / Quintal`,
                unit: '₹ / Quintal',
                source: 'AGMARKNET / PostgreSQL market_prices',
                sampleMandiPrices: marketSnippets,
                latestArrivalDate: latestArrivalYmd,
                ageDays,
                isStale,
                freshnessThresholdDays: MANDI_FRESHNESS_THRESHOLD_DAYS,
                recordsCount: validRows.length,
                matchedScope: matched.scope,
                stateFiltered: cleanState,
                districtFiltered: cleanDistrict
            };

            mandiContextCache.set(cacheKey, { data: result, timestamp: Date.now() });
            return result;
        }
    } catch (err) {
        console.warn('⚠️ Mandi context fetch in AI advisory:', err.message);
    }
    return {
        available: false,
        message: 'No verified mandi price record found for this commodity in recent database arrivals. Market rates may vary locally.'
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
            const cachedText = typeof cachedAdvice === 'string' ? cachedAdvice : cachedAdvice.advice;
            return res.json({
                advice: cachedText,
                source: 'cache',
                degraded: false,
                provider: (typeof cachedAdvice === 'object' && cachedAdvice.provider) || 'cache',
                model: (typeof cachedAdvice === 'object' && cachedAdvice.model) || null,
                _cached: true
            });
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

        const aiRes = await callAI(prompt, language);
        let adviceText = aiRes?.text || null;
        const usedAi = Boolean(adviceText);
        const adviceProvider = usedAi ? aiRes.provider : 'offline-agronomy';
        const adviceModel = usedAi ? aiRes.model : null;
        const adviceFallbackReason = usedAi ? null : (aiRes?.fallbackReason || 'ai_unavailable');

        if (!adviceText) {
            adviceText = generateOfflineFallback(weatherData, cropInfo, language, locName);
        }

        if (usedAi && adviceText) {
            setInAiCache(cacheKey, { advice: adviceText, provider: adviceProvider, model: adviceModel });
        }

        if (req.farmerId) {
            Farmer.logActivity(req.farmerId, 'AI_ADVISORY', { 
                query: (message || '').substring(0, 100), 
                crop: cropInfo 
            }).catch(() => {});
        }

        res.json({
            advice: adviceText,
            source: usedAi ? 'ai' : 'fallback',
            degraded: !usedAi,
            provider: adviceProvider,
            model: adviceModel,
            fallbackReason: adviceFallbackReason
        });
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

                const logSeasonalAiFailure = ({ model, statusCode, durationMs, emptyContent }) => {
                    console.warn('[seasonal-ai-failure]', JSON.stringify({
                        model: String(model || 'unknown'),
                        statusCode: statusCode ?? null,
                        durationMs: Number.isFinite(durationMs) ? durationMs : null,
                        emptyContent: Boolean(emptyContent)
                    }));
                };

                const aiController = new AbortController();
                const AI_CUTOFF_MS = 15000;
                let cutoffTimer = null;
                let timedOut = false;

                const timeoutPromise = new Promise((resolve) => {
                    cutoffTimer = setTimeout(() => {
                        timedOut = true;
                        try { aiController.abort(); } catch (_) {}
                        resolve({ ok: false, fallbackReason: 'timeout' });
                    }, AI_CUTOFF_MS);
                });

                const llmPromise = callWithProviders({
                    messages: [{ role: 'user', content: prompt }],
                    maxTokens: 1200,
                    temperature: 0.3,
                    jsonMode: true,
                    budgetMs: AI_CUTOFF_MS - 400,
                    perModelTimeoutMs: AI_CUTOFF_MS - 500,
                    externalSignal: aiController.signal,
                    validateResponse: (rawContent) => {
                        const validated = validateAndCleanStructuredResponse(rawContent, fallbackData);
                        if (validated.usedFallback) {
                            return { valid: false, reason: 'invalid_json' };
                        }
                        return { valid: true, value: validated };
                    },
                    onAttemptFailure: ({ model, statusCode, durationMs, emptyContent }) => {
                        logSeasonalAiFailure({ model, statusCode, durationMs, emptyContent });
                    }
                });

                const llmOutcome = await Promise.race([llmPromise, timeoutPromise]);
                clearTimeout(cutoffTimer);

                if (llmOutcome.fallbackReason === 'not_configured') {
                    logSeasonalAiFailure({
                        model: 'none',
                        statusCode: 'NO_API_KEY',
                        durationMs: 0,
                        emptyContent: true
                    });
                }

                if (!llmOutcome.ok || !llmOutcome.validated) {
                    return res.json({
                        success: true,
                        summary: fallbackData.summary,
                        crops: fallbackData.crops,
                        recommendation: fallbackData.summary,
                        source: 'non_ai_fallback',
                        provider: 'offline-agronomy',
                        aiTimedOut: timedOut || llmOutcome.fallbackReason === 'timeout',
                        aiFailed: true
                    });
                }

                const validated = llmOutcome.validated;

                const aiPayload = {
                    summary: validated.summary,
                    crops: validated.crops,
                    source: 'ai',
                    provider: llmOutcome.provider || 'openrouter',
                    model: llmOutcome.model || null
                };

                // Cache ONLY genuine successful AI answers in memory & PostgreSQL seasonal_cache
                setSeasonalMemCache(seasonalCacheKey, aiPayload);
                await setSeasonalDbCache(seasonalCacheKey, aiPayload);

                res.json({
                    success: true,
                    summary: aiPayload.summary,
                    crops: aiPayload.crops,
                    recommendation: aiPayload.summary,
                    source: 'ai',
                    provider: aiPayload.provider,
                    model: aiPayload.model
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
function formatWeatherCompact(weatherData, lang = 'en') {
    const labels = {
        en: { normal: 'Normal seasonal conditions', temp: 'Temp', hum: 'Humidity', wind: 'Wind' },
        kn: { normal: 'ಸಾಮಾನ್ಯ ಹವಾಮಾನ', temp: 'ತಾಪಮಾನ', hum: 'ತೇವಾಂಶ', wind: 'ಗಾಳಿ' },
        te: { normal: 'సాధారణ వాతావరణం', temp: 'ఉష్ణోగ్రత', hum: 'తేమ', wind: 'గాలి' },
        hi: { normal: 'सामान्य मौसमी स्थिति', temp: 'तापमान', hum: 'नमी', wind: 'हवा' },
        ta: { normal: 'இயல்பான வானிலை', temp: 'வெப்பநிலை', hum: 'ஈரப்பதம்', wind: 'காற்று' },
        ml: { normal: 'സാധാരണ കാലാവസ്ഥ', temp: 'താപനില', hum: 'ഈർപ്പം', wind: 'കാറ്റ്' },
        mr: { normal: 'सामान्य हवामान', temp: 'तापमान', hum: 'आर्द्रता', wind: 'वारा' }
    };
    const l = labels[lang] || labels.en;
    if (!weatherData || typeof weatherData !== 'object') return l.normal;
    const temp = weatherData.main?.temp != null ? `${Math.round(weatherData.main.temp)}°C` : (weatherData.temp != null ? `${weatherData.temp}°C` : '');
    const humidity = weatherData.main?.humidity != null ? `${weatherData.main.humidity}%` : (weatherData.humidity != null ? `${weatherData.humidity}%` : '');
    const wind = weatherData.wind?.speed != null ? `${Math.round(weatherData.wind.speed * 3.6)} km/h` : (weatherData.windSpeedKmH != null ? `${weatherData.windSpeedKmH} km/h` : '');
    const parts = [temp ? `${l.temp}: ${temp}` : '', humidity ? `${l.hum}: ${humidity}` : '', wind ? `${l.wind}: ${wind}` : ''].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : l.normal;
}

function containsCropTerm(textLower, term) {
    if (!textLower || !term) return false;
    const t = String(term).trim().toLowerCase();
    if (!t) return false;
    // Require word boundaries for ASCII/Latin terms so "prices" never matches "rice" or "program" -> "gram"
    if (/^[a-z0-9\s-]+$/i.test(t)) {
        const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i').test(textLower);
    }
    return textLower.includes(t);
}

// Helper: Detect crop in user message
function detectCropInText(text) {
    if (!text || typeof text !== 'string') return null;
    const lower = text.toLowerCase();
    if (Array.isArray(AGRONOMIC_CROP_DATABASE)) {
        for (const crop of AGRONOMIC_CROP_DATABASE) {
            if (crop.id && containsCropTerm(lower, crop.id)) return crop;
            if (crop.slug && containsCropTerm(lower, crop.slug)) return crop;
            if (crop.names) {
                for (const n of Object.values(crop.names)) {
                    if (n && containsCropTerm(lower, n)) return crop;
                }
            }
        }
    }
    const synonyms = {
        'sweet potato': 'sweet potato', 'sweet potatoes': 'sweet potato', 'shakarkand': 'sweet potato', 'शकरकंद': 'sweet potato', 'ಗೆಣಸು': 'sweet potato', 'చిలగడదుంప': 'sweet potato', 'रताळे': 'sweet potato',
        'tomato': 'tomato', 'tomatoes': 'tomato', 'tamatar': 'tomato', 'टमाटर': 'tomato', 'ಟೊಮೆಟೊ': 'tomato', 'ಟೊಮೇಟೊ': 'tomato', 'ಟೊಮ್ಯಾಟೊ': 'tomato', 'ಟೊಮೊಟೊ': 'tomato', 'టమోటా': 'tomato', 'టమాట': 'tomato', 'టొమాటో': 'tomato', 'தக்காளி': 'tomato', 'തക്കാളി': 'tomato', 'टोमॅटो': 'tomato',
        'chilli': 'chilli', 'chillies': 'chilli', 'chili': 'chilli', 'chilies': 'chilli', 'mirchi': 'chilli', 'मिर्च': 'chilli', 'मिर्ची': 'chilli', 'ಮೆಣಸಿನಕಾಯಿ': 'chilli', 'ಮೆಣಸು': 'chilli', 'మిరప': 'chilli', 'మిర్చి': 'chilli', 'మిరపకాయ': 'chilli', 'மிளகாய்': 'chilli', 'മുളക്': 'chilli', 'मिरची': 'chilli',
        'onion': 'onion', 'onions': 'onion', 'pyaz': 'onion', 'प्याज': 'onion', 'ಈರುಳ್ಳಿ': 'onion', 'ಉಳ್ಳಾಗಡ್ಡಿ': 'onion', 'ఉల్లిపాయ': 'onion', 'ఉల్లిగడ్డ': 'onion', 'ఉల్లి': 'onion', 'வெங்காயம்': 'onion', 'ഉള്ളി': 'onion', 'कांदा': 'onion',
        'potato': 'potato', 'potatoes': 'potato', 'aloo': 'potato', 'आलू': 'potato', 'ಆಲೂಗಡ್ಡೆ': 'potato', 'ಆಲೂಗೆಡ್ಡೆ': 'potato', 'ಬಟಾಟೆ': 'potato', 'బంగాళదుంప': 'potato', 'బంగాళాదుంప': 'potato', 'ఆలుగడ్డ': 'potato', 'உருளைக்கிழங்கு': 'potato', 'ഉരുളക്കിഴങ്ങ്': 'potato', 'बटाटा': 'potato',
        'wheat': 'wheat', 'wheats': 'wheat', 'gehu': 'wheat', 'गेहूं': 'wheat', 'गेहूँ': 'wheat', 'ಗೋಧಿ': 'wheat', 'గోధుమ': 'wheat', 'గోధుమలు': 'wheat', 'கோதுமை': 'wheat', 'ഗോതമ്പ്': 'wheat', 'गहू': 'wheat',
        'paddy': 'paddy', 'rice': 'paddy', 'dhan': 'paddy', 'धान': 'paddy', 'चावल': 'paddy', 'ಭತ್ತ': 'paddy', 'ಬತ್ತ': 'paddy', 'ಅಕ್ಕಿ': 'paddy', 'వరి': 'paddy', 'వడ్లు': 'paddy', 'బియ్యం': 'paddy', 'நெல்': 'paddy', 'നെല്ല്': 'paddy', 'भात': 'paddy',
        'ragi': 'ragi', 'finger millet': 'ragi', 'millets': 'ragi', 'रागी': 'ragi', 'ರಾಗಿ': 'ragi', 'రాగులు': 'ragi', 'రాగి': 'ragi', 'கேழ்வரகு': 'ragi', 'റാഗി': 'ragi', 'नाचणी': 'ragi',
        'cotton': 'cotton', 'kapas': 'cotton', 'कपास': 'cotton', 'ಹತ್ತಿ': 'cotton', 'పత్తి': 'cotton', 'ప్రత్తి': 'cotton', 'பருத்தி': 'cotton', 'പരുത്തി': 'cotton', 'कापूस': 'cotton',
        'maize': 'maize', 'corn': 'maize', 'makka': 'maize', 'मक्का': 'maize', 'ಮೆಕ್ಕೆಜೋಳ': 'maize', 'ಜೋಳ': 'maize', 'మొక్కజొన్న': 'maize', 'మొక్కజొన్నలు': 'maize', 'மக்காச்சோளம்': 'maize', 'ചോളം': 'maize', 'मका': 'maize',
        'sugarcane': 'sugarcane', 'ganna': 'sugarcane', 'गन्ना': 'sugarcane', 'ಕಬ್ಬು': 'sugarcane', 'చెరకు': 'sugarcane', 'கரும்பு': 'sugarcane', 'കരിമ്പ്': 'sugarcane', 'ऊस': 'sugarcane',
        'groundnut': 'groundnut', 'groundnuts': 'groundnut', 'peanut': 'groundnut', 'peanuts': 'groundnut', 'मूंगफली': 'groundnut', 'ಕಡಲೆಕಾಯಿ': 'groundnut', 'ಶೇಂಗಾ': 'groundnut', 'వేరుశనగ': 'groundnut', 'వేరుశెనగ': 'groundnut', 'நிலக்கடலை': 'groundnut', 'വേர்க்கடலை': 'groundnut', 'നിലക്കടല': 'groundnut', 'भुईमूग': 'groundnut',
        'banana': 'banana', 'bananas': 'banana', 'केला': 'banana', 'ಬಾಳೆ': 'banana', 'ಬಾಳೆಹಣ್ಣು': 'banana', 'అరటి': 'banana', 'வாழை': 'banana', 'വാഴ': 'banana', 'केळी': 'banana',
        'turmeric': 'turmeric', 'haldi': 'turmeric', 'हल्दी': 'turmeric', 'ಅರಿಶಿನ': 'turmeric', 'ಪಸುಪು': 'turmeric', 'పసుపు': 'turmeric', 'மஞ்சள்': 'turmeric', 'മഞ്ഞൾ': 'turmeric', 'हळद': 'turmeric',
        'soybean': 'soybean', 'soybeans': 'soybean', 'soyabean': 'soybean', 'soyabeans': 'soybean', 'सोयाबीन': 'soybean', 'ಸೋಯಾಬೀನ್': 'soybean', 'సోయాబీన్': 'soybean', 'సోయా': 'soybean', 'सॉयाबीन': 'soybean',
        'brinjal': 'brinjal', 'brinjals': 'brinjal', 'eggplant': 'brinjal', 'eggplants': 'brinjal', 'baingan': 'brinjal', 'बैंगन': 'brinjal', 'ಬದನೆಕಾಯಿ': 'brinjal', 'ಬದನೆ': 'brinjal', 'వంకాయ': 'brinjal', 'கத்திரிக்காய்': 'brinjal', 'വഴുതന': 'brinjal', 'वांगी': 'brinjal',
        'okra': 'okra', 'okras': 'okra', 'bhindi': 'okra', 'भिंडी': 'okra', 'ಬೆಂಡೆಕಾಯಿ': 'okra', 'ಬೆಂಡೆ': 'okra', 'బెండకాయ': 'okra', 'வெண்டைக்காய்': 'okra', 'വെണ്ടയ്ക്ക': 'okra', 'भेंडी': 'okra',
        'mango': 'mango', 'mangoes': 'mango', 'mangos': 'mango', 'aam': 'mango', 'आम': 'mango', 'ಮಾವು': 'mango', 'మామిడి': 'mango', 'மாம்பழம்': 'mango', 'മാങ്ങ': 'mango', 'आंबा': 'mango',
        'coconut': 'coconut', 'coconuts': 'coconut', 'nariyal': 'coconut', 'नारियल': 'coconut', 'ತೆಂಗು': 'coconut', 'ತೆಂಗಿನಕಾಯಿ': 'coconut', 'కొబ్బరి': 'coconut', 'தென்னை': 'coconut', 'തെങ്ങ്': 'coconut', 'नारळ': 'coconut'
    };
    const fallbackCropNames = {
        'sweet potato': { en: 'Sweet Potato', kn: 'ಗೆಣಸು', te: 'చిలగడదుంప', hi: 'शकरकंद', ta: 'சர்க்கரைவள்ளிக் கிழங்கு', ml: 'മധുരക്കിഴങ്ങ്', mr: 'रताळे' },
        banana: { en: 'Banana', kn: 'ಬಾಳೆ', te: 'అరటి', hi: 'केला', ta: 'வாழை', ml: 'വാഴ', mr: 'केळी' },
        turmeric: { en: 'Turmeric', kn: 'ಅರಿಶಿನ', te: 'పసుపు', hi: 'हल्दी', ta: 'மஞ்சள்', ml: 'മഞ്ഞൾ', mr: 'हळद' },
        soybean: { en: 'Soybean', kn: 'ಸೋಯಾಬೀನ್', te: 'సోయాబీన్', hi: 'सोयाबीन', ta: 'சோயாபீன்', ml: 'സോയാബീൻ', mr: 'सोयाबीन' },
        brinjal: { en: 'Brinjal', kn: 'ಬದನೆಕಾಯಿ', te: 'వంకాయ', hi: 'बैंगन', ta: 'கத்திரிக்காய்', ml: 'വഴുതന', mr: 'वांगी' },
        okra: { en: 'Okra', kn: 'ಬೆಂಡೆಕಾಯಿ', te: 'బెండకాయ', hi: 'भिंडी', ta: 'வெண்டைக்காய்', ml: 'വെണ്ടയ്ക്ക', mr: 'भेंडी' },
        mango: { en: 'Mango', kn: 'ಮಾವು', te: 'మామిడి', hi: 'आम', ta: 'மாம்பழம்', ml: 'മാങ്ങ', mr: 'आंबा' },
        coconut: { en: 'Coconut', kn: 'ತೆಂಗು', te: 'కొబ్బరి', hi: 'नारियल', ta: 'தென்னை', ml: 'തെങ്ങ്', mr: 'नारळ' }
    };
    for (const [syn, targetId] of Object.entries(synonyms)) {
        if (containsCropTerm(lower, syn)) {
            if (Array.isArray(AGRONOMIC_CROP_DATABASE)) {
                const found = AGRONOMIC_CROP_DATABASE.find(c => c.id === targetId || c.slug === targetId);
                if (found) return found;
            }
            return { id: targetId, names: fallbackCropNames[targetId] || { en: targetId.charAt(0).toUpperCase() + targetId.slice(1) } };
        }
    }
    return null;
}

const GREETING_ONLY_RE = /^(hi|hello|hey|namaste|namaskara|namaskaram|good morning|good afternoon|good evening|vanakkam|ನಮಸ್ಕಾರ|ಹಲೋ|నమస్కారం|హలో|नमस्ते|प्रणाम|हेलो|வணக்கம்|നമസ്കാരം|नमस्कार)[!.,\s?]*$/i;
const CHAT_AGRI_DOMAIN_RE = /(crop|farm|soil|seed|pest|disease|insect|fungus|blight|curl|borer|aphid|thrips|whitefly|mite|spray|pesticide|fungicide|insecticide|herbicide|chemical|fertilizer|urea|dap|npk|potash|compost|manure|harvest|weather|rain|monsoon|yield|tractor|drip|mulch|weed|nursery|sapling|mandi|price|rate|market|bhav|leaf|leaves|stem|root|fruit|flower|nitrogen|phosphorus|potassium|drainage|irrigation|organic|neem|krishi|kisan|ಕೃಷಿ|ಬೆಳೆ|ಮಣ್ಣು|ರೋಗ|ಕೀಟ|ಗೊಬ್ಬರ|ಬೀಜ|ನೀರು|ನೀರಾವರಿ|ಎಲೆ|ಹಣ್ಣು|ಮಾರುಕಟ್ಟೆ|ಬೆಲೆ|ವ್ಯವಸಾಯ|ಔಷಧ|ಸಿಂಪಡಣೆ|వ్యవసాయం|పంట|నేల|తెగులు|తెగుళ్ల|పురుగు|ఎరువు|విత్తనం|నీటిపారుదల|ఆకు|కాయ|ధర|మార్కెట్|పిచికారీ|పురుగుమందు|खेती|फसल|मिट्टी|रोग|कीट|खाद|उर्वरक|बीज|सिंचाई|पत्ती|फल|मंडी|भाव|दवा|कीटनाशक|छिड़काव|पशुपालन|शेत|पीक|खत|பயிர்|மண்|விதை|பூச்சி|நோய்|உரம்|விலை|விള|മണ്ണ്|കീടം|വളം|വില)/i;
const CLEAR_NON_AGRI_RE = /(joke|rocket|space|astronaut|cricket|football|movie|film|actor|actress|song|lyrics|poem|story|python|javascript|java\b|html|css|coding|program|capital of|president|prime minister|homework|math equation|stock market|bitcoin|crypto)/i;

const KVK_CONFIRM_NOTES = {
    te: 'రసాయన మందుల పేరు మరియు ఖచ్చితమైన మోతాదు కోసం తప్పనిసరిగా మీ స్థానిక వ్యవసాయ అధికారి (Agriculture Officer) లేదా కృషి విజ్ఞాన కేంద్రం (KVK) తో నిర్ధారించుకోండి.',
    kn: 'ರಾಸಾಯನಿಕ ಔಷಧದ ಹೆಸರು ಮತ್ತು ನಿಖರ ಪ್ರಮಾಣಕ್ಕಾಗಿ ದಯವಿಟ್ಟು ನಿಮ್ಮ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿ ಅಥವಾ ಕೃಷಿ ವಿಜ್ಞಾನ ಕೇಂದ್ರ (KVK) ದೊಂದಿಗೆ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.',
    hi: 'किसी भी रासायनिक कीटनाशक का नाम व सटीक मात्रा जानने के लिए कृपया अपने स्थानीय कृषि अधिकारी या कृषि विज्ञान केंद्र (KVK) से अवश्य पुष्टि करें।',
    ta: 'ரசாயன மருந்தின் பெயர் மற்றும் சரியான அளவிற்கு உள்ளூர் வேளாண் அதிகாரி அல்லது KVK-வில் கட்டாயம் உறுதிப்படுத்தவும்.',
    ml: 'രാസകീടനാശിനിയുടെ പേരും കൃത്യമായ അളവും പ്രാദേശിക കൃഷി ഓഫീസറുമായോ KVK യുമായോ ഉറപ്പുവരുത്തുക.',
    mr: 'कोणत्याही रासायनिक कीटकनाशकाचे नाव व अचूक प्रमाणासाठी कृपया जवळच्या कृषी अधिकारी किंवा कृषी विज्ञान केंद्र (KVK) कडून खात्री करा.',
    en: 'Always confirm the exact chemical name and dosage with your local Agriculture Officer or Krishi Vigyan Kendra (KVK) before spraying.'
};

const REDACTED_DOSE_LABEL = {
    te: '[మోతాదు: స్థానిక వ్యవసాయ అధికారి / KVK తో నిర్ధారించండి]',
    kn: '[ಪ್ರಮಾಣ: ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿ / KVK ದಿಂದ ಖಚಿತಪಡಿಸಿ]',
    hi: '[मात्रा: स्थानीय कृषि अधिकारी / KVK से पुष्टि करें]',
    ta: '[அளவு: வேளாண் அதிகாரி / KVK மூலம் உறுதிப்படுத்தவும்]',
    ml: '[അളവ്: കൃഷി ഓഫീസർ / KVK വഴി ഉറപ്പാക്കുക]',
    mr: '[प्रमाण: कृषी अधिकारी / KVK कडून तपासा]',
    en: '[exact dose: confirm with Agriculture Officer or KVK]'
};

const SPRAY_OR_CHEMICAL_RE = /(spray|pesticide|fungicide|insecticide|herbicide|chemical|dose|dosage|సింప|పిచికారీ|పురుగుమందు|మందు|మోతాదు|రసాయన|ಸಿಂಪಡ|ಔಷಧ|ಕೀಟನಾಶಕ|ಪ್ರಮಾಣ|ರಾಸಾಯನಿಕ|छिड़क|कीटनाशक|दवा|मात्रा|रसायन|रासायनिक|फवारणी|तेल|தெளி|மருந்து|തളി)/i;
const SPECIFIC_DOSE_RE = /\b\d+(?:[.,]\d+)?(?:\s*[-–to]+\s*\d+(?:[.,]\d+)?)?\s*(?:ml|g|gm|gms|kg|l|litre|liter|cc|ppm|మి\.లీ|మీ\.లీ|గ్రా|గ్రాములు|కిలో|లీటర్|ಮಿ\.ಲೀ|ಗ್ರಾಂ|ಕೆಜಿ|ಲೀಟರ್|मिली|ग्राम|लीटर|किग्रा)\b(?:\s*(?:per|\/|ಪ್ರತಿ|ప్రతి|प्रति)\s*(?:litre|liter|l|acre|ha|tank|లీటర్|ఎకరం|ಲೀಟರ್|ಎಕರೆ|लीटर|एकड़|पंप))?/gi;
const KVK_MENTION_RE = /(kvk|agriculture\s*officer|extension\s*officer|వ్యవసాయ\s*అధికారి|కృషి\s*విజ్ఞాన|కేవీకే|ಕೃಷಿ\s*ಅಧಿಕಾರಿ|ಕೃಷಿ\s*ವಿಜ್ಞಾನ|कृषि\s*अधिकारी|कृषि\s*विज्ञान|வேளாண்\s*அதிகாரி|കൃഷി\s*ഓഫീസർ|कृषी\s*अधिकारी)/i;

// Pre-Harvest Interval (PHI) / post-spray harvest, pluck, pick, consume safety detector
const SPRAY_TREATMENT_RE = /(spray(?:ing|ed)?|pesticide|fungicide|insecticide|herbicide|bactericide|chemical|treatment|medicine|neem|azadirachtin|botanical|bio[\s-]*pesticide|biological|treated|పిచికారీ|మందు|పురుగుమందు|వేప|సింపడ|ಔಷಧ|ಕೀಟನಾಶಕ|ಬೇವಿನ|छिड़क|दवा|कीटनाशक|नीम|स्प्रे|फवारणी|निंबोळी|தெளி|மருந்து|பூச்சிக்கொல்லி|വേപ്പെണ്ണ|തളിച്ച|കീടനാശിനി)/i;
const HARVEST_PLUCK_CONSUME_RE = /(harvest(?:ing)?|pluck(?:ing)?|pick(?:ing)?|collect(?:ing)?|consum(?:e|ing)|eat(?:ing)?|sell(?:ing)?|safe\s*to\s*(?:eat|harvest|pluck|consume)|before\s*harvest|\bphi\b|waiting\s*period|pre[\s-]*harvest|కోయ|కోత|తిన|అమ్మ|కాయలు|కొయ్య|కొయ్|ಕೊಯ್ಲು|ಕೀಳ|ತಿನ್ನ|कटाई|काट|तोड़|खाने|बेचने|அறுவடை|பறி|சாப்பிட|விളവെടു|പറിക്ക|കഴിക്ക|काढणी|तोडणी|खाण)/i;
const WAITING_PHI_RE = /(waiting\s*period|pre[\s-]*harvest\s*interval|\bphi\b|safe\s*to\s*(?:harvest|pluck|pick|collect|eat|consume|sell)|(?:wait(?:ing)?\s*(?:for\s*)?.{0,30}(?:harvest|pluck|pick|collect|eat|consume))|(?:when|how\s*long|how\s*many\s*days|can\s*i|before).{0,65}(?:harvest|pluck|pick|collect|eat|consume).{0,65}(?:spray|pesticide|chemical|treatment|neem|botanical|biological)|(?:how\s*many\s*days|how\s*long).{0,45}wait.{0,35}(?:spray|spraying|pesticide|chemical|fungicide|insecticide|treatment|neem|application)|(?:spray|pesticide|chemical|treatment|neem|botanical|biological).{0,65}(?:harvest|pluck|pick|collect|eat|consume|tomorrow|waiting|before\s*harvest)|(?:precautions?|safety|care).{0,40}(?:after|post)\s*(?:apply(?:ing)?|spray(?:ing)?|using)\s*(?:this|that|the)?\s*(?:treatment|pesticide|chemical|spray|fungicide|insecticide|medicine|neem)|(?:precautions?|safety|care).{0,40}(?:after|post)\s*spraying\b|days?\s*after\s*(?:spray|pesticide|chemical|neem|application)|days?\s*before\s*harvest|(?:neem|botanical|bio[\s-]*pesticide|biological).{0,50}(?:zero\s*waiting|no\s*waiting|harvest\s*(?:immediately|same\s*day|today|tomorrow))|(?:పిచికారీ|మందు|చికిత్స).{0,45}(?:తర్వాత|ఎన్ని\s*రోజుల?|కోయ|తిన|వేచి|జాగ్రత్తలు)|కోతకు\s*ముందు|వేచి\s*ఉండే|(?:ಸಿಂಪಡ|ಔಷಧ|ಚಿಕಿತ್ಸೆ).{0,45}(?:ನಂತರ|ಬಳಿಕ|ಎಷ್ಟು\s*ದಿನ|ಕೊಯ್ಲು|ಕೀಳ|ತಿನ್ನ|ಕಾಯ|ಮುನ್ನೆಚ್ಚರಿಕೆ)|ಕಾಯುವ\s*ಅವಧಿ|(?:दवा|कीटनाशक|छिड़क|स्प्रे|उपचार).{0,45}(?:कटाई|काट|तोड़|खाने|कितने\s*दिन|प्रतीक्षा|इंतजार|सावधान)|प्रतीक्षा\s*अवधि|कटाई\s*से\s*पहले|(?:தெளி|மருந்து).{0,45}(?:அறுவடை|பறி|சாப்பிட|எத்தனை\s*நாள்|எத்தனை\s*நாட்கள்|காத்திரு|முன்னெச்சரிக்கை)|(?:തളിച്ച|കീടനാശിനി).{0,45}(?:വിളവെടു|പറിക്ക|കഴിക്ക|എത്ര\s*ദിവസം|കാത്തിരിപ്പ്|മുൻകരുതൽ)|(?:फवारणी|कीटकनाशक|औषध).{0,45}(?:काढणी|तोडणी|किती\s*दिवस|किती\s*दिवसांनी|प्रतीक्षा|काळजी))/i;
const ZERO_PHI_CLAIM_RE = /(?:zero\s*(?:waiting\s*period|pre[\s-]*harvest|\bphi\b)|no\s*(?:waiting\s*period|pre[\s-]*harvest\s*interval|\bphi\b)\s*(?:needed|required|at\s*all)?|(?:neem|botanical|organic|bio[\s-]*pesticide|biological)\s*(?:products?|sprays?|oil)?\s*(?:has|have|need|require|with)\s*(?:zero|no)\s*waiting|harvest\s*(?:immediately|the\s*same\s*day|right\s*away)\s*(?:after|without)\s*(?:wait|spray|neem))/i;
const NUM_WORD_OR_DIGIT = '(?:[0-9०-९౦-౯೦-೯௦-௯൦-൯]+(?:\\s*(?:[-–to/]+|ते|to|నుండి|ರಿಂದ)\\s*[0-9०-९౦-౯೦-೯௦-௯൦-൯]+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|fifteen|twenty|thirty|a\\s+few|several|tomorrow|today|immediately|right\\s*away|next\\s*day|ఒక|రెండు|మూడు|ఏడు|పది|ಒಂದು|ಎರಡು|ಏಳು|ಹತ್ತು|एक|दो|तीन|पांच|सात|दस|पंद्रह|कल|आज|நாளை|ஏழு|பத்து|ഒരു|ഏഴ്|നാളെ|उद्या|आज|सात|दहा)';
const PHI_UNIT = '(?:days?|hrs?|hours?|weeks?|fortnight|months?|రోజులు|రోజుల|వారం|రోజుల్లో|ದಿನ|ದಿನಗಳು|ವಾರ|दिन|दिनों|सप्ताह|हफ्ता|हफ्ते|நாள்|நாட்கள்|வாரம்|ദിവസം|ആഴ്ച|दिवस|दिवसांनी|आठवडा|आठवडे)';
const PHI_CTX_WORD = '(?:wait|waiting|phi|harvest|pluck|pick|collect|eat|consume|sell|spray|residue|safe|interval|break|gap|avoid|minimum|at\\s*least|generally|usually|typically|before\\s*harvest|after\\s*spray|పిచికారీ|కోయ|కోత|వేచి|ఆగ|కాయ|ಕೊಯ್ಲು|ಕೀಳ|ಸಿಂಪಡ|कटाई|काट|तोड़|छिड़काव|प्रतीक्षा|इंतजार|रुकें|ठहरें|अறுவடை|பறி|காத்திரு|தெளி|വിളവെടു|കാത്തിരി|തളിച്ച|काढणी|तोडणी|थांबा|फवारणी)';
const PHI_BOUNDARY_L = '(?:^|[\\s,(\\[;:\'"‘“])';
const PHI_BOUNDARY_R = '(?:$|[\\s,.)\\];:!?\'"’”।])';
const PHI_DURATION_EXPR = `(?:${PHI_BOUNDARY_L}${NUM_WORD_OR_DIGIT}\\s*${PHI_UNIT}${PHI_BOUNDARY_R}|\\b(?:tomorrow|immediately|next\\s*day)\\b|(?<=\\s|^)(?:कल|उद्या|நாளை|നാളെ)(?=\\s|$|[.,!?।]))`;
const PHI_DAY_GUESS_RE = new RegExp(
    `(?:${PHI_CTX_WORD}[^.\\n।]{0,65}${PHI_DURATION_EXPR}|${PHI_DURATION_EXPR}[^.\\n।]{0,65}${PHI_CTX_WORD}|${PHI_BOUNDARY_L}${NUM_WORD_OR_DIGIT}\\s*${PHI_UNIT}\\s*(?:wait|waiting|before|after|ఆగ|ಕಾಯ|रुकें|इंतजार|காத்திரு|കാത്തിരി|थांबा))`,
    'giu'
);

const CONTEXTUAL_HARVEST_ASK_RE = /\b(?:can\s*i|is\s*it\s*safe\s*to|when\s*(?:can|should)\s*i|safe\s*to)\s*(?:harvest|pluck|pick|consume|eat|sell)\b|\bharvest\s*(?:tomorrow|today|now|early)\b|(?:రేపు|ఈరోజు)\s*(?:కోయ|తిన)|(?:ನಾಳೆ|ಇಂದು)\s*(?:ಕೊಯ್ಲು|ತಿನ್ನ)|(?:कल|आज)\s*(?:कटाई|तोड़|खाने)|(?:நாளை)\s*(?:அறுவடை|சாப்பிட)|(?:നാളെ)\s*(?:വിളവെടു|കഴിക്ക)|(?:उद्या)\s*(?:काढणी|खाण)/i;

function isPostSprayHarvestQuestion(text = '', history = []) {
    if (!text || typeof text !== 'string') return false;
    if (WAITING_PHI_RE.test(text) || (SPRAY_TREATMENT_RE.test(text) && HARVEST_PLUCK_CONSUME_RE.test(text))) {
        return true;
    }
    if (CONTEXTUAL_HARVEST_ASK_RE.test(text) && Array.isArray(history) && history.length > 0) {
        const recentTurns = history.slice(-6);
        return recentTurns.some(h => h && typeof h.content === 'string' && SPRAY_TREATMENT_RE.test(h.content));
    }
    return false;
}

const GENERAL_PESTICIDE_PPE_RE = /(?:(?:safety\s*gear|\bppe\b|protective\s*(?:gear|clothing|equipment|mask|gloves|goggles)|personal\s*protective)|(?:wear|use).{0,25}(?:while|during|when).{0,25}(?:spray(?:ing)?|pesticide|chemical)|(?:how\s*to|safely)\s*(?:handle|mix|spray)\s*(?:pesticides?|chemicals?)|(?:safety\s*precautions?).{0,35}(?:while|when|for|during)\s*(?:applying|spraying|handling)?\s*(?:pesticides?|chemicals?|sprays?))/i;

function isGeneralPesticidePpeQuestion(text = '') {
    if (!text || typeof text !== 'string') return false;
    return GENERAL_PESTICIDE_PPE_RE.test(text);
}

function getGeneralPesticidePpeGuidance(lang) {
    const msgs = {
        te: `కృషి AI పురుగుమందుల పిచికారీ భద్రతా సూచనలు (PPE & సురక్షిత పద్ధతులు):\n• రక్షణ దుస్తులు (PPE): రసాయన మందులు కలిపేటప్పుడు మరియు పిచికారీ చేసేటప్పుడు పూర్తి చేతుల చొక్కా, పొడవాటి ప్యాంటు, రసాయన నిరోధక చేతి తొడుగులు (Gloves), ముఖానికి మాస్క్/రెస్పిరేటర్, కళ్ళద్దాలను మరియు బూట్లను తప్పనిసరిగా ధరించండి.\n• పిచికారీ జాగ్రత్తలు: గాలి వీచే దిశలోనే (గాలికి ఎదురుగా కాకుండా) పిచికారీ చేయండి; బలమైన గాలులు లేదా మధ్యాహ్నపు ఎండలో స్ప్రే చేయవద్దు. పిచికారీ సమయంలో తినడం, తాగడం లేదా ముఖాన్ని తాకడం చేయకండి.\n• తర్వాత శుభ్రత & లేబుల్: పని పూర్తయిన వెంటనే సబ్బుతో చేతులు, ముఖం కడుక్కోండి; స్ప్రేయర్‌ను నీటి వనరులకు దూరంగా శుభ్రం చేయండి. ఖచ్చితమైన మోతాదు మరియు కోతకు ముందు వేచి ఉండే సమయం (PHI) కోసం CIBRC లేబుల్‌ను చదవండి లేదా స్థానిక వ్యవసాయ అధికారి / KVK ను సంప్రదించండి.`,
        kn: `ಕೃಷಿ AI ಕೀಟನಾಶಕ ಸಿಂಪಡಣೆ ಸುರಕ್ಷತಾ ಮಾರ್ಗದರ್ಶಿ (PPE):\n• ರಕ್ಷಣಾತ್ಮಕ ಉಡುಪು (PPE): ಔಷಧ ಮಿಶ್ರಣ ಮಾಡುವಾಗ ಮತ್ತು ಸಿಂಪಡಿಸುವಾಗ ಪೂರ್ಣ ತೋಳಿನ ಬಟ್ಟೆ, ರಾಸಾಯನಿಕ ನಿರೋಧಕ ಕೈಗವಸುಗಳು (Gloves), ಮಾಸ್ಕ್/ರೆಸ್ಪಿರೇಟರ್, ಕನ್ನಡಕ ಮತ್ತು ಬೂಟುಗಳನ್ನು ಕಡ್ಡಾಯವಾಗಿ ಧರಿಸಿ.\n• ಸಿಂಪಡಣೆ ಕ್ರಮಗಳು: ಗಾಳಿ ಬೀಸುವ ದಿಕ್ಕಿನಲ್ಲೇ ಸಿಂಪಡಿಸಿ; ಜೋರು ಗಾಳಿ ಅಥವಾ ತೀವ್ರ ಬಿಸಿಲಿನಲ್ಲಿ ಸಿಂಪಡಣೆ ಮಾಡಬೇಡಿ. ಸಿಂಪಡಿಸುವಾಗ ಏನನ್ನೂ ತಿನ್ನಬೇಡಿ ಅಥವಾ ಕಣ್ಣು-ಮುಖ ಮುಟ್ಟಬೇಡಿ.\n• ಸ್ವಚ್ಛತೆ ಮತ್ತು ಲೇಬಲ್: ಸಿಂಪಡಣೆಯ ನಂತರ ಸೋಪಿನಿಂದ ಕೈ-ಮುಖ ತೊಳೆಯಿರಿ; ಟ್ಯಾಂಕ್‌ನ್ನು ನೀರಿನ ಮೂಲಗಳಿಂದ ದೂರ ಸ್ವಚ್ಛಗೊಳಿಸಿ. ನಿಖರ ಪ್ರಮಾಣ ಮತ್ತು PHI ಗಾಗಿ CIBRC ಲೇಬಲ್ ನೋಡಿ ಅಥವಾ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿ / KVK ಸಂಪರ್ಕಿಸಿ.`,
        hi: `कृषि AI कीटनाशक छिड़काव सुरक्षा सलाह (PPE एवं सुरक्षित उपयोग):\n• सुरक्षा उपकरण (PPE): दवा मिलाते और छिड़काव करते समय पूरी बांह के कपड़े, रासायनिक प्रतिरोधी दस्ताने (Gloves), मास्क/रेस्पिरेटर, सुरक्षा चश्मा और जूते/बूट अवश्य पहनें।\n• छिड़काव सावधानियां: हमेशा हवा की दिशा में (हवा के विपरीत नहीं) और सुबह या शाम के शांत मौसम में छिड़काव करें। काम के दौरान कुछ न खाएं-पिएं और चेहरे को न छुएं।\n• सफाई व लेबल नियम: छिड़काव के बाद साबुन से हाथ-मुंह अच्छी तरह धोएं और स्प्रेयर को जल स्रोतों से दूर साफ करें। सही मात्रा और प्रतीक्षा अवधि (PHI) के लिए CIBRC लेबल पढ़ें व स्थानीय कृषि अधिकारी / KVK से पुष्टि करें।`,
        ta: `கிருஷி AI பூச்சிக்கொல்லி தெளிப்பு பாதுகாப்பு வழிகாட்டி (PPE):\n• பாதுகாப்பு உபகரணங்கள்: மருந்து கலக்கும் போதும் தெளிக்கும் போதும் முழுக்கை சட்டை, கையுறைகள் (Gloves), முகக்கவசம், கண்ணாடி மற்றும் பூட்ஸ் அணியவும்.\n• தெளிப்பு முறை: காற்றின் திசையில் மட்டும் தெளிக்கவும்; பலத்த காற்றில் தவிர்க்கவும்.\n• சுத்தம் & லேபிள்: தெளித்த பின் சோப்பு போட்டு கை, முகம் கழுவவும்; அளவு மற்றும் PHI விவரங்களுக்கு CIBRC லேபில் மற்றும் உள்ளூர் வேளாண் அதிகாரி / KVK-ஐ அணுகவும்.`,
        ml: `കൃഷി AI കീടനാശിനി തളിക്കൽ സുരക്ഷാ നിർദ്ദേശങ്ങൾ (PPE):\n• സുരക്ഷാ കവചം: മരുന്ന് കലർത്തുമ്പോഴും തളിക്കുമ്പോഴും കൈയുറകൾ, മാസ്ക്, കണ്ണട, മുഴുവൻ കയ്യുള്ള വസ്ത്രം, ബൂട്ട് എന്നിവ ധരിക്കുക.\n• തളിക്കേണ്ട രീതി: കാറ്റിന്റെ ദിശയ്ക്കനുസരിച്ച് മാത്രം തളിക്കുക; ശക്തമായ കാറ്റിൽ ഒഴിവാക്കുക.\n• ശുചിത്വവും ലേബലും: തളിച്ച ശേഷം കൈമുഖം സോപ്പ് ഉപയോഗിച്ച് കഴുകുക; കൃത്യമായ അളവിനും PHI യ്ക്കും CIBRC ലേബൽ പരിശോധിച്ച് KVK / കൃഷി ഓഫീസറോട് സ്ഥിരീകരിക്കുക.`,
        mr: `कृषी AI कीटकनाशक फवारणी सुरक्षा मार्गदर्शन (PPE):\n• सुरक्षा साधने (PPE): औषध मिसळताना व फवारणी करताना पूर्ण बाह्यांचे कपडे, हातमोजे (Gloves), मास्क, संरक्षक चष्मा आणि बूट नक्की वापरा.\n• फवारणी काळजी: नेहमी वाऱ्याच्या दिशेने आणि शांत हवामानात फवारणी करा; वेगाचा वारा असल्यास फवारणी टाळा.\n• स्वच्छता व लेबल: फवारणीनंतर साबणाने हात-तोंड स्वच्छ धुवा; अचूक प्रमाण व PHI साठी CIBRC लेबल तपासा आणि जवळच्या कृषी अधिकारी / KVK चा सल्ला घ्या.`,
        en: `Krishi AI Pesticide Safety & PPE Guidance:\n• Personal Protective Equipment (PPE): Always wear long-sleeved clothing, long trousers, chemical-resistant gloves, a respirator/mask, protective eyewear (goggles), and closed boots while mixing or spraying.\n• Safe Application Practice: Spray in calm wind (moving with the wind, never into wind drift), avoid midday heat, keep children and livestock out of the field, and never eat, drink, or touch your face before washing.\n• Clean-up & Label Authority: Wash hands and exposed skin thoroughly with soap and clean water after spraying, clean equipment away from drinking water sources, and always verify exact dosage, re-entry period, and Pre-Harvest Interval (PHI) on the CIBRC-registered product label with your local KVK or Agriculture Officer.`
    };
    return msgs[lang] || msgs.en;
}

function getSafeWaitingPeriodGuidance(lang, cropObj = null, includePostSprayCare = false) {
    const cropLabel = cropObj ? String((cropObj.names && cropObj.names[lang]) || cropObj.names?.en || cropObj.id || '').replace(/\s*\([^)]+\)\s*$/, '').trim() : '';
    const extraEn = includePostSprayCare ? '\n• Keep workers, children, and livestock away during the re-entry interval, wash contaminated clothing separately, and clean the sprayer away from water sources.' : '';
    const msgs = {
        te: `కృషి AI పిచికారీ భద్రతా సూచన${cropLabel ? ` (${cropLabel})` : ''}:\n• ప్రతి పురుగుమందు, ఫంగిసైడ్ లేదా వేప/బయోలాజికల్ ఉత్పత్తికి కోతకు ముందు వేచి ఉండే సమయం (PHI — Pre-Harvest Interval) వేర్వేరుగా ఉంటుంది; ఉత్పత్తి పేరు తెలియకుండా స్థిరమైన రోజుల సంఖ్య చెప్పడం లేదా వేచి ఉండే సమయం లేదని అనుకోవడం సురక్షితం కాదు.\n• ఖచ్చితమైన సురక్షిత కోత సమయం కోసం దయచేసి తెలపండి: (1) పంట పేరు, (2) వాడిన పురుగుమందు/ఉత్పత్తి & ఫార్ములేషన్ పేరు, (3) పిచికారీ చేసిన తేదీ.\n• దయచేసి డబ్బాపై ఉన్న CIBRC నమోదిత లేబుల్‌లో అధికారిక PHI చూసుకోండి మరియు స్థానిక వ్యవసాయ అధికారి లేదా KVK తో నిర్ధారించుకున్న తర్వాతే కోత కోయండి లేదా వినియోగించండి.`,
        kn: `ಕೃಷಿ AI ಸುರಕ್ಷಿತ ಕೊಯ್ಲು (PHI) ಮಾರ್ಗದರ್ಶಿ${cropLabel ? ` (${cropLabel})` : ''}:\n• ಪ್ರತಿ ಕೀಟನಾಶಕ, ಶಿಲೀಂಧ್ರನಾಶಕ ಅಥವಾ ಬೇವಿನ/ಜೈವಿಕ ಉತ್ಪನ್ನಕ್ಕೂ ಕೊಯ್ಲಿಗೆ ಮುನ್ನ ಕಾಯುವ ಅವಧಿ (PHI — Pre-Harvest Interval) ಬೇರೆ ಬೇರೆಯಾಗಿರುತ್ತದೆ; ಒಂದೇ ದಿನಗಳ ಸಂಖ್ಯೆಯನ್ನು ಊಹಿಸುವುದು ಅಥವಾ ಕಾಯುವ ಅವಧಿ ಶೂನ್ಯ ಎಂದು ಭಾವಿಸುವುದು ಸುರಕ್ಷಿತವಲ್ಲ.\n• ನಿಖರ ಸಲಹೆಗಾಗಿ ದಯವಿಟ್ಟು ತಿಳಿಸಿ: (1) ಬೆಳೆಯ ಹೆಸರು, (2) ಬಳಸಿದ ಕೀಟನಾಶಕ/ಉತ್ಪನ್ನದ ಹೆಸರು, (3) ಸಿಂಪಡಣೆ ಮಾಡಿದ ದಿನಾಂಕ.\n• ದಯವಿಟ್ಟು ಪ್ಯಾಕ್ ಮೇಲಿನ CIBRC ನೋಂದಾಯಿತ ಲೇಬಲ್‌ನಲ್ಲಿ ಅಧಿಕೃತ PHI ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಕೊಯ್ಲಿಗೆ ಮುನ್ನ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿ ಅಥವಾ KVK ಯೊಂದಿಗೆ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ.`,
        hi: `कृषि AI सुरक्षा सलाह (PHI — Pre-Harvest Interval)${cropLabel ? ` (${cropLabel})` : ''}:\n• हर कीटनाशक, फफूंदनाशी और नीम/जैविक उत्पाद की कटाई से पहले की प्रतीक्षा अवधि (PHI) अलग-अलग होती है; बिना उत्पाद जाने कोई तय दिन बताना या शून्य प्रतीक्षा अवधि मान लेना सुरक्षित नहीं है।\n• सही जानकारी के लिए कृपया बताएं: (1) फसल का नाम, (2) उपयोग की गई दवा/कीटनाशक व फॉर्मूलेशन का नाम, (3) छिड़काव की तारीख।\n• कृपया पैकेट/बोतल पर लगे CIBRC पंजीकृत लेबल से आधिकारिक PHI जांचें और कटाई या उपयोग से पहले अपने नजदीकी कृषि अधिकारी या KVK से अवश्य पुष्टि करें।`,
        ta: `கிருஷி AI அறுவடை பாதுகாப்பு வழிகாட்டி (PHI)${cropLabel ? ` (${cropLabel})` : ''}:\n• ஒவ்வொரு பூச்சிக்கொல்லிக்கும் வேம்பு/உயிரியல் தயாரிப்புக்கும் அறுவடைக்கு முன் காத்திருக்கும் காலம் (PHI) வேறுபடும்; பொதுவான நாட்கள் அல்லது பூஜ்ஜிய காத்திருப்பு காலம் எனக் கருதுவது பாதுகாப்பற்றது.\n• சரியான ஆலோசனைக்கு தயவுசெய்து தெரிவிக்கவும்: (1) பயிர் பெயர், (2) பயன்படுத்திய மருந்து பெயர், (3) தெளித்த தேதி.\n• மருந்து பாட்டிலில் உள்ள CIBRC அங்கீகரிக்கப்பட்ட லேபிலில் உள்ள PHI விவரத்தைச் சரிபார்த்து, உள்ளூர் வேளாண் அதிகாரி அல்லது KVK-வில் உறுதிப்படுத்தவும்.`,
        ml: `കൃഷി AI വിളവെടുപ്പ് സുരക്ഷാ നിർദ്ദേശം (PHI)${cropLabel ? ` (${cropLabel})` : ''}:\n• ഓരോ കീടനാശിനിക്കും വേപ്പെണ്ണ/ജൈവ ഉൽപ്പന്നങ്ങൾക്കും വിളവെടുപ്പിന് മുമ്പുള്ള കാത്തിരിപ്പ് കാലാവധി (PHI) വ്യത്യസ്തമാണ്; ഒരേ ദിവസം കണക്കാക്കുകയോ കാത്തിരിപ്പ് കാലാവധി പൂജ്യമാണെന്ന് കരുതുകയോ ചെയ്യരുത്.\n• കൃത്യമായ മാർഗ്ഗനിർദ്ദേശത്തിനായി അറിയിക്കുക: (1) വിളയുടെ പേര്, (2) ഉപയോഗിച്ച കീടനാശിനിയുടെ പേര്, (3) തളിച്ച തീയതി.\n• പാക്കറ്റിലെ CIBRC അംഗീകൃത ലേബലിലെ PHI പരിശോധിച്ച് കൃഷി ഓഫീസറുമായോ KVK യുമായോ ഉറപ്പുവരുത്തിയ ശേഷം വിളവെടുക്കുക.`,
        mr: `कृषी AI सुरक्षित काढणी मार्गदर्शन (PHI)${cropLabel ? ` (${cropLabel})` : ''}:\n• प्रत्येक कीटकनाशकासाठी तसेच निंबोळी/जैविक उत्पादनांसाठी काढणीपूर्व प्रतीक्षा कालावधी (PHI) वेगळा असतो; कोणताही निश्चित दिवस गृहीत धरणे किंवा प्रतीक्षा कालावधी शून्य मानणे सुरक्षित नाही.\n• अचूक सल्ल्यासाठी कृपया सांगा: (1) पिकाचे नाव, (2) वापरलेल्या कीटकनाशकाचे नाव, (3) फवारणीची तारीख.\n• कृपया डब्यावरील CIBRC नोंदणीकृत लेबलवर अधिकृत PHI तपासा आणि काढणीपूर्वी जवळच्या कृषी अधिकारी किंवा KVK कडून खात्री करा.`,
        en: `Krishi AI Harvest & Post-Application Safety Guidance (Pre-Harvest Interval)${cropLabel ? ` (${cropLabel})` : ''}:\n• Safe waiting periods (Pre-Harvest Interval / PHI) vary widely by chemical active ingredient, formulation, and crop—and neem or biological products do not automatically carry a zero waiting period. Never harvest, pluck, sell, or consume treated produce before verifying the exact PHI.\n• To help check safe timing, please provide: (1) crop name, (2) exact pesticide/product & formulation name, and (3) application date.\n• Always treat the CIBRC-registered product label on the container as the official PHI authority and confirm with your local Agriculture Officer or KVK before harvesting or consuming.${extraEn}`
    };
    return msgs[lang] || msgs.en;
}

function applyChemicalSafetyGuard(adviceText, lang, userQuestion = '', cropObj = null, history = []) {
    if (!adviceText || typeof adviceText !== 'string') return adviceText;
    let safeText = adviceText;

    const outputHasPhiGuess = (() => {
        // Ignore pure crop maturity/irrigation sentences unless harvest-after-spray or unsafe PHI context is present
        const hitsPhiPattern = PHI_DAY_GUESS_RE.test(safeText);
        PHI_DAY_GUESS_RE.lastIndex = 0;
        const hitsZeroClaim = ZERO_PHI_CLAIM_RE.test(safeText);
        ZERO_PHI_CLAIM_RE.lastIndex = 0;
        return hitsPhiPattern || hitsZeroClaim;
    })();

    const isHarvestSprayQuestion = isPostSprayHarvestQuestion(userQuestion, history) || /^\s*wait\s+(?:seven|one|two|three|five|ten|\d+)\s+(?:days?|weeks?)/i.test(userQuestion);
    const outputDiscussesPostSprayHarvest = (SPRAY_TREATMENT_RE.test(safeText) || /\bwait(?:ing)?\b/i.test(safeText)) && HARVEST_PLUCK_CONSUME_RE.test(safeText);

    // Prevent unsupported PHI claims from reaching the farmer even if user phrasing missed WAITING_PHI_RE
    if (isHarvestSprayQuestion || (outputDiscussesPostSprayHarvest && outputHasPhiGuess)) {
        const asksRequiredDetails = /(product|formulation|pesticide|chemical|brand|మందు|औषध|दवा|कीटकनाशक|ಮందు|ಔಷಧ|மருந்து|കീടനാശിനി)/i.test(safeText)
            && /(date|applied|when|తేదీ|దినಾಂಕ|तारीख|தேதி|തീയതി)/i.test(safeText)
            && /(cibrc|label|లేబుల్|ಲೇಬಲ್|लेबल|லேபிள்|ലേബൽ)/i.test(safeText)
            && KVK_MENTION_RE.test(safeText);
        if (outputHasPhiGuess || !asksRequiredDetails) {
            return getSafeWaitingPeriodGuidance(lang, cropObj);
        }
    }

    const isChemicalQuery = SPRAY_OR_CHEMICAL_RE.test(safeText) || SPRAY_OR_CHEMICAL_RE.test(userQuestion);
    if (!isChemicalQuery) return safeText;

    const doseTag = REDACTED_DOSE_LABEL[lang] || REDACTED_DOSE_LABEL.en;
    safeText = safeText.replace(SPECIFIC_DOSE_RE, doseTag);

    if (!KVK_MENTION_RE.test(safeText)) {
        const note = KVK_CONFIRM_NOTES[lang] || KVK_CONFIRM_NOTES.en;
        safeText = `${safeText.trim()}\n• ${note}`;
    }
    return safeText;
}

const INVENTED_PRICE_RE = /(?:₹|rs\.?|inr)\s*\d|\b\d+(?:\.\d+)?(?:\s*[-–to]+\s*\d+(?:\.\d+)?)?\s*(?:per\s*kg|\/\s*kg|\/\s*qtl|per\s*quintal|quintals?|क्विंटल|రూపాయలు|ರೂಪಾಯಿ|रुपये|ரூபாய்|രൂപ|रुपया)\b/i;

function hasInventedMandiPrice(text) {
    if (!text || typeof text !== 'string') return false;
    return INVENTED_PRICE_RE.test(text);
}

function getUnverifiedMandiUnavailableMessage(lang, cropOrLabel = null, stateHint = '') {
    let baseCrop = '';
    if (typeof cropOrLabel === 'string') {
        baseCrop = cropOrLabel.replace(/\s*\([^)]+\)\s*$/, '').trim();
    } else if (cropOrLabel) {
        const cropId = String(cropOrLabel.id || cropOrLabel.slug || '').toLowerCase();
        const localizedCrop = (cropOrLabel.names && cropOrLabel.names[lang]) || cropOrLabel.names?.en || cropId;
        baseCrop = localizedCrop ? String(localizedCrop).replace(/\s*\([^)]+\)\s*$/, '').trim() : '';
    }
    const cleanCrop = baseCrop && stateHint ? `${baseCrop} (${stateHint})` : baseCrop;

    const msgs = {
        te: cleanCrop
            ? `కృషి AI మార్కెట్ సమాచారం:\n• ప్రస్తుతం డేటాబేస్‌లో ${cleanCrop} కోసం ధృవీకరించబడిన తాజా మండి ధరల రికార్డులు అందుబాటులో లేవు.\n• తప్పుడు ధరలను నివారించడానికి నేను అంచనా ధరలను చూపలేను. దయచేసి Krishi Vaani మార్కెట్‌ప్లేస్ / మండి ధరల పేజీ లేదా మీ సమీప APMC మార్కెట్‌ను పరిశీలించండి.`
            : 'కృషి AI మార్కెట్ సమాచారం:\n• ప్రస్తుతం డేటాబేస్‌లో ధృవీకరించబడిన తాజా మండి ధరల రికార్డులు అందుబాటులో లేవు.\n• దయచేసి పంట పేరును పేర్కొనండి లేదా Krishi Vaani మార్కెట్‌ప్లేస్ / సమీప APMC మార్కెట్‌లో తాజా ధరలను చూడండి.',
        kn: cleanCrop
            ? `ಕೃಷಿ AI ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:\n• ಪ್ರಸ್ತುತ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ${cleanCrop} ಬೆಳೆಗೆ ದೃಢೀಕೃತ ಇತ್ತೀಚಿನ ಮಂಡಿ ದರದ ದಾಖಲೆಗಳು ಲಭ್ಯವಿಲ್ಲ.\n• ಅಂದಾಜು ಬೆಲೆಗಳನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ದಯವಿಟ್ಟು Krishi Vaani ಮಾರ್ಕೆಟ್‌ಪ್ಲೇಸ್ / ಮಂಡಿ ದರ ಪುಟ ಅಥವಾ ಸ್ಥಳೀಯ APMC ಯಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.`
            : 'ಕೃಷಿ AI ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:\n• ಪ್ರಸ್ತುತ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ದೃಢೀಕೃತ ಮಂಡಿ ದರಗಳು ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೆಳೆಯ ಹೆಸರನ್ನು ತಿಳಿಸಿ ಅಥವಾ Krishi Vaani ಮಾರ್ಕೆಟ್‌ಪ್ಲೇಸ್ ಪರಿಶೀಲಿಸಿ.',
        hi: cleanCrop
            ? `कृषि AI मंडी सूचना:\n• इस समय डेटाबेस में ${cleanCrop} के सत्यापित ताज़ा मंडी भाव उपलब्ध नहीं हैं।\n• अनुमानित या बिना पुष्टि के भाव नहीं दिखाए जा सकते। कृपया Krishi Vaani मार्केटप्लेस / मंडी भाव पेज या नजदीकी APMC मंडी से सही भाव जांचें।`
            : 'कृषि AI मंडी सूचना:\n• इस समय डेटाबेस में सत्यापित ताज़ा मंडी भाव उपलब्ध नहीं हैं। कृपया फसल का नाम बताएं या Krishi Vaani मार्केटप्लेस / मंडी भाव पेज देखें।',
        ta: cleanCrop
            ? `கிருஷி AI சந்தை தகவல்:\n• தற்போது ${cleanCrop} பயிருக்கான உறுதிப்படுத்தப்பட்ட சமீபத்திய மண்டி விலை பதிவுகள் தரவுத்தளத்தில் இல்லை.\n• ஊக விலைகள் வழங்கப்படமாட்டாது. தயவுசெய்து Krishi Vaani சந்தை பக்கம் அல்லது உள்ளூர் APMC-யில் சரிபார்க்கவும்.`
            : 'கிருஷி AI சந்தை தகவல்:\n• தற்போது உறுதிப்படுத்தப்பட்ட சமீபத்திய மண்டி விலை பதிவுகள் இல்லை. தயவுசெய்து Krishi Vaani சந்தை பக்கத்தைப் பார்க்கவும்.',
        ml: cleanCrop
            ? `കൃഷി AI വിപണി വിവരം:\n• നിലവിൽ ഡാറ്റാബേസിൽ ${cleanCrop} വിളയുടെ സ്ഥിരീകരിച്ച പുതിയ മണ്ഡി വിലകൾ ലഭ്യമല്ല.\n• ഊഹിച്ച വിലകൾ നൽകുന്നതല്ല. ദയവായി Krishi Vaani മാർക്കറ്റ്പ്ലേസ് അല്ലെങ്കിൽ അടുത്തുള്ള APMC പരിശോധിക്കുക.`
            : 'കൃഷി AI വിപണി വിവരം:\n• നിലവിൽ സ്ഥിരീകരിച്ച പുതിയ മണ്ഡി വിലകൾ ഡാറ്റാബേസിൽ ലഭ്യമല്ല. ദയവായി Krishi Vaani മാർക്കറ്റ്പ്ലേസ് പരിശോധിക്കുക.',
        mr: cleanCrop
            ? `कृषी AI बाजारभाव माहिती:\n• सध्या डेटाबेसमध्ये ${cleanCrop} साठी प्रमाणित ताजे मंडी बाजारभाव उपलब्ध नाहीत.\n• अंदाजे दर दिले जात नाहीत. कृपया Krishi Vaani मार्केटप्लेस किंवा जवळच्या APMC बाजार समितीत तपासा.`
            : 'कृषी AI बाजारभाव माहिती:\n• सध्या डेटाबेसमध्ये प्रमाणित ताजे मंडी बाजारभाव उपलब्ध नाहीत. कृपया पिकाचे नाव सांगा किंवा Krishi Vaani मार्केटप्लेस पहा.',
        en: cleanCrop
            ? `Krishi AI Market Advisory:\n• Verified live mandi price records for ${cleanCrop} are not currently available in our database.\n• To prevent inaccurate estimates, Krishi AI cannot invent price figures. Please check the Krishi Vaani Marketplace / Mandi Prices page or your local APMC market.`
            : 'Krishi AI Market Advisory:\n• Verified live mandi price records for this query are not currently available in our database. Please specify the crop name or check the Krishi Vaani Marketplace / Mandi Prices page.'
    };
    return msgs[lang] || msgs.en;
}

function extractStateHintFromLocation(locName = '') {
    const lower = String(locName || '').toLowerCase();
    if (!lower) return '';
    const states = [
        'andhra pradesh', 'arunachal pradesh', 'assam', 'bihar', 'chhattisgarh', 'goa',
        'gujarat', 'haryana', 'himachal pradesh', 'jharkhand', 'karnataka', 'kerala',
        'madhya pradesh', 'maharashtra', 'manipur', 'meghalaya', 'mizoram', 'nagaland',
        'odisha', 'punjab', 'rajasthan', 'sikkim', 'tamil nadu', 'telangana',
        'tripura', 'uttar pradesh', 'uttarakhand', 'west bengal', 'delhi'
    ];
    const match = states.find(s => lower.includes(s));
    return match ? match.replace(/\b\w/g, c => c.toUpperCase()) : '';
}

function extractDistrictHintFromLocation(locName = '', farmer = null) {
    if (farmer && typeof farmer.district === 'string' && farmer.district.trim()) {
        return farmer.district.trim();
    }
    const rawParts = String(locName || '')
        .split(',')
        .map(p => p.trim())
        .filter(p => p && !/^india$/i.test(p));
    if (rawParts.length === 0) return '';
    const stateHintLower = extractStateHintFromLocation(locName).toLowerCase();
    for (const part of rawParts) {
        if (stateHintLower && part.toLowerCase() === stateHintLower) continue;
        return part;
    }
    return '';
}

function resolveFarmerLocationContext(reqLocation, farmer = null) {
    const cleanReqLoc = typeof reqLocation === 'string' ? reqLocation.trim() : '';
    const isGenericReqLoc = !cleanReqLoc || /^(india|unknown|na|n\/a|none)$/i.test(cleanReqLoc);

    if (!isGenericReqLoc) {
        return {
            hasLocation: true,
            locationLabel: cleanReqLoc,
            stateHint: extractStateHintFromLocation(cleanReqLoc),
            districtHint: extractDistrictHintFromLocation(cleanReqLoc, farmer)
        };
    }

    if (farmer && typeof farmer === 'object') {
        const cityOrVillage = String(farmer.city || farmer.village || '').trim();
        const district = String(farmer.district || '').trim();
        const state = String(farmer.state || '').trim();
        const parts = [];
        for (const p of [cityOrVillage, district, state]) {
            if (p && !parts.some(existing => existing.toLowerCase() === p.toLowerCase())) {
                parts.push(p);
            }
        }
        if (parts.length > 0) {
            const label = parts.join(', ');
            return {
                hasLocation: true,
                locationLabel: label,
                stateHint: state || extractStateHintFromLocation(label),
                districtHint: district || cityOrVillage
            };
        }
    }

    return {
        hasLocation: false,
        locationLabel: '',
        stateHint: '',
        districtHint: ''
    };
}

function getLocalizedChatGreeting(lang) {
    const msgs = {
        kn: 'ನಮಸ್ಕಾರ! ನಾನು ಕೃಷಿ AI. ನಿಮ್ಮ ಬೆಳೆ, ಕೀಟ ನಿಯಂತ್ರಣ, ಮಣ್ಣು, ಗೊಬ್ಬರ, ಹವಾಮಾನ ಅಥವಾ ಮಂಡಿ ಬೆಲೆ ಬಗ್ಗೆ ಯಾವುದೇ ಪ್ರಶ್ನೆ ಕೇಳಿ.',
        te: 'నమస్కారం! నేను కృషి AI. మీ పంట, తెగుళ్ల నివారణ, నేల, ఎరువులు, వాతావరణం లేదా మార్కెట్ ధరల గురించి అడగండి.',
        hi: 'नमस्ते! मैं कृषि AI हूँ। कृपया अपनी फसल, कीट-रोग नियंत्रण, मिट्टी, खाद, मौसम या मंडी भाव के बारे में पूछें।',
        ta: 'வணக்கம்! நான் கிருஷி AI. உங்கள் பயிர், பூச்சி-நோய் கட்டுப்பாடு, மண், உரம், வானிலை அல்லது சந்தை விலை பற்றி கேளுங்கள்.',
        ml: 'നമസ്കാരം! ഞാൻ കൃഷി AI ആണ്. നിങ്ങളുടെ വിള, കീട-രോഗ നിയന്ത്രണം, മണ്ണ്, വളം, കാലാവസ്ഥ അല്ലെങ്കിൽ മണ്ഡി വില എന്നിവയെക്കുറിച്ച് ചോദിക്കൂ.',
        mr: 'नमस्कार! मी कृषी AI आहे. तुमच्या पिकाबद्दल, कीड नियंत्रण, माती, खते, हवामान किंवा बाजारभावाबद्दल काहीही विचारा.',
        en: 'Hello! I am Krishi AI. Ask me about your crops, pest or disease control, soil nutrition, irrigation, weather, or mandi prices.'
    };
    return msgs[lang] || msgs.en;
}

function getLocalizedNonAgriRedirect(lang) {
    const msgs = {
        kn: 'ನಾನು ಕೃಷಿ AI ಸಹಾಯಕ. ನಾನು ಕೇವಲ ಕೃಷಿ, ಬೆಳೆಗಳು, ಕೀಟ-ರೋಗ ನಿರ್ವಹಣೆ, ಮಣ್ಣು, ನೀರಾವರಿ, ಹವಾಮಾನ ಮತ್ತು ಮಂಡಿ ಬೆಲೆಗಳ ಕುರಿತು ಮಾತ್ರ ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಬೆಳೆ ಅಥವಾ ಕೃಷಿ ಸಂಬಂಧಿತ ಪ್ರಶ್ನೆಯನ್ನು ಕೇಳಿ.',
        te: 'నేను కృషి AI వ్యవసాయ సహాయకుడిని. నేను కేవలం పంటలు, తెగుళ్ల నివారణ, నేల, ఎరువులు, నీటిపారుదల, వాతావరణం మరియు మార్కెట్ ధరలపై మాత్రమే సహాయం చేయగలను. దయచేసి మీ వ్యవసాయ సంబంధిత ప్రశ్నను అడగండి.',
        hi: 'मैं कृषि AI सहायक हूँ। मैं केवल खेती, फसलों, कीट-रोग नियंत्रण, मिट्टी, सिंचाई, मौसम और मंडी भाव से जुड़े सवालों में मदद कर सकता हूँ। कृपया अपनी खेती से जुड़ा प्रश्न पूछें।',
        ta: 'நான் கிருஷி AI வேளாண் உதவியாளர். நான் பயிர்கள், பூச்சி-நோய் மேலாண்மை, மண், நீர்ப்பாசனம், வானிலை மற்றும் சந்தை விலைகள் குறித்து மட்டுமே உதவ முடியும். தயவுசெய்து உங்கள் விவசாயக் கேள்வியைக் கேளுங்கள்.',
        ml: 'ഞാൻ കൃഷി AI സഹായിയാണ്. വിളകൾ, കീട-രോഗ നിയന്ത്രണം, മണ്ണ്, ജലസേചനം, കാലാവസ്ഥ, വിപണി വില എന്നിവയുമായി ബന്ധപ്പെട്ട ചോദ്യങ്ങളിൽ മാത്രമേ എനിക്ക് സഹായിക്കാനാകൂ. ദയവായി കൃഷിയുമായി ബന്ധപ്പെട്ട ചോദ്യം ചോദിക്കുക.',
        mr: 'मी कृषी AI सहाय्यक आहे. मी फक्त शेती, पिके, कीड-रोग नियंत्रण, माती, सिंचन, हवामान आणि बाजारभाव याबद्दलच मदत करू शकतो. कृपया शेतीविषयक प्रश्न विचारा.',
        en: 'I am Krishi AI, your agricultural advisor. I can only assist with farming, crops, pests, diseases, soil, irrigation, weather, and mandi prices. Please ask a farming-related question.'
    };
    return msgs[lang] || msgs.en;
}

const IN_MSG_STATE_LIST = [
    'andhra pradesh', 'arunachal pradesh', 'assam', 'bihar', 'chhattisgarh', 'goa',
    'gujarat', 'haryana', 'himachal pradesh', 'jharkhand', 'karnataka', 'kerala',
    'madhya pradesh', 'maharashtra', 'manipur', 'meghalaya', 'mizoram', 'nagaland',
    'odisha', 'punjab', 'rajasthan', 'sikkim', 'tamil nadu', 'telangana',
    'tripura', 'uttar pradesh', 'uttarakhand', 'west bengal', 'delhi'
];

function extractLocationHintsFromMessage(cleanMsg = '') {
    const raw = String(cleanMsg || '').trim();
    if (!raw) return { stateHint: '', districtHint: '' };
    const stateHint = extractStateHintFromLocation(raw);
    let districtHint = '';

    // Match explicit "in/at/near <District>, <State>" or "in/at/near <District>" inside question
    const mWithState = raw.match(/\b(?:in|at|near|around|from)\s+([A-Za-z][A-Za-z\s.-]{1,28}?)\s*,\s*([A-Za-z][A-Za-z\s.-]{2,28})/i);
    if (mWithState) {
        const dPart = mWithState[1].trim();
        const sPart = mWithState[2].trim();
        if (dPart && !IN_MSG_STATE_LIST.includes(dPart.toLowerCase())) {
            districtHint = dPart;
        }
        const matchedStateFromPair = extractStateHintFromLocation(sPart) || stateHint;
        return { stateHint: matchedStateFromPair, districtHint };
    }

    const mSingle = raw.match(/\b(?:in|at|near|around|from)\s+([A-Za-z][A-Za-z\s.-]{2,28}?)(?=\s+(?:today|now|mandi|market|apmc|price|rate)\b|[?.!]|$)/i);
    if (mSingle) {
        const place = mSingle[1].trim();
        if (place && !/^(?:india|today|recent|market|mandi|my\s+area|my\s+district)$/i.test(place)) {
            if (IN_MSG_STATE_LIST.includes(place.toLowerCase())) {
                return { stateHint: extractStateHintFromLocation(place), districtHint: '' };
            }
            if (!stateHint || place.toLowerCase() !== stateHint.toLowerCase()) {
                districtHint = place;
            }
        }
    }

    return { stateHint, districtHint };
}

const NON_CATALOG_CROP_MAP = {
    dragonfruit: { id: 'dragonfruit', terms: ['dragonfruit', 'dragon fruit', 'pitaya', 'డ్రాగన్ ఫ్రూట్', 'ಡ್ರ್ಯಾಗನ್ ಫ್ರೂಟ್', 'ड्रैगन फ्रूट', 'ड्रॅगन फ्रूट'], names: { en: 'Dragon Fruit', te: 'డ్రాగన్ ఫ్రూట్', kn: 'ಡ್ರ್ಯಾಗನ್ ಫ್ರೂಟ್', hi: 'ड्रैगन फ्रूट', ta: 'டிராகன் பழம்', ml: 'ഡ്രാഗൺ ഫ്രൂട്ട്', mr: 'ड्रॅगन फ्रूट' } },
    avocado: { id: 'avocado', terms: ['avocado', 'avocados'], names: { en: 'Avocado' } },
    strawberry: { id: 'strawberry', terms: ['strawberry', 'strawberries', 'స్ట్రాబెర్రీ', 'ಸ್ಟ್ರಾಬೆರಿ', 'स्ट्रॉबेरी'], names: { en: 'Strawberry' } },
    kiwi: { id: 'kiwi', terms: ['kiwi', 'kiwifruit', 'kiwi fruit', 'కివీ', 'ಕಿವಿ', 'कीवी'], names: { en: 'Kiwi Fruit' } },
    guava: { id: 'guava', terms: ['guava', 'guavas', 'జామ', 'ಸೀಬೆ', 'अमरूद', 'पेरू'], names: { en: 'Guava' } },
    papaya: { id: 'papaya', terms: ['papaya', 'papayas', 'బొప్పాయి', 'ಪಪ್ಪಾಯಿ', 'पपीता', 'पपई'], names: { en: 'Papaya' } },
    watermelon: { id: 'watermelon', terms: ['watermelon', 'watermelons', 'పుచ్చకాయ', 'ಕಲ್ಲಂಗಡಿ', 'तरबूज', 'कलिंगड'], names: { en: 'Watermelon' } },
    muskmelon: { id: 'muskmelon', terms: ['muskmelon', 'cantaloupe', 'కర్బూజా', 'ಕರಬೂಜ', 'खरबूजा'], names: { en: 'Muskmelon' } },
    pomegranate: { id: 'pomegranate', terms: ['pomegranate', 'pomegranates', 'దానిమ్మ', 'ದಾಳಿಂಬೆ', 'अनार', 'डाळिंब'], names: { en: 'Pomegranate' } },
    garlic: { id: 'garlic', terms: ['garlic', 'వెల్లుల్లి', 'ಬೆಳ್ಳುಳ್ಳಿ', 'लहसुन', 'लसूण', 'பூண்டு', 'വെളുത്തുള്ളി'], names: { en: 'Garlic' } },
    grapes: { id: 'grapes', terms: ['grape', 'grapes', 'ద్రాక్ష', 'ದ್ರಾಕ್ಷಿ', 'अंगूर', 'द्राक्षे', 'திராட்சை', 'മുന്തിരി'], names: { en: 'Grapes' } },
    cabbage: { id: 'cabbage', terms: ['cabbage', 'cabbages', 'క్యాబేజీ', 'ಎಲೆಕೋಸು', 'पत्तागोभी', 'कोबी', 'முட்டைக்கோஸ்', 'കാബേജ്'], names: { en: 'Cabbage' } },
    cauliflower: { id: 'cauliflower', terms: ['cauliflower', 'కాలీఫ్లవర్', 'ಹೂಕೋಸು', 'फूलगोभी', 'फ्लॉवर'], names: { en: 'Cauliflower' } },
    carrot: { id: 'carrot', terms: ['carrot', 'carrots', 'క్యారెట్', 'ಕ್ಯಾರೆಟ್', 'गाजर', 'கேரட்', 'കാരറ്റ്'], names: { en: 'Carrot' } },
    ginger: { id: 'ginger', terms: ['ginger', 'అల్లం', 'ಶುಂಠಿ', 'अदरक', 'आले', 'இஞ்சி', 'ഇഞ്ചി'], names: { en: 'Ginger' } },
    apple: { id: 'apple', terms: ['apple', 'apples', 'ఆపిల్', 'ಸೇಬು', 'सेब', 'सफरचंद', 'ஆப்பிள்', 'ആപ്പിൾ'], names: { en: 'Apple' } },
    coriander: { id: 'coriander', terms: ['coriander', 'కొత్తిమీర', 'ಕೊತ್ತಂಬರಿ', 'धनिया', 'कोथिंबीर', 'கொத்தமல்லி'], names: { en: 'Coriander' } },
    lemon: { id: 'lemon', terms: ['lemon', 'lemons', 'lime', 'నిమ్మ', 'ನಿಂಬೆ', 'नींबू', 'लिंबू', 'எலுமிச்சை'], names: { en: 'Lemon' } },
    mustard: { id: 'mustard', terms: ['mustard', 'ఆవాలు', 'ಸಾಸಿವೆ', 'सरसों', 'मोहरी', 'கடுகு', 'കടുക്'], names: { en: 'Mustard' } },
    arecanut: { id: 'arecanut', terms: ['arecanut', 'areca nut', 'supari', 'అడక', 'ಅಡಿಕೆ', 'सुपारी'], names: { en: 'Arecanut' } },
    coffee: { id: 'coffee', terms: ['coffee', 'కాఫీ', 'ಕಾಫಿ'], names: { en: 'Coffee' } },
    pepper: { id: 'pepper', terms: ['black pepper', 'pepper', 'మిరియాలు', 'ಕಾಳುಮೆಣಸು', 'काली मिर्च'], names: { en: 'Pepper' } },
    cardamom: { id: 'cardamom', terms: ['cardamom', 'యాలకులు', 'ಏಲಕ್ಕಿ', 'इलायची'], names: { en: 'Cardamom' } },
    cashew: { id: 'cashew', terms: ['cashew', 'cashewnut', 'జీడిపప్పు', 'ಗೋಡಂಬಿ', 'काजू'], names: { en: 'Cashew' } },
    jowar: { id: 'jowar', terms: ['jowar', 'sorghum', 'జొన్న', 'ಜೋಳ', 'ज्वार', 'ज्वारी'], names: { en: 'Jowar' } },
    bajra: { id: 'bajra', terms: ['bajra', 'pearl millet', 'సజ్జ', 'ಸಜ್ಜೆ', 'बाजरा', 'बाजरी'], names: { en: 'Bajra' } },
    barley: { id: 'barley', terms: ['barley', 'బార్లీ', 'जौ'], names: { en: 'Barley' } },
    sunflower: { id: 'sunflower', terms: ['sunflower', 'పొద్దుతిరుగుడు', 'ಸೂರ್ಯಕಾಂತಿ', 'सूरजमुखी'], names: { en: 'Sunflower' } },
    sesame: { id: 'sesame', terms: ['sesame', 'til', 'నువ్వులు', 'ಎಳ್ಳು', 'तिल'], names: { en: 'Sesame' } },
    chickpea: { id: 'chickpea', terms: ['chickpea', 'chickpeas', 'bengal gram', 'chana', 'శనగ', 'ಕಡಲೆ', 'चना'], names: { en: 'Chickpea' } },
    blueberry: { id: 'blueberry', terms: ['blueberry', 'blueberries'], names: { en: 'Blueberry' } }
};

function extractNonCatalogCropMention(text = '') {
    if (!text || typeof text !== 'string') return null;
    const lower = text.toLowerCase();
    for (const entry of Object.values(NON_CATALOG_CROP_MAP)) {
        for (const term of entry.terms) {
            if (containsCropTerm(lower, term)) {
                return { id: entry.id, names: entry.names, isNonCatalog: true };
            }
        }
    }
    return null;
}

const GENERAL_WEATHER_QUESTION_RE = /\b(?:weather|rain|rainfall|temperature|humidity|wind|forecast|monsoon|climate)\b|(?:వాతావరణం|వర్షం|హವಾಮಾನ|ಮಳೆ|मौसम|बारिश|हवामान|पाऊस|வானிலை|மழை|കാലാവസ്ഥ|മഴ)/i;
function isGeneralWeatherQuestion(cleanMsg = '') {
    if (!cleanMsg || typeof cleanMsg !== 'string') return false;
    return GENERAL_WEATHER_QUESTION_RE.test(cleanMsg) && !detectCropInText(cleanMsg) && !extractNonCatalogCropMention(cleanMsg);
}

const STANDALONE_TOPIC_SWITCH_RE = /(pm[\s-]*kisan|scheme|subsidy|insurance|fasal\s*bima|soil\s*test|soil\s*health\s*card|vermicompost|compost|drip\s*irrigation|sprinkler|weather\s*forecast|rain\s*forecast|tractor|machinery|kisan\s*credit|kcc|harvest\s*storage|new\s*crop|which\s*crop\s*to\s*grow|what\s*crop\s*should\s*i\s*plant|joke|cricket|football|movie|capital\s*of|president|prime\s*minister|మట్టి\s*పరీక్ష|వాతావరణ\s*సమాచారం|పథకం|సబ్సిడీ|ಮಣ್ಣು\s*ಪರೀಕ್ಷೆ|ಹವಾಮಾನ\s*ಮುನ್ಸೂಚನೆ|ಯೋಜನೆ|मिट्टी\s*जांच|मौसम\s*पूर्वानुमान|योजना|सब्सिडी)/i;
const FOLLOWUP_CONTEXT_CUE_RE = /\b(it|its|this|that|these|those|them|same|above|treatment|remedy|cure|control|prevent|manage|protect|precaution|precautions|safety|safe|spray|spraying|sprayed|apply|applying|application|pesticide|fungicide|insecticide|medicine|chemical|fertilizer|neem|neem\s*oil|botanical|dosage|dose|schedule|can\s*i\s*(?:use|apply|spray)|how\s*to\s*(?:treat|control|manage|prevent|grow|cultivate)|how\s*do\s*i\s*(?:treat|grow)|how\s*can\s*i\s*(?:control|treat|prevent|manage|grow)|what\s*to\s*do|what\s*should\s*i\s*(?:spray|apply|do|use|take)|when\s*to\s*(?:spray|apply|harvest)|waiting\s*period|symptoms?|those\s*spots|these\s*leaves|cure\s*it|fix\s*it)\b|(దీనికి|దానికి|ఈ\s*తెగులుకు|ఏ\s*మందు|ఎలా\s*నివారించాలి|జాగ్రత్తలు|ಇದಕ್ಕೆ|ಈ\s*ರೋಗಕ್ಕೆ|ಯಾವ\s*ಔಷಧ|ಮುನ್ನೆಚ್ಚರಿಕೆ|ह्यावर|यावर|काळजी|इसके\s*लिए|कौन\s*सी\s*दवा|कैसे\s*रोकें|सावधानी|सावधानियां|இதற்கு|என்ன\s*மருந்து|முன்னெச்சரிக்கை|ഇതിന്|ഏത്\s*മരുന്ന്)/i;

function resolveChatCropWithHistory(cleanMsg, history, options = {}) {
    const directCrop = detectCropInText(cleanMsg);
    if (directCrop) return directCrop;

    const nonCatalogDirect = extractNonCatalogCropMention(cleanMsg);
    if (nonCatalogDirect) {
        if (options.isPriceQuery) {
            return null;
        }
        return nonCatalogDirect;
    }

    if (options.isPriceQuery) {
        const explicitCandidate = extractRequestedCommodityName(cleanMsg);
        if (explicitCandidate) return null;
    }
    if (STANDALONE_TOPIC_SWITCH_RE.test(cleanMsg) || CLEAR_NON_AGRI_RE.test(cleanMsg) || isGeneralWeatherQuestion(cleanMsg) || isGeneralPesticidePpeQuestion(cleanMsg)) {
        return null;
    }
    if (!Array.isArray(history) || history.length === 0) return null;

    if (!FOLLOWUP_CONTEXT_CUE_RE.test(cleanMsg) && !CONTEXTUAL_HARVEST_ASK_RE.test(cleanMsg)) {
        return null;
    }
    for (let i = history.length - 1; i >= 0; i--) {
        const turn = history[i];
        if (turn && turn.role === 'user' && typeof turn.content === 'string') {
            if (cleanMsg && turn.content.trim() === cleanMsg.trim() && i === history.length - 1) {
                continue;
            }
            const found = detectCropInText(turn.content);
            if (found) return found;

            const nonCatalogHist = extractNonCatalogCropMention(turn.content);
            if (nonCatalogHist) return nonCatalogHist;

            // Stop walking backwards at any intervening unrelated general topic, weather/PPE turn, non-agri prompt, or uncataloged commodity
            if (STANDALONE_TOPIC_SWITCH_RE.test(turn.content) || CLEAR_NON_AGRI_RE.test(turn.content) || isGeneralWeatherQuestion(turn.content) || isGeneralPesticidePpeQuestion(turn.content)) {
                return null;
            }
            if (/(mandi|price|rate|bhav|market)/i.test(turn.content) && extractRequestedCommodityName(turn.content)) {
                return null;
            }
            if (isPostSprayHarvestQuestion(turn.content, [])) {
                return null;
            }
        }
    }
    return null;
}

const CROP_SPECIFIC_ACTION_WITHOUT_CROP_RE = /(leaf|leaves|curl|blight|borer|spots?|wilting|yellowing|aphid|thrips|whitefly|mite|which\s*(?:pesticide|fungicide|fertilizer|spray|medicine)|what\s*(?:pesticide|spray|fertilizer|medicine)|how\s*to\s*treat|mandi\s*price|market\s*rate|what\s*about\s*(?:it|this|that)|fertilizer\s*for\s*(?:it|this|that)|ఆకు|తెగులు|పురుగు|మందు|ఎరువు|ధర|ఎಲೆ|ರೋಗ|ಕೀಟ|ಔಷಧ|ಗೊಬ್ಬರ|ಬೆಲೆ|पत्ती|रोग|कीट|दवा|खाद|भाव|இலை|பூச்சி|மருந்து|വില|ഇല|കീടം|पान|कीड|फवारणी)/i;

function getCropClarificationMessage(lang) {
    const msgs = {
        te: 'కృషి AI సూచన:\n• మీ ప్రశ్నకు ఖచ్చితమైన సలహా లేదా తాజా మండి ధర ఇవ్వడానికి మీరు ఏ పంట (ఉదా: వరి, టమోటా, మిరప, పత్తి, ఉల్లి) గురించి అడుగుతున్నారో దయచేసి తెలపండి.\n• అలాగే మీ పంట వయస్సు లేదా కనిపిస్తున్న లక్షణాలు (ఆకు మచ్చలు, ముడత, పురుగు లేదా మండి మార్కెట్ పేరు) చెబితే మరింత కచ్చితమైన సూచన అందిస్తాను.',
        kn: 'ಕೃಷಿ AI ಮಾರ್ಗದರ್ಶಿ:\n• ನಿಖರವಾದ ಕೃಷಿ ಸಲಹೆ ಅಥವಾ ಮಂಡಿ ಬೆಲೆ ನೀಡಲು ದಯವಿಟ್ಟು ನೀವು ಯಾವ ಬೆಳೆ (ಉದಾ: ಭತ್ತ, ಟೊಮೆಟೊ, ಮೆಣಸಿನಕಾಯಿ, ಈರುಳ್ಳಿ, ಆಲೂಗಡ್ಡೆ) ಬಗ್ಗೆ ಕೇಳುತ್ತಿದ್ದೀರಿ ಎಂಬುದನ್ನು ತಿಳಿಸಿ.\n• ಬೆಳೆಯ ಹಂತ ಅಥವಾ ಲಕ್ಷಣಗಳನ್ನು (ಎಲೆ ಮಚ್ಚೆ, ಕೀಟ ಬಾಧೆ ಅಥವಾ ಮಂಡಿ ಹೆಸರು) ತಿಳಿಸಿದರೆ ಸರಿಯಾದ ಮಾಹಿತಿ ನೀಡಲಾಗುವುದು.',
        hi: 'कृषि AI सलाह:\n• सटीक खेती सलाह या ताज़ा मंडी भाव बताने के लिए कृपया बताएं कि आप किस फसल (जैसे धान, टमाटर, गेहूं, प्याज, आलू, मिर्च) के बारे में पूछ रहे हैं।\n• यदि कोई रोग/कीट है तो पत्तियों के लक्षण या अपनी मंडी/जिले का नाम भी बताएं।',
        ta: 'கிருஷி AI ஆலோசனை:\n• சரியான வேளாண் ஆலோசனை அல்லது மண்டி விலையை வழங்க, நீங்கள் எந்த பயிர் (எ.கா: நெல், தக்காளி, வெங்காயம், மிளகாய்) பற்றி கேட்கிறீர்கள் என்பதைக் குறிப்பிடவும்.',
        ml: 'കൃഷി AI നിർദ്ദേശം:\n• കൃത്യമായ കാർഷിക ഉപദേശമോ മണ്ഡി വിലയോ നൽകുന്നതിന്, നിങ്ങൾ ഏത് വിളയെക്കുറിച്ചാണ് (ഉദാ: നെല്ല്, തക്കാളി, ഉള്ളി, കുരുമുളക്) ചോദിക്കുന്നതെന്ന് വ്യക്തമാക്കുക.',
        mr: 'कृषी AI मार्गदर्शन:\n• अचूक शेती सल्ला किंवा मंडी बाजारभाव देण्यासाठी कृपया तुम्ही कोणत्या पिकाबद्दल (उदा. भात, टोमॅटो, कांदा, बटाटा, मिरची) विचारत आहात ते सांगा.',
        en: 'Krishi AI Clarification:\n• Could you please mention which crop or commodity you are asking about (for example, paddy, tomato, onion, potato, chilli, or cotton)?\n• Sharing the crop name along with symptoms or your market/state helps Krishi AI give accurate, crop-specific advice without guessing.'
    };
    return msgs[lang] || msgs.en;
}

const EXPLICIT_VIDEO_REQUEST_RE = /(video|videos|youtube|tutorial|watch|demo|వీడియో|వెబినార్|ವೀಡಿಯೊ|वीडियो|यूट्यूब|வீடியோ|വീഡിയോ|व्हिडिओ)/i;

function isVideoRecommendedForChat({ cleanMsg = '', isPriceQuery = false, isWaitingPeriodQuery = false, needsCropClarification = false, isGreeting = false, isDomainBlocked = false } = {}) {
    if (isGreeting || isDomainBlocked) return false;
    if (EXPLICIT_VIDEO_REQUEST_RE.test(cleanMsg)) return true;
    if (isPriceQuery || isWaitingPeriodQuery || needsCropClarification) return false;
    return true;
}

// Dedicated Chatbot Agent endpoint (Optimized: Sub-second response, deduplicated, grounded)
router.post('/chat', aiLimiter, requireFarmerAuth, async (req, res) => {
    try {
        const { message, language, weatherData, location, history } = req.body;

        if (!message || typeof message !== 'string' || !message.trim()) {
            return res.status(400).json({ error: 'Message is required.' });
        }

        const cleanMsg = message.trim();
        const langMap = { 'en': 'English', 'kn': 'Kannada', 'ta': 'Tamil', 'te': 'Telugu', 'ml': 'Malayalam', 'hi': 'Hindi', 'mr': 'Marathi' };
        const rawReqLang = typeof language === 'string' ? language.trim().toLowerCase() : '';
        const profileLang = typeof req.farmer?.preferred_language === 'string' ? req.farmer.preferred_language.trim().toLowerCase() : '';
        const clientLang = langMap[rawReqLang] ? rawReqLang : (langMap[profileLang] ? profileLang : 'en');
        const targetLang = langMap[clientLang] || 'English';

        // Strict location precedence: explicit request -> saved farmer profile -> neutral (never assume Bengaluru/Polanahalli)
        const locCtx = resolveFarmerLocationContext(location, req.farmer);
        const locName = locCtx.locationLabel;

        const rawHistory = Array.isArray(history)
            ? history
                .filter(h => h && (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
                .slice(-6)
                .map(h => ({ role: h.role, content: h.content.trim().slice(0, 400) }))
            : [];
        // Guard against duplicate trailing user message matching cleanMsg
        const validHistory = (rawHistory.length > 0 && rawHistory[rawHistory.length - 1].role === 'user' && rawHistory[rawHistory.length - 1].content === cleanMsg)
            ? rawHistory.slice(0, -1)
            : rawHistory;
        const hasHistory = validHistory.length > 0;

        if (GREETING_ONLY_RE.test(cleanMsg)) {
            return res.json({ advice: getLocalizedChatGreeting(clientLang), source: 'greeting', language: clientLang, activeCrop: null, recommendVideos: false });
        }

        const isPriceQuery = /(mandi|prices?|rates?|cost|bhav|market|quintal|బెಲೆ|ಬೆಲೆ|ದರ|ದರಗಳು|ಧಾರಣೆ|भाव|दर|ధర|ధరలు|விலை|വില|बाजारभाव)/i.test(cleanMsg);
        const isWaitingPeriodQuery = isPostSprayHarvestQuestion(cleanMsg, validHistory);
        const isGeneralPpeQuery = isGeneralPesticidePpeQuestion(cleanMsg);

        const directCrop = detectCropInText(cleanMsg);
        const contextCrop = resolveChatCropWithHistory(cleanMsg, validHistory, { isPriceQuery });
        const nonCatalogDirectCrop = extractNonCatalogCropMention(cleanMsg);
        const hasCurrentAgriSignal = Boolean(directCrop) || Boolean(contextCrop) || Boolean(nonCatalogDirectCrop) || isPriceQuery || isWaitingPeriodQuery || isGeneralPpeQuery || CHAT_AGRI_DOMAIN_RE.test(cleanMsg) || FOLLOWUP_CONTEXT_CUE_RE.test(cleanMsg);

        // Non-agricultural queries must ALWAYS trigger domain_guard even when prior turns were agricultural
        if (!directCrop && !nonCatalogDirectCrop && !isPriceQuery && !isWaitingPeriodQuery && !isGeneralPpeQuery && !CHAT_AGRI_DOMAIN_RE.test(cleanMsg) && CLEAR_NON_AGRI_RE.test(cleanMsg)) {
            return res.json({ advice: getLocalizedNonAgriRedirect(clientLang), source: 'domain_guard', activeCrop: null, language: clientLang, recommendVideos: false });
        }
        if (!hasCurrentAgriSignal && CLEAR_NON_AGRI_RE.test(cleanMsg)) {
            return res.json({ advice: getLocalizedNonAgriRedirect(clientLang), source: 'domain_guard', activeCrop: null, language: clientLang, recommendVideos: false });
        }

        const histSig = hasHistory ? validHistory.map(h => h.content.slice(0, 40)).join('|') : '';
        const inFlightHash = crypto.createHash('sha256').update(`${req.farmerId || req.ip}|${clientLang}|${locName || 'neutral'}|${cleanMsg}|${histSig}`).digest('hex').slice(0, 20);
        if (inFlightChatRequests.has(inFlightHash)) {
            const existingResult = await inFlightChatRequests.get(inFlightHash);
            return res.json(existingResult);
        }

        // Safe UTF-8 SHA-256 cache lookup ONLY for single-turn, non-price, non-PHI-safety queries
        const msgDigest = crypto.createHash('sha256').update(`${clientLang}|${locName || 'neutral'}|${cleanMsg.toLowerCase()}`).digest('hex').slice(0, 24);
        const chatCacheKey = `chat2_${clientLang}_${msgDigest}`;
        if (!hasHistory && !isPriceQuery && !isWaitingPeriodQuery) {
            const cachedAnswer = chatResponseCache.get(chatCacheKey);
            if (cachedAnswer && (Date.now() - cachedAnswer.timestamp) < CHAT_CACHE_TTL) {
                const cachedPayload = typeof cachedAnswer.data === 'string'
                    ? { advice: cachedAnswer.data, provider: 'cache', model: null, activeCrop: contextCrop, recommendVideos: isVideoRecommendedForChat({ cleanMsg }) }
                    : cachedAnswer.data;
                return res.json({
                    advice: cachedPayload.advice,
                    source: 'cache',
                    degraded: false,
                    fallbackReason: null,
                    provider: cachedPayload.provider || 'cache',
                    model: cachedPayload.model || null,
                    language: clientLang,
                    activeCrop: cachedPayload.activeCrop || (contextCrop ? { id: contextCrop.id || contextCrop.slug, names: contextCrop.names } : null),
                    recommendVideos: cachedPayload.recommendVideos !== false
                });
            }

            try {
                const dbChat = await query(
                    'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW()',
                    [chatCacheKey]
                );
                if (dbChat.rows[0]?.payload?.advice) {
                    const cachedSafeAdvice = applyChemicalSafetyGuard(dbChat.rows[0].payload.advice, clientLang, cleanMsg, contextCrop);
                    const recVidFlag = dbChat.rows[0].payload.recommendVideos !== undefined
                        ? Boolean(dbChat.rows[0].payload.recommendVideos)
                        : isVideoRecommendedForChat({ cleanMsg });
                    const cachedEntry = {
                        advice: cachedSafeAdvice,
                        provider: dbChat.rows[0].payload.provider || 'db_cache',
                        model: dbChat.rows[0].payload.model || null,
                        activeCrop: dbChat.rows[0].payload.activeCrop || (contextCrop ? { id: contextCrop.id || contextCrop.slug, names: contextCrop.names } : null),
                        recommendVideos: recVidFlag
                    };
                    chatResponseCache.set(chatCacheKey, { data: cachedEntry, timestamp: Date.now() });
                    return res.json({
                        advice: cachedSafeAdvice,
                        source: 'db_cache',
                        degraded: false,
                        fallbackReason: null,
                        provider: cachedEntry.provider,
                        model: cachedEntry.model,
                        language: clientLang,
                        activeCrop: cachedEntry.activeCrop,
                        recommendVideos: recVidFlag
                    });
                }
            } catch (_) {}
        }

        const executeChat = async () => {
            let activeCrop = directCrop || contextCrop;
            let requestedCommodityLabel = '';

            // Dynamic mandi commodity discovery & Rice-vs-Paddy disambiguation
            if (isPriceQuery) {
                const catalog = await loadDistinctMandiCommodities();
                const dynamicMatch = detectDynamicMandiCommodity(cleanMsg, catalog);
                const mentionsRiceNotPaddy = /\b(?:rice|basmati\s*rice|broken\s*rice)\b|(?:బియ్యం|అన్నం|ಅಕ್ಕಿ|चावल|तांदूळ|அரிசி|അരി)/i.test(cleanMsg)
                    && !/\b(?:paddy|dhan)\b|(?:వరి|ಭತ್ತ|धान|भात|நெல்|നെല്ല്)/i.test(cleanMsg);
                const hasRiceCatalogRow = Array.isArray(catalog) && catalog.some(c => /^rice$/i.test(String(c).trim()));
                if (mentionsRiceNotPaddy && hasRiceCatalogRow) {
                    activeCrop = {
                        id: 'rice',
                        rawCommodity: 'Rice',
                        names: { en: 'Rice', te: 'బియ్యం', kn: 'ಅಕ್ಕಿ', hi: 'चावल', ta: 'அரிசி', ml: 'അരി', mr: 'तांदूळ' }
                    };
                } else if (!directCrop && dynamicMatch) {
                    activeCrop = dynamicMatch;
                } else if (!directCrop && !dynamicMatch) {
                    requestedCommodityLabel = nonCatalogDirectCrop?.names?.en || extractRequestedCommodityName(cleanMsg);
                    if (requestedCommodityLabel) {
                        activeCrop = null;
                    }
                }
            }

            const needsCropClarification = !activeCrop && !requestedCommodityLabel && !isWaitingPeriodQuery && !isGeneralPpeQuery && CROP_SPECIFIC_ACTION_WITHOUT_CROP_RE.test(cleanMsg);
            const recommendVideos = isVideoRecommendedForChat({
                cleanMsg,
                isPriceQuery,
                isWaitingPeriodQuery,
                needsCropClarification
            });

            if (isWaitingPeriodQuery) {
                const includePostSprayCare = /(?:precaution|precautions|care)/i.test(cleanMsg);
                const safePhiReply = getSafeWaitingPeriodGuidance(clientLang, activeCrop, includePostSprayCare);
                return {
                    advice: safePhiReply,
                    source: 'safety_guard',
                    degraded: false,
                    fallbackReason: null,
                    provider: 'safety-policy',
                    model: null,
                    language: clientLang,
                    activeCrop: activeCrop ? { id: activeCrop.id || activeCrop.slug, names: activeCrop.names } : null,
                    recommendVideos
                };
            }

            if (isGeneralPpeQuery && !activeCrop) {
                return {
                    advice: getGeneralPesticidePpeGuidance(clientLang),
                    source: 'safety_guard',
                    degraded: false,
                    fallbackReason: null,
                    provider: 'safety-policy',
                    model: null,
                    language: clientLang,
                    activeCrop: null,
                    recommendVideos
                };
            }

            if (needsCropClarification) {
                return {
                    advice: getCropClarificationMessage(clientLang),
                    source: 'clarification',
                    degraded: false,
                    fallbackReason: null,
                    provider: 'policy',
                    model: null,
                    language: clientLang,
                    activeCrop: null,
                    recommendVideos
                };
            }

            let mandiSnippet = '';
            let mandiData = null;
            const queryTargetCropName = activeCrop
                ? (activeCrop.rawCommodity || activeCrop.id || activeCrop.names?.en)
                : requestedCommodityLabel;

            const inMsgGeo = isPriceQuery ? extractLocationHintsFromMessage(cleanMsg) : { stateHint: '', districtHint: '' };
            const effectiveStateHint = inMsgGeo.stateHint || locCtx.stateHint;
            const effectiveDistrictHint = inMsgGeo.districtHint || (inMsgGeo.stateHint ? '' : locCtx.districtHint);

            if (isPriceQuery && queryTargetCropName) {
                mandiData = await fetchMandiCropContext(queryTargetCropName, effectiveStateHint, effectiveDistrictHint);
                if (mandiData && mandiData.available) {
                    const scopeDesc = mandiData.matchedScope === 'district'
                        ? `Local District/Market Match (${mandiData.districtFiltered || mandiData.stateFiltered})`
                        : (mandiData.matchedScope === 'state'
                            ? `State Match (${mandiData.stateFiltered})`
                            : (mandiData.matchedScope === 'national_fallback'
                                ? `Pan-India Benchmark Fallback (no recent database records found for ${[effectiveDistrictHint, effectiveStateHint].filter(Boolean).join(', ')})`
                                : 'Pan-India Database Match'));
                    const staleWarning = mandiData.isStale
                        ? ` STALE RECORD WARNING: Latest arrival date ${mandiData.latestArrivalDate} is ${mandiData.ageDays} days old (> ${mandiData.freshnessThresholdDays}-day threshold). Do NOT call this today's price; clearly state the historical arrival date.`
                        : '';
                    const geoFallbackNote = mandiData.matchedScope === 'national_fallback'
                        ? ` GEO FALLBACK NOTICE: Inform the farmer clearly that no records matched their requested local district/state, and quote the Pan-India markets instead without claiming them as local prices.`
                        : '';
                    mandiSnippet = `Verified Mandi Market Data: ${mandiData.commodityMatched} - Modal Price: ${mandiData.avgModalPrice} (Range: ${mandiData.priceRange}, Unit: ${mandiData.unit}, Source: ${mandiData.source}, Scope: ${scopeDesc}, Latest Arrival: ${mandiData.latestArrivalDate || 'recent'}${mandiData.isStale ? ' [OLDER/STALE]' : ' [FRESH]'}). Sample Arrivals: ${mandiData.sampleMandiPrices}.${staleWarning}${geoFallbackNote}`;
                }
            }

            const hasVerifiedMandiData = Boolean(mandiData && mandiData.available);
            const mandiUnavailableRule = (isPriceQuery && !hasVerifiedMandiData)
                ? `UNAVAILABLE IN DATABASE: Verified live mandi price records for "${queryTargetCropName || 'this commodity'}" are NOT currently available in Krishi Vaani's database. Do NOT invent, estimate, or state any rupee price, price range, ₹/kg, ₹/quintal, or market figures. NEVER claim that only tomato or only specific crops are supported—state honestly that verified mandi records for "${queryTargetCropName || 'the requested commodity'}" were not found in recent database arrivals and advise checking the Krishi Vaani Marketplace page or local APMC.\n`
                : (isPriceQuery && hasVerifiedMandiData
                    ? 'Quote ONLY the Verified Mandi Market Data figures and arrival dates above in ₹/Quintal; do not invent unlisted mandi prices or per-kg guesses.\n'
                    : '');

            const clarificationRule = needsCropClarification
                ? 'MISSING CROP CONTEXT: The farmer did not specify which crop or commodity they are asking about. Politely ask which crop they need help with (do NOT assume Tomato or any default crop).\n'
                : '';

            const compactWeather = formatWeatherCompact(weatherData, 'en');
            const locationPromptLine = locName
                ? `Farmer Location: ${locName}`
                : 'Farmer Location: Not specified by farmer (India — neutral greeting ONLY; do NOT mention or guess any city, town, village, or district name).';

            const systemPrompt = `You are Krishi AI, an expert, empathetic Indian agricultural scientist and Krishi Vigyan Kendra (KVK) extension advisor.
${locationPromptLine}
Observed Weather: ${compactWeather}
${activeCrop ? `Conversation Crop Context: ${activeCrop.names?.en || activeCrop.id}\n` : ''}${mandiSnippet ? mandiSnippet + '\n' : ''}${mandiUnavailableRule}${clarificationRule}
STRICT RULES:
1. Language Purity: Reply 100% in ${targetLang} native script ONLY. Write ALL crop names, pests, and explanations in ${targetLang} without mixing English prose or Hindi/Devanagari characters inside Kannada/Telugu; keep only short acronyms (NPK, pH, EC, IPM, DAP, Bt, KVK, CIBRC, PHI) as needed.
2. Relevance & Context: Directly answer the farmer's exact crop and problem using conversation history only when relevant to a follow-up. If crop context is missing or unclear, ask for clarification instead of assuming Tomato. Stay strictly within agriculture; politely redirect off-topic queries back to farming.
3. Location Privacy: Never repeat unverified village or city names blindly in greetings or advice unless location is verified above.
4. Accuracy, PHI & Chemical Safety: Distinguish general preventive/IPM guidance from uncertain field diagnosis. NEVER invent chemical pesticide brand names, dosages (ml, g, kg per litre or acre), or fixed waiting-period / Pre-Harvest Interval (PHI) day counts (never say "7-10 days"). If asked about harvest waiting time after spraying, ask for the pesticide/product name, crop, and application date, check the CIBRC-registered label, and advise confirming with a local Agriculture Officer or KVK. Whenever sprays or chemicals are discussed, explicitly tell the farmer to confirm with a local Agriculture Officer or KVK before spraying.
5. Clarification & Format: Give 3 concise, practical bullet points (prevention, organic/IPM action, monitoring). If crop stage, weather, or symptom details are missing, end with 1 short clarifying question.`;

            const messages = [{ role: 'system', content: systemPrompt }, ...validHistory, { role: 'user', content: cleanMsg }];

            let chatResult = null;
            let usedLiveAi = false;
            let fallbackReason = null;
            let aiProvider = 'offline-agronomy';
            let aiModel = null;

            const llmRes = await callWithProviders({
                messages,
                maxTokens: 700,
                temperature: 0.3,
                budgetMs: 16500,
                validateResponse: (content) => {
                    const cleanedChat = stripReasoningText(content);
                    if (isPriceQuery && !hasVerifiedMandiData && hasInventedMandiPrice(cleanedChat)) {
                        console.warn('Chat output rejected by unverified mandi price guard');
                        return { valid: false, reason: 'unverified_price_hallucination' };
                    }
                    if (isCleanRegionalOutput(cleanedChat, clientLang)) {
                        return { valid: true, value: applyChemicalSafetyGuard(cleanedChat, clientLang, cleanMsg, activeCrop, validHistory) };
                    }
                    console.warn(`Chat output rejected by language/quality guard for lang=${clientLang}`);
                    return { valid: false, reason: 'quality_guard' };
                }
            });

            if (llmRes.ok && llmRes.validated) {
                chatResult = llmRes.validated;
                usedLiveAi = true;
                aiProvider = llmRes.provider || 'gemini';
                aiModel = llmRes.model || null;
            } else {
                fallbackReason = (isPriceQuery && !hasVerifiedMandiData && (llmRes.fallbackReason === 'quality_guard' || llmRes.fallbackReason === 'unverified_price_hallucination'))
                    ? 'mandi_data_unavailable'
                    : (llmRes.fallbackReason || 'ai_unavailable');
            }

            if (!chatResult) {
                if (isPriceQuery && !hasVerifiedMandiData) {
                    chatResult = getUnverifiedMandiUnavailableMessage(clientLang, activeCrop || requestedCommodityLabel, locCtx.stateHint);
                    fallbackReason = fallbackReason || 'mandi_data_unavailable';
                } else if (needsCropClarification) {
                    chatResult = getCropClarificationMessage(clientLang);
                } else {
                    chatResult = applyChemicalSafetyGuard(
                        getEnhancedChatFallback(cleanMsg, clientLang, weatherData, locName, mandiData, activeCrop, validHistory, needsCropClarification),
                        clientLang,
                        cleanMsg,
                        activeCrop
                    );
                }
                usedLiveAi = false;
                aiProvider = 'offline-agronomy';
                aiModel = null;
            }

            const serializedActiveCrop = activeCrop ? { id: activeCrop.id || activeCrop.slug, names: activeCrop.names } : null;

            if (usedLiveAi && !hasHistory && !isPriceQuery && !needsCropClarification && chatResult && chatResult.length > 25) {
                chatResponseCache.set(chatCacheKey, {
                    data: { advice: chatResult, provider: aiProvider, model: aiModel, activeCrop: serializedActiveCrop, recommendVideos },
                    timestamp: Date.now()
                });
                query(
                    `INSERT INTO seasonal_cache (key, payload, expires_at)
                     VALUES ($1, $2::jsonb, NOW() + INTERVAL '1 hour')
                     ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                    [chatCacheKey, JSON.stringify({ advice: chatResult, provider: aiProvider, model: aiModel, activeCrop: serializedActiveCrop, recommendVideos })]
                ).catch(() => {});
            }

            return {
                advice: chatResult,
                source: usedLiveAi ? 'ai' : 'fallback',
                degraded: !usedLiveAi,
                fallbackReason: usedLiveAi ? null : (fallbackReason || 'ai_unavailable'),
                provider: aiProvider,
                model: aiModel,
                language: clientLang,
                activeCrop: serializedActiveCrop,
                recommendVideos
            };
        };

        const executionPromise = executeChat();
        inFlightChatRequests.set(inFlightHash, executionPromise);
        try {
            const finalResult = await executionPromise;
            res.json(finalResult);
        } finally {
            inFlightChatRequests.delete(inFlightHash);
        }
    } catch (error) {
        console.error('Chat API Error:', error.response?.data || error.message);
        res.status(500).json({ error: 'AI service is temporarily unavailable. Please try again shortly.' });
    }
});

// Dedicated YouTube Agricultural Video Recommendations endpoint (non-blocking companion for /chat)
router.post('/youtube-recommendations', youtubeLimiter, requireFarmerAuth, async (req, res) => {
    try {
        const question = String(req.body?.question || '').trim();
        if (!question) {
            return res.status(400).json({ success: false, error: 'Question text is required.' });
        }

        let lang = typeof req.body?.language === 'string' && req.body.language.trim()
            ? req.body.language.trim().toLowerCase()
            : '';
        if (!lang && req.farmer?.preferred_language) {
            lang = String(req.farmer.preferred_language).trim().toLowerCase();
        }
        if (!lang) lang = 'en';

        const isPriceQuery = /(mandi|prices?|rates?|cost|bhav|market|quintal|బెಲೆ|ಬೆಲೆ|ದರ|ದರಗಳು|ಧಾರಣೆ|भाव|दर|ధర|ధరలు|விலை|വില|बाजारभाव)/i.test(question);
        const isWaitingPeriodQuery = isPostSprayHarvestQuestion(question);
        if (!isVideoRecommendedForChat({ cleanMsg: question, isPriceQuery, isWaitingPeriodQuery })) {
            return res.json({
                success: true,
                available: false,
                skipped: true,
                reason: 'not_video_relevant',
                language: lang,
                videos: []
            });
        }

        const cropHint = typeof req.body?.cropHint === 'string' ? req.body.cropHint.trim() : '';
        const questionCrop = detectCropInText(question) || extractNonCatalogCropMention(question);
        // Never fall back to an older cropHint when asking general pesticide PPE/safety questions or when a new crop is named
        let matchedCrop = questionCrop;
        if (!matchedCrop && cropHint && !STANDALONE_TOPIC_SWITCH_RE.test(question) && !isGeneralWeatherQuestion(question) && !isGeneralPesticidePpeQuestion(question)) {
            const requestedUnknown = isPriceQuery ? extractRequestedCommodityName(question) : '';
            if (!requestedUnknown) {
                matchedCrop = detectCropInText(cropHint) || extractNonCatalogCropMention(cropHint);
            }
        }
        const result = await searchAgriculturalVideos({
            question,
            language: lang,
            matchedCrop
        });

        res.json({
            success: true,
            ...result
        });
    } catch (err) {
        console.error('YouTube recommendations endpoint error:', err.message);
        res.json({
            success: true,
            available: false,
            reason: 'api_error',
            videos: []
        });
    }
});

// Farmer feedback endpoint for chatbot reply quality monitoring (logs to user_activity_logs)
router.post('/feedback', feedbackLimiter, requireFarmerAuth, async (req, res) => {
    try {
        const rating = req.body?.rating === 'up' || req.body?.rating === 'down' ? req.body.rating : null;
        if (!rating) {
            return res.status(400).json({ success: false, error: 'Valid rating (up or down) is required.' });
        }
        const language = String(req.body?.language || 'en').trim().toLowerCase().slice(0, 10);
        const source = String(req.body?.source || 'unknown').trim().slice(0, 30);
        const question = String(req.body?.question || '').trim().slice(0, 180);
        const replySnippet = String(req.body?.reply || req.body?.replySnippet || '').trim().slice(0, 180);

        await Farmer.logActivity(req.farmerId, 'CHAT_FEEDBACK', {
            rating,
            language,
            source,
            question,
            replySnippet
        });

        res.json({ success: true });
    } catch (err) {
        console.error('Chat feedback error:', err.message);
        res.status(500).json({ success: false, error: 'Could not save feedback.' });
    }
});

// Intelligent, grounded agronomic fallback generator
function getEnhancedChatFallback(message, lang, weatherData, locName, mandiData, matchedCrop, history = [], needsCropClarification = false) {
    const currentMsg = String(message || '').trim();
    if (GREETING_ONLY_RE.test(currentMsg)) {
        return getLocalizedChatGreeting(lang);
    }

    if (WAITING_PHI_RE.test(currentMsg)) {
        return getSafeWaitingPeriodGuidance(lang, matchedCrop);
    }

    if (needsCropClarification) {
        return getCropClarificationMessage(lang);
    }

    const directMsgCrop = detectCropInText(currentMsg);
    const compactWeather = formatWeatherCompact(weatherData, lang);
    // Only consider farmer ('user') turns for follow-up context; never let assistant greeting/boilerplates dictate intent
    const userHistoryText = Array.isArray(history)
        ? history.filter(h => h && h.role === 'user' && typeof h.content === 'string').map(h => h.content).join(' ')
        : '';

    const PEST_RE = /(pest|insect|worm|borer|aphid|thrips|whitefly|mite|disease|fungus|blight|curl|wilt|rot|spot|yellow|ಕೀಟ|ಹುಳು|ರೋಗ|ಮಚ್ಚೆ|ಬೂದು|ಮುದುರು|ಹಳದಿ|తెగుల|తెగుళ్ల|పురుగు|దోమ|నల్లి|ఆకుముడత|పసుపు|కుళ్ళు|कीट|कीड़े|रोग|फफूंद|झुलसा|मरोड़|पीलापन|कीड|करपा|पर्णगुच्छ|चुरडा|मुरडा|अळी|सुरवंट|பூச்சி|நோய்|சுருட்டு|வாடல்|மஞ்சள்|கட்டுப்படுத்து|കീടം|രോഗം|ചുരുളൽ|നിയന്ത്രിക്ക)/i;
    const NUTRIENT_WATER_RE = /(fertilizer|urea|dap|npk|potash|nitrogen|nutrient|deficiency|irrigat|drainage|water|ಗೊಬ್ಬರ|ಪೋಷಕಾಂಶ|ನೀರಾವರಿ|ನೀರು|ఎరువు|పోషక|నీటిపారుదల|నీరు|खाद|उर्वरक|सिंचाई|जल|निकासी|खत|सिंचन|उपाय|உரம்|நீர்ப்பாசனம்|വളം|ജലസേചനം)/i;
    const NEEM_ORGANIC_RE = /(neem|organic|bio|ಬೇವಿನ|ಸಾವಯವ|ವೇಪ|వేప|సేంద్రీయ|నీమ్|नीम|जैविक|ಪಿಚಿಕಾರಿ|పిచికారీ|छिड़काव|कडुलिंब|வேம்பு|വേപ്പെണ്ണ)/i;
    const WEATHER_RE = /(rain|weather|temperature|climate|wind|humidity|forecast|monsoon|spray|ಮಳೆ|ಹವಾಮಾನ|ತಾಪಮಾನ|ಗಾಳಿ|వర్షం|వాతావరణం|ఉష్ణోగ్రత|గాలి|बारिश|मौसम|तापमान|हवा|नमी|पाऊस|हवामान|மழை|வானிலை|மழ|കാലാവസ്ഥ)/i;

    const msgIsNeem = NEEM_ORGANIC_RE.test(currentMsg);
    const msgIsPest = PEST_RE.test(currentMsg);
    const msgIsNutrientOrWater = NUTRIENT_WATER_RE.test(currentMsg);
    const msgIsWeather = WEATHER_RE.test(currentMsg);

    // Current user message intent takes priority over prior conversation turns
    const isCurrentExplicitWeather = msgIsWeather && !msgIsPest && !msgIsNeem && !directMsgCrop;
    const hasCurrentExplicitTopic = msgIsNeem || msgIsPest || msgIsNutrientOrWater || msgIsWeather || Boolean(directMsgCrop);
    const topicText = directMsgCrop ? currentMsg : (hasCurrentExplicitTopic ? currentMsg : `${currentMsg} ${userHistoryText}`.trim());

    const crop = directMsgCrop || (!isCurrentExplicitWeather ? matchedCrop : null);

    // 1. Mandi Price query fallback (includes arrival date, freshness flag, and explicit scope attribution across all 7 languages)
    if (mandiData && mandiData.available) {
        const dtStr = mandiData.latestArrivalDate || 'recent';
        const scopeText = mandiData.matchedScope === 'district'
            ? (mandiData.districtFiltered || mandiData.stateFiltered || 'Local District')
            : (mandiData.matchedScope === 'state'
                ? `${mandiData.stateFiltered} State`
                : (mandiData.matchedScope === 'national_fallback'
                    ? `Pan-India fallback (${mandiData.districtFiltered || mandiData.stateFiltered} records unavailable)`
                    : 'Pan-India'));
        const staleTag = mandiData.isStale
            ? {
                kn: `ಹಳೆಯ ದಾಖಲೆ (${mandiData.ageDays} ದಿನಗಳ ಹಿಂದಿನದು — ಇಂದಿನ ಬೆಲೆಯಲ್ಲ)`,
                te: `పాత రికార్డు (${mandiData.ageDays} రోజుల క్రితం — ఇది ఈరోజు ధర కాదు)`,
                hi: `पुराना रिकॉर्ड (${mandiData.ageDays} दिन पुराना — यह आज का भाव नहीं है)`,
                ta: `பழைய பதிவு (${mandiData.ageDays} நாட்களுக்கு முந்தையது — இன்றைய விலை அல்ல)`,
                ml: `പഴയ രേഖ (${mandiData.ageDays} ദിവസം പഴയത് — ഇന്നത്തെ വിലയല്ല)`,
                mr: `जुनी नोंद (${mandiData.ageDays} दिवसांपूर्वीची — आजचा भाव नाही)`,
                en: `Older record (${mandiData.ageDays} days old, >${mandiData.freshnessThresholdDays}d — not today's live price)`
            }[lang]
            : {
                kn: `ತಾಜಾ ದಾಖಲೆ`, te: `తాజా రికార్డు`, hi: `ताज़ा रिकॉर्ड`, ta: `புதிய பதிவு`, ml: `പുതിയ രേഖ`, mr: `ताजी नोंद`, en: `Fresh arrival`
            }[lang];

        if (lang === 'kn') {
            return `ಕೃಷಿ AI ಮಾರುಕಟ್ಟೆ ಮಾಹಿತಿ:\n• ಸರಕು: ${mandiData.commodityMatched}\n• ಸರಾಸರಿ ಬೆಲೆ: ${mandiData.avgModalPrice}\n• ಬೆಲೆ ವ್ಯಾಪ್ತಿ: ${mandiData.priceRange}\n• ದಿನಾಂಕ & ಸ್ಥಿತಿ: ${dtStr} (${staleTag})\n• ವ್ಯಾಪ್ತಿ: ${scopeText}\n• ಮಾರುಕಟ್ಟೆಗಳು: ${mandiData.sampleMandiPrices}\n(ಮೂಲ: AGMARKNET / Krishi Vaani ಡೇಟಾಬೇಸ್).`;
        }
        if (lang === 'te') {
            return `కృషి AI మార్కెట్ సమాచారం:\n• పంట: ${mandiData.commodityMatched}\n• సగటు ధర: ${mandiData.avgModalPrice}\n• ధర శ్రేణి: ${mandiData.priceRange}\n• తేదీ & స్థితి: ${dtStr} (${staleTag})\n• పరిధి: ${scopeText}\n• మార్కెట్లు: ${mandiData.sampleMandiPrices}\n(మూలం: AGMARKNET / Krishi Vaani డేటాబೇಸ್).`;
        }
        if (lang === 'hi') {
            return `कृषि AI मंडी भाव:\n• फसल: ${mandiData.commodityMatched}\n• औसत भाव: ${mandiData.avgModalPrice}\n• भाव दायरा: ${mandiData.priceRange}\n• तारीख व स्थिति: ${dtStr} (${staleTag})\n• क्षेत्र: ${scopeText}\n• मंडियां: ${mandiData.sampleMandiPrices}\n(स्रोत: AGMARKNET / Krishi Vaani डेटाबेस)।`;
        }
        if (lang === 'ta') {
            return `கிருஷி AI சந்தை தகவல்:\n• பயிர்: ${mandiData.commodityMatched}\n• சராசரி விலை: ${mandiData.avgModalPrice}\n• விலை வரம்பு: ${mandiData.priceRange}\n• தேதி & நிலை: ${dtStr} (${staleTag})\n• பகுதி: ${scopeText}\n• சந்தைகள்: ${mandiData.sampleMandiPrices}\n(ஆதாரம்: AGMARKNET / Krishi Vaani).`;
        }
        if (lang === 'ml') {
            return `കൃഷി AI വിപണി വിവരം:\n• വിള: ${mandiData.commodityMatched}\n• ശരാശരി വില: ${mandiData.avgModalPrice}\n• വില പരിധി: ${mandiData.priceRange}\n• തീയതി & നില: ${dtStr} (${staleTag})\n• പരിധി: ${scopeText}\n• വിപണികൾ: ${mandiData.sampleMandiPrices}\n(ഉറവിടം: AGMARKNET / Krishi Vaani).`;
        }
        if (lang === 'mr') {
            return `कृषी AI बाजारभाव माहिती:\n• पीक: ${mandiData.commodityMatched}\n• सरासरी भाव: ${mandiData.avgModalPrice}\n• दर श्रेणी: ${mandiData.priceRange}\n• तारीख व स्थिती: ${dtStr} (${staleTag})\n• कार्यक्षेत्र: ${scopeText}\n• बाजारपेठा: ${mandiData.sampleMandiPrices}\n(स्रोत: AGMARKNET / Krishi Vaani डेटाबेस).`;
        }
        return `Krishi AI Market Advisory:\n• Commodity: ${mandiData.commodityMatched}\n• Average Modal Price: ${mandiData.avgModalPrice}\n• Price Range: ${mandiData.priceRange}\n• Arrival Date & Status: ${dtStr} (${staleTag})\n• Scope: ${scopeText}\n• Markets: ${mandiData.sampleMandiPrices}\n• Source: ${mandiData.source || 'AGMARKNET / PostgreSQL market_prices'}`;
    }

    const mrCropMap = { tomato: 'टोमॅटो', potato: 'बटाटा', onion: 'कांदा', chilli: 'मिरची', paddy: 'भात', wheat: 'गहू', cotton: 'कापूस', maize: 'मका', ragi: 'नाचणी', groundnut: 'भुईमूग', sugarcane: 'ऊस', banana: 'केळी', turmeric: 'हळद', soybean: 'सोयाबीन', brinjal: 'वांगी', okra: 'भेंडी', mango: 'आंबा', coconut: 'नारळ' };
    const cropIdLower = crop ? String(crop.id || crop.slug || '').toLowerCase() : '';
    const rawCropLabel = crop ? ((crop.names && crop.names[lang]) || (lang === 'mr' ? mrCropMap[cropIdLower] : '') || crop.names?.en || crop.id) : '';
    const cropLabel = lang !== 'en' ? rawCropLabel.replace(/\s*\([A-Za-z\s]+\)\s*$/, '').trim() : rawCropLabel;
    const isNeemOrOrganicSpray = !isCurrentExplicitWeather && NEEM_ORGANIC_RE.test(currentMsg);
    const isPestOrDisease = !isCurrentExplicitWeather && PEST_RE.test(topicText);
    const isNutrientOrWater = !isCurrentExplicitWeather && NUTRIENT_WATER_RE.test(topicText);

    // 1b. Specific Neem Oil / Organic IPM Spray follow-up guidance
    if (isNeemOrOrganicSpray) {
        const subject = cropLabel || { kn: 'ಬೆಳೆ', te: 'పంట', hi: 'फसल', mr: 'पीक', ta: 'பயிர்', ml: 'വിള', en: 'crop' }[lang] || 'crop';
        if (lang === 'kn') {
            return `• ಜೈವಿಕ ಕ್ರಿಯೆ: ಬೇವಿನ ಎಣ್ಣೆ ರಸ ಹೀರುವ ಕೀಟಗಳ ಆಹಾರ ಸೇವನೆ ಮತ್ತು ಸಂತಾನೋತ್ಪತ್ತಿಯನ್ನು ತಡೆಯುವುದರಿಂದ ${subject} ಬೆಳೆಗೆ ಆರಂಭಿಕ ಹಂತದಲ್ಲಿ ಉಪಯುಕ್ತವಾಗಿದೆ.\n• ಸಿಂಪಡಣೆ ಸಮಯ: ಎಲೆಗಳ ಕೆಳಭಾಗವೂ ತೇವವಾಗುವಂತೆ ತಂಪಾದ ಬೆಳಗ್ಗೆ ಅಥವಾ ಸಂಜೆ ಗಾಳಿ ಕಡಿಮೆ ಇರುವಾಗ ಸಿಂಪಡಿಸಿ.\n• ಸುರಕ್ಷಿತ ಪ್ರಮಾಣ: ಹವಾಮಾನ (${compactWeather}) ಗಮನಿಸಿ, ನಿಖರ ದ್ರಾವಣ ಪ್ರಮಾಣಕ್ಕಾಗಿ ಬಾಟಲಿ ಲೇಬಲ್ ಅಥವಾ ಸ್ಥಳೀಯ KVK ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
        }
        if (lang === 'te') {
            return `• వేప నూనె పనితీరు: వేప నూనె రసం పీల్చే పురుగుల ఆహారపు అలవాటు మరియు పెరుగుదలను తగ్గించి ${subject} పంటను ప్రారంభ దశలో రక్షిస్తుంది.\n• పిచికారీ విధానం: తేనెటీగలకు హాని కలగకుండా చల్లని ఉదయం లేదా సాయంత్రం ఆకుల అడుగుభాగాన తడిసేలా స్ప్రే చేయండి.\n• ఖచ్చితమైన మోతాదు: వాతావరణం (${compactWeather}) దృష్ట్యా, లీటరు నీటికి సరైన మోతాదు కోసం ఉత్పత్తి లేబుల్ లేదా స్థానిక KVK సలహా తీసుకోండి.`;
        }
        if (lang === 'hi') {
            return `• जैविक लाभ: नीम तेल रस चूसने वाले कीटों को दूर रखता है और शुरुआती अवस्था में ${subject} की फसल को सुरक्षित रखता है।\n• छिड़काव समय: सुबह जल्दी या शाम के ठंडे समय में शांत हवा में पत्तियों के निचले हिस्से पर अच्छी तरह छिड़काव करें।\n• सुरक्षित मात्रा: मौसम (${compactWeather}) को देखते हुए सटीक मात्रा के लिए लेबल या नजदीकी KVK से सलाह लें।`;
        }
        if (lang === 'mr') {
            return `• सेंद्रिय उपाय: निंबोळी तेल रस शोषणाऱ्या किडींपासून ${subject} पिकाचे सुरुवातीच्या टप्प्यात संरक्षण करते.\n• फवारणीची वेळ: सकाळी लवकर किंवा सायंकाळी थंड हवामानात पानांच्या खालच्या बाजूने फवारणी करा.\n• सुरक्षित प्रमाण: हवामान (${compactWeather}) पाहून अचूक प्रमाणासाठी लेबल किंवा जवळच्या KVK अधिकाऱ्यांचा सल्ला घ्या.`;
        }
        if (lang === 'ta') {
            return `• இயற்கை பாதுகாப்பு: வேப்ப எண்ணெய் சாறு உறிஞ்சும் பூச்சிகளைத் தடுத்து ${subject} பயிரை ஆரம்ப நிலையில் பாதுகாக்கிறது.\n• தெளிக்கும் நேரம்: காலை அல்லது மாலை குளிர்ந்த நேரத்தில் இலைகளின் அடிப்பகுதியில் நன்கு படும்படி தெளிக்கவும்.\n• சரியான அளவு: வானிலை (${compactWeather}) கருத்தில் கொண்டு சரியான அளவுக்கு உள்ளூர் KVK அதிகாரியை அணுகவும்.`;
        }
        if (lang === 'ml') {
            return `• ജൈവ സംരക്ഷണം: വേപ്പെണ്ണ നീരൂറ്റിക്കുടിക്കുന്ന കീടങ്ങളിൽ നിന്ന് ${subject} വിളയെ പ്രാരംഭ ഘട്ടത്തിൽ സംരക്ഷിക്കുന്നു.\n• തളിക്കേണ്ട സമയം: രാവിലെ അല്ലെങ്കിൽ വൈകുന്നേരം തണുത്ത സമയത്ത് ഇലകളുടെ അടിവശത്ത് നന്നായി തളിക്കുക.\n• കൃത്യമായ അളവ്: കാലാവസ്ഥ (${compactWeather}) പരിഗണിച്ച് കൃത്യമായ അളവിനായി പ്രാദേശിക KVK ഓഫീസറുമായി ബന്ധപ്പെടുക.`;
        }
        return `• Organic Action: Neem-based sprays act as a natural antifeedant and repellent against early sucking pests and young larvae on ${subject}.\n• Spray Timing & Coverage: Apply during cool early morning or late evening hours in calm wind, coating leaf undersides thoroughly.\n• Verified Dosage: Considering (${compactWeather}), confirm exact concentration from the registered product label or your local KVK advisor.`;
    }

    // 2. Topic-specific Pest/Disease/IPM fallback
    if (isPestOrDisease) {
        const subject = cropLabel || { kn: 'ಬೆಳೆ', te: 'పంట', hi: 'फसल', mr: 'पीक', ta: 'பயிர்', ml: 'വിള', en: 'crop' }[lang] || 'crop';
        if (lang === 'kn') {
            return `• ಕ್ಷೇತ್ರ ತಪಾಸಣೆ ಮತ್ತು ನೈರ್ಮಲ್ಯ: ${subject} ಬೆಳೆಯಲ್ಲಿ ಎಲೆಗಳ ಕೆಳಭಾಗ ಮತ್ತು ಹಣ್ಣುಗಳನ್ನು ಪ್ರತಿದಿನ ಪರಿಶೀಲಿಸಿ; ಕೀಟ ಬಾಧಿತ ಎಲೆಗಳು ಮತ್ತು ಕಳೆಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ತೆಗೆದುಹಾಕಿ.\n• ಸಮಗ್ರ ಕೀಟ ನಿರ್ವಹಣೆ (IPM): ಹಳದಿ/ನೀಲಿ ಅಂಟು ಬಲೆಗಳು ಮತ್ತು ಫೆರೋಮೋನ್ ಬಲೆಗಳನ್ನು ಅಳವಡಿಸಿ; ಆರಂಭಿಕ ಹಂತದಲ್ಲಿ ಬೇವಿನ ಎಣ್ಣೆ ಆಧಾರಿತ ಜೈವಿಕ ಕ್ರಮ ಬಳಸಿ.\n• ಸುರಕ್ಷಿತ ಸಲಹೆ: ಪ್ರಸ್ತುತ ಹವಾಮಾನ (${compactWeather}) ಗಮನಿಸಿ, ನಿಖರ ರಾಸಾಯನಿಕ ಸಿಂಪಡಣೆ ಮತ್ತು ಪ್ರಮಾಣಕ್ಕಾಗಿ ಹತ್ತಿರದ KVK ಅಥವಾ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
        }
        if (lang === 'te') {
            return `• పొలం పరిశీలన & శుభ్రత: ${subject} మొక్కల ఆకుల అడుగుభాగం మరియు కాయలను రోజూ గమనించండి; తెగులు సోకిన ఆకులు మరియు కలుపు మొక్కలను తీసివేయండి.\n• సమగ్ర సస్యరక్షణ (IPM): పసుపు/నీలి జిగురు అట్టలు మరియు లింగాకర్షక బుట్టలు ఏర్పాటు చేసి, ప్రారంభ దశలో వేప నూనె ఆధారిత నియంత్రణ పాటించండి.\n• నిపుణుల సూచన: ప్రస్తుత వాతావరణం (${compactWeather}) దృష్ట్యా, సరైన రసాయన మందులు మరియు మోతాదు కోసం స్థానిక KVK లేదా వ్యవసాయ అధికారిని సంప్రదించండి.`;
        }
        if (lang === 'hi') {
            return `• खेत निरीक्षण और स्वच्छता: ${subject} के पौधों की पत्तियों के निचले हिस्से और फलों की नियमित जांच करें; प्रभावित पत्तियों और खरपतवार को हटाकर नष्ट करें।\n• समेकित कीट प्रबंधन (IPM): पीले/नीले चिपचिपे जाल और फेरोमोन ट्रैप लगाएं; शुरुआती संक्रमण में नीम आधारित जैविक उपाय अपनाएं।\n• सुरक्षित परामर्श: वर्तमान मौसम (${compactWeather}) को देखते हुए सटीक दवा और मात्रा के लिए नजदीकी KVK या कृषि अधिकारी से सलाह लें।`;
        }
        if (lang === 'mr') {
            return `• शेत तपासणी आणि स्वच्छता: ${subject} पिकाच्या पानांच्या खालची बाजू रोज तपासा; रोगग्रस्त पाने व तण वेळीच काढा.\n• एकात्मिक कीड नियंत्रण (IPM): पिवळे/निळे चिकट सापळे आणि फेरोमोन ट्रॅप लावा; सुरुवातीला निंबोळी अर्काचा वापर करा.\n• तज्ज्ञांचा सल्ला: हवामान (${compactWeather}) लक्षात घेऊन अचूक औषध व प्रमाणासाठी जवळच्या KVK किंवा कृषी अधिकाऱ्यांशी संपर्क साधा.`;
        }
        if (lang === 'ta') {
            return `• வயல் ஆய்வு & சுத்தம்: ${subject} பயிரின் இலைகளின் அடிப்பகுதியை தினமும் சரிபார்க்கவும்; பாதிக்கப்பட்ட இலைகளை அகற்றவும்.\n• ஒருங்கிணைந்த பூச்சி மேலாண்மை (IPM): மஞ்சள்/நீல ஒட்டும் பொறிகள் மற்றும் இனக்கவர்ச்சிப் பொறிகளைப் பயன்படுத்தவும்; ஆரம்பத்தில் வேப்ப எண்ணெய் தெளிக்கவும்.\n• ஆலோசனை: வானிலை (${compactWeather}) அடிப்படையில் சரியான மருந்து அளவுகளுக்கு உள்ளூர் KVK அதிகாரியைத் தொடர்பு கொள்ளவும்.`;
        }
        if (lang === 'ml') {
            return `• കൃഷിയിട പരിശോധന: ${subject} വിളയുടെ ഇലകളുടെ അടിവശം ദിവസവും പരിശോധിക്കുക; രോഗം ബാധിച്ച ഇലകൾ നീക്കം ചെയ്യുക.\n• സംയോജിത കീടനിയന്ത്രണം (IPM): മഞ്ഞ/നീല കെണികളും ഫെറോമോൺ കെണികളും സ്ഥാപിക്കുക; പ്രാരംഭ ഘട്ടത്തിൽ വേപ്പെണ്ണ ഉപയോഗിക്കുക.\n• സുരക്ഷാ നിർദ്ദേശം: കാലാവസ്ഥ (${compactWeather}) പരിഗണിച്ച് കൃത്യമായ അളവിനായി പ്രാദേശിക KVK ഓഫീസറുമായി ബന്ധപ്പെടുക.`;
        }
        return `• Field Scouting & Sanitation: Inspect undersides of leaves, stems, and fruits of ${subject} daily; remove and destroy heavily infested leaves and weeds.\n• Integrated Pest Management (IPM): Install yellow/blue sticky traps and pheromone traps early, and apply neem-based preventive sprays in calm weather.\n• Local Guidance: With (${compactWeather}), consult your local KVK or Agriculture Officer for region-verified pesticide selection and exact dosage.`;
    }

    // 3. Nutrient / Drainage / Irrigation topic fallback
    if (isNutrientOrWater) {
        const subject = cropLabel || { kn: 'ಬೆಳೆ', te: 'పంట', hi: 'फसल', mr: 'पीक', ta: 'பயிர்', ml: 'വിള', en: 'crop' }[lang] || 'crop';
        if (lang === 'kn') {
            return `• ನೀರು ಮತ್ತು ಬಸಿದುಹೋಗುವ ವ್ಯವಸ್ಥೆ: ${subject} ಬೇರುಗಳ ಸುತ್ತ ನೀರು ನಿಲ್ಲದಂತೆ ನೋಡಿಕೊಳ್ಳಿ; ಮಣ್ಣಿನ ತೇವಾಂಶ ಆಧರಿಸಿ ಹನಿ ಅಥವಾ ಕಾಲುವೆ ನೀರಾವರಿ ನೀಡಿ.\n• ಪೋಷಕಾಂಶ ನಿರ್ವಹಣೆ: ಮಣ್ಣಿನ ಆರೋಗ್ಯ ಕಾರ್ಡ್ (pH ಮತ್ತು NPK) ಆಧಾರದಲ್ಲಿ ಸಾವಯವ ಗೊಬ್ಬರ ಹಾಗೂ ಸಮತೋಲಿತ ಗೊಬ್ಬರ ಬಳಸಿ.\n• ತಜ್ಞರ ಸಲಹೆ: (${compactWeather}) ಹವಾಮಾನದ ಪ್ರಕಾರ ಹೆಚ್ಚುವರಿ ಡೋಸ್‌ಗಾಗಿ ಹತ್ತಿರದ KVK ಸಂಪರ್ಕಿಸಿ.`;
        }
        if (lang === 'te') {
            return `• నీరు & మురుగు కాలువ యాజమాన్యం: ${subject} వేర్ల వద్ద నీరు నిలవకుండా జాగ్రత్త పడండి; నేల తేమను బట్టి తగిన సమయంలో నీరు పెట్టండి.\n• పోషక యాజమాన్యం: భూసార పరీక్ష (pH మరియు NPK) ప్రకారం సేంద్రీయ ఎరువులు మరియు సమతుల్య పోషకాలు అందించండి.\n• నిపుణుల సూచన: (${compactWeather}) పరిస్థితులను బట్టి ఖచ్చితమైన ఎరువుల మోతాదుకు స్థానిక KVK అధికారిని సంప్రదించండి.`;
        }
        if (lang === 'hi') {
            return `• सिंचाई और जल निकासी: ${subject} की जड़ों के पास पानी जमा न होने दें; मिट्टी की नमी जांचकर ही सिंचाई करें।\n• पोषक तत्व प्रबंधन: मृदा स्वास्थ्य कार्ड (pH और NPK) के अनुसार सड़ी गोबर खाद और संतुलित उर्वरक उपयोग करें।\n• विशेषज्ञ सलाह: मौसम (${compactWeather}) अनुसार सटीक खुराक के लिए स्थानीय KVK से संपर्क करें।`;
        }
        if (lang === 'mr') {
            return `• पाणी आणि निचरा व्यवस्थापन: ${subject} मुळांजवळ पाणी साचू देऊ नका; जमिनीतील ओलावा पाहूनच सिंचन करा.\n• खत व्यवस्थापन: मृदा आरोग्य पत्रिकेनुसार (pH, NPK) शेणखत आणि संतुलित खते द्या.\n• तज्ज्ञ सल्ला: हवामान (${compactWeather}) पाहून अचूक मात्रेसाठी जवळच्या KVK शी संपर्क साधा.`;
        }
        if (lang === 'ta') {
            return `• நீர் மற்றும் வடிகால் மேலாண்மை: ${subject} வேர்ப்பகுதியில் நீர் தேங்காமல் பார்த்துக் கொள்ளவும்; மண்ணின் ஈரப்பதத்திற்கு ஏற்ப பாசனம் செய்யவும்.\n• ஊட்டச்சத்து மேலாண்மை: மண் வள அட்டை (pH, NPK) அடிப்படையில் இயற்கை மற்றும் சமச்சீர் உரங்களைப் பயன்படுத்தவும்.\n• ஆலோசனை: வானிலை (${compactWeather}) அடிப்படையில் துல்லியமான அளவுகளுக்கு KVK அதிகாரியை அணுகவும்.`;
        }
        if (lang === 'ml') {
            return `• ജലസേചനവും നീർവാർച്ചയും: ${subject} ചെടിയുടെ വേരുകളിൽ വെള്ളം കെട്ടിനിൽക്കാതെ ശ്രദ്ധിക്കുക; മണ്ണിലെ ഈർപ്പം നോക്കി നനയ്ക്കുക.\n• വളപ്രയോഗം: മണ്ണ് പരിശോധന (pH, NPK) അനുസരിച്ച് ജൈവവളവും സമീകൃത വളങ്ങളും നൽകുക.\n• വിദഗ്ധ ഉപദേശം: കാലാവസ്ഥ (${compactWeather}) പരിഗണിച്ച് കൃത്യമായ അളവിനായി KVK യുമായി ബന്ധപ്പെടുക.`;
        }
        return `• Irrigation & Drainage: Ensure proper drainage around ${subject} roots to prevent waterlogging; adjust irrigation to soil moisture.\n• Balanced Nutrition: Follow a Soil Health Card test (pH, EC, NPK) and combine organic compost with split fertilizer applications.\n• Local Verification: Based on (${compactWeather}), confirm exact fertilizer schedules with your nearest KVK or Agriculture Officer.`;
    }

    // 4. Specific crop agronomic guidance from verified AGRONOMIC_CROP_DATABASE
    if (crop) {
        const cropName = (crop.names && crop.names[lang]) ? crop.names[lang] : (crop.names?.en || crop.id);
        const sowing = (crop.sowing && crop.sowing[lang]) ? crop.sowing[lang] : (crop.sowing?.en || 'Seasonal window');
        const soil = (crop.soil && crop.soil[lang]) ? crop.soil[lang] : (crop.soil?.en || 'Well-drained fertile soil');
        const tip = (crop.aiTip && crop.aiTip[lang]) ? crop.aiTip[lang] : (crop.aiTip?.en || 'Ensure timely weed and water management.');

        if (lang === 'kn') {
            return `ಕೃಷಿ AI ಕೃಷಿ ಸಲಹೆ (${cropName}):\n• ಬಿತ್ತನೆ ಸಮಯ: ${sowing}\n• ಮಣ್ಣು: ${soil}\n• ಹವಾಮಾನ ಸ್ಥಿತಿ: ${compactWeather}\n• ವೈಜ್ಞಾನಿಕ ಶಿಫಾರಸು: ${tip}\n• ಸುರಕ್ಷತೆ: ನಿಖರ ಪ್ರಮಾಣಕ್ಕೆ ಸ್ಥಳೀಯ KVK ಅಥವಾ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.`;
        }
        if (lang === 'te') {
            return `కృషి AI వ్యవసాయ సలహా (${cropName}):\n• విత్తే సమయం: ${sowing}\n• నేల: ${soil}\n• వాతావరణం: ${compactWeather}\n• శాస్త్రీయ సూచన: ${tip}\n• జాగ్రత్త: రసాయన మోతాదు కోసం స్థానిక KVK లేదా వ్యవసాయ అధికారిని సంప్రదించండి.`;
        }
        if (lang === 'hi') {
            return `कृषि AI फसल सलाह (${cropLabel || cropName}):\n• बुवाई का समय: ${sowing}\n• मिट्टी: ${soil}\n• स्थानीय मौसम: ${compactWeather}\n• वैज्ञानिक सलाह: ${tip}\n• सावधानी: रासायनिक दवाओं की सटीक मात्रा के लिए स्थानीय KVK से संपर्क करें।`;
        }
        if (lang === 'ta') {
            return `கிருஷி AI பயிர் ஆலோசனை (${cropLabel || cropName}):\n• விதைப்பு பருவம்: ${sowing}\n• மண்: ${soil}\n• வானிலை: ${compactWeather}\n• வேளாண் குறிப்பு: ${tip}\n• பாதுகாப்பு: சரியான மருந்து அளவுகளுக்கு உள்ளூர் KVK அதிகாரியை அணுகவும்.`;
        }
        if (lang === 'ml') {
            return `കൃഷി AI വിള ഉപദേശം (${cropLabel || cropName}):\n• വിതയ്ക്കുന്ന സമയം: ${sowing}\n• മണ്ണ്: ${soil}\n• കാലാവസ്ഥ: ${compactWeather}\n• കാർഷിക നിർദ്ദേശം: ${tip}\n• സുരക്ഷ: കൃത്യമായ അളവിനായി പ്രാദേശിക KVK യുമായി ബന്ധപ്പെടുക.`;
        }
        if (lang === 'mr') {
            return `कृषी AI पीक सल्ला (${cropLabel || cropName}):\n• पेरणी हंगाम: ${sowing}\n• जमीन: ${soil}\n• हवामान: ${compactWeather}\n• महत्त्वाचा सल्ला: ${tip}\n• सुरक्षितता: अचूक औषध प्रमाणासाठी जवळच्या KVK शी संपर्क साधा.`;
        }
        return `Krishi AI Advisory for ${cropName}:\n• Sowing Window: ${sowing}\n• Soil Requirements: ${soil}\n• Local Weather: ${compactWeather}\n• Agronomic Tip: ${tip}\n• Safe Farming: Consult your local KVK or Agriculture Officer for exact chemical dosages.`;
    }

    // 3. Weather-focused query fallback
    if (isCurrentExplicitWeather || WEATHER_RE.test(currentMsg)) {
        if (lang === 'kn') {
            return `ಕೃಷಿ AI ಹವಾಮಾನ ಸಲಹೆ:\n• ಪ್ರಸ್ತುತ ವಾತಾವರಣ: ${compactWeather}\n• ನೀರಾವರಿ: ಮಳೆಯ ಮುನ್ಸೂಚನೆ ಗಮನಿಸಿ ನೀರು ನಿರ್ವಹಣೆ ಮಾಡಿ.\n• ಸಿಂಪಡಣೆ: ಗಾಳಿಯ ವೇಗ ೧೫ ಕಿಮೀ/ಗಂಟೆಗಿಂತ ಹೆಚ್ಚಿದ್ದರೆ ಸಿಂಪಡಣೆ ಮುಂದೂಡಿ; ಔಷಧ ಮತ್ತು ಪ್ರಮಾಣವನ್ನು ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿ ಅಥವಾ KVK ಯೊಂದಿಗೆ ಖಚಿತಪಡಿಸಿ.`;
        }
        if (lang === 'te') {
            return `కృషి AI వాతావరణ సలహా:\n• ప్రస్తుత వాతావరణం: ${compactWeather}\n• నీటిపారుదల: వర్ష సూచనను గమనించి నీరు పెట్టండి.\n• స్ప్రేయింగ్: గాలి వేగం ఎక్కువగా ఉంటే పిచికారీ వాయిదా వేయండి; మందుల పేరు మరియు మోతాదు కోసం స్థానిక వ్యవసాయ అధికారి లేదా KVK తో నిర్ధారించుకోండి.`;
        }
        if (lang === 'hi') {
            return `कृषि AI मौसम सलाह:\n• वर्तमान मौसम: ${compactWeather}\n• सिंचाई: बारिश के पूर्वानुमान को ध्यान में रखकर सिंचाई करें।\n• छिड़काव: तेज हवा चलने पर छिड़काव टालें; दवा और मात्रा की पुष्टि स्थानीय कृषि अधिकारी या KVK से करें।`;
        }
        if (lang === 'ta') {
            return `கிருஷி AI வானிலை ஆலோசனை:\n• தற்போதைய வானிலை: ${compactWeather}\n• நீர்ப்பாசனம்: மழை முன்னறிவிப்பை பார்த்து பாசனம் செய்யவும்.\n• தெளிப்பு: பலத்த காற்று வீசினால் பூச்சிக்கொல்லி தெளிப்பைத் தவிர்க்கவும்.`;
        }
        if (lang === 'ml') {
            return `കൃഷി AI കാലാവസ്ഥ ഉപദേശം:\n• നിലവിലെ കാലാവസ്ഥ: ${compactWeather}\n• ജലസേചനം: മഴ പ്രവചനം ശ്രദ്ധിച്ച് നനയ്ക്കുക.\n• സ്പ്രേയിംഗ്: ശക്തമായ കാറ്റുണ്ടെങ്കിൽ മരുന്ന് തളിക്കുന്നത് മാറ്റിവയ്ക്കുക.`;
        }
        if (lang === 'mr') {
            return `कृषी AI हवामान सल्ला:\n• सध्याचे हवामान: ${compactWeather}\n• सिंचन: पावसाचा अंदाज पाहूनच पाणी द्या.\n• फवारणी: वेगवान वारा असल्यास कीटकनाशक फवारणी पुढे ढकला.`;
        }
        return `Krishi AI Weather Advisory:\n• Current Weather: ${compactWeather}\n• Irrigation: Plan watering based on rain forecast.\n• Spraying: Avoid chemical spraying if wind exceeds 15 km/h or rain is imminent; confirm any chemical and dose with your local Agriculture Officer or KVK.`;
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
router.detectCropInText = detectCropInText;
router.hasInventedMandiPrice = hasInventedMandiPrice;
router.getUnverifiedMandiUnavailableMessage = getUnverifiedMandiUnavailableMessage;
router.fetchMandiCropContext = fetchMandiCropContext;
router.detectDynamicMandiCommodity = detectDynamicMandiCommodity;
router.extractRequestedCommodityName = extractRequestedCommodityName;
router.loadDistinctMandiCommodities = loadDistinctMandiCommodities;
router.resolveFarmerLocationContext = resolveFarmerLocationContext;
router.resolveChatCropWithHistory = resolveChatCropWithHistory;
router.extractNonCatalogCropMention = extractNonCatalogCropMention;
router.isGeneralPesticidePpeQuestion = isGeneralPesticidePpeQuestion;
router.getGeneralPesticidePpeGuidance = getGeneralPesticidePpeGuidance;
router.applyChemicalSafetyGuard = applyChemicalSafetyGuard;
router.getSafeWaitingPeriodGuidance = getSafeWaitingPeriodGuidance;
router.getCropClarificationMessage = getCropClarificationMessage;
router.isVideoRecommendedForChat = isVideoRecommendedForChat;
router.WAITING_PHI_RE = WAITING_PHI_RE;
router.isPostSprayHarvestQuestion = isPostSprayHarvestQuestion;
router.extractLocationHintsFromMessage = extractLocationHintsFromMessage;
router.formatLocalYmd = formatLocalYmd;
router._clearMandiContextCacheForTests = () => mandiContextCache.clear();
router._clearMandiCommodityCatalogForTests = () => {
    mandiCommodityCatalogCache.list = null;
    mandiCommodityCatalogCache.timestamp = 0;
};
router._clearChatResponseCacheForTests = () => chatResponseCache.clear();
module.exports = router;