/**
 * Krishi Vaani — Sustainable Multi-Provider LLM Service
 * Supports OpenRouter (free + paid tiers with free-daily-quota short-circuiting),
 * Google Gemini Developer API (GEMINI_API_KEY / GOOGLE_AI_API_KEY),
 * Groq OpenAI-compatible API (GROQ_API_KEY), and optional custom OpenAI endpoints.
 * Never logs or exposes API keys in errors, telemetry, or responses.
 */
const axios = require('axios');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

const DEFAULT_OPENROUTER_FREE_MODELS = [
    'google/gemma-4-31b-it:free',
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free'
];
const DEFAULT_GEMINI_MODELS = [
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash-lite',
    'gemini-flash-latest'
];
const DEFAULT_GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
const DEFAULT_PROVIDER_ORDER = ['gemini', 'openrouter', 'groq', 'custom'];

const MODEL_COOLDOWN_MS = 60 * 1000;
const GENERIC_429_COOLDOWN_MS = 20 * 1000;
const TRANSIENT_OVERLOAD_COOLDOWN_MS = 4 * 1000;
const TIMEOUT_COOLDOWN_MS = 8 * 1000;
const AUTH_OR_NOT_FOUND_COOLDOWN_MS = 10 * 60 * 1000;
const MAX_DAILY_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;

function ensureGlobalCooldownState() {
    if (!global.__kvModel429Until || typeof global.__kvModel429Until !== 'object') {
        global.__kvModel429Until = {};
    }
    if (typeof global.__kvChatCooldownUntil !== 'number') {
        global.__kvChatCooldownUntil = 0;
    }
    // Existing test suites explicitly reset __kvChatCooldownUntil = 0 between sub-cases.
    if (global.__kvChatCooldownUntil === 0 && Object.keys(global.__kvModel429Until).length === 0) {
        global.__kvOpenRouterFreeBlockedUntil = 0;
    }
    if (typeof global.__kvOpenRouterFreeBlockedUntil !== 'number') {
        global.__kvOpenRouterFreeBlockedUntil = 0;
    }
}

function __resetLlmStateForTests() {
    global.__kvModel429Until = {};
    global.__kvChatCooldownUntil = 0;
    global.__kvOpenRouterFreeBlockedUntil = 0;
}

function isOpenRouterFreeModel(modelId) {
    const m = String(modelId || '').trim().toLowerCase();
    return m === 'openrouter/free' || m.endsWith(':free');
}

function parseOpenRouterDailyExhaustion(err) {
    const data = err?.response?.data;
    const msg = String(data?.error?.message || '');
    const limitSource = String(data?.error?.metadata?.limit_source || '');
    const metaHeaders = data?.error?.metadata?.headers || {};
    const rawHeaders = err?.response?.headers || {};
    const remaining = String(
        metaHeaders['X-RateLimit-Remaining'] ??
        rawHeaders['x-ratelimit-remaining'] ??
        ''
    ).trim();

    const isDailyPoolExhausted =
        limitSource === 'openrouter_free_tier_daily' ||
        /free-models-per-day/i.test(msg) ||
        (remaining === '0' && /free/i.test(msg));

    if (!isDailyPoolExhausted) {
        return { isDailyExhausted: false, resetAt: 0 };
    }

    const resetRaw = Number(
        metaHeaders['X-RateLimit-Reset'] ??
        rawHeaders['x-ratelimit-reset'] ??
        0
    );
    const now = Date.now();
    const boundedReset = Number.isFinite(resetRaw) && resetRaw > now
        ? Math.min(resetRaw, now + MAX_DAILY_QUOTA_COOLDOWN_MS)
        : (now + 15 * 60 * 1000);

    return { isDailyExhausted: true, resetAt: boundedReset };
}

