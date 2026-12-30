const https = require('https');
const crypto = require('crypto');
const axios = require('axios');
const { query } = require('../config/db');
const { callWithProviders } = require('./llmProviderService');
const { formatTemplate } = require('./notificationTemplates');
const {
    TRANSLATION_LANG_SPECS,
    getTranslationUnavailableNotice
} = require('./newsTranslationService');
const {
    resolveActiveProviderChain,
    isProviderCoolingDown,
    getProviderDiagnostics,
    getConfiguredOpenRouterModels,
    getConfiguredGeminiModels
} = require('./translationProviderRegistry');

const SUBSIDIES_LIFECYCLE_CACHE_KEY = 'farmer_subsidies_lifecycle_catalog_v1';
const SUBSIDIES_CATALOG_CACHE_KEY = 'farmer_subsidies_catalog_v1';
const SUBSIDIES_SYNC_STATUS_KEY = 'subsidies_sync_status_v1';
const SUBSIDIES_EXTENSION_HISTORY_KEY = 'subsidy_extension_history_v1';
const SUBSIDIES_STATUS_HISTORY_KEY = 'subsidy_status_history_v1';
const SUBSIDIES_LEASE_KEY = 'subsidies_sync_lock_v1';
const SUBSIDY_TR_CACHE_VERSION = 'sub_tr_v2';
const SUBSIDY_TR_TTL_MS = 24 * 60 * 60 * 1000;
const SUBSIDY_MEM_CACHE_TTL_MS = 5 * 60 * 1000;
const SUBSIDY_REFERENCE_REVIEWED_AT = '2026-12-28';
const NON_EXPIRING_CACHE_TS = '9999-12-31T23:59:59.000Z';

const { acquireSeasonalLock, releaseSeasonalLock } = require('./seasonalLockService');

// Enforce strict TLS certificate verification on government (.gov.in / .nic.in) HTTPS requests
const govIpv4Agent = new https.Agent({
    family: 4,
    rejectUnauthorized: true
});

const TLS_CERTIFICATE_ERROR_CODES = new Set([
    'CERT_HAS_EXPIRED',
    'DEPTH_ZERO_SELF_SIGNED_CERT',
    'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
    'UNABLE_TO_GET_ISSUER_CERT',
    'ERR_TLS_CERT_ALTNAME_INVALID',
    'CERT_NOT_YET_VALID',
    'CERT_REVOKED',
    'CERT_UNTRUSTED',
    'CERT_SIGNATURE_FAILURE',
    'ERR_SSL_WRONG_VERSION_NUMBER',
    'ERR_TLS_HANDSHAKE_TIMEOUT'
]);

function isTlsCertificateError(err) {
    const code = String(err?.code || '').toUpperCase();
    if (TLS_CERTIFICATE_ERROR_CODES.has(code)) return true;
    const msg = String(err?.message || '').toLowerCase();
    return (
        msg.includes('certificate') ||
        msg.includes('self-signed') ||
        msg.includes('self signed') ||
        msg.includes('altnames') ||
        msg.includes('unable to verify')
    );
}

function sanitizeGovTlsError(err) {
    const code = String(err?.code || 'TLS_VERIFICATION_FAILED');
    const msg = String(err?.message || 'TLS certificate verification failed')
        .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED]')
        .replace(/(apiKey|token|key)=[^\s&]+/gi, '$1=[REDACTED]')
        .slice(0, 160);
    return `tls_verification_failed:${code}:${msg}`;
}

const memTranslationCache = new Map();
let memSubsidiesCatalog = null; // { data: Array, fetchedAt: number, persistenceMode: string }
let memSubsidySyncStatus = null; // { data: Object, fetchedAt: number }
let localSyncInProgress = false;

const SUBSIDY_LIFECYCLE_STATUSES = [
    'UPCOMING',
    'ACTIVE',
    'EXTENDED',
    'EXPIRED',
    'ONGOING',
    'PAUSED',
    'DISCONTINUED',
    'UNDER_VERIFICATION'
];

const SUBSIDY_CATEGORIES = [
    { id: 'all', label: 'All Schemes' },
    { id: 'machinery', label: 'Agricultural Machinery' },
    { id: 'irrigation', label: 'Irrigation and Water Management' },
    { id: 'solar_renewable', label: 'Solar and Renewable Energy' },
    { id: 'seeds_inputs', label: 'Seeds and Agricultural Inputs' },
    { id: 'financial_assistance', label: 'Farmer Financial Assistance' },
    { id: 'other_benefits', label: 'Other Government Benefits' }
];

const LEGACY_CATEGORY_MAP = {
    fertilizer_irrigation: 'irrigation',
    insurance: 'financial_assistance',
    seeds: 'seeds_inputs'
};

function normalizeSubsidyCategory(raw = '') {
    const clean = String(raw || '').toLowerCase().trim();
    if (!clean) return 'other_benefits';
    if (LEGACY_CATEGORY_MAP[clean]) return LEGACY_CATEGORY_MAP[clean];
    if (SUBSIDY_CATEGORIES.some(c => c.id === clean)) return clean;
    return clean;
}

const TRUSTED_GOV_HOST_PATTERN = /^(?:[a-z0-9-]+\.)*(?:gov\.in|nic\.in|org\.in|ac\.in|res\.in|mahait\.org)$/i;

function isTrustedOfficialExtensionSource(rawUrl = '') {
    try {
        const u = new URL(String(rawUrl || '').trim());
        if (u.protocol !== 'https:') return false;
        return TRUSTED_GOV_HOST_PATTERN.test(u.hostname);
    } catch (_) {
        return false;
    }
}

function toValidDate(val, fallback = new Date()) {
    if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
    if (val !== undefined && val !== null && val !== '') {
        const parsed = new Date(val);
        if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return fallback instanceof Date && !Number.isNaN(fallback.getTime()) ? fallback : new Date();
}

function parseStrictYmd(dateStr) {
    const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
        return null;
    }
    return `${m[1]}-${m[2]}-${m[3]}`;
}

function getIstDateKey(now = new Date()) {
    const d = toValidDate(now);
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(d);
    const year = parts.find(p => p.type === 'year')?.value;
    const month = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    return `${year}-${month}-${day}`;
}

function parseIstDateOnlyEndMs(dateStr) {
    const ymd = parseStrictYmd(dateStr);
    if (!ymd) return null;
    // End of that IST day (23:59:59.999+05:30)
    const ms = new Date(`${ymd}T23:59:59.999+05:30`).getTime();
    return Number.isNaN(ms) ? null : ms;
}

function parseStartInstantMs(startStr) {
    if (!startStr) return null;
    const s = String(startStr).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        const ymd = parseStrictYmd(s);
        if (!ymd) return null;
        const ms = new Date(`${ymd}T00:00:00.000+05:30`).getTime();
        return Number.isNaN(ms) ? null : ms;
    }
    const ms = new Date(s).getTime();
    return Number.isNaN(ms) ? null : ms;
}

function isDeadlineExpired(scheme, now = new Date()) {
    if (!scheme || scheme.deadlineVerificationStatus !== 'VERIFIED_FIXED_DEADLINE') {
        return false;
    }
    const rawDeadline = scheme.applicationDeadlineAt;
    if (!rawDeadline) return false;
    const nowDate = toValidDate(now);

    if (scheme.deadlineHasExplicitTime === true) {
        const ts = new Date(rawDeadline).getTime();
        if (Number.isNaN(ts)) return false;
        return nowDate.getTime() > ts;
    }

    const s = String(rawDeadline).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
        const ymd = parseStrictYmd(s);
        if (!ymd) return false;
        const todayIst = getIstDateKey(nowDate);
        return todayIst > ymd;
    }
    const parsed = new Date(s);
    if (Number.isNaN(parsed.getTime())) return false;
    const deadlineIstDay = getIstDateKey(parsed);
    const todayIst = getIstDateKey(nowDate);
    return todayIst > deadlineIstDay;
}

function computeDeadlineCountdownDays(scheme, now = new Date()) {
    if (!scheme || scheme.deadlineVerificationStatus !== 'VERIFIED_FIXED_DEADLINE' || !scheme.applicationDeadlineAt) {
        return null;
    }
    const nowDate = toValidDate(now);
    if (isDeadlineExpired(scheme, nowDate)) return 0;
    const raw = String(scheme.applicationDeadlineAt).trim();
    const targetMs = (scheme.deadlineHasExplicitTime === true || !/^\d{4}-\d{2}-\d{2}$/.test(raw))
        ? new Date(raw).getTime()
        : parseIstDateOnlyEndMs(raw);
    if (!targetMs || Number.isNaN(targetMs)) return null;
    const diffMs = targetMs - nowDate.getTime();
    if (diffMs <= 0) return 0;
    return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}

function computeLifecycleStatus(scheme, now = new Date()) {
    const nowDate = toValidDate(now);
    const explicit = String(scheme?.applicationStatus || '').toUpperCase().trim();

    if (explicit === 'DISCONTINUED') {
        return { applicationStatus: 'DISCONTINUED', acceptingApplications: false };
    }
    if (explicit === 'PAUSED') {
        return { applicationStatus: 'PAUSED', acceptingApplications: false };
    }
    if (explicit === 'UNDER_VERIFICATION') {
        return { applicationStatus: 'UNDER_VERIFICATION', acceptingApplications: false };
    }

    if (scheme?.deadlineVerificationStatus === 'VERIFIED_FIXED_DEADLINE' && scheme?.applicationDeadlineAt) {
        if (isDeadlineExpired(scheme, nowDate)) {
            return { applicationStatus: 'EXPIRED', acceptingApplications: false };
        }
        const startMs = parseStartInstantMs(scheme.applicationStartDate);
        if (startMs && nowDate.getTime() < startMs) {
            return { applicationStatus: 'UPCOMING', acceptingApplications: false };
        }
        const hasExt = Array.isArray(scheme.extensionHistory) && scheme.extensionHistory.length > 0;
        if (hasExt || explicit === 'EXTENDED') {
            return { applicationStatus: 'EXTENDED', acceptingApplications: true };
        }
        return { applicationStatus: 'ACTIVE', acceptingApplications: true };
    }

    if (scheme?.deadlineVerificationStatus === 'VERIFIED_ONGOING_NO_FIXED_DEADLINE' || explicit === 'ONGOING') {
        return { applicationStatus: 'ONGOING', acceptingApplications: true };
    }

    return { applicationStatus: 'UNDER_VERIFICATION', acceptingApplications: false };
}

