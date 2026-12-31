const crypto = require('crypto');
const { query } = require('../config/db');

const FEEDBACK_FORM_LANGUAGES = ['en', 'hi', 'kn', 'te'];
const APP_PREFERRED_LANGUAGES = ['en', 'hi', 'kn', 'te', 'ta', 'ml'];
const RATING_MODULE_IDS = [
  'reg_login',
  'dashboard',
  'mandi',
  'weather',
  'crop_alerts',
  'notif_lang',
  'news_subsidies',
  'marketplace'
];
const RECOMMEND_VALUES = ['yes', 'maybe', 'no'];
const PROBLEM_LABELS_EN = [
  'No major problem faced',
  'Difficulty registering or finding State / Village',
  'Forgot password / Login difficulty',
  'Slow page loading or weak village internet',
  'Wrong location or inaccurate local weather',
  'Mandi prices missing or outdated for my crop/district',
  'Translation / text looked unclear in my language',
  'Notifications did not arrive or appeared in wrong language',
  'Buttons or text looked crowded on mobile phone'
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SENSITIVE_PATTERNS = [
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/, // 12-digit Aadhaar-like number
  /\b\d{13,19}\b/, // 13-19 digit bank account or payment card number
  /\b\d{4}[\s-]\d{4}[\s-]\d{4}[\s-]\d{4}\b/, // 16-digit grouped card number
  /\b[A-Za-z]{4}0[A-Za-z0-9]{6}\b/, // Indian bank IFSC code
  /\b(?:password|passwd|pwd|upi\s*pin|atm\s*pin|mpin|cvv|aadhaar|aadhar|bank\s*(?:account|a\/c|no)|account\s*(?:no|number)|ifsc)\b[\s:=#-]{0,6}(?=[A-Za-z0-9@._!#$%^&*\-]*\d)[A-Za-z0-9@._!#$%^&*\-]{4,}/i
];

function sanitizeText(val, maxLen) {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function containsSensitivePattern(text) {
  const s = String(text || '');
  if (!s) return false;
  return SENSITIVE_PATTERNS.some((rx) => rx.test(s));
}

function hashSourceIp(ip) {
  const salt = process.env.JWT_SECRET || 'kv-pilot-feedback-ip-salt';
  return crypto.createHmac('sha256', salt).update(String(ip || 'unknown')).digest('hex');
}

function validateAndNormalizeFeedback(body = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, statusCode: 400, error: 'Invalid feedback payload.' };
  }

  // Honeypot anti-bot check
  if (sanitizeText(body.website || body.honeypot || '', 50)) {
    return { ok: false, statusCode: 400, error: 'Invalid submission.' };
  }

  const clientSubmissionId = sanitizeText(body.clientSubmissionId || '', 64);
  if (!UUID_REGEX.test(clientSubmissionId)) {
    return { ok: false, statusCode: 400, error: 'Valid clientSubmissionId UUID is required.' };
  }

  const formLanguage = sanitizeText(body.formLanguage || 'en', 12).toLowerCase();
  if (!FEEDBACK_FORM_LANGUAGES.includes(formLanguage)) {
    return { ok: false, statusCode: 400, error: 'Feedback form language must be en, hi, kn, or te.' };
  }

  const preferredAppLanguage = sanitizeText(body.preferredAppLanguage || body.preferredLang || formLanguage, 12).toLowerCase();
  if (!APP_PREFERRED_LANGUAGES.includes(preferredAppLanguage)) {
    return { ok: false, statusCode: 400, error: 'Preferred language must be one of en, hi, kn, te, ta, ml.' };
  }

  const meta = (body.meta && typeof body.meta === 'object' && !Array.isArray(body.meta)) ? body.meta : {};
  const farmerName = sanitizeText(meta.farmerName ?? body.farmerName, 120);
  const villageDistrictState = sanitizeText(meta.villageDistrict ?? body.villageDistrictState, 160);
  const testedDate = sanitizeText(meta.testDate ?? body.testedDate, 40);
  const deviceType = sanitizeText(meta.deviceType ?? body.deviceType, 60);

  const rawRatings = (body.ratings && typeof body.ratings === 'object' && !Array.isArray(body.ratings)) ? body.ratings : {};
  const ratings = {};
  for (const key of RATING_MODULE_IDS) {
    const val = rawRatings[key];
    if (val === undefined || val === null || val === '') continue;
    const num = Number(val);
    if (!Number.isInteger(num) || num < 1 || num > 5) {
      return { ok: false, statusCode: 400, error: `Invalid rating value for ${key}. Must be an integer from 1 to 5.` };
    }
    ratings[key] = num;
  }

  const rawComments = (body.comments && typeof body.comments === 'object' && !Array.isArray(body.comments)) ? body.comments : {};
  const comments = {};
  for (const key of RATING_MODULE_IDS) {
    const txt = sanitizeText(rawComments[key], 500);
    if (txt) comments[key] = txt;
  }

  const rawProblems = Array.isArray(body.problems)
    ? body.problems
    : (Array.isArray(body.problemsEncountered) ? body.problemsEncountered : []);
  const problemsSet = new Set();
  for (const idx of rawProblems) {
    const n = Number(idx);
    if (!Number.isInteger(n) || n < 0 || n >= PROBLEM_LABELS_EN.length) {
      return { ok: false, statusCode: 400, error: 'Invalid problem selection index.' };
    }
    problemsSet.add(n);
  }
  const problemsEncountered = Array.from(problemsSet).sort((a, b) => a - b);

  const otherProblem = sanitizeText(body.otherProblem, 1000);
  const suggestions = sanitizeText(body.suggestions, 1500);

  let overallSatisfaction = null;
  if (body.overallSatisfaction !== undefined && body.overallSatisfaction !== null && body.overallSatisfaction !== '') {
    const sat = Number(body.overallSatisfaction);
    if (!Number.isInteger(sat) || sat < 1 || sat > 5) {
      return { ok: false, statusCode: 400, error: 'Overall satisfaction must be an integer from 1 to 5.' };
    }
    overallSatisfaction = sat;
  }

  let wouldRecommend = '';
  const rawRec = body.recommend !== undefined ? body.recommend : body.wouldRecommend;
  if (rawRec !== undefined && rawRec !== null && rawRec !== '') {
    if (/^[012]$/.test(String(rawRec).trim())) {
      wouldRecommend = RECOMMEND_VALUES[Number(rawRec)];
    } else {
      const cleanRec = sanitizeText(rawRec, 20).toLowerCase();
      if (!RECOMMEND_VALUES.includes(cleanRec)) {
        return { ok: false, statusCode: 400, error: 'Recommendation value must be yes, maybe, or no.' };
      }
      wouldRecommend = cleanRec;
    }
  }

  const hasAnySignal =
    Object.keys(ratings).length > 0 ||
    Object.keys(comments).length > 0 ||
    problemsEncountered.length > 0 ||
    Boolean(otherProblem) ||
    Boolean(suggestions) ||
    overallSatisfaction !== null ||
    Boolean(wouldRecommend);

  if (!hasAnySignal) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Please select at least one rating, problem option, or suggestion before submitting.'
    };
  }

  // Never allow passwords, Aadhaar numbers, IFSC codes, or bank/card credentials
  const textsToCheck = [
    farmerName,
    villageDistrictState,
    testedDate,
    deviceType,
    otherProblem,
    suggestions,
    ...Object.values(comments)
  ];
  if (textsToCheck.some(containsSensitivePattern)) {
    return {
      ok: false,
      statusCode: 400,
      sensitiveDataRejected: true,
      error: 'For your safety, please remove any password, Aadhaar number, IFSC code, or bank/card number before submitting.'
    };
  }

  const canonicalPayload = JSON.stringify({
    formLanguage,
    preferredAppLanguage,
    farmerName,
    villageDistrictState,
    testedDate,
    deviceType,
    ratings,
    comments,
    problemsEncountered,
    otherProblem,
    suggestions,
    overallSatisfaction,
    wouldRecommend
  });
  const submissionHash = crypto.createHash('sha256').update(canonicalPayload).digest('hex');

  return {
    ok: true,
    record: {
      clientSubmissionId,
      submissionHash,
      formLanguage,
      preferredAppLanguage,
      farmerName,
      villageDistrictState,
      testedDate,
      deviceType,
      ratings,
      comments,
      problemsEncountered,
      otherProblem,
      suggestions,
      overallSatisfaction,
      wouldRecommend
    }
  };
}

