if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}
const axios = require('axios');
const cron = require('node-cron');
const { query } = require('../config/db');

const RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';
const DATA_GOV_URL = `https://api.data.gov.in/resource/${RESOURCE_ID}`;

const { resolveMarketCoordinates } = require('./geocodingService');

// Normalize dates: converts DD/MM/YYYY or timestamp to YYYY-MM-DD
function parseArrivalDate(dateStr) {
  if (!dateStr) return new Date().toISOString().split('T')[0];
  
  if (dateStr.includes('/')) {
    const parts = dateStr.split('/');
    if (parts.length === 3) {
      const day = parts[0].padStart(2, '0');
      const month = parts[1].padStart(2, '0');
      let year = parts[2];
      if (year.length === 2) year = '20' + year;
      return `${year}-${month}-${day}`;
    }
  }
  
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  
  return new Date().toISOString().split('T')[0];
}

// In-memory mutex and freshness check guards
let isSyncInProgress = false;
let lastAutoCheckAt = 0;
let lastKnownFreshDate = null;
const AUTO_CHECK_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour
const syncCompleteListeners = new Set();

function getTodayIstDate() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function onSyncComplete(listener) {
  if (typeof listener === 'function') {
    syncCompleteListeners.add(listener);
  }
}

// Bounded exponential backoff retry helper for transient network & HTTP 5xx errors
async function fetchWithRetry(url, options = {}, maxRetries = 3) {
  let attempt = 0;
  let lastError;

  while (attempt < maxRetries) {
    attempt++;
    try {
      const response = await axios.get(url, { ...options, timeout: 20000 });
      // Detect Data.gov.in JSON-embedded errors returned with HTTP 200
      if (response.data && response.data.status === 'error') {
        const msg = typeof response.data.message === 'string' ? response.data.message : 'Unknown provider error';
        throw new Error(`Data.gov.in returned error status: ${msg.slice(0, 200)}`);
      }
      return response;
    } catch (err) {
      lastError = err;
      const status = err.response?.status;
      const isTransient = !status || (status >= 500 && status <= 599) || 
                          err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || 
                          err.code === 'ECONNRESET' || err.code === 'ECONNREFUSED';

      // Do not retry client/auth errors (400, 401, 403, 404)
      if (!isTransient || attempt >= maxRetries) {
        break;
      }

      const backoffMs = Math.min(8000, Math.pow(2, attempt) * 1000 + Math.floor(Math.random() * 500));
      console.warn(`⚠️ Mandi Sync API attempt ${attempt} failed (${err.code || err.message}). Retrying in ${backoffMs}ms...`);
      await new Promise(r => setTimeout(r, backoffMs));
    }
  }

  throw lastError;
}

/**
 * Synchronize mandi prices from data.gov.in using bounded pagination.
 * @param {number|Object} options - Total limit (as number) or options object { maxRecords, pageSize, maxPages }
 */
