const axios = require('axios');
const { query } = require('../config/db');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_AZURE_ENDPOINT = 'https://api.cognitive.microsofttranslator.com';
const GOOGLE_TRANSLATE_V2_URL = 'https://translation.googleapis.com/language/translate/v2';

const DEFAULT_OPENROUTER_MODELS = [
    'google/gemma-4-31b-it:free',
    'google/gemma-4-26b-a4b-it:free',
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free'
];

const DEFAULT_PER_CALL_TIMEOUT_MS = 15000;
const RATE_LIMIT_COOLDOWN_MS = 45 * 1000;
const TRANSIENT_OVERLOAD_COOLDOWN_MS = 4 * 1000;
const TIMEOUT_COOLDOWN_MS = 8 * 1000;
const AUTH_ERROR_COOLDOWN_MS = 10 * 60 * 1000;
const NETWORK_ERROR_COOLDOWN_MS = 15 * 1000;

// In-memory provider and model health/cooldown state (synced to PostgreSQL seasonal_cache)
const cooldownUntilMap = new Map();
const lastFailureReasonMap = new Map();
const PROVIDER_HEALTH_CACHE_KEY = 'news_translation_provider_health_v1';
const PROVIDER_HEALTH_DB_SYNC_TTL_MS = 10 * 1000;
let lastDbHealthSyncAt = 0;
let pendingHealthPersistPromise = null;

function pruneExpiredCooldowns(nowMs = Date.now()) {
    for (const [k, until] of cooldownUntilMap.entries()) {
        if (!until || nowMs >= Number(until)) {
            cooldownUntilMap.delete(k);
            lastFailureReasonMap.delete(k);
        }
    }
}

function serializeCooldownState(nowMs = Date.now()) {
    pruneExpiredCooldowns(nowMs);
    const entries = {};
    let maxUntilMs = 0;
    for (const [k, until] of cooldownUntilMap.entries()) {
        const untilNum = Number(until);
        if (untilNum > nowMs) {
            entries[k] = {
                until: untilNum,
                reason: lastFailureReasonMap.get(k) || null
            };
            if (untilNum > maxUntilMs) maxUntilMs = untilNum;
        }
    }
    return { entries, maxUntilMs };
}

