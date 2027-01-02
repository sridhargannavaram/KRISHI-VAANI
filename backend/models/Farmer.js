const { query } = require('../config/db');
const bcrypt = require('bcrypt');
const { resolveEffectiveLanguage } = require('../services/notificationTemplates');

function formatFarmer(row) {
  if (!row) return null;
  
  let alertPrefs = row.alert_preferences;
  if (typeof alertPrefs === 'string') {
    try {
      alertPrefs = JSON.parse(alertPrefs);
    } catch (e) {
      alertPrefs = {};
    }
  }

  const defaultPrefs = {
    temperatureThreshold: 35,
    humidityThreshold: 80,
    windSpeedThreshold: 15,
    rainAlert: true,
    windAlert: true
  };

  const profileImgVal = row.profile_image_url || row.profile_image || '';
  const safeProfileImg = profileImgVal.startsWith('data:image/')
    ? `/api/profile/avatar/${row.id}`
    : profileImgVal;

  return {
    id: row.id,
    _id: row.id,
    name: row.name,
    phone: row.phone,
    password: row.password,
    city: row.city || '',
    state: row.state || '',
    district: row.district || '',
    village: row.village || '',
    postalCode: row.postal_code || '',
    formattedAddress: row.formatted_address || '',
    accuracy: parseFloat(row.accuracy) || 0,
    locationSource: row.location_source || 'GPS',
    locationUpdatedAt: row.location_updated_at || row.updated_at,
    location: {
      type: 'Point',
      coordinates: [parseFloat(row.longitude) || 0, parseFloat(row.latitude) || 0]
    },
    isVerified: !!row.is_verified,
    isActive: row.is_active !== false,
    tokenVersion: Number.isFinite(Number(row.token_version)) ? Number(row.token_version) : 1,
    preferred_language: resolveEffectiveLanguage(row.preferred_language),
    alertPreferences: { ...defaultPrefs, ...alertPrefs },
    profileImage: safeProfileImg,
    profileImageUrl: safeProfileImg,
    loginCount: parseInt(row.login_count || 1, 10),
    failedLoginAttempts: parseInt(row.failed_login_attempts || 0, 10),
    lockedUntil: row.locked_until ? new Date(row.locked_until) : null,
    lastSeenAt: row.last_seen_at || row.last_login_at || row.created_at,
    lastActivityAt: row.last_activity_at || row.last_login_at || row.created_at,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    comparePassword: async function (candidatePassword) {
      return await bcrypt.compare(candidatePassword, row.password);
    }
  };
}