async function syncMandiData(options = 10000) {
  if (isSyncInProgress) {
    console.warn('⚠️ Mandi synchronization is already in progress. Skipping overlapping run.');
    return { success: false, error: 'Synchronization already in progress.' };
  }

  let maxRecords = 10000;
  let pageSize = 500;
  let maxPages = 20;

  if (typeof options === 'number') {
    maxRecords = Math.max(1, Math.min(options, 15000));
    pageSize = Math.min(500, maxRecords);
    maxPages = Math.ceil(maxRecords / pageSize);
  } else if (typeof options === 'object' && options !== null) {
    maxRecords = Math.max(1, Math.min(options.maxRecords || 10000, 15000));
    pageSize = Math.min(options.pageSize || 500, maxRecords);
    maxPages = options.maxPages || Math.ceil(maxRecords / pageSize);
  }

  const apiKey = process.env.DATA_GOV_API_KEY;
  if (!apiKey) {
    console.warn('⚠️ DATA_GOV_API_KEY is not defined. Mandi sync skipped.');
    return { success: false, error: 'DATA_GOV_API_KEY is missing.' };
  }

  isSyncInProgress = true;
  console.log(`🌾 Starting Mandi Data Sync (maxRecords: ${maxRecords}, pageSize: ${pageSize}, maxPages: ${maxPages})...`);

  // Create sync log entry
  let logId = null;
  try {
    const logRes = await query(`
      INSERT INTO market_sync_logs (status, started_at)
      VALUES ('RUNNING', NOW())
      RETURNING id
    `);
    logId = logRes.rows[0]?.id;
  } catch (e) {
    console.warn('Could not create sync log:', e.message);
  }

  let totalReceived = 0;
  let totalProcessed = 0;
  let totalFailed = 0;
  let offset = 0;
  let pageNum = 0;
  let pageFailed = false;

  try {
    while (offset < maxRecords && pageNum < maxPages) {
      pageNum++;
      const currentLimit = Math.min(pageSize, maxRecords - offset);
      // Valid Data.gov.in parameters only: format=json, limit, offset, api-key
      const url = `${DATA_GOV_URL}?api-key=${apiKey}&format=json&limit=${currentLimit}&offset=${offset}`;

      const response = await fetchWithRetry(url);
      const records = response.data?.records || [];

      if (!Array.isArray(records) || records.length === 0) {
        console.log(`ℹ️ No more records returned at offset ${offset} (page ${pageNum}). Ending pagination.`);
        break;
      }

      totalReceived += records.length;
      offset += records.length;

      console.log(`📦 Page ${pageNum}: Received ${records.length} records (cumulative: ${totalReceived}).`);

      // Batch upsert in chunks of 50
      const CHUNK_SIZE = 50;
      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE);
        const valueTuples = [];
        const params = [];
        let pIdx = 1;
        const chunkSeen = new Set();

        for (const item of chunk) {
          const state = (item.state || 'Unknown').trim();
          const district = (item.district || 'Unknown').trim();
          const market = (item.market || 'Unknown').trim();
          const commodity = (item.commodity || 'General').trim();
          const variety = (item.variety || 'Other').trim();
          const grade = (item.grade || 'FAQ').trim();
          const arrivalDate = parseArrivalDate(item.arrival_date || item.arrivalDate);
          
          // Deduplicate within the same multi-row insert batch
          const dedupeKey = `${state}|${district}|${market}|${commodity}|${variety}|${grade}|${arrivalDate}`.toLowerCase();
          if (chunkSeen.has(dedupeKey)) {
            continue;
          }
          chunkSeen.add(dedupeKey);

          let minPrice = parseFloat(item.min_price || item.minPrice) || 0;
          let maxPrice = parseFloat(item.max_price || item.maxPrice) || 0;
          let modalPrice = parseFloat(item.modal_price || item.modalPrice) || 0;

          if (modalPrice === 0 && (minPrice > 0 || maxPrice > 0)) {
            modalPrice = maxPrice > 0 && minPrice > 0 ? (minPrice + maxPrice) / 2 : (maxPrice || minPrice);
          }
          if (minPrice === 0 && modalPrice > 0) minPrice = modalPrice;
          if (maxPrice === 0 && modalPrice > 0) maxPrice = modalPrice;

          const coords = resolveMarketCoordinates(market, district, state);
          const lon = coords ? coords.lon : null;
          const lat = coords ? coords.lat : null;

          valueTuples.push(`(
            $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++},
            $${pIdx++}, $${pIdx++}, $${pIdx++}, $${pIdx++}, '₹/Quintal', 'data.gov.in',
            $${pIdx++}, $${pIdx++},
            CASE WHEN $${pIdx - 2}::float IS NOT NULL AND $${pIdx - 1}::float IS NOT NULL
                 THEN ST_SetSRID(ST_MakePoint($${pIdx - 2}, $${pIdx - 1}), 4326)
                 ELSE NULL END,
            NOW()
          )`);

          params.push(state, district, market, commodity, variety, grade, arrivalDate, minPrice, maxPrice, modalPrice, lon, lat);
        }

        if (valueTuples.length > 0) {
          try {
            const batchSql = `
              INSERT INTO market_prices (
                state, district, market, commodity, variety, grade,
                arrival_date, min_price, max_price, modal_price, price_unit,
                source, longitude, latitude, geom, fetched_at
              ) VALUES ${valueTuples.join(', ')}
              ON CONFLICT (state, district, market, commodity, variety, grade, arrival_date)
              DO UPDATE SET
                min_price = EXCLUDED.min_price,
                max_price = EXCLUDED.max_price,
                modal_price = EXCLUDED.modal_price,
                longitude = COALESCE(EXCLUDED.longitude, market_prices.longitude),
                latitude = COALESCE(EXCLUDED.latitude, market_prices.latitude),
                geom = COALESCE(EXCLUDED.geom, market_prices.geom),
                updated_at = NOW(),
                fetched_at = NOW();
            `;
            await query(batchSql, params);
            totalProcessed += valueTuples.length;
          } catch (batchErr) {
            console.warn('Batch insert error, processing individually:', batchErr.message);
            totalFailed += valueTuples.length;
            pageFailed = true;
          }
        }
      }

      // If fewer records returned than requested, we reached the end of upstream data
      if (records.length < currentLimit) {
        break;
      }
    }

    // 1. If 0 records were received from provider, do NOT mark SUCCESS
    if (totalReceived === 0) {
      if (logId) {
        await query(`
          UPDATE market_sync_logs
          SET status = 'SKIPPED', completed_at = NOW(),
              error_message = 'Upstream provider returned 0 records',
              records_received = 0, records_inserted = 0, records_updated = 0, records_failed = 0
          WHERE id = $1
        `, [logId]);
      }
      return { success: false, error: 'Upstream provider returned 0 records', received: 0, processed: 0, failed: 0 };
    }

    // 2. If any page or batch insert failed, mark FAILED (never falsely claim SUCCESS)
    if (pageFailed || totalFailed > 0 || totalProcessed === 0) {
      const errMsg = `${totalFailed} records failed to upsert into database`;
      if (logId) {
        await query(`
          UPDATE market_sync_logs
          SET status = 'FAILED', completed_at = NOW(), error_message = $1,
              records_received = $2, records_inserted = $3, records_updated = 0, records_failed = $4
          WHERE id = $5
        `, [errMsg, totalReceived, totalProcessed, totalFailed, logId]);
      }
      return { success: false, error: errMsg, received: totalReceived, processed: totalProcessed, failed: totalFailed };
    }

    // 3. Mark SUCCESS only when valid records were processed with zero failures
    if (logId) {
      await query(`
        UPDATE market_sync_logs
        SET status = 'SUCCESS', completed_at = NOW(),
            records_received = $1, records_inserted = $2, records_updated = 0, records_failed = 0
        WHERE id = $3
      `, [totalReceived, totalProcessed, logId]);
    }

    console.log(`✅ Mandi Sync Completed: Received ${totalReceived} | Processed ${totalProcessed} | Failed ${totalFailed}`);
    await evaluateFarmerPriceTargetsAfterSync().catch((e) => {
      console.warn('⚠️ Post-sync price target evaluation warning:', e.message);
    });
    for (const listener of syncCompleteListeners) {
      try {
        listener();
      } catch (e) {
        console.warn('Mandi sync listener warning:', e.message);
      }
    }
    return {
      success: true,
      received: totalReceived,
      processed: totalProcessed,
      failed: totalFailed
    };
  } catch (apiError) {
    // Mask any potential key in error messages before logging or saving
    const safeMsg = (apiError.message || 'Mandi sync failed').replace(/[a-zA-Z0-9]{30,}/g, '[MASKED]');
    console.error('❌ Mandi Sync API Error:', safeMsg);
    if (logId) {
      try {
        await query(`
          UPDATE market_sync_logs
          SET status = 'FAILED', completed_at = NOW(), error_message = $1,
              records_received = $2, records_inserted = $3, records_failed = $4
          WHERE id = $5
        `, [safeMsg, totalReceived, totalProcessed, totalFailed, logId]);
      } catch (logErr) {
        console.warn('Could not update failed sync log:', logErr.message);
      }
    }
    return { success: false, error: safeMsg, received: totalReceived, processed: totalProcessed, failed: totalFailed };
  } finally {
    isSyncInProgress = false;
  }
}