async function createPilotFeedback(record, { farmerId = null, ip = '' } = {}) {
  const existingById = await query(
    `SELECT id, created_at FROM public.pilot_feedback WHERE client_submission_id = $1 LIMIT 1`,
    [record.clientSubmissionId]
  );
  if (existingById.rows.length > 0) {
    return {
      status: 'idempotent_replay',
      id: existingById.rows[0].id,
      createdAt: existingById.rows[0].created_at
    };
  }

  const recentDup = await query(
    `SELECT id, created_at
     FROM public.pilot_feedback
     WHERE submission_hash = $1 AND created_at >= NOW() - INTERVAL '24 hours'
     LIMIT 1`,
    [record.submissionHash]
  );
  if (recentDup.rows.length > 0) {
    return {
      status: 'duplicate_content',
      id: recentDup.rows[0].id,
      createdAt: recentDup.rows[0].created_at
    };
  }

  const insertRes = await query(
    `INSERT INTO public.pilot_feedback (
      farmer_id,
      client_submission_id,
      submission_hash,
      form_language,
      preferred_app_language,
      farmer_name,
      village_district_state,
      tested_date,
      device_type,
      ratings,
      comments,
      problems_encountered,
      other_problem,
      suggestions,
      overall_satisfaction,
      would_recommend,
      source_ip_hash
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9,
      $10::jsonb, $11::jsonb, $12::jsonb, $13, $14, $15, $16, $17
    )
    ON CONFLICT (client_submission_id) DO NOTHING
    RETURNING id, created_at`,
    [
      farmerId || null,
      record.clientSubmissionId,
      record.submissionHash,
      record.formLanguage,
      record.preferredAppLanguage,
      record.farmerName,
      record.villageDistrictState,
      record.testedDate,
      record.deviceType,
      JSON.stringify(record.ratings),
      JSON.stringify(record.comments),
      JSON.stringify(record.problemsEncountered),
      record.otherProblem,
      record.suggestions,
      record.overallSatisfaction,
      record.wouldRecommend,
      hashSourceIp(ip)
    ]
  );

  if (insertRes.rows.length === 0) {
    const replay = await query(
      `SELECT id, created_at FROM public.pilot_feedback WHERE client_submission_id = $1 LIMIT 1`,
      [record.clientSubmissionId]
    );
    return {
      status: 'idempotent_replay',
      id: replay.rows[0]?.id || null,
      createdAt: replay.rows[0]?.created_at || null
    };
  }

  return {
    status: 'created',
    id: insertRes.rows[0].id,
    createdAt: insertRes.rows[0].created_at
  };
}

