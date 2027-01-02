const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { ipKeyGenerator } = require('express-rate-limit');
const { createSharedRateLimiter } = require('../services/pgRateLimitStore');
const Farmer = require('../models/Farmer');
const { query } = require('../config/db');
const { resolveEffectiveLanguage } = require('../services/notificationTemplates');

// Rate limiter for login attempts (10 per minute per IP, shared PostgreSQL store)
const loginLimiter = createSharedRateLimiter('rl_v1_auth_login:', {
    windowMs: 60 * 1000,
    max: 10,
    message: {
        success: false,
        error: 'Too many login attempts. Please wait 1 minute before trying again.'
    }
});

// /send-otp and /verify-otp are permanently removed - return 404
router.all(['/send-otp', '/verify-otp'], (req, res) => {
    return res.status(404).json({ error: 'Endpoint removed. Authentication is password-only.' });
});

// Register (password-only: name, phone, password 8+ chars, location)
router.post('/register', async (req, res) => {
    try {
        const { name, phone, password, city, state, district, village, postalCode, formattedAddress, lng, lat, accuracy, source, preferredLanguage, preferred_language } = req.body;
        if (!name || typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({ error: 'Full name is required.' });
        }
        if (!phone || typeof phone !== 'string' || !phone.trim()) {
            return res.status(400).json({ error: 'Phone number is required.' });
        }
        const cleanDigits = phone.replace(/^\+91/, '').replace(/\D/g, '');
        if (cleanDigits.length < 10) {
            return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
        }
        if (!password || typeof password !== 'string' || password.length < 8) {
            return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        }

        let existing = await Farmer.findByPhone(phone);
        if (existing) {
            return res.status(400).json({ error: 'Farmer with this phone already exists.' });
        }

        const formattedPhone = phone.startsWith('+') ? phone : '+91' + cleanDigits;
        const resolvedSignupLang = resolveEffectiveLanguage(preferred_language ?? preferredLanguage);
        const farmer = await Farmer.create({
            name: name.trim(),
            phone: formattedPhone,
            password,
            city: city || 'Bengaluru',
            state: state || '',
            district: district || '',
            village: village || '',
            postalCode: postalCode || '',
            formattedAddress: formattedAddress || '',
            lng: parseFloat(lng) || 77.5946,
            lat: parseFloat(lat) || 12.9716,
            accuracy: parseFloat(accuracy) || 0,
            source: source || 'GPS',
            isVerified: true,
            preferredLanguage: resolvedSignupLang
        });

        const token = jwt.sign(
            { id: farmer.id, phone: farmer.phone, role: 'FARMER', tokenVersion: farmer.tokenVersion || 1 },
            process.env.JWT_SECRET,
            { expiresIn: '30d' }
        );

        res.status(201).json({ 
            success: true, 
            message: 'Farmer registered successfully.', 
            token,
            farmer: {
                id: farmer.id,
                name: farmer.name,
                phone: farmer.phone,
                city: farmer.city,
                state: farmer.state,
                district: farmer.district,
                village: farmer.village,
                postalCode: farmer.postalCode,
                formattedAddress: farmer.formattedAddress,
                location: farmer.location,
                profileImage: farmer.profileImage,
                isVerified: farmer.isVerified,
                preferred_language: resolveEffectiveLanguage(farmer.preferred_language)
            }
        });
    } catch (error) {
        console.error('Registration Error:', error);
        res.status(500).json({ error: 'Server error during registration.' });
    }
});

