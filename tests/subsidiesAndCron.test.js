const assert = require('assert');
const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const puppeteer = require('puppeteer-core');

process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';

const db = require('../backend/config/db');
const subsidiesRoutes = require('../backend/routes/subsidies');
const {
  parsePibRssItems,
  SUBSIDY_CATEGORIES,
  SUBSIDY_MEM_CACHE_TTL_MS,
  _clearInMemoryCacheForTests
} = require('../backend/services/subsidiesSyncService');

const ALL_SIX_LANGS = ['en', 'hi', 'te', 'kn', 'ta', 'ml'];
const LANG_SAMPLES = {
  hi: ['प्रधानमंत्री किसान सम्मान निधि', 'किसानों को वार्षिक ₹6,000 सहायता', 'भूमिधारक किसान परिवार', '₹6,000 प्रति वर्ष', 'आधिकारिक पोर्टल पर पंजीकरण', 'निरंतर नामांकन', 'संपूर्ण भारत', 'आधार कार्ड | भूमि अभिलेख'],
  te: ['ప్రధాన మంత్రి కిసాన్ సమ్మాన్ నిధి', 'రైతులకు వార్షిక ₹6,000 ఆర్థిక సహాయం', 'భూమి ఉన్న రైతు కుటుంబాలు', 'సంవత్సరానికి ₹6,000', 'అధికారిక పోర్టల్‌లో నమోదు', 'నిరంతర నమోదు', 'భారతదేశం అంతటా', 'ఆధార్ కార్డు | భూమి రికార్డు'],
  kn: ['ಪ್ರಧಾನ ಮಂತ್ರಿ ಕಿಸಾನ್ ಸಮ್ಮಾನ್ ನಿಧಿ', 'ರೈತರಿಗೆ ವಾರ್ಷಿಕ ₹6,000 ನೆರವು', 'ಭೂಮಿ ಹೊಂದಿರುವ ರೈತ ಕುಟುಂಬಗಳು', 'ವರ್ಷಕ್ಕೆ ₹6,000', 'ಅಧಿಕೃತ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ನೋಂದಣಿ', 'ನಿರಂತರ ನೋಂದಣಿ', 'ಭಾರತದಾದ್ಯಂತ', 'ಆಧಾರ್ ಕಾರ್ಡ್ | ಭೂ ದಾಖಲೆ'],
  ta: ['பிரதம மந்திரி கிசான் சம்மான் நிதி', 'விவசாயிகளுக்கு ஆண்டுக்கு ₹6,000 உதவி', 'நிலம் வைத்திருக்கும் விவசாய குடும்பங்கள்', 'ஆண்டுக்கு ₹6,000', 'அதிகாரப்பூர்வ தளத்தில் பதிவு', 'தொடர் பதிவு', 'இந்தியா முழுவதும்', 'ஆதார் அட்டை | நில ஆவணம்'],
  ml: ['പ്രധാനമന്ത്രി കിസാൻ സമ്മാൻ നിധി', 'കർഷകർക്ക് വാർഷിക ₹6,000 സഹായം', 'കൃഷിഭൂമിയുള്ള കർഷക കുടുംബങ്ങൾ', 'വർഷം ₹6,000', 'ഔദ്യോഗിക പോർട്ടലിൽ രജിസ്ട്രേഷൻ', 'തുടർച്ചയായ രജിസ്ട്രേഷൻ', 'ഇന്ത്യയിലുടനീളം', 'ആധാർ കാർഡ് | ഭൂമി രേഖ']
};

function detectPromptLang(prompt) {
  const lower = String(prompt || '').toLowerCase();
  if (lower.includes('hindi script')) return 'hi';
  if (lower.includes('telugu script')) return 'te';
  if (lower.includes('kannada script')) return 'kn';
  if (lower.includes('tamil script')) return 'ta';
  if (lower.includes('malayalam script')) return 'ml';
  return 'hi';
}

