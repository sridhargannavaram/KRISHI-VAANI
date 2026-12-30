const express = require('express');
const router = express.Router();
const https = require('https');
const crypto = require('crypto');
const axios = require('axios');
const { query } = require('../config/db');
const { acquireSeasonalLock, releaseSeasonalLock } = require('../services/seasonalLockService');
const {
    TRANSLATION_CACHE_VERSION,
    TRANSLATION_LANG_SPECS,
    getProviderDiagnostics,
    cleanNewsText,
    annotateNativeArticle,
    translateArticlesWithMetadata,
    getCategoryLabel,
    getTranslationUnavailableNotice
} = require('../services/newsTranslationService');
const {
    resolveActiveProviderChain,
    isProviderCoolingDown,
    syncProviderCooldownsFromDb,
    flushProviderCooldownsToDb
} = require('../services/translationProviderRegistry');

// In-memory cache for news: { [cacheKey]: { data: [...], timestamp: number } }
const newsCache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache for rolling freshness

// Opt-in NewsData.io shared cache configuration (OFF by default)
const NEWSDATA_POOL_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours shared cache across Pan-India & 6 languages
const NEWSDATA_DAILY_CREDIT_CAP = 180; // Strict multi-instance cap (< 200/day free plan limit)
const NEWSDATA_LOCK_TTL_SECONDS = 90;
const NEWSDATA_SUPPORTED_LANGS = new Set(['en', 'hi', 'te', 'kn', 'ta', 'ml']);
const NEWSDATA_POOL_CACHE = new Map();
const newsDataInFlight = new Map();
const newsDataLocalQuota = new Map(); // Fallback only when DB is unreachable

// Keep each NewsData.io q_in_title under 100 chars and quote-free so upstream never rejects with HTTP 422,
// while avoiding bare ambiguous town names ("mandi") that collide with Himachal town crime/civic news.
const NEWSDATA_PAN_INDIA_EN_QUERIES = [
    'agriculture OR farmer OR farmers OR farming OR crop OR crops OR monsoon OR PM-KISAN OR MSP',
    'Kisan OR Kharif OR Rabi OR APMC OR ICAR OR irrigation OR subsidy OR drought OR harvest'
];

const NEWSDATA_LANG_QUERIES = {
    en: NEWSDATA_PAN_INDIA_EN_QUERIES[0],
    hi: 'कृषि OR किसान OR किसानों OR फसल OR फसलें OR मानसून OR खेती',
    te: 'వ్యవసాయ OR రైతు OR రైతుల OR రైతులకు OR పంట OR పంటల OR ధాన్యం',
    kn: 'ಕೃಷಿ OR ರೈತ OR ರೈತರ OR ರೈತರಿಗೆ OR ಬೆಳೆ OR ಬೆಳೆಗಳ OR ಕಬ್ಬು OR ಭತ್ತ',
    ta: 'வேளாண் OR விவசாய OR விவசாயி OR விவசாயிகள் OR பயிர் OR அறுவடை',
    ml: 'കൃഷി OR കർഷക OR കർഷകർ OR വിള OR വിളവെടുപ്പ് OR മഴ'
};

const NEWSDATA_LANG_KEYWORDS = {
    hi: ['कृषि', 'किसान', 'किसानों', 'फसल', 'फसलें', 'खेती', 'मंडी', 'धान', 'गेहूं', 'गन्ना', 'सिंचाई', 'बीमा', 'मानसून', 'बारिश', 'उर्वरक', 'खाद', 'समर्थन मूल्य', 'पीएम किसान', 'पशुपालन'],
    te: ['వ్యవసాయ', 'రైతు', 'రైతుల', 'రైతులకు', 'పంట', 'పంటల', 'పంటలు', 'ధాన్యం', 'వరి', 'మిర్చి', 'పత్తి', 'మార్కెట్', 'మండి', 'వర్షం', 'వర్షాలు', 'బీమా', 'రుణ', 'సౌర', 'భూ సర్వే', 'ఉద్యాన'],
    kn: ['ಕೃಷಿ', 'ರೈತ', 'ರೈತರ', 'ರೈತರಿಗೆ', 'ಬೆಳೆ', 'ಬೆಳೆಗಳ', 'ಭತ್ತ', 'ರಾಗಿ', 'ಕಬ್ಬು', 'ಮೆಣಸಿನಕಾಯಿ', 'ಮಾರುಕಟ್ಟೆ', 'ಜಲಾಶಯ', 'ಬರ', 'ಮಳೆ', 'ನೀರಾವರಿ', 'ವಿಮೆ', 'ಪರಿಹಾರ', 'ದರಖಾಸ್ತು'],
    ta: ['வேளாண்', 'விவசாய', 'விவசாயி', 'விவசாயிகள்', 'பயிர்', 'நெல்', 'கரும்பு', 'பாசனம்', 'பருவமழை', 'மழை', 'வறட்சி', 'அறுவடை', 'உரம்', 'விதை', 'காப்பீடு', 'மானியம்', 'சந்தை', 'குறுவை', 'சம்பா'],
    ml: ['കൃഷി', 'കർഷക', 'കർഷകർ', 'കർഷകർക്ക്', 'വിള', 'വിളവെടുപ്പ്', 'നെല്ല്', 'റബ്ബർ', 'തോട്ടം', 'ജലസേചനം', 'മഴ', 'കാലവർഷം', 'വള', 'വിത്ത്', 'ഇൻഷുറൻസ്', 'സബ്സിഡി', 'വിപണി']
};

const NEWSDATA_FOREIGN_OR_NOISE_PATTERNS = [
    /\bhoney trap\b/i,
    /\bmurder\b/i,
    /\bassault\b/i,
    /\bquote of the day\b/i,
    /\bbirthday\b/i,
    /\btrump\b/i,
    /\bbiden\b/i,
    /\bwhite house\b/i,
    /\bus farm bill\b/i,
    /\bhouse passes farm bill\b/i,
    /\bsenate faces pressure\b/i,
    /\bu\.s\.?\s*(senate|congress|house|farmers?|agriculture|trade)\b/i,
    /\b(us|american|canadian|british|uk|french|german|european|australian|brazilian)\s+(farmers?|agriculture|growers|dairy)\b/i,
    /\b(usda|usmca|defra|european commission|brussels)\b/i,
    /\b(iowa|nebraska|kansas|california|midwest|ontario|saskatchewan|alberta|victoria|queensland)\b/i,
    /\bchip export bill\b/i,
    /\beco-?tourism\b/i,
    /\brescue ops\b/i,
    /\batharvashirsha\b/i,
    /\bev dealer\b/i,
    /\btoronto\b/i,
    /\bcanada\b/i,
    /\bbritish farmer\b/i,
    /टोरंटो/i,
    /कनाडा/i,
    /अमेरिकी किसानों/i,
    /भालू ने ग्रामीण/i
];

const INDIAN_NEWS_DOMAIN_PATTERN = /(?:^|\.)(?:[a-z0-9-]+\.)?(?:in|gov\.in|nic\.in|org\.in|co\.in|thehindu\.com|indianexpress\.com|hindustantimes\.com|timesofindia\.indiatimes\.com|indiatimes\.com|livemint\.com|business-standard\.com|financialexpress\.com|deccanherald\.com|tribuneindia\.com|thehansindia\.com|newindianexpress\.com|nationalheraldindia\.com|mathrubhumi\.com|manoramaonline\.com|edairynews\.com|krishijagran\.com|downtoearth\.org\.in|deccanchronicle\.com|indiatoday\.in|ndtv\.com|news18\.com|firstpost\.com|moneycontrol\.com|telegraphindia\.com|theprint\.in|thewire\.in|outlookindia\.com|freepressjournal\.in|sakal\.com|esakal\.com|lokmat\.com|prajavani\.net|kannadaprabha\.com|andhrajyothy\.com|eenadu\.net|sakshi\.com|ntnews\.com|v6velugu\.com|amarujala\.com|jagran\.com|bhaskar\.com|livehindustan\.com|dinakaran\.com|dinamalar\.com|dailythanthi\.com|keralakaumudi\.com|greaterkashmir\.com|assamtribune\.com|orissapost\.com)$/i;

const KNOWN_INDIAN_SOURCES = new Set([
    'the hindu', 'the times of india', 'times of india', 'hindustan times',
    'the indian express', 'indian express', 'mint', 'livemint', 'business standard',
    'the economic times', 'economic times', 'financial express', 'deccan herald',
    'the tribune', 'the tribune india', 'tribune india', 'the hans india',
    'new indian express', 'the new indian express', 'national herald',
    'the week', 'mathrubhumi', 'mathrubhumi english', 'manorama', 'edairynewsin',
    'krishi jagran', 'down to earth', 'deccan chronicle', 'india today', 'ndtv',
    'news18', 'pti', 'ani', 'press information bureau', 'pib', 'prajavani',
    'kannada prabha online', 'andhrajyothi', 'v6 velugu', 'namasthe telangana',
    'eenadu', 'sakshi', 'amar ujala', 'dainik jagran', 'dainik bhaskar',
    'dinakaran tamil news', 'kerala kaumudi online', 'sakal', 'prahaar', 'ind24'
]);

const WEATHER_ONLY_AGRI_TRIGGERS = new Set(['monsoon', 'drought', 'unseasonal rain']);

function isIndianNewsSourceOrDomain(urlStr = '', sourceName = '') {
    const srcNorm = String(sourceName || '').toLowerCase().trim();
    if (KNOWN_INDIAN_SOURCES.has(srcNorm)) return true;
    try {
        const host = new URL(String(urlStr || '')).hostname.toLowerCase();
        if (host.endsWith('.in') || INDIAN_NEWS_DOMAIN_PATTERN.test(host)) return true;
    } catch (_) {}
    return false;
}

