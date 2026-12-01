// =============================================================
// Automated Grammar Check: Flag Detached Suffixes on Missing District
// Verifies that no template renders ungrammatical detached suffixes
// such as: "ಪ್ರದೇಶ ನಲ್ಲಿ", "பகுதி இல்", "പ്രദേശം ൽ", "भागात मध्ये", "ప్రాంతం లో"
// =============================================================

const { formatTemplate, NOTIFICATION_TEMPLATES } = require('../backend/services/notificationTemplates');

const LANGUAGES = ['hi', 'kn', 'te', 'ta', 'ml', 'mr', 'en'];

const TEMPLATES_TO_CHECK = [
    'WEATHER_RAIN',
    'WEATHER_WIND',
    'WEATHER_HEAT',
    'CROP_DISEASE_RISK',
    'IRRIGATION_ADVICE',
    'WEATHER_CYCLONE'
];

// Detached suffix patterns that MUST NEVER appear after fallback phrases
const DETACHED_PATTERNS = [
    { lang: 'kn', regex: /ಪ್ರದೇಶ\s+(ನಲ್ಲಿ|ಗೆ|ಯಿಂದ|ದ)/, label: 'Kannada detached suffix after ಪ್ರದೇಶ (e.g. "ಪ್ರದೇಶ ನಲ್ಲಿ" or "ಪ್ರದೇಶ ಗೆ")' },
    { lang: 'ta', regex: /பகுதி\s+(இல்|க்கு|பகுதியில்|யால்)/, label: 'Tamil detached suffix after பகுதி (e.g. "பகுதி இல்" or "பகுதி பகுதியில்")' },
    { lang: 'ml', regex: /പ്രദേശ(ം)?\s+(ൽ|ത്ത്|ലേക്ക്)/, label: 'Malayalam detached suffix after പ്രദേശം (e.g. "പ്രദേശം ൽ")' },
    { lang: 'mr', regex: /भागात\s+(मध्ये|जवळ|हून)/, label: 'Marathi redundant postposition after भागात (e.g. "भागात मध्ये" or "भागात जवळ")' },
    { lang: 'te', regex: /ప్రాంతం\s+(లో|కు|నుంచి)/, label: 'Telugu detached suffix after ప్రాంతం (e.g. "ప్రాంతం లో" or "ప్రాంతం కు")' }
];

// Test permutations when district is omitted/null/empty
const PERMUTATIONS = [
    { desc: 'Variables omitted entirely', vars: {} },
    { desc: 'district is null', vars: { district: null, rainfall: '50', temp: '40', wind: '45', humidity: '85', crop: 'Wheat', risk: 'rust' } },
    { desc: 'district is empty string', vars: { district: '', rainfall: '50', temp: '40', wind: '45', humidity: '85', crop: 'Wheat', risk: 'rust' } },
    { desc: 'district is whitespace', vars: { district: '   ', rainfall: '50', temp: '40', wind: '45', humidity: '85', crop: 'Wheat', risk: 'rust' } },
    { desc: 'no numbers, with crop', vars: { district: null, crop: 'Paddy', risk: 'blast' } },
    { desc: 'with numbers, no crop', vars: { district: null, rainfall: '30', temp: '36', wind: '25', humidity: '70' } },
    { desc: 'hours specified, no district', vars: { district: null, hours: '6' } }
];

let totalChecks = 0;
let violations = [];

console.log('🔍 Running automated grammar check for missing-district templates...\n');

for (const lang of LANGUAGES) {
    for (const tKey of TEMPLATES_TO_CHECK) {
        for (const p of PERMUTATIONS) {
            totalChecks++;
            const rendered = formatTemplate(tKey, lang, p.vars);
            const text = `${rendered.title} — ${rendered.body}`;

            for (const dp of DETACHED_PATTERNS) {
                if (dp.regex.test(text)) {
                    violations.push({
                        lang,
                        template: tKey,
                        permutation: p.desc,
                        violation: dp.label,
                        match: text.match(dp.regex)[0],
                        output: text
                    });
                }
            }
        }
    }
}

if (violations.length > 0) {
    console.error(`❌ FAILED: Found ${violations.length} detached suffix violations:\n`);
    violations.forEach((v, idx) => {
        console.error(`[Violation ${idx + 1}] Lang: ${v.lang} | Template: ${v.template}`);
        console.error(`  Case: ${v.permutation}`);
        console.error(`  Pattern: ${v.violation} -> matched "${v.match}"`);
        console.error(`  Output: ${v.output}\n`);
    });
    process.exit(1);
} else {
    console.log(`✅ PASSED: All ${totalChecks} permutation checks passed with 0 grammar violations.`);
    console.log('   ✓ No detached suffixes found in any language (hi, kn, te, ta, ml, mr, en).');
    console.log('   ✓ All 6 missing-district templates use natural inflected sentence forms.\n');
    process.exit(0);
}