const Farmer = {
  // Find a farmer by phone number
  findByPhone: async (phone) => {
    if (!phone) return null;
    const clean = String(phone).replace(/^\+91/, '').trim();
    const with91 = '+91' + clean;
    const res = await query('SELECT * FROM farmers WHERE phone = $1 OR phone = $2 OR phone = $3 LIMIT 1', [phone, clean, with91]);
    return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
  },

  // Find a farmer by UUID ID
  findById: async (id) => {
    if (!id || typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return null;
    }
    const res = await query('SELECT * FROM farmers WHERE id = $1 LIMIT 1', [id]);
    return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
  },

  // Find all verified farmers (used by AlertGuard scheduler)
  findVerified: async () => {
    const res = await query('SELECT * FROM farmers WHERE is_verified = TRUE AND is_active = TRUE');
    return res.rows.map(formatFarmer);
  },

  // Count all verified active farmers cleanly for scheduler observability
  countVerified: async (dbQuery = query) => {
    const res = await dbQuery('SELECT COUNT(*)::int AS total FROM farmers WHERE is_verified = TRUE AND is_active = TRUE');
    return parseInt(res.rows[0]?.total, 10) || 0;
  },

  // Keyset-paginated verified farmers batch query ordered by (created_at, id) so new registrations are never skipped behind an older cursor
  findVerifiedBatch: async ({ limit = 25, cursorCreatedAt = null, cursorId = null, dbQuery = query } = {}) => {
    const safeLimit = Math.max(1, Math.min(parseInt(limit, 10) || 25, 500));
    const hasCursor = Boolean(cursorCreatedAt && cursorId);
    const res = await dbQuery(`
      SELECT *,
        TO_CHAR(COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
      FROM farmers
      WHERE is_verified = TRUE
        AND is_active = TRUE
        AND (
          $1::timestamptz IS NULL
          OR $2::uuid IS NULL
          OR (COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz), id) > ($1::timestamptz, $2::uuid)
        )
      ORDER BY COALESCE(created_at, '1970-01-01T00:00:00Z'::timestamptz) ASC, id ASC
      LIMIT $3
    `, [hasCursor ? cursorCreatedAt : null, hasCursor ? cursorId : null, safeLimit]);

    return res.rows.map((row) => {
      const formatted = formatFarmer(row);
      formatted.cursorCreatedAt = row.cursor_created_at || (row.created_at ? new Date(row.created_at).toISOString() : '1970-01-01T00:00:00.000000Z');
      return formatted;
    });
  },

  // Create a new farmer record
  create: async ({ 
    name, 
    phone, 
    password, 
    city = '', 
    state = '', 
    district = '', 
    village = '', 
    postalCode = '', 
    formattedAddress = '', 
    lng = 0, 
    lat = 0, 
    accuracy = 0, 
    source = 'GPS', 
    isVerified = true,
    preferredLanguage = 'en',
    preferred_language = null
  }) => {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const longitude = parseFloat(lng) || 0;
    const latitude = parseFloat(lat) || 0;
    const locAccuracy = parseFloat(accuracy) || 0;
    const effectiveLang = resolveEffectiveLanguage(preferred_language ?? preferredLanguage);

    const res = await query(`
      INSERT INTO farmers (
        name, phone, password, city, state, district, village, postal_code, formatted_address,
        longitude, latitude, accuracy, location_source, geom, is_verified, is_active,
        preferred_language, login_count, last_seen_at, last_activity_at, last_login_at, location_updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9,
        $10, $11, $12, $13, ST_SetSRID(ST_MakePoint($10, $11), 4326), $14, TRUE,
        $15, 1, NOW(), NOW(), NOW(), NOW()
      )
      RETURNING *
    `, [
      name, phone, hashedPassword, city, state, district, village, postalCode, formattedAddress,
      longitude, latitude, locAccuracy, source, isVerified, effectiveLang
    ]);

    const createdFarmer = formatFarmer(res.rows[0]);
    if (createdFarmer) {
      await Farmer.recordLoginEvent(createdFarmer.id, 'Registration');
      await Farmer.logActivity(createdFarmer.id, 'REGISTRATION', { message: 'Account created' });
    }

    return createdFarmer;
  },

  // Update farmer location with PostGIS sync
  updateLocation: async (id, { 
    lat, 
    lng, 
    accuracy = 0, 
    state = '', 
    district = '', 
    city = '', 
    village = '', 
    postalCode = '', 
    formattedAddress = '', 
    source = 'GPS' 
  }) => {
    const latitude = parseFloat(lat);
    const longitude = parseFloat(lng);
    const locAccuracy = parseFloat(accuracy) || 0;

    const res = await query(`
      UPDATE farmers
      SET latitude = $1,
          longitude = $2,
          geom = ST_SetSRID(ST_MakePoint($2, $1), 4326),
          accuracy = $3,
          state = COALESCE(NULLIF($4, ''), state),
          district = COALESCE(NULLIF($5, ''), district),
          city = COALESCE(NULLIF($6, ''), city),
          village = COALESCE(NULLIF($7, ''), village),
          postal_code = COALESCE(NULLIF($8, ''), postal_code),
          formatted_address = COALESCE(NULLIF($9, ''), formatted_address),
          location_source = $10,
          location_updated_at = NOW(),
          last_activity_at = NOW(),
          last_seen_at = NOW(),
          updated_at = NOW()
      WHERE id = $11
      RETURNING *
    `, [
      latitude, longitude, locAccuracy, 
      state, district, city, village, postalCode, formattedAddress, 
      source, id
    ]);

    if (res.rows.length === 0) return null;

    const updated = formatFarmer(res.rows[0]);
    await Farmer.logActivity(id, 'LOCATION_UPDATE', {
      lat: latitude,
      lng: longitude,
      accuracy: locAccuracy,
      city: updated.city,
      district: updated.district,
      state: updated.state,
      source: source
    });

    return updated;
  },

  // Update alert preferences
  updateAlertPreferences: async (id, alertPreferences) => {
    const res = await query(`
      UPDATE farmers
      SET alert_preferences = $1, last_activity_at = NOW(), updated_at = NOW()
      WHERE id = $2
      RETURNING *
    `, [JSON.stringify(alertPreferences), id]);

    return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
  },

  // Update basic personal info (name / phone only; never role/id/security fields)
  updateProfileInfo: async (id, { name, phone }) => {
    const updates = [];
    const params = [];
    let idx = 1;
    if (typeof name === 'string' && name.trim()) {
      updates.push(`name = $${idx++}`);
      params.push(name.trim());
    }
    if (typeof phone === 'string' && phone.trim()) {
      updates.push(`phone = $${idx++}`);
      params.push(phone.trim());
    }
    if (updates.length === 0) return Farmer.findById(id);
    updates.push('last_activity_at = NOW()', 'updated_at = NOW()');
    params.push(id);
    const res = await query(`
      UPDATE farmers
      SET ${updates.join(', ')}
      WHERE id = $${idx}
      RETURNING *
    `, params);

    if (res.rows.length === 0) return null;
    await Farmer.logActivity(id, 'PROFILE_UPDATE', { updatedFields: [name ? 'name' : null, phone ? 'phone' : null].filter(Boolean) });
    return formatFarmer(res.rows[0]);
  },

  _hasTokenVersionColumn: async () => {
    if (Farmer._hasTokenVersionCol === true) return true;
    try {
      const res = await query(`
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'farmers'
          AND column_name = 'token_version'
        LIMIT 1
      `);
      const exists = res.rows.length > 0;
      if (exists) Farmer._hasTokenVersionCol = true;
      return exists;
    } catch (_) {
      return false;
    }
  },

  // Update password with secure bcrypt hashing and revoke all active farmer JWTs
  updatePassword: async (id, newPassword) => {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    const hasTokenVer = await Farmer._hasTokenVersionColumn();
    const res = hasTokenVer
      ? await query(`
          UPDATE farmers
          SET password = $1,
              token_version = COALESCE(token_version, 1) + 1,
              last_activity_at = NOW(),
              updated_at = NOW()
          WHERE id = $2
          RETURNING *
        `, [hashedPassword, id])
      : await query(`
          UPDATE farmers
          SET password = $1, last_activity_at = NOW(), updated_at = NOW()
          WHERE id = $2
          RETURNING *
        `, [hashedPassword, id]);

    return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
  },

  // Increment farmer token_version to immediately invalidate previously issued JWT sessions (e.g. on logout)
  incrementTokenVersion: async (id) => {
    const hasTokenVer = await Farmer._hasTokenVersionColumn();
    if (!hasTokenVer) return null;
    const res = await query(`
      UPDATE farmers
      SET token_version = COALESCE(token_version, 1) + 1,
          updated_at = NOW()
      WHERE id = $1
      RETURNING token_version
    `, [id]);
    if (res.rows.length === 0) return null;
    const ver = Number(res.rows[0].token_version);
    return Number.isFinite(ver) ? ver : null;
  },

  _getAvatarColumnSupport: async () => {
    if (Farmer._avatarColsCache) return Farmer._avatarColsCache;
    const res = await query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'farmers'
        AND column_name IN ('profile_image', 'profile_image_url', 'profile_image_backup')
    `);
    const cols = new Set(res.rows.map(r => r.column_name));
    Farmer._avatarColsCache = {
      hasProfileImage: cols.has('profile_image'),
      hasProfileImageUrl: cols.has('profile_image_url'),
      hasProfileImageBackup: cols.has('profile_image_backup')
    };
    return Farmer._avatarColsCache;
  },

  updateProfileImage: async (id, profileImage) => {
    const cols = await Farmer._getAvatarColumnSupport();
    const sets = ['profile_image = $1', 'last_activity_at = NOW()', 'updated_at = NOW()'];
    if (cols.hasProfileImageUrl) sets.push('profile_image_url = $1');
    const res = await query(`
      UPDATE farmers
      SET ${sets.join(', ')}
      WHERE id = $2
      RETURNING *
    `, [profileImage, id]);

    return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
  },

  saveAvatar: async (id, base64Data) => {
    const cols = await Farmer._getAvatarColumnSupport();
    const avatarUrl = `/api/profile/avatar/${id}`;

    if (cols.hasProfileImageBackup) {
      const sets = ['profile_image_backup = $1', 'profile_image = $2', 'last_activity_at = NOW()', 'updated_at = NOW()'];
      if (cols.hasProfileImageUrl) sets.push('profile_image_url = $2');
      const res = await query(`
        UPDATE farmers
        SET ${sets.join(', ')}
        WHERE id = $3
        RETURNING *
      `, [base64Data, avatarUrl, id]);
      return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
    }

    // Minimal schema fallback (initDb() only defines profile_image TEXT)
    const sets = ['profile_image = $1', 'last_activity_at = NOW()', 'updated_at = NOW()'];
    if (cols.hasProfileImageUrl) sets.push('profile_image_url = $1');
    const res = await query(`
      UPDATE farmers
      SET ${sets.join(', ')}
      WHERE id = $2
      RETURNING *
    `, [base64Data, id]);
    return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
  },

  getAvatarRawData: async (id) => {
    if (!id || typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return null;
    }
    const cols = await Farmer._getAvatarColumnSupport();
    const selectCols = [
      cols.hasProfileImageBackup ? 'profile_image_backup' : null,
      cols.hasProfileImage ? 'profile_image' : null
    ].filter(Boolean);
    if (selectCols.length === 0) return null;
    const res = await query(`
      SELECT ${selectCols.join(', ')}
      FROM farmers
      WHERE id = $1
    `, [id]);
    return res.rows[0] || null;
  },

  // Update last login timestamp and increment login count (resets failed login attempts)
  updateLastLogin: async (id, req = null) => {
    await query(`
      UPDATE farmers 
      SET last_login_at = NOW(), 
          last_seen_at = NOW(), 
          last_activity_at = NOW(), 
          login_count = COALESCE(login_count, 0) + 1, 
          failed_login_attempts = 0,
          locked_until = NULL,
          updated_at = NOW() 
      WHERE id = $1
    `, [id]);

    if (req) {
      const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
      const userAgent = req.headers['user-agent'] || 'Browser';
      await Farmer.recordLoginEvent(id, ip, userAgent);
      await Farmer.logActivity(id, 'LOGIN', { ip, userAgent });
    }
  },

  // Record failed login attempt and optional lockout
  recordFailedLogin: async (id, count, lockedUntil = null) => {
    await query(`
      UPDATE farmers
      SET failed_login_attempts = $1,
          locked_until = $2,
          updated_at = NOW()
      WHERE id = $3
    `, [count, lockedUntil, id]);
  },

  // Reset failed login attempts on successful login
  resetFailedLogin: async (id) => {
    await query(`
      UPDATE farmers
      SET failed_login_attempts = 0,
          locked_until = NULL,
          updated_at = NOW()
      WHERE id = $1
    `, [id]);
  },

  // Heartbeat / last seen ping
  updateHeartbeat: async (id) => {
    await query(`
      UPDATE farmers 
      SET last_seen_at = NOW(), 
          last_activity_at = NOW() 
      WHERE id = $1
    `, [id]);
  },

  // Record login event in user_login_events
  recordLoginEvent: async (farmerId, ipAddress = '127.0.0.1', userAgent = '') => {
    try {
      await query(`
        INSERT INTO user_login_events (farmer_id, ip_address, user_agent, login_at)
        VALUES ($1, $2, $3, NOW())
      `, [farmerId, ipAddress, userAgent]);
    } catch (e) {
      console.warn('⚠️ Could not record login event:', e.message);
    }
  },

  // Log user activity
  logActivity: async (farmerId, activityType, details = {}) => {
    try {
      if (!farmerId) return;
      await query(`
        INSERT INTO user_activity_logs (farmer_id, activity_type, details, created_at)
        VALUES ($1, $2, $3, NOW())
      `, [farmerId, activityType, JSON.stringify(details)]);

      await query(`
        UPDATE farmers 
        SET last_activity_at = NOW(), last_seen_at = NOW() 
        WHERE id = $1
      `, [farmerId]);
    } catch (e) {
      console.warn('⚠️ Could not log farmer activity:', e.message);
    }
  },

  // Toggle farmer active/disabled status
  toggleStatus: async (id, isActive) => {
    const res = await query(`
      UPDATE farmers 
      SET is_active = $1, updated_at = NOW() 
      WHERE id = $2 
      RETURNING *
    `, [isActive, id]);
    return res.rows.length > 0 ? formatFarmer(res.rows[0]) : null;
  },

  // Password comparison helper
  comparePassword: async (candidatePassword, hashedPassword) => {
    return await bcrypt.compare(candidatePassword, hashedPassword);
  },

  // Format helper
  formatFarmer
};

module.exports = Farmer;