function buildGeminiPayload(messages, { maxTokens = 900, temperature = 0.3, jsonMode = false, model = '' } = {}) {
    const systemParts = [];
    const contents = [];

    for (const msg of (Array.isArray(messages) ? messages : [])) {
        if (!msg || typeof msg.content !== 'string') continue;
        const text = msg.content.trim();
        if (!text) continue;
        if (msg.role === 'system') {
            systemParts.push(text);
        } else {
            contents.push({
                role: msg.role === 'assistant' ? 'model' : 'user',
                parts: [{ text }]
            });
        }
    }

    if (contents.length === 0 && systemParts.length > 0) {
        contents.push({ role: 'user', parts: [{ text: systemParts.join('\n\n') }] });
        systemParts.length = 0;
    }

    const generationConfig = {
        temperature,
        maxOutputTokens: maxTokens,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {})
    };
    if (/^gemini-3\.5-flash-lite/i.test(String(model || ''))) {
        generationConfig.thinkingConfig = { thinkingLevel: 'minimal' };
    }

    const payload = {
        contents,
        generationConfig
    };

    if (systemParts.length > 0) {
        payload.systemInstruction = { parts: [{ text: systemParts.join('\n\n') }] };
    }
    return payload;
}

async function invokeSingleTarget(target, messages, options) {
    const {
        maxTokens = 900,
        temperature = 0.3,
        jsonMode = false,
        timeoutMs = 7500,
        externalSignal = null
    } = options || {};

    const runAttempt = async (attemptTimeoutMs) => {
        const controller = new AbortController();
        let externalAborted = false;
        const onExternalAbort = () => {
            externalAborted = true;
            try { controller.abort(); } catch (_) {}
        };
        if (externalSignal) {
            if (externalSignal.aborted) {
                onExternalAbort();
            } else {
                externalSignal.addEventListener('abort', onExternalAbort, { once: true });
            }
        }
        const timer = setTimeout(() => {
            try { controller.abort(); } catch (_) {}
        }, attemptTimeoutMs);

        try {
            if (target.provider === 'gemini') {
                const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(target.model)}:generateContent`;
                const body = buildGeminiPayload(messages, { maxTokens, temperature, jsonMode, model: target.model });
                const response = await axios.post(url, body, {
                    headers: {
                        'Content-Type': 'application/json',
                        'x-goog-api-key': target.apiKey
                    },
                    signal: controller.signal,
                    timeout: attemptTimeoutMs
                });
                const parts = response.data?.candidates?.[0]?.content?.parts || [];
                const content = parts.map(p => (typeof p?.text === 'string' ? p.text : '')).join('\n').trim();
                return { statusCode: response.status || 200, content };
            }

            const payload = {
                model: target.model,
                messages,
                max_tokens: maxTokens,
                temperature,
                ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
                ...(target.provider === 'openrouter' ? { reasoning: { max_tokens: 0 } } : {})
            };

            const headers = {
                'Authorization': `Bearer ${target.apiKey}`,
                'Content-Type': 'application/json'
            };
            if (target.provider === 'openrouter') {
                headers['HTTP-Referer'] = 'https://krishi-vaani-iota.vercel.app';
                headers['X-Title'] = 'Krishi Vaani Agent';
            }

            const response = await axios.post(target.url, payload, {
                headers,
                signal: controller.signal,
                timeout: attemptTimeoutMs
            });
            const raw = response.data?.choices?.[0]?.message?.content;
            const content = (typeof raw === 'string' && raw.trim()) ? raw.trim() : '';
            return { statusCode: response.status || 200, content };
        } catch (err) {
            if (externalAborted && !err.abortedByCaller) {
                err.abortedByCaller = true;
            }
            throw err;
        } finally {
            clearTimeout(timer);
            if (externalSignal) {
                externalSignal.removeEventListener('abort', onExternalAbort);
            }
        }
    };

    try {
        return await runAttempt(timeoutMs);
    } catch (err) {
        const st = err?.response?.status;
        if (target.provider === 'gemini' && st === 503 && !err.abortedByCaller && timeoutMs >= 3500) {
            await new Promise(r => setTimeout(r, 700));
            return await runAttempt(Math.max(2500, timeoutMs - 700));
        }
        throw err;
    }
}

function getRequestedProviderOrder() {
    const explicitOrder = String(
        process.env.CHAT_AI_PROVIDER_ORDER ||
        process.env.LLM_PROVIDER_ORDER ||
        process.env.AI_PROVIDER_ORDER ||
        ''
    ).trim();

    if (explicitOrder) {
        const seen = new Set();
        const ordered = [];
        for (const id of explicitOrder.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)) {
            if (DEFAULT_PROVIDER_ORDER.includes(id) && !seen.has(id)) {
                seen.add(id);
                ordered.push(id);
            }
        }
        if (ordered.length > 0) return ordered;
    }

    const primary = String(
        process.env.CHAT_AI_PRIMARY_PROVIDER ||
        process.env.LLM_PRIMARY_PROVIDER ||
        'gemini'
    ).trim().toLowerCase();

    const fallbackRaw = process.env.CHAT_AI_FALLBACK_PROVIDERS ?? process.env.LLM_FALLBACK_PROVIDERS;
    const fallbacks = fallbackRaw !== undefined
        ? String(fallbackRaw).split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
        : DEFAULT_PROVIDER_ORDER;

    const seen = new Set();
    const ordered = [];
    for (const id of [primary, ...fallbacks, ...DEFAULT_PROVIDER_ORDER]) {
        if (DEFAULT_PROVIDER_ORDER.includes(id) && !seen.has(id)) {
            seen.add(id);
            ordered.push(id);
        }
    }
    return ordered;
}

function resolveCandidateTargets(preferredModel = null) {
    const targets = [];
    const seen = new Set();

    const pushTarget = (provider, model, apiKey, url = '') => {
        const cleanModel = String(model || '').trim();
        if (!cleanModel || !apiKey) return;
        const dedupeKey = `${provider}::${cleanModel}`;
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        targets.push({ provider, model: cleanModel, apiKey, url });
    };

    const providerOrder = getRequestedProviderOrder();

    for (const providerId of providerOrder) {
        if (providerId === 'gemini') {
            const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim();
            if (geminiKey) {
                const envChatGemini = (process.env.GEMINI_CHAT_MODEL || '').trim();
                const envGemini = (process.env.GEMINI_MODEL || '').trim();
                const preferredGemini = (preferredModel && /^gemini/i.test(String(preferredModel))) ? String(preferredModel).trim() : '';
                for (const m of [preferredGemini, envChatGemini, envGemini, ...DEFAULT_GEMINI_MODELS].filter(Boolean)) {
                    pushTarget('gemini', m, geminiKey);
                }
            }
        } else if (providerId === 'openrouter') {
            const openrouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
            if (openrouterKey) {
                const envPrimary = (process.env.OPENROUTER_PRIMARY_MODEL || '').trim();
                const envFallback = (process.env.OPENROUTER_FALLBACK_MODEL || '').trim();
                const preferredOr = (preferredModel && !/^gemini/i.test(String(preferredModel))) ? String(preferredModel).trim() : '';
                const models = [preferredOr, envPrimary, ...DEFAULT_OPENROUTER_FREE_MODELS, envFallback].filter(Boolean);
                for (const m of models) {
                    pushTarget('openrouter', m, openrouterKey, OPENROUTER_URL);
                }
            }
        } else if (providerId === 'groq') {
            const groqKey = (process.env.GROQ_API_KEY || '').trim();
            if (groqKey) {
                const envGroq = (process.env.GROQ_MODEL || '').trim();
                for (const m of [envGroq, ...DEFAULT_GROQ_MODELS].filter(Boolean)) {
                    pushTarget('groq', m, groqKey, GROQ_URL);
                }
            }
        } else if (providerId === 'custom') {
            const customUrl = (process.env.LLM_API_URL || '').trim();
            const customKey = (process.env.LLM_API_KEY || '').trim();
            const customModel = (process.env.LLM_MODEL || '').trim();
            if (customUrl && customKey && customModel) {
                pushTarget('custom', customModel, customKey, customUrl);
            }
        }
    }

    return targets;
}

/**
 * Call configured LLM providers with quota circuit-breaking and validation.
 * @param {object} params
 * @returns {Promise<{ok:boolean, content?:string, validated?:any, provider?:string, model?:string, durationMs:number, fallbackReason?:string, statusCode?:number|string}>}
 */
async function callWithProviders({
    messages,
    maxTokens = 700,
    temperature = 0.3,
    jsonMode = false,
    preferredModel = null,
    budgetMs = 15500,
    perModelTimeoutMs = null,
    externalSignal = null,
    validateResponse = null,
    onAttemptFailure = null
}) {
    ensureGlobalCooldownState();
    const startMs = Date.now();
    const targets = resolveCandidateTargets(preferredModel);

    if (targets.length === 0) {
        return {
            ok: false,
            fallbackReason: 'not_configured',
            durationMs: 0,
            statusCode: 'NO_API_KEY'
        };
    }

    let fallbackReason = null;
    let openrouterAttempted = 0;
    let openrouterRateLimited = 0;
    let skipOpenRouterFreeThisCall = Date.now() < global.__kvOpenRouterFreeBlockedUntil;
    let lastStatus = null;

    for (const target of targets) {
        if (externalSignal?.aborted) {
            fallbackReason = fallbackReason || 'timeout';
            break;
        }
        const elapsed = Date.now() - startMs;
        if (elapsed >= budgetMs) {
            fallbackReason = fallbackReason || 'timeout';
            break;
        }

        const now = Date.now();
        const isOrFree = target.provider === 'openrouter' && isOpenRouterFreeModel(target.model);

        if (isOrFree && (skipOpenRouterFreeThisCall || now < global.__kvOpenRouterFreeBlockedUntil || now < global.__kvChatCooldownUntil)) {
            fallbackReason = fallbackReason || 'rate_limit';
            continue;
        }

        const modelCooldownKey = `${target.provider}:${target.model}`;
        const modelCooldown = global.__kvModel429Until[modelCooldownKey] || (target.provider === 'openrouter' ? global.__kvModel429Until[target.model] : 0) || 0;
        if (now < modelCooldown) {
            fallbackReason = fallbackReason || 'rate_limit';
            continue;
        }

        const remainingBudget = Math.max(2500, budgetMs - elapsed + 1000);
        const defaultTimeout = target.provider === 'openrouter' && target.model.includes('nemotron-3-ultra')
            ? 12500
            : (target.provider === 'gemini' ? 9000 : 7500);
        const timeoutMs = Math.min(remainingBudget, perModelTimeoutMs || defaultTimeout);

        const attemptStart = Date.now();
        if (target.provider === 'openrouter') openrouterAttempted++;

        try {
            const { statusCode, content } = await invokeSingleTarget(target, messages, {
                maxTokens,
                temperature,
                jsonMode,
                timeoutMs,
                externalSignal
            });
            const durationMs = Date.now() - attemptStart;
            lastStatus = statusCode;

            if (!content) {
                fallbackReason = fallbackReason || 'empty_response';
                if (typeof onAttemptFailure === 'function') {
                    onAttemptFailure({ provider: target.provider, model: target.model, statusCode, durationMs, emptyContent: true, reason: 'empty_response' });
                }
                continue;
            }

            if (typeof validateResponse === 'function') {
                const check = validateResponse(content, target);
                if (!check || check.valid === false) {
                    fallbackReason = check?.reason || fallbackReason || 'quality_guard';
                    if (typeof onAttemptFailure === 'function') {
                        onAttemptFailure({ provider: target.provider, model: target.model, statusCode, durationMs, emptyContent: false, reason: check?.reason || 'quality_guard' });
                    }
                    continue;
                }
                delete global.__kvModel429Until[modelCooldownKey];
                return {
                    ok: true,
                    content,
                    validated: check.value !== undefined ? check.value : content,
                    provider: target.provider,
                    model: target.model,
                    statusCode,
                    durationMs
                };
            }

            delete global.__kvModel429Until[modelCooldownKey];
            return {
                ok: true,
                content,
                validated: content,
                provider: target.provider,
                model: target.model,
                statusCode,
                durationMs
            };
        } catch (err) {
            const durationMs = Date.now() - attemptStart;
            const st = err?.response?.status ?? (err?.name === 'AbortError' || err?.code === 'ECONNABORTED' || err?.code === 'ERR_CANCELED' ? 408 : (err?.code || 'ERR'));
            lastStatus = st;

            if (st === 429) {
                fallbackReason = 'rate_limit';
                if (target.provider === 'openrouter') {
                    openrouterRateLimited++;
                    const dailyInfo = parseOpenRouterDailyExhaustion(err);
                    if (dailyInfo.isDailyExhausted && isOrFree) {
                        skipOpenRouterFreeThisCall = true;
                        global.__kvOpenRouterFreeBlockedUntil = dailyInfo.resetAt;
                        global.__kvChatCooldownUntil = Math.max(global.__kvChatCooldownUntil, dailyInfo.resetAt);
                    } else if (isOrFree && openrouterRateLimited >= 2) {
                        // Two consecutive free OpenRouter models rate-limited: short-circuit remaining free models this call
                        skipOpenRouterFreeThisCall = true;
                        global.__kvChatCooldownUntil = Math.max(global.__kvChatCooldownUntil, Date.now() + GENERIC_429_COOLDOWN_MS);
                    }
                }
                global.__kvModel429Until[modelCooldownKey] = Date.now() + MODEL_COOLDOWN_MS;
                if (target.provider === 'openrouter') {
                    global.__kvModel429Until[target.model] = Date.now() + MODEL_COOLDOWN_MS;
                }
            } else if (st === 402 || st === 401 || st === 403 || st === 404) {
                fallbackReason = fallbackReason || (st === 402 ? 'rate_limit' : 'provider_error');
                const penaltyMs = st === 402 ? MODEL_COOLDOWN_MS : AUTH_OR_NOT_FOUND_COOLDOWN_MS;
                global.__kvModel429Until[modelCooldownKey] = Date.now() + penaltyMs;
            } else if (st === 502 || st === 503 || st === 504) {
                fallbackReason = fallbackReason || 'provider_error';
                global.__kvModel429Until[modelCooldownKey] = Date.now() + TRANSIENT_OVERLOAD_COOLDOWN_MS;
            } else if (st === 408 || err?.name === 'AbortError' || err?.code === 'ECONNABORTED' || err?.code === 'ERR_CANCELED') {
                fallbackReason = fallbackReason || 'timeout';
                global.__kvModel429Until[modelCooldownKey] = Date.now() + TIMEOUT_COOLDOWN_MS;
            } else {
                fallbackReason = fallbackReason || 'provider_error';
            }

            if (typeof onAttemptFailure === 'function') {
                onAttemptFailure({
                    provider: target.provider,
                    model: target.model,
                    statusCode: st,
                    durationMs,
                    emptyContent: true,
                    reason: fallbackReason
                });
            }
            console.warn(`AI model ${target.provider}/${target.model} failed:`, st || err?.message);
        }
    }

    if (openrouterAttempted > 0 && openrouterRateLimited === openrouterAttempted) {
        global.__kvChatCooldownUntil = Math.max(global.__kvChatCooldownUntil || 0, Date.now() + GENERIC_429_COOLDOWN_MS);
    }

    return {
        ok: false,
        fallbackReason: fallbackReason || 'ai_unavailable',
        durationMs: Date.now() - startMs,
        statusCode: lastStatus
    };
}

function getLlmRuntimeStatus() {
    ensureGlobalCooldownState();
    const now = Date.now();
    const providerOrder = getRequestedProviderOrder();
    const providers = [];
    if ((process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim()) {
        providers.push({
            name: 'gemini',
            configured: true,
            models: DEFAULT_GEMINI_MODELS.map(m => ({
                id: m,
                coolingDown: now < (global.__kvModel429Until[`gemini:${m}`] || 0)
            }))
        });
    }
    if ((process.env.OPENROUTER_API_KEY || '').trim()) {
        providers.push({
            name: 'openrouter',
            freeDailyCooldownActive: now < global.__kvOpenRouterFreeBlockedUntil,
            cooldownUntilIso: now < global.__kvOpenRouterFreeBlockedUntil ? new Date(global.__kvOpenRouterFreeBlockedUntil).toISOString() : null
        });
    }
    if ((process.env.GROQ_API_KEY || '').trim()) {
        providers.push({ name: 'groq', configured: true });
    }
    if ((process.env.LLM_API_URL || '').trim() && (process.env.LLM_API_KEY || '').trim() && (process.env.LLM_MODEL || '').trim()) {
        providers.push({ name: 'custom', configured: true });
    }
    return { providerOrder, providers };
}

module.exports = {
    OPENROUTER_URL,
    GROQ_URL,
    DEFAULT_GEMINI_MODELS,
    getRequestedProviderOrder,
    callWithProviders,
    resolveCandidateTargets,
    isOpenRouterFreeModel,
    parseOpenRouterDailyExhaustion,
    buildGeminiPayload,
    getLlmRuntimeStatus,
    __resetLlmStateForTests
};
