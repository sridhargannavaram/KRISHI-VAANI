const crypto = require('crypto');
const { query } = require('../config/db');
const {
    resolveActiveProviderChain,
    isProviderCoolingDown,
    syncProviderCooldownsFromDb,
    flushProviderCooldownsToDb,
    getProviderDiagnostics,
    getConfiguredOpenRouterModels
} = require('./translationProviderRegistry');

const TRANSLATION_CACHE_VERSION = 'v4';
// Keep cached translations valid past the 24h daily collection cycle (36h covers schedule jitter)
const TRANSLATION_CACHE_TTL_MS = 36 * 60 * 60 * 1000;
const TRANSLATION_CACHE_DB_INTERVAL = '36 hours';
const MAX_TRANSLATE_ITEMS_PER_POOL = 15;
const TRANSLATION_BATCH_SIZE = 4;
const PER_CALL_TIMEOUT_MS = 10000;
const MAX_TRANSLATION_WALL_MS = 16000;
const FAILED_ARTICLE_BACKOFF_MS = 20 * 1000;

// Technical, agricultural & institutional acronyms permitted verbatim inside regional-script output
const ALLOWED_LATIN_TOKENS = new Set([
    'ICAR', 'IMD', 'MSP', 'PM-KISAN', 'PMKISAN', 'PMFBY', 'KCC', 'KVK', 'APMC',
    'NPK', 'ENAM', 'E-NAM', 'AI', 'IOT', 'GPS', 'RBI', 'NABARD', 'FPO', 'FPOS',
    'GDP', 'GST', 'DBT', 'EKYC', 'E-KYC', 'KYC', 'RS', 'INR', 'KG', 'HA', 'QTL',
    'CM', 'MM', 'PH', 'PM', 'TN', 'AP', 'TS', 'UP', 'MP', 'HP', 'UK', 'MH',
    'KA', 'KL', 'RJ', 'GJ', 'PB', 'HR', 'BR', 'OD', 'WB', 'TV', 'DR', 'AM',
    'SAATHI', 'ICRIER', 'FCI', 'NAFED', 'NDRI', 'IARI', 'IIHR', 'NDDB', 'KISAN',
    'FAO', 'WTO', 'DD', 'SMS', 'APP', 'PDF', 'URL', 'ID'
]);

// High-confidence English leakage words that must not survive untranslated in regional feeds
const UNTRANSLATED_ENGLISH_FRAGMENTS = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'were', 'been', 'was',
    'are', 'has', 'have', 'had', 'after', 'before', 'during', 'under', 'about',
    'into', 'over', 'between', 'while', 'amid', 'despite', 'through', 'against',
    'reported', 'surveyed', 'triggered', 'gained', 'following', 'approved',
    'farmers', 'farmer', 'agriculture', 'agricultural', 'farming', 'crops',
    'crisis', 'drought', 'monsoon', 'rainfall', 'deficit', 'production',
    'government', 'minister', 'ministry', 'cabinet', 'scheme', 'schemes',
    'insurance', 'subsidy', 'market', 'markets', 'income', 'incomes', 'losses',
    'study', 'found', 'leaves', 'staring', 'hard', 'opens', 'digital',
    'registry', 'tenant', 'cultivators', 'formal', 'database', 'unique',
    'sanctioning', 'dedicated', 'records', 'suicides', 'suicide', 'months',
    'deaths', 'state', 'percent', 'appeared', 'first', 'posted', 'reposted',
    'water', 'clears', 'roads', 'illegal', 'stalls', 'drive', 'boost', 'rural',
    'areca', 'nut', 'turmeric', 'wheat', 'lentils', 'pulses', 'rice', 'paddy',
    'maharashtra', 'delhi', 'tamil', 'nadu', 'karnataka', 'andhra', 'telangana'
]);