async function runTests() {
  const results = [];
  const memDb = new Map();
  const origPoolQuery = db.pool.query.bind(db.pool);
  const origAxiosGet = axios.get;
  const origAxiosPost = axios.post;

  const prevOrKey = process.env.OPENROUTER_API_KEY;
  const prevGemKey = process.env.GEMINI_API_KEY;
  const prevCronSecret = process.env.CRON_SECRET;
  process.env.OPENROUTER_API_KEY = 'mock_or_key_subsidies';
  delete process.env.GEMINI_API_KEY;
  process.env.CRON_SECRET = 'test_subsidies_cron_secret_xyz';

  let simulateMissing006Tables = false;
  const farmerSubsidiesRows = new Map();
  const subsidySyncLogRows = [];
  let subsidiesTableSelects = 0;
  let subsidiesTableUpserts = 0;

  db.pool.query = async (sql, params = []) => {
    const s = String(sql);
    const k = String(params[0] || '');
    if (s.includes('INSERT INTO seasonal_cache') && k === 'subsidies_sync_lock_v1') {
      return { rows: [{ key: k }], rowCount: 1 };
    }
    if (s.includes('SELECT payload FROM seasonal_cache')) {
      const hit = memDb.get(k);
      return hit ? { rows: [{ payload: hit }], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (s.includes('INSERT INTO seasonal_cache') && params[1]) {
      try { memDb.set(k, JSON.parse(params[1])); } catch (_) {}
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('FROM subsidy_extension_history')) {
      return { rows: [], rowCount: 0 };
    }
    if (s.includes('FROM subsidy_status_history')) {
      return { rows: [], rowCount: 0 };
    }
    if (s.includes('FROM farmer_subsidies')) {
      if (simulateMissing006Tables) {
        const err = new Error('relation "farmer_subsidies" does not exist');
        err.code = '42P01';
        throw err;
      }
      subsidiesTableSelects++;
      return { rows: [...farmerSubsidiesRows.values()], rowCount: farmerSubsidiesRows.size };
    }
    if (s.includes('INSERT INTO farmer_subsidies')) {
      if (simulateMissing006Tables) {
        const err = new Error('relation "farmer_subsidies" does not exist');
        err.code = '42P01';
        throw err;
      }
      subsidiesTableUpserts++;
      if (s.includes('scheme_id')) {
        farmerSubsidiesRows.set(params[0], {
          slug: params[0], schemeId: params[1], name: params[2], category: params[3], level: params[4],
          stateScope: params[5], department: params[6], shortDescription: params[7], eligibility: params[8],
          benefits: params[9], subsidyAmountOrPercent: params[10], maxAssistanceAmount: params[11],
          requiredDocuments: JSON.parse(params[12] || '[]'),
          applicationProcedure: params[13], applicationStartDate: params[14],
          applicationDeadline: params[15], applicationDeadlineAt: params[16],
          deadlineTimezone: params[17], deadlineHasExplicitTime: params[18],
          deadlineVerificationStatus: params[19], publicationStatus: params[20],
          acceptingApplications: params[21], officialWebsite: params[22],
          officialApplicationPortal: params[23], sourceName: params[24],
          applicationStatus: params[25], verificationStatus: params[27],
          lastVerifiedAt: params[28], portalHttpStatus: params[29],
          portalReachable: params[30], portalLastCheckedAt: params[31],
          portalContentChanged: params[32], portalContentHash: params[33],
          portalEtag: params[34], portalLastModified: params[35],
          referenceReviewedAt: params[36], eligibilityVerified: params[37],
          benefitsVerified: params[38], flaggedForReview: params[39],
          reviewNote: params[40], verifiedBy: params[41],
          contentHash: params[42], officialUpdates: JSON.parse(params[43] || '[]')
        });
      } else {
        farmerSubsidiesRows.set(params[0], {
          slug: params[0], name: params[1], category: params[2], level: params[3],
          stateScope: params[4], shortDescription: params[5], eligibility: params[6],
          benefits: params[7], requiredDocuments: JSON.parse(params[8] || '[]'),
          applicationProcedure: params[9], applicationDeadline: params[10],
          applicationStatus: params[11], officialWebsite: params[12], sourceName: params[13],
          verificationStatus: params[14], lastVerifiedAt: params[15],
          portalHttpStatus: params[16], contentHash: params[17],
          officialUpdates: JSON.parse(params[18] || '[]')
        });
      }
      return { rows: [], rowCount: 1 };
    }
    if (s.includes('INSERT INTO subsidy_sync_logs')) {
      if (simulateMissing006Tables) {
        const err = new Error('relation "subsidy_sync_logs" does not exist');
        err.code = '42P01';
        throw err;
      }
      subsidySyncLogRows.push({ startedAt: params[0], status: params[2], triggerSource: params[3] });
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  };

  let pibFeedCall = 0;
  let portalPageVariant = 'v1';
  let forceUnreachableSlugHost = null;
  const portalAttemptCounts = new Map();
  axios.get = async (url, cfg) => {
    const sUrl = String(url);
    if (sUrl.includes('pib.gov.in/RssMain.aspx')) {
      pibFeedCall++;
      const xml = `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>PIB</title>
        <item><title>PM-KISAN installment update for landholding Indian farmers</title><link>https://pib.gov.in/PressReleasePage.aspx?PRID=2099001</link><description>Department of Agriculture confirms DBT transfer under PM-KISAN scheme.</description><pubDate>${new Date().toUTCString()}</pubDate></item>
        <item><title>PMFBY crop insurance Kharif enrollment advisory</title><link>https://pib.gov.in/PressReleasePage.aspx?PRID=2099002</link><description>Farmers advised to check state cut-off dates on pmfby.gov.in.</description><pubDate>${new Date().toUTCString()}</pubDate></item>
        <item><title>Unrelated non-agri metro rail inauguration event</title><link>https://pib.gov.in/PressReleasePage.aspx?PRID=2099099</link><description>Urban transit ceremony.</description><pubDate>${new Date().toUTCString()}</pubDate></item>
      </channel></rss>`;
      return { status: 200, data: xml };
    }
    if (/^https:\/\//i.test(sUrl) && !sUrl.includes('openrouter.ai') && !sUrl.includes('generativelanguage')) {
      portalAttemptCounts.set(sUrl, (portalAttemptCounts.get(sUrl) || 0) + 1);
      if (forceUnreachableSlugHost && sUrl.includes(forceUnreachableSlugHost)) {
        const err = new Error('Simulated timeout');
        err.code = 'ECONNABORTED';
        throw err;
      }
      const body = (portalPageVariant === 'v2' && sUrl.includes('pmkisan.gov.in'))
        ? '<html><body>Official PM-KISAN Portal — New 20th Installment Guidelines Published</body></html>'
        : `<html><body>Official Portal (${portalPageVariant})</body></html>`;
      return {
        status: 200,
        headers: { etag: `"etag-${portalPageVariant}"` },
        data: body
      };
    }
    return origAxiosGet(url, cfg);
  };

  let translationPostCalls = 0;
  axios.post = async (url, payload, cfg) => {
    if (String(url).includes('openrouter.ai/api/v1/chat/completions')) {
      translationPostCalls++;
      const prompt = (payload?.messages || []).map(m => m.content || '').join('\n');
      const lang = detectPromptLang(prompt);
      const [n, d, el, b, ap, dl, st, docs] = LANG_SAMPLES[lang] || LANG_SAMPLES.hi;
      const mIdx = prompt.lastIndexOf('\nInput:\n');
      const inputJson = mIdx >= 0 ? JSON.parse(prompt.slice(mIdx + '\nInput:\n'.length).trim()) : [];
      const out = inputJson.map(entry => ({
        id: entry.id, n, dp: st, d, el, b, sub: b, ap, dl, st, docs
      }));
      return { data: { choices: [{ message: { content: JSON.stringify(out) } }] } };
    }
    return origAxiosPost(url, payload, cfg);
  };

  const app = express();
  app.use('/api/subsidies', subsidiesRoutes);
  const srv = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${srv.address().port}`;

  try {
    // 1. Verify vercel.json cron configuration preserves Mandi & adds News + Subsidies daily crons
    const vercelCfg = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    const cronPaths = (vercelCfg.crons || []).map(c => c.path);
    assert(cronPaths.includes('/api/cron/alerts'), 'Existing alerts cron must remain');
    assert(cronPaths.includes('/api/market-prices/sync-cron'), 'Existing mandi cron must remain');
    assert(cronPaths.includes('/api/news/sync-cron'), 'Daily news cron must be configured');
    assert(cronPaths.includes('/api/subsidies/sync-cron'), 'Daily subsidies cron must be configured');
    results.push({ test: 'vercel_cron_config_preserves_existing_and_adds_daily_sync', pass: true, crons: vercelCfg.crons });

    // 1b. Verify Migration 006 enables RLS and revokes PUBLIC/anon/authenticated access on all 3 tables (matching Migration 003)
    const crypto = require('crypto');
    const mig006Path = path.join(__dirname, '../backend/migrations/006_news_and_subsidies_cron.sql');
    const mig006Sql = fs.readFileSync(mig006Path, 'utf8');
    const mig006Checksum = crypto.createHash('sha256').update(mig006Sql).digest('hex');
    assert.strictEqual(mig006Checksum.length, 64);
    for (const tbl of ['news_sync_logs', 'farmer_subsidies', 'subsidy_sync_logs']) {
      assert(
        new RegExp(`ALTER\\s+TABLE\\s+(?:public\\.)?${tbl}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i').test(mig006Sql),
        `Migration 006 must enable RLS on ${tbl}`
      );
      assert(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+TABLE\\s+(?:public\\.)?${tbl}\\s+FROM\\s+PUBLIC,\\s*anon,\\s*authenticated`, 'i').test(mig006Sql),
        `Migration 006 must revoke PUBLIC, anon, authenticated privileges on ${tbl}`
      );
    }
    assert(!/FORCE\s+ROW\s+LEVEL\s+SECURITY/i.test(mig006Sql), 'Must not force RLS against table-owner backend pool');
    assert(!/CREATE\s+POLICY/i.test(mig006Sql), 'Zero public policies must be created on internal tables');
    assert(!/\bGRANT\b[\s\S]*\b(PUBLIC|anon|authenticated)\b/i.test(mig006Sql), 'Must never grant access to PUBLIC, anon, or authenticated');
    results.push({ test: 'migration_006_rls_and_privilege_revocation', pass: true, checksum: mig006Checksum });

    // 2. Verify PIB RSS parsing filters strictly agricultural subsidy releases
    const parsedPib = parsePibRssItems(`<rss><channel>
      <item><title>SMAM farm machinery subsidy expanded</title><link>https://pib.gov.in/PR1</link><description>Agriculture subsidy</description></item>
      <item><title>Film festival award announcement</title><link>https://pib.gov.in/PR2</link><description>Cinema news</description></item>
    </channel></rss>`);
    assert.strictEqual(parsedPib.length, 1);
    assert(parsedPib[0].title.includes('SMAM'));
    results.push({ test: 'pib_rss_agriculture_filtering', pass: true });

    // 3. Verify all 6 required subsidy categories & official https portal links
    const rAll = await axios.get(`${base}/api/subsidies?category=all&lang=en`);
    assert.strictEqual(rAll.status, 200);
    assert(rAll.data.schemes.length >= 16);
    const catsFound = new Set(rAll.data.schemes.map(s => s.category));
    for (const c of SUBSIDY_CATEGORIES.filter(x => x.id !== 'all')) {
      assert(catsFound.has(c.id), `Missing required category: ${c.id}`);
    }
    for (const s of rAll.data.schemes) {
      assert(s.name && s.shortDescription && s.eligibility && s.benefits);
      assert(Array.isArray(s.requiredDocuments) && s.requiredDocuments.length >= 2);
      assert(s.applicationProcedure && s.applicationDeadline && s.lastVerifiedAt);
      assert(/^https:\/\//i.test(s.officialWebsite), `Invalid official portal URL on ${s.slug}: ${s.officialWebsite}`);
      assert.notStrictEqual(s.verificationStatus, 'VERIFIED_OFFICIAL_PORTAL', 'Static reference must not claim full portal verification');
    }
    const tnScheme = rAll.data.schemes.find(s => s.slug === 'tamil-nadu-agri-welfare-schemes');
    assert(tnScheme && tnScheme.officialWebsite === 'https://www.tnagrisnet.tn.gov.in/', 'Tamil Nadu must link to dedicated tnagrisnet portal');
    results.push({ test: 'all_6_subsidy_categories_and_verified_official_portals', pass: true, count: rAll.data.schemes.length });

    // 4. Category, state, and search filters work cleanly
    const rMachinery = await axios.get(`${base}/api/subsidies?category=machinery&lang=en`);
    assert(rMachinery.data.schemes.every(s => s.category === 'machinery'));
    const rKar = await axios.get(`${base}/api/subsidies?state=karnataka&lang=en`);
    assert(rKar.data.schemes.some(s => /karnataka/i.test(s.stateScope)));
    const rSearch = await axios.get(`${base}/api/subsidies?search=PMFBY&lang=en`);
    assert(rSearch.data.schemes.some(s => /PMFBY/i.test(s.name)));
    results.push({ test: 'subsidies_category_state_and_search_filters', pass: true });

    // 5. Protected /api/subsidies/sync-cron auth + duplicate prevention + noNewUpdates detection
    const rNoAuth = await axios.get(`${base}/api/subsidies/sync-cron`, { validateStatus: () => true });
    assert.strictEqual(rNoAuth.status, 401);

    const rSync1 = await axios.get(`${base}/api/subsidies/sync-cron`, {
      headers: { Authorization: 'Bearer test_subsidies_cron_secret_xyz', 'User-Agent': 'vercel-cron/1.0' }
    });
    assert.strictEqual(rSync1.status, 200);
    assert.strictEqual(rSync1.data.triggerSource, 'vercel-cron');
    assert(rSync1.data.announcementsAdded >= 2, 'Expected matched PIB releases attached to schemes');

    // Run 2nd time with same PIB feed & portal body: zero duplicates, noNewUpdates === true, honest status
    const rSync2 = await axios.post(`${base}/api/subsidies/sync-cron`, {}, {
      headers: { 'x-cron-secret': 'test_subsidies_cron_secret_xyz' }
    });
    assert.strictEqual(rSync2.status, 200);
    assert.strictEqual(rSync2.data.announcementsAdded, 0, 'Duplicate PIB announcements must be prevented');
    assert.strictEqual(rSync2.data.noNewUpdates, true);
    results.push({ test: 'subsidies_daily_cron_auth_dedup_and_status', pass: true, pibFeedCalls: pibFeedCall });

    // 5b. Honest portal reachability vs verification, portal content hash change detection, and 3 retry attempts
    portalPageVariant = 'v2';
    forceUnreachableSlugHost = 'pmkusum.mnre.gov.in';
    portalAttemptCounts.clear();
    const rSync3 = await axios.post(`${base}/api/subsidies/sync-cron`, {}, {
      headers: { 'x-cron-secret': 'test_subsidies_cron_secret_xyz' }
    });
    assert.strictEqual(rSync3.status, 200);
    assert.strictEqual(rSync3.data.status, 'PARTIAL');
    assert(rSync3.data.portalChangesDetected >= 1, 'Expected portal content change detection on pmkisan.gov.in');
    assert(rSync3.data.portalsUnreachable >= 1, 'Expected unreachable portal counted');
    const kusumAttempts = [...portalAttemptCounts.entries()].find(([k]) => k.includes('pmkusum.mnre.gov.in'))?.[1] || 0;
    assert.strictEqual(kusumAttempts, 3, `Expected 3 retries for unreachable portal, got ${kusumAttempts}`);

    const rAfterChange = await axios.get(`${base}/api/subsidies?category=all&lang=en`);
    const pmkisanAfter = rAfterChange.data.schemes.find(s => s.slug === 'pm-kisan-samman-nidhi');
    const kusumAfter = rAfterChange.data.schemes.find(s => s.slug === 'pm-kusum-solar-pumps');
    assert(pmkisanAfter && pmkisanAfter.verificationStatus !== 'VERIFIED_OFFICIAL_PORTAL');
    assert.strictEqual(pmkisanAfter.portalReachable, true);
    assert.strictEqual(pmkisanAfter.portalContentChanged, true);
    assert.strictEqual(pmkisanAfter.dataOrigin, 'CURATED_OFFICIAL_REFERENCE');
    assert.strictEqual(kusumAfter.verificationStatus, 'PORTAL_UNREACHABLE');
    assert.strictEqual(kusumAfter.portalReachable, false);
    results.push({ test: 'subsidies_honest_verification_content_hash_and_3_retries', pass: true });

    // 5c. 5-minute serverless in-memory TTL expiry forces refresh from PostgreSQL
    assert.strictEqual(SUBSIDY_MEM_CACHE_TTL_MS, 5 * 60 * 1000);
    const updatedSyncTimestamp = '2026-12-29T01:05:00.000Z';
    memDb.set('subsidies_sync_status_v1', { ...memDb.get('subsidies_sync_status_v1'), lastSyncedAt: updatedSyncTimestamp });
    const rWarm = await axios.get(`${base}/api/subsidies/sync-status`);
    assert.notStrictEqual(rWarm.data.lastSyncedAt, updatedSyncTimestamp, 'Warm TTL should serve cached status before expiry');
    _clearInMemoryCacheForTests({ expireTtlOnly: true });
    const rExpired = await axios.get(`${base}/api/subsidies/sync-status`);
    assert.strictEqual(rExpired.data.lastSyncedAt, updatedSyncTimestamp, 'Expired 5m TTL must reload status from PostgreSQL');
    assert(subsidiesTableUpserts >= 17, `Expected backend UPSERTs on farmer_subsidies, got ${subsidiesTableUpserts}`);
    assert(subsidySyncLogRows.length >= 3, `Expected INSERTs into subsidy_sync_logs, got ${subsidySyncLogRows.length}`);

    // Verify backend SELECT from farmer_subsidies works cleanly when seasonal_cache catalog is absent
    const savedCatalog = memDb.get('farmer_subsidies_catalog_v1');
    const savedLifecycleCatalog = memDb.get('farmer_subsidies_lifecycle_catalog_v1');
    memDb.delete('farmer_subsidies_catalog_v1');
    memDb.delete('farmer_subsidies_lifecycle_catalog_v1');
    _clearInMemoryCacheForTests();
    const rFromTable = await axios.get(`${base}/api/subsidies?category=all&lang=en`);
    assert.strictEqual(rFromTable.status, 200);
    assert(rFromTable.data.schemes.length >= 17);
    assert(subsidiesTableSelects >= 1, 'Expected backend SELECT from farmer_subsidies table');
    memDb.set('farmer_subsidies_catalog_v1', savedCatalog);
    if (savedLifecycleCatalog) memDb.set('farmer_subsidies_lifecycle_catalog_v1', savedLifecycleCatalog);

    // Verify seasonal_cache fallback when Migration 006 tables do not exist yet (42P01)
    simulateMissing006Tables = true;
    _clearInMemoryCacheForTests();
    const rPreMigSync = await axios.post(`${base}/api/subsidies/sync-cron`, {}, {
      headers: { 'x-cron-secret': 'test_subsidies_cron_secret_xyz' }
    });
    assert.strictEqual(rPreMigSync.status, 200);
    const rPreMigList = await axios.get(`${base}/api/subsidies?category=all&lang=en`);
    assert.strictEqual(rPreMigList.status, 200);
    assert(rPreMigList.data.schemes.length >= 17, 'seasonal_cache fallback must serve full catalog before Migration 006');
    simulateMissing006Tables = false;
    memDb.set('farmer_subsidies_catalog_v1', savedCatalog);
    if (savedLifecycleCatalog) memDb.set('farmer_subsidies_lifecycle_catalog_v1', savedLifecycleCatalog);
    _clearInMemoryCacheForTests();

    forceUnreachableSlugHost = null;
    portalPageVariant = 'v1';
    results.push({ test: 'subsidies_serverless_5min_ttl_and_006_crud_fallback', pass: true });

    // 6. All 6 supported languages + explicit Marathi (mr) rejection + translation cache reuse
    const callsBefore = translationPostCalls;
    for (const lang of ALL_SIX_LANGS) {
      const rLang = await axios.get(`${base}/api/subsidies?category=central&lang=${lang}`);
      assert.strictEqual(rLang.status, 200);
      assert.strictEqual(rLang.data.language, lang);
      assert(rLang.data.schemes.length >= 2);
    }
    const rMrRejected = await axios.get(`${base}/api/subsidies?category=central&lang=mr`, { validateStatus: () => true });
    assert.strictEqual(rMrRejected.status, 400);
    assert.strictEqual(rMrRejected.data.unsupportedLanguage, true);
    const callsAfterFirstSweep = translationPostCalls;
    assert(callsAfterFirstSweep > callsBefore, 'Expected translation calls on first 5-regional-language sweep');

    const rReplay = await axios.get(`${base}/api/subsidies?category=central&lang=te`);
    assert.strictEqual(rReplay.status, 200);
    assert.strictEqual(translationPostCalls, callsAfterFirstSweep, 'Cached translations must prevent repeated API calls');
    results.push({ test: 'subsidies_all_6_languages_mr_rejected_and_cache_reuse', pass: true });

    // 7. Browser mobile (390x844) & desktop (1280x800) responsiveness for news.html and subsidies.html
    const candidates = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')
    ];
    const chromePath = candidates.find(p => p && fs.existsSync(p));
    assert(chromePath, 'Chrome/Edge required');

    const feDir = path.join(__dirname, '../frontend');
    const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
    const uiSrv = http.createServer((req, res) => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      if (u.pathname.startsWith('/api/subsidies')) {
        return axios.get(`${base}${u.pathname}${u.search}`, { validateStatus: () => true })
          .then(r => { res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(r.data)); })
          .catch(() => { res.writeHead(500); res.end('{}'); });
      }
      if (u.pathname === '/api/news') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        const nowIso = new Date().toISOString();
        return res.end(JSON.stringify({
          articles: [
            {
              title: 'Short Pan India Farm MSP Update For Kharif Crops Across State Mandis',
              fullTitle: 'Short Pan India Farm MSP Update For Kharif Crops Across Major Agricultural Mandis',
              description: 'Short Pan India Farm MSP Update For Kharif Crops Across State Mandis. Farmers across major producing states are receiving updated Minimum Support Price advisories ahead of procurement. State APMC mandis have expanded digital weighbridge and e-NAM procurement desks across districts so timely direct bank transfers reach smallholder farmer accounts without middlemen delays.',
              fullDescription: 'Indian farmers across major producing states are receiving updated Minimum Support Price advisories ahead of procurement. State APMC mandis have expanded digital weighbridge and e-NAM procurement desks to ensure timely DBT payments directly into verified farmer accounts.',
              url: 'https://example.com/news-1',
              category: 'crops',
              source: { name: 'Kisan Desk' },
              publishedAt: nowIso
            },
            {
              title: 'IMD Forecasts Normal Southwest Monsoon Rainfall Across Farming Belts',
              fullTitle: 'IMD Forecasts Normal Southwest Monsoon Rainfall Across Major Indian Farming Belts',
              description: 'IMD issues regional rainfall bulletin supporting timely kharif paddy and pulse sowing.',
              fullDescription: 'The India Meteorological Department issued a detailed regional rainfall bulletin guiding timely sowing of kharif paddy, pulses, cotton, and oilseeds across central and southern districts.',
              url: 'https://example.com/news-2',
              category: 'weather',
              source: { name: 'Krishi Weather Wire' },
              publishedAt: nowIso
            },
            {
              title: 'SMAM Farm Machinery Tractor & Harvester Subsidy Guidelines Published',
              fullTitle: 'SMAM Farm Machinery Tractor, Power Tiller and Harvester Subsidy Guidelines Published',
              description: 'Small and marginal farmers can check state DBT portals for implement assistance.',
              fullDescription: 'Under the Sub-Mission on Agricultural Mechanization, farmers and FPO custom hiring centres can verify approved tractor, power tiller, and harvester subsidy slabs on their state DBT portals.',
              url: 'https://example.com/news-3',
              category: 'schemes',
              source: { name: 'Agri Portal' },
              publishedAt: nowIso
            },
            {
              title: 'Kisan Drones & Soil Testing Sensors Lower Input Costs',
              fullTitle: 'Kisan Drones and Soil Nutrient Sensors Help Lower Farm Input Costs',
              description: 'Agricultural universities expand drone spray demonstrations and rapid soil diagnostics.',
              fullDescription: 'State agricultural universities and Krishi Vigyan Kendras are expanding Kisan Drone demonstrations and field-level soil diagnostic camps to curb excessive fertilizer and pesticide expenses.',
              url: 'https://example.com/news-4',
              category: 'technology',
              source: { name: 'AgriTech India' },
              publishedAt: nowIso
            }
          ],
          language: 'en', translationStatus: 'not_needed', source: 'newsdata.io'
        }));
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
    const browser = await puppeteer.launch({ executablePath: chromePath, headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });

    try {
      const page = await browser.newPage();
      const pageErrors = [];
      page.on('pageerror', e => pageErrors.push(e.message));
      await page.setRequestInterception(true);
      page.on('request', req => {
        const u = req.url();
        if (u.startsWith('http://localhost:4000/api/')) {
          return req.continue({ url: u.replace('http://localhost:4000', uiBase) });
        }
        if (u.startsWith(uiBase) || u.startsWith('data:') || u.startsWith('blob:')) return req.continue();
        return req.abort();
      });

      const screenshotDir = process.env.SCREENSHOT_DIR ? path.resolve(process.env.SCREENSHOT_DIR) : null;
      const viewports = [
        { name: 'desktop', width: 1280, height: 800, cols: 3 },
        { name: 'tablet', width: 820, height: 1024, cols: 2 },
        { name: 'mobile', width: 390, height: 844, cols: 1 }
      ];
      for (const vp of viewports) {
        await page.setViewport({ width: vp.width, height: vp.height });
        await page.goto(`${uiBase}/subsidies.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForFunction(() => document.querySelectorAll('#subsidiesGrid .subsidy-card').length >= 16, { timeout: 10000 });
        const subMetrics = await page.evaluate(() => ({
          cards: document.querySelectorAll('#subsidiesGrid .subsidy-card').length,
          catTabs: document.querySelectorAll('#subsidyCategoryTabs .category-tab').length,
          hasStateFilter: Boolean(document.getElementById('subsidiesStateFilter')),
          hasLevelFilter: Boolean(document.getElementById('subsidiesLevelFilter')),
          hasStatusFilter: Boolean(document.getElementById('subsidiesStatusFilter')),
          hasGovLevelText: /government level|central government|state government/i.test(document.getElementById('subsidiesGrid')?.innerText || ''),
          hasViewDetailsBtn: document.querySelectorAll('#subsidiesGrid .subsidy-detail-btn').length >= 16,
          hasOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
          mainNavSubsidyCount: document.querySelectorAll('.header-nav-primary a[href="subsidies.html"], .mobile-nav-drawer a[href="subsidies.html"], #kvMobileBottomNav a[href="subsidies.html"]').length,
          switcherLinkCount: document.querySelectorAll('.section-switcher a[href="news.html"], .section-switcher a[href="subsidies.html"]').length,
          newsTabActive: Boolean(
            document.querySelector('.header-nav-primary a[href="news.html"].active') &&
            document.querySelector('.mobile-nav-drawer a[href="news.html"].active') &&
            document.querySelector('#kvMobileBottomNav a[href="news.html"].active')
          ),
          unreachableBadges: document.querySelectorAll('.sub-verify-unreachable').length,
          changedBadges: document.querySelectorAll('.sub-verify-changed').length
        }));
        assert(subMetrics.cards >= 16, `Expected >=16 subsidy cards on ${vp.name}`);
        assert.strictEqual(subMetrics.catTabs, 12, 'Expected 12 lifecycle/category tabs on subsidies.html');
        assert(subMetrics.hasStateFilter && subMetrics.hasLevelFilter && subMetrics.hasStatusFilter, 'Combined filters must exist on subsidies.html');
        assert(subMetrics.hasGovLevelText, 'Cards must show Government Level');
        assert(subMetrics.hasViewDetailsBtn, 'Cards must include View Details button');
        assert(!subMetrics.hasOverflow, `Horizontal overflow on subsidies.html (${vp.name})`);
        assert.strictEqual(subMetrics.mainNavSubsidyCount, 0, 'Must NOT show duplicate standalone subsidies item in main navigation');
        assert.strictEqual(subMetrics.switcherLinkCount, 2, 'Expected in-section switcher links between News and Farmer Subsidies');
        assert(subMetrics.newsTabActive, 'News main nav tab must stay active inside Farmer Subsidies');
        assert(subMetrics.unreachableBadges >= 1, 'UI must surface unreachable portal warning badge');
        assert(subMetrics.changedBadges >= 1, 'UI must surface portal content changed badge');
        if (screenshotDir && (vp.name === 'desktop' || vp.name === 'mobile')) {
          await page.screenshot({ path: path.join(screenshotDir, `subsidies_${vp.name}_after.png`) });
        }
        if (vp.name === 'desktop') {
          await page.click('#subsidiesGrid .subsidy-detail-btn');
          await page.waitForFunction(() => document.getElementById('subsidyDetailModal')?.style.display === 'flex', { timeout: 5000 });
          const subModalOk = await page.evaluate(() => Boolean(document.getElementById('subsidyModalTitle')?.textContent.trim()));
          assert(subModalOk, 'View Details modal must open with scheme title');
          if (screenshotDir) {
            await page.screenshot({ path: path.join(screenshotDir, 'subsidies_modal_desktop.png') });
          }
          await page.click('#subsidyDetailModal .sub-modal-close');
        }

        await page.goto(`${uiBase}/news.html`, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForFunction(() => document.querySelectorAll('#newsBox .news-card').length >= 4, { timeout: 10000 });
        const newsMetrics = await page.evaluate(() => {
          const grid = document.getElementById('newsBox');
          const colsStr = grid ? getComputedStyle(grid).gridTemplateColumns : '';
          const colCount = colsStr ? colsStr.trim().split(/\s+/).length : 0;
          const desc = document.querySelector('#newsBox .news-desc');
          const descStyle = desc ? getComputedStyle(desc) : null;
          const descClamp = descStyle ? descStyle.webkitLineClamp : '';
          const descTextLen = desc ? (desc.innerText || '').trim().length : 0;
          const descRect = desc ? desc.getBoundingClientRect().height : 0;
          const descLineH = descStyle ? parseFloat(descStyle.lineHeight) : 20;
          const descAllOk = [...document.querySelectorAll('#newsBox .news-desc')].every(el => {
            const txt = (el.innerText || '').trim();
            const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
            return txt.length <= 125 && el.getBoundingClientRect().height <= (lh * 2 + 4);
          });
          const titleAllOk = [...document.querySelectorAll('#newsBox .news-title')].every(el => {
            const words = (el.innerText || '').trim().split(/\s+/).filter(Boolean);
            const lh = parseFloat(getComputedStyle(el).lineHeight) || 24;
            return words.length <= 15 && el.getBoundingClientRect().height <= (lh * 2 + 4);
          });
          const imgs = [...document.querySelectorAll('#newsBox .news-img-wrap')].map(el => el.getBoundingClientRect().height);
          const cards = [...document.querySelectorAll('#newsBox .news-card')];
          const firstRowCards = cards.filter(c => Math.abs(c.getBoundingClientRect().top - cards[0].getBoundingClientRect().top) < 4);
          const firstRowHeights = firstRowCards.map(c => Math.round(c.getBoundingClientRect().height));
          return {
            cards: cards.length,
            colCount,
            descClamp,
            descTextLen,
            descRect,
            descLineH,
            descAllOk,
            titleAllOk,
            imgHeightsUniform: imgs.length > 0 && imgs.every(h => Math.abs(h - 176) <= 1),
            rowHeightsUniform: firstRowHeights.length > 0 && firstRowHeights.every(h => Math.abs(h - firstRowHeights[0]) <= 2),
            fallbackCount: document.querySelectorAll('#newsBox .news-no-img-placeholder').length,
            hasListenSaveShare: Boolean(
              document.querySelector('#newsBox button[aria-label="Listen aloud"]') &&
              document.querySelector('#newsBox button[aria-label="Save article"]') &&
              document.querySelector('#newsBox button[aria-label="Share article"]')
            ),
            readMoreText: document.querySelector('#newsBox .read-more-btn')?.innerText?.trim() || '',
            hasSubsidyInNewsSwitcher: Boolean(document.querySelector('.news-section-switcher a[href="subsidies.html"]')),
            mainNavSubsidyCount: document.querySelectorAll('.header-nav-primary a[href="subsidies.html"], .mobile-nav-drawer a[href="subsidies.html"], #kvMobileBottomNav a[href="subsidies.html"]').length,
            hasOverflow: document.documentElement.scrollWidth > window.innerWidth + 2
          };
        });
        assert(newsMetrics.cards >= 4);
        assert.strictEqual(newsMetrics.colCount, vp.cols, `Expected ${vp.cols} columns on ${vp.name}, got ${newsMetrics.colCount}`);
        assert.strictEqual(newsMetrics.descClamp, '2', `Expected 2-line clamp on .news-desc, got ${newsMetrics.descClamp}`);
        assert(newsMetrics.descAllOk, `Every rendered card description must stay <=125 chars and <=2 visual lines on ${vp.name} (got len=${newsMetrics.descTextLen}, h=${newsMetrics.descRect})`);
        assert(newsMetrics.titleAllOk, `Every rendered card title must stay <=15 words and <=2 visual lines on ${vp.name}`);
        assert(newsMetrics.imgHeightsUniform, `News image heights must be uniform 176px on ${vp.name}`);
        assert(newsMetrics.rowHeightsUniform, `News card heights in row must be equal on ${vp.name}`);
        assert(newsMetrics.fallbackCount >= 1, 'Expected professional fallback banner when image is unavailable');
        assert(newsMetrics.hasListenSaveShare, 'Expected Listen, Save, and Share buttons on news cards');
        assert(/read more/i.test(newsMetrics.readMoreText), `Expected Read More button, got: ${newsMetrics.readMoreText}`);
        assert(newsMetrics.hasSubsidyInNewsSwitcher, 'news.html must link to subsidies.html inside the News section switcher');
        assert.strictEqual(newsMetrics.mainNavSubsidyCount, 0, 'news.html main navigation must NOT duplicate standalone subsidies item');
        assert(!newsMetrics.hasOverflow, `Horizontal overflow on news.html (${vp.name})`);
        if (screenshotDir && (vp.name === 'desktop' || vp.name === 'mobile')) {
          await page.screenshot({ path: path.join(screenshotDir, `news_${vp.name}_after.png`) });
        }

        if (vp.name === 'desktop') {
          await page.click('#newsBox .read-more-btn');
          await page.waitForSelector('#newsReaderModal.open', { timeout: 5000 });
          const modalMetrics = await page.evaluate(() => ({
            open: document.getElementById('newsReaderModal')?.classList.contains('open'),
            text: document.querySelector('#newsReaderModal .news-reader-text')?.innerText || '',
            hasOrigLink: Boolean(document.querySelector('#newsReaderModal a.news-reader-ext-btn'))
          }));
          assert(modalMetrics.open && modalMetrics.hasOrigLink && modalMetrics.text.includes('Minimum Support Price'), 'Read More must open full article reader modal');
          if (screenshotDir) {
            await page.screenshot({ path: path.join(screenshotDir, 'news_reader_modal_desktop.png') });
          }
          await page.click('#newsReaderModal .news-reader-close');
        }
      }
      assert.strictEqual(pageErrors.length, 0, `Browser page errors: ${pageErrors.join('; ')}`);
      results.push({ test: 'browser_desktop_tablet_mobile_layout_news_and_subsidies', pass: true });
    } finally {
      await browser.close();
      uiSrv.close();
    }
  } finally {
    axios.post = origAxiosPost;
    axios.get = origAxiosGet;
    db.pool.query = origPoolQuery;
    srv.close();
    if (prevOrKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevOrKey;
    if (prevGemKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemKey;
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  }

  console.log('PASS [SUBSIDIES_AND_CRON_SUITE]', JSON.stringify(results, null, 2));
}

runTests()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('SUBSIDIES & CRON SUITE FAILED:', err);
    process.exit(1);
  });
