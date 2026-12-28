-- 005_mandi_sync_resume_and_perf.sql
-- Non-destructive monitoring & checkpoint resume columns for market_sync_logs.

ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS next_offset INTEGER DEFAULT 0;
ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS records_skipped INTEGER DEFAULT 0;
