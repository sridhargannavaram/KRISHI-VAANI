-- =========================================================================
-- Migration 008: Farmer JWT Session Revocation (token_version)
-- Additive schema only; existing farmer rows default to token_version = 1.
-- Password changes and logouts increment token_version so previously
-- issued farmer JWTs are immediately rejected upon verification.
-- =========================================================================

ALTER TABLE IF EXISTS public.farmers
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;
