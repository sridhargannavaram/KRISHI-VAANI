-- ============================================================================
-- Krishi Vaani — Farmer Pilot Feedback Table & RLS Lockdown (Migration 009)
-- Additive schema only. Preserves all existing tables and Production data.
-- Blocks Supabase Data API (anon & authenticated roles) via RLS + REVOKE ALL.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pilot_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID REFERENCES public.farmers(id) ON DELETE SET NULL,
  client_submission_id UUID NOT NULL,
  submission_hash CHAR(64) NOT NULL,
  form_language VARCHAR(8) NOT NULL CHECK (form_language IN ('en', 'hi', 'kn', 'te')),
  preferred_app_language VARCHAR(8) NOT NULL CHECK (preferred_app_language IN ('en', 'hi', 'kn', 'te', 'ta', 'ml')),
  farmer_name VARCHAR(120) NOT NULL DEFAULT '',
  village_district_state VARCHAR(160) NOT NULL DEFAULT '',
  tested_date VARCHAR(40) NOT NULL DEFAULT '',
  device_type VARCHAR(60) NOT NULL DEFAULT '',
  ratings JSONB NOT NULL DEFAULT '{}'::jsonb,
  comments JSONB NOT NULL DEFAULT '{}'::jsonb,
  problems_encountered JSONB NOT NULL DEFAULT '[]'::jsonb,
  other_problem TEXT NOT NULL DEFAULT '',
  suggestions TEXT NOT NULL DEFAULT '',
  overall_satisfaction SMALLINT CHECK (overall_satisfaction IS NULL OR (overall_satisfaction BETWEEN 1 AND 5)),
  would_recommend VARCHAR(20) NOT NULL DEFAULT '' CHECK (would_recommend IN ('', 'yes', 'maybe', 'no')),
  source_ip_hash CHAR(64) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pilot_feedback_client_submission_id
  ON public.pilot_feedback (client_submission_id);

CREATE INDEX IF NOT EXISTS idx_pilot_feedback_submission_hash_created
  ON public.pilot_feedback (submission_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pilot_feedback_created_at
  ON public.pilot_feedback (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pilot_feedback_lang_sat
  ON public.pilot_feedback (form_language, overall_satisfaction);

ALTER TABLE public.pilot_feedback ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pilot_feedback FROM PUBLIC, anon, authenticated;