// Login (phone + password with DB-backed 5-failure 15-minute lockout)
router.post('/login', loginLimiter, async (req, res) => {
    try {
        const { phone, password } = req.body;
        if (!phone || !password) {
            return res.status(400).json({ error: 'Phone number and password are required.' });
        }

        const farmer = await Farmer.findByPhone(phone);
        if (!farmer) {
            return res.status(401).json({ error: 'Invalid phone number or password.' });
        }

        if (!farmer.isActive) {
            return res.status(403).json({ error: 'Account disabled. Please contact Krishi Vaani administration.' });
        }

        // Check 15-minute lockout in database
        if (farmer.lockedUntil && new Date(farmer.lockedUntil) > new Date()) {
            const remainingMinutes = Math.max(1, Math.ceil((new Date(farmer.lockedUntil).getTime() - Date.now()) / 60000));
            return res.status(429).json({ 
                error: `Account temporarily locked due to 5 consecutive failed login attempts. Please try again after ${remainingMinutes} minute(s).` 
            });
        }

        const isMatch = await farmer.comparePassword(password);
        if (!isMatch) {
            const currentAttempts = (farmer.failedLoginAttempts || 0) + 1;
            if (currentAttempts >= 5) {
                const lockDurationMinutes = 15;
                const lockUntil = new Date(Date.now() + lockDurationMinutes * 60 * 1000);
                await Farmer.recordFailedLogin(farmer.id, currentAttempts, lockUntil);
                return res.status(429).json({ 
                    error: `Invalid phone number or password. 5 failed attempts reached. Account is locked for 15 minutes.` 
                });
            } else {
                await Farmer.recordFailedLogin(farmer.id, currentAttempts, null);
                return res.status(401).json({ 
                    error: `Invalid phone number or password. Attempt ${currentAttempts} of 5 before 15-minute account lockout.` 
                });
            }
        }

        // Successful authentication: update last login and reset failed attempt count
        await Farmer.updateLastLogin(farmer.id, req);

        const token = jwt.sign(
            { id: farmer.id, phone: farmer.phone, role: 'FARMER', tokenVersion: farmer.tokenVersion || 1 },
            process.env.JWT_SECRET,
            { expiresIn: '30d' }
        );

        res.json({
            success: true,
            token,
            farmer: {
                id: farmer.id,
                name: farmer.name,
                phone: farmer.phone,
                city: farmer.city,
                state: farmer.state,
                district: farmer.district,
                village: farmer.village,
                postalCode: farmer.postalCode,
                formattedAddress: farmer.formattedAddress,
                location: farmer.location,
                accuracy: farmer.accuracy,
                locationSource: farmer.locationSource,
                locationUpdatedAt: farmer.locationUpdatedAt,
                alertPreferences: farmer.alertPreferences,
                profileImage: farmer.profileImage,
                preferred_language: resolveEffectiveLanguage(farmer.preferred_language)
            }
        });
    } catch (error) {
        console.error('Login Error:', error);
        res.status(500).json({ error: 'Server error during login.' });
    }
});

/**
 * POST /api/auth/dev-login
 * Dev-only login path registered ONLY when ENABLE_DEV_LOGIN === 'true' AND NODE_ENV !== 'production' AND !process.env.VERCEL.
 * Protected with loginLimiter.
 */
if (process.env.ENABLE_DEV_LOGIN === 'true' && process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    router.post('/dev-login', loginLimiter, async (req, res) => {
        // Also verify hostname is localhost or 127.0.0.1
        const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || req.hostname || '').toLowerCase();
        const hostname = hostHeader.split(':')[0];
        if (hostname !== 'localhost' && hostname !== '127.0.0.1' && req.hostname !== 'localhost' && req.hostname !== '127.0.0.1') {
            return res.status(403).json({ error: 'Dev login is only allowed on localhost.' });
        }

        try {
            const { phone, password } = req.body;
            if (!phone || !password) {
                return res.status(400).json({ error: 'Phone and password are required.' });
            }

            const farmer = await Farmer.findByPhone(phone);
            if (!farmer) {
                return res.status(404).json({ error: 'Farmer not found with provided phone number.' });
            }

            if (!farmer.isActive) {
                return res.status(403).json({ error: 'Account disabled. Please contact Krishi Vaani administration.' });
            }

            const isMatch = await farmer.comparePassword(password);
            if (!isMatch) {
                return res.status(401).json({ error: 'Invalid phone number or password.' });
            }

            await Farmer.updateLastLogin(farmer.id, req);

            const token = jwt.sign(
                { id: farmer.id, phone: farmer.phone, role: 'FARMER', tokenVersion: farmer.tokenVersion || 1 },
                process.env.JWT_SECRET,
                { expiresIn: '30d' }
            );

            res.json({
                success: true,
                devLogin: true,
                token,
                farmer: {
                    id: farmer.id,
                    name: farmer.name,
                    phone: farmer.phone,
                    city: farmer.city,
                    state: farmer.state,
                    district: farmer.district,
                    village: farmer.village,
                    postalCode: farmer.postalCode,
                    formattedAddress: farmer.formattedAddress,
                    location: farmer.location,
                    accuracy: farmer.accuracy,
                    locationSource: farmer.locationSource,
                    locationUpdatedAt: farmer.locationUpdatedAt,
                    alertPreferences: farmer.alertPreferences,
                    profileImage: farmer.profileImage
                }
            });
        } catch (error) {
            console.error('Dev Login Error:', error);
            res.status(500).json({ error: 'Server error during dev login.' });
        }
    });
}