const TRANSLATION_LANG_SPECS = {
    te: {
        name: 'Telugu',
        regex: /[\u0C00-\u0C7F]/g,
        forbid: /[\u0400-\u06FF\u0900-\u097F\u0980-\u0BFF\u0C80-\u0CFF\u0D00-\u0FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u00C0-\u024F]/
    },
    kn: {
        name: 'Kannada',
        regex: /[\u0C80-\u0CFF]/g,
        forbid: /[\u0400-\u06FF\u0900-\u097F\u0980-\u0C7F\u0D00-\u0FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u00C0-\u024F]/
    },
    hi: {
        name: 'Hindi',
        regex: /[\u0900-\u097F]/g,
        forbid: /[\u0400-\u06FF\u0980-\u0FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u00C0-\u024F]/
    },
    ta: {
        name: 'Tamil',
        regex: /[\u0B80-\u0BFF]/g,
        forbid: /[\u0400-\u06FF\u0900-\u0B7F\u0C00-\u0FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u00C0-\u024F]/
    },
    ml: {
        name: 'Malayalam',
        regex: /[\u0D00-\u0D7F]/g,
        forbid: /[\u0400-\u06FF\u0900-\u0CFF\u0D80-\u0FFF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u00C0-\u024F]/
    }
};

const TRANSLATION_UNAVAILABLE_MESSAGES = {
    partial: {
        te: 'కొన్ని జాతీయ ఆంగ్ల వార్తల తెలుగు అనువాదం తాత్కాలికంగా అందుబాటులో లేదు. ధృవీకరించిన తెలుగు వార్తలు మాత్రమే చూపబడుతున్నాయి.',
        kn: 'ಕೆಲವು ರಾಷ್ಟ್ರೀಯ ಇಂಗ್ಲಿಷ್ ಸುದ್ದಿಗಳ ಕನ್ನಡ ಅನುವಾದ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ. ಪರಿಶೀಲಿಸಿದ ಕನ್ನಡ ಸುದ್ದಿಗಳನ್ನು ಮಾತ್ರ ತೋರಿಸಲಾಗಿದೆ.',
        hi: 'कुछ राष्ट्रीय अंग्रेज़ी समाचारों का हिंदी अनुवाद अस्थायी रूप से उपलब्ध नहीं है। केवल सत्यापित हिंदी समाचार दिखाए जा रहे हैं।',
        ta: 'சில தேசிய ஆங்கில செய்திகளின் தமிழ் மொழிபெயர்ப்பு தற்காலಿಕமாக கிடைக்கவில்லை.',
        ml: 'ചില ദേശീയ ഇംഗ്ലീഷ് വാർത്തകളുടെ മലയാളം വിവർത്തനം താൽക്കാലികമായി ലഭ്യമല്ല.',
        en: 'Translation for some articles is temporarily unavailable.'
    },
    full: {
        te: 'ఈ వార్తల తెలుగు అనువాదం తాత్కాలికంగా అందుబాటులో లేదు. దయచేసి కొద్దిసేపటి తర్వాత మళ్లీ ప్రయత్నించండి.',
        kn: 'ಈ ಸುದ್ದಿಗಳ ಕನ್ನಡ ಅನುವಾದ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
        hi: 'इन समाचारों का हिंदी अनुवाद अस्थायी रूप से उपलब्ध नहीं है। कृपया कुछ समय बाद पुनः प्रयास करें।',
        ta: 'இந்த செய்திகளின் தமிழ் மொழிபெயர்ப்பு தற்காலಿಕமாக கிடைக்கவில்லை. சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும்.',
        ml: 'ഈ വാർത്തകളുടെ മലയാളം വിവർത്തനം താൽക്കാലികമായി ലഭ്യമല്ല. ദയവായി കുറച്ച് സമയത്തിന് ശേഷം വീണ്ടും ശ്രമിക്കുക.',
        en: 'News translation is temporarily unavailable. Please try again later.'
    }
};

