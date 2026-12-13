-- ============================================================================
-- Krishi Vaani — Farm Accounts Ledger Schema & Invariants (Migration 001)
-- Compatible with PostgreSQL 15+ (tested against PostgreSQL 17)
-- Weights stored in kg (1 quintal = 100 kg, 1 tonne = 1,000 kg).
-- Money stored as exact NUMERIC(14, 2).
-- Cancellation-only ledger: DELETE is blocked; wrong records cancel cleanly.
-- ============================================================================

-- 0. Ensure schema_migrations tracker exists
CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(80) PRIMARY KEY,
  script_checksum CHAR(64) NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Ensure base prerequisite tables exist (for clean disposable test DBs; no-op on live)
CREATE TABLE IF NOT EXISTS farmers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(255) NOT NULL,
  phone VARCHAR(50) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  city VARCHAR(255) NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION NOT NULL DEFAULT 0,
  longitude DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_verified BOOLEAN DEFAULT TRUE,
  is_active BOOLEAN DEFAULT TRUE,
  preferred_language VARCHAR(10) DEFAULT 'en',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS farm_plots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID REFERENCES farmers(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  crop_name VARCHAR(100) DEFAULT '',
  geojson_polygon JSONB NOT NULL DEFAULT '{}'::jsonb,
  center_lat DOUBLE PRECISION NOT NULL DEFAULT 0,
  center_lng DOUBLE PRECISION NOT NULL DEFAULT 0,
  area_acres NUMERIC(10, 2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure composite FK anchor on farm_plots (only if no orphaned NULL rows block it)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'farm_plots'::regclass AND conname = 'uq_farm_plots_farmer_id'
  ) THEN
    ALTER TABLE farm_plots ADD CONSTRAINT uq_farm_plots_farmer_id UNIQUE (farmer_id, id);
  END IF;
END $$;

-- 2. Shared non-deletion & immutability helpers
CREATE OR REPLACE FUNCTION fn_fa_block_delete() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Deleting rows from % is not allowed; cancel the record instead (row %)',
    TG_TABLE_NAME, OLD.id USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_fa_block_delete_statement() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Deleting rows from % is not allowed; cancel the record instead',
    TG_TABLE_NAME USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

-- 3. Harvests Ledger (weights converted deterministically to kg)
CREATE TABLE IF NOT EXISTS farm_accounts_harvests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  crop_name VARCHAR(100) NOT NULL CHECK (LENGTH(TRIM(crop_name)) > 0),
  crop_key VARCHAR(100) GENERATED ALWAYS AS (LOWER(TRIM(crop_name))) STORED,
  season VARCHAR(40) NOT NULL CHECK (season IN ('Kharif', 'Rabi', 'Summer', 'Zaid', 'Whole Year')),
  plot_id UUID,
  harvest_date DATE NOT NULL,
  input_quantity NUMERIC(14, 3) NOT NULL CHECK (input_quantity > 0),
  input_unit VARCHAR(10) NOT NULL CHECK (input_unit IN ('kg', 'quintal', 'tonne')),
  quantity_kg NUMERIC(14, 3) GENERATED ALWAYS AS (
    ROUND(
      input_quantity * CASE input_unit
        WHEN 'kg' THEN 1
        WHEN 'quintal' THEN 100
        WHEN 'tonne' THEN 1000
      END,
      3
    )
  ) STORED,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancel_tx_id VARCHAR(120),
  client_tx_id VARCHAR(120) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fa_harvest_farmer_id UNIQUE (farmer_id, id),
  CONSTRAINT uq_fa_harvest_farmer_crop_season_id UNIQUE (farmer_id, crop_key, season, id),
  CONSTRAINT fk_fa_harvest_plot_owner FOREIGN KEY (farmer_id, plot_id)
    REFERENCES farm_plots (farmer_id, id) ON DELETE SET NULL (plot_id),
  CONSTRAINT chk_fa_harvest_cancel_meta CHECK (
    (status = 'active' AND cancelled_at IS NULL AND cancel_reason IS NULL AND cancel_tx_id IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL AND LENGTH(TRIM(cancel_reason)) >= 3)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_harvests_farmer_client_tx
  ON farm_accounts_harvests (farmer_id, client_tx_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_harvests_farmer_cancel_tx
  ON farm_accounts_harvests (farmer_id, cancel_tx_id) WHERE cancel_tx_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fa_harvests_fifo
  ON farm_accounts_harvests (farmer_id, crop_key, season, harvest_date ASC, created_at ASC, id ASC)
  WHERE status = 'active';

-- 4. Sales Ledger (quantity stored in kg, exact sale_amount_inr in INR)
CREATE TABLE IF NOT EXISTS farm_accounts_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  crop_name VARCHAR(100) NOT NULL CHECK (LENGTH(TRIM(crop_name)) > 0),
  crop_key VARCHAR(100) GENERATED ALWAYS AS (LOWER(TRIM(crop_name))) STORED,
  season VARCHAR(40) NOT NULL CHECK (season IN ('Kharif', 'Rabi', 'Summer', 'Zaid', 'Whole Year')),
  sale_date DATE NOT NULL,
  input_quantity NUMERIC(14, 3) NOT NULL CHECK (input_quantity > 0),
  input_unit VARCHAR(10) NOT NULL CHECK (input_unit IN ('kg', 'quintal', 'tonne')),
  quantity_kg NUMERIC(14, 3) GENERATED ALWAYS AS (
    ROUND(
      input_quantity * CASE input_unit
        WHEN 'kg' THEN 1
        WHEN 'quintal' THEN 100
        WHEN 'tonne' THEN 1000
      END,
      3
    )
  ) STORED,
  price_per_unit NUMERIC(12, 2) NOT NULL CHECK (price_per_unit > 0),
  sale_amount_inr NUMERIC(14, 2) GENERATED ALWAYS AS (ROUND(input_quantity * price_per_unit, 2)) STORED,
  buyer_name VARCHAR(150) NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancel_tx_id VARCHAR(120),
  client_tx_id VARCHAR(120) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fa_sale_farmer_id UNIQUE (farmer_id, id),
  CONSTRAINT uq_fa_sale_farmer_crop_season_id UNIQUE (farmer_id, crop_key, season, id),
  CONSTRAINT chk_fa_sale_cancel_meta CHECK (
    (status = 'active' AND cancelled_at IS NULL AND cancel_reason IS NULL AND cancel_tx_id IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL AND LENGTH(TRIM(cancel_reason)) >= 3)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_sales_farmer_client_tx
  ON farm_accounts_sales (farmer_id, client_tx_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_sales_farmer_cancel_tx
  ON farm_accounts_sales (farmer_id, cancel_tx_id) WHERE cancel_tx_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fa_sales_farmer_crop_season
  ON farm_accounts_sales (farmer_id, crop_key, season, sale_date DESC)
  WHERE status = 'active';

-- 5. Own Use or Loss Ledger
CREATE TABLE IF NOT EXISTS farm_accounts_stock_uses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  use_type VARCHAR(20) NOT NULL CHECK (use_type IN ('own_use', 'loss')),
  crop_name VARCHAR(100) NOT NULL CHECK (LENGTH(TRIM(crop_name)) > 0),
  crop_key VARCHAR(100) GENERATED ALWAYS AS (LOWER(TRIM(crop_name))) STORED,
  season VARCHAR(40) NOT NULL CHECK (season IN ('Kharif', 'Rabi', 'Summer', 'Zaid', 'Whole Year')),
  use_date DATE NOT NULL,
  input_quantity NUMERIC(14, 3) NOT NULL CHECK (input_quantity > 0),
  input_unit VARCHAR(10) NOT NULL CHECK (input_unit IN ('kg', 'quintal', 'tonne')),
  quantity_kg NUMERIC(14, 3) GENERATED ALWAYS AS (
    ROUND(
      input_quantity * CASE input_unit
        WHEN 'kg' THEN 1
        WHEN 'quintal' THEN 100
        WHEN 'tonne' THEN 1000
      END,
      3
    )
  ) STORED,
  reason TEXT NOT NULL CHECK (LENGTH(TRIM(reason)) >= 2),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancel_tx_id VARCHAR(120),
  client_tx_id VARCHAR(120) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_fa_stock_use_farmer_id UNIQUE (farmer_id, id),
  CONSTRAINT uq_fa_stock_use_farmer_crop_season_id UNIQUE (farmer_id, crop_key, season, id),
  CONSTRAINT chk_fa_stock_use_cancel_meta CHECK (
    (status = 'active' AND cancelled_at IS NULL AND cancel_reason IS NULL AND cancel_tx_id IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL AND LENGTH(TRIM(cancel_reason)) >= 3)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_stock_uses_farmer_client_tx
  ON farm_accounts_stock_uses (farmer_id, client_tx_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_stock_uses_farmer_cancel_tx
  ON farm_accounts_stock_uses (farmer_id, cancel_tx_id) WHERE cancel_tx_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fa_stock_uses_farmer_crop_season
  ON farm_accounts_stock_uses (farmer_id, crop_key, season, use_date DESC)
  WHERE status = 'active';

-- 6. FIFO Stock Allocations (links every active sale & own_use/loss row to same farmer+crop+season harvests)
CREATE TABLE IF NOT EXISTS farm_accounts_stock_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  crop_key VARCHAR(100) NOT NULL,
  season VARCHAR(40) NOT NULL,
  harvest_id UUID NOT NULL,
  source_type VARCHAR(20) NOT NULL CHECK (source_type IN ('sale', 'own_use_or_loss')),
  sale_id UUID,
  stock_use_id UUID,
  event_date DATE NOT NULL,
  allocated_kg NUMERIC(14, 3) NOT NULL CHECK (allocated_kg > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_fa_alloc_harvest_owner FOREIGN KEY (farmer_id, crop_key, season, harvest_id)
    REFERENCES farm_accounts_harvests (farmer_id, crop_key, season, id) ON DELETE RESTRICT,
  CONSTRAINT fk_fa_alloc_sale_owner FOREIGN KEY (farmer_id, crop_key, season, sale_id)
    REFERENCES farm_accounts_sales (farmer_id, crop_key, season, id) ON DELETE RESTRICT,
  CONSTRAINT fk_fa_alloc_use_owner FOREIGN KEY (farmer_id, crop_key, season, stock_use_id)
    REFERENCES farm_accounts_stock_uses (farmer_id, crop_key, season, id) ON DELETE RESTRICT,
  CONSTRAINT chk_fa_alloc_source_link CHECK (
    (source_type = 'sale' AND sale_id IS NOT NULL AND stock_use_id IS NULL)
    OR (source_type = 'own_use_or_loss' AND stock_use_id IS NOT NULL AND sale_id IS NULL)
  ),
  CONSTRAINT chk_fa_alloc_cancel_meta CHECK (
    (status = 'active' AND cancelled_at IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_alloc_sale_harvest
  ON farm_accounts_stock_allocations (sale_id, harvest_id) WHERE sale_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_alloc_use_harvest
  ON farm_accounts_stock_allocations (stock_use_id, harvest_id) WHERE stock_use_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fa_alloc_harvest_active
  ON farm_accounts_stock_allocations (harvest_id) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS idx_fa_alloc_sale_active
  ON farm_accounts_stock_allocations (sale_id) WHERE sale_id IS NOT NULL AND status = 'active';
CREATE INDEX IF NOT EXISTS idx_fa_alloc_use_active
  ON farm_accounts_stock_allocations (stock_use_id) WHERE stock_use_id IS NOT NULL AND status = 'active';

-- 7. Sale Payments Ledger
CREATE TABLE IF NOT EXISTS farm_accounts_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  sale_id UUID NOT NULL,
  amount_inr NUMERIC(14, 2) NOT NULL CHECK (amount_inr > 0),
  payment_date DATE NOT NULL,
  method VARCHAR(30) NOT NULL CHECK (method IN ('cash', 'upi', 'bank_transfer', 'cheque', 'mandi_settlement')),
  note TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancel_tx_id VARCHAR(120),
  client_tx_id VARCHAR(120) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fk_fa_payment_sale_owner FOREIGN KEY (farmer_id, sale_id)
    REFERENCES farm_accounts_sales (farmer_id, id) ON DELETE RESTRICT,
  CONSTRAINT chk_fa_payment_cancel_meta CHECK (
    (status = 'active' AND cancelled_at IS NULL AND cancel_reason IS NULL AND cancel_tx_id IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL AND LENGTH(TRIM(cancel_reason)) >= 3)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_payments_farmer_client_tx
  ON farm_accounts_payments (farmer_id, client_tx_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_payments_farmer_cancel_tx
  ON farm_accounts_payments (farmer_id, cancel_tx_id) WHERE cancel_tx_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fa_payments_sale_active
  ON farm_accounts_payments (sale_id) WHERE status = 'active';

-- 8. Paid Expenses Ledger
CREATE TABLE IF NOT EXISTS farm_accounts_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  category VARCHAR(60) NOT NULL CHECK (
    category IN (
      'Seeds', 'Fertilizers', 'Pesticides', 'Labour', 'Machinery',
      'Irrigation', 'Land rent', 'Transportation', 'Marketing charges', 'Other expenses'
    )
  ),
  amount_inr NUMERIC(14, 2) NOT NULL CHECK (amount_inr > 0),
  expense_date DATE NOT NULL,
  crop_name VARCHAR(100) NOT NULL CHECK (LENGTH(TRIM(crop_name)) > 0),
  crop_key VARCHAR(100) GENERATED ALWAYS AS (LOWER(TRIM(crop_name))) STORED,
  season VARCHAR(40) NOT NULL CHECK (season IN ('Kharif', 'Rabi', 'Summer', 'Zaid', 'Whole Year')),
  note TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancel_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancel_tx_id VARCHAR(120),
  client_tx_id VARCHAR(120) NOT NULL,
  payload_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_fa_expense_cancel_meta CHECK (
    (status = 'active' AND cancelled_at IS NULL AND cancel_reason IS NULL AND cancel_tx_id IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL AND LENGTH(TRIM(cancel_reason)) >= 3)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_expenses_farmer_client_tx
  ON farm_accounts_expenses (farmer_id, client_tx_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fa_expenses_farmer_cancel_tx
  ON farm_accounts_expenses (farmer_id, cancel_tx_id) WHERE cancel_tx_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fa_expenses_farmer_crop_season
  ON farm_accounts_expenses (farmer_id, crop_key, season, expense_date DESC)
  WHERE status = 'active';

-- ============================================================================
-- Triggers & Database-Level Rule Enforcement
-- ============================================================================

-- A. Block hard DELETE (both statement-level and row-level) on all 6 Farm Accounts tables
DROP TRIGGER IF EXISTS trg_fa_no_delete_stmt_harvests ON farm_accounts_harvests;
CREATE TRIGGER trg_fa_no_delete_stmt_harvests
  BEFORE DELETE ON farm_accounts_harvests FOR EACH STATEMENT EXECUTE FUNCTION fn_fa_block_delete_statement();
DROP TRIGGER IF EXISTS trg_fa_no_delete_harvests ON farm_accounts_harvests;
CREATE TRIGGER trg_fa_no_delete_harvests
  BEFORE DELETE ON farm_accounts_harvests FOR EACH ROW EXECUTE FUNCTION fn_fa_block_delete();

DROP TRIGGER IF EXISTS trg_fa_no_delete_stmt_sales ON farm_accounts_sales;
CREATE TRIGGER trg_fa_no_delete_stmt_sales
  BEFORE DELETE ON farm_accounts_sales FOR EACH STATEMENT EXECUTE FUNCTION fn_fa_block_delete_statement();
DROP TRIGGER IF EXISTS trg_fa_no_delete_sales ON farm_accounts_sales;
CREATE TRIGGER trg_fa_no_delete_sales
  BEFORE DELETE ON farm_accounts_sales FOR EACH ROW EXECUTE FUNCTION fn_fa_block_delete();

DROP TRIGGER IF EXISTS trg_fa_no_delete_stmt_stock_uses ON farm_accounts_stock_uses;
CREATE TRIGGER trg_fa_no_delete_stmt_stock_uses
  BEFORE DELETE ON farm_accounts_stock_uses FOR EACH STATEMENT EXECUTE FUNCTION fn_fa_block_delete_statement();
DROP TRIGGER IF EXISTS trg_fa_no_delete_stock_uses ON farm_accounts_stock_uses;
CREATE TRIGGER trg_fa_no_delete_stock_uses
  BEFORE DELETE ON farm_accounts_stock_uses FOR EACH ROW EXECUTE FUNCTION fn_fa_block_delete();

DROP TRIGGER IF EXISTS trg_fa_no_delete_stmt_stock_allocs ON farm_accounts_stock_allocations;
CREATE TRIGGER trg_fa_no_delete_stmt_stock_allocs
  BEFORE DELETE ON farm_accounts_stock_allocations FOR EACH STATEMENT EXECUTE FUNCTION fn_fa_block_delete_statement();
DROP TRIGGER IF EXISTS trg_fa_no_delete_stock_allocs ON farm_accounts_stock_allocations;
CREATE TRIGGER trg_fa_no_delete_stock_allocs
  BEFORE DELETE ON farm_accounts_stock_allocations FOR EACH ROW EXECUTE FUNCTION fn_fa_block_delete();

DROP TRIGGER IF EXISTS trg_fa_no_delete_stmt_payments ON farm_accounts_payments;
CREATE TRIGGER trg_fa_no_delete_stmt_payments
  BEFORE DELETE ON farm_accounts_payments FOR EACH STATEMENT EXECUTE FUNCTION fn_fa_block_delete_statement();
DROP TRIGGER IF EXISTS trg_fa_no_delete_payments ON farm_accounts_payments;
CREATE TRIGGER trg_fa_no_delete_payments
  BEFORE DELETE ON farm_accounts_payments FOR EACH ROW EXECUTE FUNCTION fn_fa_block_delete();

DROP TRIGGER IF EXISTS trg_fa_no_delete_stmt_expenses ON farm_accounts_expenses;
CREATE TRIGGER trg_fa_no_delete_stmt_expenses
  BEFORE DELETE ON farm_accounts_expenses FOR EACH STATEMENT EXECUTE FUNCTION fn_fa_block_delete_statement();
DROP TRIGGER IF EXISTS trg_fa_no_delete_expenses ON farm_accounts_expenses;
CREATE TRIGGER trg_fa_no_delete_expenses
  BEFORE DELETE ON farm_accounts_expenses FOR EACH ROW EXECUTE FUNCTION fn_fa_block_delete();

-- B. Harvest immutability & cancellation guard
CREATE OR REPLACE FUNCTION fn_fa_harvest_update_guard() RETURNS TRIGGER AS $$
DECLARE
  v_active_used NUMERIC(14, 3);
BEGIN
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled harvest % cannot be modified', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Harvest % fields are immutable; only active -> cancelled is permitted', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
     OR NEW.crop_name IS DISTINCT FROM OLD.crop_name
     OR NEW.season IS DISTINCT FROM OLD.season
     OR NEW.plot_id IS DISTINCT FROM OLD.plot_id
     OR NEW.harvest_date IS DISTINCT FROM OLD.harvest_date
     OR NEW.input_quantity IS DISTINCT FROM OLD.input_quantity
     OR NEW.input_unit IS DISTINCT FROM OLD.input_unit
     OR NEW.client_tx_id IS DISTINCT FROM OLD.client_tx_id
     OR NEW.payload_hash IS DISTINCT FROM OLD.payload_hash
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable fields of harvest % cannot be modified during cancellation', OLD.id USING ERRCODE = 'P0001';
  END IF;

  PERFORM 1 FROM farm_accounts_harvests WHERE id = OLD.id FOR UPDATE;
  SELECT COALESCE(SUM(allocated_kg), 0) INTO v_active_used
  FROM farm_accounts_stock_allocations
  WHERE harvest_id = OLD.id AND status = 'active';
  IF v_active_used > 0 THEN
    RAISE EXCEPTION 'Cannot cancel harvest % while % kg is used by active sales/own-use/loss records',
      OLD.id, v_active_used USING ERRCODE = 'P0001';
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_harvest_update_guard ON farm_accounts_harvests;
CREATE TRIGGER trg_fa_harvest_update_guard
  BEFORE UPDATE ON farm_accounts_harvests
  FOR EACH ROW EXECUTE FUNCTION fn_fa_harvest_update_guard();

-- C. Sale immutability, active-payment cancel block, and automatic stock return on cancel
CREATE OR REPLACE FUNCTION fn_fa_sale_update_guard() RETURNS TRIGGER AS $$
DECLARE
  v_active_paid NUMERIC(14, 2);
BEGIN
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled sale % cannot be modified', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Sale % fields are immutable; only active -> cancelled is permitted', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
     OR NEW.crop_name IS DISTINCT FROM OLD.crop_name
     OR NEW.season IS DISTINCT FROM OLD.season
     OR NEW.sale_date IS DISTINCT FROM OLD.sale_date
     OR NEW.input_quantity IS DISTINCT FROM OLD.input_quantity
     OR NEW.input_unit IS DISTINCT FROM OLD.input_unit
     OR NEW.price_per_unit IS DISTINCT FROM OLD.price_per_unit
     OR NEW.buyer_name IS DISTINCT FROM OLD.buyer_name
     OR NEW.client_tx_id IS DISTINCT FROM OLD.client_tx_id
     OR NEW.payload_hash IS DISTINCT FROM OLD.payload_hash
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable fields of sale % cannot be modified during cancellation', OLD.id USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(SUM(amount_inr), 0) INTO v_active_paid
  FROM farm_accounts_payments
  WHERE sale_id = OLD.id AND status = 'active';
  IF v_active_paid > 0 THEN
    RAISE EXCEPTION 'Cannot cancel sale % while active payments of Rs % exist; cancel payments first',
      OLD.id, v_active_paid USING ERRCODE = 'P0001';
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_sale_update_guard ON farm_accounts_sales;
CREATE TRIGGER trg_fa_sale_update_guard
  BEFORE UPDATE ON farm_accounts_sales
  FOR EACH ROW EXECUTE FUNCTION fn_fa_sale_update_guard();

CREATE OR REPLACE FUNCTION fn_fa_sale_after_cancel_return_stock() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'cancelled' THEN
    UPDATE farm_accounts_stock_allocations
    SET status = 'cancelled',
        cancelled_at = COALESCE(NEW.cancelled_at, NOW()),
        cancel_reason = NEW.cancel_reason
    WHERE sale_id = NEW.id AND status = 'active';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_sale_after_cancel_return_stock ON farm_accounts_sales;
CREATE TRIGGER trg_fa_sale_after_cancel_return_stock
  AFTER UPDATE ON farm_accounts_sales
  FOR EACH ROW EXECUTE FUNCTION fn_fa_sale_after_cancel_return_stock();

-- D. Own Use / Loss immutability & automatic stock return on cancel
CREATE OR REPLACE FUNCTION fn_fa_stock_use_update_guard() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled own use/loss record % cannot be modified', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Own use/loss record % fields are immutable; only active -> cancelled is permitted', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
     OR NEW.use_type IS DISTINCT FROM OLD.use_type
     OR NEW.crop_name IS DISTINCT FROM OLD.crop_name
     OR NEW.season IS DISTINCT FROM OLD.season
     OR NEW.use_date IS DISTINCT FROM OLD.use_date
     OR NEW.input_quantity IS DISTINCT FROM OLD.input_quantity
     OR NEW.input_unit IS DISTINCT FROM OLD.input_unit
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.client_tx_id IS DISTINCT FROM OLD.client_tx_id
     OR NEW.payload_hash IS DISTINCT FROM OLD.payload_hash
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable fields of own use/loss record % cannot be modified', OLD.id USING ERRCODE = 'P0001';
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_stock_use_update_guard ON farm_accounts_stock_uses;
CREATE TRIGGER trg_fa_stock_use_update_guard
  BEFORE UPDATE ON farm_accounts_stock_uses
  FOR EACH ROW EXECUTE FUNCTION fn_fa_stock_use_update_guard();

CREATE OR REPLACE FUNCTION fn_fa_stock_use_after_cancel_return_stock() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status = 'cancelled' THEN
    UPDATE farm_accounts_stock_allocations
    SET status = 'cancelled',
        cancelled_at = COALESCE(NEW.cancelled_at, NOW()),
        cancel_reason = NEW.cancel_reason
    WHERE stock_use_id = NEW.id AND status = 'active';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_stock_use_after_cancel_return_stock ON farm_accounts_stock_uses;
CREATE TRIGGER trg_fa_stock_use_after_cancel_return_stock
  AFTER UPDATE ON farm_accounts_stock_uses
  FOR EACH ROW EXECUTE FUNCTION fn_fa_stock_use_after_cancel_return_stock();

-- E. Payment & Expense immutability + Payment pending cap lock
CREATE OR REPLACE FUNCTION fn_fa_payment_before_insert_lock() RETURNS TRIGGER AS $$
DECLARE
  v_sale farm_accounts_sales%ROWTYPE;
  v_active_paid NUMERIC(14, 2);
  v_pending NUMERIC(14, 2);
BEGIN
  -- Lock parent sale row exclusively before implicit FK checks and pending calculation
  SELECT * INTO v_sale
  FROM farm_accounts_sales
  WHERE id = NEW.sale_id AND farmer_id = NEW.farmer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale % not found for farmer %', NEW.sale_id, NEW.farmer_id USING ERRCODE = 'P0001';
  END IF;
  IF v_sale.status <> 'active' THEN
    RAISE EXCEPTION 'Cannot record payment against cancelled sale %', v_sale.id USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(SUM(amount_inr), 0)::numeric(14, 2) INTO v_active_paid
  FROM farm_accounts_payments
  WHERE sale_id = v_sale.id AND status = 'active';

  v_pending := v_sale.sale_amount_inr - v_active_paid;
  IF NEW.amount_inr > v_pending THEN
    RAISE EXCEPTION 'Payment Rs % exceeds pending balance Rs % for sale %',
      NEW.amount_inr, v_pending, v_sale.id USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_payment_before_insert_lock ON farm_accounts_payments;
CREATE TRIGGER trg_fa_payment_before_insert_lock
  BEFORE INSERT ON farm_accounts_payments
  FOR EACH ROW EXECUTE FUNCTION fn_fa_payment_before_insert_lock();

CREATE OR REPLACE FUNCTION fn_fa_payment_update_guard() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled payment % cannot be modified', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Payment % fields are immutable; only active -> cancelled is permitted', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
     OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
     OR NEW.amount_inr IS DISTINCT FROM OLD.amount_inr
     OR NEW.payment_date IS DISTINCT FROM OLD.payment_date
     OR NEW.method IS DISTINCT FROM OLD.method
     OR NEW.note IS DISTINCT FROM OLD.note
     OR NEW.client_tx_id IS DISTINCT FROM OLD.client_tx_id
     OR NEW.payload_hash IS DISTINCT FROM OLD.payload_hash
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable fields of payment % cannot be modified during cancellation', OLD.id USING ERRCODE = 'P0001';
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_payment_update_guard ON farm_accounts_payments;
CREATE TRIGGER trg_fa_payment_update_guard
  BEFORE UPDATE ON farm_accounts_payments
  FOR EACH ROW EXECUTE FUNCTION fn_fa_payment_update_guard();

CREATE OR REPLACE FUNCTION fn_fa_expense_update_guard() RETURNS TRIGGER AS $$
BEGIN
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled expense % cannot be modified', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Expense % fields are immutable; only active -> cancelled is permitted', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
     OR NEW.category IS DISTINCT FROM OLD.category
     OR NEW.amount_inr IS DISTINCT FROM OLD.amount_inr
     OR NEW.expense_date IS DISTINCT FROM OLD.expense_date
     OR NEW.crop_name IS DISTINCT FROM OLD.crop_name
     OR NEW.season IS DISTINCT FROM OLD.season
     OR NEW.note IS DISTINCT FROM OLD.note
     OR NEW.client_tx_id IS DISTINCT FROM OLD.client_tx_id
     OR NEW.payload_hash IS DISTINCT FROM OLD.payload_hash
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable fields of expense % cannot be modified during cancellation', OLD.id USING ERRCODE = 'P0001';
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_expense_update_guard ON farm_accounts_expenses;
CREATE TRIGGER trg_fa_expense_update_guard
  BEFORE UPDATE ON farm_accounts_expenses
  FOR EACH ROW EXECUTE FUNCTION fn_fa_expense_update_guard();

-- F. Allocation BEFORE INSERT Lock, Date Ordering, Remaining Stock & Immutability Guards
CREATE OR REPLACE FUNCTION fn_fa_alloc_before_insert_lock() RETURNS TRIGGER AS $$
DECLARE
  v_sale farm_accounts_sales%ROWTYPE;
  v_use farm_accounts_stock_uses%ROWTYPE;
  v_harvest farm_accounts_harvests%ROWTYPE;
  v_used_kg NUMERIC(14, 3);
  v_remaining_kg NUMERIC(14, 3);
BEGIN
  IF NEW.status <> 'active' THEN
    RAISE EXCEPTION 'New stock allocation must start as active' USING ERRCODE = 'P0001';
  END IF;

  -- Lock parent sale / stock_use row first (lock order: sales/uses -> harvests -> allocs)
  IF NEW.source_type = 'sale' THEN
    SELECT * INTO v_sale FROM farm_accounts_sales
    WHERE id = NEW.sale_id AND farmer_id = NEW.farmer_id FOR UPDATE;
    IF NOT FOUND OR v_sale.status <> 'active' THEN
      RAISE EXCEPTION 'Active sale % not found for farmer %', NEW.sale_id, NEW.farmer_id USING ERRCODE = 'P0001';
    END IF;
    IF NEW.crop_key <> v_sale.crop_key OR NEW.season <> v_sale.season OR NEW.event_date <> v_sale.sale_date THEN
      RAISE EXCEPTION 'Allocation crop/season/date does not match sale %', v_sale.id USING ERRCODE = 'P0001';
    END IF;
  ELSE
    SELECT * INTO v_use FROM farm_accounts_stock_uses
    WHERE id = NEW.stock_use_id AND farmer_id = NEW.farmer_id FOR UPDATE;
    IF NOT FOUND OR v_use.status <> 'active' THEN
      RAISE EXCEPTION 'Active own use/loss record % not found for farmer %', NEW.stock_use_id, NEW.farmer_id USING ERRCODE = 'P0001';
    END IF;
    IF NEW.crop_key <> v_use.crop_key OR NEW.season <> v_use.season OR NEW.event_date <> v_use.use_date THEN
      RAISE EXCEPTION 'Allocation crop/season/date does not match stock use %', v_use.id USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Lock target harvest exclusively
  SELECT * INTO v_harvest FROM farm_accounts_harvests
  WHERE id = NEW.harvest_id AND farmer_id = NEW.farmer_id FOR UPDATE;
  IF NOT FOUND OR v_harvest.status <> 'active' THEN
    RAISE EXCEPTION 'Active harvest % not found for farmer %', NEW.harvest_id, NEW.farmer_id USING ERRCODE = 'P0001';
  END IF;
  IF v_harvest.crop_key <> NEW.crop_key OR v_harvest.season <> NEW.season THEN
    RAISE EXCEPTION 'Harvest % (%/%) does not match allocation crop/season (%/%)',
      v_harvest.id, v_harvest.crop_key, v_harvest.season, NEW.crop_key, NEW.season USING ERRCODE = 'P0001';
  END IF;

  -- Strict rule: a sale or use CANNOT take from a harvest dated after it
  IF NEW.event_date < v_harvest.harvest_date THEN
    RAISE EXCEPTION 'Sale/use dated % cannot take from harvest % dated % (harvest is after event)',
      NEW.event_date, v_harvest.id, v_harvest.harvest_date USING ERRCODE = 'P0001';
  END IF;

  SELECT COALESCE(SUM(allocated_kg), 0)::numeric(14, 3) INTO v_used_kg
  FROM farm_accounts_stock_allocations
  WHERE harvest_id = v_harvest.id AND status = 'active';

  v_remaining_kg := v_harvest.quantity_kg - v_used_kg;
  IF NEW.allocated_kg > v_remaining_kg THEN
    RAISE EXCEPTION 'Insufficient stock on harvest %: requested % kg, remaining % kg',
      v_harvest.id, NEW.allocated_kg, v_remaining_kg USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_alloc_before_insert_lock ON farm_accounts_stock_allocations;
CREATE TRIGGER trg_fa_alloc_before_insert_lock
  BEFORE INSERT ON farm_accounts_stock_allocations
  FOR EACH ROW EXECUTE FUNCTION fn_fa_alloc_before_insert_lock();

CREATE OR REPLACE FUNCTION fn_fa_alloc_update_guard() RETURNS TRIGGER AS $$
DECLARE
  v_parent_status VARCHAR(20);
BEGIN
  IF OLD.status = 'cancelled' OR NEW.status <> 'cancelled' THEN
    RAISE EXCEPTION 'Stock allocation % cannot be modified directly', OLD.id USING ERRCODE = 'P0001';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.farmer_id IS DISTINCT FROM OLD.farmer_id
     OR NEW.crop_key IS DISTINCT FROM OLD.crop_key
     OR NEW.season IS DISTINCT FROM OLD.season
     OR NEW.harvest_id IS DISTINCT FROM OLD.harvest_id
     OR NEW.source_type IS DISTINCT FROM OLD.source_type
     OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
     OR NEW.stock_use_id IS DISTINCT FROM OLD.stock_use_id
     OR NEW.event_date IS DISTINCT FROM OLD.event_date
     OR NEW.allocated_kg IS DISTINCT FROM OLD.allocated_kg
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Immutable fields of stock allocation % cannot be modified', OLD.id USING ERRCODE = 'P0001';
  END IF;

  IF OLD.source_type = 'sale' THEN
    SELECT status INTO v_parent_status FROM farm_accounts_sales WHERE id = OLD.sale_id;
  ELSE
    SELECT status INTO v_parent_status FROM farm_accounts_stock_uses WHERE id = OLD.stock_use_id;
  END IF;
  IF v_parent_status IS DISTINCT FROM 'cancelled' THEN
    RAISE EXCEPTION 'Cannot cancel allocation % while parent % is still active', OLD.id, OLD.source_type USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_alloc_update_guard ON farm_accounts_stock_allocations;
CREATE TRIGGER trg_fa_alloc_update_guard
  BEFORE UPDATE ON farm_accounts_stock_allocations
  FOR EACH ROW EXECUTE FUNCTION fn_fa_alloc_update_guard();

-- G. Deferred Commit-Time Invariants: Complete Allocation Equality + FIFO Oldest-Eligible-First Check
CREATE OR REPLACE FUNCTION fn_fa_assert_source_alloc_state(
  p_source_type VARCHAR,
  p_sale_id UUID,
  p_use_id UUID,
  p_check_fifo BOOLEAN DEFAULT FALSE
) RETURNS VOID AS $$
DECLARE
  v_sale farm_accounts_sales%ROWTYPE;
  v_use farm_accounts_stock_uses%ROWTYPE;
  v_alloc_sum NUMERIC(14, 3);
  v_bad_fifo RECORD;
BEGIN
  IF p_source_type = 'sale' AND p_sale_id IS NOT NULL THEN
    SELECT * INTO v_sale FROM farm_accounts_sales WHERE id = p_sale_id;
    IF NOT FOUND THEN RETURN; END IF;
    SELECT COALESCE(SUM(allocated_kg), 0)::numeric(14, 3) INTO v_alloc_sum
    FROM farm_accounts_stock_allocations
    WHERE sale_id = v_sale.id AND status = 'active';

    IF v_sale.status = 'active' AND v_alloc_sum <> v_sale.quantity_kg THEN
      RAISE EXCEPTION 'Active sale % allocation sum (% kg) != quantity_kg (% kg)',
        v_sale.id, v_alloc_sum, v_sale.quantity_kg USING ERRCODE = 'P0001';
    ELSIF v_sale.status = 'cancelled' AND v_alloc_sum <> 0 THEN
      RAISE EXCEPTION 'Cancelled sale % still has % kg active allocations',
        v_sale.id, v_alloc_sum USING ERRCODE = 'P0001';
    END IF;

    IF p_check_fifo AND v_sale.status = 'active' THEN
      SELECT h.id AS consumed_id, h_old.id AS older_id
      INTO v_bad_fifo
      FROM farm_accounts_stock_allocations a
      JOIN farm_accounts_harvests h ON h.id = a.harvest_id
      JOIN farm_accounts_harvests h_old
        ON h_old.farmer_id = h.farmer_id
       AND h_old.crop_key = h.crop_key
       AND h_old.season = h.season
       AND h_old.status = 'active'
       AND h_old.harvest_date <= a.event_date
       AND (h_old.harvest_date, h_old.created_at, h_old.id) < (h.harvest_date, h.created_at, h.id)
      WHERE a.sale_id = v_sale.id
        AND a.status = 'active'
        AND (
          h_old.quantity_kg - COALESCE((
            SELECT SUM(a2.allocated_kg)
            FROM farm_accounts_stock_allocations a2
            WHERE a2.harvest_id = h_old.id AND a2.status = 'active'
          ), 0)
        ) > 0
      LIMIT 1;
      IF FOUND THEN
        RAISE EXCEPTION 'FIFO violation on sale %: consumed newer harvest % while older eligible harvest % still has stock',
          v_sale.id, v_bad_fifo.consumed_id, v_bad_fifo.older_id USING ERRCODE = 'P0001';
      END IF;
    END IF;
  ELSIF p_source_type = 'own_use_or_loss' AND p_use_id IS NOT NULL THEN
    SELECT * INTO v_use FROM farm_accounts_stock_uses WHERE id = p_use_id;
    IF NOT FOUND THEN RETURN; END IF;
    SELECT COALESCE(SUM(allocated_kg), 0)::numeric(14, 3) INTO v_alloc_sum
    FROM farm_accounts_stock_allocations
    WHERE stock_use_id = v_use.id AND status = 'active';

    IF v_use.status = 'active' AND v_alloc_sum <> v_use.quantity_kg THEN
      RAISE EXCEPTION 'Active own use/loss % allocation sum (% kg) != quantity_kg (% kg)',
        v_use.id, v_alloc_sum, v_use.quantity_kg USING ERRCODE = 'P0001';
    ELSIF v_use.status = 'cancelled' AND v_alloc_sum <> 0 THEN
      RAISE EXCEPTION 'Cancelled own use/loss % still has % kg active allocations',
        v_use.id, v_alloc_sum USING ERRCODE = 'P0001';
    END IF;

    IF p_check_fifo AND v_use.status = 'active' THEN
      SELECT h.id AS consumed_id, h_old.id AS older_id
      INTO v_bad_fifo
      FROM farm_accounts_stock_allocations a
      JOIN farm_accounts_harvests h ON h.id = a.harvest_id
      JOIN farm_accounts_harvests h_old
        ON h_old.farmer_id = h.farmer_id
       AND h_old.crop_key = h.crop_key
       AND h_old.season = h.season
       AND h_old.status = 'active'
       AND h_old.harvest_date <= a.event_date
       AND (h_old.harvest_date, h_old.created_at, h_old.id) < (h.harvest_date, h.created_at, h.id)
      WHERE a.stock_use_id = v_use.id
        AND a.status = 'active'
        AND (
          h_old.quantity_kg - COALESCE((
            SELECT SUM(a2.allocated_kg)
            FROM farm_accounts_stock_allocations a2
            WHERE a2.harvest_id = h_old.id AND a2.status = 'active'
          ), 0)
        ) > 0
      LIMIT 1;
      IF FOUND THEN
        RAISE EXCEPTION 'FIFO violation on stock use %: consumed newer harvest % while older eligible harvest % still has stock',
          v_use.id, v_bad_fifo.consumed_id, v_bad_fifo.older_id USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_fa_trg_alloc_check_on_sales() RETURNS TRIGGER AS $$
BEGIN
  PERFORM fn_fa_assert_source_alloc_state('sale', NEW.id, NULL, FALSE);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_fa_trg_alloc_check_on_uses() RETURNS TRIGGER AS $$
BEGIN
  PERFORM fn_fa_assert_source_alloc_state('own_use_or_loss', NULL, NEW.id, FALSE);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_fa_trg_alloc_check_on_allocs() RETURNS TRIGGER AS $$
BEGIN
  PERFORM fn_fa_assert_source_alloc_state(
    NEW.source_type,
    NEW.sale_id,
    NEW.stock_use_id,
    (TG_OP = 'INSERT')
  );
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_fa_alloc_check_on_sales ON farm_accounts_sales;
CREATE CONSTRAINT TRIGGER trg_fa_alloc_check_on_sales
  AFTER INSERT OR UPDATE ON farm_accounts_sales
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_fa_trg_alloc_check_on_sales();

DROP TRIGGER IF EXISTS trg_fa_alloc_check_on_uses ON farm_accounts_stock_uses;
CREATE CONSTRAINT TRIGGER trg_fa_alloc_check_on_uses
  AFTER INSERT OR UPDATE ON farm_accounts_stock_uses
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_fa_trg_alloc_check_on_uses();

DROP TRIGGER IF EXISTS trg_fa_alloc_check_on_allocs ON farm_accounts_stock_allocations;
CREATE CONSTRAINT TRIGGER trg_fa_alloc_check_on_allocs
  AFTER INSERT OR UPDATE ON farm_accounts_stock_allocations
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION fn_fa_trg_alloc_check_on_allocs();