const { requireFarmerAuth } = require('../middleware/farmerAuth');

/**
 * POST /api/auth/logout
 * Unregisters only the authenticated farmer's current device FCM token (if supplied and owned)
 * without failing logout if the token is missing, already removed, or cleanup encounters an error.
 */
router.post('/logout', requireFarmerAuth, async (req, res) => {
    const rawToken = typeof req.body?.fcmToken === 'string' ? req.body.fcmToken.trim() : '';
    let deviceUnregistered = false;

    if (rawToken) {
        try {
            const notificationService = require('../services/notificationService');
            const resOut = await notificationService.unregisterDeviceToken(req.farmerId, rawToken);
            if (resOut?.forbidden) {
                return res.status(403).json({ success: false, error: 'Forbidden: Cannot unregister another farmer device token.' });
            }
            deviceUnregistered = Boolean(resOut?.unregistered);
        } catch (cleanupErr) {
            console.warn('Logout device cleanup notice:', cleanupErr.message);
        }
    }

    try {
        await Farmer.incrementTokenVersion(req.farmerId);
    } catch (revErr) {
        console.error('Logout token revocation error:', revErr);
        return res.status(500).json({ success: false, error: 'Failed to complete logout.' });
    }

    return res.json({
        success: true,
        message: 'Logged out successfully.',
        deviceUnregistered
    });
});

/**
 * POST /api/auth/heartbeat
 * Periodic farmer activity / heartbeat ping
 */
router.post('/heartbeat', requireFarmerAuth, async (req, res) => {
    try {
        await Farmer.updateHeartbeat(req.farmer.id);
        res.json({ success: true, timestamp: new Date().toISOString() });
    } catch (err) {
        console.error('Farmer Heartbeat Error:', err);
        res.status(500).json({ success: false, error: 'Failed to record farmer heartbeat.' });
    }
});

// ==========================================
// ADMIN AUTHENTICATION
// ==========================================
const Admin = require('../models/Admin');
const { requireAdminAuth } = require('../middleware/adminAuth');

/**
 * POST /api/auth/admin/login
 * Authenticate Administrator via Email or Mobile + Password
 */
