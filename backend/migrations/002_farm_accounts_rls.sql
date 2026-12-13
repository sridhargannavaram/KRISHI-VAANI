-- ============================================================================
-- Krishi Vaani — Farm Accounts Row Level Security Lockdown (Migration 002)
-- Blocks Supabase Data API (anon & authenticated roles) completely.
-- Zero public policies created + privileges revoked; backend uses owner/bypassrls role.
-- ============================================================================

ALTER TABLE farm_accounts_harvests ENABLE ROW LEVEL SECURITY;
ALTER TABLE farm_accounts_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE farm_accounts_stock_uses ENABLE ROW LEVEL SECURITY;
ALTER TABLE farm_accounts_stock_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE farm_accounts_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE farm_accounts_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  farm_accounts_harvests,
  farm_accounts_sales,
  farm_accounts_stock_uses,
  farm_accounts_stock_allocations,
  farm_accounts_payments,
  farm_accounts_expenses,
  schema_migrations
FROM PUBLIC, anon, authenticated;