const CATEGORY_LABELS_LOCALIZED = {
    en: { all: 'All News', crops: 'Crops & Market', weather: 'Weather', schemes: 'Govt Schemes', technology: 'Agri-Tech' },
    te: { all: 'అన్ని వార్తలు', crops: 'పంటలు & మార్కెట్', weather: 'వాతావరణం', schemes: 'ప్రభుత్వ పథకాలు', technology: 'వ్యవసాయ సాంకేతికత' },
    kn: { all: 'ಎಲ್ಲಾ ಸುದ್ದಿಗಳು', crops: 'ಬೆಳೆಗಳು ಮತ್ತು ಮಾರುಕಟ್ಟೆ', weather: 'ಹವಾಮಾನ', schemes: 'ಸರ್ಕಾರಿ ಯೋಜನೆಗಳು', technology: 'ಕೃಷಿ ತಂತ್ರಜ್ಞಾನ' },
    hi: { all: 'सभी समाचार', crops: 'फसलें और मंडी', weather: 'मौसम', schemes: 'सरकारी योजनाएं', technology: 'कृषि तकनीक' },
    ta: { all: 'அனைத்து செய்திகள்', crops: 'பயிர்கள் & சந்தை', weather: 'வானிலை', schemes: 'அரசு திட்டங்கள்', technology: 'வேளாண் தொழில்நுட்பம்' },
    ml: { all: 'എല്ലാ വാർത്തകളും', crops: 'വിളകളും വിപണിയും', weather: 'കാലാവസ്ഥ', schemes: 'സർക്കാർ പദ്ധതികൾ', technology: 'കാർഷിക സാങ്കേതികവിദ്യ' }
};

// In-memory L1 cache, inflight dedup, and brief article backoff (provider cooldowns live in translationProviderRegistry)
const memTranslationCache = new Map();
const inFlightTranslations = new Map();
const failedArticleBackoff = new Map();

// Known Kannada hallucination stems observed on smaller LLM fallbacks (e.g., ಮೋಸಮು, ಬರಗಾಯ, ಜನವರಿರಿಂದ)
const KANNADA_CORRUPT_STEMS_REGEX = /(ಮೋಸಮು|ಮೋಸು|ಬರಗಾಯ|ಜನವರಿರಿಂದ|ಪ್ರಚೋದಿಸಿದ\s+ಮೊದಲು)/;

function decodeHtmlEntities(str = '') {
    return String(str)
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&apos;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/&#(\d+);/g, (_, code) => {
            const num = Number(code);
            return Number.isFinite(num) ? String.fromCharCode(num) : '';
        })
        .trim();
}

