const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { requireAdminAuth } = require('../middleware/adminAuth');
const {
    SUBSIDY_CATEGORIES,
    SUBSIDY_LIFECYCLE_STATUSES,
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
        return res.status(result.status === 'FAILED' ? 500 : 200).json({
            success: result.status !== 'FAILED',
            ...result
        });
    } catch (err) {
        return res.status(500).json({
            success: false,
            error: 'Failed to execute Farmer Subsidies sync',
            message: err?.message || 'Unknown error'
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

        const supportedLangs = new Set(['en', 'hi', 'te', 'kn', 'ta', 'ml', 'mr']);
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
            filtered = filtered.filter(s => {
                const hay = [
                    s.name, s.shortDescription, s.eligibility, s.benefits, s.department,
                    s.subsidyAmountOrPercent, s.stateScope, s.sourceName, ...(s.requiredDocuments || []), ...(s.keywords || [])
                ].join(' ').toLowerCase();
                return hay.includes(search);
            });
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
