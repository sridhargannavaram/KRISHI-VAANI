const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');

const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');

// Configure multer storage in memory (Zero local disk writes, 100% Vercel compatible)
const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: { fileSize: 200 * 1024 }, // 200 KB limit stored as data URL in PostgreSQL
    fileFilter: (req, file, cb) => {
        const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
        const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
        const ext = path.extname(file.originalname).toLowerCase();
        if (allowedExts.includes(ext) && allowedMimes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only image files (JPEG, PNG, WEBP) up to 200 KB are allowed.'));
        }
    }
});

/**
 * 1. Stream/serve avatar image directly with HTTP caching
 * GET /api/profile/avatar/:id
 */
router.get('/avatar/:id', async (req, res) => {
    try {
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
                'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800'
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
            'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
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
router.post('/upload/:id', requireFarmerAuth, upload.single('profileImage'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No image file provided.' });
        }

        // IDOR Prevention: Ensure the authenticated farmer is updating their own avatar
        if (String(req.farmerId) !== String(req.params.id)) {
            return res.status(403).json({ error: 'Forbidden: You can only update your own profile avatar.' });
        }

        const farmer = await Farmer.findById(req.params.id);
        if (!farmer) return res.status(404).json({ error: 'Farmer not found.' });

        // Convert buffer directly to Base64 data URI (In-memory only)
        const mimeType = req.file.mimetype || 'image/jpeg';
        const base64Data = `data:${mimeType};base64,${req.file.buffer.toString('base64')}`;

        // Save into PostgreSQL database and set clean URL to /api/profile/avatar/:id
        await Farmer.saveAvatar(req.params.id, base64Data);

        const avatarUrl = `/api/profile/avatar/${req.params.id}`;

        res.json({
            success: true,
            profileImage: avatarUrl,
            message: 'Profile image uploaded successfully!'
        });
    } catch (error) {
        console.error('Profile Upload Error:', error.message);
        res.status(500).json({ error: 'Failed to upload image: ' + error.message });
    }
});

/**
 * 2b. Update authenticated farmer profile / alertPreferences (used by AlertGuard)
 * PUT /api/farmer/profile & PUT /api/profile
 */
router.put('/', requireFarmerAuth, async (req, res) => {
    try {
        const farmer = await Farmer.findById(req.farmerId);
        if (!farmer) return res.status(404).json({ success: false, error: 'Farmer not found.' });

        const incomingPrefs = req.body?.alertPreferences;
        if (!incomingPrefs || typeof incomingPrefs !== 'object') {
            return res.status(400).json({ success: false, error: 'alertPreferences object is required.' });
        }

        const mergedPrefs = {
            ...(farmer.alertPreferences || {}),
            ...incomingPrefs
        };

        const updatedFarmer = await Farmer.updateAlertPreferences(req.farmerId, mergedPrefs);

        // Sync selectedCrop into farmer_crops if provided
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

        res.json({
            success: true,
            message: 'Preferences saved successfully.',
            farmer: updatedFarmer
        });
    } catch (error) {
        console.error('Profile Update Error:', error.message);
        res.status(500).json({ success: false, error: 'Failed to update profile preferences.' });
    }
});

/**
 * 3. Get profile image & user info (Privacy protected with phone masking)
 * GET /api/profile/:id
 */
router.get('/:id', optionalFarmerAuth, async (req, res) => {
    try {
        const farmer = await Farmer.findById(req.params.id);
        if (!farmer) return res.status(404).json({ error: 'Farmer not found.' });

        const isOwner = req.farmerId && String(req.farmerId) === String(farmer.id);
        const rawPhone = farmer.phone || '';
        const safePhone = isOwner 
            ? rawPhone 
            : (rawPhone.length > 4 ? rawPhone.slice(0, 3) + '******' + rawPhone.slice(-2) : '******');

        res.json({
            name: farmer.name,
            phone: safePhone,
            city: farmer.city,
            profileImage: farmer.profileImage
        });
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch profile.' });
    }
});

module.exports = router;