function cleanNewsText(raw = '') {
    let text = decodeHtmlEntities(raw);
    if (!text) return '';
    // Strip WordPress / RSS attribution trailers appended by feeds such as NewzFast, Navasamaja, Bharat Samachar
    text = text
        .replace(/\s*(?:…|\.\.\.)?\s*The post\b[\s\S]*?\bappeared first on\b.*$/i, '')
        .replace(/\s*The post\b[\s\S]*$/i, '')
        .replace(/\s*\[\+\d+\s*chars\]\s*$/i, '')
        .replace(/ONLY AVAILABLE IN PAID PLANS/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
    return text;
}

function toAsciiDigits(str = '') {
    // Convert Devanagari, Telugu, Kannada, Tamil, Malayalam digits to ASCII so numerical accuracy checks work across scripts
    return String(str).replace(/[\u0966-\u096F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g, ch => {
        const cp = ch.charCodeAt(0);
        if (cp >= 0x0966 && cp <= 0x096F) return String(cp - 0x0966);
        if (cp >= 0x0BE6 && cp <= 0x0BEF) return String(cp - 0x0BE6);
        if (cp >= 0x0C66 && cp <= 0x0C6F) return String(cp - 0x0C66);
        if (cp >= 0x0CE6 && cp <= 0x0CEF) return String(cp - 0x0CE6);
        if (cp >= 0x0D66 && cp <= 0x0D6F) return String(cp - 0x0D66);
        return ch;
    });
}

function extractNormalizedNumbers(text = '') {
    const ascii = toAsciiDigits(text);
    const matches = ascii.match(/\d+(?:,\d{2,3})*(?:\.\d+)?/g) || [];
    return matches.map(m => m.replace(/,/g, ''));
}

function buildArticleIdentity(article) {
    const canonicalUrl = String(article?.url || '').split('?')[0].toLowerCase().trim().replace(/\/+$/, '');
    const cleanTitle = cleanNewsText(article?.originalTitle || article?.title || '');
    const cleanDesc = cleanNewsText(article?.originalDescription || article?.description || '');
    const cleanContent = cleanNewsText(article?.originalContent || article?.content || '');
    const articleId = crypto
        .createHash('sha1')
        .update(canonicalUrl || cleanTitle)
        .digest('hex')
        .slice(0, 16);
    const contentHash = crypto
        .createHash('sha1')
        .update(`${cleanTitle}\n${cleanDesc}\n${cleanContent}`)
        .digest('hex')
        .slice(0, 16);
    return { articleId, contentHash, cleanTitle, cleanDesc, cleanContent };
}

function getCategoryLabel(category, lang = 'en') {
    const safeLang = CATEGORY_LABELS_LOCALIZED[lang] ? lang : 'en';
    return CATEGORY_LABELS_LOCALIZED[safeLang][category] || CATEGORY_LABELS_LOCALIZED[safeLang].crops;
}

function validateTranslatedField(sourceText, translatedText, targetLang, fieldKind = 'description') {
    const spec = TRANSLATION_LANG_SPECS[targetLang];
    if (!spec) return { valid: false, reason: 'unsupported_language' };

    const src = cleanNewsText(sourceText);
    const out = cleanNewsText(translatedText);
    if (!out) return { valid: false, reason: 'empty_output' };

    const normSrc = src.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const normOut = out.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    if (normSrc && normSrc === normOut) {
        return { valid: false, reason: 'identical_to_source' };
    }

    // Reject foreign scripts, other Indic scripts, and Latin-extended diacritics (e.g., "déficit")
    if (spec.forbid.test(out)) {
        return { valid: false, reason: 'forbidden_foreign_script' };
    }

    // Reject Latin letters glued directly onto Indic characters (e.g., "కissan", "మonsoon", "క్రైస్is", "ilmoರೆಯಲ್ಪಟ್ಟವು")
    if (/[A-Za-z][\u0900-\u0DFF]|[\u0900-\u0DFF][A-Za-z]/.test(out)) {
        return { valid: false, reason: 'glued_mixed_script_token' };
    }

    const targetMatches = out.match(spec.regex) || [];
    const targetChars = targetMatches.length;
    const minTargetChars = fieldKind === 'title' ? 4 : (src.length >= 25 ? 8 : 4);
    if (targetChars < minTargetChars) {
        return { valid: false, reason: 'insufficient_target_script' };
    }

    // Analyze remaining Latin words outside allowlisted agri/institutional acronyms
    const rawLatinWords = out.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) || [];
    const nonAllowlistedWords = [];
    for (const w of rawLatinWords) {
        const upper = w.toUpperCase();
        if (ALLOWED_LATIN_TOKENS.has(upper)) continue;
        // Allow short numeric-unit-like suffixes or single-letter initials if <= 2 chars? Wait: flag single foreign letters too if many
        nonAllowlistedWords.push(w);
    }

    for (const w of nonAllowlistedWords) {
        if (UNTRANSLATED_ENGLISH_FRAGMENTS.has(w.toLowerCase())) {
            return { valid: false, reason: `untranslated_english_fragment:${w.toLowerCase()}` };
        }
    }

    if (/[^\x00-\x7F]\s+(?![ABCDEKNP](?:\s|$))[A-Za-z]\s+[^\x00-\x7F]/.test(out)) {
        return { valid: false, reason: 'stray_single_latin_token' };
    }

    const remainingLatinChars = nonAllowlistedWords.reduce((sum, w) => sum + w.length, 0);
    const totalScriptChars = targetChars + remainingLatinChars;
    const latinRatio = totalScriptChars > 0 ? (remainingLatinChars / totalScriptChars) : 0;
    const maxLatinRatio = fieldKind === 'title' ? 0.14 : 0.12;
    if (latinRatio > maxLatinRatio || nonAllowlistedWords.filter(w => w.length >= 3).length > 2) {
        return { valid: false, reason: `excessive_latin_text:${latinRatio.toFixed(2)}` };
    }

    // Reject known corrupted LLM stems / calques in Kannada
    if (targetLang === 'kn' && KANNADA_CORRUPT_STEMS_REGEX.test(out)) {
        return { valid: false, reason: 'kannada_corrupt_or_calque_stem' };
    }

    // Preserve significant numeric figures (years, percentages, counts, rupee values, hectares)
    const srcNums = extractNormalizedNumbers(src);
    if (srcNums.length > 0) {
        const outNumSet = new Set(extractNormalizedNumbers(out));
        for (const n of srcNums) {
            // Allow single-digit ordinal/noise differences only if trivial, enforce exact preservation for numbers >= 2 chars or all distinct numbers <= 5 items
            if (n.length >= 2 && !outNumSet.has(n)) {
                return { valid: false, reason: `missing_or_altered_number:${n}` };
            }
        }
    }

    return { valid: true, reason: null };
}

function validateTranslatedArticlePayload(sourceIdentity, candidate, targetLang) {
    if (!candidate || typeof candidate !== 'object') {
        return { valid: false, reason: 'missing_candidate' };
    }

    const titleCheck = validateTranslatedField(sourceIdentity.cleanTitle, candidate.t, targetLang, 'title');
    if (!titleCheck.valid) {
        return { valid: false, reason: `title:${titleCheck.reason}` };
    }

    let finalDesc = cleanNewsText(candidate.d || '');
    const srcDesc = sourceIdentity.cleanDesc;
    const descDiffersFromTitle = Boolean(srcDesc) &&
        srcDesc.toLowerCase().replace(/\s+/g, ' ') !== sourceIdentity.cleanTitle.toLowerCase().replace(/\s+/g, ' ');

    if (descDiffersFromTitle) {
        const descCheck = validateTranslatedField(srcDesc, finalDesc, targetLang, 'description');
        if (!descCheck.valid) {
            return { valid: false, reason: `desc:${descCheck.reason}` };
        }
    } else if (finalDesc) {
        const descCheck = validateTranslatedField(sourceIdentity.cleanTitle, finalDesc, targetLang, 'description');
        if (!descCheck.valid) {
            finalDesc = cleanNewsText(candidate.t);
        }
    } else {
        finalDesc = cleanNewsText(candidate.t);
    }

    let finalContent = null;
    if (sourceIdentity.cleanContent && sourceIdentity.cleanContent.length > srcDesc.length + 30) {
        const contentCheck = validateTranslatedField(sourceIdentity.cleanContent, candidate.c || '', targetLang, 'content');
        if (!contentCheck.valid) {
            return { valid: false, reason: `content:${contentCheck.reason}` };
        }
        finalContent = cleanNewsText(candidate.c);
    }

    return {
        valid: true,
        reason: null,
        translatedTitle: cleanNewsText(candidate.t),
        translatedDescription: finalDesc,
        translatedContent: finalContent
    };
}

async function readValidCachedTranslation(cacheKey, identity, targetLang) {
    const mem = memTranslationCache.get(cacheKey);
    if (mem && (Date.now() - mem.cachedAtMs < TRANSLATION_CACHE_TTL_MS)) {
        if (mem.version === TRANSLATION_CACHE_VERSION && mem.contentHash === identity.contentHash) {
            const check = validateTranslatedArticlePayload(identity, {
                t: mem.translatedTitle,
                d: mem.translatedDescription,
                c: mem.translatedContent
            }, targetLang);
            if (check.valid) return mem;
        }
        memTranslationCache.delete(cacheKey);
    }

    try {
        const dbRes = await query(
            'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW() LIMIT 1',
            [cacheKey]
        );
        const row = dbRes.rows[0]?.payload;
        if (row && row.version === TRANSLATION_CACHE_VERSION && row.contentHash === identity.contentHash) {
            const check = validateTranslatedArticlePayload(identity, {
                t: row.translatedTitle,
                d: row.translatedDescription,
                c: row.translatedContent
            }, targetLang);
            if (check.valid) {
                memTranslationCache.set(cacheKey, { ...row, cachedAtMs: Date.now() });
                return row;
            }
        }
    } catch (_) {}
    return null;
}

async function writeValidCachedTranslation(cacheKey, record) {
    memTranslationCache.set(cacheKey, { ...record, cachedAtMs: Date.now() });
    try {
        await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + ($3)::interval)
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [cacheKey, JSON.stringify(record), TRANSLATION_CACHE_DB_INTERVAL]
        );
    } catch (_) {}
}