/**
 * Ensure database mandi prices are synced up to today's IST date.
 * Safe to invoke on startup or lazily when stale data is detected;
 * guarded by an in-memory cooldown and sync mutex.
 */
async function ensureFreshMandiData(maxRecords = 10000) {
  if (!process.env.DATA_GOV_API_KEY || isSyncInProgress) {
    return { skipped: true, reason: isSyncInProgress ? 'sync_in_progress' : 'missing_api_key' };
  }

  const todayIst = getTodayIstDate();
  if (lastKnownFreshDate && lastKnownFreshDate >= todayIst) {
    return { skipped: true, reason: 'already_fresh_cached', latestDate: lastKnownFreshDate };
  }

  const now = Date.now();
  if (now - lastAutoCheckAt < AUTO_CHECK_COOLDOWN_MS) {
    return { skipped: true, reason: 'cooldown' };
  }
  lastAutoCheckAt = now;

  try {
    const res = await query('SELECT MAX(arrival_date)::text AS max_date FROM market_prices');
    const rawMax = res.rows[0]?.max_date;
    const maxDate = rawMax ? String(rawMax).split('T')[0] : null;

    if (maxDate && maxDate >= todayIst) {
      lastKnownFreshDate = maxDate;
      return { skipped: true, reason: 'up_to_date', latestDate: maxDate };
    }

    console.log(`🔄 Mandi data is behind today IST (${maxDate || 'none'} < ${todayIst}). Running automatic sync...`);
    const result = await syncMandiData(maxRecords);
    if (result && result.success) {
      const afterRes = await query('SELECT MAX(arrival_date)::text AS max_date FROM market_prices');
      const afterMax = afterRes.rows[0]?.max_date ? String(afterRes.rows[0].max_date).split('T')[0] : null;
      if (afterMax && afterMax >= todayIst) {
        lastKnownFreshDate = afterMax;
      }
    }
    return result;
  } catch (err) {
    console.warn('⚠️ Auto mandi freshness check failed:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Evaluate farmers' saved mandi price target rules against latest arrival date prices.
 * Respects ALERTGUARD_DRY_RUN and per-crop enabled flags cleanly.
 */
async function evaluateFarmerPriceTargetsAfterSync({ targetFarmerId = null } = {}) {
  if (process.env.ALERTGUARD_DRY_RUN === 'true') {
    return { skipped: true, reason: 'dry_run' };
  }
  const notificationService = require('./notificationService');
  const todayIst = getTodayIstDate();

  const prefSql = targetFarmerId
    ? `SELECT farmer_id, mandi_alerts, mandi_crop_preferences FROM notification_preferences WHERE farmer_id = $1 AND mandi_alerts = TRUE AND jsonb_array_length(COALESCE(mandi_crop_preferences, '[]'::jsonb)) > 0`
    : `SELECT farmer_id, mandi_alerts, mandi_crop_preferences FROM notification_preferences WHERE mandi_alerts = TRUE AND jsonb_array_length(COALESCE(mandi_crop_preferences, '[]'::jsonb)) > 0`;
  const prefRes = await query(prefSql, targetFarmerId ? [targetFarmerId] : []).catch(() => ({ rows: [] }));

  let triggered = 0;
  let suppressed = 0;
  for (const row of (prefRes.rows || [])) {
    const prefs = Array.isArray(row.mandi_crop_preferences) ? row.mandi_crop_preferences : [];
    for (const item of prefs) {
      if (!item || item.enabled === false || !item.crop) continue;
      const cropClean = String(item.crop).trim();
      const targetPrice = item.targetPrice ? Number(item.targetPrice) : 0;
      const pctThreshold = Number(item.pctThreshold) || 10;

      if (Number.isFinite(targetPrice) && targetPrice > 0) {
        const direction = item.direction === 'below' ? 'below' : 'above';
        const mRes = await query(`
          SELECT market, modal_price
          FROM market_prices
          WHERE LOWER(commodity) = LOWER($1) AND arrival_date >= $2::date - INTERVAL '3 days'
          ORDER BY ${direction === 'above' ? 'modal_price DESC' : 'modal_price ASC'}
          LIMIT 1
        `, [cropClean, todayIst]).catch(() => ({ rows: [] }));

        const top = mRes.rows[0];
        if (!top) continue;
        const modal = Number(top.modal_price || 0);
        const isHit = direction === 'above' ? (modal >= targetPrice) : (modal <= targetPrice);
        if (!isHit) continue;

        const pctDiff = Math.round(((modal - targetPrice) / Math.max(targetPrice, 1)) * 100);
        const notifOut = await notificationService.triggerMandiPriceAlert(row.farmer_id, {
          crop: cropClean,
          mandi: top.market || 'APMC Market',
          price: modal,
          change: pctDiff || (direction === 'above' ? 10 : -10),
          previousPrice: targetPrice
        }).catch(() => null);
        if (notifOut && !notifOut.suppressed) triggered++;
        else if (notifOut?.suppressed) suppressed++;
      } else if (Number.isFinite(pctThreshold) && pctThreshold > 0) {
        // Evaluate actual day-over-day price change when farmer set % movement rule without fixed targetPrice
        const pctRes = await query(`
          SELECT arrival_date::text AS dt, ROUND(AVG(modal_price)::numeric, 0)::float AS avg_price, MAX(market) AS sample_market
          FROM market_prices
          WHERE LOWER(commodity) = LOWER($1) AND modal_price > 0
          GROUP BY arrival_date
          ORDER BY arrival_date DESC
          LIMIT 2
        `, [cropClean]).catch(() => ({ rows: [] }));

        if (pctRes.rows.length >= 2) {
          const latest = pctRes.rows[0];
          const prev = pctRes.rows[1];
          const pctChange = Math.round(((latest.avg_price - prev.avg_price) / Math.max(prev.avg_price, 1)) * 100);
          if (Math.abs(pctChange) >= pctThreshold) {
            const notifOut = await notificationService.triggerMandiPriceAlert(row.farmer_id, {
              crop: cropClean,
              mandi: latest.sample_market || 'APMC Market',
              price: latest.avg_price,
              change: pctChange,
              previousPrice: prev.avg_price
            }).catch(() => null);
            if (notifOut && !notifOut.suppressed) triggered++;
            else if (notifOut?.suppressed) suppressed++;
          }
        }
      }
    }
  }

  // Also evaluate dedicated server-side mandi_price_alerts watchlist table (24h cooldown)
  const alertSql = `
    SELECT a.id, a.farmer_id, a.commodity, a.state, a.market, a.direction, a.target_price
    FROM mandi_price_alerts a
    JOIN notification_preferences np ON np.farmer_id = a.farmer_id AND np.mandi_alerts = TRUE
    WHERE a.is_active = TRUE
      ${targetFarmerId ? 'AND a.farmer_id = $1' : ''}
      AND (a.last_triggered_at IS NULL OR a.last_triggered_at < NOW() - INTERVAL '24 hours')
  `;
  const alertRows = await query(alertSql, targetFarmerId ? [targetFarmerId] : []).catch(() => ({ rows: [] }));

  for (const rule of (alertRows.rows || [])) {
    const dir = rule.direction === 'below' ? 'below' : 'above';
    const whereExtra = [];
    const params = [rule.commodity.trim(), todayIst];
    if (rule.state) {
      whereExtra.push(`LOWER(state) = LOWER($${params.length + 1})`);
      params.push(rule.state.trim());
    }
    if (rule.market) {
      whereExtra.push(`LOWER(market) = LOWER($${params.length + 1})`);
      params.push(rule.market.trim());
    }
    const sql = `
      SELECT market, modal_price
      FROM market_prices
      WHERE LOWER(commodity) = LOWER($1) AND arrival_date >= $2::date - INTERVAL '3 days'
        ${whereExtra.length ? 'AND ' + whereExtra.join(' AND ') : ''}
      ORDER BY ${dir === 'above' ? 'modal_price DESC' : 'modal_price ASC'}
      LIMIT 1
    `;
    const matchRes = await query(sql, params).catch(() => ({ rows: [] }));
    const top = matchRes.rows[0];
    if (!top) continue;
    const modal = Number(top.modal_price || 0);
    const target = Number(rule.target_price || 0);
    if (!target) continue;
    const hit = dir === 'above' ? (modal >= target) : (modal <= target);
    if (!hit) continue;

    const pctDiff = Math.round(((modal - target) / Math.max(target, 1)) * 100);
    const notifOut = await notificationService.triggerMandiPriceAlert(rule.farmer_id, {
      crop: rule.commodity,
      mandi: top.market || rule.market || 'APMC Market',
      price: modal,
      change: pctDiff || (dir === 'above' ? 10 : -10),
      previousPrice: target
    }).catch(() => null);

    await query(
      `UPDATE mandi_price_alerts SET last_triggered_at = NOW(), last_triggered_price = $2, updated_at = NOW() WHERE id = $1`,
      [rule.id, modal]
    ).catch(() => {});
    if (notifOut && !notifOut.suppressed) triggered++;
  }

  if (triggered > 0) {
    console.log(`🔔 Evaluated farmer target rules post-sync: ${triggered} target alert(s) processed.`);
  }
  return { evaluated: (prefRes.rows.length + (alertRows.rows?.length || 0)), triggered, suppressed };
}

// Scheduled daily sync at 06:00 AM IST (only in persistent server environments; disabled on Vercel serverless)
if (!process.env.VERCEL) {
  cron.schedule('0 6 * * *', async () => {
    console.log('⏰ Running daily Mandi synchronization cron job (06:00 AM IST)...');
    lastAutoCheckAt = Date.now();
    await syncMandiData(10000);
  }, { timezone: 'Asia/Kolkata' });
}

module.exports = {
  syncMandiData,
  ensureFreshMandiData,
  evaluateFarmerPriceTargetsAfterSync,
  onSyncComplete,
  getTodayIstDate
};
