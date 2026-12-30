const { rateLimit } = require('express-rate-limit');
const { query } = require('../config/db');

const STORE_DB_TIMEOUT_MS = 2500;
let lastStoreWarnAt = 0;

function sanitizeStoreError(err) {
    const raw = String(err?.message || 'rate_limit_store_error')
        .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_DB_URL]')
        .replace(/password=[^\s&]+/gi, 'password=[REDACTED]');
    return raw.slice(0, 160);
}

async function runWithTimeout(promise, timeoutMs = STORE_DB_TIMEOUT_MS) {
    let timer = null;
    try {
        return await Promise.race([
            promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('rate_limit_store_timeout')), timeoutMs);
                if (timer && typeof timer.unref === 'function') timer.unref();
            })
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

/**
 * Shared PostgreSQL-backed express-rate-limit Store reusing the existing `seasonal_cache` table.
 * Falls back cleanly to a bounded in-memory Map only if PostgreSQL is unreachable or times out.
 */
class PostgresRateLimitStore {
    constructor({ prefix = 'rl_v1:' } = {}) {
        const cleanPrefix = String(prefix || 'rl_v1:').trim();
        this.prefix = cleanPrefix.endsWith(':') ? cleanPrefix : `${cleanPrefix}:`;
        this.localKeys = false;
        this.windowMs = 60 * 1000;
        this._fallback = new Map();
    }

    init(options) {
        const w = Number(options?.windowMs);
        if (Number.isFinite(w) && w > 0) {
            this.windowMs = w;
        }
    }

    _dbKey(key) {
        return `${this.prefix}${String(key || '')}`;
    }

    _warnFallback(err) {
        const now = Date.now();
        if (now - lastStoreWarnAt > 30000) {
            lastStoreWarnAt = now;
            console.warn('[RateLimitStore] PostgreSQL fallback triggered:', sanitizeStoreError(err));
        }
    }

    _pruneFallbackIfNeeded() {
        if (this._fallback.size <= 500) return;
        const now = Date.now();
        for (const [k, entry] of this._fallback.entries()) {
            if (!entry || entry.resetAtMs <= now) this._fallback.delete(k);
        }
        if (this._fallback.size > 500) {
            const oldestKey = this._fallback.keys().next().value;
            if (oldestKey !== undefined) this._fallback.delete(oldestKey);
        }
    }

    _fallbackIncrement(dbKey) {
        this._pruneFallbackIfNeeded();
        const now = Date.now();
        const existing = this._fallback.get(dbKey);
        if (!existing || existing.resetAtMs <= now) {
            const fresh = { totalHits: 1, resetAtMs: now + this.windowMs };
            this._fallback.set(dbKey, fresh);
            return { totalHits: fresh.totalHits, resetTime: new Date(fresh.resetAtMs) };
        }
        existing.totalHits += 1;
        return { totalHits: existing.totalHits, resetTime: new Date(existing.resetAtMs) };
    }

    _fallbackGet(dbKey) {
        const existing = this._fallback.get(dbKey);
        if (!existing || existing.resetAtMs <= Date.now()) {
            this._fallback.delete(dbKey);
            return undefined;
        }
        return { totalHits: existing.totalHits, resetTime: new Date(existing.resetAtMs) };
    }

    async get(key) {
        const dbKey = this._dbKey(key);
        try {
            const res = await runWithTimeout(
                query(
                    `SELECT (payload->>'hits')::int AS total_hits,
                            COALESCE(
                                (payload->>'resetAtMs')::bigint,
                                FLOOR(EXTRACT(EPOCH FROM expires_at) * 1000)::bigint
                            ) AS reset_at_ms
                     FROM seasonal_cache
                     WHERE key = $1 AND expires_at > NOW()`,
                    [dbKey]
                )
            );
            const row = res?.rows?.[0];
            if (!row) return undefined;
            const totalHits = Math.max(0, Number(row.total_hits) || 0);
            const resetAtMs = Number(row.reset_at_ms) || (Date.now() + this.windowMs);
            return { totalHits, resetTime: new Date(resetAtMs) };
        } catch (err) {
            this._warnFallback(err);
            return this._fallbackGet(dbKey);
        }
    }

    async increment(key) {
        const dbKey = this._dbKey(key);
        const windowMs = Math.max(1000, Math.floor(Number(this.windowMs) || 60000));
        try {
            const res = await runWithTimeout(
                query(
                    `INSERT INTO seasonal_cache (key, payload, expires_at)
                     VALUES ($1, '{"hits":1}'::jsonb, NOW() + ($2 || ' milliseconds')::interval)
                     ON CONFLICT (key) DO UPDATE
                       SET payload = CASE
                           WHEN seasonal_cache.expires_at <= NOW()
                               THEN '{"hits":1}'::jsonb
                           ELSE jsonb_set(
                               COALESCE(seasonal_cache.payload, '{}'::jsonb),
                               '{hits}',
                               to_jsonb(COALESCE((seasonal_cache.payload->>'hits')::int, 0) + 1),
                               true
                           )
                       END,
                       expires_at = CASE
                           WHEN seasonal_cache.expires_at <= NOW()
                               THEN NOW() + ($2 || ' milliseconds')::interval
                           ELSE seasonal_cache.expires_at
                       END
                     RETURNING (payload->>'hits')::int AS total_hits,
                               FLOOR(EXTRACT(EPOCH FROM expires_at) * 1000)::bigint AS reset_at_ms`,
                    [dbKey, String(windowMs)]
                )
            );
            const row = res?.rows?.[0];
            if (row) {
                const totalHits = Math.max(1, Number(row.total_hits) || 1);
                const resetAtMs = Number(row.reset_at_ms) || (Date.now() + windowMs);
                return { totalHits, resetTime: new Date(resetAtMs) };
            }
        } catch (err) {
            this._warnFallback(err);
        }
        return this._fallbackIncrement(dbKey);
    }

    async decrement(key) {
        const dbKey = this._dbKey(key);
        const fb = this._fallback.get(dbKey);
        if (fb && fb.totalHits > 0) fb.totalHits -= 1;
        try {
            await runWithTimeout(
                query(
                    `UPDATE seasonal_cache
                     SET payload = jsonb_set(
                         payload,
                         '{hits}',
                         to_jsonb(GREATEST(0, COALESCE((payload->>'hits')::int, 1) - 1))
                     )
                     WHERE key = $1 AND expires_at > NOW()`,
                    [dbKey]
                )
            );
        } catch (err) {
            this._warnFallback(err);
        }
    }

    async resetKey(key) {
        const dbKey = this._dbKey(key);
        this._fallback.delete(dbKey);
        try {
            await runWithTimeout(query('DELETE FROM seasonal_cache WHERE key = $1', [dbKey]));
        } catch (err) {
            this._warnFallback(err);
        }
    }

    async resetAll() {
        this._fallback.clear();
        try {
            await runWithTimeout(query('DELETE FROM seasonal_cache WHERE key LIKE $1', [`${this.prefix}%`]));
        } catch (err) {
            this._warnFallback(err);
        }
    }
}

function createSharedRateLimiter(prefix, options = {}) {
    return rateLimit({
        standardHeaders: true,
        legacyHeaders: false,
        ...options,
        store: new PostgresRateLimitStore({ prefix })
    });
}

module.exports = {
    PostgresRateLimitStore,
    createSharedRateLimiter
};
