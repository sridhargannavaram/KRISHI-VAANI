const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { query } = require('../config/db');
const {
  syncMandiData,
  ensureFreshMandiData,
  onSyncComplete,
  getTodayIstDate,
  getScheduledIstTimestamp,
  getNextDailyIstSchedule,
  resolveSyncTriggerSource
} = require('../services/mandiSyncService');
const { formatNaturalDistance } = require('../services/geocodingService');
const jwt = require('jsonwebtoken');
const { requireFarmerAuth, optionalFarmerAuth } = require('../middleware/farmerAuth');

// Helper to compare secrets in constant time using crypto.timingSafeEqual on SHA-256 digests
function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// Strict CRON_SECRET protection middleware using constant-time timingSafeEqual
function requireCronSecret(req, res, next) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return res.status(500).json({ success: false, error: 'CRON_SECRET is not configured on server.' });
  }

  const authHeader = req.headers['authorization'];
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const xCron = req.headers['x-cron-secret'];

  // Only Authorization Bearer header or x-cron-secret header accepted (query string ?secret= rejected)
  const candidate = bearerToken || xCron || '';

  if (candidate && safeCompare(candidate, cronSecret)) {
    return next();
  }

  return res.status(401).json({ success: false, error: 'Unauthorized: Valid CRON_SECRET required.' });
}

// Helper to mask phone numbers for unauthenticated callers (+91*****1234)
function maskPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length >= 10) {
    const last4 = digits.slice(-4);
    return `+91*****${last4}`;
  }
  const str = String(phone).trim();
  if (str.length <= 4) return '****';
  return str.replace(/(\+?\d{2,4})\d+(\d{4})$/, '$1*****$2');
}

// Protection middleware for sync endpoint: requires admin JWT or valid CRON_SECRET
function requireAdminOrCron(req, res, next) {
  const authHeader = req.headers['authorization'];
  const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret) {
    if (bearerToken && safeCompare(bearerToken, cronSecret)) {
      return next();
    }
    const xCron = req.headers['x-cron-secret'];
    if (xCron && safeCompare(xCron, cronSecret)) {
      return next();
    }
  }

  if (!bearerToken) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Admin authentication token or CRON_SECRET required.' });
  }

  try {
    const decoded = jwt.verify(bearerToken, process.env.JWT_SECRET);
    if (decoded && decoded.role === 'ADMIN') {
      req.admin = decoded;
      return next();
    }
    return res.status(403).json({ success: false, error: 'Forbidden: Admin privileges required.' });
  } catch (err) {
    return res.status(401).json({ success: false, error: 'Unauthorized: Invalid token.' });
  }
}

// In-memory cache for public market price queries with strict 5-minute TTL
const mandiCache = new Map();
const MANDI_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const PUBLIC_MARKET_PRICE_PATHS = new Set([
  '/',
  '/states', '/filters/states',
  '/districts', '/filters/districts',
  '/markets', '/filters/markets',
  '/commodities', '/filters/commodities',
  '/varieties',
  '/history',
  '/compare',
  '/state-comparison',
  '/nearby',
  '/summary'
]);

onSyncComplete(() => mandiCache.clear());

function getFromMandiCache(key) {
  const cached = mandiCache.get(key);
  if (!cached) return null;
  const ttlMs = cached.ttl || MANDI_CACHE_TTL;
  if ((Date.now() - cached.timestamp) < ttlMs) {
    return cached.data;
  }
  mandiCache.delete(key);
  return null;
}

function setInMandiCache(key, data, customTtl) {
  if (mandiCache.size > 200) {
    const oldestKey = mandiCache.keys().next().value;
    if (oldestKey) mandiCache.delete(oldestKey);
  }
  const ttlMs = Math.min(customTtl || MANDI_CACHE_TTL, MANDI_CACHE_TTL);
  mandiCache.set(key, { data, timestamp: Date.now(), ttl: ttlMs });
}

function isPublicMarketPriceRequest(req) {
  if (req.method !== 'GET') return false;
  if (!PUBLIC_MARKET_PRICE_PATHS.has(req.path)) return false;
  if (req.headers.authorization || req.headers.cookie) return false;
  return true;
}

function buildPublicMandiCacheKey(req) {
  const entries = Object.keys(req.query || {})
    .sort()
    .map((k) => `${k}=${String(req.query[k]).trim().toLowerCase()}`);
  return `pub_${req.path}?${entries.join('&')}`;
}

router.use((req, res, next) => {
  if (!isPublicMarketPriceRequest(req)) {
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Vary', 'Authorization');
    res.setHeader('X-Mandi-Cache', 'BYPASS');
    return next();
  }

  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=60');
  const cacheKey = buildPublicMandiCacheKey(req);
  const cached = getFromMandiCache(cacheKey);
  if (cached) {
    res.setHeader('X-Mandi-Cache', 'HIT');
    return res.json(cached);
  }

  const origJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 200 && res.statusCode < 300 && body && !body.error) {
      setInMandiCache(cacheKey, body, MANDI_CACHE_TTL);
      if (!res.headersSent) {
        res.setHeader('X-Mandi-Cache', 'MISS');
      }
    }
    return origJson(body);
  };
  next();
});