const OFFICIAL_VERIFIED_SUBSIDIES = [
    {
        slug: 'smam-farm-machinery-subsidy',
        schemeId: 'KV-SCH-MACH-001',
        name: 'Sub-Mission on Agricultural Mechanization (SMAM)',
        category: 'machinery',
        level: 'Central',
        stateScope: 'All India (Central & States)',
        department: 'Mechanization & Technology Division, Dept. of Agriculture & Farmers Welfare',
        shortDescription: 'Capital subsidy for tractors, power tillers, combine harvesters, rotavators, seed drills, Kisan drones, and FPO Custom Hiring Centres.',
        benefits: 'Capital subsidy generally 40% to 80% on approved agricultural machinery, implements, and Kisan drones (higher slabs for Small, Marginal, SC, ST, and Women farmers); Custom Hiring Centre support up to Rs. 10 lakh.',
        subsidyAmountOrPercent: '40%–80% machinery capital subsidy; up to Rs. 10 lakh for CHCs',
        maxAssistanceAmount: 'Rs. 10,00,000 (Custom Hiring Centre cap)',
        eligibility: 'Practicing farmers with valid land records (priority slabs for Small, Marginal, SC, ST, and Women farmers), plus registered FPOs, SHGs, and cooperatives.',
        requiredDocuments: ['Aadhaar Card & Mobile Number', 'Bank Passbook first page', 'Land Record (RoR / Khatauni / B-1)', 'Caste Certificate (for SC/ST slab)'],
        applicationProcedure: 'Register on agrimachinery.nic.in or your state farm mechanization DBT portal, select approved tractor/equipment and dealer, upload documents, and complete verification before purchase.',
        applicationStartDate: null,
        applicationDeadline: 'Annual state budget target window — check agrimachinery.nic.in or your state DBT portal.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://agrimachinery.nic.in/',
        officialApplicationPortal: 'https://agrimachinery.nic.in/',
        sourceName: 'Ministry of Agriculture & Farmers Welfare (agrimachinery.nic.in)',
        keywords: ['smam', 'agrimachinery', 'mechanization', 'tractor', 'power tiller', 'harvester', 'rotavator', 'seed drill', 'kisan drone']
    },
    {
        slug: 'pdmc-per-drop-more-crop',
        schemeId: 'KV-SCH-IRRI-001',
        name: 'Per Drop More Crop (Micro-Irrigation Subsidy — PMKSY)',
        category: 'irrigation',
        level: 'Central',
        stateScope: 'All India (Central & States)',
        department: 'Natural Resource Management Division, Dept. of Agriculture & Farmers Welfare',
        shortDescription: 'Financial assistance for installing drip irrigation, sprinkler systems, and water conservation micro-irrigation equipment.',
        benefits: 'Capital assistance on approved drip and sprinkler irrigation sets (Centre:State funding 60:40 general states, 90:10 North-Eastern & Himalayan states; exact state percentage varies by farmer category).',
        subsidyAmountOrPercent: 'State-notified % capital subsidy (60:40 / 90:10 Centre:State pattern)',
        maxAssistanceAmount: null,
        eligibility: 'All farmer categories owning or cultivating agricultural/horticultural land with an assured irrigation water source.',
        requiredDocuments: ['Aadhaar Card & Land Record (RTC / Khatauni)', 'Bank Account Passbook', 'Empaneled vendor quotation & layout sketch', 'Water source declaration'],
        applicationProcedure: 'Apply on pmksy.gov.in or your State Horticulture/Agriculture DBT portal, select an empaneled micro-irrigation vendor, and complete field verification.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing per annual state micro-irrigation target.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://pmksy.gov.in/',
        officialApplicationPortal: 'https://pmksy.gov.in/',
        sourceName: 'Department of Agriculture & Farmers Welfare (pmksy.gov.in)',
        keywords: ['per drop more crop', 'pdmc', 'pmksy', 'micro-irrigation', 'drip', 'sprinkler']
    },
    {
        slug: 'pm-kusum-solar-pumps',
        schemeId: 'KV-SCH-SOLAR-001',
        name: 'PM-KUSUM (Solar Agriculture Pumps & Solarization)',
        category: 'solar_renewable',
        level: 'Central',
        stateScope: 'All India (State Nodal Agencies)',
        department: 'Ministry of New & Renewable Energy (MNRE)',
        shortDescription: 'Government subsidy for standalone off-grid solar agricultural water pumps and solarization of existing grid-connected pumps.',
        benefits: 'Combined Central and State capital subsidy plus bank loan facilitation for standalone solar pumps and grid-connected pump solarization; exact state subsidy share & HP cap depend on state nodal tender.',
        subsidyAmountOrPercent: 'Central + State capital subsidy & loan facilitation (varies by state tender)',
        maxAssistanceAmount: null,
        eligibility: 'Individual farmers, FPOs, water user associations, and cooperatives with eligible agricultural land and irrigation source.',
        requiredDocuments: ['Aadhaar Card & Land Ownership Record', 'Bank Account Passbook', 'Existing grid connection proof (Component C)', 'Passport-size photograph'],
        applicationProcedure: 'Apply strictly via your official state renewable energy / agriculture agency listed on pmkusum.mnre.gov.in.',
        applicationStartDate: null,
        applicationDeadline: 'State nodal agency tender windows vary — verify current district schedule on pmkusum.mnre.gov.in.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'DEADLINE_VARIES_BY_STATE_SEASON',
        applicationStatus: 'UNDER_VERIFICATION',
        officialWebsite: 'https://pmkusum.mnre.gov.in/',
        officialApplicationPortal: 'https://pmkusum.mnre.gov.in/',
        sourceName: 'Ministry of New & Renewable Energy (pmkusum.mnre.gov.in)',
        keywords: ['pm-kusum', 'kusum', 'solar pump', 'solarization']
    },
    {
        slug: 'nfsm-seed-distribution-subsidy',
        schemeId: 'KV-SCH-SEED-001',
        name: 'National Food Security & Nutrition Mission (NFSM — Seeds & Inputs)',
        category: 'seeds_inputs',
        level: 'Central',
        stateScope: 'All India (Identified NFSM Districts)',
        department: 'Crops Division, Dept. of Agriculture & Farmers Welfare',
        shortDescription: 'Subsidized certified high-yielding & climate-resilient seeds (rice, wheat, pulses, millets, oilseeds), minikits, and crop nutrient inputs.',
        benefits: 'Certified seed distribution assistance, seed minikits, cluster demonstrations, and bio-inputs; exact per-quintal subsidy depends on crop and state annual action plan.',
        subsidyAmountOrPercent: 'Crop & state-specific seed distribution subsidy',
        maxAssistanceAmount: null,
        eligibility: 'Farmers cultivating foodgrains, pulses, oilseeds, or nutri-cereals in notified NFSM districts.',
        requiredDocuments: ['Aadhaar Card & Bank Passbook', 'Land record / Farmer Registration ID', 'Active Mobile Number'],
        applicationProcedure: 'Apply at Block Agriculture Office, Rythu Bharosa Kendra / Raitha Samparka Kendra / State DBT portal prior to Kharif or Rabi sowing.',
        applicationStartDate: null,
        applicationDeadline: 'Pre-sowing Kharif / Rabi cut-off notified per district — confirm on nfsm.gov.in.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'DEADLINE_VARIES_BY_STATE_SEASON',
        applicationStatus: 'UNDER_VERIFICATION',
        officialWebsite: 'https://nfsm.gov.in/',
        officialApplicationPortal: 'https://nfsm.gov.in/',
        sourceName: 'Ministry of Agriculture & Farmers Welfare (nfsm.gov.in)',
        keywords: ['nfsm', 'seed subsidy', 'minikit', 'certified seed']
    },
    {
        slug: 'pkvy-organic-farming-subsidy',
        schemeId: 'KV-SCH-SEED-002',
        name: 'Paramparagat Krishi Vikas Yojana (PKVY — Organic Farming)',
        category: 'seeds_inputs',
        level: 'Central',
        stateScope: 'All India (Central & States)',
        department: 'Integrated Nutrient Management Division, MoA&FW',
        shortDescription: 'Cluster-based organic farming support covering organic inputs, bio-fertilizers, PGS-India certification, and market linkages.',
        benefits: 'Cluster mobilization, organic input assistance, PGS certification, and value-chain marketing support (Centre:State 60:40 general / 90:10 NE & Himalayan / 100% UTs).',
        subsidyAmountOrPercent: 'Cluster organic input & certification financial assistance',
        maxAssistanceAmount: null,
        eligibility: 'Farmer clusters adopting organic farming through State Agriculture Departments and PGS-India Regional Councils.',
        requiredDocuments: ['Aadhaar Card & Bank Passbook', 'Land ownership record for cluster mapping', 'Cluster consent form'],
        applicationProcedure: 'Join or form a farmer cluster through District Agriculture Office or Regional Council and register on pgsindia-ncof.gov.in.',
        applicationStartDate: null,
        applicationDeadline: 'Rolling cluster registration under state annual action plans.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://pgsindia-ncof.gov.in/',
        officialApplicationPortal: 'https://pgsindia-ncof.gov.in/',
        sourceName: 'National Centre for Organic and Natural Farming (pgsindia-ncof.gov.in)',
        keywords: ['pkvy', 'paramparagat krishi', 'organic farming', 'pgs-india']
    },
    {
        slug: 'soil-health-card-scheme',
        schemeId: 'KV-SCH-SEED-003',
        name: 'Soil Health Card (SHC) Scheme',
        category: 'seeds_inputs',
        level: 'Central',
        stateScope: 'All India (Central & UTs)',
        department: 'Integrated Nutrient Management Division, MoA&FW',
        shortDescription: 'Free 12-parameter laboratory soil nutrient testing and crop-wise balanced fertilizer & micronutrient advisory cards.',
        benefits: '100% free soil sample analysis (N, P, K, S, Zn, Fe, Cu, Mn, Bo, pH, EC, OC) and tailored fertilizer recommendations to cut excess fertilizer spending.',
        subsidyAmountOrPercent: '100% free soil laboratory testing & advisory',
        maxAssistanceAmount: null,
        eligibility: 'All farmers across India requesting soil testing on cultivable land.',
        requiredDocuments: ['Aadhaar Card', 'Land Survey / Khasra Number', 'Registered Mobile Number'],
        applicationProcedure: 'Coordinate with local Krishi Vigyan Kendra (KVK) or village agriculture officer, or download cards at soilhealth.dac.gov.in.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing year-round sampling cycles.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://soilhealth.dac.gov.in/',
        officialApplicationPortal: 'https://soilhealth.dac.gov.in/',
        sourceName: 'Department of Agriculture & Farmers Welfare (soilhealth.dac.gov.in)',
        keywords: ['soil health card', 'soil health', 'shc']
    },
    {
        slug: 'nutrient-based-fertilizer-subsidy',
        schemeId: 'KV-SCH-SEED-004',
        name: 'Central Fertilizer Subsidy (Neem-Coated Urea & P&K NBS)',
        category: 'seeds_inputs',
        level: 'Central',
        stateScope: 'All India (Central & UTs)',
        department: 'Department of Fertilizers, Ministry of Chemicals & Fertilizers',
        shortDescription: 'Statutory fertilizer subsidy keeping Neem-coated Urea and approved P&K fertilizers affordable at retail PoS dealers.',
        benefits: 'Subsidized statutory retail MRP at authorized PoS fertilizer dealers (central subsidy reimbursed directly to manufacturers on verified farmer PoS sales).',
        subsidyAmountOrPercent: 'Subsidized statutory MRP via dealer PoS',
        maxAssistanceAmount: null,
        eligibility: 'All farmers purchasing fertilizers through licensed retail dealers with Aadhaar PoS biometric verification.',
        requiredDocuments: ['Aadhaar Number for PoS biometric verification', 'Land/KCC details if requested under state rules'],
        applicationProcedure: 'No separate online application required; purchase at licensed PACS or retail dealers via PoS authentication and retain printed MRP receipt.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing throughout Kharif & Rabi seasons.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://fert.gov.in/',
        officialApplicationPortal: 'https://fert.gov.in/',
        sourceName: 'Department of Fertilizers, Govt. of India (fert.gov.in)',
        keywords: ['nutrient based subsidy', 'nbs', 'urea', 'fertilizer subsidy']
    },
    {
        slug: 'pm-kisan-samman-nidhi',
        schemeId: 'KV-SCH-FIN-001',
        name: 'Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)',
        category: 'financial_assistance',
        level: 'Central',
        stateScope: 'All India (Central & UTs)',
        department: 'Dept. of Agriculture & Farmers Welfare, Govt. of India',
        shortDescription: 'Central Direct Benefit Transfer income support scheme assisting landholding farmer families with cultivation and input needs.',
        benefits: 'Rs. 6,000 per year credited in three equal Rs. 2,000 installments directly into Aadhaar-seeded bank accounts.',
        subsidyAmountOrPercent: 'Rs. 6,000 / year (3 installments of Rs. 2,000)',
        maxAssistanceAmount: 'Rs. 6,000 / year',
        eligibility: 'Cultivable landholding farmer families in India (excluding institutional holders, taxpayers, constitutional/higher-grade service exclusions). Mandatory Aadhaar e-KYC.',
        requiredDocuments: ['Aadhaar Card (e-KYC)', 'Land Ownership Records (Khatauni / RoR)', 'Aadhaar-seeded Bank Account Passbook', 'Active Mobile Number'],
        applicationProcedure: 'Register online via pmkisan.gov.in ("New Farmer Registration") or nearest CSC / Village Patwari and complete Aadhaar e-KYC.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing rolling registration; complete e-KYC before installment release.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://pmkisan.gov.in/',
        officialApplicationPortal: 'https://pmkisan.gov.in/',
        sourceName: 'Ministry of Agriculture & Farmers Welfare (pmkisan.gov.in)',
        keywords: ['pm-kisan', 'pmkisan', 'kisan samman nidhi']
    },
    {
        slug: 'kcc-modified-interest-subvention',
        schemeId: 'KV-SCH-FIN-002',
        name: 'Kisan Credit Card (KCC) & Interest Subvention Scheme',
        category: 'financial_assistance',
        level: 'Central',
        stateScope: 'All India (Central & UTs)',
        department: 'Credit Division, Dept. of Agriculture & Farmers Welfare',
        shortDescription: 'Concessional short-term working capital crop and allied-activity loans through Kisan Credit Cards with prompt repayment interest relief.',
        benefits: 'Short-term crop/allied loans up to Rs. 3 lakh at 7% p.a., reduced to an effective 4% p.a. with the 3% Prompt Repayment Incentive.',
        subsidyAmountOrPercent: '3% Prompt Repayment Incentive (4% effective rate)',
        maxAssistanceAmount: 'Rs. 3,00,000 concessional credit limit',
        eligibility: 'Owner cultivators, tenant farmers, oral lessees, sharecroppers, SHGs, and fisheries/dairy/livestock farmers.',
        requiredDocuments: ['KCC Application Form', 'Aadhaar Card & PAN / Voter ID', 'Land ownership or tenancy proof', 'Passport-size photos'],
        applicationProcedure: 'Apply at any Public Sector Bank, RRB, Cooperative Bank, PACS, or CSC with land/cultivation proof.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing — apply ahead of Kharif or Rabi credit cycle.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://agriwelfare.gov.in/',
        officialApplicationPortal: 'https://agriwelfare.gov.in/',
        sourceName: 'Department of Agriculture & Farmers Welfare (agriwelfare.gov.in)',
        keywords: ['kisan credit card', 'kcc', 'interest subvention']
    },
    {
        slug: 'pmfby-crop-insurance',
        schemeId: 'KV-SCH-FIN-003',
        name: 'Pradhan Mantri Fasal Bima Yojana (PMFBY)',
        category: 'financial_assistance',
        level: 'Central',
        stateScope: 'All India (Notified States & UTs)',
        department: 'Credit & Crop Insurance Division, Dept. of Agriculture & Farmers Welfare',
        shortDescription: 'Government-subsidized crop insurance protecting farmers against natural calamities, drought, flood, hailstorm, pests, and post-harvest losses.',
        benefits: 'Farmer premium share capped at 2.0% (Kharif), 1.5% (Rabi), and 5.0% (commercial/horticultural crops); remaining actuarial premium is paid by Central & State governments.',
        subsidyAmountOrPercent: 'Farmer premium capped at 1.5%–5.0%; balance subsidized',
        maxAssistanceAmount: null,
        eligibility: 'All farmers including sharecroppers and tenant farmers growing notified crops in notified insurance areas.',
        requiredDocuments: ['Aadhaar Card', 'Land record (RoR / Khatauni) or tenancy agreement', 'Sowing certificate / crop declaration', 'Bank Passbook'],
        applicationProcedure: 'Enroll at pmfby.gov.in, Crop Insurance App, nearest CSC, or crop-loan bank branch before seasonal cut-off.',
        applicationStartDate: null,
        applicationDeadline: 'Seasonal Kharif/Rabi cut-off varies by state notification — confirm exact date on pmfby.gov.in.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'DEADLINE_VARIES_BY_STATE_SEASON',
        applicationStatus: 'UNDER_VERIFICATION',
        officialWebsite: 'https://pmfby.gov.in/',
        officialApplicationPortal: 'https://pmfby.gov.in/',
        sourceName: 'Department of Agriculture & Farmers Welfare (pmfby.gov.in)',
        keywords: ['pmfby', 'fasal bima', 'crop insurance']
    },
    {
        slug: 'telangana-rythu-bharosa',
        schemeId: 'KV-SCH-FIN-004',
        name: 'Telangana — Rythu Bharosa Farmer Investment Support',
        category: 'financial_assistance',
        level: 'State',
        stateScope: 'Telangana',
        department: 'Department of Agriculture, Government of Telangana',
        shortDescription: 'Telangana seasonal investment assistance scheme helping cultivable landholding farmers cover seasonal crop input expenses.',
        benefits: 'Direct seasonal per-acre DBT financial assistance credited to eligible bank accounts per current Govt. of Telangana orders.',
        subsidyAmountOrPercent: 'Seasonal per-acre DBT (confirm current G.O. rate on official portal)',
        maxAssistanceAmount: null,
        eligibility: 'Cultivable agricultural landholders in Telangana holding valid Pattadar Passbooks under notified Rythu Bharosa norms.',
        requiredDocuments: ['Aadhaar Card', 'Digital Pattadar Passbook / Bhu Bharati / Dharani land record', 'Bank Account Passbook'],
        applicationProcedure: 'Verify land records and apply via Mandal Agriculture Officer / Rythu Vedika per rythubharosa.telangana.gov.in.',
        applicationStartDate: null,
        applicationDeadline: 'Seasonal Kharif / Yasangi enrollment schedule notified on rythubharosa.telangana.gov.in.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'DEADLINE_VARIES_BY_STATE_SEASON',
        applicationStatus: 'UNDER_VERIFICATION',
        officialWebsite: 'https://rythubharosa.telangana.gov.in/',
        officialApplicationPortal: 'https://rythubharosa.telangana.gov.in/',
        sourceName: 'Department of Agriculture, Govt. of Telangana (rythubharosa.telangana.gov.in)',
        keywords: ['rythu bharosa', 'telangana']
    },
    {
        slug: 'maharashtra-namo-shetkari',
        schemeId: 'KV-SCH-FIN-005',
        name: 'Maharashtra — Namo Shetkari Maha Samman Nidhi Yojana',
        category: 'financial_assistance',
        level: 'State',
        stateScope: 'Maharashtra',
        department: 'Department of Agriculture, Government of Maharashtra',
        shortDescription: 'Maharashtra state farmer DBT income assistance programme supplementing central PM-KISAN support.',
        benefits: 'State DBT financial installments supplementary to PM-KISAN; confirm active installment calendar on nsmny.mahait.org.',
        subsidyAmountOrPercent: 'State DBT income support supplementary to PM-KISAN',
        maxAssistanceAmount: null,
        eligibility: 'Maharashtra farmers actively enrolled and e-KYC verified under central PM-KISAN with valid land seeding.',
        requiredDocuments: ['PM-KISAN ID & Aadhaar Card', '7/12 Extract (Satbara) & 8A Record', 'Aadhaar-seeded Bank Account'],
        applicationProcedure: 'Eligible Maharashtra PM-KISAN beneficiaries are linked automatically; check installment & e-KYC status at nsmny.mahait.org.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing linkage for verified Maharashtra PM-KISAN beneficiaries.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://nsmny.mahait.org/',
        officialApplicationPortal: 'https://nsmny.mahait.org/',
        sourceName: 'Department of Agriculture, Govt. of Maharashtra (nsmny.mahait.org)',
        keywords: ['namo shetkari', 'nsmny', 'maharashtra']
    },
    {
        slug: 'karnataka-raitha-siri-fruits',
        schemeId: 'KV-SCH-FIN-006',
        name: 'Karnataka — FRUITS Portal & Raitha Siri Millet Scheme',
        category: 'financial_assistance',
        level: 'State',
        stateScope: 'Karnataka',
        department: 'Department of Agriculture, Government of Karnataka',
        shortDescription: 'Unified Karnataka FRUITS farmer beneficiary portal enabling seed, machinery, disaster relief, and Raitha Siri millet DBT incentives.',
        benefits: 'Unified access to state seed, equipment, crop relief, and minor-millet (Siri Dhanya) incentives per Karnataka Agriculture Dept notifications.',
        subsidyAmountOrPercent: 'State millet DBT & component-wise subsidies via FRUITS FID',
        maxAssistanceAmount: null,
        eligibility: 'Farmers in Karnataka holding cultivable land (RTC/Pahani) registered with a FRUITS Farmer ID (FID).',
        requiredDocuments: ['Aadhaar Card', 'RTC / Pahani land records', 'Bank Passbook & Mobile Number'],
        applicationProcedure: 'Create/update Farmer ID at fruits.karnataka.gov.in (or Raitha Samparka Kendra) and track schemes at raitamitra.karnataka.gov.in.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing FRUITS registration; seasonal component dates notified on raitamitra.karnataka.gov.in.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://fruits.karnataka.gov.in/',
        officialApplicationPortal: 'https://fruits.karnataka.gov.in/',
        sourceName: 'Department of Agriculture, Govt. of Karnataka (fruits.karnataka.gov.in)',
        keywords: ['fruits', 'raitha siri', 'karnataka', 'raitamitra']
    },
    {
        slug: 'odisha-cm-kisan-yojana',
        schemeId: 'KV-SCH-FIN-007',
        name: 'Odisha — CM-KISAN Yojana (Farmer & Landless Support)',
        category: 'financial_assistance',
        level: 'State',
        stateScope: 'Odisha',
        department: 'Department of Agriculture & Farmers Empowerment, Govt. of Odisha',
        shortDescription: 'Odisha state financial assistance programme supporting small/marginal farmers and landless agricultural households.',
        benefits: 'Seasonal DBT crop input and livelihood assistance; verify current installment schedule on cmkisan.odisha.gov.in.',
        subsidyAmountOrPercent: 'Seasonal state DBT assistance',
        maxAssistanceAmount: null,
        eligibility: 'Eligible small & marginal farmers and landless agricultural households of Odisha.',
        requiredDocuments: ['Aadhaar Card', 'Land RoR or Ration Card (landless)', 'Aadhaar-linked Bank Account'],
        applicationProcedure: 'Apply or verify inclusion on cmkisan.odisha.gov.in or Krushak Odisha portal / local CSC.',
        applicationStartDate: null,
        applicationDeadline: 'Check current seasonal status at cmkisan.odisha.gov.in.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://cmkisan.odisha.gov.in/',
        officialApplicationPortal: 'https://cmkisan.odisha.gov.in/',
        sourceName: 'Department of Agriculture & FE, Govt. of Odisha (cmkisan.odisha.gov.in)',
        keywords: ['cm-kisan', 'kalia', 'odisha', 'krushak']
    },
    {
        slug: 'agriculture-infrastructure-fund',
        schemeId: 'KV-SCH-OTH-001',
        name: 'Agriculture Infrastructure Fund (AIF — Storage & Cold Chains)',
        category: 'other_benefits',
        level: 'Central',
        stateScope: 'All India (Central & UTs)',
        department: 'Ministry of Agriculture & Farmers Welfare',
        shortDescription: 'Medium-to-long-term financing for farm warehouses, cold storages, grading/sorting units, and primary processing infrastructure.',
        benefits: '3% per annum interest subvention on term loans up to Rs. 2 crore for up to 7 years, plus CGTMSE credit guarantee coverage.',
        subsidyAmountOrPercent: '3% p.a. interest subvention up to 7 years + CGTMSE cover',
        maxAssistanceAmount: 'Rs. 2,00,00,000 eligible loan cap',
        eligibility: 'Farmers, FPOs, PACS, Agricultural Entrepreneurs, Self-Help Groups, and Agri-Tech Startups.',
        requiredDocuments: ['Aadhaar & PAN / Entity Certificate', 'Detailed Project Report (DPR)', 'Land ownership or lease agreement', 'Bank KYC & vendor quotation'],
        applicationProcedure: 'Submit project proposal at agriinfra.dac.gov.in and choose a participating lending bank for appraisal.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing financing window — check intake norms on agriinfra.dac.gov.in.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://agriinfra.dac.gov.in/',
        officialApplicationPortal: 'https://agriinfra.dac.gov.in/',
        sourceName: 'Ministry of Agriculture & Farmers Welfare (agriinfra.dac.gov.in)',
        keywords: ['agriculture infrastructure fund', 'aif', 'agriinfra', 'storage', 'cold chain']
    },
    {
        slug: 'enam-unified-agri-market',
        schemeId: 'KV-SCH-OTH-002',
        name: 'National Agriculture Market (e-NAM) Farmer Trading Portal',
        category: 'other_benefits',
        level: 'Central',
        stateScope: 'All India (Integrated APMC Mandis)',
        department: 'Small Farmers Agribusiness Consortium (SFAC), MoA&FW',
        shortDescription: 'Pan-India electronic APMC trading platform enabling transparent online bidding, quality assaying, and direct DBT settlement.',
        benefits: 'Zero-fee digital trader/buyer discovery across integrated mandis nationwide with direct bank account settlement.',
        subsidyAmountOrPercent: 'Free digital mandi registration & assaying access',
        maxAssistanceAmount: null,
        eligibility: 'All farmers bringing notified commodities to e-NAM integrated APMC mandis.',
        requiredDocuments: ['Aadhaar Card or Government Photo ID', 'Bank Account & IFSC for DBT settlement', 'Active Mobile Number'],
        applicationProcedure: 'Register online via enam.gov.in/web/ ("Registration -> Farmer") or at any integrated e-NAM mandi gate.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing year-round registration.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://enam.gov.in/web/',
        officialApplicationPortal: 'https://enam.gov.in/web/',
        sourceName: 'Small Farmers Agribusiness Consortium / MoA&FW (enam.gov.in)',
        keywords: ['e-nam', 'enam', 'national agriculture market']
    },
    {
        slug: 'atma-farmer-training-extension',
        schemeId: 'KV-SCH-OTH-003',
        name: 'ATMA — Farmer Training, Demonstrations & Extension Support',
        category: 'other_benefits',
        level: 'Central',
        stateScope: 'All India (District ATMA Societies)',
        department: 'Extension Division, Dept. of Agriculture & Farmers Welfare',
        shortDescription: 'District-level Agricultural Technology Management Agency (ATMA) farmer trainings, exposure visits, farm schools, and Kisan Melas.',
        benefits: 'Sponsored farmer training workshops, interstate/intrastate exposure visits, field demonstrations, and Farm School stipends coordinated via district ATMA.',
        subsidyAmountOrPercent: 'Sponsored training, demo plots & exposure visit support',
        maxAssistanceAmount: null,
        eligibility: 'Practicing farmers, farm women, rural youth, and Farmer Interest Groups (FIGs) registered via Block Technology Teams / KVKs.',
        requiredDocuments: ['Aadhaar Card', 'Farmer registration / FIG membership details', 'Mobile Number'],
        applicationProcedure: 'Contact your Block Technology Manager (BTM), Assistant Technology Manager (ATM), local KVK, or District Agriculture Office listed via agriwelfare.gov.in.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing district extension calendar throughout the year.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://agriwelfare.gov.in/',
        officialApplicationPortal: 'https://agriwelfare.gov.in/',
        sourceName: 'Extension Division, Dept. of Agriculture & Farmers Welfare (agriwelfare.gov.in)',
        keywords: ['atma', 'farmer training', 'extension', 'kisan mela', 'farm school']
    },
    {
        slug: 'tamil-nadu-agri-welfare-schemes',
        schemeId: 'KV-SCH-OTH-004',
        name: 'Tamil Nadu — State Agricultural & Micro-Irrigation Subsidies',
        category: 'other_benefits',
        level: 'State',
        stateScope: 'Tamil Nadu',
        department: 'Department of Agriculture & Farmers Welfare, Govt. of Tamil Nadu',
        shortDescription: 'Tamil Nadu state agricultural welfare gateway covering seed, drip/sprinkler irrigation, farm machinery, and village agri grants.',
        benefits: 'State subsidy assistance across seeds, implements, drip irrigation, and crop welfare programmes per Tamil Nadu G.O. notifications.',
        subsidyAmountOrPercent: 'Component-wise Tamil Nadu state agriculture subsidies',
        maxAssistanceAmount: null,
        eligibility: 'Farmers cultivating land in Tamil Nadu registered via Uzhavan / TN Agrisnet farmer registries.',
        requiredDocuments: ['Aadhaar Card', 'Chitta / Adangal land records', 'Bank Account Passbook & photo'],
        applicationProcedure: 'Access official scheme updates through www.tnagrisnet.tn.gov.in (TN Agrisnet), Uzhavan mobile app, or Block Assistant Director of Agriculture.',
        applicationStartDate: null,
        applicationDeadline: 'Ongoing / subject to annual district budget allocation.',
        applicationDeadlineAt: null,
        deadlineVerificationStatus: 'VERIFIED_ONGOING_NO_FIXED_DEADLINE',
        applicationStatus: 'ONGOING',
        officialWebsite: 'https://www.tnagrisnet.tn.gov.in/',
        officialApplicationPortal: 'https://www.tnagrisnet.tn.gov.in/',
        sourceName: 'Department of Agriculture & Farmers Welfare, Govt. of Tamil Nadu (tnagrisnet.tn.gov.in)',
        keywords: ['tamil nadu', 'uzhavan', 'kalaignar', 'tnagrisnet']
    }
];

