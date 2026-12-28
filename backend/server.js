if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
  require('dotenv').config();
}
const express = require('express');
const https = require('https');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { initDb, pool } = require('./config/db');

// Environment startup validation
if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    console.error('❌ FATAL: JWT_SECRET environment variable is required in production.');
    process.exit(1);
  } else {
    console.warn('⚠️ WARNING: JWT_SECRET is not set in environment.');
  }
}

const app = express();
app.set('trust proxy', 1); // Trust first proxy (Vercel) - required for rate limiting
const PORT = process.env.PORT || 4000;

// Security Headers with Helmet
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://cdnjs.cloudflare.com", "https://unpkg.com", "https://cdn.jsdelivr.net", "https://www.gstatic.com"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com", "https://unpkg.com", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https:", "http:", "https://api.maptiler.com"],
      mediaSrc: ["'self'", "blob:", "data:"],
      connectSrc: ["'self'", "https:", "http:", "ws:", "wss:", "https://api.maptiler.com"],
      workerSrc: ["'self'"],
      frameSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: null
    }
  },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Ensure JWT_SECRET is strong and present in production
if (!process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32)) {
  if (process.env.NODE_ENV === 'production') {
    console.error('❌ FATAL: A strong JWT_SECRET (minimum 32 characters) is required in production.');
    process.exit(1);
  } else {
    console.warn('⚠️ WARNING: JWT_SECRET is not set or under 32 characters in development.');
  }
}

// Trust proxy (required for secure cookies & reverse proxies like Vercel)
app.set('trust proxy', 1);

// Differentiated Rate Limiters
// 1. Strict Login Limiter (10 attempts per minute)
const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many login attempts. Please wait 1 minute before trying again.'
  }
});

// 2. Strict OTP Send Limiter (5 requests per 15 minutes per IP)
const otpSendLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many OTP requests from this network. Please wait 15 minutes.'
  }
});

// 3. Strict OTP Verify Limiter (10 attempts per 15 minutes per IP)
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many verification attempts. Please wait 15 minutes.'
  }
});

// 4. Registration Limiter (10 registrations per hour per IP in production)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 10 : 200,
  skip: (req) => process.env.NODE_ENV !== 'production' && (req.ip === '127.0.0.1' || req.ip === '::1' || req.ip === '::ffff:127.0.0.1' || !req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many accounts created from this IP. Please try again later.'
  }
});

// Strict CORS configuration
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const isProduction = process.env.NODE_ENV === 'production';

  // Requests without an Origin header (e.g. server-to-server, curl, non-browser)
  if (!origin) {
    return next();
  }

  // Set Vary: Origin on all CORS responses
  res.setHeader('Vary', 'Origin');

  // Read allowed origins directly from env
  const envAllowed = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);

  if (process.env.FRONTEND_URL) {
    const fUrl = process.env.FRONTEND_URL.trim();
    if (fUrl && !envAllowed.includes(fUrl)) {
      envAllowed.push(fUrl);
    }
  }

  let isAllowed = false;

  if (isProduction) {
    // In production: block 'null', allow if origin matches same-host or is in ALLOWED_ORIGINS/FRONTEND_URL
    if (origin !== 'null') {
      try {
        const originUrl = new URL(origin);
        const reqHost = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        const isSameHost = !!(reqHost && originUrl.host.toLowerCase() === reqHost.toLowerCase());

        if (isSameHost || envAllowed.includes(origin)) {
          isAllowed = true;
        }
      } catch (e) {
        isAllowed = false;
      }
    }
  } else {
    // Non-production (development): allow localhost, 127.0.0.1, 'null', vercel previews, same-host, and env origins
    if (origin === 'null') {
      isAllowed = true;
    } else {
      try {
        const originUrl = new URL(origin);
        const reqHost = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
        const isSameHost = !!(reqHost && originUrl.host.toLowerCase() === reqHost.toLowerCase());

        const isAllowedDev = isSameHost ||
          /^http:\/\/localhost(:\d+)?$/.test(origin) ||
          /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin) ||
          /^https:\/\/.*\.vercel\.app$/.test(origin) ||
          envAllowed.includes(origin);

        if (isAllowedDev) {
          isAllowed = true;
        }
      } catch (e) {
        isAllowed = false;
      }
    }
  }

  if (!isAllowed) {
    return res.status(403).json({ success: false, error: 'CORS blocked: Origin not allowed.' });
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-cron-secret');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  return next();
});

// Request body parser with 1MB safety limits
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Apply rate limiters to authentication endpoints
app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/admin/login', loginLimiter);
app.use('/api/auth/send-otp', otpSendLimiter);
app.use('/api/auth/verify-otp', otpVerifyLimiter);
app.use('/api/auth/register', registerLimiter);

