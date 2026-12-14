const express = require('express');
const router = express.Router();
const https = require('https');
const crypto = require('crypto');
const axios = require('axios');
const { query } = require('../config/db');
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

// In-memory cache for news: { [cacheKey]: { data: [...], timestamp: number } }
const newsCache = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache for rolling freshness

// Opt-in NewsData.io shared cache configuration (OFF by default)
const NEWSDATA_POOL_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours shared cache (~48 credits/day for 4 languages)
const NEWSDATA_DAILY_CREDIT_CAP = 180; // Strict multi-instance cap (< 200/day free plan limit)
const NEWSDATA_LOCK_TTL_SECONDS = 90;
const NEWSDATA_SUPPORTED_LANGS = new Set(['en', 'hi', 'te', 'kn']);
const NEWSDATA_POOL_CACHE = new Map();
const newsDataInFlight = new Map();
const newsDataLocalQuota = new Map(); // Fallback only when DB is unreachable

const NEWSDATA_LANG_QUERIES = {
    en: 'agriculture OR farmer OR farmers OR farming OR crop OR crops OR mandi OR monsoon OR PM-KISAN',
    hi: 'कृषि OR किसान OR किसानों OR फसल OR फसलें OR मानसून OR खेती',
    te: 'వ్యవసాయ OR రైతు OR రైతుల OR రైతులకు OR పంట OR పంటల OR ధాన్యం',
    kn: 'ಕೃಷಿ OR ರೈತ OR ರೈತರ OR ರೈತರಿಗೆ OR ಬೆಳೆ OR ಬೆಳೆಗಳ OR ಕಬ್ಬು OR ಭತ್ತ'
};

const NEWSDATA_LANG_KEYWORDS = {
    hi: ['कृषि', 'किसान', 'किसानों', 'फसल', 'फसलें', 'खेती', 'मंडी', 'धान', 'गेहूं', 'गन्ना', 'सिंचाई', 'बीमा', 'मानसून', 'बारिश', 'उर्वरक', 'खाद', 'समर्थन मूल्य', 'पीएम किसान', 'पशुपालन'],
    te: ['వ్యవసాయ', 'రైతు', 'రైతుల', 'రైతులకు', 'పంట', 'పంటల', 'పంటలు', 'ధాన్యం', 'వరి', 'మిర్చి', 'పత్తి', 'మార్కెట్', 'మండి', 'వర్షం', 'వర్షాలు', 'బీమా', 'రుణ', 'సౌర', 'భూ సర్వే', 'ఉద్యాన'],
    kn: ['ಕೃಷಿ', 'ರೈತ', 'ರೈತರ', 'ರೈತರಿಗೆ', 'ಬೆಳೆ', 'ಬೆಳೆಗಳ', 'ಭತ್ತ', 'ರಾಗಿ', 'ಕಬ್ಬು', 'ಮೆಣಸಿನಕಾಯಿ', 'ಮಾರುಕಟ್ಟೆ', 'ಜಲಾಶಯ', 'ಬರ', 'ಮಳೆ', 'ನೀರಾವರಿ', 'ವಿಮೆ', 'ಪರಿಹಾರ', 'ದರಖಾಸ್ತು']
};

const NEWSDATA_FOREIGN_OR_NOISE_PATTERNS = [
    /\bhoney trap\b/i,
    /\bmurder\b/i,
    /\bassault\b/i,
    /\bquote of the day\b/i,
    /\bbirthday\b/i,
    /\bus farm bill\b/i,
    /\bhouse passes farm bill\b/i,
    /\bsenate faces pressure\b/i,
    /\bu\.s\.?\s*(senate|congress|house)\b/i,
    /\btoronto\b/i,
    /\bcanada\b/i,
    /\bbritish farmer\b/i,
    /टोरंटो/i,
    /कनाडा/i,
    /अमेरिकी किसानों/i,
    /भालू ने ग्रामीण/i
];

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
    'kerala', 'odisha', 'west bengal', 'assam', 'delhi', 'pm-kisan', 'pmfby',
    'apmc', 'chouhan', 'krishi', 'tnau', 'fssai', 'nabard', 'agricoop', 'fmcg'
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
            description: desc || 'Read the full agricultural report for detailed farmer advisory.',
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
    if (/(सौर|ड्रोन|एआई|डिजिटल|ಸೌರ|ಡ್ರೋನ್|సౌర|డ్రోన్)/i.test(text)) return 'technology';
    if (/(मानसून|बारिश|चक्रवाती|कोहरा|तूफान|ಬರ|ಮಳೆ|ಜಲಾಶಯ|ನೀರಿನ ಮಟ್ಟ|వర్ష|తుఫాను|బోర్లకు)/i.test(text)) return 'weather';
    if (/(बीमा|सब्सिडी|समर्थन मूल्य|पीएम किसान|मुआवजा|ವಿಮೆ|ಪರಿಹಾರ|ದರಖಾಸ್ತು|ಖಾತೆ|బీమా|ఖాతాల్లో|రుణ|భూ సర్వే|ప్రభుత్వ|సర్కార్)/i.test(text)) return 'schemes';
    return 'crops';
}

