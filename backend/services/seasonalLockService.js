const crypto = require('crypto');
const { query } = require('../config/db');

const DEFAULT_LOCK_TIMEOUT_MS = 5000;

function sanitizeLockError(err) {
    const code = String(err?.code || 'LOCK_DB_ERROR');
    const rawMsg = String(err?.message || 'database_lock_error');
    const redactedMsg = rawMsg
        .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_DB_URL]')
        .replace(/password=[^\s&]+/gi, 'password=[REDACTED]')
        .slice(0, 180);
    return `${code}: ${redactedMsg}`;
}

async function runQueryWithTimeout(sql, params = [], timeoutMs = DEFAULT_LOCK_TIMEOUT_MS) {
    const effectiveTimeoutMs = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
        ? Number(timeoutMs)
        : DEFAULT_LOCK_TIMEOUT_MS;

    let timer = null;
    try {
        return await Promise.race([
            Promise.resolve(query(sql, params)),
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    const timeoutErr = new Error(`Database lock operation timed out after ${effectiveTimeoutMs}ms`);
                    timeoutErr.code = 'LOCK_ACQUIRE_TIMEOUT';
                    reject(timeoutErr);
                }, effectiveTimeoutMs);
                if (timer && typeof timer.unref === 'function') {
                    timer.unref();
                }
            })
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Atomically acquire a PostgreSQL-backed seasonal_cache lease with ownership token.
 * Always fails closed when the database fails or times out so duplicate/unprotected runs are blocked.
 */
async function acquireSeasonalLock({
    key,
    ttlSeconds = 90,
    timeoutMs = DEFAULT_LOCK_TIMEOUT_MS,
    owner = 'cron_worker',
    metadata = null
} = {}) {
    const lockKey = String(key || '').trim();
    if (!lockKey) {
        return { acquired: false, dbAvailable: false, reason: 'invalid_lock_key', lockToken: null, key: '' };
    }
    const safeTtl = Math.max(1, Math.min(3600, Math.floor(Number(ttlSeconds) || 90)));
    const lockToken = crypto.randomBytes(16).toString('hex');
    const payload = {
        locked: true,
        lockToken,
        owner: String(owner || 'cron_worker'),
        acquiredAt: new Date().toISOString(),
        ...(metadata && typeof metadata === 'object' ? metadata : {})
    };

    try {
        const res = await runQueryWithTimeout(
            `INSERT INTO seasonal_cache (key, payload, expires_at)
             VALUES ($1, $2::jsonb, NOW() + ($3 || ' seconds')::interval)
             ON CONFLICT (key) DO UPDATE
               SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at
               WHERE seasonal_cache.expires_at <= NOW()
             RETURNING key`,
            [lockKey, JSON.stringify(payload), String(safeTtl)],
            timeoutMs
        );
        if (res && res.rowCount > 0) {
            return { acquired: true, dbAvailable: true, reason: 'acquired', lockToken, key: lockKey };
        }
        return { acquired: false, dbAvailable: true, reason: 'lock_held', lockToken: null, key: lockKey };
    } catch (err) {
        const isTimeout = err?.code === 'LOCK_ACQUIRE_TIMEOUT';
        const reason = isTimeout ? 'lock_timeout' : 'db_error';
        const sanitized = sanitizeLockError(err);
        console.warn(`[SeasonalLock] Lock acquisition failed closed (${lockKey}):`, { reason, error: sanitized });
        return {
            acquired: false,
            dbAvailable: false,
            reason,
            error: sanitized,
            lockToken: null,
            key: lockKey
        };
    }
}

/**
 * Release a PostgreSQL-backed seasonal_cache lease ONLY if the caller holds the matching lockToken.
 */
async function releaseSeasonalLock({
    key,
    lockToken,
    timeoutMs = DEFAULT_LOCK_TIMEOUT_MS
} = {}) {
    const lockKey = String(key || '').trim();
    if (!lockKey || !lockToken || typeof lockToken !== 'string') {
        return { released: false, reason: 'missing_lock_token', key: lockKey };
    }
    try {
        const res = await runQueryWithTimeout(
            `DELETE FROM seasonal_cache
             WHERE key = $1
               AND payload->>'lockToken' = $2
             RETURNING key`,
            [lockKey, lockToken],
            timeoutMs
        );
        if (res && res.rowCount > 0) {
            return { released: true, reason: 'released', lockToken, key: lockKey };
        }
        return { released: false, reason: 'not_owner_or_expired', lockToken, key: lockKey };
    } catch (err) {
        const isTimeout = err?.code === 'LOCK_ACQUIRE_TIMEOUT';
        const reason = isTimeout ? 'lock_timeout' : 'db_error';
        const sanitized = sanitizeLockError(err);
        console.warn(`[SeasonalLock] Lock release failed (${lockKey}):`, { reason, error: sanitized });
        return { released: false, reason, error: sanitized, lockToken, key: lockKey };
    }
}

module.exports = {
    DEFAULT_LOCK_TIMEOUT_MS,
    sanitizeLockError,
    runQueryWithTimeout,
    acquireSeasonalLock,
    releaseSeasonalLock
};