async function translatePendingBatch(pendingEntries, targetLang, options = {}) {
    const resolved = new Map();
    const failures = new Map();
    const langSpec = TRANSLATION_LANG_SPECS[targetLang];

    if (!langSpec || pendingEntries.length === 0) {
        return { resolved, failures };
    }

    // Load persisted provider cooldowns on serverless cold starts before making upstream requests
    await syncProviderCooldownsFromDb();

    const { active: activeProviders, skipped: skippedProviders } = resolveActiveProviderChain();
    if (activeProviders.length === 0) {
        const skipDetail = skippedProviders.length > 0
            ? `translation_api_unconfigured:${skippedProviders.map(s => s.id).join(',')}`
            : 'translation_api_unconfigured';
        for (const e of pendingEntries) failures.set(e.idx, skipDetail);
        return { resolved, failures };
    }

    const maxWallMs = Number(options.maxWallMs) > 0 ? Number(options.maxWallMs) : MAX_TRANSLATION_WALL_MS;
    const perCallTimeoutMs = Number(options.perCallTimeoutMs) > 0 ? Number(options.perCallTimeoutMs) : PER_CALL_TIMEOUT_MS;
    const wallDeadlineMs = Date.now() + maxWallMs;

    try {
        for (let i = 0; i < pendingEntries.length; i += TRANSLATION_BATCH_SIZE) {
            if (Date.now() > wallDeadlineMs) {
                for (const rest of pendingEntries.slice(i)) {
                    failures.set(rest.idx, 'translation_wall_timeout');
                }
                break;
            }
            if (activeProviders.every(p => isProviderCoolingDown(p.id))) {
                const firstCooling = activeProviders.find(p => isProviderCoolingDown(p.id)) || activeProviders[0];
                for (const rest of pendingEntries.slice(i)) {
                    failures.set(rest.idx, `rate_limited_cooldown:${firstCooling.id}`);
                }
                break;
            }
            if (i > 0) await new Promise(r => setTimeout(r, 120));
            let remainingForChunk = pendingEntries.slice(i, i + TRANSLATION_BATCH_SIZE);

            for (const provider of activeProviders) {
                if (remainingForChunk.length === 0) break;
                if (isProviderCoolingDown(provider.id)) {
                    for (const rem of remainingForChunk) {
                        if (!failures.has(rem.idx)) failures.set(rem.idx, `rate_limited_cooldown:${provider.id}`);
                    }
                    continue;
                }
                if (Date.now() > wallDeadlineMs) {
                    for (const rem of remainingForChunk) failures.set(rem.idx, 'translation_wall_timeout');
                    break;
                }

                const { successes, failureReasons } = await provider.translateChunk(
                    remainingForChunk,
                    targetLang,
                    langSpec,
                    {
                        perCallTimeoutMs,
                        wallDeadlineMs,
                        validateCandidate: (entry, cand) => validateTranslatedArticlePayload(entry.identity, cand, targetLang)
                    }
                );

                const nextRemaining = [];
                for (const entry of remainingForChunk) {
                    const win = successes.get(entry.idx);
                    if (win) {
                        const record = {
                            version: TRANSLATION_CACHE_VERSION,
                            articleId: entry.identity.articleId,
                            contentHash: entry.identity.contentHash,
                            lang: targetLang,
                            originalLanguage: entry.article.language || 'en',
                            originalTitle: entry.identity.cleanTitle,
                            originalDescription: entry.identity.cleanDesc || entry.identity.cleanTitle,
                            originalContent: entry.identity.cleanContent || null,
                            translatedTitle: win.translatedTitle,
                            translatedDescription: win.translatedDescription,
                            translatedContent: win.translatedContent,
                            translationStatus: 'translated',
                            translationProvider: win.provider,
                            translationModel: win.model,
                            translatedAt: new Date().toISOString()
                        };
                        resolved.set(entry.idx, record);
                        failures.delete(entry.idx);
                    } else {
                        failures.set(entry.idx, failureReasons.get(entry.idx) || `provider_failed:${provider.id}`);
                        nextRemaining.push(entry);
                    }
                }
                remainingForChunk = nextRemaining;
            }
        }
    } finally {
        await flushProviderCooldownsToDb();
    }

    return { resolved, failures };
}