router.post('/admin/login', async (req, res) => {
    try {
        const { identifier, password } = req.body;

        if (!identifier || !password) {
            return res.status(400).json({ 
                success: false, 
                error: 'Email/Mobile number and password are required.' 
            });
        }

        // Find admin account with password hash included for comparison
        const admin = await Admin.findByIdentifier(identifier, true);

        // Security: Use constant generic error message to prevent user enumeration
        if (!admin) {
            return res.status(401).json({ 
                success: false, 
                error: 'Invalid email/mobile number or password.' 
            });
        }

        // Verify account active status
        if (!admin.isActive) {
            return res.status(403).json({ 
                success: false, 
                error: 'Admin account is currently disabled. Please contact system administrator.' 
            });
        }

        // Verify role
        if (admin.role !== 'ADMIN') {
            return res.status(403).json({ 
                success: false, 
                error: 'Access denied: Administrator privileges required.' 
            });
        }

        // Check 15-minute DB-backed lockout
        if (admin.lockedUntil && new Date(admin.lockedUntil) > new Date()) {
            const remainingMinutes = Math.max(1, Math.ceil((new Date(admin.lockedUntil).getTime() - Date.now()) / 60000));
            return res.status(429).json({
                success: false,
                error: `Admin account temporarily locked due to repeated failed attempts. Try again in ${remainingMinutes} minute(s).`
            });
        }

        // Verify bcrypt password hash
        const isMatch = await Admin.comparePassword(password, admin.passwordHash);
        if (!isMatch) {
            const currentAttempts = (admin.failedLoginAttempts || 0) + 1;
            if (currentAttempts >= 5) {
                const lockUntil = new Date(Date.now() + 15 * 60 * 1000);
                await Admin.recordFailedLogin(admin.id, currentAttempts, lockUntil);
                return res.status(429).json({
                    success: false,
                    error: 'Invalid email/mobile number or password. Account locked for 15 minutes after 5 failed attempts.'
                });
            }
            await Admin.recordFailedLogin(admin.id, currentAttempts, null);
            return res.status(401).json({ 
                success: false, 
                error: 'Invalid email/mobile number or password.' 
            });
        }

        // Update last login timestamp
        await Admin.updateLastLogin(admin.id);

        // Generate secure JWT token
        const token = jwt.sign(
            { 
                id: admin.id, 
                email: admin.email, 
                mobile: admin.mobile, 
                role: 'ADMIN' 
            },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        res.json({
            success: true,
            message: 'Admin authentication successful.',
            token,
            admin: {
                id: admin.id,
                name: admin.name,
                email: admin.email,
                mobile: admin.mobile,
                role: admin.role,
                lastLoginAt: admin.lastLoginAt
            }
        });
    } catch (error) {
        console.error('Admin Login Server Error:', error);
        res.status(500).json({ success: false, error: 'Internal server error during admin authentication.' });
    }
});

/**
 * GET /api/auth/admin/me
 * Fetch current authenticated Admin profile
 */
router.get('/admin/me', requireAdminAuth, async (req, res) => {
    res.json({
        success: true,
        admin: {
            id: req.admin.id,
            name: req.admin.name,
            email: req.admin.email,
            mobile: req.admin.mobile,
            role: req.admin.role,
            lastLoginAt: req.admin.lastLoginAt,
            createdAt: req.admin.createdAt
        }
    });
});

const changePasswordLimiter = createSharedRateLimiter('rl_v1_auth_pwd:', {
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5,
    keyGenerator: (req, res) => req.farmerId ? `farmer_${req.farmerId}` : ipKeyGenerator(req, res),
    message: { success: false, error: 'Too many password change attempts. Please try again in 15 minutes.' }
});

/**
 * POST /api/auth/change-password
 * Secure password change for authenticated farmer
 */
router.post('/change-password', requireFarmerAuth, changePasswordLimiter, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        // Strictly use authenticated farmerId from JWT; ignore any farmerId in req.body
        const farmerId = req.farmerId;
        console.log(`[Auth] Password change requested for authenticated farmer ${farmerId} (ignoring any body farmerId)`);

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ success: false, error: 'Current password and new password are required.' });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long.' });
        }

        const farmer = await Farmer.findById(farmerId);
        if (!farmer) {
            return res.status(404).json({ success: false, error: 'Farmer account not found.' });
        }

        // Verify current password with bcrypt
        const isMatch = await farmer.comparePassword(currentPassword);
        if (!isMatch) {
            return res.status(400).json({ success: false, error: 'Current password is incorrect.' });
        }

        // Ensure new password is not identical to current
        const isSame = await farmer.comparePassword(newPassword);
        if (isSame) {
            return res.status(400).json({ success: false, error: 'New password cannot be identical to your current password.' });
        }

        // Update password with bcrypt hash in database
        await Farmer.updatePassword(farmer.id, newPassword);

        // Record security activity log
        await Farmer.logActivity(farmer.id, 'PASSWORD_CHANGE', { ip: req.ip });

        console.log(`[Auth] Password successfully updated in DB strictly for authenticated farmer: ${farmer.id}`);
        res.json({ success: true, message: 'Password updated successfully.' });
    } catch (error) {
        console.error('Password Change Error:', error);
        res.status(500).json({ success: false, error: 'Failed to update password. Please try again.' });
    }
});

// GET /api/auth/me - Verify and retrieve current logged-in farmer session
router.get('/me', requireFarmerAuth, async (req, res) => {
    try {
        const farmer = req.farmer;
        const preferredLanguage = resolveEffectiveLanguage(farmer.preferred_language);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Vary', 'Authorization');
        res.json({
            success: true,
            farmer: {
                id: farmer.id,
                name: farmer.name,
                phone: farmer.phone,
                city: farmer.city,
                state: farmer.state,
                district: farmer.district,
                village: farmer.village,
                postalCode: farmer.postalCode,
                formattedAddress: farmer.formattedAddress,
                location: farmer.location,
                profileImage: farmer.profileImage,
                isVerified: farmer.isVerified,
                preferred_language: preferredLanguage,
                alertPreferences: farmer.alertPreferences
            }
        });
    } catch (err) {
        console.error('Auth /me Error:', err);
        res.status(500).json({ success: false, error: 'Failed to load authenticated farmer profile.' });
    }
});

module.exports = router;

