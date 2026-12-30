const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');

const { requireFarmerAuth } = require('../middleware/farmerAuth');
const notificationService = require('../services/notificationService');
const { SUPPORTED_LANGUAGES } = require('../services/notificationTemplates');

const MAX_AVATAR_BYTES = 1 * 1024 * 1024; // 1 MB consistent across frontend & backend
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function detectImageMime(buffer) {
    if (!buffer || buffer.length < 12) return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
    if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
    return null;
}

function sanitizeFarmerForProfile(farmer) {
    if (!farmer) return null;
    const { password, ...safe } = farmer;
    return safe;
}

// Configure multer storage in memory (Zero local disk writes, 100% Vercel compatible)
const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: { fileSize: MAX_AVATAR_BYTES },
    fileFilter: (req, file, cb) => {
        const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
        const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
        const ext = path.extname(file.originalname || '').toLowerCase();
        if (allowedExts.includes(ext) && allowedMimes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only image files (JPEG, PNG, WEBP) up to 1 MB are allowed.'));
        }
    }
});

/**
 * 1. Stream/serve avatar image directly to the authenticated owner
 * GET /api/profile/avatar/:id
 */
router.get('/avatar/:id', requireFarmerAuth, async (req, res) => {
    try {
        if (!UUID_RE.test(String(req.params.id || ''))) {
            return res.status(400).json({ success: false, error: 'Invalid farmer ID format.' });
        }
        if (String(req.farmerId) !== String(req.params.id)) {
            return res.status(403).json({ success: false, error: 'Forbidden: You can only view your own profile avatar.' });
        }

        const raw = await Farmer.getAvatarRawData(req.params.id);
        if (!raw) {
            return res.status(404).send('Avatar not found');
        }

        const rawData = (raw.profile_image_backup || raw.profile_image || '').trim();
        if (!rawData || !rawData.startsWith('data:image/')) {
            // Default clean SVG Avatar placeholder if no custom image
            const defaultSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
                <circle cx="50" cy="50" r="50" fill="#16a34a"/>
                <circle cx="50" cy="38" r="18" fill="#ffffff"/>
                <path d="M 20 85 C 20 65, 80 65, 80 85 Z" fill="#ffffff"/>
            </svg>`;
            res.set({
                'Content-Type': 'image/svg+xml',
                'Cache-Control': 'private, no-store'
            });
            return res.send(defaultSvg);
        }

        const matches = rawData.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (!matches || matches.length < 3) {
            return res.status(400).send('Corrupted avatar data');
        }

        let mimeType = `image/${matches[1].toLowerCase()}`;
        if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
        const imageBuffer = Buffer.from(matches[2], 'base64');

        res.set({
            'Content-Type': mimeType,
            'Content-Length': imageBuffer.length,
            'Cache-Control': 'private, max-age=300',
            'ETag': `W/"avatar-${req.params.id}-${imageBuffer.length}"`
        });

        res.end(imageBuffer);
    } catch (error) {
        console.error('Avatar Stream Error:', error.message);
        res.status(500).send('Error retrieving avatar');
    }
});

/**
 * 2. Upload profile image directly to Database (Authenticated & IDOR protected)
 * POST /api/profile/upload/:id
 */
router.post('/upload/:id', requireFarmerAuth, (req, res, next) => {
    upload.single('profileImage')(req, res, (err) => {
        if (err) {
            const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
            const msg = err.code === 'LIMIT_FILE_SIZE'
                ? 'Image file is too large. Maximum allowed size is 1 MB.'
                : (err.message || 'Invalid image upload.');
            return res.status(status).json({ success: false, error: msg });
        }
        next();
    });
}, async (req, res) => {
    try {
        if (!UUID_RE.test(String(req.params.id || ''))) {
            return res.status(400).json({ success: false, error: 'Invalid farmer ID format.' });
        }

        // IDOR Prevention: Ensure the authenticated farmer is updating their own avatar
        if (String(req.farmerId) !== String(req.params.id)) {
            return res.status(403).json({ success: false, error: 'Forbidden: You can only update your own profile avatar.' });
        }

        if (!req.file || !req.file.buffer) {
            return res.status(400).json({ success: false, error: 'No image file provided.' });
        }

        const verifiedMime = detectImageMime(req.file.buffer);
        if (!verifiedMime) {
            return res.status(400).json({ success: false, error: 'Unsupported or corrupted image file. Only JPEG, PNG, and WEBP are allowed.' });
        }

        const farmer = await Farmer.findById(req.params.id);
        if (!farmer) return res.status(404).json({ success: false, error: 'Farmer not found.' });

        // Convert buffer directly to Base64 data URI (In-memory only)
        const base64Data = `data:${verifiedMime};base64,${req.file.buffer.toString('base64')}`;

        // Save into PostgreSQL database (handles both full and minimal schema columns)
        await Farmer.saveAvatar(req.params.id, base64Data);

        const avatarUrl = `/api/profile/avatar/${req.params.id}`;

        res.json({
            success: true,
            profileImage: avatarUrl,
            message: 'Profile image uploaded successfully!'
        });
    } catch (error) {
        console.error('Profile Upload Error:', error.message);
        res.status(500).json({ success: false, error: 'Failed to upload image.' });
    }
});

/**
 * 2b. Update authenticated farmer personal info (name/phone) and/or alertPreferences
 * PUT /api/farmer/profile & PUT /api/profile
 */
router.put('/', requireFarmerAuth, async (req, res) => {
    try {
        const farmer = await Farmer.findById(req.farmerId);
        if (!farmer) return res.status(404).json({ success: false, error: 'Farmer not found.' });

        const hasName = Object.prototype.hasOwnProperty.call(req.body || {}, 'name');
        const hasPhone = Object.prototype.hasOwnProperty.call(req.body || {}, 'phone');
        const incomingLang = req.body?.preferredLanguage ?? req.body?.preferred_language;
        const cleanIncomingLang = typeof incomingLang === 'string' ? incomingLang.trim().toLowerCase() : '';
        if (incomingLang !== undefined && incomingLang !== null && cleanIncomingLang !== '' && !SUPPORTED_LANGUAGES.includes(cleanIncomingLang)) {
            return res.status(400).json({
                success: false,
                unsupportedLanguage: true,
                error: 'Selected language is not supported. Supported languages: en, hi, te, kn, ta, ml.'
            });
        }
        const hasLang = Boolean(cleanIncomingLang) && SUPPORTED_LANGUAGES.includes(cleanIncomingLang);
        const incomingPrefs = req.body?.alertPreferences;
        const hasPrefs = incomingPrefs !== undefined;

        if (!hasName && !hasPhone && !hasPrefs && !hasLang) {
            return res.status(400).json({ success: false, error: 'Provide profile fields (name, phone, preferredLanguage) or alertPreferences to update.' });
        }

        let updatedFarmer = farmer;

        if (hasName || hasPhone) {
            let cleanName;
            let cleanPhone;

            if (hasName) {
                const rawName = String(req.body.name || '').trim();
                if (rawName.length < 2 || rawName.length > 100 || /[<>\x00-\x1f]/.test(rawName)) {
                    return res.status(400).json({ success: false, error: 'Please enter a valid full name (2 to 100 characters).' });
                }
                cleanName = rawName;
            }

            if (hasPhone) {
                const rawPhone = String(req.body.phone || '').trim();
                const stripped = rawPhone.replace(/[\s()-]/g, '');
                let digits = stripped.replace(/^\+91/, '');
                if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
                if (!/^\d{10}$/.test(digits)) {
                    return res.status(400).json({ success: false, error: 'Please enter a valid 10-digit mobile number.' });
                }
                cleanPhone = `+91${digits}`;

                const existing = await Farmer.findByPhone(cleanPhone);
                if (existing && String(existing.id) !== String(req.farmerId)) {
                    return res.status(409).json({ success: false, error: 'Another farmer account is already registered with this mobile number.' });
                }
            }

            updatedFarmer = await Farmer.updateProfileInfo(req.farmerId, { name: cleanName, phone: cleanPhone });
        }

        let syncedPreferences = null;
        let syncedLang = null;

        if (hasPrefs) {
            if (!incomingPrefs || typeof incomingPrefs !== 'object' || Array.isArray(incomingPrefs)) {
                return res.status(400).json({ success: false, error: 'alertPreferences must be an object.' });
            }
            const syncRes = await notificationService.syncFromAlertPreferences(req.farmerId, incomingPrefs, {
                preferredLanguage: hasLang ? cleanIncomingLang : undefined
            });
            updatedFarmer = await Farmer.findById(req.farmerId);
            syncedPreferences = syncRes?.preferences || null;
            syncedLang = syncRes?.preferredLanguage || null;

            const cropName = (incomingPrefs.selectedCrop || (Array.isArray(incomingPrefs.crops) && incomingPrefs.crops[0]) || '').trim();
            if (cropName) {
                await query(`
                    INSERT INTO farmer_crops (farmer_id, crop_name)
                    SELECT $1, $2
                    WHERE NOT EXISTS (
                        SELECT 1 FROM farmer_crops WHERE farmer_id = $1 AND LOWER(crop_name) = LOWER($2)
                    )
                `, [req.farmerId, cropName]).catch(() => {});
            }
        } else if (hasLang) {
            await notificationService.updateFarmerPreferredLanguage(req.farmerId, cleanIncomingLang);
            syncedLang = cleanIncomingLang;
        }

        const unified = await notificationService.getUnifiedPreferences(req.farmerId);
        res.json({
            success: true,
            message: 'Profile updated successfully.',
            farmer: {
                ...sanitizeFarmerForProfile(updatedFarmer),
                preferredLanguage: syncedLang || unified.preferredLanguage,
                preferred_language: syncedLang || unified.preferredLanguage
            },
            notificationPreferences: syncedPreferences || unified.preferences
        });
    } catch (error) {
        console.error('Profile Update Error:', error.message);
        res.status(500).json({ success: false, error: 'Failed to update profile.' });
    }
});

/**
 * 3. Get authenticated farmer's own profile summary (strict IDOR & auth check)
 * GET /api/profile/:id
 */
router.get('/:id', requireFarmerAuth, async (req, res) => {
    try {
        if (!UUID_RE.test(String(req.params.id || ''))) {
            return res.status(400).json({ success: false, error: 'Invalid farmer ID format.' });
        }
        if (String(req.farmerId) !== String(req.params.id)) {
            return res.status(403).json({ success: false, error: 'Forbidden: Access denied to another farmer profile.' });
        }

        const farmer = await Farmer.findById(req.params.id);
        if (!farmer) return res.status(404).json({ success: false, error: 'Farmer not found.' });

        res.json({
            id: farmer.id,
            name: farmer.name,
            phone: farmer.phone,
            city: farmer.city,
            district: farmer.district,
            state: farmer.state,
            profileImage: farmer.profileImage
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch profile.' });
    }
});

module.exports = router;