// -------------------------------------------------------------
// 1. GET /api/market-prices (Search, Filter, Paginate)
// -------------------------------------------------------------
router.get('/', async (req, res) => {
  try {
    const {
      state,
      district,
      market,
      commodity,
      variety,
      grade,
      date,
      search,
      sort = 'recent',
      page = 1,
      limit = 20,
      lat,
      lon
    } = req.query;

    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
    const offset = (pageNum - 1) * limitNum;

    const conditions = [];
    const params = [];
    let paramIndex = 1;

    if (state && state.trim()) {
      conditions.push(`LOWER(state) = LOWER($${paramIndex++})`);
      params.push(state.trim());
    }

    if (district && district.trim()) {
      conditions.push(`LOWER(district) = LOWER($${paramIndex++})`);
      params.push(district.trim());
    }

    if (market && market.trim()) {
      conditions.push(`LOWER(market) = LOWER($${paramIndex++})`);
      params.push(market.trim());
    }

    if (commodity && commodity.trim()) {
      conditions.push(`LOWER(commodity) = LOWER($${paramIndex++})`);
      params.push(commodity.trim());
    }

    if (variety && variety.trim()) {
      conditions.push(`LOWER(variety) = LOWER($${paramIndex++})`);
      params.push(variety.trim());
    }

    if (grade && grade.trim()) {
      conditions.push(`LOWER(grade) = LOWER($${paramIndex++})`);
      params.push(grade.trim());
    }

    if (date && date.trim()) {
      conditions.push(`arrival_date = $${paramIndex++}`);
      params.push(date.trim());
    }

    if (search && search.trim()) {
      const s = `%${search.trim().toLowerCase()}%`;
      conditions.push(`(
        LOWER(commodity) LIKE $${paramIndex} OR
        LOWER(market) LIKE $${paramIndex} OR
        LOWER(district) LIKE $${paramIndex} OR
        LOWER(state) LIKE $${paramIndex} OR
        LOWER(variety) LIKE $${paramIndex}
      )`);
      params.push(s);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Sorting
    let orderByClause = 'ORDER BY arrival_date DESC, modal_price DESC';
    if (sort === 'highest') {
      orderByClause = 'ORDER BY modal_price DESC, arrival_date DESC';
    } else if (sort === 'lowest') {
      orderByClause = 'ORDER BY modal_price ASC, arrival_date DESC';
    } else if (sort === 'commodity') {
      orderByClause = 'ORDER BY commodity ASC, modal_price DESC';
    }

    // Distance calculation if lat/lon provided
    let selectFields = `
      id, state, district, market, commodity, variety, grade,
      arrival_date, min_price, max_price, modal_price, price_unit,
      source, latitude, longitude, fetched_at, created_at
    `;

    let dataParams = [...params];
    if (lat && lon && !isNaN(parseFloat(lat)) && !isNaN(parseFloat(lon))) {
      const userLat = parseFloat(lat);
      const userLon = parseFloat(lon);
      const lonIdx = dataParams.length + 1;
      const latIdx = dataParams.length + 2;
      dataParams.push(userLon, userLat);
      selectFields += `, 
        CASE WHEN geom IS NOT NULL AND latitude != 0 AND longitude != 0
             THEN ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint($${lonIdx}, $${latIdx}), 4326)::geography)
             ELSE NULL END AS distance_meters,
        CASE WHEN geom IS NOT NULL AND latitude != 0 AND longitude != 0
             THEN ROUND((ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint($${lonIdx}, $${latIdx}), 4326)::geography) / 1000)::numeric, 2)
             ELSE NULL END AS distance_km
      `;
      if (sort === 'nearest') {
        orderByClause = 'ORDER BY distance_meters ASC NULLS LAST, modal_price DESC';
      }
    }

    const limitIdx = dataParams.length + 1;
    const offsetIdx = dataParams.length + 2;
    dataParams.push(limitNum, offset);

    // Parallelize Total Count Query and Paginated Records Query
    const countPromise = query(`SELECT COUNT(*) as total FROM market_prices ${whereClause}`, params);
    const dataPromise = query(`
      SELECT ${selectFields}
      FROM market_prices
      ${whereClause}
      ${orderByClause}
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
    `, dataParams);

    const [countRes, dataRes] = await Promise.all([countPromise, dataPromise]);
    const totalRecords = parseInt(countRes.rows[0]?.total) || 0;

    // Format arrival_date and natural distance
    const records = dataRes.rows.map(r => {
      const dKm = r.distance_km != null ? parseFloat(r.distance_km) : null;
      const dMeters = r.distance_meters != null ? parseFloat(r.distance_meters) : null;
      return {
        ...r,
        arrival_date: r.arrival_date ? (typeof r.arrival_date === 'string' ? r.arrival_date.split('T')[0] : (r.arrival_date instanceof Date ? `${r.arrival_date.getFullYear()}-${String(r.arrival_date.getMonth() + 1).padStart(2, '0')}-${String(r.arrival_date.getDate()).padStart(2, '0')}` : String(r.arrival_date).split('T')[0])) : '',
        min_price: parseFloat(r.min_price) || 0,
        max_price: parseFloat(r.max_price) || 0,
        modal_price: parseFloat(r.modal_price) || 0,
        distance_km: dKm,
        distance_meters: dMeters,
        formatted_distance: (dKm != null && dMeters != null) ? formatNaturalDistance(dKm, dMeters) : null
      };
    });

    // Get latest price arrival date + latest successful sync completion timestamp (never fabricate from arrival_date)
    const [latestRes, successSyncRes] = await Promise.all([
      query('SELECT MAX(fetched_at) as last_fetched, MAX(arrival_date)::text as latest_date FROM market_prices'),
      query("SELECT completed_at FROM market_sync_logs WHERE status = 'SUCCESS' ORDER BY completed_at DESC LIMIT 1").catch(() => ({ rows: [] }))
    ]);
    const rawLatestDate = latestRes.rows[0]?.latest_date;
    const formattedLatestDate = rawLatestDate ? String(rawLatestDate).split('T')[0] : null;
    const lastSuccessfulSync = successSyncRes.rows?.[0]?.completed_at || null;

    if (!process.env.VERCEL && (!rawLatestDate || formattedLatestDate < getTodayIstDate())) {
      void ensureFreshMandiData(10000).catch(() => {});
    }

    res.json({
      success: true,
      total: totalRecords,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(totalRecords / limitNum),
      lastUpdated: lastSuccessfulSync || latestRes.rows[0]?.last_fetched || null,
      lastSuccessfulSync,
      latestDate: formattedLatestDate || '',
      records
    });
  } catch (error) {
    console.error('Market Prices API Error:', error.message);
    res.status(500).json({ error: 'Failed to retrieve market prices.' });
  }
});

// -------------------------------------------------------------
// 2. GET /api/market-prices/states & /api/market-prices/filters/states
// -------------------------------------------------------------
const getStatesHandler = async (req, res) => {
  try {
    const cacheKey = 'filter_states';
    const cached = getFromMandiCache(cacheKey);
    if (cached) return res.json(cached);

    const data = await query(`
      SELECT state, COUNT(DISTINCT market) as market_count, COUNT(*) as record_count
      FROM market_prices
      GROUP BY state
      ORDER BY state ASC
    `);
    const result = { states: data.rows };
    setInMandiCache(cacheKey, result, 30 * 60 * 1000); // 30 mins
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch states.' });
  }
};
router.get('/states', getStatesHandler);
router.get('/filters/states', getStatesHandler);

// -------------------------------------------------------------
// 3. GET /api/market-prices/districts & /api/market-prices/filters/districts
// -------------------------------------------------------------
const getDistrictsHandler = async (req, res) => {
  try {
    const { state } = req.query;
    const cacheKey = `filter_districts_${(state || '').toLowerCase()}`;
    const cached = getFromMandiCache(cacheKey);
    if (cached) return res.json(cached);

    let sql = 'SELECT district, state, COUNT(DISTINCT market) as market_count FROM market_prices ';
    const params = [];
    if (state) {
      sql += 'WHERE LOWER(state) = LOWER($1) ';
      params.push(state.trim());
    }
    sql += 'GROUP BY district, state ORDER BY district ASC';

    const data = await query(sql, params);
    const result = { districts: data.rows };
    setInMandiCache(cacheKey, result, 30 * 60 * 1000);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch districts.' });
  }
};
router.get('/districts', getDistrictsHandler);
router.get('/filters/districts', getDistrictsHandler);

// -------------------------------------------------------------
// 4. GET /api/market-prices/markets & /api/market-prices/filters/markets
// -------------------------------------------------------------
const getMarketsHandler = async (req, res) => {
  try {
    const { state, district } = req.query;
    const cacheKey = `filter_markets_${(state || '').toLowerCase()}_${(district || '').toLowerCase()}`;
    const cached = getFromMandiCache(cacheKey);
    if (cached) return res.json(cached);

    const conditions = [];
    const params = [];
    let p = 1;

    if (state) {
      conditions.push(`LOWER(state) = LOWER($${p++})`);
      params.push(state.trim());
    }
    if (district) {
      conditions.push(`LOWER(district) = LOWER($${p++})`);
      params.push(district.trim());
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT market, district, state, COUNT(DISTINCT commodity) as commodity_count
      FROM market_prices
      ${where}
      GROUP BY market, district, state
      ORDER BY market ASC
    `;

    const data = await query(sql, params);
    const result = { markets: data.rows };
    setInMandiCache(cacheKey, result, MANDI_CACHE_TTL);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch markets.' });
  }
};
router.get('/markets', getMarketsHandler);
router.get('/filters/markets', getMarketsHandler);

// -------------------------------------------------------------
// 5. GET /api/market-prices/commodities & /api/market-prices/filters/commodities
// -------------------------------------------------------------
const getCommoditiesHandler = async (req, res) => {
  try {
    const { state, district } = req.query;
    const cacheKey = `filter_commodities_${(state || '').toLowerCase()}_${(district || '').toLowerCase()}`;
    const cached = getFromMandiCache(cacheKey);
    if (cached) return res.json(cached);

    const conditions = [];
    const params = [];
    let p = 1;

    if (state) {
      conditions.push(`LOWER(state) = LOWER($${p++})`);
      params.push(state.trim());
    }
    if (district) {
      conditions.push(`LOWER(district) = LOWER($${p++})`);
      params.push(district.trim());
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT 
        commodity,
        COUNT(*) as record_count,
        ROUND(AVG(modal_price)::numeric, 0) as avg_modal_price,
        MIN(min_price) as min_price,
        MAX(max_price) as max_price
      FROM market_prices
      ${where}
      GROUP BY commodity
      ORDER BY record_count DESC, commodity ASC
    `;
    const data = await query(sql, params);
    const result = { commodities: data.rows };
    setInMandiCache(cacheKey, result, MANDI_CACHE_TTL);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch commodities.' });
  }
};
router.get('/commodities', getCommoditiesHandler);
router.get('/filters/commodities', getCommoditiesHandler);

// -------------------------------------------------------------
// 6. GET /api/market-prices/varieties?commodity=...
// -------------------------------------------------------------
router.get('/varieties', async (req, res) => {
  try {
    const { commodity } = req.query;
    let sql = 'SELECT DISTINCT variety FROM market_prices ';
    const params = [];
    if (commodity) {
      sql += 'WHERE LOWER(commodity) = LOWER($1) ';
      params.push(commodity.trim());
    }
    sql += 'ORDER BY variety ASC';

    const data = await query(sql, params);
    res.json({ varieties: data.rows.map(r => r.variety) });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch varieties.' });
  }
});

// -------------------------------------------------------------
// 7. GET /api/market-prices/history (Price Trend)
// -------------------------------------------------------------
router.get('/history', async (req, res) => {
  try {
    const { commodity, market, state, days = 30 } = req.query;
    if (!commodity) return res.status(400).json({ error: 'Commodity is required for price history.' });

    const conditions = ['LOWER(commodity) = LOWER($1)'];
    const params = [commodity.trim()];
    let p = 2;

    if (market) {
      conditions.push(`LOWER(market) = LOWER($${p++})`);
      params.push(market.trim());
    }
    if (state) {
      conditions.push(`LOWER(state) = LOWER($${p++})`);
      params.push(state.trim());
    }

    const daysNum = Math.min(365, parseInt(days, 10) || 30);
    conditions.push(`arrival_date >= CURRENT_DATE - ($${p++} * INTERVAL '1 day')`);
    params.push(daysNum);

    const sql = `
      SELECT 
        arrival_date,
        ROUND(AVG(modal_price)::numeric, 0) as modal_price,
        ROUND(AVG(min_price)::numeric, 0) as min_price,
        ROUND(AVG(max_price)::numeric, 0) as max_price
      FROM market_prices
      WHERE ${conditions.join(' AND ')}
      GROUP BY arrival_date
      ORDER BY arrival_date ASC
    `;

    const data = await query(sql, params);
    res.json({
      commodity,
      market: market || 'All Regional Markets',
      history: data.rows.map(r => ({
        date: r.arrival_date ? new Date(r.arrival_date).toISOString().split('T')[0] : '',
        modal_price: parseFloat(r.modal_price) || 0,
        min_price: parseFloat(r.min_price) || 0,
        max_price: parseFloat(r.max_price) || 0
      }))
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch price history.' });
  }
});

// -------------------------------------------------------------
// 8. GET /api/market-prices/compare (Compare Prices Across Markets)
// -------------------------------------------------------------
router.get('/compare', async (req, res) => {
  try {
    const { commodity, state, district } = req.query;
    if (!commodity) return res.status(400).json({ error: 'Commodity is required for comparison.' });

    const conditions = ['LOWER(commodity) = LOWER($1)'];
    const params = [commodity.trim()];
    let p = 2;

    if (state) {
      conditions.push(`LOWER(state) = LOWER($${p++})`);
      params.push(state.trim());
    }
    if (district) {
      conditions.push(`LOWER(district) = LOWER($${p++})`);
      params.push(district.trim());
    }

    const sql = `
      SELECT DISTINCT ON (market, district)
        market, district, state, commodity, variety, modal_price, min_price, max_price, arrival_date, latitude, longitude, price_unit
      FROM market_prices
      WHERE ${conditions.join(' AND ')}
      ORDER BY market, district, arrival_date DESC
    `;

    const data = await query(sql, params);
    res.json({
      commodity,
      markets: data.rows.map(r => ({
        market: r.market,
        district: r.district,
        state: r.state,
        commodity: r.commodity || commodity,
        variety: r.variety || 'Standard / FAQ',
        modal_price: parseFloat(r.modal_price) || 0,
        min_price: parseFloat(r.min_price) || 0,
        max_price: parseFloat(r.max_price) || 0,
        price_unit: r.price_unit || 'Rs/Quintal',
        arrival_date: r.arrival_date ? new Date(r.arrival_date).toISOString().split('T')[0] : '',
        latitude: parseFloat(r.latitude) || null,
        longitude: parseFloat(r.longitude) || null
      }))
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to compare markets.' });
  }
});

// -------------------------------------------------------------
// 8b. GET /api/market-prices/state-comparison (State-Wise Crop Price Aggregation)
// -------------------------------------------------------------
router.get('/state-comparison', async (req, res) => {
  try {
    const { commodity, district, state } = req.query;
    if (!commodity || !commodity.trim()) {
      return res.status(400).json({ error: 'Commodity is required for state comparison.' });
    }

    const cleanCommodity = commodity.trim();
    const cleanDistrict = district ? district.trim() : '';
    const cleanState = state ? state.trim() : '';

    const cacheKey = `state_comp_${cleanCommodity.toLowerCase()}_${cleanDistrict.toLowerCase()}_${cleanState.toLowerCase()}`;
    const cached = getFromMandiCache(cacheKey);
    if (cached) return res.json(cached);

    const conditions = ['LOWER(commodity) = LOWER($1)', 'modal_price > 0'];
    const params = [cleanCommodity];
    let p = 2;

    if (cleanDistrict) {
      conditions.push(`LOWER(district) = LOWER($${p++})`);
      params.push(cleanDistrict);
    }
    if (cleanState) {
      conditions.push(`LOWER(state) = LOWER($${p++})`);
      params.push(cleanState);
    }

    const sql = `
      WITH latest_market_prices AS (
        SELECT DISTINCT ON (state, market)
          state, market, district, commodity, variety, modal_price, min_price, max_price, arrival_date, price_unit
        FROM market_prices
        WHERE ${conditions.join(' AND ')}
        ORDER BY state, market, arrival_date DESC
      )
      SELECT 
        state,
        COUNT(DISTINCT market)::int AS markets_count,
        ROUND(AVG(modal_price)::numeric, 0)::int AS modal_price,
        ROUND(MIN(min_price)::numeric, 0)::int AS min_price,
        ROUND(MAX(max_price)::numeric, 0)::int AS max_price,
        MIN(arrival_date) AS earliest_arrival_date,
        MAX(arrival_date) AS latest_arrival_date,
        MAX(price_unit) AS price_unit
      FROM latest_market_prices
      GROUP BY state
      ORDER BY modal_price DESC;
    `;

    const data = await query(sql, params);

    const statesList = data.rows.map(r => ({
      state: r.state,
      modal_price: parseInt(r.modal_price, 10) || 0,
      min_price: parseInt(r.min_price, 10) || 0,
      max_price: parseInt(r.max_price, 10) || 0,
      markets_count: parseInt(r.markets_count, 10) || 0,
      earliest_arrival_date: r.earliest_arrival_date ? new Date(r.earliest_arrival_date).toISOString().split('T')[0] : '',
      latest_arrival_date: r.latest_arrival_date ? new Date(r.latest_arrival_date).toISOString().split('T')[0] : '',
      price_unit: r.price_unit || 'Rs/Quintal'
    }));

    let minDate = '';
    let maxDate = '';
    if (statesList.length > 0) {
      const allDates = statesList.flatMap(s => [s.earliest_arrival_date, s.latest_arrival_date]).filter(Boolean).sort();
      if (allDates.length > 0) {
        minDate = allDates[0];
        maxDate = allDates[allDates.length - 1];
      }
    }

    const result = {
      commodity: cleanCommodity,
      isDistrictFiltered: !!cleanDistrict,
      isStateFiltered: !!cleanState,
      district: cleanDistrict,
      state: cleanState,
      totalStates: statesList.length,
      minDate,
      maxDate,
      states: statesList
    };

    setInMandiCache(cacheKey, result, MANDI_CACHE_TTL);
    res.json(result);
  } catch (error) {
    console.error('State comparison query error:', error.message);
    res.status(500).json({ error: 'Failed to retrieve state-wise price comparison.' });
  }
});

// -------------------------------------------------------------
// 9. GET /api/market-prices/nearby (PostGIS Spatial Nearby Markets)
// -------------------------------------------------------------
router.get('/nearby', async (req, res) => {
  try {
    const { lat, lon, radius_km = 300, commodity } = req.query;
    if (!lat || !lon || isNaN(parseFloat(lat)) || isNaN(parseFloat(lon))) {
      return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    // Reject 0, 0 as invalid coordinates
    if (latitude === 0 && longitude === 0) {
      return res.status(400).json({ error: 'Invalid location coordinates (0, 0).' });
    }

    const radiusMeters = (parseFloat(radius_km) || 300) * 1000;
    const cacheKey = `nearby_${latitude.toFixed(2)}_${longitude.toFixed(2)}_${(commodity || '').toLowerCase()}_${radius_km}`;
    const cached = getFromMandiCache(cacheKey);
    if (cached) return res.json(cached);

    let commodityFilter = '';
    const params = [longitude, latitude, radiusMeters];
    if (commodity && commodity.trim()) {
      commodityFilter = 'AND LOWER(commodity) = LOWER($4)';
      params.push(commodity.trim());
    }

    const sql = `
      SELECT 
        id, state, district, market, commodity, variety, grade,
        arrival_date, min_price, max_price, modal_price, price_unit,
        latitude, longitude,
        ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) as distance_meters,
        ROUND((ST_Distance(geom::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) / 1000)::numeric, 2) as distance_km
      FROM market_prices
      WHERE geom IS NOT NULL 
        AND latitude != 0 AND longitude != 0
        AND ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
        ${commodityFilter}
      ORDER BY distance_meters ASC, arrival_date DESC
      LIMIT 30
    `;

    const data = await query(sql, params);
    const result = {
      location: { lat: latitude, lon: longitude },
      radius_km: parseFloat(radius_km) || 300,
      count: data.rows.length,
      markets: data.rows.map(r => {
        const dKm = parseFloat(r.distance_km) || 0;
        const dMeters = parseFloat(r.distance_meters) || 0;
        return {
          ...r,
          arrival_date: r.arrival_date ? new Date(r.arrival_date).toISOString().split('T')[0] : '',
          min_price: parseFloat(r.min_price) || 0,
          max_price: parseFloat(r.max_price) || 0,
          modal_price: parseFloat(r.modal_price) || 0,
          distance_km: dKm,
          distance_meters: dMeters,
          formatted_distance: formatNaturalDistance(dKm, dMeters)
        };
      })
    };
    setInMandiCache(cacheKey, result, MANDI_CACHE_TTL); // 5 mins
    res.json(result);
  } catch (error) {
    console.error('Nearby Mandi API Error:', error.message);
    res.status(500).json({ error: 'Failed to retrieve nearby markets.' });
  }
});

// -------------------------------------------------------------
// 10. POST /api/market-prices/sync (Trigger Live Sync)
// -------------------------------------------------------------
router.post('/sync', requireAdminOrCron, async (req, res) => {
  try {
    const rawLimit = Number.parseInt(req.body?.limit, 10);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 15000) : 5000;
    const dryRun = Boolean(req.body?.dryRun);
    const isTest = Boolean(req.body?.isTest);
    const result = await syncMandiData({
      maxRecords: limit,
      triggerSource: req.admin ? 'manual-admin' : 'manual-cron-secret',
      dryRun,
      isTest
    });
    if (result?.blocked) return res.status(403).json(result);
    if (result?.duplicatePrevented) return res.status(409).json(result);
    res.status(result?.success ? 200 : 502).json(result);
  } catch (error) {
    console.error('Mandi Sync Error:', error);
    res.status(500).json({ success: false, error: 'Failed to trigger mandi sync.' });
  }
});

// -------------------------------------------------------------
// 10b. GET /api/market-prices/sync-cron (Vercel Cron & Scheduled Sync)
// Protected strictly by CRON_SECRET (timingSafeEqual)
// Time budget: Under 50 seconds (48s timeout, 40s soft pagination stop)
// Returns 502 Bad Gateway when sync fails or times out (never 200)
// -------------------------------------------------------------
router.get('/sync-cron', requireCronSecret, async (req, res) => {
  const startTime = Date.now();
  const TIME_BUDGET_MS = 48000;
  const SOFT_DEADLINE_MS = 40000;
  const scheduledAt = getScheduledIstTimestamp(new Date(startTime));
  const triggerSource = resolveSyncTriggerSource(req);

  const limitParam = parseInt(req.query.limit, 10);
  const limit = (!isNaN(limitParam) && limitParam > 0) ? Math.min(limitParam, 5000) : 2500;
  const offsetParam = parseInt(req.query.offset, 10);
  const explicitOffset = (!isNaN(offsetParam) && offsetParam >= 0) ? offsetParam : undefined;
  const allowResume = req.query.resume !== 'false';

  let timeoutHandle;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new Error(`Mandi sync exceeded time budget of ${TIME_BUDGET_MS / 1000}s`));
    }, TIME_BUDGET_MS);
    if (timeoutHandle.unref) timeoutHandle.unref();
  });

  try {
    const syncPromise = syncMandiData({
      maxRecords: limit,
      offset: explicitOffset,
      resume: allowResume,
      triggerSource,
      scheduledAt,
      softDeadlineMs: SOFT_DEADLINE_MS
    }).finally(() => {
      clearTimeout(timeoutHandle);
    });

    const result = await Promise.race([syncPromise, timeoutPromise]);

    if (result?.duplicatePrevented) {
      return res.status(200).json({
        success: true,
        skipped: true,
        duplicatePrevented: true,
        message: 'Mandi synchronization already in progress; skipped duplicate run.',
        triggerSource: result.triggerSource,
        scheduledAt: result.scheduledAt,
        nextScheduledAt: result.nextScheduledAt,
        durationMs: Date.now() - startTime
      });
    }

    if (!result || !result.success) {
      console.error('❌ Mandi cron sync failed:', result?.error);
      return res.status(502).json({
        success: false,
        error: result?.error || 'Mandi data synchronization failed',
        triggerSource: result?.triggerSource || triggerSource,
        scheduledAt: result?.scheduledAt || scheduledAt,
        executedAt: result?.executedAt || new Date().toISOString(),
        nextScheduledAt: result?.nextScheduledAt || getNextDailyIstSchedule(),
        apiStatusCode: result?.apiStatusCode || null,
        dbStatus: result?.dbStatus || 'FAILED',
        recordsReceived: result?.received || 0,
        recordsInserted: result?.inserted || 0,
        recordsUpdated: result?.updated || 0,
        recordsFailed: result?.failed || 0,
        recordsSkipped: result?.skippedInvalid || 0,
        startOffset: result?.startOffset || 0,
        nextOffset: result?.nextOffset || 0,
        retryCount: result?.retryCount || 0,
        durationMs: Date.now() - startTime
      });
    }

    let newestArrivalDate = null;
    try {
      const dateRes = await query('SELECT MAX(arrival_date)::text as max_date FROM market_prices');
      if (dateRes.rows[0]?.max_date) {
        newestArrivalDate = String(dateRes.rows[0].max_date).split('T')[0];
      }
    } catch (e) {
      console.warn('Could not query newest arrival_date:', e.message);
    }

    return res.status(200).json({
      success: true,
      message: result.stoppedAtSoftDeadline
        ? 'Mandi partial sync saved cleanly before deadline; next run will resume'
        : 'Mandi data synchronized successfully',
      limit,
      triggerSource: result.triggerSource,
      scheduledAt: result.scheduledAt,
      executedAt: result.executedAt,
      nextScheduledAt: result.nextScheduledAt,
      apiStatusCode: result.apiStatusCode,
      dbStatus: result.dbStatus,
      recordsReceived: result.received,
      recordsInserted: result.inserted,
      recordsUpdated: result.updated,
      recordsInsertedOrUpdated: result.processed,
      recordsFailed: result.failed,
      recordsSkipped: result.skippedInvalid || 0,
      skippedInvalid: result.skippedInvalid || 0,
      startOffset: result.startOffset || 0,
      nextOffset: result.nextOffset || 0,
      resumedFromOffset: result.resumedFromOffset || 0,
      stoppedAtSoftDeadline: Boolean(result.stoppedAtSoftDeadline),
      retryCount: result.retryCount || 0,
      newestArrivalDate,
      durationMs: Date.now() - startTime
    });
  } catch (error) {
    clearTimeout(timeoutHandle);
    console.error('❌ Mandi sync-cron exception:', error.message);
    return res.status(502).json({
      success: false,
      error: error.message || 'Mandi data synchronization failed',
      triggerSource,
      scheduledAt,
      nextScheduledAt: getNextDailyIstSchedule(),
      durationMs: Date.now() - startTime
    });
  }
});

// -------------------------------------------------------------
// 11. GET /api/market-prices/summary
// -------------------------------------------------------------
router.get('/summary', async (req, res) => {
  try {
    const counts = await query(`
      SELECT 
        COUNT(*) as total_records,
        COUNT(DISTINCT state) as states_count,
        COUNT(DISTINCT district) as districts_count,
        COUNT(DISTINCT market) as markets_count,
        COUNT(DISTINCT commodity) as commodities_count,
        MAX(arrival_date)::text as latest_arrival_date,
        MAX(fetched_at) as last_sync
      FROM market_prices
    `);

    let lastSuccessfulSync = null;
    let latestRun = null;
    try {
      const [syncRes, latestRunRes] = await Promise.all([
        query(`
          SELECT completed_at
          FROM market_sync_logs
          WHERE status = 'SUCCESS'
          ORDER BY completed_at DESC
          LIMIT 1
        `),
        query(`
          SELECT id, started_at, completed_at, status, records_received, records_inserted, records_updated, records_failed, error_message
          FROM market_sync_logs
          ORDER BY started_at DESC
          LIMIT 1
        `)
      ]);
      if (syncRes.rows[0]?.completed_at) {
        lastSuccessfulSync = syncRes.rows[0].completed_at;
      }
      latestRun = latestRunRes.rows[0] || null;
    } catch (e) {
      // Non-fatal if sync logs query fails
    }

    const rawArrival = counts.rows[0]?.latest_arrival_date;
    const formattedArrival = rawArrival ? String(rawArrival).split('T')[0] : '';

    let latestDateMarketsCount = 0;
    let latestDateRecordsCount = 0;
    if (formattedArrival) {
      const todayRes = await query(`
        SELECT COUNT(DISTINCT market) as today_markets, COUNT(*) as today_records
        FROM market_prices
        WHERE arrival_date = $1
      `, [formattedArrival]).catch(() => null);
      latestDateMarketsCount = parseInt(todayRes?.rows[0]?.today_markets, 10) || 0;
      latestDateRecordsCount = parseInt(todayRes?.rows[0]?.today_records, 10) || 0;
    }

    if (!process.env.VERCEL && (!formattedArrival || formattedArrival < getTodayIstDate())) {
      void ensureFreshMandiData(10000).catch(() => {});
    }

    res.json({
      summary: {
        totalRecords: parseInt(counts.rows[0].total_records) || 0,
        statesCount: parseInt(counts.rows[0].states_count) || 0,
        districtsCount: parseInt(counts.rows[0].districts_count) || 0,
        marketsCount: parseInt(counts.rows[0].markets_count) || 0,
        latestDateMarketsCount,
        latestDateRecordsCount,
        commoditiesCount: parseInt(counts.rows[0].commodities_count) || 0,
        latestArrivalDate: formattedArrival,
        lastSync: lastSuccessfulSync || counts.rows[0].last_sync || null,
        lastSuccessfulSync: lastSuccessfulSync,
        lastRunStatus: latestRun?.status || null,
        lastRunAt: latestRun?.started_at || null,
        lastRunError: latestRun?.status === 'FAILED' ? latestRun?.error_message : null,
        scheduledDailyIst: '06:00 AM IST',
        nextScheduledSync: getNextDailyIstSchedule(),
        timezone: 'Asia/Kolkata'
      }
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get market summary.' });
  }
});

// -------------------------------------------------------------
// 11b. GET /api/market-prices/sync-status (Admin-only Data Updates & Sync Logs)
// -------------------------------------------------------------
router.get('/sync-status', requireAdminOrCron, async (req, res) => {
  try {
    const logsRes = await query(`
      SELECT *
      FROM market_sync_logs
      ORDER BY started_at DESC
      LIMIT 15
    `);
    const [dateRes, lastSuccessRes] = await Promise.all([
      query('SELECT MAX(arrival_date)::text as latest_arrival_date FROM market_prices'),
      query("SELECT completed_at FROM market_sync_logs WHERE status = 'SUCCESS' ORDER BY completed_at DESC LIMIT 1")
    ]);
    const latestArrivalDate = dateRes.rows[0]?.latest_arrival_date || null;
    const lastSuccessfulSync = lastSuccessRes.rows[0]?.completed_at || null;

    res.json({
      success: true,
      latestArrivalDate,
      lastSuccessfulSync,
      scheduledDailyIst: '06:00 AM IST',
      nextScheduledSync: getNextDailyIstSchedule(),
      timezone: 'Asia/Kolkata',
      recentLogs: logsRes.rows
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to get sync status.' });
  }
});

// -------------------------------------------------------------
// 12. GET /api/marketplace/listings (Farmer Community Listings)
// -------------------------------------------------------------
router.get('/listings', optionalFarmerAuth, async (req, res) => {
  try {
    const { type, commodity, state, page = 1, limit = 20 } = req.query;
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit) || 20));
    const offset = (pageNum - 1) * limitNum;

    const conditions = ["status = 'ACTIVE'"];
    const params = [];
    let p = 1;

    if (type && (type === 'SELL' || type === 'BUY')) {
      conditions.push(`type = $${p++}`);
      params.push(type);
    }
    if (commodity && commodity.trim()) {
      conditions.push(`LOWER(commodity) = LOWER($${p++})`);
      params.push(commodity.trim());
    }
    if (state && state.trim()) {
      conditions.push(`LOWER(state) = LOWER($${p++})`);
      params.push(state.trim());
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await query(`SELECT COUNT(*) as total FROM marketplace_listings ${where}`, params);
    const total = parseInt(countRes.rows[0].total) || 0;

    const sql = `
      SELECT 
        l.id, l.farmer_id, l.type, l.commodity, l.variety,
        l.quantity_qtl, l.price_per_qtl, l.description,
        l.contact_phone, l.city, l.state, l.created_at,
        f.name as farmer_name
      FROM marketplace_listings l
      LEFT JOIN farmers f ON l.farmer_id = f.id
      ${where}
      ORDER BY l.created_at DESC
      LIMIT $${p++} OFFSET $${p++}
    `;

    const data = await query(sql, [...params, limitNum, offset]);

    // Mask phone numbers for unauthenticated callers
    const listings = data.rows.map(row => {
      if (!req.farmerId) {
        return {
          ...row,
          contact_phone: maskPhone(row.contact_phone)
        };
      }
      return row;
    });

    res.json({
      success: true,
      total,
      page: pageNum,
      limit: limitNum,
      listings
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to retrieve marketplace listings.' });
  }
});

// -------------------------------------------------------------
// 13. POST /api/marketplace/listings (Create Listing)
// -------------------------------------------------------------
router.post('/listings', requireFarmerAuth, async (req, res) => {
  try {
    const {
      type = 'SELL',
      commodity,
      variety = 'Standard',
      quantityQtl,
      pricePerQtl,
      description = '',
      contactPhone,
      city,
      state
    } = req.body;

    const farmerId = req.farmerId;

    if (!commodity || !quantityQtl || !pricePerQtl) {
      return res.status(400).json({ error: 'Missing required listing fields: commodity, quantityQtl, and pricePerQtl are required.' });
    }

    const cleanCommodity = String(commodity).trim().slice(0, 100);
    const cleanVariety = String(variety || 'Standard').trim().slice(0, 100);
    const numQuantity = parseFloat(quantityQtl);
    const numPrice = parseFloat(pricePerQtl);
    const cleanDescription = String(description || '').trim().slice(0, 500);
    const rawPhone = String(contactPhone || req.farmer?.phone || '').trim().slice(0, 20);
    const cleanCity = String(city || req.farmer?.city || 'Bengaluru').trim().slice(0, 100);
    const cleanState = String(state || req.farmer?.state || 'Karnataka').trim().slice(0, 100);

    if (isNaN(numQuantity) || numQuantity <= 0 || numQuantity > 100000) {
      return res.status(400).json({ error: 'Quantity must be a positive number up to 100,000 quintals.' });
    }

    if (isNaN(numPrice) || numPrice <= 0 || numPrice > 1000000) {
      return res.status(400).json({ error: 'Price must be a positive number up to 1,000,000 per quintal.' });
    }

    if (!rawPhone) {
      return res.status(400).json({ error: 'Valid contact phone number is required.' });
    }

    const listingType = String(type).toUpperCase() === 'BUY' ? 'BUY' : 'SELL';

    const insertRes = await query(`
      INSERT INTO marketplace_listings (
        farmer_id, type, commodity, variety, quantity_qtl,
        price_per_qtl, description, contact_phone, city, state
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10
      )
      RETURNING *
    `, [
      farmerId,
      listingType,
      cleanCommodity,
      cleanVariety,
      numQuantity,
      numPrice,
      cleanDescription,
      rawPhone,
      cleanCity,
      cleanState
    ]);

    res.status(201).json({
      success: true,
      message: 'Marketplace listing published successfully!',
      listing: insertRes.rows[0]
    });
  } catch (error) {
    console.error('Create Listing Error:', error.message);
    res.status(500).json({ error: 'Failed to create marketplace listing.' });
  }
});

module.exports = router;