function computeSubsidyHash(item) {
    return crypto
        .createHash('sha1')
        .update(JSON.stringify({
            slug: item.slug,
            name: item.name,
            category: item.category,
            benefits: item.benefits,
            eligibility: item.eligibility,
            deadline: item.applicationDeadline,
            deadlineAt: item.applicationDeadlineAt || null,
            status: item.applicationStatus,
            url: item.officialWebsite,
            updates: (item.officialUpdates || []).map(u => u.url || u.title),
            extCount: Array.isArray(item.extensionHistory) ? item.extensionHistory.length : 0
        }))
        .digest('hex')
        .slice(0, 16);
}

function getNextDailySubsidiesScheduleIso() {
    // Scheduled daily at 01:00 UTC (06:30 AM IST)
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 1, 0, 0, 0));
    if (next.getTime() <= now.getTime()) {
        next.setUTCDate(next.getUTCDate() + 1);
    }
    return next.toISOString();
}

function computePortalPageDigest(rawBody = '') {
    const visibleText = String(rawBody || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<input[^>]*>/gi, ' ')
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!visibleText) return null;
    return crypto.createHash('sha1').update(visibleText.slice(0, 40000)).digest('hex').slice(0, 16);
}

function evaluateSchemeLifecycle(row = {}, now = new Date()) {
    const nowDate = toValidDate(now);
    const baseStatusStr = String(row.verificationStatus || '');
    const validVerifyStatuses = new Set([
        'REFERENCE_PORTAL_REACHABLE',
        'REFERENCE_WITH_PIB_UPDATES',
        'PORTAL_UNREACHABLE',
        'REFERENCE_UNCHECKED'
    ]);
    const verificationStatus = validVerifyStatuses.has(baseStatusStr) ? baseStatusStr : 'REFERENCE_UNCHECKED';
    const portalReachable = typeof row.portalReachable === 'boolean'
        ? row.portalReachable
        : (verificationStatus === 'REFERENCE_PORTAL_REACHABLE' || verificationStatus === 'REFERENCE_WITH_PIB_UPDATES'
            ? true
            : (verificationStatus === 'PORTAL_UNREACHABLE' ? false : null));

    const category = normalizeSubsidyCategory(row.category);
    const extHist = Array.isArray(row.extensionHistory) ? row.extensionHistory : [];
    const statusHist = Array.isArray(row.statusHistory) ? row.statusHistory : [];

    const normalized = {
        ...row,
        id: row.id || row.schemeId || row.slug,
        schemeId: row.schemeId || row.slug,
        category,
        department: row.department || row.sourceName || null,
        subsidyAmountOrPercent: row.subsidyAmountOrPercent || null,
        maxAssistanceAmount: row.maxAssistanceAmount || null,
        applicationStartDate: row.applicationStartDate || null,
        applicationDeadlineAt: row.applicationDeadlineAt || null,
        deadlineTimezone: row.deadlineTimezone || 'Asia/Kolkata',
        deadlineHasExplicitTime: Boolean(row.deadlineHasExplicitTime),
        deadlineVerificationStatus: row.deadlineVerificationStatus || (
            row.applicationDeadlineAt ? 'VERIFIED_FIXED_DEADLINE' : (
                String(row.applicationStatus || '').toUpperCase() === 'ONGOING'
                    ? 'VERIFIED_ONGOING_NO_FIXED_DEADLINE'
                    : 'UNVERIFIED_NEEDS_CHECK'
            )
        ),
        publicationStatus: row.publicationStatus || 'PUBLISHED',
        officialApplicationPortal: row.officialApplicationPortal || row.officialWebsite || null,
        officialSourceReference: row.officialSourceReference || row.sourceName || null,
        verificationStatus,
        portalReachable,
        portalLastCheckedAt: row.portalLastCheckedAt || null,
        portalContentChanged: Boolean(row.portalContentChanged),
        portalContentHash: row.portalContentHash || null,
        portalEtag: row.portalEtag || null,
        portalLastModified: row.portalLastModified || null,
        deadlineVerified: Boolean(row.deadlineVerified || row.deadlineVerificationStatus === 'VERIFIED_FIXED_DEADLINE' || row.deadlineVerificationStatus === 'VERIFIED_ONGOING_NO_FIXED_DEADLINE'),
        eligibilityVerified: Boolean(row.eligibilityVerified),
        benefitsVerified: Boolean(row.benefitsVerified),
        flaggedForReview: Boolean(row.flaggedForReview),
        reviewNote: row.reviewNote || null,
        verifiedBy: row.verifiedBy || null,
        referenceReviewedAt: row.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
        sourceVerificationDate: row.sourceVerificationDate || row.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
        lastVerifiedAt: row.lastVerifiedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
        createdAt: row.createdAt || SUBSIDY_REFERENCE_REVIEWED_AT,
        updatedAt: row.updatedAt || row.lastVerifiedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
        lastUpdatedDate: row.lastUpdatedDate || row.updatedAt || row.lastVerifiedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
        dataOrigin: row.dataOrigin || 'CURATED_OFFICIAL_REFERENCE',
        applicationStatusBasis: row.applicationStatusBasis || 'REFERENCE_VERIFY_ON_PORTAL',
        officialUpdates: Array.isArray(row.officialUpdates) ? row.officialUpdates : [],
        extensionHistory: extHist,
        statusHistory: statusHist
    };

    const computed = computeLifecycleStatus(normalized, nowDate);
    normalized.applicationStatus = computed.applicationStatus;
    normalized.acceptingApplications = computed.acceptingApplications;
    normalized.daysRemaining = computeDeadlineCountdownDays(normalized, nowDate);
    normalized.isExpired = normalized.applicationStatus === 'EXPIRED';
    normalized.contentHash = row.contentHash || computeSubsidyHash(normalized);
    return normalized;
}

function buildDefaultSubsidiesList(now = new Date()) {
    return OFFICIAL_VERIFIED_SUBSIDIES.map(s => evaluateSchemeLifecycle({
        ...s,
        verificationStatus: 'REFERENCE_UNCHECKED',
        portalReachable: null,
        portalLastCheckedAt: null,
        portalContentChanged: false,
        portalContentHash: null,
        portalEtag: null,
        portalLastModified: null,
        referenceReviewedAt: SUBSIDY_REFERENCE_REVIEWED_AT,
        lastVerifiedAt: SUBSIDY_REFERENCE_REVIEWED_AT,
        portalHttpStatus: null,
        deadlineVerified: s.deadlineVerificationStatus !== 'DEADLINE_VARIES_BY_STATE_SEASON',
        eligibilityVerified: false,
        benefitsVerified: false,
        dataOrigin: 'CURATED_OFFICIAL_REFERENCE',
        applicationStatusBasis: 'REFERENCE_VERIFY_ON_PORTAL',
        officialUpdates: [],
        extensionHistory: [],
        statusHistory: []
    }, now));
}

