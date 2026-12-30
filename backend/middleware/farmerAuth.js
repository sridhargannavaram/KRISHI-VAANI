const jwt = require('jsonwebtoken');
const Farmer = require('../models/Farmer');

/**
 * Validate JWT tokenVersion against the database-backed farmer token_version.
 * Legacy tokens without a tokenVersion claim are tolerated only while tokenVersion === 1
 * (prior to any logout or password change); once incremented (>= 2), unversioned tokens are rejected.
 */
function isFarmerTokenVersionValid(decoded, farmer) {
  const currentVersion = Number.isFinite(Number(farmer?.tokenVersion))
    ? Number(farmer.tokenVersion)
    : 1;
  const hasClaim = decoded && decoded.tokenVersion !== undefined && decoded.tokenVersion !== null;
  if (hasClaim) {
    const tokenVer = Number(decoded.tokenVersion);
    return Number.isInteger(tokenVer) && tokenVer === currentVersion;
  }
  return currentVersion === 1;
}

/**
 * Farmer Authentication Middleware
 * Verifies JWT token, active farmer status, and current tokenVersion.
 */
async function requireFarmerAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ 
        success: false, 
        error: 'Authentication token required. Please sign in.' 
      });
    }

    const token = authHeader.split(' ')[1];
    let decoded;

    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (jwtErr) {
      if (jwtErr.name === 'TokenExpiredError') {
        return res.status(401).json({ success: false, error: 'Session expired. Please log in again.' });
      }
      return res.status(401).json({ success: false, error: 'Invalid authentication token.' });
    }

    // Role check: If admin token is passed, reject for farmer routes
    if (decoded.role === 'ADMIN') {
      return res.status(403).json({ success: false, error: 'Farmer account required.' });
    }

    const farmer = await Farmer.findById(decoded.id);
    if (!farmer) {
      return res.status(401).json({ success: false, error: 'Farmer account not found.' });
    }

    if (!farmer.isActive) {
      return res.status(403).json({ 
        success: false, 
        error: 'Account disabled. Please contact Krishi Vaani administration.' 
      });
    }

    if (!isFarmerTokenVersionValid(decoded, farmer)) {
      return res.status(401).json({
        success: false,
        error: 'Session expired or invalidated. Please log in again.'
      });
    }

    req.farmer = farmer;
    req.farmerId = farmer.id;
    next();
  } catch (err) {
    console.error('Farmer Auth Middleware Error:', err);
    res.status(500).json({ success: false, error: 'Internal server error during authorization.' });
  }
}

/**
 * Optional Farmer Auth Middleware
 * Attaches req.farmerId if a valid, non-revoked active farmer JWT is present, without throwing error if missing
 */
async function optionalFarmerAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded && decoded.id && decoded.role !== 'ADMIN') {
        const farmer = await Farmer.findById(decoded.id);
        if (farmer && farmer.isActive && isFarmerTokenVersionValid(decoded, farmer)) {
          req.farmerId = farmer.id;
        }
      }
    }
  } catch (e) {
    // Ignore invalid/expired/revoked token in optional mode
  }
  next();
}

module.exports = {
  requireFarmerAuth,
  optionalFarmerAuth,
  isFarmerTokenVersionValid
};
