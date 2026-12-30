const express = require('express');
const router = express.Router();
const axios = require('axios');
const multer = require('multer');
const { ipKeyGenerator } = require('express-rate-limit');
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');
const { requireFarmerAuth } = require('../middleware/farmerAuth');

// Standalone Crop Doctor photo-diagnosis router so protected backend/routes/cropAlerts.js remains untouched.
// Disabled by default (ENABLE_PHOTO_DIAGNOSIS must be 'true' to accept uploads).
const photoDiagnosisLimiter = createSharedRateLimiter('rl_v1_crop_doctor:', {
    windowMs: 60 * 60 * 1000,
    max: 12,
    keyGenerator: (req, res) => (req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res)),
    message: { success: false, error: 'Too many Crop Doctor photo scans. Please wait before scanning again.' }
});

const photoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 }
});

function detectImageMime(buffer) {
    if (!buffer || buffer.length < 12) return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
    if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    return null;
}

const PHOTO_LANG_NAMES = {
    en: 'English',
    hi: 'Hindi (Devanagari script)',
    kn: 'Kannada (Kannada script)',
    te: 'Telugu (Telugu script)',
    ta: 'Tamil (Tamil script)',
    ml: 'Malayalam (Malayalam script)'
};

router.post('/photo-diagnosis', photoDiagnosisLimiter, requireFarmerAuth, (req, res, next) => {
    if (process.env.ENABLE_PHOTO_DIAGNOSIS !== 'true') {
        return res.status(403).json({
            success: false,
            disabled: true,
            error: 'Image upload diagnosis is currently disabled.'
        });
    }
    next();
}, (req, res, next) => {
    photoUpload.single('image')(req, res, (err) => {
        if (err) {
            const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
            return res.status(status).json({
                success: false,
                error: err.message || 'Image upload failed (max 5 MB JPG/PNG/WEBP).'
            });
        }
        next();
    });
}, async (req, res) => {
    try {
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({ success: false, error: 'Please attach a leaf, stem, or crop photo (JPG, PNG, or WEBP).' });
        }

        const verifiedMime = detectImageMime(req.file.buffer);
        if (!verifiedMime) {
            return res.status(400).json({ success: false, error: 'Unsupported or corrupted image file. Only JPG, PNG, and WEBP are accepted.' });
        }

        const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
        if (!apiKey) {
            return res.status(503).json({
                success: false,
                error: 'Vision AI model is temporarily unconfigured on the server.'
            });
        }

        const crop = String(req.body?.crop || 'Crop').trim().slice(0, 80);
        const plantPart = String(req.body?.plantPart || 'Leaf').trim().slice(0, 60);
        const notes = String(req.body?.notes || '').trim().slice(0, 400);
        const requestedLang = typeof req.body?.lang === 'string' ? req.body.lang.trim().toLowerCase() : 'en';
        if (!PHOTO_LANG_NAMES[requestedLang]) {
            return res.status(400).json({ success: false, unsupportedLanguage: true, error: 'Selected language is not supported. Supported languages: en, hi, te, kn, ta, ml.' });
        }
        const langCode = requestedLang;
        const targetLang = PHOTO_LANG_NAMES[langCode];

        const base64DataUrl = `data:${verifiedMime};base64,${req.file.buffer.toString('base64')}`;

        const promptText = `You are a careful agricultural plant pathologist examining a farmer's uploaded image.
Crop specified by farmer: ${crop}
Affected plant part: ${plantPart}
Farmer observation notes: ${notes || 'None'}
Respond ONLY in valid JSON (no markdown fences) with every human-facing string written in natural ${targetLang}:
{
  "isPlantImage": true or false,
  "confidenceLevel": "High" | "Moderate" | "Low / Unclear",
  "conditionTitle": "Short clear suspected condition or Unclear Image",
  "visualSigns": ["2-3 brief observed visual symptoms from the photo"],
  "possibleCauses": ["1-2 likely causes such as fungal blight, sucking pest damage, or nutrient deficiency"],
  "safeActions": ["3 practical field actions: sanitation, organic/IPM, and label-compliant treatment or soil moisture check"],
  "consultKvkNote": "Clear advice to confirm with a local KVK / Agriculture Officer before high-cost sprays or when symptoms spread"
}
Rules: Never invent pesticide brand names or doses. If the photo does NOT clearly show a plant/leaf/crop, or is too blurry/dark to diagnose safely, set isPlantImage to false, set confidenceLevel to "Low / Unclear", and honestly state why instead of guessing a disease.`;

        const visionModels = [
            'google/gemma-4-26b-a4b-it:free',
            'google/gemma-4-31b-it:free'
        ];

        let rawContent = null;
        let usedModel = null;
        let lastErr = null;

        for (const modelId of visionModels) {
            try {
                const aiRes = await axios.post('https://openrouter.ai/api/v1/chat/completions', {
                    model: modelId,
                    messages: [
                        {
                            role: 'user',
                            content: [
                                { type: 'text', text: promptText },
                                { type: 'image_url', image_url: { url: base64DataUrl } }
                            ]
                        }
                    ],
                    max_tokens: 700,
                    temperature: 0.25
                }, {
                    headers: {
                        Authorization: `Bearer ${apiKey}`,
                        'HTTP-Referer': process.env.FRONTEND_URL || 'http://localhost:4000',
                        'X-Title': 'Krishi Vaani Crop Doctor',
                        'Content-Type': 'application/json'
                    },
                    timeout: 25000
                });

                const txt = aiRes.data?.choices?.[0]?.message?.content;
                if (txt && String(txt).trim().length > 10) {
                    rawContent = String(txt).trim();
                    usedModel = modelId;
                    break;
                }
            } catch (mErr) {
                lastErr = mErr.response?.data?.error?.message || mErr.message;
            }
        }

        if (!rawContent) {
            return res.status(503).json({
                success: false,
                error: `Vision diagnosis service is temporarily unavailable (${lastErr || 'model busy'}). Please retry shortly or consult your local KVK officer.`
            });
        }

        let parsed = null;
        try {
            const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
            parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
        } catch (_) {
            parsed = null;
        }

        const diagnosis = parsed && typeof parsed === 'object' ? {
            isPlantImage: parsed.isPlantImage !== false,
            confidenceLevel: String(parsed.confidenceLevel || 'Moderate'),
            conditionTitle: String(parsed.conditionTitle || 'Visual Inspection Summary'),
            visualSigns: Array.isArray(parsed.visualSigns) ? parsed.visualSigns.slice(0, 4) : [],
            possibleCauses: Array.isArray(parsed.possibleCauses) ? parsed.possibleCauses.slice(0, 3) : [],
            safeActions: Array.isArray(parsed.safeActions) ? parsed.safeActions.slice(0, 5) : [],
            consultKvkNote: String(parsed.consultKvkNote || 'Verify severe symptoms with your local Agriculture Officer / KVK.')
        } : {
            isPlantImage: false,
            confidenceLevel: 'Low / Unclear',
            conditionTitle: `${crop} — ${plantPart} Visual Review Incomplete`,
            visualSigns: [],
            possibleCauses: [],
            safeActions: ['Could not parse structured leaf diagnosis. Please retake a clear photo or describe symptoms in text chat.'],
            consultKvkNote: 'Confirm diagnosis with your local Agriculture Officer / KVK before spraying.'
        };

        res.json({
            success: true,
            crop,
            plantPart,
            lang: langCode,
            modelUsed: usedModel,
            diagnosis
        });
    } catch (err) {
        console.error('Crop Doctor Vision Error:', err.message);
        res.status(500).json({ success: false, error: 'Failed to analyze crop photo.' });
    }
});

module.exports = router;