function getContentAvailability(cleanTitle, cleanDesc, cleanContent) {
    if (cleanContent && cleanContent.length > (cleanDesc || '').length + 30) return 'full_article';
    if (cleanDesc && cleanDesc.toLowerCase().replace(/\s+/g, ' ') !== cleanTitle.toLowerCase().replace(/\s+/g, ' ')) {
        return 'summary_only';
    }
    return 'headline_only';
}

function annotateNativeArticle(article, lang = 'en') {
    const cleanTitle = cleanNewsText(article.title || '');
    const cleanDesc = cleanNewsText(article.description || cleanTitle);
    const rawContent = article.content && !String(article.content).includes('ONLY AVAILABLE IN')
        ? cleanNewsText(article.content)
        : '';
    const hasFullContent = Boolean(rawContent && rawContent.length > cleanDesc.length + 30);

    return {
        ...article,
        title: cleanTitle,
        description: cleanDesc || cleanTitle,
        content: hasFullContent ? rawContent : null,
        originalLanguage: article.language || lang,
        originalTitle: cleanTitle,
        originalDescription: cleanDesc || cleanTitle,
        originalContent: hasFullContent ? rawContent : null,
        translatedTitle: null,
        translatedDescription: null,
        translatedContent: null,
        categoryLabel: getCategoryLabel(article.category, lang),
        contentAvailability: getContentAvailability(cleanTitle, cleanDesc, rawContent),
        translationStatus: 'native',
        translationProvider: 'native_feed',
        translationModel: null,
        translatedAt: null,
        translationCacheVersion: TRANSLATION_CACHE_VERSION
    };
}