function schedulePersistProviderHealthState() {
    const nowMs = Date.now();
    const { entries, maxUntilMs } = serializeCooldownState(nowMs);
    const ttlSeconds = Math.max(60, Math.min(Math.ceil((maxUntilMs - nowMs) / 1000) + 30, 86400));
    const payload = { version: 1, updatedAt: new Date(nowMs).toISOString(), cooldowns: entries };

    pendingHealthPersistPromise = (async () => {
        try {
            if (Object.keys(entries).length === 0) {
                await query('DELETE FROM seasonal_cache WHERE key = $1', [PROVIDER_HEALTH_CACHE_KEY]);
            } else {
                await query(
                    `INSERT INTO seasonal_cache (key, payload, expires_at)
                     VALUES ($1, $2::jsonb, NOW() + ($3 || ' seconds')::interval)
                     ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                    [PROVIDER_HEALTH_CACHE_KEY, JSON.stringify(payload), String(ttlSeconds)]
                );
            }
        } catch (_) {
            // Best-effort persistence when DB is unavailable in unit tests
        }
    })();
    return pendingHealthPersistPromise;
}

async function flushProviderCooldownsToDb() {
    if (pendingHealthPersistPromise) {
        try { await pendingHealthPersistPromise; } catch (_) {}
    }
}

async function syncProviderCooldownsFromDb({ force = false } = {}) {
    const nowMs = Date.now();
    if (!force && (nowMs - lastDbHealthSyncAt < PROVIDER_HEALTH_DB_SYNC_TTL_MS)) {
        return;
    }
    lastDbHealthSyncAt = nowMs;
    try {
        const res = await query(
            'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW() LIMIT 1',
            [PROVIDER_HEALTH_CACHE_KEY]
        );
        const cooldowns = res.rows[0]?.payload?.cooldowns;
        if (!cooldowns || typeof cooldowns !== 'object') return;
        for (const [k, info] of Object.entries(cooldowns)) {
            const untilNum = Number(info?.until || 0);
            if (untilNum > nowMs) {
                const cur = cooldownUntilMap.get(k) || 0;
                if (untilNum > cur) {
                    cooldownUntilMap.set(k, untilNum);
                }
                if (info?.reason && !lastFailureReasonMap.has(k)) {
                    lastFailureReasonMap.set(k, String(info.reason));
                }
            }
        }
    } catch (_) {}
}

function _resetProviderCooldownsForTests({ clearMemoryOnly = false } = {}) {
    cooldownUntilMap.clear();
    lastFailureReasonMap.clear();
    lastDbHealthSyncAt = clearMemoryOnly ? 0 : Date.now();
}

function redactSecrets(text = '') {
    return String(text || '')
        .replace(/(key|api_key|apikey|token|authorization)=([^&\s]+)/gi, '$1=[REDACTED]')
        .replace(/sk-or-v1-[a-zA-Z0-9_-]+/g, '[REDACTED]')
        .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]');
}

function getCooldownKey(providerId, modelId = '') {
    return modelId ? `${providerId}:${modelId}` : providerId;
}

function isCoolingDown(providerId, modelId = '') {
    const key = getCooldownKey(providerId, modelId);
    const until = cooldownUntilMap.get(key);
    if (!until) return false;
    if (Date.now() >= until) {
        cooldownUntilMap.delete(key);
        return false;
    }
    return true;
}

function recordProviderFailure(providerId, modelId, status, headers = {}, detail = '') {
    const key = getCooldownKey(providerId, modelId);
    let ms = NETWORK_ERROR_COOLDOWN_MS;
    if (status === 401 || status === 403 || status === 404) {
        ms = AUTH_ERROR_COOLDOWN_MS;
    } else if (!status && /abort|cancel|timeout|econnaborted|err_canceled/i.test(String(detail || ''))) {
        ms = TIMEOUT_COOLDOWN_MS;
    } else if (status === 502 || status === 503 || status === 504) {
        const retryAfterSec = Number(headers?.['retry-after']);
        ms = (Number.isFinite(retryAfterSec) && retryAfterSec > 0)
            ? Math.min(Math.max(retryAfterSec * 1000, 10000), 120000)
            : TRANSIENT_OVERLOAD_COOLDOWN_MS;
    } else if (status === 429) {
        const retryAfterSec = Number(headers?.['retry-after']);
        const rateResetMs = Number(headers?.['x-ratelimit-reset']);
        if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
            ms = Math.min(Math.max(retryAfterSec * 1000, 15000), 180000);
        } else if (Number.isFinite(rateResetMs) && rateResetMs > Date.now()) {
            // Daily-cap exhaustion: pause up to 10 minutes before rechecking to prevent quota thrash
            ms = Math.min(rateResetMs - Date.now(), 10 * 60 * 1000);
        } else {
            ms = RATE_LIMIT_COOLDOWN_MS;
        }
    }
    cooldownUntilMap.set(key, Date.now() + ms);
    const reason = status ? `http_${status}${detail ? `:${redactSecrets(detail).slice(0, 60)}` : ''}` : redactSecrets(detail || 'network_error').slice(0, 80);
    lastFailureReasonMap.set(key, reason);
    schedulePersistProviderHealthState();
}

function clearProviderFailure(providerId, modelId = '') {
    const key = getCooldownKey(providerId, modelId);
    const hadState = cooldownUntilMap.has(key) || lastFailureReasonMap.has(key);
    cooldownUntilMap.delete(key);
    lastFailureReasonMap.delete(key);
    if (hadState) {
        schedulePersistProviderHealthState();
    }
}

function getConfiguredOpenRouterModels() {
    const raw = String(process.env.NEWS_OPENROUTER_MODELS || '').trim();
    if (!raw) return [...DEFAULT_OPENROUTER_MODELS];
    const list = raw.split(',').map(s => s.trim()).filter(Boolean);
    return list.length > 0 ? list : [...DEFAULT_OPENROUTER_MODELS];
}

function buildLanguageGuidance(targetLang, targetLangName) {
    if (targetLang === 'kn') {
        return [
            `Translate each Indian agriculture news JSON object completely into pure, grammatically natural ${targetLangName} script ONLY.`,
            'Strict Kannada Grammar & Vocabulary Rules:',
            '- Use standard grammatical case endings and natural SOV word order (e.g., use "ಜನವರಿಯಿಂದ" NOT "ಜನವರಿರಿಂದ", use "ತಿಂಗಳಲ್ಲಿ" NOT "ತಿಂಗಳಲ್ಲ").',
            '- Use authentic Kannada agricultural terms: "ಮುಂಗಾರು" (monsoon), "ಬರಗಾಲ" (drought, NOT "ಬರಗಾಯ"), "ಮಳೆ ಕೊರತೆ" (rainfall deficit), "ಬೆಳೆ ವಿಮೆ" (crop insurance), "ಕನಿಷ್ಠ ಬೆಂಬಲ ಬೆಲೆ" (MSP), "ನೀರಾವರಿ" (irrigation), "ಮಣ್ಣಿನ ಆರೋಗ್ಯ" (soil health), "ಆತ್ಮಹತ್ಯೆ" (suicide).',
            '- Do NOT produce literal word-by-word English calques (e.g., avoid "ಪ್ರಚೋದಿಸಿದ ಮೊದಲು" or distorted stems). Rephrase cleanly into natural Kannada news prose.'
        ];
    }
    if (targetLang === 'te') {
        return [
            `Translate each Indian agriculture news JSON object completely into pure, grammatically natural ${targetLangName} script ONLY.`,
            'Strict Telugu Grammar & Vocabulary Rules:',
            '- Use authentic Telugu agricultural terms: "రుతుపవనాలు" (monsoon), "వర్షాభావం" (rainfall deficit), "కరువు" (drought), "పంటల బీమా" (crop insurance), "కనీస మద్దతు ధర" (MSP), "నీటిపారుదల" (irrigation), "నేల ఆరోగ్యం" (soil health).',
            '- Never mix Romanized Hindi or English words into Telugu sentences.'
        ];
    }
    if (targetLang === 'hi') {
        return [
            `Translate each Indian agriculture news JSON object completely into pure, grammatically natural ${targetLangName} script ONLY.`,
            'Strict Hindi Grammar & Vocabulary Rules:',
            '- Use authentic Hindi agricultural terms: "मानसून" (monsoon), "वर्षा की कमी" (rainfall deficit), "सूखा" (drought), "फसल बीमा" (crop insurance), "न्यूनतम समर्थन मूल्य" (MSP), "सिंचाई" (irrigation), "मृदा स्वास्थ्य" (soil health).',
            '- Never leave English verbs or nouns untranslated (e.g., never leave "triggered", "crisis", or "database" in English).'
        ];
    }
    return [
        `Translate each Indian agriculture news JSON object completely into pure, grammatically natural ${targetLangName} script ONLY.`
    ];
}

function buildOpenRouterPrompt(batchItems, targetLang, targetLangName) {
    const payload = batchItems.map(entry => {
        const obj = {
            id: entry.idx,
            t: entry.identity.cleanTitle,
            d: entry.identity.cleanDesc || entry.identity.cleanTitle
        };
        if (entry.identity.cleanContent && entry.identity.cleanContent.length > obj.d.length + 30) {
            obj.c = entry.identity.cleanContent.slice(0, 3500);
        }
        return obj;
    });

    return [
        ...buildLanguageGuidance(targetLang, targetLangName),
        'General Translation Rules:',
        `1. Write EVERY sentence strictly in ${targetLangName} script. NEVER output words from any other language or script.`,
        '2. Transliterate proper nouns (places, states, crop varieties, institutions) cleanly into target script unless keeping standard uppercase acronyms (ICAR, IMD, MSP, PM-KISAN, PMFBY, KCC, KVK, APMC, NPK).',
        '3. Preserve ALL numbers, decimals, dates, rupee amounts, and percentages accurately.',
        '4. Translate the ENTIRE summary ("d") and full content ("c" if present) without summarizing or truncating.',
        '5. Return ONLY a valid JSON array matching input IDs: [{"id":0,"t":"...","d":"..."}] (include "c" only if "c" was in input).',
        '',
        'Input:',
        JSON.stringify(payload)
    ].join('\n');
}

function parseJsonTranslationArray(rawText) {
    const cleaned = String(rawText || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/```json\s*/gi, '')
        .replace(/```\s*/g, '')
        .trim();

    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start !== -1 && end > start) {
        try {
            const parsed = JSON.parse(cleaned.slice(start, end + 1));
            if (Array.isArray(parsed)) {
                const map = new Map();
                for (const entry of parsed) {
                    if (entry && entry.id !== undefined && entry.id !== null) {
                        map.set(Number(entry.id), {
                            t: typeof entry.t === 'string' ? entry.t : (typeof entry.title === 'string' ? entry.title : ''),
                            d: typeof entry.d === 'string' ? entry.d : (typeof entry.description === 'string' ? entry.description : ''),
                            c: typeof entry.c === 'string' ? entry.c : (typeof entry.content === 'string' ? entry.content : '')
                        });
                    }
                }
                if (map.size > 0) return map;
            }
        } catch (_) {}
    }

    const map = new Map();
    const blockRegex = /\[(\d+)\]\s*\r?\nT:\s*([^\r\n]+)(?:\r?\nD:\s*([^\r\n]+))?(?:\r?\nC:\s*([\s\S]*?))?(?=\r?\n\[\d+\]|$)/gi;
    let m;
    while ((m = blockRegex.exec(cleaned)) !== null) {
        map.set(Number(m[1]), {
            t: String(m[2] || '').trim(),
            d: String(m[3] || '').trim(),
            c: String(m[4] || '').trim()
        });
    }
    return map;
}

const PROVIDER_ADAPTERS = {
    openrouter: {
        id: 'openrouter',
        displayName: 'OpenRouter Free LLM',
        isConfigured() {
            return Boolean(String(process.env.OPENROUTER_API_KEY || '').trim());
        },
        async translateChunk(entries, targetLang, langSpec, context) {
            const models = getConfiguredOpenRouterModels();
            const remaining = [...entries];
            const successes = new Map();
            const failureReasons = new Map();

            for (const model of models) {
                if (remaining.length === 0) break;
                if (Date.now() > context.wallDeadlineMs) {
                    for (const rem of remaining) failureReasons.set(rem.idx, 'translation_wall_timeout');
                    break;
                }
                if (isCoolingDown('openrouter', model)) {
                    for (const rem of remaining) failureReasons.set(rem.idx, `rate_limited_cooldown:openrouter:${model}`);
                    continue;
                }

                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS);
                try {
                    const prompt = buildOpenRouterPrompt(remaining, targetLang, langSpec.name);
                    const resp = await axios.post(OPENROUTER_URL, {
                        model,
                        messages: [{ role: 'user', content: prompt }],
                        max_tokens: 3200,
                        temperature: 0.1,
                        reasoning: { max_tokens: 0 }
                    }, {
                        headers: {
                            Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
                            'Content-Type': 'application/json',
                            'HTTP-Referer': 'https://krishi-vaanii.vercel.app',
                            'X-Title': 'Krishi Vaani'
                        },
                        timeout: context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS,
                        signal: controller.signal
                    });
                    clearProviderFailure('openrouter', model);
                    const rawText = resp.data?.choices?.[0]?.message?.content || '';
                    const actualModel = resp.data?.model || model;
                    const candidateMap = parseJsonTranslationArray(rawText);

                    const nextRemaining = [];
                    for (const entry of remaining) {
                        const cand = candidateMap.get(entry.idx);
                        const validation = context.validateCandidate(entry, cand);
                        if (validation.valid) {
                            successes.set(entry.idx, {
                                provider: 'openrouter',
                                model: actualModel,
                                ...validation
                            });
                            failureReasons.delete(entry.idx);
                        } else {
                            failureReasons.set(entry.idx, `validation_failed:openrouter:${actualModel}:${validation.reason}`);
                            nextRemaining.push(entry);
                        }
                    }
                    remaining.splice(0, remaining.length, ...nextRemaining);
                } catch (err) {
                    const status = err.response?.status || 0;
                    const limitSource = String(err.response?.data?.error?.metadata?.limit_source || '');
                    const errMsg = String(err.response?.data?.error?.message || '');
                    const detail = limitSource || errMsg || err.message;
                    const mergedHeaders = {
                        ...(err.response?.headers || {}),
                        ...(err.response?.data?.error?.metadata?.headers || {})
                    };
                    const lowerHeaders = {};
                    for (const [hk, hv] of Object.entries(mergedHeaders)) {
                        lowerHeaders[String(hk).toLowerCase()] = hv;
                    }
                    recordProviderFailure('openrouter', model, status, lowerHeaders, detail);
                    const isDailyPoolExhausted = status === 429 && (
                        limitSource === 'openrouter_free_tier_daily' ||
                        /free-models-per-day/i.test(errMsg)
                    );
                    if (isDailyPoolExhausted) {
                        for (const freeModel of models) {
                            if (String(freeModel).endsWith(':free') || freeModel === 'openrouter/free') {
                                recordProviderFailure('openrouter', freeModel, 429, lowerHeaders, 'openrouter_free_tier_daily');
                            }
                        }
                    }
                    const reason = status ? `http_${status}:openrouter:${model}` : `network_error:openrouter:${model}`;
                    for (const rem of remaining) failureReasons.set(rem.idx, reason);
                    console.warn(`[Agri-News] Translation provider openrouter (${model}, ${targetLang}) failed:`, status || redactSecrets(err.message));
                    if (isDailyPoolExhausted) break;
                } finally {
                    clearTimeout(timer);
                }
            }
            return { successes, failureReasons };
        }
    },

    gemini: {
        id: 'gemini',
        displayName: 'Google Gemini API',
        isConfigured() {
            return Boolean(String(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim());
        },
        async translateChunk(entries, targetLang, langSpec, context) {
            const apiKey = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim();
            const models = getConfiguredGeminiModels();
            const remaining = [...entries];
            const successes = new Map();
            const failureReasons = new Map();

            for (const model of models) {
                if (remaining.length === 0) break;
                if (Date.now() > context.wallDeadlineMs) {
                    for (const rem of remaining) failureReasons.set(rem.idx, 'translation_wall_timeout');
                    break;
                }
                if (isCoolingDown('gemini', model)) {
                    for (const rem of remaining) failureReasons.set(rem.idx, `rate_limited_cooldown:gemini:${model}`);
                    continue;
                }

                let attempt = 0;
                while (attempt < 2) {
                    attempt++;
                    const controller = new AbortController();
                    const timeoutMs = context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS;
                    const timer = setTimeout(() => controller.abort(), timeoutMs);
                    try {
                        const prompt = buildOpenRouterPrompt(remaining, targetLang, langSpec.name);
                        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
                        const isGemma = /^gemma/i.test(model);
                        const genConfig = {
                            temperature: 0.1,
                            maxOutputTokens: 3200
                        };
                        if (!isGemma) {
                            genConfig.responseMimeType = 'application/json';
                        }
                        if (/^gemini-3\.5-flash-lite/i.test(model)) {
                            genConfig.thinkingConfig = { thinkingLevel: 'minimal' };
                        }
                        const resp = await axios.post(url, {
                            contents: [{ role: 'user', parts: [{ text: prompt }] }],
                            generationConfig: genConfig
                        }, {
                            headers: {
                                'Content-Type': 'application/json',
                                'x-goog-api-key': apiKey
                            },
                            timeout: timeoutMs,
                            signal: controller.signal
                        });
                        clearProviderFailure('gemini', model);
                        const parts = resp.data?.candidates?.[0]?.content?.parts || [];
                        const rawText = parts.map(p => (typeof p?.text === 'string' ? p.text : '')).join('\n');
                        const candidateMap = parseJsonTranslationArray(rawText);

                        const nextRemaining = [];
                        for (const entry of remaining) {
                            const cand = candidateMap.get(entry.idx);
                            const validation = context.validateCandidate(entry, cand);
                            if (validation.valid) {
                                successes.set(entry.idx, {
                                    provider: 'gemini',
                                    model,
                                    ...validation
                                });
                                failureReasons.delete(entry.idx);
                            } else {
                                failureReasons.set(entry.idx, `validation_failed:gemini:${model}:${validation.reason}`);
                                nextRemaining.push(entry);
                            }
                        }
                        remaining.splice(0, remaining.length, ...nextRemaining);
                        break;
                    } catch (err) {
                        const status = err.response?.status || 0;
                        if (status === 503 && attempt === 1 && Date.now() + 3000 < context.wallDeadlineMs) {
                            await new Promise(r => setTimeout(r, 700));
                            continue;
                        }
                        recordProviderFailure('gemini', model, status, err.response?.headers, err.message);
                        const reason = status ? `http_${status}:gemini:${model}` : `network_error:gemini:${model}`;
                        for (const rem of remaining) failureReasons.set(rem.idx, reason);
                        console.warn(`[Agri-News] Translation provider gemini (${model}, ${targetLang}) failed:`, status || redactSecrets(err.message));
                        break;
                    } finally {
                        clearTimeout(timer);
                    }
                }
            }
            return { successes, failureReasons };
        }
    },

    azure_translator: {
        id: 'azure_translator',
        displayName: 'Azure AI Translator',
        isConfigured() {
            return Boolean(String(process.env.AZURE_TRANSLATOR_KEY || '').trim());
        },
        async translateChunk(entries, targetLang, _langSpec, context) {
            const successes = new Map();
            const failureReasons = new Map();
            if (isCoolingDown('azure_translator')) {
                for (const e of entries) failureReasons.set(e.idx, 'rate_limited_cooldown:azure_translator');
                return { successes, failureReasons };
            }

            const baseEndpoint = String(process.env.AZURE_TRANSLATOR_ENDPOINT || DEFAULT_AZURE_ENDPOINT).replace(/\/+$/, '');
            const url = `${baseEndpoint}/translate?api-version=3.0&from=en&to=${encodeURIComponent(targetLang)}`;
            const flatInputs = [];
            const itemSlices = [];
            for (const entry of entries) {
                const startIdx = flatInputs.length;
                flatInputs.push({ Text: entry.identity.cleanTitle });
                flatInputs.push({ Text: entry.identity.cleanDesc || entry.identity.cleanTitle });
                let hasContent = false;
                if (entry.identity.cleanContent && entry.identity.cleanContent.length > (entry.identity.cleanDesc || '').length + 30) {
                    flatInputs.push({ Text: entry.identity.cleanContent.slice(0, 3500) });
                    hasContent = true;
                }
                itemSlices.push({ entry, startIdx, hasContent });
            }

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS);
            try {
                const headers = {
                    'Ocp-Apim-Subscription-Key': process.env.AZURE_TRANSLATOR_KEY,
                    'Content-Type': 'application/json'
                };
                if (process.env.AZURE_TRANSLATOR_REGION) {
                    headers['Ocp-Apim-Subscription-Region'] = process.env.AZURE_TRANSLATOR_REGION;
                }
                const resp = await axios.post(url, flatInputs, {
                    headers,
                    timeout: context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS,
                    signal: controller.signal
                });
                clearProviderFailure('azure_translator');
                const rows = Array.isArray(resp.data) ? resp.data : [];
                for (const slice of itemSlices) {
                    const t = rows[slice.startIdx]?.translations?.[0]?.text || '';
                    const d = rows[slice.startIdx + 1]?.translations?.[0]?.text || '';
                    const c = slice.hasContent ? (rows[slice.startIdx + 2]?.translations?.[0]?.text || '') : '';
                    const validation = context.validateCandidate(slice.entry, { t, d, c });
                    if (validation.valid) {
                        successes.set(slice.entry.idx, {
                            provider: 'azure_translator',
                            model: 'azure-translator-v3',
                            ...validation
                        });
                    } else {
                        failureReasons.set(slice.entry.idx, `validation_failed:azure_translator:${validation.reason}`);
                    }
                }
            } catch (err) {
                const status = err.response?.status || 0;
                recordProviderFailure('azure_translator', '', status, err.response?.headers, err.message);
                const reason = status ? `http_${status}:azure_translator` : 'network_error:azure_translator';
                for (const e of entries) failureReasons.set(e.idx, reason);
                console.warn(`[Agri-News] Translation provider azure_translator (${targetLang}) failed:`, status || redactSecrets(err.message));
            } finally {
                clearTimeout(timer);
            }
            return { successes, failureReasons };
        }
    },

    google_translate: {
        id: 'google_translate',
        displayName: 'Google Cloud Translation v2',
        isConfigured() {
            return Boolean(String(process.env.GOOGLE_TRANSLATE_API_KEY || '').trim());
        },
        async translateChunk(entries, targetLang, _langSpec, context) {
            const successes = new Map();
            const failureReasons = new Map();
            if (isCoolingDown('google_translate')) {
                for (const e of entries) failureReasons.set(e.idx, 'rate_limited_cooldown:google_translate');
                return { successes, failureReasons };
            }

            const qTexts = [];
            const itemSlices = [];
            for (const entry of entries) {
                const startIdx = qTexts.length;
                qTexts.push(entry.identity.cleanTitle);
                qTexts.push(entry.identity.cleanDesc || entry.identity.cleanTitle);
                let hasContent = false;
                if (entry.identity.cleanContent && entry.identity.cleanContent.length > (entry.identity.cleanDesc || '').length + 30) {
                    qTexts.push(entry.identity.cleanContent.slice(0, 3500));
                    hasContent = true;
                }
                itemSlices.push({ entry, startIdx, hasContent });
            }

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS);
            try {
                const resp = await axios.post(GOOGLE_TRANSLATE_V2_URL, {
                    q: qTexts,
                    source: 'en',
                    target: targetLang,
                    format: 'text'
                }, {
                    headers: {
                        'X-Goog-Api-Key': process.env.GOOGLE_TRANSLATE_API_KEY,
                        'Content-Type': 'application/json'
                    },
                    timeout: context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS,
                    signal: controller.signal
                });
                clearProviderFailure('google_translate');
                const translations = Array.isArray(resp.data?.data?.translations) ? resp.data.data.translations : [];
                for (const slice of itemSlices) {
                    const t = translations[slice.startIdx]?.translatedText || '';
                    const d = translations[slice.startIdx + 1]?.translatedText || '';
                    const c = slice.hasContent ? (translations[slice.startIdx + 2]?.translatedText || '') : '';
                    const validation = context.validateCandidate(slice.entry, { t, d, c });
                    if (validation.valid) {
                        successes.set(slice.entry.idx, {
                            provider: 'google_translate',
                            model: 'google-cloud-translate-v2',
                            ...validation
                        });
                    } else {
                        failureReasons.set(slice.entry.idx, `validation_failed:google_translate:${validation.reason}`);
                    }
                }
            } catch (err) {
                const status = err.response?.status || 0;
                recordProviderFailure('google_translate', '', status, err.response?.headers, err.message);
                const reason = status ? `http_${status}:google_translate` : 'network_error:google_translate';
                for (const e of entries) failureReasons.set(e.idx, reason);
                console.warn(`[Agri-News] Translation provider google_translate (${targetLang}) failed:`, status || redactSecrets(err.message));
            } finally {
                clearTimeout(timer);
            }
            return { successes, failureReasons };
        }
    },

    libretranslate: {
        id: 'libretranslate',
        displayName: 'LibreTranslate Configured Endpoint',
        isConfigured() {
            const rawUrl = String(process.env.LIBRETRANSLATE_URL || '').trim();
            return Boolean(rawUrl && /^https?:\/\//i.test(rawUrl));
        },
        async translateChunk(entries, targetLang, _langSpec, context) {
            const successes = new Map();
            const failureReasons = new Map();
            if (isCoolingDown('libretranslate')) {
                for (const e of entries) failureReasons.set(e.idx, 'rate_limited_cooldown:libretranslate');
                return { successes, failureReasons };
            }

            const baseUrl = String(process.env.LIBRETRANSLATE_URL || '').trim().replace(/\/+$/, '');
            const apiKey = String(process.env.LIBRETRANSLATE_API_KEY || '').trim();

            const translateOneText = async (q) => {
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS);
                try {
                    const body = { q, source: 'en', target: targetLang, format: 'text' };
                    if (apiKey) body.api_key = apiKey;
                    const resp = await axios.post(`${baseUrl}/translate`, body, {
                        headers: { 'Content-Type': 'application/json' },
                        timeout: context.perCallTimeoutMs || DEFAULT_PER_CALL_TIMEOUT_MS,
                        signal: controller.signal
                    });
                    return resp.data?.translatedText || '';
                } finally {
                    clearTimeout(timer);
                }
            };

            try {
                for (const entry of entries) {
                    if (Date.now() > context.wallDeadlineMs) {
                        failureReasons.set(entry.idx, 'translation_wall_timeout');
                        continue;
                    }
                    const t = await translateOneText(entry.identity.cleanTitle);
                    const srcDesc = entry.identity.cleanDesc || entry.identity.cleanTitle;
                    const d = (srcDesc === entry.identity.cleanTitle) ? t : await translateOneText(srcDesc);
                    const c = (entry.identity.cleanContent && entry.identity.cleanContent.length > srcDesc.length + 30)
                        ? await translateOneText(entry.identity.cleanContent.slice(0, 3500))
                        : '';
                    const validation = context.validateCandidate(entry, { t, d, c });
                    if (validation.valid) {
                        successes.set(entry.idx, {
                            provider: 'libretranslate',
                            model: 'libretranslate',
                            ...validation
                        });
                    } else {
                        failureReasons.set(entry.idx, `validation_failed:libretranslate:${validation.reason}`);
                    }
                }
                clearProviderFailure('libretranslate');
            } catch (err) {
                const status = err.response?.status || 0;
                recordProviderFailure('libretranslate', '', status, err.response?.headers, err.message);
                const reason = status ? `http_${status}:libretranslate` : 'network_error:libretranslate';
                for (const e of entries) {
                    if (!successes.has(e.idx)) failureReasons.set(e.idx, reason);
                }
                console.warn(`[Agri-News] Translation provider libretranslate (${targetLang}) failed:`, status || redactSecrets(err.message));
            }
            return { successes, failureReasons };
        }
    }
};

const DEFAULT_GEMINI_MODELS = [
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest'
];

function getConfiguredGeminiModels() {
    const envModel = String(process.env.GEMINI_TRANSLATION_MODEL || process.env.GEMINI_MODEL || '').trim();
    return [...new Set([envModel, ...DEFAULT_GEMINI_MODELS].filter(Boolean))];
}

function getRequestedProviderOrder() {
    const explicitOrder = String(process.env.NEWS_TRANSLATION_PROVIDERS || '').trim();
    if (explicitOrder) {
        const seen = new Set();
        const ordered = [];
        for (const id of explicitOrder.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)) {
            if (!seen.has(id)) {
                seen.add(id);
                ordered.push(id);
            }
        }
        if (ordered.length > 0) return ordered;
    }
    const primary = String(process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER || 'gemini').trim().toLowerCase();
    const fallbacksRaw = process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS;
    const fallbacks = fallbacksRaw !== undefined
        ? String(fallbacksRaw).split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
        : ['gemini', 'openrouter', 'azure_translator', 'google_translate', 'libretranslate'];
    const seen = new Set();
    const ordered = [];
    for (const id of [primary, ...fallbacks]) {
        if (id && !seen.has(id)) {
            seen.add(id);
            ordered.push(id);
        }
    }
    return ordered;
}

function isProviderCoolingDown(providerId) {
    const adapter = PROVIDER_ADAPTERS[providerId];
    if (!adapter || !adapter.isConfigured()) return true;
    if (providerId === 'openrouter') {
        return getConfiguredOpenRouterModels().every(m => isCoolingDown('openrouter', m));
    }
    if (providerId === 'gemini') {
        return getConfiguredGeminiModels().every(m => isCoolingDown('gemini', m));
    }
    return isCoolingDown(providerId);
}

function resolveActiveProviderChain() {
    const requested = getRequestedProviderOrder();
    const active = [];
    const skipped = [];

    for (const id of requested) {
        const adapter = PROVIDER_ADAPTERS[id];
        if (!adapter) {
            skipped.push({ id, reason: 'provider_unknown' });
            continue;
        }
        if (!adapter.isConfigured()) {
            skipped.push({ id, reason: 'provider_not_configured' });
            continue;
        }
        active.push(adapter);
    }

    return { requested, active, skipped };
}

function getProviderDiagnostics() {
    const { requested, active, skipped } = resolveActiveProviderChain();
    const providers = Object.values(PROVIDER_ADAPTERS).map(adapter => {
        const configured = adapter.isConfigured();
        const item = {
            id: adapter.id,
            displayName: adapter.displayName,
            implemented: true,
            configured,
            inActiveChain: active.some(a => a.id === adapter.id),
            status: !configured ? 'unconfigured' : (isProviderCoolingDown(adapter.id) ? 'cooldown' : 'ready')
        };
        if (adapter.id === 'openrouter' && configured) {
            const models = getConfiguredOpenRouterModels();
            item.models = models.map(m => ({
                id: m,
                coolingDown: isCoolingDown('openrouter', m),
                lastFailure: lastFailureReasonMap.get(getCooldownKey('openrouter', m)) || null
            }));
            item.status = item.models.every(m => m.coolingDown) ? 'cooldown' : 'ready';
        } else if (adapter.id === 'gemini' && configured) {
            const models = getConfiguredGeminiModels();
            item.models = models.map(m => ({
                id: m,
                coolingDown: isCoolingDown('gemini', m),
                lastFailure: lastFailureReasonMap.get(getCooldownKey('gemini', m)) || null
            }));
            item.status = item.models.every(m => m.coolingDown) ? 'cooldown' : 'ready';
        } else if (configured) {
            item.lastFailure = lastFailureReasonMap.get(adapter.id) || null;
        }
        return item;
    });

    return {
        primaryProvider: requested[0] || 'gemini',
        fallbackProviders: requested.slice(1),
        activeChain: active.map(a => a.id),
        skippedProviders: skipped,
        providers
    };
}

module.exports = {
    PROVIDER_ADAPTERS,
    PROVIDER_HEALTH_CACHE_KEY,
    getRequestedProviderOrder,
    resolveActiveProviderChain,
    isProviderCoolingDown,
    syncProviderCooldownsFromDb,
    flushProviderCooldownsToDb,
    getProviderDiagnostics,
    getConfiguredOpenRouterModels,
    getConfiguredGeminiModels,
    buildOpenRouterPrompt,
    parseJsonTranslationArray,
    redactSecrets,
    _resetProviderCooldownsForTests
};
