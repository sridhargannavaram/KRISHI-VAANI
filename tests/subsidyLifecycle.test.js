const assert = require('assert');
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const puppeteer = require('puppeteer-core');

process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'kv_test_jwt_secret_lifecycle_2026';

const db = require('../backend/config/db');
const Admin = require('../backend/models/Admin');
const Farmer = require('../backend/models/Farmer');
const notificationService = require('../backend/services/notificationService');
const { formatTemplate } = require('../backend/services/notificationTemplates');
const subsidiesRoutes = require('../backend/routes/subsidies');
const {
  SUBSIDY_CATEGORIES,
  SUBSIDY_LIFECYCLE_STATUSES,
  OFFICIAL_VERIFIED_SUBSIDIES,
  isTrustedOfficialExtensionSource,
  getIstDateKey,
  isDeadlineExpired,
  computeDeadlineCountdownDays,
  computeLifecycleStatus,
  evaluateSchemeLifecycle,
  loadCurrentSubsidiesCatalog,
  runDailySubsidiesSync,
  applyOfficialDeadlineExtension,
  prepareSubsidyLifecycleNotifications,
  getCurrentPersistenceMode,
  _clearInMemoryCacheForTests
} = require('../backend/services/subsidiesSyncService');

async function runLifecycleTests() {
  const results = [];
  const memCache = new Map();
  const farmerSubsidiesRows = new Map();
  const extensionHistoryRows = [];
  const statusHistoryRows = [];
  const syncLogs = [];
  const ADMIN_UUID = '00000000-0000-4000-8000-000000000101';
  const FARMER_A_UUID = '00000000-0000-4000-8000-000000000201';
  const FARMER_B_UUID = '00000000-0000-4000-8000-000000000202';
  const adminUsers = new Map([
    [ADMIN_UUID, { id: ADMIN_UUID, name: 'Test Govt Reviewer', email: 'reviewer@krishivaani.in', role: 'ADMIN', isActive: true }]
  ]);
  const farmerUsers = new Map([
    [FARMER_A_UUID, { id: FARMER_A_UUID, name: 'Crop Context Farmer A', state: 'Karnataka', district: 'Mysuru', village: 'Nanjangud', preferred_language: 'kn', isActive: true }],
    [FARMER_B_UUID, { id: FARMER_B_UUID, name: 'Empty Crop Farmer B', state: 'Telangana', district: 'Warangal', village: 'Hanamkonda', preferred_language: 'en', isActive: true }]
  ]);
  const farmerCropsStore = new Map([
    [FARMER_A_UUID, [{ id: 'crop-row-a1', crop_name: 'Tomato', acres: 2.5, sowing_date: '2026-10-15', created_at: '2026-10-15T06:00:00Z' }]],
    [FARMER_B_UUID, []]
  ]);
  let simulateFarmerCropsDbError = false;
  let capturedFarmerCropSql = [];
  let dispatchTargetFarmers = [];
  const recentAlertsDedupSet = new Set();

  const origPoolQuery = db.pool.query.bind(db.pool);
  const origAdminFindById = Admin.findById;
  const origFarmerFindById = Farmer.findById;
  const origAxiosGet = axios.get;
  const origAxiosPost = axios.post;
  const origGetUnifiedPrefs = notificationService.getUnifiedPreferences;
  const origIsDupAlert = notificationService.isDuplicateRecentAlert;

  const prevOrKey = process.env.OPENROUTER_API_KEY;
  const prevGemKey = process.env.GEMINI_API_KEY;
  const prevCronSecret = process.env.CRON_SECRET;
  process.env.OPENROUTER_API_KEY = 'mock_or_key_lifecycle';
  delete process.env.GEMINI_API_KEY;
  process.env.CRON_SECRET = 'test_lifecycle_cron_secret_2026';

  let simulateTranslationFailure = false;

  Admin.findById = async (id) => adminUsers.get(String(id)) || null;
  Farmer.findById = async (id) => farmerUsers.get(String(id)) || null;
  notificationService.getUnifiedPreferences = async (fId) => ({
    preferences: { weather_alerts: true, crop_alerts: true, mandi_alerts: true, scheme_alerts: true, sms_enabled: false, voice_call_enabled: false },
    alertPreferences: { weatherAlertsEnabled: true, cropAlertsEnabled: true, mandiAlertsEnabled: true },
    preferredLanguage: farmerUsers.get(String(fId))?.preferred_language || 'en'
  });
  notificationService.isDuplicateRecentAlert = async (fId, _title, type, _hours, meta) => {
    const key = `${fId}|${type}|${meta?.crop || ''}|${meta?.condition || ''}|${meta?.date || ''}`;
    if (recentAlertsDedupSet.has(key)) return true;
    recentAlertsDedupSet.add(key);
    return false;
  };

  db.pool.query = async (sql, params = []) => {
    const s = String(sql);
    const k = String(params[0] || '');

    if (s.includes('to_regclass') && s.includes('subsidy_extension_history')) {
      return { rows: [{ ready: true }], rowCount: 1 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && k === 'subsidies_sync_lock_v1') {
      return { rows: [{ key: k }], rowCount: 1 };
    }
    if (s.includes('SELECT payload FROM seasonal_cache')) {
      const hit = memCache.get(k);
      return hit ? { rows: [{ payload: hit.payload }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && params[1]) {
      memCache.set(k, { payload: JSON.parse(params[1]), expiresAt: params[2] });
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('INSERT INTO subsidy_extension_history')) {
      extensionHistoryRows.push({
        schemeSlug: params[0],
        previousDeadlineAt: params[1],
        previousDeadlineText: params[2],
        newDeadlineAt: params[3],
        newDeadlineText: params[4],
        announcementSource: params[5],
        announcementUrl: params[6],
        verifiedAt: params[7],
        recordedBy: params[8],
        notes: params[9],
        createdAt: new Date().toISOString()
      });
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('FROM subsidy_extension_history')) {
      return { rows: [...extensionHistoryRows], rowCount: extensionHistoryRows.length };
    }
    if (s.includes('INSERT INTO subsidy_status_history')) {
      statusHistoryRows.push({
        schemeSlug: params[0],
        previousStatus: params[1],
        newStatus: params[2],
        reason: params[3],
        triggerSource: params[4],
        changedBy: params[5],
        changedAt: new Date().toISOString()
      });
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('FROM subsidy_status_history')) {
      return { rows: [...statusHistoryRows], rowCount: statusHistoryRows.length };
    }
    if (s.includes('FROM farmer_subsidies')) {
      return { rows: [...farmerSubsidiesRows.values()], rowCount: farmerSubsidiesRows.size };
    }
    if (s.includes('INSERT INTO farmer_subsidies')) {
      farmerSubsidiesRows.set(params[0], {
        slug: params[0],
        schemeId: params[1],
        name: params[2],
        category: params[3],
        level: params[4],
        stateScope: params[5],
        department: params[6],
        shortDescription: params[7],
        eligibility: params[8],
        benefits: params[9],
        subsidyAmountOrPercent: params[10],
        maxAssistanceAmount: params[11],
        requiredDocuments: JSON.parse(params[12] || '[]'),
        applicationProcedure: params[13],
        applicationStartDate: params[14],
        applicationDeadline: params[15],
        applicationDeadlineAt: params[16],
        deadlineTimezone: params[17],
        deadlineHasExplicitTime: params[18],
        deadlineVerificationStatus: params[19],
        publicationStatus: params[20],
        acceptingApplications: params[21],
        officialWebsite: params[22],
        officialApplicationPortal: params[23],
        sourceName: params[24],
        applicationStatus: params[25],
        verificationStatus: params[27],
        lastVerifiedAt: params[28],
        portalHttpStatus: params[29],
        portalReachable: params[30],
        portalLastCheckedAt: params[31],
        portalContentChanged: params[32],
        portalContentHash: params[33],
        portalEtag: params[34],
        portalLastModified: params[35],
        referenceReviewedAt: params[36],
        eligibilityVerified: params[37],
        benefitsVerified: params[38],
        flaggedForReview: params[39],
        reviewNote: params[40],
        verifiedBy: params[41],
        contentHash: params[42],
        officialUpdates: JSON.parse(params[43] || '[]'),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('FROM farmer_crops')) {
      capturedFarmerCropSql.push(s);
      if (/land_area|area_unit|\bstatus\b|updated_at/i.test(s)) {
        throw new Error(`Invalid nonexistent column queried on farmer_crops: ${s}`);
      }
      if (simulateFarmerCropsDbError) {
        throw new Error('Simulated PostgreSQL error on farmer_crops');
      }
      const rows = farmerCropsStore.get(String(params[0])) || [];
      return { rows, rowCount: rows.length };
    }
    if (s.includes('FROM farmers f') && s.includes('np.scheme_alerts')) {
      return { rows: dispatchTargetFarmers, rowCount: dispatchTargetFarmers.length };
    }
    if (s.includes('INSERT INTO subsidy_sync_logs')) {
      syncLogs.push({ status: params[2], triggerSource: params[3] });
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  axios.get = async (url, cfg) => {
    const u = String(url);
    if (u.includes('pib.gov.in/RssMain.aspx')) {
      return {
        status: 200,
        data: `<?xml version="1.0"?><rss><channel><item><title>PMFBY farmer crop insurance enrollment notice</title><link>https://pib.gov.in/PR123</link><description>Crop insurance guidelines for Indian farmers</description><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>`
      };
    }
    if (/^https:\/\//i.test(u) && !u.includes('openrouter.ai')) {
      return { status: 200, headers: { etag: '"v-life-1"' }, data: '<html><body>Official Govt Portal</body></html>' };
    }
    return origAxiosGet(url, cfg);
  };

  axios.post = async (url, payload, cfg) => {
    if (String(url).includes('openrouter.ai/api/v1/chat/completions')) {
      if (simulateTranslationFailure) {
        const err = new Error('Simulated 429 rate limit');
        err.response = { status: 429 };
        throw err;
      }
      const prompt = (payload?.messages || []).map(m => m.content || '').join('\n');
      const mIdx = prompt.lastIndexOf('\nInput:\n');
      const inputJson = mIdx >= 0 ? JSON.parse(prompt.slice(mIdx + '\nInput:\n'.length).trim()) : [];
      const isTe = /telugu/i.test(prompt);
      const out = inputJson.map(entry => ({
        id: entry.id,
        n: isTe ? `తెలుగు పథకం (${entry.id})` : `हिंदी योजना (${entry.id})`,
        dp: isTe ? 'వ్యవసాయ శాఖ' : 'कृषि विभाग',
        d: isTe ? 'రైతులకు అధికారిక ప్రభుత్వ సహాయం.' : 'किसानों के लिए आधिकारिक सरकारी सहायता।',
        el: isTe ? 'భూమి ఉన్న రైతులు' : 'भूमिधारक किसान',
        b: isTe ? 'సబ్సిడీ ప్రయోజనం' : 'सब्सिडी लाभ',
        sub: isTe ? '50% వరకు సబ్సిడీ' : '50% तक सब्सिडी',
        ap: isTe ? 'అధికారిక పోర్టల్‌లో దరఖాస్తు చేయండి' : 'आधिकारिक पोर्टल पर आवेदन करें',
        dl: isTe ? 'చివరి తేదీ పోర్టల్‌లో చూడండి' : 'अंतिम तिथि पोर्टल पर देखें',
        st: isTe ? 'భారతదేశం అంతటా' : 'संपूर्ण भारत',
        docs: isTe ? 'ఆధార్ కార్డు | బ్యాంకు ఖాతా' : 'आधार कार्ड | बैंक खाता'
      }));
      return { data: { choices: [{ message: { content: JSON.stringify(out) } }] } };
    }
    return origAxiosPost(url, payload, cfg);
  };

  const app = express();
  app.use(express.json());
  app.use('/api/subsidies', subsidiesRoutes);
  const srv = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${srv.address().port}`;

  try {
    // 1. Migration 007 DDL + RLS verification
    const mig007Sql = fs.readFileSync(path.join(__dirname, '../backend/migrations/007_subsidy_lifecycle_and_history.sql'), 'utf8');
    const mig007Checksum = crypto.createHash('sha256').update(mig007Sql).digest('hex');
    for (const tbl of ['subsidy_extension_history', 'subsidy_status_history']) {
      assert(new RegExp(`CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+(?:public\\.)?${tbl}`, 'i').test(mig007Sql), `Migration 007 missing ${tbl}`);
      assert(new RegExp(`ALTER\\s+TABLE\\s+(?:public\\.)?${tbl}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i').test(mig007Sql), `Migration 007 must enable RLS on ${tbl}`);
      assert(new RegExp(`REVOKE\\s+ALL\\s+ON\\s+TABLE\\s+(?:public\\.)?${tbl}\\s+FROM\\s+PUBLIC,\\s*anon,\\s*authenticated`, 'i').test(mig007Sql), `Migration 007 must revoke public access on ${tbl}`);
    }
    assert(!/CREATE\s+POLICY/i.test(mig007Sql), 'Migration 007 must not add public policies');
    results.push({ test: 'migration_007_ddl_and_rls_security', pass: true, checksum: mig007Checksum });

    // 2. Verify all 6 categories, 8 statuses, and 26+ structured fields with zero fabricated ceilings
    assert.strictEqual(SUBSIDY_CATEGORIES.filter(c => c.id !== 'all').length, 6);
    assert.strictEqual(SUBSIDY_LIFECYCLE_STATUSES.length, 8);
    assert(OFFICIAL_VERIFIED_SUBSIDIES.length >= 18);
    for (const s of OFFICIAL_VERIFIED_SUBSIDIES) {
      const ev = evaluateSchemeLifecycle(s);
      for (const k of ['id', 'slug', 'name', 'category', 'level', 'stateScope', 'department', 'shortDescription', 'benefits', 'subsidyAmountOrPercent', 'eligibility', 'requiredDocuments', 'applicationProcedure', 'applicationDeadline', 'deadlineTimezone', 'deadlineVerificationStatus', 'publicationStatus', 'officialWebsite', 'officialApplicationPortal', 'sourceName', 'applicationStatus', 'referenceReviewedAt', 'lastUpdatedDate']) {
        assert(ev[k] !== undefined, `Missing structured field ${k} on ${s.slug}`);
      }
      assert(ev.maxAssistanceAmount === null || typeof ev.maxAssistanceAmount === 'string');
    }
    results.push({ test: 'structured_schema_6_categories_and_8_lifecycle_statuses', pass: true });

    // 3. Exact IST midnight & timezone lifecycle state machine tests
    assert.strictEqual(getIstDateKey(new Date('2026-12-28T18:29:59.000Z')), '2026-12-28');
    assert.strictEqual(getIstDateKey(new Date('2026-12-28T18:30:00.000Z')), '2026-12-29');

    const dateOnlyScheme = evaluateSchemeLifecycle({
      slug: 'test-date-only',
      name: 'Date Only Test',
      category: 'machinery',
      level: 'State',
      stateScope: 'Karnataka',
      officialWebsite: 'https://agrimachinery.nic.in/',
      sourceName: 'Test Dept',
      shortDescription: 'd', benefits: 'b', eligibility: 'e', requiredDocuments: ['Aadhaar'], applicationProcedure: 'p',
      applicationStartDate: '2026-12-01',
      applicationDeadlineAt: '2026-12-28',
      deadlineHasExplicitTime: false,
      deadlineVerified: true,
      deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE',
      applicationStatus: 'ACTIVE'
    }, new Date('2026-12-28T18:29:59.000Z')); // 23:59:59 IST on 28th
    assert.strictEqual(dateOnlyScheme.applicationStatus, 'ACTIVE', 'Must stay ACTIVE at 23:59:59 IST');
    assert.strictEqual(dateOnlyScheme.acceptingApplications, true);
    assert.strictEqual(isDeadlineExpired(dateOnlyScheme, new Date('2026-12-28T18:29:59.000Z')), false);

    const expiredAtIstMidnight = computeLifecycleStatus(dateOnlyScheme, new Date('2026-12-28T18:30:00.000Z')); // 00:00:00 IST on 29th
    assert.strictEqual(expiredAtIstMidnight.applicationStatus, 'EXPIRED', 'Must expire at 00:00:00 IST next day');
    assert.strictEqual(expiredAtIstMidnight.acceptingApplications, false);

    // Explicit time boundary
    const explicitTimeScheme = {
      applicationStartDate: '2026-12-01',
      applicationDeadlineAt: '2026-12-28T17:00:00+05:30',
      deadlineHasExplicitTime: true,
      deadlineVerified: true,
      deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE',
      applicationStatus: 'ACTIVE'
    };
    assert.strictEqual(isDeadlineExpired(explicitTimeScheme, new Date('2026-12-28T11:29:59.000Z')), false); // 16:59:59 IST
    assert.strictEqual(isDeadlineExpired(explicitTimeScheme, new Date('2026-12-28T11:30:01.000Z')), true); // 17:00:01 IST

    // Upcoming, Ongoing, Paused, Discontinued & Unverified deadlines
    const upcomingRes = computeLifecycleStatus({
      applicationStartDate: '2027-01-15',
      applicationDeadlineAt: '2027-02-15',
      deadlineVerified: true,
      deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE',
      applicationStatus: 'ACTIVE'
    }, new Date('2026-12-28T10:00:00Z'));
    assert.strictEqual(upcomingRes.applicationStatus, 'UPCOMING');
    assert.strictEqual(upcomingRes.acceptingApplications, false);

    const ongoingScheme = evaluateSchemeLifecycle({
      slug: 'pm-kisan-test', name: 'Ongoing', category: 'financial_assistance', level: 'Central', stateScope: 'All India',
      officialWebsite: 'https://pmkisan.gov.in/', sourceName: 'Gol', shortDescription: 'd', benefits: 'b', eligibility: 'e',
      requiredDocuments: ['Aadhaar'], applicationProcedure: 'p', applicationDeadline: 'Ongoing',
      deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE', deadlineVerified: true, applicationStatus: 'ONGOING'
    }, new Date('2029-05-01T00:00:00Z'));
    assert.strictEqual(ongoingScheme.applicationStatus, 'ONGOING');
    assert.strictEqual(ongoingScheme.daysRemaining, null, 'ONGOING scheme must not fabricate countdown');

    const unverifiedDeadline = evaluateSchemeLifecycle({
      slug: 'unverified-test', name: 'Unverified', category: 'machinery', level: 'State', stateScope: 'Odisha',
      officialWebsite: 'https://agri.odisha.gov.in/', sourceName: 'Odisha', shortDescription: 'd', benefits: 'b', eligibility: 'e',
      requiredDocuments: ['Aadhaar'], applicationProcedure: 'p', applicationDeadline: 'State portal window',
      applicationDeadlineAt: '2026-01-01', deadlineVerified: false, deadlineVerificationStatus: 'DEADLINE_VARIES_BY_STATE_SEASON',
      applicationStatus: 'ONGOING'
    }, new Date('2026-12-28T10:00:00Z'));
    assert.notStrictEqual(unverifiedDeadline.applicationStatus, 'EXPIRED', 'Unverified deadline must never auto-expire');
    assert.strictEqual(unverifiedDeadline.daysRemaining, null);
    assert(computeDeadlineCountdownDays({
      applicationDeadlineAt: '2026-12-31', deadlineVerified: true, deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE', applicationStatus: 'ACTIVE'
    }, new Date('2026-12-28T06:00:00+05:30')) >= 3);
    results.push({ test: 'ist_midnight_boundary_and_lifecycle_state_machine', pass: true });

    // 4. Admin Auth Enforcement + Create / Cron Expiry / Extension Guard / DB Restart Persistence
    const rUnauthAdmin = await axios.post(`${base}/api/subsidies/admin/schemes`, { slug: 'x' }, { validateStatus: () => true });
    assert.strictEqual(rUnauthAdmin.status, 401, 'Admin route must require JWT');

    const farmerToken = jwt.sign({ id: 999, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const rFarmerForbidden = await axios.post(`${base}/api/subsidies/admin/schemes`, { slug: 'x' }, {
      headers: { Authorization: `Bearer ${farmerToken}` }, validateStatus: () => true
    });
    assert.strictEqual(rFarmerForbidden.status, 403, 'Non-admin JWT must return 403');

    const legacyNumericAdminToken = jwt.sign({ id: 101, role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const rNumericAdminRejected = await axios.post(`${base}/api/subsidies/admin/schemes`, { slug: 'x' }, {
      headers: { Authorization: `Bearer ${legacyNumericAdminToken}` }, validateStatus: () => true
    });
    assert.strictEqual(rNumericAdminRejected.status, 401, 'Non-UUID admin JWT must return 401 per adminAuth UUID enforcement');

    const adminToken = jwt.sign({ id: ADMIN_UUID, role: 'ADMIN' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const adminHeaders = { Authorization: `Bearer ${adminToken}` };

    // Add a scheme whose deadline is already past -> cron expires it cleanly & removes from default Active list
    const rAdminCreate = await axios.post(`${base}/api/subsidies/admin/schemes`, {
      slug: 'state-seasonal-harvester-drive-2026',
      name: 'State Seasonal Harvester Window 2026',
      category: 'machinery',
      level: 'State',
      stateScope: 'Karnataka',
      department: 'Department of Agriculture, Karnataka',
      shortDescription: 'Verified seasonal machinery support window.',
      benefits: '40%-50% capital subsidy as per state SMAM guidelines.',
      subsidyAmountOrPercent: 'Up to 40%-50% as per state norms',
      eligibility: 'Registered Karnataka farmers.',
      requiredDocuments: ['Aadhaar', 'Land Record'],
      applicationProcedure: 'Apply via RSK / KKisan portal.',
      applicationStartDate: '2026-11-01',
      applicationDeadline: '2026-12-20',
      applicationDeadlineAt: '2026-12-20',
      deadlineHasExplicitTime: false,
      deadlineVerified: true,
      deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE',
      officialWebsite: 'https://kkisan.karnataka.gov.in/',
      sourceName: 'Karnataka Agri Dept',
      applicationStatus: 'ACTIVE'
    }, { headers: adminHeaders });
    assert.strictEqual(rAdminCreate.status, 201);
    assert.strictEqual(rAdminCreate.data.scheme.applicationStatus, 'EXPIRED');

    // Run cron twice -> preserves expired record cleanly without duplicate history spam
    const rCronA = await axios.post(`${base}/api/subsidies/sync-cron`, {}, { headers: { 'x-cron-secret': 'test_lifecycle_cron_secret_2026' } });
    assert.strictEqual(rCronA.status, 200);
    const rCronB = await axios.post(`${base}/api/subsidies/sync-cron`, {}, { headers: { 'x-cron-secret': 'test_lifecycle_cron_secret_2026' } });
    assert.strictEqual(rCronB.status, 200);
    const histAfterDuplicateCron = statusHistoryRows.filter(r => r.schemeSlug === 'state-seasonal-harvester-drive-2026');
    assert(histAfterDuplicateCron.length <= 1, 'Repeated cron runs must be idempotent for already-expired schemes');

    // Default active list must NOT contain expired scheme; category=expired MUST contain it
    const rActiveDefault = await axios.get(`${base}/api/subsidies?category=all&lang=en`);
    assert(!rActiveDefault.data.schemes.some(s => s.slug === 'state-seasonal-harvester-drive-2026'), 'Expired scheme must not appear in default Active list');
    const rExpiredTab = await axios.get(`${base}/api/subsidies?category=expired&lang=en`);
    assert(rExpiredTab.data.schemes.some(s => s.slug === 'state-seasonal-harvester-drive-2026'), 'Expired scheme must remain preserved in Expired Schemes tab');

    // Reject unofficial extension claim -> marks UNDER_VERIFICATION and does NOT extend deadline
    assert.strictEqual(isTrustedOfficialExtensionSource('https://example-blog.com/news'), false);
    assert.strictEqual(isTrustedOfficialExtensionSource('https://kkisan.karnataka.gov.in/notice'), true);

    const rBadExt = await axios.post(`${base}/api/subsidies/admin/schemes/state-seasonal-harvester-drive-2026/extend-deadline`, {
      newDeadlineAt: '2027-01-31',
      announcementSource: 'Unverified Blog',
      announcementUrl: 'https://random-farm-blog.com/rumor',
      officialVerified: false
    }, { headers: adminHeaders, validateStatus: () => true });
    assert.strictEqual(rBadExt.status, 400);
    assert.strictEqual(rBadExt.data.markedUnderVerification, true);
    assert.strictEqual(rBadExt.data.scheme.applicationStatus, 'UNDER_VERIFICATION');

    // Accept verified official extension -> transitions to EXTENDED + restores to Active listing + records history
    const futureYear = new Date().getUTCFullYear() + 1;
    const futureDeadline = `${futureYear}-03-31`;
    const rGoodExt = await axios.post(`${base}/api/subsidies/admin/schemes/state-seasonal-harvester-drive-2026/extend-deadline`, {
      newDeadlineAt: futureDeadline,
      newDeadlineText: `Extended up to 31 Mar ${futureYear}`,
      announcementSource: 'Department of Agriculture, Karnataka',
      announcementUrl: 'https://kkisan.karnataka.gov.in/Circular2026',
      notes: 'Official extension circular issued.',
      officialVerified: true
    }, { headers: adminHeaders });
    assert.strictEqual(rGoodExt.status, 200);
    assert.strictEqual(rGoodExt.data.scheme.applicationStatus, 'EXTENDED');
    assert(rGoodExt.data.scheme.daysRemaining > 0);
    assert(extensionHistoryRows.some(e => e.schemeSlug === 'state-seasonal-harvester-drive-2026' && e.newDeadlineAt === futureDeadline));

    // Simulate container cold start (clear in-memory cache + verify non-expiring seasonal_cache & PostgreSQL reload)
    _clearInMemoryCacheForTests();
    const persistMode = await getCurrentPersistenceMode();
    assert.strictEqual(persistMode, 'postgresql_tables');
    assert.strictEqual(memCache.get('farmer_subsidies_lifecycle_catalog_v1')?.expiresAt, '9999-12-31T23:59:59.000Z');
    const rAfterRestart = await axios.get(`${base}/api/subsidies/schemes/state-seasonal-harvester-drive-2026`);
    assert.strictEqual(rAfterRestart.status, 200);
    assert.strictEqual(rAfterRestart.data.scheme.applicationStatus, 'EXTENDED');
    assert(rAfterRestart.data.scheme.extensionHistory.length >= 1, 'Extension history must persist across cold start');
    results.push({ test: 'admin_auth_official_extension_guard_cron_expiry_and_cold_start_persistence', pass: true });

    // 5. Combined API filters + strict regional translation behavior (no English leak on failure)
    const rCombined = await axios.get(`${base}/api/subsidies?level=State&state=Karnataka&status=EXTENDED&lang=en`);
    assert(rCombined.data.schemes.some(s => s.slug === 'state-seasonal-harvester-drive-2026'));

    const rTeOk = await axios.get(`${base}/api/subsidies?category=machinery&lang=te`);
    assert.strictEqual(rTeOk.status, 200);
    assert.strictEqual(rTeOk.data.language, 'te');
    assert(rTeOk.data.schemes.length >= 1);
    assert(/[\u0C00-\u0C7F]/.test(rTeOk.data.schemes[0].name), 'Telugu response must contain Telugu text');

    simulateTranslationFailure = true;
    const rKnFail = await axios.get(`${base}/api/subsidies?category=machinery&lang=kn`);
    assert.strictEqual(rKnFail.status, 200);
    assert.strictEqual(rKnFail.data.translationUnavailable, true);
    assert.strictEqual(rKnFail.data.schemes.length, 0, 'Must never silently leak untranslated English schemes for regional language');
    simulateTranslationFailure = false;
    results.push({ test: 'combined_filters_and_zero_english_fallback_on_regional_failure', pass: true });

    // 6. Lifecycle notification helper respects dry-run, preferences flag, and event deduplication
    const transitionInput = {
      slug: rGoodExt.data.scheme.slug,
      name: rGoodExt.data.scheme.name,
      stateScope: rGoodExt.data.scheme.stateScope,
      previousStatus: 'EXPIRED',
      newStatus: 'EXTENDED',
      applicationDeadlineAt: rGoodExt.data.scheme.applicationDeadlineAt,
      daysRemaining: rGoodExt.data.scheme.daysRemaining,
      deadlineVerified: true,
      deadlineKey: rGoodExt.data.scheme.applicationDeadlineAt
    };
    const notifCandidates = prepareSubsidyLifecycleNotifications([transitionInput, transitionInput], { dryRun: true });
    assert.strictEqual(notifCandidates.length, 1, 'Duplicate transition must be deduplicated');
    assert.strictEqual(notifCandidates[0].templateKey, 'SUBSIDY_DEADLINE_EXTENDED');
    assert.strictEqual(notifCandidates[0].dryRun, true);
    assert.strictEqual(notifCandidates[0].respectPreferences, true);
    results.push({ test: 'subsidy_lifecycle_notification_dry_run_and_dedup', pass: true });

    // 6b. Automated Cron Transitions (UPCOMING -> ACTIVE & ACTIVE -> EXPIRED even with warm cache + repeated-run idempotency + invalid dates + 6-lang templates)
    const upcomingOpenStart = '2027-02-01';
    const upcomingOpenDeadline = '2027-02-28';
    const createUpcoming = await axios.post(`${base}/api/subsidies/admin/schemes`, {
      slug: 'lifecycle-auto-window-test-2027',
      name: 'Lifecycle Auto Window Test Scheme',
      category: 'machinery',
      level: 'Central',
      stateScope: 'All India',
      department: 'MoA&FW',
      shortDescription: 'Lifecycle transition verification scheme.',
      benefits: '50% subsidy on precision planter.',
      eligibility: 'Registered Indian farmers.',
      requiredDocuments: ['Aadhaar'],
      applicationProcedure: 'Apply online via agri portal.',
      applicationStartDate: upcomingOpenStart,
      applicationDeadline: '28 Feb 2027',
      applicationDeadlineAt: upcomingOpenDeadline,
      deadlineHasExplicitTime: false,
      deadlineVerified: true,
      deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE',
      officialWebsite: 'https://agrimachinery.nic.in/',
      sourceName: 'MoA&FW'
    }, { headers: adminHeaders });
    assert.strictEqual(createUpcoming.status, 201);
    assert.strictEqual(createUpcoming.data.scheme.applicationStatus, 'UPCOMING');

    dispatchTargetFarmers = [
      { id: FARMER_A_UUID, state: 'Karnataka', district: 'Mysuru', preferred_language: 'kn' }
    ];
    recentAlertsDedupSet.clear();
    const statusCountBeforeOpen = statusHistoryRows.filter(r => r.schemeSlug === 'lifecycle-auto-window-test-2027').length;

    // Warm memory cache AT active time BEFORE cron runs (simulates GET traffic right after opening midnight)
    const activeWindowDate = new Date('2027-02-05T06:30:00+05:30');
    const preWarmedActiveCatalog = await loadCurrentSubsidiesCatalog({ now: activeWindowDate });
    const warmedTarget = preWarmedActiveCatalog.find(s => s.slug === 'lifecycle-auto-window-test-2027');
    assert.strictEqual(warmedTarget?.applicationStatus, 'ACTIVE', 'Read path must see ACTIVE after startDate');

    // Now run daily cron: MUST still see persisted UPCOMING -> ACTIVE transition & generate SUBSIDY_SCHEME_OPENED
    const openSyncRes = await runDailySubsidiesSync({ triggerSource: 'vercel-cron', now: activeWindowDate });
    assert.strictEqual(openSyncRes.status, 'SUCCESS');
    assert(openSyncRes.preparedNotificationCount >= 1, 'UPCOMING -> ACTIVE transition must generate SUBSIDY_SCHEME_OPENED notification');
    assert(openSyncRes.notificationsSimulated >= 1, 'Dry-run cron must simulate opted-in farmer notification');
    const openHist = statusHistoryRows.filter(r => r.schemeSlug === 'lifecycle-auto-window-test-2027' && r.previousStatus === 'UPCOMING' && r.newStatus === 'ACTIVE');
    assert.strictEqual(openHist.length, 1, 'UPCOMING -> ACTIVE status history transition must be recorded');
    assert.strictEqual(statusHistoryRows.filter(r => r.schemeSlug === 'lifecycle-auto-window-test-2027').length, statusCountBeforeOpen + 1);

    // Repeat cron run while still ACTIVE (daysRemaining > 7) -> zero new transitions or duplicate notifications
    const repeatActiveRes = await runDailySubsidiesSync({ triggerSource: 'vercel-cron', now: new Date('2027-02-06T06:30:00+05:30') });
    assert.strictEqual(repeatActiveRes.preparedNotificationCount, 0, 'Repeat sync without lifecycle transition must not emit notifications');
    assert.strictEqual(repeatActiveRes.notificationsSimulated, 0);

    // Warm memory cache AFTER IST expiry midnight BEFORE cron runs, then run cron -> MUST detect ACTIVE -> EXPIRED
    const expiredWindowDate = new Date('2027-03-01T06:30:00+05:30');
    await loadCurrentSubsidiesCatalog({ now: expiredWindowDate });
    const expireSyncRes = await runDailySubsidiesSync({ triggerSource: 'vercel-cron', now: expiredWindowDate });
    assert(expireSyncRes.schemesExpiredNow >= 1, 'ACTIVE -> EXPIRED transition must increment schemesExpiredNow');
    assert(expireSyncRes.preparedNotificationCount >= 1, 'ACTIVE -> EXPIRED transition must generate SUBSIDY_WINDOW_CLOSED notification');
    const expireHist = statusHistoryRows.filter(r => r.schemeSlug === 'lifecycle-auto-window-test-2027' && r.previousStatus === 'ACTIVE' && r.newStatus === 'EXPIRED');
    assert.strictEqual(expireHist.length, 1, 'ACTIVE -> EXPIRED transition must be recorded');

    // Repeat cron run while already EXPIRED -> schemesExpiredNow === 0 and zero duplicate alerts
    const repeatExpireRes = await runDailySubsidiesSync({ triggerSource: 'vercel-cron', now: new Date('2027-03-02T06:30:00+05:30') });
    assert.strictEqual(repeatExpireRes.schemesExpiredNow, 0, 'Repeated cron on already expired scheme must not re-expire');
    assert.strictEqual(repeatExpireRes.preparedNotificationCount, 0, 'Repeated cron on already expired scheme must not emit duplicate close alerts');

    // Missing / invalid application dates safety + Invalid `now`
    const invalidDateEval = evaluateSchemeLifecycle({
      slug: 'invalid-date-test',
      name: 'Invalid Date Safe Test',
      category: 'machinery',
      level: 'Central',
      stateScope: 'All India',
      officialWebsite: 'https://agrimachinery.nic.in/',
      sourceName: 'Test',
      shortDescription: 'd', benefits: 'b', eligibility: 'e', requiredDocuments: ['Aadhaar'], applicationProcedure: 'p',
      applicationStartDate: '2026-02-31',
      applicationDeadlineAt: '2026-13-45',
      deadlineVerified: true,
      deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE',
      applicationStatus: 'ONGOING'
    }, new Date('not-a-real-date'));
    assert.notStrictEqual(invalidDateEval.applicationStatus, 'EXPIRED', 'Invalid dates must never trigger false expiry');
    assert.strictEqual(invalidDateEval.daysRemaining, null);

    // Verify all 6-language notification templates remain valid
    for (const tplKey of ['SUBSIDY_SCHEME_OPENED', 'SUBSIDY_WINDOW_CLOSED']) {
      for (const lg of ['en', 'hi', 'te', 'kn', 'ta', 'ml']) {
        const rendered = formatTemplate(tplKey, lg, { schemeName: 'Test Scheme', deadlineText: '28 Feb 2027', daysRemaining: '3' });
        assert(rendered && rendered.title && rendered.body, `Missing 6-lang template ${tplKey}/${lg}`);
      }
    }
    dispatchTargetFarmers = [];
    results.push({ test: 'cron_upcoming_to_active_and_active_to_expired_transitions_and_invalid_dates', pass: true });

    // 6c. Subsidies Assistant farmer_crops SQL schema correctness, isolation, empty list, & DB error honesty
    const tokFarmerA = jwt.sign({ id: FARMER_A_UUID, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const tokFarmerB = jwt.sign({ id: FARMER_B_UUID, role: 'FARMER' }, process.env.JWT_SECRET, { expiresIn: '1h' });

    const rCtxA = await axios.get(`${base}/api/subsidies/assistant-context?farmerId=${FARMER_B_UUID}`, {
      headers: { Authorization: `Bearer ${tokFarmerA}` }
    });
    assert.strictEqual(rCtxA.status, 200);
    assert.strictEqual(rCtxA.data.cropContextAvailable, true);
    assert.deepStrictEqual(rCtxA.data.farmerContext.cropNames, ['Tomato'], 'Must load Farmer A crop_name cleanly');
    assert.strictEqual(rCtxA.data.farmerContext.crops[0].acres, 2.5, 'Must map acres column cleanly');

    const rCtxB = await axios.get(`${base}/api/subsidies/assistant-context?farmerId=${FARMER_A_UUID}`, {
      headers: { Authorization: `Bearer ${tokFarmerB}` }
    });
    assert.strictEqual(rCtxB.status, 200);
    assert.strictEqual(rCtxB.data.cropContextAvailable, true);
    assert.deepStrictEqual(rCtxB.data.farmerContext.cropNames, [], 'Farmer B must get empty crop list and never access Farmer A crops');
    assert.strictEqual(rCtxB.data.farmerContext.state, 'Telangana');

    // Simulate DB error on farmer_crops -> assistant-context must report cropContextAvailable:false, /ask must still work
    simulateFarmerCropsDbError = true;
    const rCtxErr = await axios.get(`${base}/api/subsidies/assistant-context`, {
      headers: { Authorization: `Bearer ${tokFarmerA}` }
    });
    assert.strictEqual(rCtxErr.status, 200);
    assert.strictEqual(rCtxErr.data.cropContextAvailable, false, 'DB failure must set cropContextAvailable=false instead of pretending 0 crops');
    assert(rCtxErr.data.cropContextError, 'DB failure must surface safe unavailability indicator');

    const rAskOnCropErr = await axios.post(`${base}/api/subsidies/ask`, {
      question: 'Am I eligible for PM-KISAN benefits?',
      lang: 'en'
    }, { headers: { Authorization: `Bearer ${tokFarmerA}` } });
    assert.strictEqual(rAskOnCropErr.status, 200);
    assert.strictEqual(rAskOnCropErr.data.success, true);
    assert.strictEqual(rAskOnCropErr.data.cropContextAvailable, false);
    assert(Array.isArray(rAskOnCropErr.data.citations) && rAskOnCropErr.data.citations.length >= 1);
    simulateFarmerCropsDbError = false;
    assert(capturedFarmerCropSql.length >= 4, 'Expected farmer_crops SQL executions');
    results.push({ test: 'assistant_farmer_crops_schema_isolation_empty_and_db_error_honesty', pass: true });

    // 7. Browser UI test on Extended & Expired tabs + countdown & View Details modal
    const chromePath = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    ].find(p => fs.existsSync(p));
    assert(chromePath, 'Chrome/Edge required');

    // Add another permanently expired scheme to test Expired Schemes tab visibility
    await axios.post(`${base}/api/subsidies/admin/schemes`, {
      slug: 'archive-expired-demo-scheme',
      name: 'Archived Kharif Input Rebate 2025',
      category: 'seeds_inputs',
      level: 'State',
      stateScope: 'Maharashtra',
      department: 'Department of Agriculture, Maharashtra',
      shortDescription: 'Historical seed assistance round.',
      benefits: 'Certified seed distribution support.',
      eligibility: 'Registered farmers.',
      requiredDocuments: ['Aadhaar'],
      applicationProcedure: 'Applied via MahaDBT.',
      applicationStartDate: '2025-05-01',
      applicationDeadline: '2025-07-31',
      applicationDeadlineAt: '2025-07-31',
      deadlineVerified: true,
      deadlineVerificationStatus: 'VERIFIED_FIXED_DEADLINE',
      officialWebsite: 'https://mahadbt.maharashtra.gov.in/',
      sourceName: 'MahaDBT'
    }, { headers: adminHeaders });

    const feDir = path.join(__dirname, '../frontend');
    const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
    const uiSrv = http.createServer((req, res) => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      if (u.pathname.startsWith('/api/subsidies')) {
        return axios.get(`${base}${u.pathname}${u.search}`, { validateStatus: () => true })
          .then(r => { res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r.data)); })
          .catch(() => { res.writeHead(500); res.end('{}'); });
      }
      if (u.pathname.startsWith('/api/')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, notifications: [], unreadCount: 0 }));
      }
      const fp = path.join(feDir, (u.pathname === '/' ? '/index.html' : u.pathname).replace(/^\/+/, ''));
      if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': mime[path.extname(fp)] || 'application/octet-stream' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(resolve => uiSrv.listen(0, '127.0.0.1', resolve));
    const uiBase = `http://127.0.0.1:${uiSrv.address().port}`;
    const browser = await puppeteer.launch({ executablePath: chromePath, headless: true, args: ['--no-sandbox'] });
    try {
      const page = await browser.newPage();
      await page.setRequestInterception(true);
      page.on('request', req => {
        const u = req.url();
        if (u.startsWith('http://localhost:4000/api/')) return req.continue({ url: u.replace('http://localhost:4000', uiBase) });
        if (u.startsWith(uiBase) || u.startsWith('data:')) return req.continue();
        return req.abort();
      });
      await page.setViewport({ width: 1280, height: 800 });
      await page.goto(`${uiBase}/subsidies.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.waitForFunction(() => document.querySelectorAll('#subsidiesGrid .subsidy-card').length >= 17, { timeout: 10000 });

      const uiState = await page.evaluate(() => ({
        extendedCardHasCountdown: Boolean(document.querySelector('[data-slug="state-seasonal-harvester-drive-2026"] .sub-countdown-pill')),
        ongoingCardNoCountdown: !document.querySelector('[data-slug="pm-kisan-samman-nidhi"] .sub-countdown-pill'),
        archivedHiddenByDefault: !document.querySelector('[data-slug="archive-expired-demo-scheme"]')
      }));
      assert(uiState.extendedCardHasCountdown, 'Verified extended scheme must render days-remaining countdown');
      assert(uiState.ongoingCardNoCountdown, 'Ongoing scheme without fixed date must NOT show fabricated countdown');
      assert(uiState.archivedHiddenByDefault, 'Expired scheme must be hidden from default All Schemes tab');

      await page.click('#expiredSchemesTabBtn');
      await page.waitForFunction(() => Boolean(document.querySelector('[data-slug="archive-expired-demo-scheme"]')), { timeout: 5000 });

      await page.click('#subsidyCategoryTabs [data-cat="machinery"]');
      await page.waitForFunction(() => Boolean(document.querySelector('[data-slug="state-seasonal-harvester-drive-2026"] .subsidy-detail-btn')), { timeout: 5000 });
      await page.click('[data-slug="state-seasonal-harvester-drive-2026"] .subsidy-detail-btn');
      await page.waitForFunction(() => document.getElementById('subsidyDetailModal')?.style.display === 'flex', { timeout: 5000 });
      const modalText = await page.evaluate(() => document.getElementById('subsidyDetailModalBody')?.innerText || '');
      assert(modalText.includes('EXTENDED') || /Extended/i.test(modalText), 'Modal must show EXTENDED status');
      assert(modalText.includes('Karnataka') && modalText.includes('Official extension circular'), 'Modal must display extension history');
      if (process.env.SCREENSHOT_DIR) {
        await page.screenshot({ path: path.join(path.resolve(process.env.SCREENSHOT_DIR), 'subsidies_lifecycle_modal_desktop.png') });
      }
      results.push({ test: 'browser_lifecycle_countdown_expired_tab_and_modal', pass: true });
    } finally {
      await browser.close();
      uiSrv.close();
    }
  } finally {
    notificationService.getUnifiedPreferences = origGetUnifiedPrefs;
    notificationService.isDuplicateRecentAlert = origIsDupAlert;
    Farmer.findById = origFarmerFindById;
    axios.post = origAxiosPost;
    axios.get = origAxiosGet;
    Admin.findById = origAdminFindById;
    db.pool.query = origPoolQuery;
    srv.close();
    if (prevOrKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevOrKey;
    if (prevGemKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemKey;
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  }

  console.log('PASS [SUBSIDY_LIFECYCLE_SUITE]', JSON.stringify(results, null, 2));
}

runLifecycleTests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('SUBSIDY LIFECYCLE SUITE FAILED:', err);
    process.exit(1);
  });
