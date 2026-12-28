-- =========================================================================
-- Migration 006: Agri-News Sync Monitoring & Farmer Subsidies Catalog Tables
-- Purely additive schema; preserves all existing tables and constraints.
-- =========================================================================

CREATE TABLE IF NOT EXISTS news_sync_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    status VARCHAR(30) NOT NULL DEFAULT 'RUNNING',
    trigger_source VARCHAR(40) NOT NULL DEFAULT 'manual',
    articles_fetched INTEGER NOT NULL DEFAULT 0,
    articles_new INTEGER NOT NULL DEFAULT 0,
    languages_refreshed JSONB NOT NULL DEFAULT '[]'::jsonb,
    error_message TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_news_sync_logs_started ON news_sync_logs(started_at DESC);

CREATE TABLE IF NOT EXISTS farmer_subsidies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(120) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    category VARCHAR(60) NOT NULL,
    level VARCHAR(30) NOT NULL DEFAULT 'Central',
    state_scope VARCHAR(120) NOT NULL DEFAULT 'All India (Central & UTs)',
    short_description TEXT NOT NULL,
    eligibility TEXT NOT NULL,
    benefits TEXT NOT NULL,
    required_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
    application_procedure TEXT NOT NULL,
    application_deadline VARCHAR(255) NOT NULL,
    application_status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    official_website TEXT NOT NULL,
    source_name VARCHAR(255) NOT NULL,
    verification_status VARCHAR(60) NOT NULL DEFAULT 'VERIFIED_OFFICIAL_PORTAL',
    last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    portal_http_status INTEGER,
    content_hash VARCHAR(64) NOT NULL,
    official_updates JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farmer_subsidies_category ON farmer_subsidies(category);
CREATE INDEX IF NOT EXISTS idx_farmer_subsidies_status ON farmer_subsidies(application_status);
CREATE INDEX IF NOT EXISTS idx_farmer_subsidies_state ON farmer_subsidies(state_scope);

CREATE TABLE IF NOT EXISTS subsidy_sync_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    status VARCHAR(30) NOT NULL DEFAULT 'RUNNING',
    trigger_source VARCHAR(40) NOT NULL DEFAULT 'manual',
    sources_checked INTEGER NOT NULL DEFAULT 0,
    portals_reachable INTEGER NOT NULL DEFAULT 0,
    schemes_checked INTEGER NOT NULL DEFAULT 0,
    schemes_updated INTEGER NOT NULL DEFAULT 0,
    announcements_added INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subsidy_sync_logs_started ON subsidy_sync_logs(started_at DESC);

-- =========================================================================
-- Row-Level Security & Privilege Lockdown (consistent with Migration 003)
-- Zero public policies: table owner/backend pooler retains SELECT/INSERT/
-- UPDATE/UPSERT, while PUBLIC, anon, and authenticated roles are blocked.
-- =========================================================================

ALTER TABLE public.news_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.farmer_subsidies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subsidy_sync_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.news_sync_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.farmer_subsidies FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.subsidy_sync_logs FROM PUBLIC, anon, authenticated;