// Initialize Supabase PostgreSQL Schema & Connection (only when explicitly requested via RUN_DB_INIT=true)
if (process.env.RUN_DB_INIT === 'true') {
  initDb()
    .then(async () => {
      console.log('✅ Supabase PostgreSQL Connected & Ready');
      try {
        const { backfillMarketCoordinates } = require('./services/geocodingService');
        await backfillMarketCoordinates();
      } catch (e) {
        console.warn('Coordinates backfill note:', e.message);
      }
    })
    .catch((err) => console.error('❌ Supabase PostgreSQL Init Warning:', err.message));
}

// Dedicated Service Worker endpoint with proper headers
app.get('/firebase-messaging-sw.js', (req, res) => {
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Content-Type', 'application/javascript');
  res.sendFile(path.join(__dirname, '../frontend/firebase-messaging-sw.js'));
});

// Serve frontend static files
app.use(express.static(path.join(__dirname, '../frontend')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

app.get('/api-status', (req, res) => {
  res.json({
    status: 'online',
    database: 'Supabase PostgreSQL',
    server: 'KRISHI VAANI Backend API',
    timestamp: new Date().toISOString()
  });
});

// Routes
const authRoutes = require('./routes/auth');
const weatherRoutes = require('./routes/weather');
const aiRoutes = require('./routes/ai');
const newsRoutes = require('./routes/news');
const subsidiesRoutes = require('./routes/subsidies');
const farmerRoutes = require('./routes/farmer');
const cropAlertRoutes = require('./routes/cropAlerts');
const profileRoutes = require('./routes/profile');
const mandiRoutes = require('./routes/mandi');
const adminRoutes = require('./routes/admin');
const notificationRoutes = require('./routes/notifications');
const cronRoutes = require('./routes/cron');
const configRoutes = require('./routes/config');
const advisoryRoutes = require('./routes/advisory');
const farmAccountsRoutes = require('./routes/farmAccounts');
const cropDoctorRoutes = require('./routes/cropDoctor');

app.use('/api/auth', authRoutes);
app.use('/api/advisory', advisoryRoutes);
app.use('/api/farm-accounts', farmAccountsRoutes);
app.use('/api/weather', weatherRoutes);
app.use('/api/ai-advisory', aiRoutes);
app.use('/api/news', newsRoutes);
app.use('/api/subsidies', subsidiesRoutes);
app.use('/api/farmer', farmerRoutes);
app.use('/api/crop-alerts', cropDoctorRoutes);
app.use('/api/crop-alerts', cropAlertRoutes);
app.use('/alerts', cropAlertRoutes);
app.use('/api/alerts', cropAlertRoutes);
app.use('/api/profile', profileRoutes);
app.use('/profile', profileRoutes);
app.use('/api/farmer/profile', profileRoutes);
app.use('/api/market-prices', mandiRoutes);
app.use('/api/mandi', mandiRoutes);
app.use('/api/marketplace', mandiRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/config', configRoutes);
app.use('/api/cron', cronRoutes);
app.use('/cron', cronRoutes);

// Serve uploaded files locally if directory exists (in production/Vercel, avatars are stored as data URLs in DB and served via /api/profile/avatar/:id)
if (fs.existsSync(path.join(__dirname, 'uploads'))) {
  app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
}
// Serve frontend static files
app.use(express.static(path.join(__dirname, '../frontend')));

// Centralized error handler (formats CORS blocks and unexpected errors)
app.use((err, req, res, next) => {
  if (err.message && err.message.startsWith('CORS blocked')) {
    return res.status(403).json({ success: false, error: err.message });
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({ success: false, error: 'Internal server error' });
});

// Initialize AlertGuard & Mandi Auto-Freshness Sync (disabled on Vercel serverless)
if (!process.env.VERCEL) {
  require('./scheduler/alertGuard');
  const { ensureFreshMandiData } = require('./services/mandiSyncService');
  ensureFreshMandiData(10000).catch((err) => {
    console.warn('⚠️ Initial Mandi freshness check warning:', err.message);
  });
}

// HTTPS Setup (using self-signed certificates for development)
const httpsOptions = {
  key: fs.existsSync(path.join(__dirname, 'server.key')) ? fs.readFileSync(path.join(__dirname, 'server.key')) : '',
  cert: fs.existsSync(path.join(__dirname, 'server.cert')) ? fs.readFileSync(path.join(__dirname, 'server.cert')) : ''
};

// Only start the server locally if not running in a Serverless environment like Vercel
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  if (httpsOptions.key && httpsOptions.cert) {
    https.createServer(httpsOptions, app).listen(PORT, () => {
      console.log(`🚀 HTTPS Server running on port ${PORT}`);
    });
  } else {
    console.log('⚠️ No SSL certificates found in backend/. Running HTTP server instead.');
    app.listen(PORT, () => {
      console.log(`🚀 HTTP Server running on port ${PORT}`);
    });
  }
}

// Export the Express API for Serverless environments (like Vercel)
module.exports = app;