function matchesExpectedScript(title, targetLang) {
    if (targetLang === 'hi') return /[\u0900-\u097F]/.test(title);
    if (targetLang === 'te') return /[\u0C00-\u0C7F]/.test(title);
    if (targetLang === 'kn') return /[\u0C80-\u0CFF]/.test(title);
    // Reject articles tagged 'en' whose title contains non-Latin Indic scripts
    if (/[\u0900-\u0CFF]/.test(title)) return false;
    return /[a-zA-Z]/.test(title);
}

function isRelevantNewsDataArticle(title, desc, sourceName, countryList, targetLang) {
    const combined = `${title} ${desc} ${sourceName}`.toLowerCase();
    if (!matchesExpectedScript(title, targetLang)) return false;
    for (const pat of NEWSDATA_FOREIGN_OR_NOISE_PATTERNS) {
        if (pat.test(combined)) return false;
    }
    for (const nw of NOISE_WORDS) {
        if (containsWord(combined, nw)) return false;
    }
    if (Array.isArray(countryList) && countryList.length > 0) {
        const lowerCountries = countryList.map(c => String(c || '').toLowerCase());
        if (!lowerCountries.includes('india') && !lowerCountries.includes('in')) return false;
    }
    if (targetLang === 'en') {
        const titleLower = title.toLowerCase();
        const titleAgri = AGRI_CORE_WORDS.some(w => containsWord(titleLower, w));
        const bodyAgri = AGRI_CORE_WORDS.filter(w => containsWord(combined, w)).length >= 2;
        return titleAgri || bodyAgri;
    }
    const langWords = NEWSDATA_LANG_KEYWORDS[targetLang] || [];
    return langWords.some(kw => title.includes(kw) || combined.includes(kw));
}

function sanitizeUpstreamError(errMsg) {
    return String(errMsg || 'unknown_error')
        .replace(/(apiKey|apikey)=[^&\s]+/gi, '$1=[REDACTED]')
        .replace(/pub_[a-zA-Z0-9_-]+/g, '[REDACTED]');
}

