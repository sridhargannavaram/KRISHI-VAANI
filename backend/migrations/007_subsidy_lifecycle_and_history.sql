-- =========================================================================
-- Migration 007: Farmer Subsidies Lifecycle, Extension & Audit History
-- Additive schema only; preserves all existing tables and constraints.
-- Compatible with Migration 003/006 Supabase RLS & privilege lockdown.
-- =========================================================================

ALTER TABLE IF EXISTS public.farmer_subsidies
    ADD COLUMN IF NOT EXISTS scheme_id VARCHAR(120),
    ADD COLUMN IF NOT EXISTS department VARCHAR(255),
    ADD COLUMN IF NOT EXISTS subsidy_summary TEXT,
    ADD COLUMN IF NOT EXISTS max_assistance_amount VARCHAR(120),
    ADD COLUMN IF NOT EXISTS application_start_date TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS application_deadline_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS deadline_timezone VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
    ADD COLUMN IF NOT EXISTS deadline_has_explicit_time BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS deadline_verification_status VARCHAR(40) NOT NULL DEFAULT 'UNVERIFIED_NEEDS_CHECK',
    ADD COLUMN IF NOT EXISTS publication_status VARCHAR(30) NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN IF NOT EXISTS accepting_applications BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS official_application_portal TEXT,
    ADD COLUMN IF NOT EXISTS official_reference TEXT,
    ADD COLUMN IF NOT EXISTS lifecycle_status VARCHAR(30) NOT NULL DEFAULT 'UNDER_VERIFICATION',
    ADD COLUMN IF NOT EXISTS portal_reachable BOOLEAN,
    ADD COLUMN IF NOT EXISTS portal_last_checked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS portal_content_changed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS portal_content_hash VARCHAR(64),
    ADD COLUMN IF NOT EXISTS portal_etag VARCHAR(120),
    ADD COLUMN IF NOT EXISTS portal_last_modified VARCHAR(120),
    ADD COLUMN IF NOT EXISTS reference_reviewed_at VARCHAR(40),
    ADD COLUMN IF NOT EXISTS eligibility_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS benefits_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS flagged_for_review BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS review_note TEXT,
    ADD COLUMN IF NOT EXISTS verified_by VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_farmer_subsidies_lifecycle_status
    ON public.farmer_subsidies(lifecycle_status);

CREATE INDEX IF NOT EXISTS idx_farmer_subsidies_deadline_at
    ON public.farmer_subsidies(application_deadline_at);

CREATE TABLE IF NOT EXISTS public.subsidy_extension_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scheme_slug VARCHAR(120) NOT NULL,
    previous_deadline_at TIMESTAMPTZ,
    previous_deadline_text VARCHAR(255),
    new_deadline_at TIMESTAMPTZ,
    new_deadline_text VARCHAR(255) NOT NULL,
    announcement_source VARCHAR(255) NOT NULL,
    announcement_url TEXT NOT NULL,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    recorded_by VARCHAR(120) NOT NULL DEFAULT 'system',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subsidy_ext_history_slug_created
    ON public.subsidy_extension_history(scheme_slug, created_at DESC);

CREATE TABLE IF NOT EXISTS public.subsidy_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    scheme_slug VARCHAR(120) NOT NULL,
    previous_status VARCHAR(30),
    new_status VARCHAR(30) NOT NULL,
    reason TEXT,
    trigger_source VARCHAR(40) NOT NULL DEFAULT 'system',
    changed_by VARCHAR(120) NOT NULL DEFAULT 'system',
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subsidy_status_history_slug_changed
    ON public.subsidy_status_history(scheme_slug, changed_at DESC);

-- =========================================================================
-- Supabase RLS & Privilege Lockdown (consistent with Migrations 003 & 006)
-- =========================================================================

ALTER TABLE public.subsidy_extension_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subsidy_status_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.subsidy_extension_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.subsidy_status_history FROM PUBLIC, anon, authenticated;