function buildFeedbackFilters(queryParams = {}) {
  const clauses = [];
  const params = [];

  const lang = String(queryParams.lang || 'all').toLowerCase().trim();
  if (lang !== 'all' && FEEDBACK_FORM_LANGUAGES.includes(lang)) {
    params.push(lang);
    clauses.push(`pf.form_language = $${params.length}`);
  }

  const rec = String(queryParams.recommend || 'all').toLowerCase().trim();
  if (rec !== 'all' && RECOMMEND_VALUES.includes(rec)) {
    params.push(rec);
    clauses.push(`pf.would_recommend = $${params.length}`);
  }

  const minSat = parseInt(queryParams.minSatisfaction, 10);
  if (Number.isInteger(minSat) && minSat >= 1 && minSat <= 5) {
    params.push(minSat);
    clauses.push(`pf.overall_satisfaction >= $${params.length}`);
  }

  const maxSat = parseInt(queryParams.maxSatisfaction, 10);
  if (Number.isInteger(maxSat) && maxSat >= 1 && maxSat <= 5) {
    params.push(maxSat);
    clauses.push(`pf.overall_satisfaction <= $${params.length}`);
  }

  const search = sanitizeText(queryParams.search || '', 80);
  if (search) {
    params.push(`%${search}%`);
    const p = `$${params.length}`;
    clauses.push(`(
      pf.farmer_name ILIKE ${p}
      OR pf.village_district_state ILIKE ${p}
      OR pf.suggestions ILIKE ${p}
      OR pf.other_problem ILIKE ${p}
    )`);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  return { whereSql, params };
}

async function listAdminFeedback(queryParams = {}) {
  const page = Math.max(parseInt(queryParams.page, 10) || 1, 1);
  const limit = Math.min(Math.max(parseInt(queryParams.limit, 10) || 25, 1), 100);
  const offset = (page - 1) * limit;

  const { whereSql, params } = buildFeedbackFilters(queryParams);

  const countRes = await query(
    `SELECT COUNT(*)::int AS total FROM public.pilot_feedback pf ${whereSql}`,
    params
  );
  const total = countRes.rows[0]?.total || 0;

  const rowsRes = await query(
    `SELECT
       pf.id,
       pf.farmer_id,
       f.name AS registered_farmer_name,
       pf.form_language,
       pf.preferred_app_language,
       pf.farmer_name,
       pf.village_district_state,
       pf.tested_date,
       pf.device_type,
       pf.ratings,
       pf.comments,
       pf.problems_encountered,
       pf.other_problem,
       pf.suggestions,
       pf.overall_satisfaction,
       pf.would_recommend,
       pf.created_at
     FROM public.pilot_feedback pf
     LEFT JOIN public.farmers f ON f.id = pf.farmer_id
     ${whereSql}
     ORDER BY pf.created_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );

  // Overall aggregate KPIs (across all responses in table)
  const aggRes = await query(`
    SELECT
      COUNT(*)::int AS total_all,
      ROUND(AVG(overall_satisfaction)::numeric, 2) AS avg_satisfaction,
      COUNT(*) FILTER (WHERE would_recommend = 'yes')::int AS rec_yes,
      COUNT(*) FILTER (WHERE would_recommend = 'maybe')::int AS rec_maybe,
      COUNT(*) FILTER (WHERE would_recommend = 'no')::int AS rec_no,
      COUNT(*) FILTER (WHERE form_language = 'en')::int AS lang_en,
      COUNT(*) FILTER (WHERE form_language = 'hi')::int AS lang_hi,
      COUNT(*) FILTER (WHERE form_language = 'kn')::int AS lang_kn,
      COUNT(*) FILTER (WHERE form_language = 'te')::int AS lang_te
    FROM public.pilot_feedback
  `);

  const modAvgRes = await query(`
    SELECT key AS module_id, ROUND(AVG((value)::numeric), 2) AS avg_score, COUNT(*)::int AS responses
    FROM public.pilot_feedback pf,
         jsonb_each_text(pf.ratings)
    WHERE value ~ '^[1-5]$'
    GROUP BY key
  `);

  const moduleAverages = {};
  for (const r of modAvgRes.rows) {
    moduleAverages[r.module_id] = {
      avg: Number(r.avg_score),
      count: r.responses
    };
  }

  const agg = aggRes.rows[0] || {};
  return {
    items: rowsRes.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    },
    summary: {
      totalAll: agg.total_all || 0,
      avgOverallSatisfaction: agg.avg_satisfaction !== null ? Number(agg.avg_satisfaction) : null,
      recommendationCounts: {
        yes: agg.rec_yes || 0,
        maybe: agg.rec_maybe || 0,
        no: agg.rec_no || 0
      },
      formLanguageCounts: {
        en: agg.lang_en || 0,
        hi: agg.lang_hi || 0,
        kn: agg.lang_kn || 0,
        te: agg.lang_te || 0
      },
      moduleAverages
    }
  };
}

function escapeCsvCell(value) {
  let s = value === undefined || value === null ? '' : String(value);
  s = s.replace(/\r?\n/g, ' ').trim();
  // Prevent CSV formula injection in spreadsheet tools
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

async function exportAdminFeedbackCsv(queryParams = {}) {
  const { whereSql, params } = buildFeedbackFilters(queryParams);
  const res = await query(
    `SELECT
       pf.id,
       pf.created_at,
       pf.form_language,
       pf.preferred_app_language,
       pf.farmer_id,
       pf.farmer_name,
       pf.village_district_state,
       pf.tested_date,
       pf.device_type,
       pf.ratings,
       pf.comments,
       pf.problems_encountered,
       pf.other_problem,
       pf.suggestions,
       pf.overall_satisfaction,
       pf.would_recommend
     FROM public.pilot_feedback pf
     ${whereSql}
     ORDER BY pf.created_at DESC
     LIMIT 2000`,
    params
  );

  const headers = [
    'ID',
    'Submitted At (UTC)',
    'Form Language',
    'Preferred App Language',
    'Authenticated Farmer',
    'Farmer Name (Optional)',
    'Village / District & State',
    'Tested Date',
    'Device Type',
    'Q2 Reg & Login Rating',
    'Q3 Dashboard Rating',
    'Q4 Mandi Prices Rating',
    'Q5 Weather Rating',
    'Q6 Crop Alerts Rating',
    'Q7 Notification & Language Rating',
    'Q8 News & Subsidies Rating',
    'Q9 Marketplace Rating',
    'Module Comments',
    'Q10 Problems Encountered',
    'Q10 Other Problem',
    'Q11 Suggestions',
    'Q12 Overall Satisfaction',
    'Q12 Would Recommend'
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of res.rows) {
    const r = row.ratings || {};
    const c = row.comments || {};
    const commentsJoined = Object.entries(c)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ');
    const probs = Array.isArray(row.problems_encountered)
      ? row.problems_encountered.map((i) => PROBLEM_LABELS_EN[Number(i)] || String(i)).join('; ')
      : '';

    const cells = [
      row.id,
      row.created_at ? new Date(row.created_at).toISOString() : '',
      row.form_language,
      row.preferred_app_language,
      row.farmer_id ? 'Yes' : 'Anonymous',
      row.farmer_name,
      row.village_district_state,
      row.tested_date,
      row.device_type,
      r.reg_login ?? '',
      r.dashboard ?? '',
      r.mandi ?? '',
      r.weather ?? '',
      r.crop_alerts ?? '',
      r.notif_lang ?? '',
      r.news_subsidies ?? '',
      r.marketplace ?? '',
      commentsJoined,
      probs,
      row.other_problem,
      row.suggestions,
      row.overall_satisfaction ?? '',
      row.would_recommend
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

module.exports = {
  FEEDBACK_FORM_LANGUAGES,
  APP_PREFERRED_LANGUAGES,
  RATING_MODULE_IDS,
  RECOMMEND_VALUES,
  PROBLEM_LABELS_EN,
  containsSensitivePattern,
  validateAndNormalizeFeedback,
  createPilotFeedback,
  listAdminFeedback,
  exportAdminFeedbackCsv
};