function hasStrongAgriContext(title = '', desc = '') {
    const titleLower = String(title || '').toLowerCase();
    const combinedLower = `${title} ${desc}`.toLowerCase();
    const directAgriWords = AGRI_CORE_WORDS.filter(w => !WEATHER_ONLY_AGRI_TRIGGERS.has(w));
    const directTitleAgri = directAgriWords.some(w => containsWord(titleLower, w));
    const directBodyMatches = directAgriWords.filter(w => containsWord(combinedLower, w)).length;
    if (directTitleAgri || directBodyMatches >= 2) return true;
    const weatherMatch = [...WEATHER_ONLY_AGRI_TRIGGERS].some(w => containsWord(combinedLower, w));
    if (weatherMatch && (directBodyMatches >= 1 || /\b(farm|agricultural|farming|farmer|farmers|crop|crops|irrigation|sowing|harvest|reservoir|canal)\b/i.test(combinedLower))) {
        return true;
    }
    return false;
}

const NEWS_TRANSLATABLE_LANGS = TRANSLATION_LANG_SPECS;

// Targeted NewsAPI queries per category
// General news: 5-day rolling window
// Govt schemes: 30-day rolling window
const CATEGORY_QUERIES = {
    all: [
        '("Indian agriculture" OR "Indian farmer" OR "Indian farmers" OR "mandi prices" OR "PM-KISAN" OR "Kharif crop" OR "Rabi harvest" OR "ICAR")',
        '(agriculture OR farmer OR crops OR mandi OR "MSP" OR "monsoon rainfall") AND (India OR Kisan OR "Cabinet" OR "Ministry of Agriculture")'
    ],
    crops: [
        'India AND (crop OR crops OR "mandi price" OR "mandi prices" OR "MSP" OR "paddy procurement" OR "wheat crop" OR "cotton harvest" OR "onion price" OR "tomato prices" OR "sugarcane FRP" OR "pulses production")',
        '("crop price" OR "mandi rate" OR "Kharif sowing" OR "Rabi sowing" OR "crop yield") AND (India OR Kisan)'
    ],
    weather: [
        'India AND (monsoon OR "IMD rainfall" OR drought OR "weather alert" OR "unseasonal rain" OR "flood damages crops") AND (farmer OR farming OR agriculture OR crops OR harvest OR sowing)',
        '("monsoon forecast" OR "rainfall deficit" OR "agricultural drought" OR "hailstorm damage") AND (India OR IMD OR farmers)'
    ],
    schemes: [
        '("PM Kisan" OR "PM-KISAN" OR "PMFBY" OR "crop insurance" OR "fertilizer subsidy" OR "Kisan Credit Card" OR "MSP" OR "farmer welfare" OR "agri scheme" OR "farmer subsidy" OR "agri infrastructure fund") AND (India OR Cabinet OR Ministry OR Government OR Centre OR Chouhan)',
        'India AND ("agriculture scheme" OR "farmer subsidy" OR "PM Kisan Samman Nidhi" OR "agri infrastructure fund" OR "procurement policy" OR "Kisan welfare" OR "crop loss compensation" OR "FRP sugarcane" OR "MSP hike")',
        '("Ministry of Agriculture" OR "Kisan Samman" OR "crop loan" OR "soil health card" OR "kisan credit") AND India'
    ],
    technology: [
        '("agritech" OR "drone farming" OR "kisan drone" OR "precision agriculture" OR "ICAR" OR "solar pump" OR "smart farming" OR "hybrid seed" OR "hybrid seeds" OR "farm mechanization" OR "artificial intelligence") AND (India OR farmers OR agriculture OR crops)',
        '("agritech startup" OR "digital agriculture" OR "precision farming" OR "micro-irrigation" OR "biotech seeds") AND (India OR Kisan)'
    ]
};

// Indian context indicators
const INDIAN_CONTEXT_WORDS = [
    'india', 'indian', 'icar', 'kisan', 'mandi', 'kharif', 'rabi', 'zaid', 'imd',
    'karnataka', 'maharashtra', 'punjab', 'haryana', 'uttar pradesh', 'bihar',
    'gujarat', 'rajasthan', 'madhya pradesh', 'tamil nadu', 'andhra', 'telangana',
    'kerala', 'odisha', 'west bengal', 'assam', 'delhi', 'manipur', 'meghalaya',
    'mizoram', 'nagaland', 'tripura', 'arunachal pradesh', 'sikkim', 'goa',
    'himachal pradesh', 'uttarakhand', 'jharkhand', 'chhattisgarh', 'jammu', 'kashmir',
    'ladakh', 'puducherry', 'chandigarh', 'andaman', 'nicobar', 'lakshadweep',
    'pm-kisan', 'pmfby', 'apmc', 'chouhan', 'krishi', 'tnau', 'fssai', 'nabard', 'agricoop', 'fmcg'
];

// Core agricultural keywords for validation
const AGRI_CORE_WORDS = [
    'agriculture', 'agricultural', 'farming', 'farmer', 'farmers', 'crop', 'crops',
    'mandi', 'mandis', 'kharif', 'rabi', 'zaid', 'paddy', 'wheat', 'ragi', 'cotton',
    'pulses', 'sugarcane', 'horticulture', 'fertilizer', 'fertiliser', 'pesticide',
    'seed', 'seeds', 'irrigation', 'icar', 'kisan', 'monsoon', 'harvest', 'harvesting',
    'cultivation', 'yield', 'yields', 'apmc', 'msp', 'pm-kisan', 'pmfby', 'drought',
    'unseasonal rain', 'acreage', 'agritech', 'farm mechanization', 'soil health',
    'crop insurance', 'grain', 'grains', 'oilseed', 'oilseeds', 'onion', 'tomato', 'potato',
    'fpo', 'fpos', 'krishi', 'sowing', 'foodgrain', 'foodgrains'
];

// Scheme and Policy Keywords
const SCHEME_CORE_WORDS = [
    'scheme', 'schemes', 'subsidy', 'subsidies', 'pm-kisan', 'pmfby', 'kcc',
    'kisan credit', 'welfare', 'relief package', 'policy', 'policies',
    'cabinet', 'pradhan mantri', 'shivraj', 'chouhan', 'saturation', 'farmer id',
    'msp', 'minimum support price', 'procurement', 'fertilizer subsidy', 'crop insurance',
    'agri infrastructure fund', 'agriculture ministry', 'kisan samman',
    'loan waiver', 'soil health', 'compensation', 'krishi sinchayee',
    'paramparagat krishi', 'agri loan', 'subvention'
];

// Noise exclusion list (strictly exclude sports, entertainment, overseas local politics, crypto, crime)
const NOISE_WORDS = [
    'bollywood', 'box office', 'celebrity', 'cricket', 'cricketer', 'bcci', 'ipl',
    'century', 'batsman', 'bowler', 'wicket', 'horoscope', 'astrology',
    'cinema', 'trailer', 'movie', 'actress', 'actor', 'entertainment', 'gaming',
    'football', 'edtech', 'defense missile', 'ukraine', 'israel', 'gaza', 'crypto',
    'bitcoin', 'smartphone', 'shoes', 'boots', 'fashion', 'wedding', 'sea lanes',
    'maritime routes', 'navy', 'h1n1', 'icu hospital', 'hospitalized', 'murder',
    'arrested', 'bjp vs congress', 'parliament brawl', 'ontario', 'scotland', 'scottish',
    'holyrood', 'snp', 'us election', 'donald trump', 'kamala harris', 'supercar',
    'missile', 'wisconsin', 'ireland', 'archaeologists', 'archaeology', 'ancient bones',
    'fossil', 'prehistoric', 'tattoo', 'hollywood', 'netflix', 'dating', 'zodiac',
    'formula 1', 'grand prix', 'olympics', 'medal', 'niva bupa', 'star health'
];