function decodeXmlEntities(str = '') {
    return String(str || '')
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function parsePibRssItems(xml = '') {
    const items = [];
    const blocks = String(xml || '').match(/<item>[\s\S]*?<\/item>/gi) || [];
    for (const block of blocks) {
        const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
        const link = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '');
        const desc = decodeXmlEntities((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '');
        const pubDateRaw = decodeXmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
        if (!title || !link || !/^https?:\/\//i.test(link)) continue;
        const text = `${title} ${desc}`.toLowerCase();
        const isAgriSubsidy = /\b(agricult|farmer|farmers|kisan|pm-kisan|pmkisan|pmfby|fasal bima|msp|minimum support price|subsidy|fertilizer|urea|irrigation|micro-irrigation|pmksy|smam|kusum|soil health|crop|kharif|rabi|kcc|agri infra|enam|pkvy|nfsm|atma)\b/i.test(text);
        if (!isAgriSubsidy) continue;
        const parsedDate = pubDateRaw ? new Date(pubDateRaw) : new Date();
        items.push({
            title,
            summary: desc ? desc.slice(0, 220) : title,
            url: link,
            source: 'Press Information Bureau (PIB), Govt. of India',
            publishedAt: Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString()
        });
    }
    return items;
}

async function fetchWithRetry(url, attempts = 3, options = {}) {
    let parsedUrl;
    try {
        parsedUrl = new URL(String(url || ''));
    } catch (_) {
        return { ok: false, status: 0, error: 'invalid_url', tlsError: false, attemptsTried: 0 };
    }
    if (parsedUrl.protocol !== 'https:') {
        console.warn('[SubsidiesSync] Blocked non-HTTPS government URL:', { protocol: parsedUrl.protocol, host: parsedUrl.hostname });
        return { ok: false, status: 0, error: 'insecure_protocol_blocked', tlsError: false, attemptsTried: 0 };
    }

    let lastStatus = 0;
    let lastError = null;
    let tlsErrorDetected = false;
    const agentToUse = options.httpsAgent || govIpv4Agent;
    const timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
        ? Number(options.timeoutMs)
        : 8000;

    for (let i = 1; i <= attempts; i++) {
        try {
            const resp = await axios.get(url, {
                timeout: timeoutMs,
                httpsAgent: agentToUse,
                maxRedirects: 5,
                validateStatus: () => true,
                beforeRedirect: (redirectOptions) => {
                    const redirectProto = String(redirectOptions?.protocol || '').toLowerCase();
                    if (redirectProto && redirectProto !== 'https:') {
                        const redirectErr = new Error('Blocked insecure HTTP redirect from HTTPS government endpoint');
                        redirectErr.code = 'ERR_INSECURE_REDIRECT';
                        throw redirectErr;
                    }
                },
                headers: { 'User-Agent': 'Mozilla/5.0 KrishiVaani/1.0' }
            });
            lastStatus = resp.status || 0;
            if (lastStatus >= 200 && lastStatus < 400) {
                const headers = resp.headers || {};
                return {
                    ok: true,
                    status: lastStatus,
                    data: resp.data,
                    portalContentHash: computePortalPageDigest(typeof resp.data === 'string' ? resp.data : ''),
                    etag: headers.etag || null,
                    lastModified: headers['last-modified'] || null,
                    attemptsTried: i
                };
            }
            lastError = `HTTP ${lastStatus}`;
            if (lastStatus < 500 && lastStatus !== 429) break;
        } catch (err) {
            const isInsecureRedirect =
                err?.code === 'ERR_INSECURE_REDIRECT' ||
                err?.cause?.code === 'ERR_INSECURE_REDIRECT' ||
                /Blocked insecure HTTP redirect/i.test(String(err?.message || err?.cause?.message || ''));
            if (isInsecureRedirect) {
                console.warn('[SubsidiesSync] Blocked insecure HTTP redirect:', { host: parsedUrl.hostname });
                return { ok: false, status: 0, error: 'insecure_redirect_blocked', tlsError: false, attemptsTried: i };
            }
            if (isTlsCertificateError(err)) {
                tlsErrorDetected = true;
                lastError = sanitizeGovTlsError(err);
                console.error('[SubsidiesSync] Government TLS verification failed:', { host: parsedUrl.hostname, error: lastError });
                return { ok: false, status: 0, error: lastError, tlsError: true, attemptsTried: i };
            }
            lastError = err?.code || err?.message || 'network_error';
        }
        if (i < attempts) {
            await new Promise(r => setTimeout(r, 250 * Math.pow(2, i - 1)));
        }
    }
    return { ok: false, status: lastStatus, error: lastError, tlsError: tlsErrorDetected, attemptsTried: attempts };
}

async function loadHistoryMapsFromDb() {
    const extMap = new Map();
    const statusMap = new Map();
    try {
        const extRes = await query(
            `SELECT scheme_slug AS "schemeSlug", previous_deadline_at AS "previousDeadlineAt",
                    previous_deadline_text AS "previousDeadlineText", new_deadline_at AS "newDeadlineAt",
                    new_deadline_text AS "newDeadlineText", announcement_source AS "announcementSource",
                    announcement_url AS "announcementUrl", verified_at AS "verifiedAt",
                    recorded_by AS "recordedBy", notes, created_at AS "createdAt"
             FROM subsidy_extension_history
             ORDER BY created_at DESC`
        );
        for (const r of (extRes.rows || [])) {
            if (!extMap.has(r.schemeSlug)) extMap.set(r.schemeSlug, []);
            extMap.get(r.schemeSlug).push(r);
        }
    } catch (_) {}

    try {
        const stRes = await query(
            `SELECT scheme_slug AS "schemeSlug", previous_status AS "previousStatus",
                    new_status AS "newStatus", reason, trigger_source AS "triggerSource",
                    changed_by AS "changedBy", changed_at AS "changedAt"
             FROM subsidy_status_history
             ORDER BY changed_at DESC`
        );
        for (const r of (stRes.rows || [])) {
            if (!statusMap.has(r.schemeSlug)) statusMap.set(r.schemeSlug, []);
            statusMap.get(r.schemeSlug).push(r);
        }
    } catch (_) {}

    return { extMap, statusMap };
}

function preservePersistedLifecycleRow(row = {}) {
    return {
        ...row,
        id: row.id || row.schemeId || row.slug,
        schemeId: row.schemeId || row.slug,
        category: normalizeSubsidyCategory(row.category),
        officialUpdates: Array.isArray(row.officialUpdates) ? row.officialUpdates : [],
        extensionHistory: Array.isArray(row.extensionHistory) ? row.extensionHistory : [],
        statusHistory: Array.isArray(row.statusHistory) ? row.statusHistory : []
    };
}

async function loadCurrentSubsidiesCatalog({ now = new Date(), evaluateLifecycle = true, bypassMemCache = false } = {}) {
    const nowDate = toValidDate(now);
    if (
        !bypassMemCache &&
        memSubsidiesCatalog &&
        Array.isArray(memSubsidiesCatalog.data) &&
        memSubsidiesCatalog.data.length > 0 &&
        (Date.now() - memSubsidiesCatalog.fetchedAt < SUBSIDY_MEM_CACHE_TTL_MS)
    ) {
        return evaluateLifecycle
            ? memSubsidiesCatalog.data.map(item => evaluateSchemeLifecycle(item, nowDate))
            : memSubsidiesCatalog.data.map(item => preservePersistedLifecycleRow(item));
    }

    // 1. Try full Migration 006+007 relational query if available
    try {
        const dbFull = await query(
            `SELECT slug, scheme_id AS "schemeId", name, category, level, state_scope AS "stateScope",
                    department, short_description AS "shortDescription", benefits,
                    subsidy_summary AS "subsidyAmountOrPercent", max_assistance_amount AS "maxAssistanceAmount",
                    eligibility, required_documents AS "requiredDocuments",
                    application_procedure AS "applicationProcedure", application_start_date AS "applicationStartDate",
                    application_deadline AS "applicationDeadline", application_deadline_at AS "applicationDeadlineAt",
                    deadline_timezone AS "deadlineTimezone", deadline_has_explicit_time AS "deadlineHasExplicitTime",
                    deadline_verification_status AS "deadlineVerificationStatus",
                    publication_status AS "publicationStatus", accepting_applications AS "acceptingApplications",
                    official_website AS "officialWebsite", official_application_portal AS "officialApplicationPortal",
                    source_name AS "sourceName", COALESCE(lifecycle_status, application_status) AS "applicationStatus",
                    verification_status AS "verificationStatus", last_verified_at AS "lastVerifiedAt",
                    portal_http_status AS "portalHttpStatus", portal_reachable AS "portalReachable",
                    portal_last_checked_at AS "portalLastCheckedAt", portal_content_changed AS "portalContentChanged",
                    portal_content_hash AS "portalContentHash", portal_etag AS "portalEtag",
                    portal_last_modified AS "portalLastModified", reference_reviewed_at AS "referenceReviewedAt",
                    eligibility_verified AS "eligibilityVerified", benefits_verified AS "benefitsVerified",
                    flagged_for_review AS "flaggedForReview", review_note AS "reviewNote", verified_by AS "verifiedBy",
                    content_hash AS "contentHash", official_updates AS "officialUpdates",
                    created_at AS "createdAt", updated_at AS "updatedAt"
             FROM farmer_subsidies
             ORDER BY category, name`
        );
        if (Array.isArray(dbFull.rows) && dbFull.rows.length > 0) {
            const { extMap, statusMap } = await loadHistoryMapsFromDb();
            const mapRow = r => {
                const hydrated = {
                    ...r,
                    extensionHistory: extMap.get(r.slug) || [],
                    statusHistory: statusMap.get(r.slug) || []
                };
                return evaluateLifecycle
                    ? evaluateSchemeLifecycle(hydrated, nowDate)
                    : preservePersistedLifecycleRow(hydrated);
            };
            const normalized = dbFull.rows.map(mapRow);
            if (evaluateLifecycle) {
                memSubsidiesCatalog = { data: normalized, fetchedAt: Date.now(), persistenceMode: 'postgresql_tables' };
            }
            return normalized;
        }
    } catch (_) {}

    // 2. Fallback to non-expiring structured lifecycle cache in seasonal_cache
    for (const cacheKey of [SUBSIDIES_LIFECYCLE_CACHE_KEY, SUBSIDIES_CATALOG_CACHE_KEY]) {
        try {
            const cached = await query(
                'SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1',
                [cacheKey]
            );
            if (Array.isArray(cached.rows[0]?.payload) && cached.rows[0].payload.length > 0) {
                const normalized = cached.rows[0].payload.map(item =>
                    evaluateLifecycle
                        ? evaluateSchemeLifecycle(item, nowDate)
                        : preservePersistedLifecycleRow(item)
                );
                if (evaluateLifecycle) {
                    memSubsidiesCatalog = { data: normalized, fetchedAt: Date.now(), persistenceMode: 'seasonal_cache_fallback' };
                }
                return normalized;
            }
        } catch (_) {}
    }

    // 3. Fallback to Migration 006 base farmer_subsidies schema if populated
    try {
        const dbTable = await query(
            `SELECT slug, name, category, level, state_scope AS "stateScope", short_description AS "shortDescription",
                    eligibility, benefits, required_documents AS "requiredDocuments",
                    application_procedure AS "applicationProcedure", application_deadline AS "applicationDeadline",
                    application_status AS "applicationStatus", official_website AS "officialWebsite",
                    source_name AS "sourceName", verification_status AS "verificationStatus",
                    last_verified_at AS "lastVerifiedAt", portal_http_status AS "portalHttpStatus",
                    content_hash AS "contentHash", official_updates AS "officialUpdates"
             FROM farmer_subsidies
             ORDER BY category, name`
        );
        if (Array.isArray(dbTable.rows) && dbTable.rows.length > 0) {
            const normalized = dbTable.rows.map(r =>
                evaluateLifecycle
                    ? evaluateSchemeLifecycle(r, nowDate)
                    : preservePersistedLifecycleRow(r)
            );
            if (evaluateLifecycle) {
                memSubsidiesCatalog = { data: normalized, fetchedAt: Date.now(), persistenceMode: 'postgresql_base_table' };
            }
            return normalized;
        }
    } catch (_) {}

    if (!evaluateLifecycle) {
        return OFFICIAL_VERIFIED_SUBSIDIES.map(s => preservePersistedLifecycleRow({
            ...s,
            verificationStatus: 'REFERENCE_UNCHECKED',
            portalReachable: null,
            portalLastCheckedAt: null,
            referenceReviewedAt: SUBSIDY_REFERENCE_REVIEWED_AT,
            lastVerifiedAt: SUBSIDY_REFERENCE_REVIEWED_AT
        }));
    }

    const defaults = buildDefaultSubsidiesList(nowDate);
    memSubsidiesCatalog = { data: defaults, fetchedAt: Date.now(), persistenceMode: 'in_memory_reference_defaults' };
    return defaults;
}

async function getCurrentPersistenceMode() {
    if (memSubsidiesCatalog?.persistenceMode) return memSubsidiesCatalog.persistenceMode;
    try {
        const check007 = await query(`SELECT to_regclass('public.subsidy_extension_history') IS NOT NULL AS ready`);
        if (check007.rows[0]?.ready) return 'postgresql_tables';
    } catch (_) {}
    return 'seasonal_cache_fallback';
}

async function persistSubsidiesCatalog(catalog) {
    memSubsidiesCatalog = { data: catalog, fetchedAt: Date.now(), persistenceMode: memSubsidiesCatalog?.persistenceMode || 'seasonal_cache_fallback' };
    // Persist full structured catalog non-expiring in seasonal_cache fallback so cold starts never lose scheme records or expired history
    for (const cacheKey of [SUBSIDIES_LIFECYCLE_CACHE_KEY, SUBSIDIES_CATALOG_CACHE_KEY]) {
        try {
            await query(
                `INSERT INTO seasonal_cache (key, payload, expires_at)
                 VALUES ($1, $2::jsonb, $3::timestamptz)
                 ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                [cacheKey, JSON.stringify(catalog), NON_EXPIRING_CACHE_TS]
            );
        } catch (_) {}
    }

    // Attempt full relational UPSERT (Migration 007), then fallback to Migration 006 base columns silently if unapplied
    let has007Columns = true;
    for (const item of catalog) {
        if (has007Columns) {
            try {
                await query(
                    `INSERT INTO farmer_subsidies (
                        slug, scheme_id, name, category, level, state_scope, department, short_description,
                        eligibility, benefits, subsidy_summary, max_assistance_amount, required_documents,
                        application_procedure, application_start_date, application_deadline, application_deadline_at,
                        deadline_timezone, deadline_has_explicit_time, deadline_verification_status,
                        publication_status, accepting_applications, official_website, official_application_portal,
                        source_name, application_status, lifecycle_status, verification_status, last_verified_at,
                        portal_http_status, portal_reachable, portal_last_checked_at, portal_content_changed,
                        portal_content_hash, portal_etag, portal_last_modified, reference_reviewed_at,
                        eligibility_verified, benefits_verified, flagged_for_review, review_note, verified_by,
                        content_hash, official_updates, updated_at
                    ) VALUES (
                        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18,$19,$20,$21,$22,
                        $23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44::jsonb,NOW()
                    )
                    ON CONFLICT (slug) DO UPDATE SET
                        scheme_id = EXCLUDED.scheme_id,
                        name = EXCLUDED.name,
                        category = EXCLUDED.category,
                        level = EXCLUDED.level,
                        state_scope = EXCLUDED.state_scope,
                        department = EXCLUDED.department,
                        short_description = EXCLUDED.short_description,
                        eligibility = EXCLUDED.eligibility,
                        benefits = EXCLUDED.benefits,
                        subsidy_summary = EXCLUDED.subsidy_summary,
                        max_assistance_amount = EXCLUDED.max_assistance_amount,
                        required_documents = EXCLUDED.required_documents,
                        application_procedure = EXCLUDED.application_procedure,
                        application_start_date = EXCLUDED.application_start_date,
                        application_deadline = EXCLUDED.application_deadline,
                        application_deadline_at = EXCLUDED.application_deadline_at,
                        deadline_timezone = EXCLUDED.deadline_timezone,
                        deadline_has_explicit_time = EXCLUDED.deadline_has_explicit_time,
                        deadline_verification_status = EXCLUDED.deadline_verification_status,
                        publication_status = EXCLUDED.publication_status,
                        accepting_applications = EXCLUDED.accepting_applications,
                        official_website = EXCLUDED.official_website,
                        official_application_portal = EXCLUDED.official_application_portal,
                        source_name = EXCLUDED.source_name,
                        application_status = EXCLUDED.application_status,
                        lifecycle_status = EXCLUDED.lifecycle_status,
                        verification_status = EXCLUDED.verification_status,
                        last_verified_at = EXCLUDED.last_verified_at,
                        portal_http_status = EXCLUDED.portal_http_status,
                        portal_reachable = EXCLUDED.portal_reachable,
                        portal_last_checked_at = EXCLUDED.portal_last_checked_at,
                        portal_content_changed = EXCLUDED.portal_content_changed,
                        portal_content_hash = EXCLUDED.portal_content_hash,
                        portal_etag = EXCLUDED.portal_etag,
                        portal_last_modified = EXCLUDED.portal_last_modified,
                        reference_reviewed_at = EXCLUDED.reference_reviewed_at,
                        eligibility_verified = EXCLUDED.eligibility_verified,
                        benefits_verified = EXCLUDED.benefits_verified,
                        flagged_for_review = EXCLUDED.flagged_for_review,
                        review_note = EXCLUDED.review_note,
                        verified_by = EXCLUDED.verified_by,
                        content_hash = EXCLUDED.content_hash,
                        official_updates = EXCLUDED.official_updates,
                        updated_at = NOW()`,
                    [
                        item.slug, item.schemeId || item.slug, item.name, item.category, item.level, item.stateScope,
                        item.department || item.sourceName, item.shortDescription, item.eligibility, item.benefits,
                        item.subsidyAmountOrPercent || null, item.maxAssistanceAmount || null,
                        JSON.stringify(item.requiredDocuments || []), item.applicationProcedure,
                        item.applicationStartDate || null, item.applicationDeadline, item.applicationDeadlineAt || null,
                        item.deadlineTimezone || 'Asia/Kolkata', Boolean(item.deadlineHasExplicitTime),
                        item.deadlineVerificationStatus || 'UNVERIFIED_NEEDS_CHECK',
                        item.publicationStatus || 'PUBLISHED', Boolean(item.acceptingApplications),
                        item.officialWebsite, item.officialApplicationPortal || item.officialWebsite, item.sourceName,
                        item.applicationStatus, item.applicationStatus, item.verificationStatus || 'REFERENCE_UNCHECKED',
                        item.lastVerifiedAt || SUBSIDY_REFERENCE_REVIEWED_AT, item.portalHttpStatus || null,
                        typeof item.portalReachable === 'boolean' ? item.portalReachable : null,
                        item.portalLastCheckedAt || null, Boolean(item.portalContentChanged),
                        item.portalContentHash || null, item.portalEtag || null, item.portalLastModified || null,
                        item.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
                        Boolean(item.eligibilityVerified), Boolean(item.benefitsVerified),
                        Boolean(item.flaggedForReview), item.reviewNote || null, item.verifiedBy || null,
                        item.contentHash || computeSubsidyHash(item), JSON.stringify(item.officialUpdates || [])
                    ]
                );
                memSubsidiesCatalog.persistenceMode = 'postgresql_tables';
                continue;
            } catch (_) {
                has007Columns = false;
            }
        }
        try {
            await query(
                `INSERT INTO farmer_subsidies (
                    slug, name, category, level, state_scope, short_description,
                    eligibility, benefits, required_documents, application_procedure,
                    application_deadline, application_status, official_website, source_name,
                    verification_status, last_verified_at, portal_http_status, content_hash, official_updates, updated_at
                ) VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,NOW()
                )
                ON CONFLICT (slug) DO UPDATE SET
                    name = EXCLUDED.name,
                    category = EXCLUDED.category,
                    level = EXCLUDED.level,
                    state_scope = EXCLUDED.state_scope,
                    short_description = EXCLUDED.short_description,
                    eligibility = EXCLUDED.eligibility,
                    benefits = EXCLUDED.benefits,
                    required_documents = EXCLUDED.required_documents,
                    application_procedure = EXCLUDED.application_procedure,
                    application_deadline = EXCLUDED.application_deadline,
                    application_status = EXCLUDED.application_status,
                    official_website = EXCLUDED.official_website,
                    source_name = EXCLUDED.source_name,
                    verification_status = EXCLUDED.verification_status,
                    last_verified_at = EXCLUDED.last_verified_at,
                    portal_http_status = EXCLUDED.portal_http_status,
                    content_hash = EXCLUDED.content_hash,
                    official_updates = EXCLUDED.official_updates,
                    updated_at = NOW()`,
                [
                    item.slug, item.name, item.category, item.level, item.stateScope, item.shortDescription,
                    item.eligibility, item.benefits, JSON.stringify(item.requiredDocuments || []),
                    item.applicationProcedure, item.applicationDeadline, item.applicationStatus,
                    item.officialWebsite, item.sourceName, item.verificationStatus || 'REFERENCE_UNCHECKED',
                    item.lastVerifiedAt || SUBSIDY_REFERENCE_REVIEWED_AT, item.portalHttpStatus || null,
                    item.contentHash || computeSubsidyHash(item), JSON.stringify(item.officialUpdates || [])
                ]
            );
            memSubsidiesCatalog.persistenceMode = 'postgresql_base_table';
        } catch (_) {
            break;
        }
    }
}

async function recordExtensionHistoryDb(entry) {
    try {
        await query(
            `INSERT INTO subsidy_extension_history (
                scheme_slug, previous_deadline_at, previous_deadline_text,
                new_deadline_at, new_deadline_text, announcement_source,
                announcement_url, verified_at, recorded_by, notes
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [
                entry.schemeSlug, entry.previousDeadlineAt || null, entry.previousDeadlineText || null,
                entry.newDeadlineAt || null, entry.newDeadlineText, entry.announcementSource,
                entry.announcementUrl, entry.verifiedAt || new Date().toISOString(),
                entry.recordedBy || 'system', entry.notes || null
            ]
        );
    } catch (_) {}
    try {
        const cur = await query('SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1', [SUBSIDIES_EXTENSION_HISTORY_KEY]);
        const list = Array.isArray(cur.rows[0]?.payload) ? cur.rows[0].payload : [];
        list.unshift(entry);
        await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, $3::timestamptz)
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [SUBSIDIES_EXTENSION_HISTORY_KEY, JSON.stringify(list.slice(0, 500)), NON_EXPIRING_CACHE_TS]
        );
    } catch (_) {}
}

async function recordStatusHistoryDb(entry) {
    try {
        await query(
            `INSERT INTO subsidy_status_history (
                scheme_slug, previous_status, new_status, reason, trigger_source, changed_by, changed_at
             ) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [
                entry.schemeSlug, entry.previousStatus || null, entry.newStatus,
                entry.reason || null, entry.triggerSource || 'system',
                entry.changedBy || 'system', entry.changedAt || new Date().toISOString()
            ]
        );
    } catch (_) {}
    try {
        const cur = await query('SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1', [SUBSIDIES_STATUS_HISTORY_KEY]);
        const list = Array.isArray(cur.rows[0]?.payload) ? cur.rows[0].payload : [];
        list.unshift(entry);
        await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, $3::timestamptz)
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [SUBSIDIES_STATUS_HISTORY_KEY, JSON.stringify(list.slice(0, 1000)), NON_EXPIRING_CACHE_TS]
        );
    } catch (_) {}
}

async function readSubsidySyncStatus() {
    if (
        memSubsidySyncStatus &&
        memSubsidySyncStatus.data &&
        (Date.now() - memSubsidySyncStatus.fetchedAt < SUBSIDY_MEM_CACHE_TTL_MS)
    ) {
        return memSubsidySyncStatus.data;
    }
    try {
        const res = await query('SELECT payload FROM seasonal_cache WHERE key = $1 LIMIT 1', [SUBSIDIES_SYNC_STATUS_KEY]);
        if (res.rows[0]?.payload) {
            memSubsidySyncStatus = { data: res.rows[0].payload, fetchedAt: Date.now() };
            return memSubsidySyncStatus.data;
        }
    } catch (_) {}
    return {
        status: 'IDLE',
        lastSyncedAt: null,
        lastSuccessAt: null,
        triggerSource: null,
        sourcesChecked: 0,
        portalsReachable: 0,
        portalsUnreachable: 0,
        portalChangesDetected: 0,
        schemesChecked: OFFICIAL_VERIFIED_SUBSIDIES.length,
        schemesUpdated: 0,
        schemesExpiredNow: 0,
        announcementsAdded: 0,
        noNewUpdates: false,
        nextScheduledAt: getNextDailySubsidiesScheduleIso()
    };
}

async function saveSubsidySyncStatus(statusPayload) {
    memSubsidySyncStatus = { data: statusPayload, fetchedAt: Date.now() };
    try {
        await query(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + INTERVAL '30 days')
             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
            [SUBSIDIES_SYNC_STATUS_KEY, JSON.stringify(statusPayload)]
        );
    } catch (_) {}
    try {
        await query(
            `INSERT INTO subsidy_sync_logs (
                started_at, completed_at, status, trigger_source, sources_checked,
                portals_reachable, schemes_checked, schemes_updated, announcements_added, error_message, duration_ms
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [
                statusPayload.startedAt,
                statusPayload.lastSyncedAt,
                statusPayload.status,
                statusPayload.triggerSource,
                statusPayload.sourcesChecked || 0,
                statusPayload.portalsReachable || 0,
                statusPayload.schemesChecked || 0,
                statusPayload.schemesUpdated || 0,
                statusPayload.announcementsAdded || 0,
                statusPayload.errorMessage || null,
                statusPayload.durationMs || 0
            ]
        );
    } catch (_) {}
}

async function acquireSubsidySyncLease({ timeoutMs = 5000, ttlSeconds = 90 } = {}) {
    return acquireSeasonalLock({
        key: SUBSIDIES_LEASE_KEY,
        ttlSeconds,
        timeoutMs,
        owner: 'subsidies_sync'
    });
}

async function releaseSubsidySyncLease(lockToken, { timeoutMs = 5000 } = {}) {
    return releaseSeasonalLock({
        key: SUBSIDIES_LEASE_KEY,
        lockToken,
        timeoutMs
    });
}

function normalizeStateTokens(str = '') {
    return String(str || '')
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
}

function matchesFarmerStateScope(scheme = {}, farmerState = '') {
    const level = String(scheme.level || '').toLowerCase();
    const scope = String(scheme.stateScope || '').toLowerCase();
    if (level === 'central' || scope.includes('all india') || scope.includes('nationwide') || !scope) {
        return true;
    }
    const cleanFarmerState = String(farmerState || '').trim().toLowerCase();
    if (!cleanFarmerState) return false;
    if (scope.includes(cleanFarmerState)) return true;
    const scopeTokens = normalizeStateTokens(scope);
    const farmerTokens = normalizeStateTokens(cleanFarmerState);
    return farmerTokens.length > 0 && farmerTokens.every(tok => scopeTokens.includes(tok));
}

function prepareSubsidyLifecycleNotifications(transitions = [], { dryRun = true } = {}) {
    const candidates = [];
    const seenTags = new Set();
    for (const tr of transitions) {
        if (!tr || !tr.slug || !tr.newStatus) continue;
        let templateKey = null;
        if (tr.previousStatus === 'UPCOMING' && tr.newStatus === 'ACTIVE') {
            templateKey = 'SUBSIDY_SCHEME_OPENED';
        } else if (tr.newStatus === 'EXTENDED') {
            templateKey = 'SUBSIDY_DEADLINE_EXTENDED';
        } else if (tr.newStatus === 'EXPIRED') {
            templateKey = 'SUBSIDY_WINDOW_CLOSED';
        } else if (Number.isFinite(tr.daysRemaining) && tr.daysRemaining > 0 && tr.daysRemaining <= 7 && tr.deadlineVerified) {
            templateKey = 'SUBSIDY_DEADLINE_REMINDER';
        } else if (tr.announcementAdded) {
            templateKey = 'SUBSIDY_OFFICIAL_ANNOUNCEMENT';
        }
        if (!templateKey) continue;
        const dedupKey = `${templateKey}_${tr.slug}_${tr.deadlineKey || tr.dateKey || ''}`;
        if (seenTags.has(dedupKey)) continue;
        seenTags.add(dedupKey);
        candidates.push({
            templateKey,
            schemeSlug: tr.slug,
            schemeName: tr.name,
            level: tr.level || (String(tr.stateScope || '').toLowerCase().includes('all india') ? 'Central' : 'State'),
            stateScope: tr.stateScope,
            newStatus: tr.newStatus,
            applicationDeadlineAt: tr.applicationDeadlineAt || null,
            deadlineText: tr.applicationDeadline || tr.applicationDeadlineAt || 'official portal schedule',
            daysRemaining: Number.isFinite(tr.daysRemaining) ? tr.daysRemaining : null,
            summary: tr.officialSummary || 'official portal notice',
            dedupTag: dedupKey,
            dryRun: Boolean(dryRun),
            respectPreferences: true
        });
    }
    return candidates;
}

async function dispatchSubsidyLifecycleNotifications(candidates = [], {
    dryRun = (process.env.ALERTGUARD_DRY_RUN === 'true' || process.env.NODE_ENV === 'test'),
    targetFarmerIds = null,
    persistInAppForTargets = false
} = {}) {
    const summary = {
        attempted: 0,
        dispatched: 0,
        simulated: 0,
        suppressed: 0,
        skippedOutOfState: 0,
        deduped: 0,
        dryRun: Boolean(dryRun),
        previews: []
    };
    if (!Array.isArray(candidates) || candidates.length === 0) {
        return summary;
    }

    let notificationService = null;
    try {
        notificationService = require('./notificationService');
    } catch (_) {
        return summary;
    }

    let targetFarmers = [];
    try {
        if (Array.isArray(targetFarmerIds) && targetFarmerIds.length > 0) {
            const cleanIds = targetFarmerIds.map(id => String(id).trim()).filter(Boolean);
            if (cleanIds.length === 0) return summary;
            const res = await query(
                `SELECT f.id, f.state, f.district, f.preferred_language
                 FROM farmers f
                 WHERE f.id = ANY($1::uuid[]) AND COALESCE(f.is_active, TRUE) = TRUE`,
                [cleanIds]
            );
            targetFarmers = res.rows || [];
        } else {
            const res = await query(
                `SELECT f.id, f.state, f.district, f.preferred_language
                 FROM farmers f
                 INNER JOIN notification_preferences np ON np.farmer_id = f.id
                 WHERE COALESCE(f.is_active, TRUE) = TRUE
                   AND COALESCE(f.is_verified, TRUE) = TRUE
                   AND np.scheme_alerts = TRUE
                 LIMIT 500`
            );
            targetFarmers = res.rows || [];
        }
    } catch (_) {
        return summary;
    }

    if (!targetFarmers.length) return summary;

    for (const cand of candidates) {
        const priority = cand.templateKey === 'SUBSIDY_DEADLINE_REMINDER' ? 'HIGH' : 'MEDIUM';
        const templateVars = {
            schemeName: cand.schemeName,
            deadlineText: cand.deadlineText || cand.applicationDeadlineAt || 'official portal schedule',
            daysRemaining: cand.daysRemaining != null ? String(cand.daysRemaining) : 'few',
            summary: cand.summary || 'latest notice'
        };

        for (const farmer of targetFarmers) {
            if (!matchesFarmerStateScope(cand, farmer.state)) {
                summary.skippedOutOfState++;
                continue;
            }

            const rawLang = String(farmer.preferred_language || 'en').toLowerCase().trim();
            const lang = ASSISTANT_SUPPORTED_LANGS.has(rawLang) ? rawLang : 'en';
            const unified = await notificationService.getUnifiedPreferences(farmer.id);
            const prefs = unified?.preferences || {};
            if (!notificationService.isNotificationAllowed(prefs, 'SCHEME', priority)) {
                summary.suppressed++;
                summary.previews.push({
                    farmerId: farmer.id,
                    schemeSlug: cand.schemeSlug,
                    templateKey: cand.templateKey,
                    lang,
                    sent: false,
                    suppressed: true,
                    reason: 'scheme_alerts disabled or not allowed'
                });
                continue;
            }

            const localized = formatTemplate(cand.templateKey, lang, templateVars);
            const isRecentDup = await notificationService.isDuplicateRecentAlert(
                farmer.id,
                localized.title,
                'SCHEME',
                24,
                {
                    district: cand.stateScope || 'All India',
                    crop: cand.schemeSlug,
                    condition: cand.templateKey,
                    date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
                },
                priority
            );

            if (isRecentDup) {
                summary.deduped++;
                summary.previews.push({
                    farmerId: farmer.id,
                    schemeSlug: cand.schemeSlug,
                    templateKey: cand.templateKey,
                    lang,
                    sent: false,
                    deduped: true
                });
                continue;
            }

            summary.attempted++;
            if (dryRun && !persistInAppForTargets) {
                summary.simulated++;
                summary.previews.push({
                    farmerId: farmer.id,
                    schemeSlug: cand.schemeSlug,
                    templateKey: cand.templateKey,
                    lang,
                    title: localized.title,
                    body: localized.body,
                    sent: false,
                    simulated: true
                });
                continue;
            }

            const sentRes = await notificationService.sendSmartNotification(farmer.id, {
                templateKey: cand.templateKey,
                templateVars,
                title: localized.title,
                message: localized.body,
                type: 'SCHEME',
                priority,
                source: 'SUBSIDIES_LIFECYCLE',
                actionUrl: `/subsidies.html?scheme=${encodeURIComponent(cand.schemeSlug)}`,
                metadata: {
                    schemeSlug: cand.schemeSlug,
                    schemeName: cand.schemeName,
                    stateScope: cand.stateScope,
                    crop: cand.schemeSlug,
                    district: cand.stateScope || 'All India',
                    condition: cand.templateKey,
                    dedupTag: cand.dedupTag,
                    lang
                },
                preventSpamHours: 24,
                tag: cand.dedupTag,
                skipPush: Boolean(dryRun)
            });

            if (sentRes?.suppressed) {
                if (String(sentRes.reason || '').toLowerCase().includes('duplicate')) {
                    summary.deduped++;
                } else {
                    summary.suppressed++;
                }
            } else {
                summary.dispatched++;
            }
            summary.previews.push({
                farmerId: farmer.id,
                schemeSlug: cand.schemeSlug,
                templateKey: cand.templateKey,
                lang,
                title: localized.title,
                body: localized.body,
                sent: !sentRes?.suppressed,
                held: Boolean(sentRes?.held),
                simulatedPush: Boolean(dryRun),
                notificationId: sentRes?.notification?.id || null
            });
        }
    }
    return summary;
}

async function runDailySubsidiesSync({ triggerSource = 'manual', now = new Date(), lockTimeoutMs } = {}) {
    if (localSyncInProgress) {
        return { status: 'SKIPPED_LOCKED', reason: 'Sync already in progress in this instance' };
    }
    localSyncInProgress = true;
    const nowDate = toValidDate(now);
    const startedAt = nowDate.toISOString();
    const t0 = Date.now();
    const lease = await acquireSubsidySyncLease({ timeoutMs: lockTimeoutMs });
    if (!lease || !lease.acquired) {
        localSyncInProgress = false;
        if (lease?.reason === 'lock_held') {
            return { status: 'SKIPPED_LOCKED', reason: 'Active database sync lease held by another run' };
        }
        return {
            status: 'LOCK_UNAVAILABLE',
            reason: lease?.reason === 'lock_timeout'
                ? 'Timed out acquiring database sync lock'
                : 'Database sync lock unavailable (failed closed)',
            lockError: lease?.error || lease?.reason || 'lock_error'
        };
    }

    try {
        // Load raw persisted scheme statuses BEFORE re-evaluating against nowDate so UPCOMING->ACTIVE / ACTIVE->EXPIRED transitions are detected reliably
        const existingCatalog = await loadCurrentSubsidiesCatalog({
            now: nowDate,
            evaluateLifecycle: false,
            bypassMemCache: true
        });
        const existingBySlug = new Map(existingCatalog.map(s => [s.slug, s]));
        // Preserve custom admin-added schemes too (never drop non-seed stored schemes)
        const baseMap = new Map(OFFICIAL_VERIFIED_SUBSIDIES.map(s => [s.slug, s]));
        const allDefinitions = [...OFFICIAL_VERIFIED_SUBSIDIES];
        for (const existingItem of existingCatalog) {
            if (!baseMap.has(existingItem.slug)) {
                allDefinitions.push(existingItem);
            }
        }

        const errors = [];
        const pibUrls = [
            'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Reg=3',
            'https://pib.gov.in/RssMain.aspx?ModId=8&Lang=1&Reg=3'
        ];
        const pibItems = [];
        const seenPibUrls = new Set();
        let sourcesChecked = 0;

        await Promise.all(pibUrls.map(async (u) => {
            sourcesChecked++;
            const r = await fetchWithRetry(u, 3);
            if (r.ok && typeof r.data === 'string') {
                for (const item of parsePibRssItems(r.data)) {
                    if (!seenPibUrls.has(item.url)) {
                        seenPibUrls.add(item.url);
                        pibItems.push(item);
                    }
                }
            } else {
                errors.push(`PIB:${r.error || r.status}`);
            }
        }));

        const nowIso = nowDate.toISOString();
        const urlCheckCache = new Map();
        const uniquePortalUrls = [...new Set(allDefinitions.map(s => s.officialWebsite).filter(Boolean))];
        await Promise.all(uniquePortalUrls.map(async (portalUrl) => {
            sourcesChecked++;
            const resCheck = await fetchWithRetry(portalUrl, 3);
            urlCheckCache.set(portalUrl, resCheck);
            if (!resCheck.ok) {
                errors.push(`PORTAL(${portalUrl}):${resCheck.error || resCheck.status}`);
            }
        }));

        let portalsReachable = 0;
        let portalsUnreachable = 0;
        let portalChangesDetected = 0;
        let schemesUpdated = 0;
        let schemesExpiredNow = 0;
        let announcementsAdded = 0;
        const lifecycleTransitions = [];
        const mergedCatalog = [];
        const istToday = getIstDateKey(nowDate);

        for (const baseDef of allDefinitions) {
            const prev = existingBySlug.get(baseDef.slug) || {};
            const portalProbe = urlCheckCache.get(baseDef.officialWebsite);
            const isReachable = Boolean(portalProbe && portalProbe.ok);
            if (isReachable) portalsReachable++;
            else portalsUnreachable++;

            const prevUpdates = Array.isArray(prev.officialUpdates) ? prev.officialUpdates : [];
            const knownUpdateUrls = new Set(prevUpdates.map(u => u.url));
            const matchingPib = pibItems.filter(p => {
                const hay = `${p.title} ${p.summary}`.toLowerCase();
                return (baseDef.keywords || []).some(kw => hay.includes(kw));
            });

            const nextUpdates = [...prevUpdates];
            let schemeAddedAnnouncement = false;
            for (const m of matchingPib) {
                if (!knownUpdateUrls.has(m.url)) {
                    knownUpdateUrls.add(m.url);
                    nextUpdates.unshift(m);
                    announcementsAdded++;
                    schemeAddedAnnouncement = true;
                }
            }

            const hashChanged = Boolean(
                isReachable &&
                prev.portalContentHash &&
                portalProbe?.portalContentHash &&
                prev.portalContentHash !== portalProbe.portalContentHash
            );
            const metaChanged = Boolean(
                isReachable && (
                    (prev.portalEtag && portalProbe?.etag && prev.portalEtag !== portalProbe.etag) ||
                    (prev.portalLastModified && portalProbe?.lastModified && prev.portalLastModified !== portalProbe.lastModified)
                )
            );
            const portalContentChanged = hashChanged || metaChanged;
            if (portalContentChanged) portalChangesDetected++;

            // Honest separation: portal HTTP 200 proves reachability only, never full scheme-rule verification
            let verificationStatus = 'PORTAL_UNREACHABLE';
            if (isReachable) {
                verificationStatus = nextUpdates.length > 0
                    ? 'REFERENCE_WITH_PIB_UPDATES'
                    : 'REFERENCE_PORTAL_REACHABLE';
            }

            // Preserve stored lifecycle fields (deadlines, extensions, pauses, discontinuations) over static seed defaults
            const mergedInput = {
                ...baseDef,
                ...prev,
                slug: baseDef.slug,
                category: normalizeSubsidyCategory(prev.category || baseDef.category),
                officialWebsite: prev.officialWebsite || baseDef.officialWebsite,
                verificationStatus,
                portalReachable: isReachable,
                portalLastCheckedAt: nowIso,
                portalHttpStatus: portalProbe?.status || null,
                portalContentChanged,
                portalContentHash: (isReachable && portalProbe?.portalContentHash)
                    ? portalProbe.portalContentHash
                    : (prev.portalContentHash || null),
                portalEtag: (isReachable && portalProbe?.etag) ? portalProbe.etag : (prev.portalEtag || null),
                portalLastModified: (isReachable && portalProbe?.lastModified) ? portalProbe.lastModified : (prev.portalLastModified || null),
                referenceReviewedAt: prev.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
                lastVerifiedAt: schemeAddedAnnouncement
                    ? nowIso
                    : (prev.lastVerifiedAt || prev.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT),
                officialUpdates: nextUpdates.slice(0, 5),
                extensionHistory: Array.isArray(prev.extensionHistory) ? prev.extensionHistory : [],
                statusHistory: Array.isArray(prev.statusHistory) ? prev.statusHistory : []
            };

            const prevLifecycleStatus = prev.applicationStatus || baseDef.applicationStatus;
            const evaluated = evaluateSchemeLifecycle(mergedInput, nowDate);

            // Idempotent status transition logging (skip repeat logging if already recorded as this status)
            if (prevLifecycleStatus && evaluated.applicationStatus !== prevLifecycleStatus) {
                const reasonText = evaluated.applicationStatus === 'EXPIRED'
                    ? `Automatic IST expiry after verified deadline (${evaluated.applicationDeadlineAt || istToday})`
                    : (prevLifecycleStatus === 'UPCOMING' && evaluated.applicationStatus === 'ACTIVE'
                        ? `Application window opened in IST (${evaluated.applicationStartDate || istToday})`
                        : 'Daily lifecycle evaluation');
                const statusEvent = {
                    schemeSlug: evaluated.slug,
                    previousStatus: prevLifecycleStatus,
                    newStatus: evaluated.applicationStatus,
                    reason: reasonText,
                    triggerSource,
                    changedBy: 'system',
                    changedAt: nowIso
                };
                evaluated.statusHistory = [statusEvent, ...(evaluated.statusHistory || [])].slice(0, 50);
                await recordStatusHistoryDb(statusEvent);
                if (evaluated.applicationStatus === 'EXPIRED') {
                    schemesExpiredNow++;
                }
                lifecycleTransitions.push({
                    slug: evaluated.slug,
                    name: evaluated.name,
                    level: evaluated.level,
                    stateScope: evaluated.stateScope,
                    previousStatus: prevLifecycleStatus,
                    newStatus: evaluated.applicationStatus,
                    applicationDeadline: evaluated.applicationDeadline,
                    applicationDeadlineAt: evaluated.applicationDeadlineAt,
                    deadlineVerified: evaluated.deadlineVerified,
                    daysRemaining: evaluated.daysRemaining,
                    deadlineKey: evaluated.applicationDeadlineAt || istToday,
                    dateKey: istToday,
                    announcementAdded: schemeAddedAnnouncement
                });
            } else if (
                schemeAddedAnnouncement ||
                (['ACTIVE', 'EXTENDED'].includes(evaluated.applicationStatus) &&
                    Number.isFinite(evaluated.daysRemaining) &&
                    evaluated.daysRemaining > 0 &&
                    evaluated.daysRemaining <= 7 &&
                    evaluated.deadlineVerified)
            ) {
                lifecycleTransitions.push({
                    slug: evaluated.slug,
                    name: evaluated.name,
                    level: evaluated.level,
                    stateScope: evaluated.stateScope,
                    previousStatus: prevLifecycleStatus,
                    newStatus: evaluated.applicationStatus,
                    applicationDeadline: evaluated.applicationDeadline,
                    applicationDeadlineAt: evaluated.applicationDeadlineAt,
                    deadlineVerified: evaluated.deadlineVerified,
                    daysRemaining: evaluated.daysRemaining,
                    deadlineKey: evaluated.applicationDeadlineAt || istToday,
                    dateKey: istToday,
                    announcementAdded: schemeAddedAnnouncement
                });
            }

            evaluated.contentHash = computeSubsidyHash(evaluated);
            if (!prev.contentHash || prev.contentHash !== evaluated.contentHash) {
                schemesUpdated++;
            }
            mergedCatalog.push(evaluated);
        }

        await persistSubsidiesCatalog(mergedCatalog);

        const isDryRunSync = process.env.ALERTGUARD_DRY_RUN === 'true' || process.env.NODE_ENV === 'test';
        const preparedNotifications = prepareSubsidyLifecycleNotifications(lifecycleTransitions, {
            dryRun: isDryRunSync
        });
        const notificationDispatchSummary = await dispatchSubsidyLifecycleNotifications(preparedNotifications, {
            dryRun: isDryRunSync
        }).catch(() => ({
            attempted: 0, dispatched: 0, simulated: 0, suppressed: 0, skippedOutOfState: 0, deduped: 0
        }));

        const counts = {
            active: mergedCatalog.filter(s => s.applicationStatus === 'ACTIVE').length,
            extended: mergedCatalog.filter(s => s.applicationStatus === 'EXTENDED').length,
            upcoming: mergedCatalog.filter(s => s.applicationStatus === 'UPCOMING').length,
            expired: mergedCatalog.filter(s => s.applicationStatus === 'EXPIRED').length,
            ongoing: mergedCatalog.filter(s => s.applicationStatus === 'ONGOING').length,
            paused: mergedCatalog.filter(s => s.applicationStatus === 'PAUSED').length,
            discontinued: mergedCatalog.filter(s => s.applicationStatus === 'DISCONTINUED').length,
            underVerification: mergedCatalog.filter(s => s.applicationStatus === 'UNDER_VERIFICATION').length
        };

        const completedAt = new Date().toISOString();
        const durationMs = Date.now() - t0;
        const prevStatus = await readSubsidySyncStatus();
        const statusSummary = {
            status: errors.length > 0 && portalsReachable === 0 ? 'FAILED' : (errors.length > 0 ? 'PARTIAL' : 'SUCCESS'),
            startedAt,
            lastSyncedAt: completedAt,
            lastSuccessAt: portalsReachable > 0 ? completedAt : (prevStatus?.lastSuccessAt || null),
            istDateChecked: istToday,
            triggerSource,
            sourcesChecked,
            portalsReachable,
            portalsUnreachable,
            portalChangesDetected,
            schemesChecked: mergedCatalog.length,
            schemesUpdated,
            schemesExpiredNow,
            lifecycleCounts: counts,
            announcementsAdded,
            preparedNotificationCount: preparedNotifications.length,
            notificationsDispatched: notificationDispatchSummary.dispatched || 0,
            notificationsSimulated: notificationDispatchSummary.simulated || 0,
            notificationsSuppressed: notificationDispatchSummary.suppressed || 0,
            persistenceMode: await getCurrentPersistenceMode(),
            noNewUpdates: announcementsAdded === 0 && schemesUpdated === 0 && portalChangesDetected === 0 && schemesExpiredNow === 0,
            pibFeedCount: pibItems.length,
            errors,
            errorMessage: errors.length > 0 ? errors.join('; ') : null,
            durationMs,
            nextScheduledAt: getNextDailySubsidiesScheduleIso()
        };
        await saveSubsidySyncStatus(statusSummary);
        return statusSummary;
    } finally {
        await releaseSubsidySyncLease(lease.lockToken, { timeoutMs: lockTimeoutMs });
        localSyncInProgress = false;
    }
}

async function applyOfficialDeadlineExtension(slug, payload = {}, { now = new Date() } = {}) {
    const nowDate = now instanceof Date ? now : new Date(now);
    const nowIso = nowDate.toISOString();
    const {
        newDeadlineAt,
        newDeadlineText,
        announcementSource,
        announcementUrl,
        officialVerified = false,
        deadlineHasExplicitTime = false,
        verifiedAt = nowIso,
        recordedBy = 'admin',
        notes = ''
    } = payload;

    const catalog = await loadCurrentSubsidiesCatalog({ now: nowDate });
    const idx = catalog.findIndex(s => s.slug === slug);
    if (idx === -1) {
        return { ok: false, statusCode: 404, error: `Scheme not found: ${slug}` };
    }
    const target = { ...catalog[idx] };

    // Strict guard: NEVER extend a deadline on unofficial news or unverified portal ping
    if (officialVerified !== true || !announcementSource || !isTrustedOfficialExtensionSource(announcementUrl)) {
        const prevStatus = target.applicationStatus;
        target.applicationStatus = 'UNDER_VERIFICATION';
        target.deadlineVerificationStatus = 'UNVERIFIED_NEEDS_CHECK';
        target.acceptingApplications = false;
        target.flaggedForReview = true;
        target.reviewNote = notes || 'Unverified deadline extension claim flagged for official verification';
        target.updatedAt = nowIso;
        const statusEv = {
            schemeSlug: slug,
            previousStatus: prevStatus,
            newStatus: 'UNDER_VERIFICATION',
            reason: 'Extension rejected: requires verified official government/PIB source URL',
            triggerSource: 'extension_guard',
            changedBy: recordedBy,
            changedAt: nowIso
        };
        target.statusHistory = [statusEv, ...(target.statusHistory || [])].slice(0, 50);
        target.contentHash = computeSubsidyHash(target);
        catalog[idx] = evaluateSchemeLifecycle(target, nowDate);
        await recordStatusHistoryDb(statusEv);
        await persistSubsidiesCatalog(catalog);
        return {
            ok: false,
            markedUnderVerification: true,
            statusCode: 400,
            error: 'Deadline extension rejected: requires officialVerified=true and a trusted HTTPS government/PIB announcement URL. Scheme marked UNDER_VERIFICATION.',
            scheme: catalog[idx]
        };
    }

    if (!newDeadlineAt) {
        return { ok: false, statusCode: 400, error: 'newDeadlineAt (YYYY-MM-DD or ISO timestamp) is required for extension.' };
    }
    const parsedCheck = /^\d{4}-\d{2}-\d{2}$/.test(String(newDeadlineAt).trim())
        ? parseIstDateOnlyEndMs(String(newDeadlineAt).trim())
        : new Date(newDeadlineAt).getTime();
    if (!parsedCheck || Number.isNaN(parsedCheck)) {
        return { ok: false, statusCode: 400, error: 'Invalid newDeadlineAt format.' };
    }

    const extRecord = {
        schemeSlug: slug,
        previousDeadlineAt: target.applicationDeadlineAt || null,
        previousDeadlineText: target.applicationDeadline || null,
        newDeadlineAt: String(newDeadlineAt).trim(),
        newDeadlineText: newDeadlineText || `Officially extended until ${String(newDeadlineAt).trim()} (${announcementSource})`,
        announcementSource,
        announcementUrl,
        verifiedAt,
        recordedBy,
        notes,
        createdAt: nowIso
    };

    const prevStatus = target.applicationStatus;
    target.applicationDeadlineAt = extRecord.newDeadlineAt;
    target.applicationDeadline = extRecord.newDeadlineText;
    target.deadlineHasExplicitTime = Boolean(deadlineHasExplicitTime);
    target.deadlineVerificationStatus = 'VERIFIED_FIXED_DEADLINE';
    target.deadlineVerified = true;
    target.flaggedForReview = false;
    target.verifiedBy = recordedBy;
    target.lastVerifiedAt = verifiedAt;
    target.updatedAt = nowIso;
    target.extensionHistory = [extRecord, ...(target.extensionHistory || [])];
    target.applicationStatus = 'EXTENDED';

    const evaluated = evaluateSchemeLifecycle(target, nowDate);
    const statusEv = {
        schemeSlug: slug,
        previousStatus: prevStatus,
        newStatus: evaluated.applicationStatus,
        reason: `Official deadline extended to ${extRecord.newDeadlineAt} (${announcementSource})`,
        triggerSource: 'official_extension',
        changedBy: recordedBy,
        changedAt: nowIso
    };
    evaluated.statusHistory = [statusEv, ...(evaluated.statusHistory || [])].slice(0, 50);
    evaluated.contentHash = computeSubsidyHash(evaluated);
    catalog[idx] = evaluated;

    await recordExtensionHistoryDb(extRecord);
    await recordStatusHistoryDb(statusEv);
    await persistSubsidiesCatalog(catalog);

    return { ok: true, statusCode: 200, scheme: evaluated, extension: extRecord };
}

async function adminUpsertSubsidyScheme(input = {}, adminActor = 'admin', { now = new Date() } = {}) {
    const nowDate = now instanceof Date ? now : new Date(now);
    const nowIso = nowDate.toISOString();
    const slug = String(input.slug || '').toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-');
    if (!slug || !input.name || !input.officialWebsite) {
        return { ok: false, statusCode: 400, error: 'slug, name, and officialWebsite are required.' };
    }
    if (!/^https:\/\//i.test(String(input.officialWebsite))) {
        return { ok: false, statusCode: 400, error: 'officialWebsite must be an HTTPS URL.' };
    }

    const catalog = await loadCurrentSubsidiesCatalog({ now: nowDate });
    const idx = catalog.findIndex(s => s.slug === slug);
    const existing = idx >= 0 ? catalog[idx] : {};
    const prevStatus = existing.applicationStatus || null;

    const candidate = evaluateSchemeLifecycle({
        ...existing,
        ...input,
        slug,
        schemeId: input.schemeId || existing.schemeId || slug,
        category: normalizeSubsidyCategory(input.category || existing.category || 'other_benefits'),
        level: input.level || existing.level || 'Central',
        stateScope: input.stateScope || existing.stateScope || 'All India (Central & UTs)',
        department: input.department || existing.department || input.sourceName || existing.sourceName || 'Department of Agriculture',
        shortDescription: input.shortDescription || existing.shortDescription || input.name,
        eligibility: input.eligibility || existing.eligibility || 'Verify eligibility criteria on the official government portal.',
        benefits: input.benefits || existing.benefits || 'Verify official benefit details on the government portal.',
        requiredDocuments: Array.isArray(input.requiredDocuments) ? input.requiredDocuments : (existing.requiredDocuments || ['Aadhaar Card', 'Land Record', 'Bank Passbook']),
        applicationProcedure: input.applicationProcedure || existing.applicationProcedure || 'Apply via the official government portal listed below.',
        applicationDeadline: input.applicationDeadline || existing.applicationDeadline || 'Check official portal for current schedule.',
        sourceName: input.sourceName || existing.sourceName || input.department || 'Official Government Portal',
        verifiedBy: adminActor,
        lastVerifiedAt: nowIso,
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso
    }, nowDate);

    const statusEv = {
        schemeSlug: slug,
        previousStatus: prevStatus,
        newStatus: candidate.applicationStatus,
        reason: idx >= 0 ? 'Admin scheme update' : 'Admin scheme created',
        triggerSource: 'admin_crud',
        changedBy: adminActor,
        changedAt: nowIso
    };
    candidate.statusHistory = [statusEv, ...(candidate.statusHistory || [])].slice(0, 50);
    candidate.contentHash = computeSubsidyHash(candidate);

    if (idx >= 0) catalog[idx] = candidate;
    else catalog.push(candidate);

    await recordStatusHistoryDb(statusEv);
    await persistSubsidiesCatalog(catalog);
    return { ok: true, statusCode: idx >= 0 ? 200 : 201, scheme: candidate };
}

async function adminUpdateSubsidyStatus(slug, { status, reason = '' } = {}, adminActor = 'admin', { now = new Date() } = {}) {
    const cleanStatus = String(status || '').toUpperCase().trim();
    if (!SUBSIDY_LIFECYCLE_STATUSES.includes(cleanStatus)) {
        return { ok: false, statusCode: 400, error: `Invalid status "${status}". Allowed: ${SUBSIDY_LIFECYCLE_STATUSES.join(', ')}` };
    }
    const nowDate = now instanceof Date ? now : new Date(now);
    const nowIso = nowDate.toISOString();
    const catalog = await loadCurrentSubsidiesCatalog({ now: nowDate });
    const idx = catalog.findIndex(s => s.slug === slug);
    if (idx === -1) return { ok: false, statusCode: 404, error: `Scheme not found: ${slug}` };

    const target = { ...catalog[idx] };
    const prevStatus = target.applicationStatus;
    target.applicationStatus = cleanStatus;
    target.updatedAt = nowIso;
    target.verifiedBy = adminActor;
    const statusEv = {
        schemeSlug: slug,
        previousStatus: prevStatus,
        newStatus: cleanStatus,
        reason: reason || `Admin status update to ${cleanStatus}`,
        triggerSource: 'admin_status',
        changedBy: adminActor,
        changedAt: nowIso
    };
    target.statusHistory = [statusEv, ...(target.statusHistory || [])].slice(0, 50);
    const evaluated = evaluateSchemeLifecycle(target, nowDate);
    evaluated.contentHash = computeSubsidyHash(evaluated);
    catalog[idx] = evaluated;

    await recordStatusHistoryDb(statusEv);
    await persistSubsidiesCatalog(catalog);
    return { ok: true, statusCode: 200, scheme: evaluated };
}

async function adminFlagSubsidyForReview(slug, { flagged = true, reviewNote = '' } = {}, adminActor = 'admin', { now = new Date() } = {}) {
    const nowDate = now instanceof Date ? now : new Date(now);
    const nowIso = nowDate.toISOString();
    const catalog = await loadCurrentSubsidiesCatalog({ now: nowDate });
    const idx = catalog.findIndex(s => s.slug === slug);
    if (idx === -1) return { ok: false, statusCode: 404, error: `Scheme not found: ${slug}` };

    const target = { ...catalog[idx] };
    const prevStatus = target.applicationStatus;
    target.flaggedForReview = Boolean(flagged);
    target.reviewNote = reviewNote || null;
    target.updatedAt = nowIso;
    if (flagged) {
        target.applicationStatus = 'UNDER_VERIFICATION';
    }
    const statusEv = {
        schemeSlug: slug,
        previousStatus: prevStatus,
        newStatus: target.applicationStatus,
        reason: reviewNote || (flagged ? 'Flagged for official review' : 'Review flag cleared'),
        triggerSource: 'admin_review',
        changedBy: adminActor,
        changedAt: nowIso
    };
    target.statusHistory = [statusEv, ...(target.statusHistory || [])].slice(0, 50);
    const evaluated = evaluateSchemeLifecycle(target, nowDate);
    evaluated.contentHash = computeSubsidyHash(evaluated);
    catalog[idx] = evaluated;

    await recordStatusHistoryDb(statusEv);
    await persistSubsidiesCatalog(catalog);
    return { ok: true, statusCode: 200, scheme: evaluated };
}

async function getSubsidyHistory(slug) {
    const catalog = await loadCurrentSubsidiesCatalog();
    const found = catalog.find(s => s.slug === slug);
    const { extMap, statusMap } = await loadHistoryMapsFromDb();
    return {
        found: Boolean(found),
        extensionHistory: (extMap.get(slug)?.length ? extMap.get(slug) : found?.extensionHistory) || [],
        statusHistory: (statusMap.get(slug)?.length ? statusMap.get(slug) : found?.statusHistory) || []
    };
}

async function translateSubsidyFieldsBatch(entries, targetLang, langSpec) {
    const { active } = resolveActiveProviderChain();
    if (active.length === 0) return { resolved: new Map(), reason: 'translation_api_unconfigured' };
    if (active.every(p => isProviderCoolingDown(p.id))) {
        return { resolved: new Map(), reason: `rate_limited_cooldown:${active[0].id}` };
    }

    const promptPayload = entries.map(e => ({
        id: e.idx,
        n: e.item.name,
        d: e.item.shortDescription,
        el: e.item.eligibility,
        b: e.item.benefits,
        ap: e.item.applicationProcedure,
        dl: e.item.applicationDeadline,
        st: e.item.stateScope,
        dp: e.item.department || '',
        sub: e.item.subsidyAmountOrPercent || '',
        docs: (e.item.requiredDocuments || []).join(' | ')
    }));

    const prompt = [
        `Translate each Indian government agriculture subsidy JSON entry accurately into natural, clear ${langSpec.name} script ONLY for farmers.`,
        'Rules:',
        '1. Preserve exact Rupee numbers, percentages (e.g., 40%, 80%, 1.5%, 2.0%), Rs. figures, and acronyms (PM-KISAN, PMFBY, KCC, SMAM, PM-KUSUM, PKVY, NFSM, ATMA, e-NAM, PACS, CSC, Aadhaar, OTP).',
        '2. Keep exact portal domain names (e.g., pmkisan.gov.in, pmfby.gov.in) intact when referenced in procedure/deadline.',
        '3. Return ONLY a JSON array matching input IDs: [{"id":0,"n":"...","d":"...","el":"...","b":"...","ap":"...","dl":"...","st":"...","dp":"...","sub":"...","docs":"..."}]',
        '',
        'Input:',
        JSON.stringify(promptPayload)
    ].join('\n');

    const resolved = new Map();
    let lastReason = 'translation_unavailable';

    for (const provider of active) {
        if (resolved.size >= entries.length) break;
        if (isProviderCoolingDown(provider.id)) {
            lastReason = `rate_limited_cooldown:${provider.id}`;
            continue;
        }
        if (provider.id === 'gemini') {
            const apiKey = String(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '').trim();
            for (const model of getConfiguredGeminiModels()) {
                if (isProviderCoolingDown('gemini', model)) continue;
                try {
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
                    const genConfig = { temperature: 0.1, maxOutputTokens: 3200, responseMimeType: 'application/json' };
                    if (/^gemini-3\.5-flash-lite/i.test(model)) {
                        genConfig.thinkingConfig = { thinkingLevel: 'minimal' };
                    }
                    const resp = await axios.post(url, {
                        contents: [{ role: 'user', parts: [{ text: prompt }] }],
                        generationConfig: genConfig
                    }, {
                        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                        timeout: 12000
                    });
                    const rawText = (resp.data?.candidates?.[0]?.content?.parts || []).map(p => p?.text || '').join('\n');
                    const parsed = parseRawSubsidyJson(rawText, langSpec);
                    for (const e of entries) {
                        if (!resolved.has(e.idx) && parsed.has(e.idx)) {
                            resolved.set(e.idx, { ...parsed.get(e.idx), provider: 'gemini', model });
                        }
                    }
                    if (resolved.size >= entries.length) break;
                } catch (err) {
                    lastReason = `http_${err.response?.status || 0}:gemini:${model}`;
                }
            }
        } else if (provider.id === 'openrouter') {
            for (const model of getConfiguredOpenRouterModels()) {
                if (isProviderCoolingDown('openrouter', model)) continue;
                try {
                    const resp = await axios.post('https://openrouter.ai/api/v1/chat/completions', {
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
                        timeout: 11000
                    });
                    const rawText = resp.data?.choices?.[0]?.message?.content || '';
                    const parsed = parseRawSubsidyJson(rawText, langSpec);
                    for (const e of entries) {
                        if (!resolved.has(e.idx) && parsed.has(e.idx)) {
                            resolved.set(e.idx, { ...parsed.get(e.idx), provider: 'openrouter', model: resp.data?.model || model });
                        }
                    }
                    if (resolved.size >= entries.length) break;
                } catch (err) {
                    lastReason = `http_${err.response?.status || 0}:openrouter:${model}`;
                }
            }
        }
    }
    return { resolved, reason: lastReason };
}

function parseRawSubsidyJson(rawText, langSpec) {
    const cleaned = String(rawText || '').replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    const map = new Map();
    if (start === -1 || end <= start) return map;
    try {
        const arr = JSON.parse(cleaned.slice(start, end + 1));
        if (!Array.isArray(arr)) return map;
        for (const row of arr) {
            if (!row || row.id === undefined || !row.n || !row.d) continue;
            if (!langSpec.regex.test(String(row.n)) || langSpec.forbid.test(String(row.n))) continue;
            map.set(Number(row.id), {
                name: String(row.n).trim(),
                shortDescription: String(row.d).trim(),
                eligibility: String(row.el || '').trim(),
                benefits: String(row.b || '').trim(),
                applicationProcedure: String(row.ap || '').trim(),
                applicationDeadline: String(row.dl || '').trim(),
                stateScope: String(row.st || '').trim(),
                department: String(row.dp || '').trim(),
                subsidyAmountOrPercent: String(row.sub || '').trim(),
                requiredDocuments: String(row.docs || '').split(/\s*\|\s*/).filter(Boolean)
            });
        }
    } catch (_) {}
    return map;
}

async function localizeSubsidies(schemes, targetLang = 'en') {
    const safeLang = String(targetLang || 'en').toLowerCase().trim();
    if (safeLang === 'en') {
        return {
            schemes: schemes.map(s => ({ ...s, language: 'en', translationStatus: 'native' })),
            translationStatus: 'not_needed',
            translationNotice: null,
            translatedCount: 0,
            unavailableCount: 0
        };
    }
    if (!TRANSLATION_LANG_SPECS[safeLang]) {
        return {
            schemes: [],
            unsupportedLanguage: true,
            translationStatus: 'unsupported',
            translationNotice: 'Selected language is not supported right now.',
            translatedCount: 0,
            unavailableCount: schemes.length
        };
    }

    const spec = TRANSLATION_LANG_SPECS[safeLang];
    const results = new Array(schemes.length);
    const pending = [];

    for (let i = 0; i < schemes.length; i++) {
        const item = schemes[i];
        const cacheKey = `${SUBSIDY_TR_CACHE_VERSION}_${safeLang}_${item.slug}_${item.contentHash}`;
        const memHit = memTranslationCache.get(cacheKey);
        if (memHit && (Date.now() - memHit.cachedAtMs < SUBSIDY_TR_TTL_MS)) {
            results[i] = { ...item, ...memHit.fields, language: safeLang, translationStatus: 'translated' };
            continue;
        }
        try {
            const dbHit = await query(
                'SELECT payload FROM seasonal_cache WHERE key = $1 AND expires_at > NOW() LIMIT 1',
                [cacheKey]
            );
            if (dbHit.rows[0]?.payload?.name) {
                memTranslationCache.set(cacheKey, { fields: dbHit.rows[0].payload, cachedAtMs: Date.now() });
                results[i] = { ...item, ...dbHit.rows[0].payload, language: safeLang, translationStatus: 'translated' };
                continue;
            }
        } catch (_) {}
        pending.push({ idx: i, item, cacheKey });
    }

    let unavailableCount = 0;
    let translatedCount = results.filter(Boolean).length;

    if (pending.length > 0) {
        const BATCH = 3;
        const wallDeadlineMs = Date.now() + 25000;
        for (let i = 0; i < pending.length; i += BATCH) {
            if (Date.now() > wallDeadlineMs) {
                for (const rest of pending.slice(i)) {
                    results[rest.idx] = null;
                    unavailableCount++;
                }
                break;
            }
            const slice = pending.slice(i, i + BATCH);
            const batchRes = await translateSubsidyFieldsBatch(slice, safeLang, spec);
            for (const entry of slice) {
                const tr = batchRes.resolved.get(entry.idx);
                if (tr) {
                    const fields = {
                        name: tr.name,
                        shortDescription: tr.shortDescription,
                        eligibility: tr.eligibility || entry.item.eligibility,
                        benefits: tr.benefits || entry.item.benefits,
                        applicationProcedure: tr.applicationProcedure || entry.item.applicationProcedure,
                        applicationDeadline: tr.applicationDeadline || entry.item.applicationDeadline,
                        stateScope: tr.stateScope || entry.item.stateScope,
                        department: tr.department || entry.item.department,
                        subsidyAmountOrPercent: tr.subsidyAmountOrPercent || entry.item.subsidyAmountOrPercent,
                        requiredDocuments: (tr.requiredDocuments && tr.requiredDocuments.length > 0)
                            ? tr.requiredDocuments
                            : entry.item.requiredDocuments
                    };
                    memTranslationCache.set(entry.cacheKey, { fields, cachedAtMs: Date.now() });
                    try {
                        await query(
                            `INSERT INTO seasonal_cache (key, payload, expires_at)
                             VALUES ($1, $2::jsonb, NOW() + INTERVAL '24 hours')
                             ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
                            [entry.cacheKey, JSON.stringify(fields)]
                        );
                    } catch (_) {}
                    results[entry.idx] = { ...entry.item, ...fields, language: safeLang, translationStatus: 'translated' };
                    translatedCount++;
                } else {
                    results[entry.idx] = null;
                    unavailableCount++;
                }
            }
        }
    }

    // Strict integrity: NEVER silently emit untranslated English cards inside a regional-language response
    const validTranslatedSchemes = results.filter(Boolean);
    const translationStatus = unavailableCount === 0
        ? 'complete'
        : (validTranslatedSchemes.length > 0 ? 'partial' : 'unavailable');
    const translationNotice = unavailableCount > 0
        ? getTranslationUnavailableNotice(safeLang, validTranslatedSchemes.length > 0 ? 'partial' : 'full')
        : null;

    return {
        schemes: validTranslatedSchemes,
        translationStatus,
        translationUnavailable: validTranslatedSchemes.length === 0 && unavailableCount > 0,
        translationNotice,
        translatedCount,
        unavailableCount,
        providerDiagnostics: getProviderDiagnostics()
    };
}

function _clearInMemoryCacheForTests({ expireTtlOnly = false } = {}) {
    if (expireTtlOnly) {
        const expiredTs = Date.now() - SUBSIDY_MEM_CACHE_TTL_MS - 1000;
        if (memSubsidiesCatalog) memSubsidiesCatalog.fetchedAt = expiredTs;
        if (memSubsidySyncStatus) memSubsidySyncStatus.fetchedAt = expiredTs;
        return;
    }
    memSubsidiesCatalog = null;
    memSubsidySyncStatus = null;
    memTranslationCache.clear();
}

const ASSISTANT_SUPPORTED_LANGS = new Set(['en', 'hi', 'te', 'kn', 'ta', 'ml']);

const ASSISTANT_UNAVAILABLE_NOTICES = {
    en: 'The Subsidies AI assistant is temporarily busy. Showing verified reference scheme details below.',
    hi: 'सब्सिडी AI सहायक अस्थायी रूप से व्यस्त है। कृपया बाद में पुनः प्रयास करें या आधिकारिक पोर्टल देखें।',
    te: 'సబ్సిడీ AI సహాయకుడు తాత్కాలికంగా అందుబాటులో లేదు. దయచేసి కొద్దిసేపటి తర్వాత మళ్లీ ప్రయత్నించండి లేదా అధికారిక పోర్టల్ చూడండి.',
    kn: 'ಸಬ್ಸಿಡಿ AI ಸಹಾಯಕ ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಅಧಿಕೃತ ಪೋರ್ಟಲ್ ನೋಡಿ.',
    ta: 'மானிய AI உதவியாளர் தற்காலிகமாக கிடைக்கவில்லை. சிறிது நேரம் கழித்து மீண்டும் முயற்சிக்கவும் அல்லது அதிகாரப்பூர்வ இணையதளத்தைப் பார்க்கவும்.',
    ml: 'സബ്‌സിഡി AI സഹായി താൽക്കാലികമായി ലഭ്യമല്ല. ദയവായി പിന്നീട് വീണ്ടും ശ്രമിക്കുക അല്ലെങ്കിൽ ഔദ്യോഗിക പോർട്ടൽ പരിശോധിക്കുക.'
};

const ASSISTANT_NO_MATCH_MSG = {
    en: 'No verified scheme in the current KrishiVaani reference catalog matched that exact query. Try asking about PM-KISAN, PMFBY crop insurance, SMAM machinery/tractors, Per Drop More Crop (drip/sprinkler), PM-KUSUM solar pumps, KCC, soil health, or state farmer schemes.',
    hi: 'वर्तमान कृषि वाणी संदर्भ सूची में इस प्रश्न से मेल खाने वाली कोई सत्यापित योजना नहीं मिली। कृपया PM-KISAN, PMFBY, ट्रैक्टर/मशीनरी (SMAM), सिंचाई या सोलर पंप के बारे में पूछें।',
    te: 'ప్రస్తుత కృషి వాణి సూచన జాబితాలో ఈ ప్రశ్నకు సరిపోయే ధృవీకరించిన పథకం కనుగొనబడలేదు. PM-KISAN, PMFBY, ట్రాక్టర్/యంత్రాలు (SMAM), డ్రిప్ లేదా సోలార్ పంప్‌ల గురించి అడగండి.',
    kn: 'ಪ್ರಸ್ತುತ ಕೃಷಿ ವಾಣಿ ಉಲ್ಲೇಖ ಪಟ್ಟಿಯಲ್ಲಿ ಈ ಪ್ರಶ್ನೆಗೆ ಹೊಂದುವ ಪರಿಶೀಲಿಸಿದ ಯೋಜನೆ ಕಂಡುಬಂದಿಲ್ಲ. PM-KISAN, PMFBY, ಟ್ರ್ಯಾಕ್ಟರ್/ಯಂತ್ರಗಳು (SMAM), ಹನಿ ನೀರಾವರಿ ಅಥವಾ ಸೋಲಾರ್ ಪಂಪ್ ಬಗ್ಗೆ ಕೇಳಿ.',
    ta: 'தற்போதைய கிருஷி வாணி பட்டியலில் இந்தக் கேள்விக்குப் பொருந்தும் சரிபார்க்கப்பட்ட திட்டம் இல்லை. PM-KISAN, PMFBY, டிராக்டர்/இயந்திரம் (SMAM), சொட்டு நீர்ப்பாசனம் அல்லது சோலார் பம்ப் பற்றி கேளுங்கள்.',
    ml: 'നിലവിലെ കൃഷി വാണി റഫറൻസ് പട്ടികയിൽ ഈ ചോദ്യവുമായി പൊരുത്തപ്പെടുന്ന സ്ഥിരീകരിച്ച പദ്ധതി കണ്ടെത്തിയില്ല. PM-KISAN, PMFBY, ട്രാക്ടർ/യന്ത്രങ്ങൾ (SMAM), തുള്ളിനന അല്ലെങ്കിൽ സോളാർ പമ്പ് എന്നിവയെക്കുറിച്ച് ചോദിക്കുക.'
};

function selectMatchedSchemesForQuestion(catalog = [], question = '', schemeSlug = null, farmerState = '') {
    if (!Array.isArray(catalog) || catalog.length === 0) return [];
    const selected = [];
    const seen = new Set();

    if (schemeSlug) {
        const exact = catalog.find(s => s.slug === String(schemeSlug).trim().toLowerCase());
        if (exact) {
            selected.push(exact);
            seen.add(exact.slug);
        }
    }

    const q = String(question || '').toLowerCase();
    const rawTokens = q.replace(/[^\w\s-]/g, ' ').split(/\s+/).filter(t => t.length >= 2);
    const aliasBoosts = {
        tractor: 'machinery', tiller: 'machinery', harvester: 'machinery', drone: 'machinery', rotavator: 'machinery', smam: 'machinery', equipment: 'machinery', machine: 'machinery',
        drip: 'irrigation', sprinkler: 'irrigation', water: 'irrigation', pdmc: 'irrigation', pmksy: 'irrigation', micro: 'irrigation',
        solar: 'solar_renewable', pump: 'solar_renewable', kusum: 'solar_renewable', panel: 'solar_renewable',
        kisan: 'financial_assistance', pmfby: 'financial_assistance', insurance: 'financial_assistance', kcc: 'financial_assistance', credit: 'financial_assistance', loan: 'financial_assistance',
        seed: 'seeds_inputs', fertilizer: 'seeds_inputs', urea: 'seeds_inputs', soil: 'seeds_inputs', organic: 'seeds_inputs', pkvy: 'seeds_inputs',
        rythu: 'telangana', bharosa: 'telangana', annadata: 'karnataka', namo: 'maharashtra', kalia: 'odisha', tamil: 'tamil nadu'
    };

    const scored = [];
    for (const s of catalog) {
        if (seen.has(s.slug)) continue;
        let score = 0;
        const nameLower = String(s.name || '').toLowerCase();
        const hay = [
            s.name, s.shortDescription, s.benefits, s.eligibility, s.department,
            s.stateScope, s.level, s.category, ...(s.keywords || [])
        ].join(' ').toLowerCase();

        if (q.includes(s.slug.replace(/-/g, ' '))) score += 12;
        if (nameLower && q.includes(nameLower)) score += 15;
        for (const tok of rawTokens) {
            if (nameLower.includes(tok)) score += 5;
            else if (hay.includes(tok)) score += 2;
            const boosted = aliasBoosts[tok];
            if (boosted && (String(s.category || '').toLowerCase() === boosted || String(s.stateScope || '').toLowerCase().includes(boosted))) {
                score += 4;
            }
        }
        if (farmerState && matchesFarmerStateScope(s, farmerState) && score > 0) {
            score += 1.5;
        }
        if (s.applicationStatus === 'EXPIRED' && !/expir|closed|deadline|extended|old|past/i.test(q)) {
            score -= 1;
        }
        if (score > 0) scored.push({ scheme: s, score });
    }

    scored.sort((a, b) => b.score - a.score);
    for (const entry of scored) {
        if (selected.length >= 4) break;
        if (!seen.has(entry.scheme.slug)) {
            selected.push(entry.scheme);
            seen.add(entry.scheme.slug);
        }
    }

    // If user asked a generic question (e.g. "Am I eligible?" without naming a scheme), attach top open state/central schemes
    if (selected.length === 0 && /eligib|scheme|subsid|benefit|apply|document|list|which|क्या|पात्र|कौन|అర్హ|పథక|ಯೋಜ|ಅರ್ಹ|திட்ட|தகுதி|പദ്ധതി|യോഗ്യ/i.test(question)) {
        const prioritized = catalog.filter(s => ['ACTIVE', 'EXTENDED', 'ONGOING'].includes(s.applicationStatus))
            .sort((a, b) => (matchesFarmerStateScope(b, farmerState) ? 1 : 0) - (matchesFarmerStateScope(a, farmerState) ? 1 : 0));
        return prioritized.slice(0, 3);
    }

    return selected.slice(0, 4);
}

function formatCropLabelWithAcres(cropItem) {
    if (!cropItem) return '';
    if (typeof cropItem === 'string') return cropItem.trim();
    const name = String(cropItem.crop_name || cropItem.cropName || cropItem.name || '').trim();
    if (!name) return '';
    const acresNum = cropItem.acres !== undefined && cropItem.acres !== null ? Number(cropItem.acres) : NaN;
    return Number.isFinite(acresNum) && acresNum > 0 ? `${name} (${acresNum} acres)` : name;
}

function buildEligibilityNote(schemes = [], farmerProfile = null, farmerCrops = [], selfContext = null, cropContextAvailable = true) {
    const state = String(selfContext?.state || farmerProfile?.state || '').trim();
    const district = String(farmerProfile?.district || '').trim();
    const landSize = selfContext?.landSizeAcres !== undefined && selfContext?.landSizeAcres !== ''
        ? String(selfContext.landSizeAcres).trim()
        : '';
    const farmerCat = String(selfContext?.farmerCategory || '').trim();
    const cropsList = Array.isArray(farmerCrops) && farmerCrops.length > 0
        ? farmerCrops.map(formatCropLabelWithAcres).filter(Boolean).slice(0, 5)
        : (selfContext?.crop ? [String(selfContext.crop).trim()] : []);

    const missing = [];
    if (farmerProfile && cropContextAvailable === false) {
        missing.push('Saved crop records could not be retrieved from the database right now (guidance uses scheme rules only).');
    }
    if (!state) missing.push('Your state/UT (needed to verify state-specific schemes and state subsidy slabs)');
    if (!landSize) missing.push('Landholding size or cultivated area (small/marginal vs general category often determines subsidy %) ');
    if (!farmerCat) missing.push('Farmer social/gender category (SC/ST/Women farmers qualify for higher capital subsidy slabs under several central schemes)');
    missing.push('Required Aadhaar/bank e-KYC and state agriculture portal registration verification');

    if (!schemes.length) {
        return {
            assessment: state
                ? `Your profile location is ${district ? district + ', ' : ''}${state}. Select or ask about a specific scheme to compare eligibility rules.`
                : 'General catalog view only. Share your state and crop or sign in with your saved farm location to compare state applicability.',
            missingDetails: missing
        };
    }

    const parts = [];
    for (const s of schemes.slice(0, 3)) {
        const isCentral = String(s.level || '').toLowerCase() === 'central' || /all india/i.test(String(s.stateScope || ''));
        if (!state) {
            parts.push(`${s.name}: ${isCentral ? 'Available across India (subject to official eligibility checks).' : `Restricted to ${s.stateScope}; confirm your state matches.`}`);
        } else if (matchesFarmerStateScope(s, state)) {
            parts.push(`${s.name}: Matches your state (${state}) within "${s.stateScope}". Confirm land record, e-KYC, and portal eligibility rules before applying.`);
        } else {
            parts.push(`${s.name}: State mismatch — intended for "${s.stateScope}", whereas your state is "${state}".`);
        }
    }
    if (cropsList.length > 0) {
        parts.push(`Active crops noted: ${cropsList.join(', ')}.`);
    }

    return {
        assessment: parts.join(' '),
        missingDetails: missing
    };
}

function buildSchemeCitations(schemes = []) {
    return schemes.map(s => ({
        slug: s.slug,
        name: s.name,
        level: s.level || 'Central',
        stateScope: s.stateScope || 'All India',
        applicationStatus: s.applicationStatus || 'ONGOING',
        officialPortal: s.officialApplicationPortal || s.officialWebsite,
        sourceName: s.sourceName || 'Official Government Portal',
        lastVerifiedAt: s.lastVerifiedAt || s.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT
    }));
}

async function buildGroundedFallbackAnswer({ lang, matchedSchemes, farmerProfile, farmerCrops, selfContext, cropContextAvailable = true, fallbackReason }) {
    const citations = buildSchemeCitations(matchedSchemes);
    if (!matchedSchemes.length) {
        return {
            ok: true,
            language: lang,
            answer: ASSISTANT_NO_MATCH_MSG[lang] || ASSISTANT_NO_MATCH_MSG.en,
            generalInfo: ASSISTANT_NO_MATCH_MSG[lang] || ASSISTANT_NO_MATCH_MSG.en,
            eligibilityAssessment: '',
            missingDetails: [],
            citations: [],
            provider: 'grounded_reference_fallback',
            aiFallbackUsed: true,
            aiUnavailable: true,
            notice: ASSISTANT_UNAVAILABLE_NOTICES[lang] || ASSISTANT_UNAVAILABLE_NOTICES.en
        };
    }

    if (lang === 'en') {
        const elig = buildEligibilityNote(matchedSchemes, farmerProfile, farmerCrops, selfContext, cropContextAvailable);
        const generalLines = matchedSchemes.slice(0, 3).map(s => {
            const docs = Array.isArray(s.requiredDocuments) && s.requiredDocuments.length
                ? s.requiredDocuments.join(', ')
                : 'Check official portal for document list';
            const portal = s.officialApplicationPortal || s.officialWebsite || 'Official portal';
            const statusText = s.applicationStatus === 'EXTENDED'
                ? `Deadline extended to ${s.applicationDeadline}`
                : `${s.applicationStatus}: ${s.applicationDeadline}`;
            return [
                `**${s.name}** (${s.level} — ${s.stateScope}):`,
                `- Benefits: ${s.benefits}`,
                `- Eligibility (general rule): ${s.eligibility}`,
                `- Documents: ${docs}`,
                `- How to apply: ${s.applicationProcedure}`,
                `- Status & deadline: ${statusText}`,
                `- Official portal: ${portal} (reviewed ${s.lastVerifiedAt || s.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT})`
            ].join('\n');
        });
        return {
            ok: true,
            language: 'en',
            answer: `Based strictly on KrishiVaani's verified government scheme records:\n\n${generalLines.join('\n\n')}`,
            generalInfo: generalLines.join('\n\n'),
            eligibilityAssessment: elig.assessment,
            missingDetails: elig.missingDetails,
            citations,
            provider: 'grounded_reference_fallback',
            model: 'catalog-deterministic',
            fallbackReason: fallbackReason || 'ai_unavailable',
            aiFallbackUsed: true,
            aiUnavailable: false,
            notice: ASSISTANT_UNAVAILABLE_NOTICES.en
        };
    }

    // Regional language fallback: use cached/available translated catalog cards ONLY (never emit silent English)
    const loc = await localizeSubsidies(matchedSchemes.slice(0, 3), lang);
    if (!loc.translationUnavailable && Array.isArray(loc.schemes) && loc.schemes.length > 0) {
        const spec = TRANSLATION_LANG_SPECS[lang];
        const validRegional = loc.schemes.filter(s => spec && spec.regex.test(String(s.name || '')) && !spec.forbid.test(String(s.name || '')));
        if (validRegional.length > 0) {
            const summaryLines = validRegional.map(s => {
                const docs = Array.isArray(s.requiredDocuments) && s.requiredDocuments.length ? s.requiredDocuments.join(', ') : '';
                return `${s.name} (${s.stateScope || ''})\n• ${s.benefits}\n• ${s.eligibility}${docs ? `\n• ${docs}` : ''}\n• ${s.applicationProcedure}\n• ${s.applicationDeadline}`;
            });
            return {
                ok: true,
                language: lang,
                answer: summaryLines.join('\n\n'),
                generalInfo: summaryLines.join('\n\n'),
                eligibilityAssessment: '',
                missingDetails: [],
                citations: buildSchemeCitations(validRegional),
                provider: 'localized_catalog_fallback',
                aiFallbackUsed: true,
                aiUnavailable: false,
                notice: ASSISTANT_UNAVAILABLE_NOTICES[lang] || getTranslationUnavailableNotice(lang, 'partial')
            };
        }
    }

    return {
        ok: true,
        language: lang,
        answer: ASSISTANT_UNAVAILABLE_NOTICES[lang] || getTranslationUnavailableNotice(lang, 'full'),
        generalInfo: '',
        eligibilityAssessment: '',
        missingDetails: [],
        citations,
        provider: 'unavailable_notice',
        aiFallbackUsed: true,
        aiUnavailable: true,
        translationUnavailable: true,
        notice: ASSISTANT_UNAVAILABLE_NOTICES[lang] || getTranslationUnavailableNotice(lang, 'full')
    };
}

async function answerSubsidyQuestion({
    question,
    schemeSlug = null,
    lang = 'en',
    farmerProfile = null,
    farmerCrops = [],
    cropContextAvailable = true,
    selfContext = null,
    _testLlmCaller = null
} = {}) {
    const cleanQ = String(question || '').trim();
    if (!cleanQ) {
        return { ok: false, statusCode: 400, error: 'Please enter a question about farmer subsidies or government schemes.' };
    }
    if (cleanQ.length > 600) {
        return { ok: false, statusCode: 400, error: 'Question must be 600 characters or shorter.' };
    }

    const safeLang = String(lang || 'en').toLowerCase().trim();
    if (!ASSISTANT_SUPPORTED_LANGS.has(safeLang)) {
        return {
            ok: false,
            statusCode: 400,
            unsupportedLanguage: true,
            error: 'Selected language is not supported right now. Supported languages: en, hi, te, kn, ta, ml.'
        };
    }

    const catalog = await loadCurrentSubsidiesCatalog();
    const effectiveState = String(selfContext?.state || farmerProfile?.state || '').trim();
    const matchedSchemes = selectMatchedSchemesForQuestion(catalog, cleanQ, schemeSlug, effectiveState);

    if (matchedSchemes.length === 0) {
        return {
            ok: true,
            language: safeLang,
            answer: ASSISTANT_NO_MATCH_MSG[safeLang] || ASSISTANT_NO_MATCH_MSG.en,
            generalInfo: ASSISTANT_NO_MATCH_MSG[safeLang] || ASSISTANT_NO_MATCH_MSG.en,
            eligibilityAssessment: '',
            missingDetails: [],
            citations: [],
            matchedSchemesCount: 0,
            provider: 'catalog_grounding',
            aiFallbackUsed: false
        };
    }

    // Hydrate extension/status history for matched schemes so deadline extensions are reflected truthfully
    const { extMap, statusMap } = await loadHistoryMapsFromDb();
    const groundedSchemes = matchedSchemes.map(s => ({
        slug: s.slug,
        name: s.name,
        category: s.category,
        level: s.level,
        stateScope: s.stateScope,
        department: s.department,
        shortDescription: s.shortDescription,
        benefits: s.benefits,
        subsidyAmountOrPercent: s.subsidyAmountOrPercent || null,
        maxAssistanceAmount: s.maxAssistanceAmount || null,
        eligibility: s.eligibility,
        requiredDocuments: s.requiredDocuments || [],
        applicationProcedure: s.applicationProcedure,
        applicationStatus: s.applicationStatus,
        acceptingApplications: Boolean(s.acceptingApplications),
        applicationDeadline: s.applicationDeadline,
        applicationDeadlineAt: s.applicationDeadlineAt || null,
        deadlineVerified: Boolean(s.deadlineVerified),
        officialPortal: s.officialApplicationPortal || s.officialWebsite,
        sourceName: s.sourceName,
        lastVerifiedAt: s.lastVerifiedAt || s.referenceReviewedAt || SUBSIDY_REFERENCE_REVIEWED_AT,
        extensionHistory: (extMap.get(s.slug)?.length ? extMap.get(s.slug) : s.extensionHistory) || [],
        statusHistoryCount: ((statusMap.get(s.slug)?.length ? statusMap.get(s.slug) : s.statusHistory) || []).length
    }));

    const langNames = {
        en: 'English',
        hi: 'Hindi (Devanagari script only)',
        te: 'Telugu (Telugu script only)',
        kn: 'Kannada (Kannada script only)',
        ta: 'Tamil (Tamil script only)',
        ml: 'Malayalam (Malayalam script only)'
    };

    const safeFarmerSummary = {
        authenticated: Boolean(farmerProfile),
        state: effectiveState || null,
        district: farmerProfile?.district || null,
        cropContextAvailable: Boolean(cropContextAvailable),
        crops: cropContextAvailable
            ? (farmerCrops || []).map(c => c.crop_name || c.cropName || c.name || c).filter(Boolean)
            : [],
        registeredCrops: cropContextAvailable
            ? (farmerCrops || []).map(c => ({
                crop: c.crop_name || c.cropName || c.name || c,
                acres: c.acres != null && !Number.isNaN(Number(c.acres)) ? Number(c.acres) : null,
                sowingDate: c.sowing_date || null
            })).filter(x => Boolean(x.crop))
            : [],
        landSizeAcres: selfContext?.landSizeAcres || null,
        farmerCategory: selfContext?.farmerCategory || null
    };

    const systemPrompt = [
        'You are the KrishiVaani Government Farmer Subsidies Assistant.',
        `Respond STRICTLY in ${langNames[safeLang]} script. Never respond in Marathi or leak untranslated English paragraphs when a regional language is requested.`,
        'STRICT GROUNDING RULES:',
        '1. Use ONLY facts present in the VERIFIED_SCHEMES JSON below and SAFE_FARMER_CONTEXT.',
        '2. NEVER invent subsidy percentages, Rupee amounts, eligibility rules, deadlines, or portals not in VERIFIED_SCHEMES.',
        '3. If a detail (e.g. exact district slab, deadline when deadlineVerified is false, or farmer land size/category) is missing, explicitly say what is missing and advise checking the official portal cited.',
        '4. Clearly separate: (a) generalInfo: verified official rules/benefits/documents/how to apply/deadline, and (b) eligibilityAssessment: how SAFE_FARMER_CONTEXT compares, listing missingDetails needed for full confirmation.',
        '5. Return ONLY valid JSON with keys:',
        '{"answer":"string","generalInfo":"string","eligibilityAssessment":"string","missingDetails":["string"]}'
    ].join('\n');

    const userPrompt = JSON.stringify({
        question: cleanQ,
        requestedLanguage: safeLang,
        SAFE_FARMER_CONTEXT: safeFarmerSummary,
        VERIFIED_SCHEMES: groundedSchemes
    });

    const invokeLlm = typeof _testLlmCaller === 'function' ? _testLlmCaller : callWithProviders;
    const llmRes = await invokeLlm({
        messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
        ],
        maxTokens: 900,
        temperature: 0.15,
        jsonMode: true,
        budgetMs: 12000,
        validateResponse: (rawContent) => {
            const cleaned = String(rawContent || '').replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
            const start = cleaned.indexOf('{');
            const end = cleaned.lastIndexOf('}');
            if (start === -1 || end <= start) return { valid: false, reason: 'invalid_json' };
            try {
                const parsed = JSON.parse(cleaned.slice(start, end + 1));
                const answer = String(parsed.answer || parsed.generalInfo || '').trim();
                if (!answer || answer.length < 15) return { valid: false, reason: 'empty_answer' };
                if (safeLang !== 'en') {
                    const spec = TRANSLATION_LANG_SPECS[safeLang];
                    if (!spec || !spec.regex.test(answer) || spec.forbid.test(answer)) {
                        return { valid: false, reason: 'script_mismatch' };
                    }
                }
                return { valid: true, value: parsed };
            } catch (_) {
                return { valid: false, reason: 'parse_error' };
            }
        }
    });

    if (llmRes && llmRes.ok && llmRes.validated) {
        const v = llmRes.validated;
        return {
            ok: true,
            language: safeLang,
            answer: String(v.answer || v.generalInfo || '').trim(),
            generalInfo: String(v.generalInfo || '').trim(),
            eligibilityAssessment: String(v.eligibilityAssessment || '').trim(),
            missingDetails: Array.isArray(v.missingDetails) ? v.missingDetails.map(x => String(x).trim()).filter(Boolean) : [],
            citations: buildSchemeCitations(matchedSchemes),
            matchedSchemesCount: matchedSchemes.length,
            cropContextAvailable: Boolean(cropContextAvailable),
            provider: llmRes.provider || 'ai',
            model: llmRes.model || null,
            aiFallbackUsed: false,
            aiUnavailable: false
        };
    }

    const fb = await buildGroundedFallbackAnswer({
        lang: safeLang,
        matchedSchemes,
        farmerProfile,
        farmerCrops,
        selfContext,
        cropContextAvailable,
        fallbackReason: llmRes?.fallbackReason || 'ai_unavailable'
    });
    return {
        ...fb,
        matchedSchemesCount: matchedSchemes.length,
        cropContextAvailable: Boolean(cropContextAvailable)
    };
}

module.exports = {
    SUBSIDY_CATEGORIES,
    SUBSIDY_LIFECYCLE_STATUSES,
    SUBSIDY_MEM_CACHE_TTL_MS,
    ASSISTANT_SUPPORTED_LANGS,
    OFFICIAL_VERIFIED_SUBSIDIES,
    normalizeSubsidyCategory,
    matchesFarmerStateScope,
    isTrustedOfficialExtensionSource,
    getIstDateKey,
    isDeadlineExpired,
    computeDeadlineCountdownDays,
    computeLifecycleStatus,
    evaluateSchemeLifecycle,
    prepareSubsidyLifecycleNotifications,
    dispatchSubsidyLifecycleNotifications,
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
    parsePibRssItems,
    getNextDailySubsidiesScheduleIso,
    computePortalPageDigest,
    govIpv4Agent,
    fetchWithRetry,
    acquireSubsidySyncLease,
    releaseSubsidySyncLease,
    _clearInMemoryCacheForTests
};
