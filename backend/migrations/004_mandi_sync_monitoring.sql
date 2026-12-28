-- 004_mandi_sync_monitoring.sql
-- Non-destructive monitoring extensions for market_sync_logs (preserves all existing mandi prices and sync history).

ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS trigger_source VARCHAR(40) DEFAULT 'manual';
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS api_status_code INTEGER;
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS db_status VARCHAR(30) DEFAULT 'PENDING';
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0;
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS retry_details JSONB DEFAULT '[]'::jsonb;
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS next_scheduled_at TIMESTAMPTZ;
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS duration_ms INTEGER DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_market_sync_logs_status_started
  ON market_sync_logs(status, started_at DESC);