// Word boundary matcher helper
function containsWord(text, word) {
    const escaped = word.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-zA-Z0-9])${escaped}([^a-zA-Z0-9]|$)`, 'i');
    return regex.test(text);
}

// Decode HTML entities
function decodeHtml(html) {
    if (!html) return '';
    return html
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ')
        .replace(/<[^>]+>/g, '')
        .trim();
}

// Check if an article is genuinely about Indian agriculture
function isGenuineIndianAgri(title, desc, sourceName) {
    const text = `${title} ${desc} ${sourceName}`.toLowerCase();

    // 1. Noise check
    for (const nw of NOISE_WORDS) {
        if (containsWord(text, nw)) return false;
    }

    // 2. India context check
    const hasIndiaContext = INDIAN_CONTEXT_WORDS.some(w => containsWord(text, w));
    if (!hasIndiaContext) return false;

    // 3. Agriculture context check
    let agriMatches = 0;
    for (const aw of AGRI_CORE_WORDS) {
        if (containsWord(text, aw)) agriMatches++;
    }

    const titleHasAgri = AGRI_CORE_WORDS.some(aw => containsWord(title.toLowerCase(), aw));
    return titleHasAgri || agriMatches >= 2;
}

// Categorize articles dynamically
function assignCategory(title, desc) {
    const text = `${title} ${desc}`.toLowerCase();
    
    // Check technology
    if (/\b(agritech|drone|drones|precision|sensor|solar pump|automation|robot|ai|artificial intelligence|hybrid|biotech|mechanization|smart farm|digital agriculture)\b/i.test(text)) {
        return 'technology';
    }
    // Check weather
    if (/\b(weather|monsoon|rain|rainfall|rains|drought|heatwave|flood|floods|cyclone|imd|forecast|el nino|la nina|hailstorm|unseasonal)\b/i.test(text)) {
        return 'weather';
    }
    // Check schemes
    if (/\b(scheme|schemes|subsidy|subsidies|pm-kisan|pmfby|kcc|kisan credit|welfare|relief package|policy|policies|cabinet|pradhan mantri|shivraj|chouhan|saturation|farmer id|subvention|loan waiver|msp|procurement)\b/i.test(text)) {
        return 'schemes';
    }
    return 'crops';
}

// Tokenize title for similarity checking (supports Latin + Indic scripts)
function getTitleTokens(title) {
    return new Set(
        title.toLowerCase()
            .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
            .split(/\s+/)
            .filter(w => w.length > 3 && !['with', 'from', 'that', 'this', 'have', 'were', 'been', 'their', 'india', 'indian'].includes(w))
    );
}

// Multi-factor deduplication
function isDuplicate(title, url, seenTitles, seenUrls, seenTokenSets) {
    // 1. URL exact & normalized match
    const cleanUrl = url.split('?')[0].toLowerCase().trim().replace(/\/+$/, '');
    if (seenUrls.has(cleanUrl)) return true;

    // 2. Normalized title match (supports Latin + Devanagari/Telugu/Kannada)
    const normTitle = title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '').substring(0, 50);
    if (normTitle && seenTitles.has(normTitle)) return true;

    // 3. Jaccard word-overlap similarity (>= 70% overlap on key terms)
    const tokens = getTitleTokens(title);
    if (tokens.size >= 4) {
        for (const prevTokens of seenTokenSets) {
            let intersection = 0;
            for (const t of tokens) {
                if (prevTokens.has(t)) intersection++;
            }
            const union = new Set([...tokens, ...prevTokens]).size;
            if (union > 0 && (intersection / union) >= 0.70) {
                return true;
            }
        }
    }

    seenUrls.add(cleanUrl);
    if (normTitle) seenTitles.add(normTitle);
    if (tokens.size >= 4) seenTokenSets.push(tokens);
    return false;
}

// Fetch single query from NewsAPI with configurable day window (5 days for general news, 30 days for schemes)
function fetchSingleQuery(query, lang = 'en', fromDays = 5, pageSize = 100) {
    return new Promise((resolve) => {
        const apiKey = process.env.NEWS_API_KEY;
        if (!apiKey) {
            return resolve({ ok: false, statusCode: 503, error: 'News service is temporarily unconfigured.', articles: [] });
        }

        const fromDate = new Date(Date.now() - fromDays * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const apiLang = lang === 'hi' ? 'hi' : 'en';
        const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}&language=${apiLang}&from=${fromDate}&sortBy=publishedAt&pageSize=${pageSize}&apiKey=${apiKey}`;

        const req = https.get(url, {
            headers: { 'User-Agent': 'KrishiVaaniApp/1.0' },
            timeout: 10000
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    if (res.statusCode >= 200 && res.statusCode < 300 && parsed.status === 'ok' && Array.isArray(parsed.articles)) {
                        resolve({ ok: true, statusCode: res.statusCode, articles: parsed.articles });
                    } else {
                        resolve({
                            ok: false,
                            statusCode: res.statusCode || 502,
                            error: parsed.message || parsed.code || `Upstream HTTP ${res.statusCode || 502}`,
                            articles: []
                        });
                    }
                } catch (e) {
                    resolve({
                        ok: false,
                        statusCode: res.statusCode || 502,
                        error: 'Invalid upstream response from news provider.',
                        articles: []
                    });
                }
            });
        });

        req.on('timeout', () => {
            req.destroy();
            resolve({ ok: false, statusCode: 504, error: 'News provider request timed out.', articles: [] });
        });

        req.on('error', (err) => {
            resolve({ ok: false, statusCode: 502, error: err?.message || 'Unable to reach news provider.', articles: [] });
        });
    });
}

// Fetch articles for a category using parallel targeted queries
// Uses 30 days for 'schemes', 5 days for 'crops', 'weather', 'technology', and 'all'
async function fetchCategoryArticles(category, lang = 'en') {
    const queries = CATEGORY_QUERIES[category] || CATEGORY_QUERIES.all;
    const fromDays = (category === 'schemes') ? 30 : 5;

    // Fetch NewsAPI in parallel
    const results = await Promise.all(
        queries.map(q => fetchSingleQuery(q, lang, fromDays, 100))
    );

    let combined = results.flatMap(r => r.articles || []);
    const anyPrimarySuccess = results.some(r => r.ok);
    const firstError = results.find(r => !r.ok)?.error || null;

    // If Hindi was requested cleanly but returned low results, supplement with English
    if (lang === 'hi' && anyPrimarySuccess && combined.length < 5) {
        const enResults = await Promise.all(
            queries.map(q => fetchSingleQuery(q, 'en', fromDays, 100))
        );
        combined = [...combined, ...enResults.flatMap(r => r.articles || [])];
    }

    return {
        articles: combined,
        upstreamFailed: !anyPrimarySuccess,
        error: firstError
    };
}

// Process NewsAPI articles into clean, strictly filtered, sorted, deduplicated items
// maxAgeDays = 30.0 for schemes, 5.0 for other categories
function processArticles(rawArticles, reqCategory, searchQuery = '') {
    const items = [];
    const seenTitles = new Set();
    const seenUrls = new Set();
    const seenTokenSets = [];
    const now = new Date();
    const maxAgeDays = (reqCategory === 'schemes') ? 30.0 : 5.0;

    for (const a of rawArticles) {
        let title = cleanNewsText(a.title || '');
        let desc = cleanNewsText(a.description || '');
        const link = a.url || '';
        const sourceName = a.source?.name || 'Agri News';
        let urlToImage = a.urlToImage || '';

        // Strip removed or placeholder articles
        if (!title || !link || title.includes('[Removed]')) continue;

        // Strip source suffix if duplicated in title
        if (sourceName && title.endsWith(' - ' + sourceName)) {
            title = title.substring(0, title.length - (sourceName.length + 3)).trim();
        }

        // Strict genuine Indian agriculture check
        if (!isGenuineIndianAgri(title, desc, sourceName)) {
            continue;
        }

        // Deduplication (URL, normalized title, syndicated word overlap)
        if (isDuplicate(title, link, seenTitles, seenUrls, seenTokenSets)) {
            continue;
        }

        // Validate and calculate exact age
        const pubDate = new Date(a.publishedAt);
        if (isNaN(pubDate.getTime())) continue;

        const ageMs = now - pubDate;
        const ageHours = ageMs / (1000 * 60 * 60);
        const ageDays = ageHours / 24;

        // Strict Freshness Window: 30 days for schemes, 5 days for general news
        if (ageDays > maxAgeDays || ageHours < -1) {
            continue;
        }

        const assignedCat = assignCategory(title, desc);

        // Category filter if specific category requested
        if (reqCategory !== 'all' && assignedCat !== reqCategory) {
            continue;
        }

        // Search query filter if provided
        if (searchQuery) {
            const matchText = `${title} ${desc} ${sourceName}`.toLowerCase();
            if (!matchText.includes(searchQuery)) {
                continue;
            }
        }

        items.push({
            title,
            description: formatConciseSummary(desc, title, 2, 120) || 'Agricultural update for farmers.',
            rawFullDescription: desc || title,
            url: link,
            urlToImage: (urlToImage && typeof urlToImage === 'string' && urlToImage.startsWith('http')) ? urlToImage : '',
            category: assignedCat,
            source: { name: sourceName },
            publishedAt: pubDate.toISOString(),
            ageDays,
            ageHours
        });
    }

    // Sort strictly newest to oldest (publishedAt descending)
    // Guarantees: Latest updates at top -> older days down naturally -> >30 days excluded
    items.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

    return items;
}