function fetchNewsDataSingleLanguage(targetLang = 'en') {
    return new Promise((resolve) => {
        const apiKey = process.env.NEWSDATA_API_KEY;
        if (!apiKey) {
            return resolve({ ok: false, statusCode: 503, error: 'News service is temporarily unconfigured.', articles: [] });
        }
        const qTitle = NEWSDATA_LANG_QUERIES[targetLang] || NEWSDATA_LANG_QUERIES.en;
        const sp = new URLSearchParams({
            language: targetLang,
            country: 'in',
            q_in_title: qTitle,
            exclude_category: 'crime,entertainment,sports',
            size: '10',
            remove_duplicate: '1'
        });
        const url = `https://newsdata.io/api/2/news?${sp.toString()}`;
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
}

function processNewsDataResults(rawResults, targetLang) {
    const items = [];
    const seenTitles = new Set();
    const seenUrls = new Set();
    const seenTokenSets = [];
    const now = new Date();

    for (const r of rawResults) {
        if (r?.duplicate === true) continue;
        let title = cleanNewsText(r.title || '');
        const rawDesc = r.meta_description || (r.content && !String(r.content).includes('ONLY AVAILABLE IN') ? r.content : '') || '';
        const desc = cleanNewsText(rawDesc);
        const link = r.url || '';
        const sourceName = decodeHtml(r.source?.name || 'Agri News');
        const urlToImage = r.media?.image_url || '';

        if (!title || !link || title.includes('[Removed]')) continue;
        if (!isRelevantNewsDataArticle(title, desc, sourceName, r.country, targetLang)) continue;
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
    const safeLang = String(lang || 'en').toLowerCase();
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

async function acquireNewsDataLease(targetLang) {
    const lockKey = `newsdata_lock_v1_${targetLang}`;
    try {
        const res = await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, '{"locked":true}'::jsonb, NOW() + ($2 || ' seconds')::interval)
             ON CONFLICT (key) DO UPDATE
               SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at
               WHERE seasonal_cache.expires_at <= NOW()
             RETURNING key`,
            [lockKey, String(NEWSDATA_LOCK_TTL_SECONDS)]
        );
        return { acquired: res.rowCount > 0, dbAvailable: true };
    } catch (_) {
        return { acquired: true, dbAvailable: false };
    }
}

async function releaseNewsDataLease(targetLang) {
    try {
        await query('DELETE FROM seasonal_cache WHERE key = $1', [`newsdata_lock_v1_${targetLang}`]);
    } catch (_) {}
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

async function readStaleNewsDataPool(targetLang, memCached) {
    if (memCached && Array.isArray(memCached.data) && memCached.data.length > 0) {
        return { data: memCached.data, source: 'stale_cache' };
    }
    try {
        const dbRes = await query(
            'SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1',
            [`newsdata_pool_v1_${targetLang}`]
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

async function resolveNewsDataPool(targetLang) {
    const poolCacheKey = `newsdata_pool_v1_${targetLang}`;
    const memCached = NEWSDATA_POOL_CACHE.get(targetLang);
    if (memCached && (Date.now() - memCached.timestamp < NEWSDATA_POOL_TTL_MS) && Array.isArray(memCached.data) && memCached.data.length > 0) {
        return { ok: true, pool: memCached.data, source: 'cache' };
    }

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

    const runRefresh = async () => {
        const lease = await acquireNewsDataLease(targetLang);
        if (!lease.acquired) {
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
            const stale = await readStaleNewsDataPool(targetLang, memCached);
            if (stale) return { ok: true, pool: stale.data, source: stale.source };
            return { ok: false };
        }

        const quota = await reserveNewsDataCredit();
        if (!quota.allowed) {
            console.error('[Agri-News] NewsData daily credit cap reached:', { targetLang, used: quota.used, cap: NEWSDATA_DAILY_CREDIT_CAP });
            const stale = await readStaleNewsDataPool(targetLang, memCached);
            if (stale) return { ok: true, pool: stale.data, source: stale.source };
            return { ok: false };
        }

        const upstream = await fetchNewsDataSingleLanguage(targetLang);
        if (!upstream.ok) {
            console.error('[Agri-News] NewsData upstream fetch failed:', { targetLang, error: sanitizeUpstreamError(upstream.error) });
            const stale = await readStaleNewsDataPool(targetLang, memCached);
            if (stale) return { ok: true, pool: stale.data, source: stale.source };
            return { ok: false };
        }

        const processedPool = processNewsDataResults(upstream.articles, targetLang);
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
        await releaseNewsDataLease(targetLang);
        return { ok: true, pool: processedPool, source: 'newsdata.io' };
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
    const reqLang = (req.query.lang || 'en').toLowerCase();
    const maxAgeDays = (category === 'schemes') ? 30.0 : 5.0;

    if (!process.env.NEWSDATA_API_KEY) {
        return res.status(503).json({
            unavailable: true,
            source: 'unavailable',
            error: 'News service is temporarily unconfigured.',
            articles: []
        });
    }

    // Always resolve all-India national English pool (cached across all instances)
    const nationalRes = await resolveNewsDataPool('en');

    // For en or unknown language: serve national English pool directly
    if (!NEWS_TRANSLATABLE_LANGS[reqLang]) {
        if (!nationalRes.ok) {
            return res.status(503).json({
                unavailable: true,
                source: 'unavailable',
                error: 'Live agricultural news is currently unavailable.',
                articles: []
            });
        }
        const { articles, hasValidPool } = filterNewsDataPoolForRequest(nationalRes.pool, category, searchQuery, maxAgeDays);
        if (!hasValidPool && (nationalRes.source === 'stale_cache' || nationalRes.source === 'stale_db_cache')) {
            return res.status(503).json({
                unavailable: true,
                source: 'unavailable',
                error: 'Live agricultural news is currently unavailable.',
                articles: []
            });
        }
        return res.json({
            articles: articles.map(a => annotateNativeArticle(a, 'en')),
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

    // For te/kn/hi: also resolve native regional news pool; for ta/ml/mr: rely on translated all-India pool
    const regionalRes = NEWSDATA_SUPPORTED_LANGS.has(reqLang)
        ? await resolveNewsDataPool(reqLang)
        : { ok: true, pool: [], source: 'translated_all_india' };

    if (!nationalRes.ok && !regionalRes.ok) {
        return res.status(503).json({
            unavailable: true,
            source: 'unavailable',
            language: reqLang,
            error: 'Live agricultural news is currently unavailable.',
            articles: []
        });
    }

    const cleanNationalPool = (nationalRes.ok && Array.isArray(nationalRes.pool))
        ? filterNewsDataPoolForRequest(nationalRes.pool, 'all', '', 30.0).articles
        : [];
    const regionalArticles = (regionalRes.ok && Array.isArray(regionalRes.pool))
        ? filterNewsDataPoolForRequest(regionalRes.pool, 'all', '', 30.0).articles.map(a => annotateNativeArticle(a, reqLang))
        : [];

    const translationRes = cleanNationalPool.length > 0
        ? await translateArticlesWithMetadata(cleanNationalPool, reqLang)
        : { translatedArticles: [], failedItems: [], translatedCount: 0, unavailableCount: 0 };

    // Strict integrity: NEVER fall back to English text inside a non-English language feed
    const validTranslated = translationRes.translatedArticles.filter(
        a => a && (a.translationStatus === 'translated' || a.translationStatus === 'native')
    );

    const combinedPool = mergeLocalizedNewsPools(regionalArticles, validTranslated);
    const { articles, hasValidPool } = filterNewsDataPoolForRequest(combinedPool, category, searchQuery, maxAgeDays);
    const primarySource = regionalRes.ok && regionalArticles.length > 0 ? regionalRes.source : nationalRes.source;

    if (!hasValidPool && translationRes.unavailableCount > 0 && regionalArticles.length === 0) {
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
                nativeCount: 0,
                translatedCount: 0,
                unavailableCount: translationRes.unavailableCount,
                failedItems: translationRes.failedItems
            },
            articles: []
        });
    }

    if (!hasValidPool && (primarySource === 'stale_cache' || primarySource === 'stale_db_cache')) {
        return res.status(503).json({
            unavailable: true,
            source: 'unavailable',
            language: reqLang,
            error: 'Live agricultural news is currently unavailable.',
            articles: []
        });
    }

    const translationStatus = translationRes.unavailableCount === 0
        ? 'complete'
        : (combinedPool.length > 0 ? 'partial' : 'unavailable');
    const translationNotice = translationRes.unavailableCount > 0
        ? getTranslationUnavailableNotice(reqLang, combinedPool.length > 0 ? 'partial' : 'full')
        : null;

    return res.json({
        articles: articles.map(a => ({ ...a, categoryLabel: a.categoryLabel || getCategoryLabel(a.category, reqLang) })),
        language: reqLang,
        translationStatus,
        translationNotice,
        translationMeta: {
            cacheVersion: TRANSLATION_CACHE_VERSION,
            nativeCount: regionalArticles.length,
            translatedCount: translationRes.translatedCount,
            unavailableCount: translationRes.unavailableCount,
            failedItems: translationRes.failedItems,
            providerDiagnostics: getProviderDiagnostics()
        },
        source: primarySource
    });
}

async function sendLocalizedNewsApiResponse(res, list, lang, source) {
    const localized = await localizeNewsApiResult(list, lang);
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
        articles: localized.articles,
        language: lang,
        translationStatus: localized.translationStatus,
        translationNotice: localized.translationNotice,
        translationMeta: localized.translationMeta,
        source
    });
}

// GET /api/news
router.get('/', async (req, res) => {
    try {
        const newsDataEnabled = process.env.USE_NEWSDATA_API === 'true';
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

module.exports = router;