async function translateArticlesWithMetadata(articles, targetLang, options = {}) {
    const spec = TRANSLATION_LANG_SPECS[targetLang];
    if (!spec || !Array.isArray(articles) || articles.length === 0) {
        return {
            translatedArticles: [],
            failedItems: [],
            translatedCount: 0,
            unavailableCount: 0
        };
    }

    const maxItems = Number(options.maxItems) > 0 ? Math.min(Number(options.maxItems), MAX_TRANSLATE_ITEMS_PER_POOL) : MAX_TRANSLATE_ITEMS_PER_POOL;
    const candidates = articles.slice(0, maxItems);
    const pendingEntries = [];
    const resultsByIdx = new Map();
    const failedItems = [];

    // Prepare identities and resolve native or cached translations with bounded concurrency (avoids serial DB N+1 latency)
    const prepared = candidates.map((article, idx) => {
        const identity = buildArticleIdentity(article);
        const cacheKey = `news_tr_${TRANSLATION_CACHE_VERSION}_${targetLang}_${identity.articleId}`;
        const titleTargetChars = (identity.cleanTitle.match(spec.regex) || []).length;
        const isNativeTarget = titleTargetChars >= 4 && !spec.forbid.test(identity.cleanTitle) && !/[A-Za-z][\u0900-\u0DFF]/.test(identity.cleanTitle);
        return { idx, article, identity, cacheKey, isNativeTarget };
    });

    const cachedResults = new Array(prepared.length).fill(null);
    const CACHE_LOOKUP_CONCURRENCY = 5;
    let lookupCursor = 0;
    await Promise.all(
        Array.from({ length: Math.min(CACHE_LOOKUP_CONCURRENCY, prepared.length) }, async () => {
            while (lookupCursor < prepared.length) {
                const pos = lookupCursor++;
                const item = prepared[pos];
                if (!item.isNativeTarget) {
                    cachedResults[pos] = await readValidCachedTranslation(item.cacheKey, item.identity, targetLang);
                }
            }
        })
    );

    for (let pos = 0; pos < prepared.length; pos++) {
        const { idx, article, identity, cacheKey, isNativeTarget } = prepared[pos];
        if (isNativeTarget) {
            resultsByIdx.set(idx, annotateNativeArticle(article, targetLang));
            continue;
        }

        const cached = cachedResults[pos];
        if (cached) {
            resultsByIdx.set(idx, {
                ...article,
                title: cached.translatedTitle,
                description: cached.translatedDescription,
                content: cached.translatedContent || null,
                language: targetLang,
                originalLanguage: cached.originalLanguage,
                originalTitle: cached.originalTitle,
                originalDescription: cached.originalDescription,
                originalContent: cached.originalContent || null,
                translatedTitle: cached.translatedTitle,
                translatedDescription: cached.translatedDescription,
                translatedContent: cached.translatedContent || null,
                categoryLabel: getCategoryLabel(article.category, targetLang),
                contentAvailability: getContentAvailability(identity.cleanTitle, identity.cleanDesc, identity.cleanContent),
                translationStatus: 'translated',
                translationProvider: cached.translationProvider,
                translationModel: cached.translationModel,
                translatedAt: cached.translatedAt,
                translationCacheVersion: TRANSLATION_CACHE_VERSION
            });
            continue;
        }

        // Prevent repeated burst calls for an article that failed very recently (never saved to DB cache!)
        const backoffUntil = failedArticleBackoff.get(cacheKey);
        if (backoffUntil && Date.now() < backoffUntil) {
            failedItems.push({ url: article.url, reason: 'recent_translation_backoff' });
            continue;
        }

        pendingEntries.push({ idx, article, identity, cacheKey });
    }

    if (pendingEntries.length > 0) {
        const batchLockKey = `${targetLang}:${pendingEntries.map(e => `${e.identity.articleId}:${e.identity.contentHash}`).join(',')}`;
        let work = inFlightTranslations.get(batchLockKey);
        if (!work) {
            work = translatePendingBatch(pendingEntries, targetLang, options).finally(() => {
                inFlightTranslations.delete(batchLockKey);
            });
            inFlightTranslations.set(batchLockKey, work);
        }

        const { resolved, failures } = await work;

        for (const entry of pendingEntries) {
            const rec = resolved.get(entry.idx);
            if (rec) {
                failedArticleBackoff.delete(entry.cacheKey);
                await writeValidCachedTranslation(entry.cacheKey, rec);
                resultsByIdx.set(entry.idx, {
                    ...entry.article,
                    title: rec.translatedTitle,
                    description: rec.translatedDescription,
                    content: rec.translatedContent || null,
                    language: targetLang,
                    originalLanguage: rec.originalLanguage,
                    originalTitle: rec.originalTitle,
                    originalDescription: rec.originalDescription,
                    originalContent: rec.originalContent || null,
                    translatedTitle: rec.translatedTitle,
                    translatedDescription: rec.translatedDescription,
                    translatedContent: rec.translatedContent || null,
                    categoryLabel: getCategoryLabel(entry.article.category, targetLang),
                    contentAvailability: getContentAvailability(entry.identity.cleanTitle, entry.identity.cleanDesc, entry.identity.cleanContent),
                    translationStatus: 'translated',
                    translationProvider: rec.translationProvider,
                    translationModel: rec.translationModel,
                    translatedAt: rec.translatedAt,
                    translationCacheVersion: TRANSLATION_CACHE_VERSION
                });
            } else {
                failedArticleBackoff.set(entry.cacheKey, Date.now() + FAILED_ARTICLE_BACKOFF_MS);
                failedItems.push({
                    url: entry.article.url,
                    reason: failures.get(entry.idx) || 'translation_unavailable'
                });
            }
        }
    }

    const translatedArticles = [];
    for (let idx = 0; idx < candidates.length; idx++) {
        if (resultsByIdx.has(idx)) {
            translatedArticles.push(resultsByIdx.get(idx));
        }
    }

    return {
        translatedArticles,
        failedItems,
        translatedCount: translatedArticles.filter(a => a.translationStatus === 'translated').length,
        unavailableCount: failedItems.length
    };
}

function getTranslationUnavailableNotice(lang = 'en', type = 'partial') {
    const group = TRANSLATION_UNAVAILABLE_MESSAGES[type] || TRANSLATION_UNAVAILABLE_MESSAGES.partial;
    return group[lang] || group.en;
}

function _clearTranslationStateForTests() {
    memTranslationCache.clear();
    failedArticleBackoff.clear();
    inFlightTranslations.clear();
}

module.exports = {
    TRANSLATION_CACHE_VERSION,
    TRANSLATION_CACHE_TTL_MS,
    TRANSLATION_CACHE_DB_INTERVAL,
    TRANSLATION_BATCH_SIZE,
    TRANSLATION_LANG_SPECS,
    getConfiguredOpenRouterModels,
    getProviderDiagnostics,
    cleanNewsText,
    toAsciiDigits,
    validateTranslatedField,
    validateTranslatedArticlePayload,
    annotateNativeArticle,
    translateArticlesWithMetadata,
    getCategoryLabel,
    getTranslationUnavailableNotice,
    _clearTranslationStateForTests
};