// Filter cached articles dynamically against the rolling window
function filterActiveRollingWindow(articles, maxAgeDays = 5.0) {
    const now = new Date();
    return articles
        .map(a => {
            const pubDate = new Date(a.publishedAt);
            if (Number.isNaN(pubDate.getTime())) return null;
            const ageHours = (now - pubDate) / (1000 * 60 * 60);
            const ageDays = ageHours / 24;
            return { ...a, ageHours, ageDays };
        })
        .filter(a => a && a.ageDays <= maxAgeDays && a.ageHours >= -1)
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

function assignCategoryLocalized(title, desc, lang = 'en') {
    const base = assignCategory(title, desc);
    if (base !== 'crops' || lang === 'en') return base;
    const text = `${title} ${desc}`.toLowerCase();
    if (/(सौर|ड्रोन|एआई|डिजिटल|ಸೌರ|ಡ್ರೋನ್|సౌర|డ్రోన్|ட்ரோன்|சூரிய|ഡ്രോൺ|സോളാർ|सौर ऊर्जा|ड्रोन)/i.test(text)) return 'technology';
    if (/(मानसून|बारिश|चक्रवाती|कोहरा|तूफान|पाऊस|दुष्काळ|मान्सून|ಬರ|ಮಳೆ|ಜಲಾಶಯ|ನೀರಿನ ಮಟ್ಟ|వర్ష|తుఫాను|బోర్లకు|பருவமழை|மழை|வறட்சி|പുയൽ|കാലവർഷം|മഴ|വെള്ളപ്പൊക്കം)/i.test(text)) return 'weather';
    if (/(बीमा|सब्सिडी|समर्थन मूल्य|पीएम किसान|मुआवजा|विमा|अनुदान|हमीभाव|कर्जमाफी|ವಿಮೆ|ಪರಿಹಾರ|ದರಖಾಸ್ತು|ಖಾತೆ|బీమా|ఖాతాల్లో|రుణ|భూ సర్వే|ప్రభుత్వ|సర్కార్|காப்பீடு|மானியம்|நலத்திட்டம்|ഇൻഷുറൻസ്|സബ്സിഡി|പദ്ധതി)/i.test(text)) return 'schemes';
    return 'crops';
}

function matchesExpectedScript(title, targetLang) {
    if (targetLang === 'hi') return /[\u0900-\u097F]/.test(title);
    if (targetLang === 'te') return /[\u0C00-\u0C7F]/.test(title);
    if (targetLang === 'kn') return /[\u0C80-\u0CFF]/.test(title);
    if (targetLang === 'ta') return /[\u0B80-\u0BFF]/.test(title);
    if (targetLang === 'ml') return /[\u0D00-\u0D7F]/.test(title);
    // Reject articles tagged 'en' whose title contains non-Latin Indic scripts
    if (/[\u0900-\u0DFF]/.test(title)) return false;
    return /[a-zA-Z]/.test(title);
}

function isRelevantNewsDataArticle(title, desc, sourceName, countryList, targetLang, articleUrl = '') {
    const combined = `${title} ${desc} ${sourceName} ${articleUrl}`.toLowerCase();
    if (!matchesExpectedScript(title, targetLang)) return false;
    for (const pat of NEWSDATA_FOREIGN_OR_NOISE_PATTERNS) {
        if (pat.test(combined)) return false;
    }
    for (const nw of NOISE_WORDS) {
        if (containsWord(combined, nw)) return false;
    }
    const lowerCountries = Array.isArray(countryList)
        ? countryList.map(c => String(c || '').toLowerCase()).filter(Boolean)
        : [];
    if (lowerCountries.length > 0 && !lowerCountries.includes('india') && !lowerCountries.includes('in')) {
        return false;
    }

    if (targetLang === 'en') {
        if (!hasStrongAgriContext(title, desc)) return false;
        const hasIndiaText = INDIAN_CONTEXT_WORDS.some(w => containsWord(combined, w));
        const isIndianOrigin = isIndianNewsSourceOrDomain(articleUrl, sourceName);
        // Reject syndicated multi-country foreign pieces tagged with India alongside US/EU/global countries
        // unless explicit Indian agriculture context or a verified Indian publication is present.
        if (lowerCountries.length > 2 && !hasIndiaText) return false;
        if (!hasIndiaText && !isIndianOrigin) return false;
        return true;
    }

    const langWords = NEWSDATA_LANG_KEYWORDS[targetLang] || [];
    return langWords.some(kw => title.includes(kw) || combined.includes(kw));
}

function sanitizeUpstreamError(errMsg) {
    return String(errMsg || 'unknown_error')
        .replace(/(apiKey|apikey)=[^&\s]+/gi, '$1=[REDACTED]')
        .replace(/pub_[a-zA-Z0-9_-]+/g, '[REDACTED]');
}

async function fetchNewsDataSingleLanguage(targetLang = 'en', maxAttempts = 2, queryOverride = null) {
    const apiKey = process.env.NEWSDATA_API_KEY;
    if (!apiKey) {
        return { ok: false, statusCode: 503, error: 'News service is temporarily unconfigured.', articles: [] };
    }
    const qTitle = queryOverride || NEWSDATA_LANG_QUERIES[targetLang] || NEWSDATA_LANG_QUERIES.en;
    const sp = new URLSearchParams({
        language: targetLang,
        country: 'in',
        q_in_title: qTitle,
        exclude_category: 'crime,entertainment,sports',
        size: '10',
        remove_duplicate: '1'
    });
    const url = `https://newsdata.io/api/2/news?${sp.toString()}`;

    const attemptOnce = () => new Promise((resolve) => {
        const req = https.get(url, {
            headers: {
                'X-ACCESS-KEY': apiKey,
                'User-Agent': 'KrishiVaaniApp/1.0'
            },
            timeout: 10000
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    if (res.statusCode >= 200 && res.statusCode < 300 && parsed.status === 'success' && Array.isArray(parsed.results)) {
                        resolve({ ok: true, statusCode: res.statusCode, articles: parsed.results });
                    } else {
                        const msg = parsed?.results?.message || parsed?.results?.code || `Upstream HTTP ${res.statusCode || 502}`;
                        resolve({ ok: false, statusCode: res.statusCode || 502, error: msg, articles: [] });
                    }
                } catch (e) {
                    resolve({ ok: false, statusCode: res.statusCode || 502, error: 'Invalid upstream JSON response.', articles: [] });
                }
            });
        });
        req.on('timeout', () => {
            req.destroy();
            resolve({ ok: false, statusCode: 504, error: 'News provider request timed out.', articles: [] });
        });
        req.on('error', (err) => {
            resolve({ ok: false, statusCode: 502, error: err?.message || 'Unable to reach news provider.', articles: [] });
        });
    });

    let lastRes = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        lastRes = await attemptOnce();
        if (lastRes.ok) return lastRes;
        const retryable = lastRes.statusCode >= 500 || lastRes.statusCode === 504;
        if (!retryable || attempt === maxAttempts) break;
        await new Promise(ok => setTimeout(ok, 250));
    }
    return lastRes;
}

function formatConciseHeadline(rawTitle = '', sourceName = '', maxWords = 15) {
    let clean = cleanNewsText(rawTitle || '');
    if (!clean) return '';
    if (sourceName) {
        const esc = String(sourceName).replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
        clean = clean.replace(new RegExp(`\\s*[\\-|–—]\\s*${esc}$`, 'i'), '').trim();
    }
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) return clean;
    const clause = clean.split(/\s*(?::|—|–|\|)\s*/)[0];
    const clauseWords = clause ? clause.split(/\s+/).filter(Boolean) : [];
    if (clauseWords.length >= 6 && clauseWords.length <= maxWords) {
        return clause.trim();
    }
    return `${words.slice(0, maxWords).join(' ')}…`;
}

function formatConciseSummary(rawDesc = '', fallbackTitle = '', maxSentences = 2, maxChars = 120) {
    let clean = cleanNewsText(rawDesc || '').replace(/\s+/g, ' ').trim();
    const cleanTitle = cleanNewsText(fallbackTitle || '').replace(/\s+/g, ' ').trim();
    if (!clean) return cleanTitle;

    // Strip repeated headline prefix if provider duplicated the title at the start of description
    if (cleanTitle) {
        const lowerClean = clean.toLowerCase();
        const lowerTitle = cleanTitle.toLowerCase().replace(/…+$/, '').trim();
        if (lowerTitle.length >= 15 && lowerClean.startsWith(lowerTitle)) {
            const stripped = clean.slice(lowerTitle.length).replace(/^[\s:\-|–—.,!?।]+/, '').trim();
            if (stripped.length >= 20) {
                clean = stripped;
            }
        }
    }

    const parts = clean
        .split(/(?<=[.!?।])\s+/)
        .map(s => s.trim())
        .filter(Boolean);
    const selected = [];
    let len = 0;
    for (const s of parts) {
        if (selected.length >= maxSentences) break;
        if (selected.length > 0 && (len + 1 + s.length) > maxChars) break;
        selected.push(s);
        len += (selected.length > 1 ? 1 : 0) + s.length;
    }
    let summary = (selected.length > 0 ? selected.join(' ') : clean).trim();
    if (summary.length > maxChars) {
        const sliced = summary.slice(0, maxChars - 1);
        const lastSpace = sliced.lastIndexOf(' ');
        summary = `${(lastSpace > 30 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
    }
    return summary;
}

function formatArticleCardOutput(article) {
    if (!article || typeof article !== 'object') return article;
    const srcName = article.source?.name || '';
    const conciseTitle = formatConciseHeadline(article.title || '', srcName, 15);
    const conciseDesc = formatConciseSummary(article.description || '', conciseTitle, 2, 120);
    const fullDescClean = article.translationStatus === 'translated'
        ? cleanNewsText(article.description || conciseDesc || '')
        : cleanNewsText(article.rawFullDescription || article.description || conciseDesc || '');
    return {
        ...article,
        fullTitle: article.originalTitle || article.title || conciseTitle,
        fullDescription: fullDescClean || conciseDesc || conciseTitle || '',
        title: conciseTitle || article.title || '',
        description: conciseDesc || conciseTitle || '',
        content: null
    };
}

function processNewsDataResults(rawResults, targetLang) {
    const items = [];
    const seenTitles = new Set();
    const seenUrls = new Set();
    const seenTokenSets = [];
    const now = new Date();

    for (const r of rawResults) {
        if (r?.duplicate === true) continue;
        const sourceName = decodeHtml(r.source?.name || 'Agri News');
        let title = formatConciseHeadline(r.title || '', sourceName, 15);
        const rawDesc = r.meta_description || (r.content && !String(r.content).includes('ONLY AVAILABLE IN') ? r.content : '') || '';
        const desc = formatConciseSummary(rawDesc, title, 2, 120);
        const link = r.url || '';
        const urlToImage = r.media?.image_url || '';

        if (!title || !link || title.includes('[Removed]')) continue;
        if (!isRelevantNewsDataArticle(title, desc, sourceName, r.country, targetLang, link)) continue;
        if (isDuplicate(title, link, seenTitles, seenUrls, seenTokenSets)) continue;

        const pubDate = new Date(r.published_at);
        if (Number.isNaN(pubDate.getTime())) continue;
        const ageHours = (now - pubDate) / (1000 * 60 * 60);
        const ageDays = ageHours / 24;
        if (ageDays > 30.0 || ageHours < -1) continue;

        const assignedCat = assignCategoryLocalized(title, desc, targetLang);
        items.push({
            title,
            description: desc || title,
            rawFullDescription: cleanNewsText(rawDesc || '') || desc || title,
            url: link,
            urlToImage: (typeof urlToImage === 'string' && urlToImage.startsWith('http')) ? urlToImage : '',
            category: assignedCat,
            language: targetLang,
            source: { name: sourceName },
            publishedAt: pubDate.toISOString(),
            ageDays,
            ageHours
        });
    }

    items.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
    return items;
}

function filterNewsDataPoolForRequest(poolArticles, category, searchQuery, maxAgeDays) {
    const rolling = filterActiveRollingWindow(poolArticles, maxAgeDays).filter(a => {
        const text = `${a.title || ''} ${a.description || ''}`;
        return !NEWSDATA_FOREIGN_OR_NOISE_PATTERNS.some(p => p.test(text));
    });
    if (rolling.length === 0) return { articles: [], hasValidPool: false };
    let filtered = category === 'all' ? rolling : rolling.filter(a => a.category === category);
    if (searchQuery) {
        filtered = filtered.filter(a => `${a.title || ''} ${a.description || ''} ${a.source?.name || ''}`.toLowerCase().includes(searchQuery));
    }
    return { articles: filtered, hasValidPool: true };
}

async function localizeNewsApiResult(list, lang) {
    const safeLang = String(lang || 'en').toLowerCase().trim();
    if (safeLang !== 'en' && !TRANSLATION_LANG_SPECS[safeLang]) {
        return {
            articles: [],
            unsupportedLanguage: true,
            translationStatus: 'unsupported',
            translationNotice: 'Selected language is not supported by the agricultural news service.',
            translationMeta: { cacheVersion: TRANSLATION_CACHE_VERSION, nativeCount: 0, translatedCount: 0, unavailableCount: 0 }
        };
    }
    const spec = TRANSLATION_LANG_SPECS[safeLang];
    if (!spec || !Array.isArray(list) || list.length === 0) {
        return {
            articles: Array.isArray(list) ? list.map(a => annotateNativeArticle(a, 'en')) : [],
            translationStatus: 'not_needed',
            translationNotice: null,
            translationMeta: { cacheVersion: TRANSLATION_CACHE_VERSION, nativeCount: Array.isArray(list) ? list.length : 0, translatedCount: 0, unavailableCount: 0 }
        };
    }

    const res = await translateArticlesWithMetadata(list, safeLang);
    const status = res.unavailableCount === 0
        ? 'complete'
        : (res.translatedArticles.length > 0 ? 'partial' : 'unavailable');
    return {
        articles: res.translatedArticles,
        translationStatus: status,
        translationNotice: res.unavailableCount > 0
            ? getTranslationUnavailableNotice(safeLang, res.translatedArticles.length > 0 ? 'partial' : 'full')
            : null,
        translationMeta: {
            cacheVersion: TRANSLATION_CACHE_VERSION,
            nativeCount: res.translatedArticles.filter(a => a.translationStatus === 'native').length,
            translatedCount: res.translatedCount,
            unavailableCount: res.unavailableCount,
            failedItems: res.failedItems,
            providerDiagnostics: getProviderDiagnostics()
        }
    };
}

async function acquireNewsDataLease(targetLang, { timeoutMs = 5000 } = {}) {
    return acquireSeasonalLock({
        key: `newsdata_lock_v1_${targetLang}`,
        ttlSeconds: NEWSDATA_LOCK_TTL_SECONDS,
        timeoutMs,
        owner: 'newsdata_pool',
        metadata: { targetLang }
    });
}

async function releaseNewsDataLease(targetLang, lockToken, { timeoutMs = 5000 } = {}) {
    return releaseSeasonalLock({
        key: `newsdata_lock_v1_${targetLang}`,
        lockToken,
        timeoutMs
    });
}

async function reserveNewsDataCredit() {
    const utcDay = new Date().toISOString().slice(0, 10);
    const quotaKey = `newsdata_quota_v1_${utcDay}`;
    try {
        const res = await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, '{"used":1}'::jsonb, (DATE_TRUNC('day', NOW() AT TIME ZONE 'UTC') + INTERVAL '2 days') AT TIME ZONE 'UTC')
             ON CONFLICT (key) DO UPDATE
               SET payload = jsonb_build_object('used', COALESCE((seasonal_cache.payload->>'used')::int, 0) + 1),
                   expires_at = EXCLUDED.expires_at
               WHERE COALESCE((seasonal_cache.payload->>'used')::int, 0) < $2
             RETURNING (payload->>'used')::int AS used`,
            [quotaKey, NEWSDATA_DAILY_CREDIT_CAP]
        );
        return { allowed: res.rowCount > 0, used: res.rows[0]?.used || NEWSDATA_DAILY_CREDIT_CAP };
    } catch (_) {
        const cur = newsDataLocalQuota.get(utcDay) || 0;
        if (cur >= NEWSDATA_DAILY_CREDIT_CAP) return { allowed: false, used: cur };
        newsDataLocalQuota.set(utcDay, cur + 1);
        return { allowed: true, used: cur + 1 };
    }
}

