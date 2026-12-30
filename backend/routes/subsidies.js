const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { ipKeyGenerator } = require('express-rate-limit');
const { query } = require('../config/db');
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');
const Farmer = require('../models/Farmer');
const { requireAdminAuth } = require('../middleware/adminAuth');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');
const notificationService = require('../services/notificationService');
const {
    SUBSIDY_CATEGORIES,
    SUBSIDY_LIFECYCLE_STATUSES,
    ASSISTANT_SUPPORTED_LANGS,
    normalizeSubsidyCategory,
    loadCurrentSubsidiesCatalog,
    getCurrentPersistenceMode,
    runDailySubsidiesSync,
    readSubsidySyncStatus,
    applyOfficialDeadlineExtension,
    adminUpsertSubsidyScheme,
    adminUpdateSubsidyStatus,
    adminFlagSubsidyForReview,
    getSubsidyHistory,
    localizeSubsidies,
    answerSubsidyQuestion,
    getNextDailySubsidiesScheduleIso
} = require('../services/subsidiesSyncService');

function verifyCronSecret(req, res, next) {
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

function resolveTriggerSource(req) {
    const ua = String(req.headers['user-agent'] || '').toLowerCase();
    if (ua.startsWith('vercel-cron/') || req.headers['x-vercel-cron']) return 'vercel-cron';
    return 'manual';
}

// GET /api/subsidies/sync-status
router.get('/sync-status', async (_req, res) => {
    try {
        const status = await readSubsidySyncStatus();
        const catalog = await loadCurrentSubsidiesCatalog();
        return res.json({
            success: true,
            ...status,
            schemesCount: catalog.length,
            persistenceMode: await getCurrentPersistenceMode(),
            nextScheduledAt: status?.nextScheduledAt || getNextDailySubsidiesScheduleIso()
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to read subsidies sync status' });
    }
});

// GET & POST /api/subsidies/sync-cron
router.all('/sync-cron', verifyCronSecret, async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    try {
        const triggerSource = resolveTriggerSource(req);
        const result = await runDailySubsidiesSync({ triggerSource });
        const httpStatus = result.status === 'LOCK_UNAVAILABLE'
            ? 503
            : (result.status === 'FAILED' ? 500 : 200);
        return res.status(httpStatus).json({
            success: result.status !== 'FAILED' && result.status !== 'LOCK_UNAVAILABLE',
            ...result
        });
    } catch (err) {
        console.error('Subsidies Sync-Cron Error:', err);
        return res.status(500).json({
            success: false,
            error: 'Failed to execute Farmer Subsidies sync'
        });
    }
});

// GET /api/subsidies/schemes/:slug (full record + extensionHistory + statusHistory)
router.get('/schemes/:slug', async (req, res) => {
    try {
        const catalog = await loadCurrentSubsidiesCatalog();
        const scheme = catalog.find(s => s.slug === req.params.slug);
        if (!scheme) {
            return res.status(404).json({ success: false, error: 'Scheme not found' });
        }
        const history = await getSubsidyHistory(scheme.slug);
        return res.json({
            success: true,
            scheme: {
                ...scheme,
                extensionHistory: history.extensionHistory,
                statusHistory: history.statusHistory
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to load scheme details' });
    }
});

// Admin endpoints protected by requireAdminAuth
router.post('/admin/schemes', requireAdminAuth, async (req, res) => {
    try {
        const actor = req.admin?.email || req.admin?.id || 'admin';
        const result = await adminUpsertSubsidyScheme(req.body || {}, actor);
        return res.status(result.statusCode || (result.ok ? 201 : 400)).json({
            success: result.ok,
            ...result
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to save subsidy scheme' });
    }
});

router.put('/admin/schemes/:slug', requireAdminAuth, async (req, res) => {
    try {
        const actor = req.admin?.email || req.admin?.id || 'admin';
        const result = await adminUpsertSubsidyScheme({ ...(req.body || {}), slug: req.params.slug }, actor);
        return res.status(result.statusCode || (result.ok ? 200 : 400)).json({
            success: result.ok,
            ...result
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to update subsidy scheme' });
    }
});

router.post('/admin/schemes/:slug/extend-deadline', requireAdminAuth, async (req, res) => {
    try {
        const actor = req.admin?.email || req.admin?.id || 'admin';
        const result = await applyOfficialDeadlineExtension(req.params.slug, {
            ...(req.body || {}),
            recordedBy: actor
        });
        return res.status(result.statusCode || (result.ok ? 200 : 400)).json({
            success: result.ok,
            ...result
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to record official deadline extension' });
    }
});

router.post('/admin/schemes/:slug/status', requireAdminAuth, async (req, res) => {
    try {
        const actor = req.admin?.email || req.admin?.id || 'admin';
        const result = await adminUpdateSubsidyStatus(req.params.slug, req.body || {}, actor);
        return res.status(result.statusCode || (result.ok ? 200 : 400)).json({
            success: result.ok,
            ...result
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to update scheme status' });
    }
});

router.post('/admin/schemes/:slug/flag-review', requireAdminAuth, async (req, res) => {
    try {
        const actor = req.admin?.email || req.admin?.id || 'admin';
        const result = await adminFlagSubsidyForReview(req.params.slug, req.body || {}, actor);
        return res.status(result.statusCode || (result.ok ? 200 : 400)).json({
            success: result.ok,
            ...result
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to flag scheme for review' });
    }
});

router.get('/admin/schemes/:slug/history', requireAdminAuth, async (req, res) => {
    try {
        const hist = await getSubsidyHistory(req.params.slug);
        if (!hist.found) {
            return res.status(404).json({ success: false, error: 'Scheme not found' });
        }
        return res.json({ success: true, ...hist });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to load scheme history' });
    }
});

async function loadAuthenticatedFarmerAssistantContext(farmerId) {
    if (!farmerId) {
        return {
            farmerProfile: null,
            farmerCrops: [],
            profileAvailable: false,
            cropContextAvailable: true,
            cropContextError: null
        };
    }
    let farmerProfile = null;
    let profileAvailable = false;
    try {
        farmerProfile = await Farmer.findById(farmerId);
        profileAvailable = true;
    } catch (err) {
        console.warn('Subsidies farmer profile lookup failed:', err.message);
    }
    let farmerCrops = [];
    let cropContextAvailable = false;
    let cropContextError = null;
    try {
        const cropRes = await query(
            `SELECT id, crop_name, acres, sowing_date, created_at
             FROM farmer_crops
             WHERE farmer_id = $1
             ORDER BY created_at DESC NULLS LAST
             LIMIT 10`,
            [farmerId]
        );
        farmerCrops = cropRes.rows || [];
        cropContextAvailable = true;
    } catch (err) {
        console.warn('Subsidies farmer_crops lookup failed:', err.message);
        cropContextError = 'Saved farm crop records are temporarily unavailable.';
    }
    return { farmerProfile, farmerCrops, profileAvailable, cropContextAvailable, cropContextError };
}

// GET /api/subsidies/assistant-context (Private authenticated farmer context for personalized guidance)
router.get('/assistant-context', requireFarmerAuth, async (req, res) => {
    try {
        const { farmerProfile, farmerCrops, cropContextAvailable, cropContextError } = await loadAuthenticatedFarmerAssistantContext(req.farmerId);
        const unified = await notificationService.getUnifiedPreferences(req.farmerId);
        res.set('Cache-Control', 'no-store');
        return res.json({
            success: true,
            cropContextAvailable,
            ...(cropContextAvailable ? {} : { cropContextError }),
            farmerContext: {
                state: farmerProfile?.state || '',
                district: farmerProfile?.district || '',
                village: farmerProfile?.village || '',
                cropNames: cropContextAvailable ? farmerCrops.map(c => c.crop_name).filter(Boolean) : [],
                crops: cropContextAvailable
                    ? farmerCrops.map(c => ({
                        id: c.id,
                        cropName: c.crop_name,
                        acres: c.acres != null && !Number.isNaN(Number(c.acres)) ? Number(c.acres) : 0,
                        sowingDate: c.sowing_date || null
                    }))
                    : [],
                cropContextAvailable,
                ...(cropContextAvailable ? {} : { cropContextError }),
                schemeAlertsEnabled: unified?.preferences?.scheme_alerts === true
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: 'Failed to load farmer subsidies context.' });
    }
});

// Shared rate limiter for subsidies AI assistant: strictly caps anonymous IPs while keeping authenticated farmers responsive
const subsidiesAskLimiter = createSharedRateLimiter('rl_v1_subsidies_ask:', {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: (req) => (req.farmerId ? 60 : 15),
    keyGenerator: (req) => (req.farmerId ? `farmer_${req.farmerId}` : `anon_${ipKeyGenerator(req.ip || '0.0.0.0')}`),
    message: {
        success: false,
        error: 'Too many subsidy assistant requests. Please sign in or wait 15 minutes before trying again.'
    }
});

// POST /api/subsidies/ask (Grounded AI Subsidies & Schemes Q&A Assistant; supports 6 languages only)
router.post('/ask', optionalFarmerAuth, subsidiesAskLimiter, async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store');
        const body = req.body || {};
        const question = body.question;
        const schemeSlug = body.schemeSlug || null;
        const requestedLang = body.lang ? String(body.lang).toLowerCase().trim() : null;

        let effectiveLang = requestedLang || 'en';
        let farmerProfile = null;
        let farmerCrops = [];
        let cropContextAvailable = true;

        if (req.farmerId) {
            const ctx = await loadAuthenticatedFarmerAssistantContext(req.farmerId);
            farmerProfile = ctx.farmerProfile;
            farmerCrops = ctx.farmerCrops;
            cropContextAvailable = ctx.cropContextAvailable;
            if (!requestedLang) {
                const prefLang = await notificationService.getFarmerPreferredLanguage(req.farmerId);
                effectiveLang = ASSISTANT_SUPPORTED_LANGS.has(prefLang) ? prefLang : 'en';
            }
        }

        const selfContext = (body.selfContext && typeof body.selfContext === 'object' && !Array.isArray(body.selfContext))
            ? {
                state: body.selfContext.state ? String(body.selfContext.state).trim().slice(0, 60) : '',
                landSizeAcres: body.selfContext.landSizeAcres !== undefined ? String(body.selfContext.landSizeAcres).trim().slice(0, 20) : '',
                farmerCategory: body.selfContext.farmerCategory ? String(body.selfContext.farmerCategory).trim().slice(0, 40) : '',
                crop: body.selfContext.crop ? String(body.selfContext.crop).trim().slice(0, 40) : ''
            }
            : null;

        const result = await answerSubsidyQuestion({
            question,
            schemeSlug,
            lang: effectiveLang,
            farmerProfile,
            farmerCrops,
            cropContextAvailable,
            selfContext
        });

        if (!result.ok) {
            return res.status(result.statusCode || 400).json({
                success: false,
                unsupportedLanguage: Boolean(result.unsupportedLanguage),
                error: result.error
            });
        }

        return res.json({
            success: true,
            ...result
        });
    } catch (err) {
        console.error('Subsidies Ask Assistant Error:', err.message);
        return res.status(500).json({
            success: false,
            error: 'Unable to answer your subsidy question right now.'
        });
    }
});

// GET /api/subsidies
router.get('/', async (req, res) => {
    try {
        const rawCategory = String(req.query.category || 'all').toLowerCase().trim();
        const levelFilter = String(req.query.level || 'all').toLowerCase().trim();
        const stateFilter = String(req.query.state || '').toLowerCase().trim();
        const statusFilter = String(req.query.status || '').toUpperCase().trim();
        const includeExpired = String(req.query.includeExpired || '').toLowerCase() === 'true';
        const search = String(req.query.search || req.query.q || '').toLowerCase().trim();
        const lang = String(req.query.lang || 'en').toLowerCase().trim();

        const supportedLangs = new Set(['en', 'hi', 'te', 'kn', 'ta', 'ml']);
        if (!supportedLangs.has(lang)) {
            res.set('Cache-Control', 'no-store');
            return res.status(400).json({
                success: false,
                unavailable: true,
                unsupportedLanguage: true,
                error: 'Selected language is not supported for farmer subsidies.',
                schemes: []
            });
        }

        const catalog = await loadCurrentSubsidiesCatalog();
        const counts = {
            total: catalog.length,
            activeApplications: catalog.filter(s => ['ACTIVE', 'EXTENDED', 'ONGOING'].includes(s.applicationStatus)).length,
            upcoming: catalog.filter(s => s.applicationStatus === 'UPCOMING').length,
            expired: catalog.filter(s => s.applicationStatus === 'EXPIRED').length,
            ongoing: catalog.filter(s => s.applicationStatus === 'ONGOING').length,
            paused: catalog.filter(s => s.applicationStatus === 'PAUSED').length,
            discontinued: catalog.filter(s => s.applicationStatus === 'DISCONTINUED').length,
            underVerification: catalog.filter(s => s.applicationStatus === 'UNDER_VERIFICATION').length
        };

        let filtered = catalog;

        // Special view categories & combined filters
        const wantsExpiredOnly = rawCategory === 'expired' || statusFilter === 'EXPIRED';
        const wantsActiveOnly = rawCategory === 'active_applications' || statusFilter === 'OPEN';
        const wantsUpcomingOnly = rawCategory === 'upcoming' || statusFilter === 'UPCOMING';

        if (wantsExpiredOnly) {
            filtered = filtered.filter(s => s.applicationStatus === 'EXPIRED');
        } else if (wantsActiveOnly) {
            filtered = filtered.filter(s => ['ACTIVE', 'EXTENDED', 'ONGOING'].includes(s.applicationStatus));
        } else if (wantsUpcomingOnly) {
            filtered = filtered.filter(s => s.applicationStatus === 'UPCOMING');
        } else {
            // Disappear automatically from default Active/category listings after expiry
            if (!includeExpired && statusFilter !== 'ALL' && !SUBSIDY_LIFECYCLE_STATUSES.includes(statusFilter)) {
                filtered = filtered.filter(s => s.applicationStatus !== 'EXPIRED' && s.applicationStatus !== 'DISCONTINUED');
            }
            if (rawCategory === 'central') {
                filtered = filtered.filter(s => String(s.level || '').toLowerCase() === 'central');
            } else if (rawCategory === 'state') {
                filtered = filtered.filter(s => String(s.level || '').toLowerCase() === 'state');
            } else if (rawCategory && rawCategory !== 'all') {
                const targetCat = normalizeSubsidyCategory(rawCategory);
                filtered = filtered.filter(s => normalizeSubsidyCategory(s.category) === targetCat);
            }
        }

        if (levelFilter && levelFilter !== 'all') {
            filtered = filtered.filter(s => String(s.level || '').toLowerCase() === levelFilter);
        }

        if (statusFilter && statusFilter !== 'ALL' && statusFilter !== 'OPEN' && SUBSIDY_LIFECYCLE_STATUSES.includes(statusFilter)) {
            filtered = filtered.filter(s => String(s.applicationStatus || '').toUpperCase() === statusFilter);
        }

        if (stateFilter && stateFilter !== 'all') {
            filtered = filtered.filter(s => String(s.stateScope || '').toLowerCase().includes(stateFilter));
        }

        if (search) {
            const scoreSearchRelevance = (s) => {
                const name = String(s.name || '').toLowerCase();
                const slug = String(s.slug || '').toLowerCase();
                const schemeId = String(s.schemeId || '').toLowerCase();
                const keywords = Array.isArray(s.keywords) ? s.keywords.join(' ').toLowerCase() : '';
                const shortDesc = String(s.shortDescription || '').toLowerCase();
                const dept = String(s.department || '').toLowerCase();
                const bodyHay = [
                    s.benefits, s.eligibility, s.subsidyAmountOrPercent, s.stateScope,
                    s.sourceName, ...(s.requiredDocuments || [])
                ].join(' ').toLowerCase();

                if (name.includes(search)) return 5;
                if (slug.includes(search) || schemeId.includes(search)) return 4;
                if (keywords.includes(search)) return 3;
                if (shortDesc.includes(search) || dept.includes(search)) return 2;
                if (bodyHay.includes(search)) return 1;
                return 0;
            };
            filtered = filtered
                .map((s, idx) => ({ s, idx, score: scoreSearchRelevance(s) }))
                .filter(entry => entry.score > 0)
                .sort((a, b) => (b.score - a.score) || (a.idx - b.idx))
                .map(entry => entry.s);
        }

        const localized = await localizeSubsidies(filtered, lang);
        if (localized.translationStatus === 'partial' || localized.translationStatus === 'unavailable') {
            res.set('Cache-Control', 'no-store');
        }
        const syncStatus = await readSubsidySyncStatus();

        return res.json({
            success: true,
            schemes: localized.schemes,
            categories: SUBSIDY_CATEGORIES,
            lifecycleStatuses: SUBSIDY_LIFECYCLE_STATUSES,
            counts,
            persistenceMode: await getCurrentPersistenceMode(),
            totalCount: localized.schemes.length,
            language: lang,
            translationStatus: localized.translationStatus,
            translationUnavailable: Boolean(localized.translationUnavailable),
            translationNotice: localized.translationNotice,
            syncStatus: {
                ...syncStatus,
                nextScheduledAt: syncStatus?.nextScheduledAt || getNextDailySubsidiesScheduleIso()
            }
        });
    } catch (err) {
        console.error('Subsidies Route Error:', err.message);
        return res.status(500).json({
            success: false,
            unavailable: true,
            error: 'Unable to load government farmer subsidies right now.',
            schemes: []
        });
    }
});

module.exports = router;
