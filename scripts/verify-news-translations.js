/**
 * Repeatable Verification Runner for Krishi Vaani Agri-News Translation Architecture
 * Usage: node scripts/verify-news-translations.js [--live]
 * - Tests configurable provider selection, fallback chain, never switching to unconfigured providers.
 * - Tests OpenRouter, Azure Translator, Google Cloud Translate v2, LibreTranslate adapters (isolated HTTP mocks).
 * - Tests Kannada grammatical/orthographic validation fixes, v4 cache isolation, 429 cooldown & backoff.
 * - Tests all 30 real agricultural articles across te (10), kn (10), hi (10); reports BLOCKED honestly when --live hits quota cap.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..');
const MAIN_ROOT = 'c:/Users/gsridhar/OneDrive - Chanakya University/Recordings/krishi vaani';
const resolveBackendPkg = (pkg) => {
    return require.resolve(pkg, {
        paths: [
            path.join(REPO_ROOT, 'backend', 'node_modules'),
            path.join(MAIN_ROOT, 'backend', 'node_modules'),
            __dirname
        ]
    });
};
const DATASET_PATH = path.join(REPO_ROOT, 'tests', 'agri_news_translation_dataset.json');
require(resolveBackendPkg('dotenv')).config({ path: path.join(REPO_ROOT, 'backend', '.env') });

function loadIsolatedModules(dbMockFn, axiosMockObj) {
    const dbPath = require.resolve(path.join(REPO_ROOT, 'backend', 'config', 'db.js'));
    const axiosPath = resolveBackendPkg('axios');
    const regPath = require.resolve(path.join(REPO_ROOT, 'backend', 'services', 'translationProviderRegistry.js'));
    const svcPath = require.resolve(path.join(REPO_ROOT, 'backend', 'services', 'newsTranslationService.js'));

    delete require.cache[regPath];
    delete require.cache[svcPath];
    const origDb = require.cache[dbPath];
    const origAxios = require.cache[axiosPath];

    if (dbMockFn) require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query: dbMockFn } };
    if (axiosMockObj) require.cache[axiosPath] = { id: axiosPath, filename: axiosPath, loaded: true, exports: axiosMockObj };

    const registry = require(regPath);
    const service = require(svcPath);

    const restore = () => {
        delete require.cache[regPath];
        delete require.cache[svcPath];
        if (origDb) require.cache[dbPath] = origDb;
        else delete require.cache[dbPath];
        if (origAxios) require.cache[axiosPath] = origAxios;
        else delete require.cache[axiosPath];
    };
    return { registry, service, restore };
}

function saveAndRestoreEnv(keys) {
    const backup = {};
    for (const k of keys) backup[k] = process.env[k];
    return () => {
        for (const k of keys) {
            if (backup[k] === undefined) delete process.env[k];
            else process.env[k] = backup[k];
        }
    };
}

async function runProviderArchitectureTests() {
    const envKeys = [
        'NEWS_TRANSLATION_PRIMARY_PROVIDER',
        'NEWS_TRANSLATION_FALLBACK_PROVIDERS',
        'OPENROUTER_API_KEY',
        'AZURE_TRANSLATOR_KEY',
        'AZURE_TRANSLATOR_REGION',
        'AZURE_TRANSLATOR_ENDPOINT',
        'GOOGLE_TRANSLATE_API_KEY',
        'LIBRETRANSLATE_URL',
        'LIBRETRANSLATE_API_KEY'
    ];
    const restoreEnv = saveAndRestoreEnv(envKeys);
    const out = {};

    try {
        // 1. Unconfigured fallback must NEVER be called silently
        process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'azure_translator';
        process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS = 'google_translate,libretranslate';
        delete process.env.AZURE_TRANSLATOR_KEY;
        delete process.env.GOOGLE_TRANSLATE_API_KEY;
        delete process.env.LIBRETRANSLATE_URL;

        let networkCalls = 0;
        {
            const { registry, service, restore } = loadIsolatedModules(
                async () => ({ rows: [] }),
                { post: async () => { networkCalls++; return {}; } }
            );
            try {
                const chain = registry.resolveActiveProviderChain();
                assert.strictEqual(chain.active.length, 0, 'Unconfigured providers must not enter active chain');
                assert.strictEqual(chain.skipped.length, 3);
                const r = await service.translateArticlesWithMetadata([{
                    title: 'Wheat procurement rises in Madhya Pradesh',
                    description: 'State agencies report higher wheat procurement at MSP.',
                    url: 'https://example.org/unconfigured-1',
                    language: 'en'
                }], 'hi');
                assert.strictEqual(networkCalls, 0);
                assert.strictEqual(r.translatedArticles.length, 0);
                assert(r.failedItems[0].reason.startsWith('translation_api_unconfigured'));
                out.neverUsesUnconfiguredProvider = { pass: true, skipped: chain.skipped };
            } finally {
                restore();
            }
        }

        // 2. Fallback switching: Primary (openrouter) hits 429 -> falls back cleanly to configured azure_translator
        process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'openrouter';
        process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS = 'azure_translator';
        process.env.OPENROUTER_API_KEY = 'mock-or-key';
        process.env.AZURE_TRANSLATOR_KEY = 'mock-az-key';
        process.env.AZURE_TRANSLATOR_REGION = 'centralindia';

        const calledUrls = [];
        const dbMap = new Map();
        {
            const { service, restore } = loadIsolatedModules(
                async (sql, params) => {
                    if (/SELECT payload FROM seasonal_cache/i.test(sql)) {
                        return dbMap.has(params[0]) ? { rows: [{ payload: dbMap.get(params[0]) }] } : { rows: [] };
                    }
                    if (/INSERT INTO seasonal_cache/i.test(sql)) {
                        dbMap.set(params[0], JSON.parse(params[1]));
                        return { rowCount: 1 };
                    }
                    return { rows: [] };
                },
                {
                    post: async (url) => {
                        calledUrls.push(url);
                        if (url.includes('openrouter.ai')) {
                            const err = new Error('429');
                            err.response = { status: 429, headers: { 'retry-after': '10' } };
                            throw err;
                        }
                        if (url.includes('microsofttranslator.com')) {
                            return {
                                data: [
                                    { translations: [{ text: 'ಮಧ್ಯಪ್ರದೇಶದಲ್ಲಿ ಗೋಧಿ ಖರೀದಿ ಹೆಚ್ಚಳ' }] },
                                    { translations: [{ text: 'ರಾಜ್ಯ ಸಂಸ್ಥೆಗಳು MSP ಬೆಲೆಯಲ್ಲಿ ಹೆಚ್ಚಿನ ಗೋಧಿ ಖರೀದಿ ವರದಿ ಮಾಡಿವೆ.' }] }
                                ]
                            };
                        }
                        throw new Error('Unexpected URL: ' + url);
                    }
                }
            );
            try {
                const res = await service.translateArticlesWithMetadata([{
                    title: 'Wheat procurement rises in Madhya Pradesh',
                    description: 'State agencies report higher wheat procurement at MSP.',
                    url: 'https://example.org/fallback-az-test',
                    language: 'en',
                    category: 'schemes'
                }], 'kn');
                assert.strictEqual(res.translatedCount, 1);
                assert.strictEqual(res.translatedArticles[0].translationProvider, 'azure_translator');
                assert.strictEqual(res.translatedArticles[0].translationCacheVersion, 'v4');
                assert(calledUrls.some(u => u.includes('microsofttranslator.com')));
                out.openRouter429ToAzureFallback = {
                    pass: true,
                    providerUsed: res.translatedArticles[0].translationProvider,
                    modelUsed: res.translatedArticles[0].translationModel
                };
            } finally {
                restore();
            }
        }

        // 3. Google Translate v2 & LibreTranslate adapter contract verification (mocked REST responses)
        process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'google_translate';
        process.env.NEWS_TRANSLATION_FALLBACK_PROVIDERS = '';
        process.env.GOOGLE_TRANSLATE_API_KEY = 'mock-gt-key';
        {
            const { service, restore } = loadIsolatedModules(
                async () => ({ rows: [] }),
                {
                    post: async (url, body, cfg) => {
                        assert(url.includes('translation.googleapis.com'));
                        assert.strictEqual(cfg.headers['X-Goog-Api-Key'], 'mock-gt-key');
                        return {
                            data: {
                                data: {
                                    translations: [
                                        { translatedText: 'मध्य प्रदेश में गेहूं की खरीद बढ़ी' },
                                        { translatedText: 'राज्य एजेंसियों ने MSP पर अधिक गेहूं खरीद की सूचना दी।' }
                                    ]
                                }
                            }
                        };
                    }
                }
            );
            try {
                const res = await service.translateArticlesWithMetadata([{
                    title: 'Wheat procurement rises in Madhya Pradesh',
                    description: 'State agencies report higher wheat procurement at MSP.',
                    url: 'https://example.org/google-adapter-test',
                    language: 'en'
                }], 'hi');
                assert.strictEqual(res.translatedCount, 1);
                assert.strictEqual(res.translatedArticles[0].translationProvider, 'google_translate');
                out.googleTranslateAdapter = { pass: true };
            } finally {
                restore();
            }
        }

        process.env.NEWS_TRANSLATION_PRIMARY_PROVIDER = 'libretranslate';
        process.env.LIBRETRANSLATE_URL = 'http://localhost:5000';
        {
            const { service, restore } = loadIsolatedModules(
                async () => ({ rows: [] }),
                {
                    post: async (url, body) => {
                        assert.strictEqual(url, 'http://localhost:5000/translate');
                        return {
                            data: {
                                translatedText: body.q.includes('Wheat')
                                    ? 'మధ్యప్రదేశ్‌లో గోధుమ కొనుగోలు పెరిగింది'
                                    : 'రాష్ట్ర సంస్థలు MSP వద్ద అధిక గోధుమ కొనుగోలును నమోదు చేశాయి.'
                            }
                        };
                    }
                }
            );
            try {
                const res = await service.translateArticlesWithMetadata([{
                    title: 'Wheat procurement rises in Madhya Pradesh',
                    description: 'State agencies report higher wheat procurement at MSP.',
                    url: 'https://example.org/libre-adapter-test',
                    language: 'en'
                }], 'te');
                assert.strictEqual(res.translatedCount, 1);
                assert.strictEqual(res.translatedArticles[0].translationProvider, 'libretranslate');
                out.libreTranslateAdapter = { pass: true };
            } finally {
                restore();
            }
        }
    } finally {
        restoreEnv();
    }
    return out;
}

function runKannadaGrammarValidationTests() {
    const svc = require(path.join(REPO_ROOT, 'backend', 'services', 'newsTranslationService.js'));
    const badKannadaSamples = [
        {
            name: 'reject_mosamu_baragaya_hallucination',
            src: 'The deaths were reported between January and June, before the rainfall deficit during the monsoon triggered a drought in 88% of the state.',
            out: 'ಮರಣಗಳು ಜನವರಿರಿಂದ ಜೂನ್ ವರೆಗೆ ವರದಿ ಮಾಡಲ್ಪಟ್ಟಿವೆ, ಮಳೆ ಕೊರತೆಯಿಂದ ಮೋಸಮು 88% ರಾಜ್ಯದಲ್ಲಿ ಬರಗಾಯವನ್ನು ಉಂಟುಮಾಡುವ ಮೊದಲು.'
        },
        {
            name: 'reject_literal_calque_prachodisida_modalu',
            src: 'The deaths were reported between January and June, before the rainfall deficit during the monsoon triggered a drought in 88% of the state.',
            out: 'ಜನವರಿ ಮತ್ತು ಜೂನ್ ನಡುವೆ ಮರಣಗಳು ವರದಿಯಾಗಿವೆ, ಮೋಸು ಸಮಯದಲ್ಲಿ ಮಳೆಯ ಕೊರತೆಯು ರಾಜ್ಯದ 88% ಭಾಗದಲ್ಲಿ ಬರಗಾಲವನ್ನು ಪ್ರಚೋದಿಸಿದ ಮೊದಲು.'
        }
    ];
    const results = [];
    for (const s of badKannadaSamples) {
        const chk = svc.validateTranslatedField(s.src, s.out, 'kn', 'description');
        assert.strictEqual(chk.valid, false, `Expected Kannada rejection for ${s.name}`);
        results.push({ test: s.name, rejected: true, reason: chk.reason });
    }

    const cleanKn = svc.validateTranslatedField(
        'The deaths were reported between January and June, before the rainfall deficit during the monsoon triggered a drought in 88% of the state.',
        'ಮುಂಗಾರು ಮಳೆಯ ಕೊರತೆಯಿಂದ ರಾಜ್ಯದ 88% ಭಾಗದಲ್ಲಿ ಬರಗಾಲ ಉಂಟಾಗುವ ಮುನ್ನ, ಜನವರಿಯಿಂದ ಜೂನ್ ನಡುವೆ ಈ ಮರಣಗಳು ವರದಿಯಾಗಿವೆ.',
        'kn',
        'description'
    );
    assert.strictEqual(cleanKn.valid, true, 'Natural Kannada phrasing must pass');
    results.push({ test: 'accept_natural_kannada_prose', accepted: true });
    return results;
}

async function run30ArticleDatasetTest(runLive) {
    const raw = JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
    const articles = raw.articles;
    assert.strictEqual(articles.length, 30, 'Dataset must have 30 articles');

    const byLang = {
        te: articles.filter(a => a.targetLanguage === 'te'),
        kn: articles.filter(a => a.targetLanguage === 'kn'),
        hi: articles.filter(a => a.targetLanguage === 'hi')
    };

    if (!runLive) {
        return {
            status: 'DATASET_VALIDATED_DRY',
            counts: { te: byLang.te.length, kn: byLang.kn.length, hi: byLang.hi.length }
        };
    }

    // Run live against configured active providers using an in-memory DB stub so production DB cache isn't dirtied
    const memDb = new Map();
    const { registry, service, restore } = loadIsolatedModules(
        async (sql, params) => {
            if (/SELECT payload FROM seasonal_cache/i.test(sql)) {
                return memDb.has(params[0]) ? { rows: [{ payload: memDb.get(params[0]) }] } : { rows: [] };
            }
            if (/INSERT INTO seasonal_cache/i.test(sql)) {
                memDb.set(params[0], JSON.parse(params[1]));
                return { rowCount: 1 };
            }
            return { rows: [] };
        },
        null
    );

    const perLangReport = {};
    try {
        for (const lang of ['te', 'kn', 'hi']) {
            const batch = byLang[lang].map(item => ({
                title: item.originalTitle,
                description: item.originalDescription,
                url: item.url,
                language: item.originalLanguage,
                category: item.category,
                source: { name: item.source }
            }));
            const res = await service.translateArticlesWithMetadata(batch, lang);
            const isQuotaBlocked = res.translatedCount === 0 && res.failedItems.some(f => /429|cooldown/i.test(f.reason));
            perLangReport[lang] = {
                attempted: batch.length,
                succeeded: res.translatedCount,
                failed: res.unavailableCount,
                status: res.translatedCount === batch.length ? 'PASS' : (isQuotaBlocked ? 'BLOCKED' : 'FAIL'),
                sampleFailures: res.failedItems.slice(0, 3),
                sampleSuccesses: res.translatedArticles.slice(0, 3).map(a => ({
                    originalTitle: a.originalTitle,
                    translatedTitle: a.translatedTitle,
                    model: a.translationModel
                }))
            };
        }
        return {
            diagnostics: registry.getProviderDiagnostics(),
            perLangReport
        };
    } finally {
        restore();
    }
}

(async () => {
    const runLive = process.argv.includes('--live');
    const providerTests = await runProviderArchitectureTests();
    const kannadaTests = runKannadaGrammarValidationTests();
    const datasetTest = await run30ArticleDatasetTest(runLive);
    console.log(JSON.stringify({
        timestamp: new Date().toISOString(),
        providerTests,
        kannadaTests,
        datasetTest
    }, null, 2));
})().catch(err => {
    console.error('VERIFY_NEWS_TRANSLATIONS_FAILED:', err);
    process.exit(1);
});