function getNewsDataPoolCacheKey(targetLang) {
    return targetLang === 'en' ? 'newsdata_pool_v3_en' : `newsdata_pool_v1_${targetLang}`;
}

async function readStaleNewsDataPool(targetLang, memCached) {
    if (memCached && Array.isArray(memCached.data) && memCached.data.length > 0) {
        return { data: memCached.data, source: 'stale_cache' };
    }
    try {
        const dbRes = await query(
            'SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1',
            [getNewsDataPoolCacheKey(targetLang)]
        );
        if (Array.isArray(dbRes.rows[0]?.payload) && dbRes.rows[0].payload.length > 0) {
            NEWSDATA_POOL_CACHE.set(targetLang, { data: dbRes.rows[0].payload, timestamp: 0 });
            return { data: dbRes.rows[0].payload, source: 'stale_db_cache' };
        }
    } catch (_) {}
    return null;
}

async function translateArticlesBatch(articles, targetLang) {
    const { translatedArticles } = await translateArticlesWithMetadata(articles, targetLang);
    return translatedArticles;
}

function mergeLocalizedNewsPools(regionalArticles = [], nationalArticles = []) {
    const merged = [];
    const seenUrls = new Set();
    const seenTitles = new Set();
    const seenTokenSets = [];

    for (const item of [...regionalArticles, ...nationalArticles]) {
        if (!item || !item.title || !item.url) continue;
        if (isDuplicate(item.title, item.url, seenTitles, seenUrls, seenTokenSets)) continue;
        merged.push(item);
    }

    merged.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
    return merged;
}

async function resolveNewsDataPool(targetLang, { forceRefresh = false } = {}) {
    const poolCacheKey = getNewsDataPoolCacheKey(targetLang);
    const memCached = NEWSDATA_POOL_CACHE.get(targetLang);
    if (!forceRefresh && memCached && (Date.now() - memCached.timestamp < NEWSDATA_POOL_TTL_MS) && Array.isArray(memCached.data) && memCached.data.length > 0) {
        return { ok: true, pool: memCached.data, source: 'cache' };
    }

    if (!forceRefresh) {
        try {
            const dbFresh = await query(
                'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW()',
                [poolCacheKey]
            );
            if (Array.isArray(dbFresh.rows[0]?.payload) && dbFresh.rows[0].payload.length > 0) {
                NEWSDATA_POOL_CACHE.set(targetLang, { data: dbFresh.rows[0].payload, timestamp: Date.now() });
                return { ok: true, pool: dbFresh.rows[0].payload, source: 'db_cache' };
            }
        } catch (_) {}
    }

    const runRefresh = async () => {
        const lease = await acquireNewsDataLease(targetLang);
        if (!lease || !lease.acquired) {
            if (lease?.dbAvailable) {
                for (let i = 0; i < 2; i++) {
                    await new Promise(ok => setTimeout(ok, 600));
                    try {
                        const retryDb = await query(
                            'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW()',
                            [poolCacheKey]
                        );
                        if (Array.isArray(retryDb.rows[0]?.payload) && retryDb.rows[0].payload.length > 0) {
                            NEWSDATA_POOL_CACHE.set(targetLang, { data: retryDb.rows[0].payload, timestamp: Date.now() });
                            return { ok: true, pool: retryDb.rows[0].payload, source: 'db_cache' };
                        }
                    } catch (_) {}
                }
            }
            const stale = await readStaleNewsDataPool(targetLang, memCached);
            if (stale) return { ok: true, pool: stale.data, source: stale.source };
            return { ok: false, reason: lease?.reason || 'lock_unavailable' };
        }

        try {
            const queriesToFetch = targetLang === 'en'
                ? NEWSDATA_PAN_INDIA_EN_QUERIES
                : [NEWSDATA_LANG_QUERIES[targetLang] || NEWSDATA_LANG_QUERIES.en];

            const fetchResults = await Promise.all(queriesToFetch.map(async (qStr) => {
                const quota = await reserveNewsDataCredit();
                if (!quota.allowed) {
                    console.error('[Agri-News] NewsData daily credit cap reached:', { targetLang, used: quota.used, cap: NEWSDATA_DAILY_CREDIT_CAP });
                    return { ok: false, quotaExceeded: true, articles: [] };
                }
                const upstream = await fetchNewsDataSingleLanguage(targetLang, 2, qStr);
                if (!upstream.ok) {
                    console.error('[Agri-News] NewsData upstream fetch failed:', { targetLang, error: sanitizeUpstreamError(upstream.error) });
                }
                return upstream;
            }));

            const combinedRaw = [];
            let anyUpstreamOk = false;
            for (const r of fetchResults) {
                if (r.ok && Array.isArray(r.articles)) {
                    anyUpstreamOk = true;
                    combinedRaw.push(...r.articles);
                }
            }

            if (!anyUpstreamOk) {
                const stale = await readStaleNewsDataPool(targetLang, memCached);
                if (stale) return { ok: true, pool: stale.data, source: stale.source };
                return { ok: false };
            }

            const processedPool = processNewsDataResults(combinedRaw, targetLang);
            if (processedPool.length > 0) {
                NEWSDATA_POOL_CACHE.set(targetLang, { data: processedPool, timestamp: Date.now() });
                try {
                    await query(
                        `INSERT INTO seasonal_cache (key, payload, expires_at)
                         VALUES ($1, $2::jsonb, NOW() + INTERVAL '2 hours')
                         ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                        [poolCacheKey, JSON.stringify(processedPool)]
                    );
                } catch (_) {}
            }
            return { ok: true, pool: processedPool, source: 'newsdata.io' };
        } finally {
            await releaseNewsDataLease(targetLang, lease.lockToken);
        }
    };

    let inFlightPromise = newsDataInFlight.get(targetLang);
    if (!inFlightPromise) {
        inFlightPromise = runRefresh().finally(() => newsDataInFlight.delete(targetLang));
        newsDataInFlight.set(targetLang, inFlightPromise);
    }

    return await inFlightPromise;
}

async function handleNewsDataRequest(req, res) {
    const category = (req.query.category || 'all').toLowerCase();
    const searchQuery = (req.query.search || req.query.q || '').trim().toLowerCase();
    const reqLang = (req.query.lang || 'en').toLowerCase().trim();
    const maxAgeDays = (category === 'schemes') ? 30.0 : 5.0;

    if (!process.env.NEWSDATA_API_KEY) {
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({
            unavailable: true,
            source: 'unavailable',
            error: 'News service is temporarily unconfigured.',
            articles: []
        });
    }

    const isNativeSupported = NEWSDATA_SUPPORTED_LANGS.has(reqLang);
    const isTranslatable = Boolean(NEWS_TRANSLATABLE_LANGS[reqLang]);

    // Never silently serve English articles for an unsupported language
    if (reqLang !== 'en' && !isNativeSupported && !isTranslatable) {
        res.set({
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'Pragma': 'no-cache',
            'X-KV-No-Cache': '1'
        });
        return res.status(400).json({
            unavailable: true,
            unsupportedLanguage: true,
            source: 'unavailable',
            language: reqLang,
            translationStatus: 'unsupported',
            error: 'News in the selected language is not supported right now.',
            articles: []
        });
    }

    // For English: serve national English pool directly
    if (reqLang === 'en') {
        const nationalRes = await resolveNewsDataPool('en');
        if (!nationalRes.ok) {
            res.set('Cache-Control', 'no-store');
            return res.status(503).json({
                unavailable: true,
                source: 'unavailable',
                language: 'en',
                error: 'Live agricultural news is currently unavailable.',
                articles: []
            });
        }
        const { articles, hasValidPool } = filterNewsDataPoolForRequest(nationalRes.pool, category, searchQuery, maxAgeDays);
        if (!hasValidPool && (nationalRes.source === 'stale_cache' || nationalRes.source === 'stale_db_cache')) {
            res.set('Cache-Control', 'no-store');
            return res.status(503).json({
                unavailable: true,
                source: 'unavailable',
                language: 'en',
                error: 'Live agricultural news is currently unavailable.',
                articles: []
            });
        }
        return res.json({
            articles: articles.map(a => formatArticleCardOutput(annotateNativeArticle(a, 'en'))),
            language: 'en',
            translationStatus: 'not_needed',
            translationMeta: {
                cacheVersion: TRANSLATION_CACHE_VERSION,
                nativeCount: articles.length,
                translatedCount: 0,
                unavailableCount: 0
            },
            source: nationalRes.source
        });
    }

    // Pan-India mode for all non-English languages (hi/te/kn/ta/ml):
    // Always fetch Pan-India national English pool + translate into reqLang, and merge with native regional stories
    // in reqLang so language selection controls the display language without narrowing geographical coverage.
    const [nationalRes, regionalRes] = await Promise.all([
        resolveNewsDataPool('en'),
        isNativeSupported
            ? resolveNewsDataPool(reqLang)
            : Promise.resolve({ ok: false, pool: [], source: 'translated_all_india' })
    ]);

    let regionalAllValid = [];
    let regionalFiltered = [];
    if (regionalRes.ok && Array.isArray(regionalRes.pool)) {
        regionalAllValid = filterNewsDataPoolForRequest(regionalRes.pool, 'all', '', 30.0)
            .articles.map(a => annotateNativeArticle(a, reqLang));
        regionalFiltered = filterNewsDataPoolForRequest(regionalRes.pool, category, searchQuery, maxAgeDays)
            .articles.map(a => annotateNativeArticle(a, reqLang));
    }

    if (!nationalRes.ok && regionalFiltered.length === 0) {
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({
            unavailable: true,
            source: 'unavailable',
            language: reqLang,
            error: 'Live agricultural news is currently unavailable.',
            articles: []
        });
    }

    const rawCleanPool = (nationalRes.ok && Array.isArray(nationalRes.pool))
        ? filterNewsDataPoolForRequest(nationalRes.pool, 'all', '', 30.0).articles
        : [];
    // Prioritize fresh articles matching requested category & age window (newest first) before capping translation items
    const prioritizedForRequest = [...rawCleanPool].sort((a, b) => {
        const aCatMatch = (category === 'all' || a.category === category) ? 1 : 0;
        const bCatMatch = (category === 'all' || b.category === category) ? 1 : 0;
        const aAgeOk = filterNewsDataPoolForRequest([a], 'all', '', maxAgeDays).articles.length > 0 ? 1 : 0;
        const bAgeOk = filterNewsDataPoolForRequest([b], 'all', '', maxAgeDays).articles.length > 0 ? 1 : 0;
        const aScore = (aAgeOk * 2) + aCatMatch;
        const bScore = (bAgeOk * 2) + bCatMatch;
        if (bScore !== aScore) return bScore - aScore;
        return (new Date(b.publishedAt || 0).getTime() || 0) - (new Date(a.publishedAt || 0).getTime() || 0);
    });
    const cleanNationalPool = prioritizedForRequest;

    const translationRes = cleanNationalPool.length > 0
        ? await translateArticlesWithMetadata(cleanNationalPool, reqLang, {
            maxWallMs: 11000,
            perCallTimeoutMs: 6500
        })
        : { translatedArticles: [], failedItems: [], translatedCount: 0, unavailableCount: 0 };

    // Strict integrity: NEVER fall back to English text inside a non-English language feed
    const validTranslated = translationRes.translatedArticles.filter(
        a => a && (a.translationStatus === 'translated' || a.translationStatus === 'native')
    );

    const combinedPool = mergeLocalizedNewsPools(validTranslated, regionalAllValid);
    const { articles, hasValidPool } = filterNewsDataPoolForRequest(combinedPool, category, searchQuery, maxAgeDays);
    const primarySource = nationalRes.ok ? nationalRes.source : regionalRes.source;

    if (articles.length === 0 && translationRes.unavailableCount > 0) {
        const msg = getTranslationUnavailableNotice(reqLang, 'full');
        res.set({
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'Pragma': 'no-cache',
            'X-KV-No-Cache': '1'
        });
        return res.status(200).json({
            unavailable: true,
            translationUnavailable: true,
            source: 'unavailable',
            language: reqLang,
            translationStatus: 'unavailable',
            translationNotice: msg,
            error: msg,
            translationMeta: {
                cacheVersion: TRANSLATION_CACHE_VERSION,
                nativeCount: regionalFiltered.length,
                translatedCount: 0,
                unavailableCount: translationRes.unavailableCount,
                failedItems: translationRes.failedItems
            },
            articles: []
        });
    }

    if (!hasValidPool && (primarySource === 'stale_cache' || primarySource === 'stale_db_cache')) {
        res.set('Cache-Control', 'no-store');
        return res.status(503).json({
            unavailable: true,
            source: 'unavailable',
            language: reqLang,
            error: 'Live agricultural news is currently unavailable.',
            articles: []
        });
    }

    const nativeResultCount = articles.filter(a => a.translationStatus === 'native').length;
    const translatedResultCount = articles.filter(a => a.translationStatus === 'translated').length;
    const translationStatus = translationRes.unavailableCount === 0
        ? (translatedResultCount > 0 || cleanNationalPool.length > 0 ? 'complete' : 'not_needed')
        : (articles.length > 0 ? 'partial' : 'unavailable');
    const translationNotice = translationRes.unavailableCount > 0
        ? getTranslationUnavailableNotice(reqLang, articles.length > 0 ? 'partial' : 'full')
        : null;

    if (translationStatus === 'partial') {
        res.set('Cache-Control', 'no-store');
    }

    return res.json({
        articles: articles.map(a => formatArticleCardOutput({ ...a, categoryLabel: a.categoryLabel || getCategoryLabel(a.category, reqLang) })),
        language: reqLang,
        translationStatus,
        translationNotice,
        translationMeta: {
            cacheVersion: TRANSLATION_CACHE_VERSION,
            nativeCount: nativeResultCount,
            translatedCount: translatedResultCount || translationRes.translatedCount,
            unavailableCount: translationRes.unavailableCount,
            failedItems: translationRes.failedItems,
            providerDiagnostics: getProviderDiagnostics()
        },
        source: primarySource
    });
}

async function sendLocalizedNewsApiResponse(res, list, lang, source) {
    const localized = await localizeNewsApiResult(list, lang);
    if (localized.unsupportedLanguage) {
        res.set({
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'Pragma': 'no-cache',
            'X-KV-No-Cache': '1'
        });
        return res.status(400).json({
            unavailable: true,
            unsupportedLanguage: true,
            source: 'unavailable',
            language: lang,
            translationStatus: 'unsupported',
            error: localized.translationNotice,
            articles: []
        });
    }
    if (localized.articles.length === 0 && localized.translationMeta.unavailableCount > 0) {
        const msg = localized.translationNotice || getTranslationUnavailableNotice(lang, 'full');
        res.set({
            'Cache-Control': 'no-store, no-cache, must-revalidate',
            'Pragma': 'no-cache',
            'X-KV-No-Cache': '1'
        });
        return res.status(200).json({
            unavailable: true,
            translationUnavailable: true,
            source: 'unavailable',
            language: lang,
            translationStatus: 'unavailable',
            translationNotice: msg,
            error: msg,
            translationMeta: localized.translationMeta,
            articles: []
        });
    }
    if (localized.translationStatus === 'partial') {
        res.set('Cache-Control', 'no-store');
    }
    return res.json({
        articles: (localized.articles || []).map(formatArticleCardOutput),
        language: lang,
        translationStatus: localized.translationStatus,
        translationNotice: localized.translationNotice,
        translationMeta: localized.translationMeta,
        source
    });
}

const NEWS_SYNC_STATUS_CACHE_KEY = 'news_sync_status_v1';
const NEWS_WARM_STATE_CACHE_KEY = 'news_translation_warm_state_v1';
const NEWS_SYNC_STATUS_MEM_TTL_MS = 5 * 60 * 1000;
const NEWS_SYNC_CRON_LOCK_KEY = 'news_sync_cron_lock_v1';
const NEWS_SYNC_CRON_LOCK_TTL_SECONDS = 120;
let lastMemNewsSyncStatus = null; // { data: Object, fetchedAt: number }
let newsSyncCronInProgress = false;

function verifyNewsCronSecret(req, res, next) {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
        return res.status(500).json({ success: false, error: 'CRON_SECRET is not configured on server.' });
    }
    const authHeader = req.headers['authorization'];
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const provided = bearerToken || req.headers['x-cron-secret'] || '';
    if (!provided) {
        return res.status(401).json({ success: false, error: 'Unauthorized: Valid CRON_SECRET required.' });
    }
    const hashA = crypto.createHash('sha256').update(String(provided)).digest();
    const hashB = crypto.createHash('sha256').update(String(cronSecret)).digest();
    if (!crypto.timingSafeEqual(hashA, hashB)) {
        return res.status(401).json({ success: false, error: 'Unauthorized: Valid CRON_SECRET required.' });
    }
    return next();
}

function resolveNewsCronTriggerSource(req) {
    const ua = String(req.headers['user-agent'] || '').toLowerCase();
    if (ua.startsWith('vercel-cron/') || req.headers['x-vercel-cron']) return 'vercel-cron';
    return 'manual';
}

function getNextDailyNewsScheduleIso() {
    // Scheduled daily at 00:45 UTC (06:15 AM IST)
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 45, 0, 0));
    if (next.getTime() <= now.getTime()) {
        next.setUTCDate(next.getUTCDate() + 1);
    }
    return next.toISOString();
}

async function readNewsSyncStatus() {
    if (
        lastMemNewsSyncStatus &&
        lastMemNewsSyncStatus.data &&
        (Date.now() - lastMemNewsSyncStatus.fetchedAt < NEWS_SYNC_STATUS_MEM_TTL_MS)
    ) {
        return lastMemNewsSyncStatus.data;
    }
    try {
        const res = await query(
            'SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1',
            [NEWS_SYNC_STATUS_CACHE_KEY]
        );
        if (res.rows[0]?.payload) {
            lastMemNewsSyncStatus = { data: res.rows[0].payload, fetchedAt: Date.now() };
            return lastMemNewsSyncStatus.data;
        }
    } catch (_) {}
    return {
        status: 'IDLE',
        lastSyncedAt: null,
        lastSuccessAt: null,
        triggerSource: null,
        articlesFetched: 0,
        articlesNew: 0,
        noNewUpdates: false,
        languagesRefreshed: [],
        nextScheduledAt: getNextDailyNewsScheduleIso()
    };
}

async function saveNewsSyncStatus(statusPayload) {
    lastMemNewsSyncStatus = { data: statusPayload, fetchedAt: Date.now() };
    try {
        await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + INTERVAL '30 days')
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [NEWS_SYNC_STATUS_CACHE_KEY, JSON.stringify(statusPayload)]
        );
    } catch (_) {}
    try {
        await query(
            `INSERT INTO news_sync_logs
                (started_at, completed_at, status, trigger_source, articles_fetched, articles_new, languages_refreshed, error_message, duration_ms)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
            [
                statusPayload.startedAt,
                statusPayload.lastSyncedAt,
                statusPayload.status,
                statusPayload.triggerSource,
                statusPayload.articlesFetched || 0,
                statusPayload.articlesNew || 0,
                JSON.stringify(statusPayload.languagesRefreshed || []),
                statusPayload.errorMessage || null,
                statusPayload.durationMs || 0
            ]
        );
    } catch (_) {}
}

async function acquireNewsSyncCronLock({ timeoutMs = 5000 } = {}) {
    return acquireSeasonalLock({
        key: NEWS_SYNC_CRON_LOCK_KEY,
        ttlSeconds: NEWS_SYNC_CRON_LOCK_TTL_SECONDS,
        timeoutMs,
        owner: 'news_sync_cron'
    });
}

async function releaseNewsSyncCronLock(lockToken, { timeoutMs = 5000 } = {}) {
    return releaseSeasonalLock({
        key: NEWS_SYNC_CRON_LOCK_KEY,
        lockToken,
        timeoutMs
    });
}

async function readWarmContinuationState() {
    try {
        const res = await query(
            'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW() LIMIT 1',
            [NEWS_WARM_STATE_CACHE_KEY]
        );
        const payload = res.rows[0]?.payload;
        if (payload && Array.isArray(payload.pendingLanguages)) {
            return payload;
        }
    } catch (_) {}
    return { pendingLanguages: [] };
}

async function saveWarmContinuationState(statePayload) {
    try {
        await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + INTERVAL '36 hours')
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [NEWS_WARM_STATE_CACHE_KEY, JSON.stringify(statePayload)]
        );
    } catch (_) {}
}

async function runDailyNewsSync({
    triggerSource = 'manual',
    warmTranslations = true,
    warmOnly = false,
    maxTranslationBudgetMs = 36000,
    warmConcurrency = 2,
    warmArticlesPerLang = 8,
    lockTimeoutMs
} = {}) {
    if (newsSyncCronInProgress) {
        return {
            status: 'SKIPPED_LOCKED',
            reason: 'News sync already in progress in this instance',
            triggerSource,
            nextScheduledAt: getNextDailyNewsScheduleIso()
        };
    }
    newsSyncCronInProgress = true;
    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    const lockResult = await acquireNewsSyncCronLock({ timeoutMs: lockTimeoutMs });
    if (!lockResult || !lockResult.acquired) {
        newsSyncCronInProgress = false;
        if (lockResult?.reason === 'lock_held') {
            return {
                status: 'SKIPPED_LOCKED',
                reason: 'Active database news sync lock held by another run',
                triggerSource,
                nextScheduledAt: getNextDailyNewsScheduleIso()
            };
        }
        return {
            status: 'LOCK_UNAVAILABLE',
            reason: lockResult?.reason === 'lock_timeout'
                ? 'Timed out acquiring database news sync lock'
                : 'Database news sync lock unavailable (failed closed)',
            lockError: lockResult?.error || lockResult?.reason || 'lock_error',
            triggerSource,
            nextScheduledAt: getNextDailyNewsScheduleIso()
        };
    }

    try {
        await syncProviderCooldownsFromDb();

        // Read previous English URLs from PostgreSQL rather than relying on warm in-memory state
        let prevPool = [];
        try {
            const prevDb = await query(
                'SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1',
                [getNewsDataPoolCacheKey('en')]
            );
            if (Array.isArray(prevDb.rows[0]?.payload)) {
                prevPool = prevDb.rows[0].payload;
            }
        } catch (_) {}
        if (prevPool.length === 0) {
            prevPool = NEWSDATA_POOL_CACHE.get('en')?.data || [];
        }
        const prevUrls = new Set(prevPool.map(a => a.url).filter(Boolean));

        const refreshedLangs = [];
        const errors = [];
        let totalFetched = 0;
        let newCount = 0;
        let enPool = [];

        // 1. Prioritize Pan-India English pool first (or reuse cached pool during warmOnly continuation)
        try {
            const enRes = await resolveNewsDataPool('en', { forceRefresh: !warmOnly });
            if (enRes.ok && Array.isArray(enRes.pool)) {
                refreshedLangs.push('en');
                enPool = enRes.pool;
                totalFetched += enPool.length;
                newCount = warmOnly ? 0 : enPool.filter(a => !prevUrls.has(a.url)).length;
            } else {
                errors.push('en:pool_unavailable');
            }
        } catch (err) {
            errors.push(`en:${sanitizeUpstreamError(err?.message || 'error')}`);
        }

        // 2. Refresh regional-language pools concurrently where safe (skipped in warmOnly continuation)
        const regionalLangs = ['hi', 'te', 'kn', 'ta', 'ml'];
        if (!warmOnly) {
            const regionalSettled = await Promise.allSettled(
                regionalLangs.map(lang => resolveNewsDataPool(lang, { forceRefresh: true }))
            );
            regionalSettled.forEach((outcome, idx) => {
                const lang = regionalLangs[idx];
                if (outcome.status === 'fulfilled' && outcome.value?.ok && Array.isArray(outcome.value.pool)) {
                    refreshedLangs.push(lang);
                    totalFetched += outcome.value.pool.length;
                } else if (outcome.status === 'rejected') {
                    errors.push(`${lang}:${sanitizeUpstreamError(outcome.reason?.message || 'error')}`);
                } else {
                    errors.push(`${lang}:pool_unavailable`);
                }
            });
        }

        // 3. Warm all 5 non-English translation caches prioritizing newest articles & unfinished languages from prior partial runs
        const prevWarmState = await readWarmContinuationState();
        const prevPendingSet = new Set((prevWarmState.pendingLanguages || []).filter(l => regionalLangs.includes(l)));
        const warmResumedFromPending = prevPendingSet.size > 0;
        const prioritizedLangOrder = [
            ...regionalLangs.filter(l => prevPendingSet.has(l)),
            ...regionalLangs.filter(l => !prevPendingSet.has(l))
        ];

        const warmedLangs = [];
        const pendingLangsRemaining = [];
        let translationWarmPartial = false;
        let translationWarmNote = null;
        if (warmTranslations && enPool.length > 0) {
            const sortedNational = [...filterNewsDataPoolForRequest(enPool, 'all', '', 30.0).articles]
                .sort((a, b) => (new Date(b.publishedAt || 0).getTime() || 0) - (new Date(a.publishedAt || 0).getTime() || 0));
            const cleanNational = sortedNational.slice(0, Math.max(1, Math.min(Number(warmArticlesPerLang) || 8, 12)));
            const warmDeadlineMs = Date.now() + Math.max(0, Number(maxTranslationBudgetMs) || 0);
            const queue = [...prioritizedLangOrder];
            const inProgressLangs = new Set();
            const incompleteLangs = new Set();
            const concurrency = Math.max(1, Math.min(Number(warmConcurrency) || 2, 3));

            const runWorker = async (workerIdx) => {
                if (workerIdx > 0) {
                    await new Promise(r => setTimeout(r, 150 * workerIdx));
                }
                while (queue.length > 0) {
                    const remainingMs = warmDeadlineMs - Date.now();
                    if (remainingMs <= 500) {
                        translationWarmPartial = true;
                        translationWarmNote = translationWarmNote || 'translation_budget_reached';
                        break;
                    }
                    const { active } = resolveActiveProviderChain();
                    if (active.length === 0 || active.every(p => isProviderCoolingDown(p.id))) {
                        translationWarmPartial = true;
                        translationWarmNote = translationWarmNote || 'translation_providers_unavailable_or_cooling_down';
                        break;
                    }
                    const lang = queue.shift();
                    if (!lang) break;
                    inProgressLangs.add(lang);
                    try {
                        const tr = await Promise.race([
                            translateArticlesWithMetadata(cleanNational, lang, {
                                maxWallMs: Math.min(remainingMs, 14000),
                                perCallTimeoutMs: 9000
                            }),
                            new Promise(resolve => setTimeout(() => resolve({ timedOut: true, translatedCount: 0, unavailableCount: cleanNational.length }), remainingMs))
                        ]);
                        if (tr?.timedOut) {
                            translationWarmPartial = true;
                            translationWarmNote = translationWarmNote || 'translation_budget_reached';
                            incompleteLangs.add(lang);
                            break;
                        }
                        if (tr.translatedCount > 0 || (tr.unavailableCount === 0 && tr.translatedArticles?.length > 0)) {
                            warmedLangs.push(lang);
                        }
                        if (tr.unavailableCount > 0) {
                            translationWarmPartial = true;
                            incompleteLangs.add(lang);
                        }
                    } catch (_) {
                        translationWarmPartial = true;
                        incompleteLangs.add(lang);
                    } finally {
                        inProgressLangs.delete(lang);
                    }
                }
            };

            await Promise.all(Array.from({ length: concurrency }, (_, idx) => runWorker(idx)));
            for (const qLang of queue) incompleteLangs.add(qLang);
            for (const l of prioritizedLangOrder) {
                if (incompleteLangs.has(l)) pendingLangsRemaining.push(l);
            }
            await saveWarmContinuationState({
                pendingLanguages: pendingLangsRemaining,
                partial: translationWarmPartial,
                updatedAt: new Date().toISOString()
            });
        }

        await flushProviderCooldownsToDb();

        const completedAt = new Date().toISOString();
        const durationMs = Date.now() - t0;
        const prevStatus = await readNewsSyncStatus();
        const ok = refreshedLangs.length > 0;
        const summary = {
            status: ok ? (errors.length > 0 ? 'PARTIAL' : 'SUCCESS') : 'FAILED',
            startedAt,
            lastSyncedAt: completedAt,
            lastSuccessAt: ok ? completedAt : (prevStatus?.lastSuccessAt || null),
            triggerSource,
            warmOnly: Boolean(warmOnly),
            articlesFetched: totalFetched,
            articlesNew: newCount,
            noNewUpdates: ok && prevUrls.size > 0 && newCount === 0,
            languagesRefreshed: refreshedLangs,
            languagesTranslationWarmed: warmedLangs,
            pendingWarmLanguages: pendingLangsRemaining,
            warmResumedFromPending,
            translationWarmPartial,
            translationWarmNote,
            errors,
            errorMessage: errors.length > 0 ? errors.join('; ') : null,
            durationMs,
            nextScheduledAt: getNextDailyNewsScheduleIso()
        };
        await saveNewsSyncStatus(summary);
        return summary;
    } finally {
        await releaseNewsSyncCronLock(lockResult.lockToken, { timeoutMs: lockTimeoutMs });
        newsSyncCronInProgress = false;
    }
}

// GET /api/news/sync-status
router.get('/sync-status', async (_req, res) => {
    const status = await readNewsSyncStatus();
    const enMem = NEWSDATA_POOL_CACHE.get('en');
    return res.json({
        success: true,
        ...status,
        cachedEnglishCount: Array.isArray(enMem?.data) ? enMem.data.length : 0,
        nextScheduledAt: status?.nextScheduledAt || getNextDailyNewsScheduleIso()
    });
});

// GET & POST /api/news/sync-cron (Vercel Cron or authorized trigger)
router.all('/sync-cron', verifyNewsCronSecret, async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    try {
        const triggerSource = resolveNewsCronTriggerSource(req);
        const warmOnly = String(req.query?.warmOnly || '').toLowerCase() === 'true';
        const result = await runDailyNewsSync({ triggerSource, warmTranslations: true, warmOnly });
        const httpStatus = result.status === 'LOCK_UNAVAILABLE'
            ? 503
            : (result.status === 'FAILED' ? 500 : 200);
        return res.status(httpStatus).json({
            success: result.status !== 'FAILED' && result.status !== 'LOCK_UNAVAILABLE',
            ...result
        });
    } catch (err) {
        return res.status(500).json({
            success: false,
            error: 'Failed to execute daily Agri-News sync',
            message: sanitizeUpstreamError(err?.message)
        });
    }
});

// GET /api/news
router.get('/', async (req, res) => {
    try {
        const earlyLang = String(req.query.lang || 'en').toLowerCase().trim();
        if (earlyLang !== 'en' && !NEWSDATA_SUPPORTED_LANGS.has(earlyLang) && !NEWS_TRANSLATABLE_LANGS[earlyLang]) {
            res.set({
                'Cache-Control': 'no-store, no-cache, must-revalidate',
                'Pragma': 'no-cache',
                'X-KV-No-Cache': '1'
            });
            return res.status(400).json({
                unavailable: true,
                unsupportedLanguage: true,
                source: 'unavailable',
                language: earlyLang,
                translationStatus: 'unsupported',
                error: 'News in the selected language is not supported right now.',
                articles: []
            });
        }

        const newsDataEnabled = process.env.USE_NEWSDATA_API === 'true' ||
            (process.env.USE_NEWSDATA_API !== 'false' && Boolean(process.env.NEWSDATA_API_KEY));
        if (newsDataEnabled) {
            return await handleNewsDataRequest(req, res);
        }

        const category = (req.query.category || 'all').toLowerCase();
        const searchQuery = (req.query.search || req.query.q || '').trim().toLowerCase();
        const lang = (req.query.lang || 'en').toLowerCase();
        const maxAgeDays = (category === 'schemes') ? 30.0 : 5.0;

        if (!process.env.NEWS_API_KEY) {
            return res.status(503).json({
                unavailable: true,
                source: 'unavailable',
                error: 'News service is temporarily unconfigured.',
                articles: []
            });
        }

        const cacheKey = `${category}__${searchQuery}__${lang}`;
        const cached = newsCache.get(cacheKey);

        // Check if cache is still valid and has fresh items within active rolling window
        if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
            const rollingArticles = filterActiveRollingWindow(cached.data, maxAgeDays);
            if (rollingArticles.length > 0) {
                return await sendLocalizedNewsApiResponse(res, rollingArticles, lang, 'cache');
            }
        }

        // Persistent DB cache fallback across serverless cold starts
        try {
            const dbCacheRes = await query(
                'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW()',
                [`news_${cacheKey}`]
            );
            if (dbCacheRes.rows[0]?.payload && Array.isArray(dbCacheRes.rows[0].payload)) {
                const rollingDb = filterActiveRollingWindow(dbCacheRes.rows[0].payload, maxAgeDays);
                if (rollingDb.length > 0) {
                    newsCache.set(cacheKey, { data: rollingDb, timestamp: Date.now() });
                    return await sendLocalizedNewsApiResponse(res, rollingDb, lang, 'db_cache');
                }
            }
        } catch (_) {}

        const { articles: rawArticles, upstreamFailed, error: upstreamError } = await fetchCategoryArticles(category, lang);
        if (upstreamFailed) {
            const safeServerError = String(upstreamError || 'unknown_error').replace(/apiKey=[^&\s]+/gi, 'apiKey=[REDACTED]');
            console.error('[Agri-News] Upstream fetch failed:', { category, lang, error: safeServerError });

            if (cached && Array.isArray(cached.data) && cached.data.length > 0) {
                const rollingStale = filterActiveRollingWindow(cached.data, maxAgeDays);
                if (rollingStale.length > 0) {
                    return await sendLocalizedNewsApiResponse(res, rollingStale, lang, 'stale_cache');
                }
            }

            try {
                const staleDbRes = await query(
                    'SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1',
                    [`news_${cacheKey}`]
                );
                if (staleDbRes.rows[0]?.payload && Array.isArray(staleDbRes.rows[0].payload)) {
                    const rollingStaleDb = filterActiveRollingWindow(staleDbRes.rows[0].payload, maxAgeDays);
                    if (rollingStaleDb.length > 0) {
                        newsCache.set(cacheKey, { data: rollingStaleDb, timestamp: 0 });
                        return await sendLocalizedNewsApiResponse(res, rollingStaleDb, lang, 'stale_db_cache');
                    }
                }
            } catch (_) {}

            return res.status(503).json({
                unavailable: true,
                source: 'unavailable',
                error: 'Live agricultural news is currently unavailable.',
                articles: []
            });
        }

        const articles = processArticles(rawArticles, category, searchQuery);

        // Cache the processed result if not empty
        if (articles.length > 0) {
            newsCache.set(cacheKey, {
                data: articles,
                timestamp: Date.now()
            });
            query(
                `INSERT INTO seasonal_cache (key, payload, expires_at)
                 VALUES ($1, $2::jsonb, NOW() + INTERVAL '15 minutes')
                 ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                [`news_${cacheKey}`, JSON.stringify(articles)]
            ).catch(() => {});
        }

        return await sendLocalizedNewsApiResponse(res, articles, lang, 'newsapi.org');
    } catch (error) {
        console.error('Agri-News Error:', error.message);
        res.status(500).json({
            unavailable: true,
            source: 'unavailable',
            error: 'Live agricultural news is currently unavailable.',
            articles: []
        });
    }
});

router._newsSyncTestHelpers = {
    NEWS_SYNC_STATUS_MEM_TTL_MS,
    runDailyNewsSync,
    acquireNewsDataLease,
    releaseNewsDataLease,
    acquireNewsSyncCronLock,
    releaseNewsSyncCronLock,
    expireStatusCacheForTests() {
        if (lastMemNewsSyncStatus) {
            lastMemNewsSyncStatus.fetchedAt = Date.now() - NEWS_SYNC_STATUS_MEM_TTL_MS - 1000;
        }
    },
    clearStatusCacheForTests() {
        lastMemNewsSyncStatus = null;
    }
};

module.exports = router;
