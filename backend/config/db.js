if (process.env.NODE_ENV !== 'production') {
  require('dotenv').config();
}
const { Pool, types } = require('pg');

// Preserve PostgreSQL DATE (OID 1082) as 'YYYY-MM-DD' string to prevent UTC timezone rollback
types.setTypeParser(1082, (val) => val);

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.warn('⚠️ DATABASE_URL environment variable is not defined.');
}

const pool = new Pool({
  connectionString: connectionString,
  ssl: {
    rejectUnauthorized: false
  },
  max: 6, // Supports parallel Farm Accounts reads cleanly while keeping pool small for Supabase pooler
  idleTimeoutMillis: 5000, // Short idle timeout to quickly release pooled connections
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('❌ Unexpected error on idle PostgreSQL client:', err);
});

// Initialize database schema and tables
async function initDb() {
  const client = await pool.connect();
  try {
    console.log('🔄 Initializing Supabase PostgreSQL schema...');

    // Extensions
    try {
      await client.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');
    } catch (e) {
      console.warn('⚠️ Could not enable pgcrypto extension:', e.message);
    }

    try {
      await client.query('CREATE EXTENSION IF NOT EXISTS postgis;');
      console.log('✅ PostGIS extension active.');
    } catch (e) {
      console.warn('ℹ️ PostGIS extension notice:', e.message);
    }

    // Farmers Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS farmers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) NOT NULL,
        phone VARCHAR(50) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        city VARCHAR(255) NOT NULL DEFAULT '',
        state VARCHAR(100) DEFAULT '',
        district VARCHAR(100) DEFAULT '',
        village VARCHAR(100) DEFAULT '',
        postal_code VARCHAR(20) DEFAULT '',
        formatted_address TEXT DEFAULT '',
        latitude DOUBLE PRECISION NOT NULL DEFAULT 0,
        longitude DOUBLE PRECISION NOT NULL DEFAULT 0,
        accuracy DOUBLE PRECISION DEFAULT 0,
        location_source VARCHAR(30) DEFAULT 'GPS',
        location_updated_at TIMESTAMPTZ DEFAULT NOW(),
        geom GEOMETRY(Point, 4326),
        is_verified BOOLEAN DEFAULT TRUE,
        is_active BOOLEAN DEFAULT TRUE,
        token_version INTEGER NOT NULL DEFAULT 1,
        alert_preferences JSONB DEFAULT '{"temperatureThreshold": 35, "humidityThreshold": 80, "windSpeedThreshold": 15, "rainAlert": true, "windAlert": true}'::jsonb,
        profile_image TEXT DEFAULT '',
        login_count INTEGER DEFAULT 1,
        last_seen_at TIMESTAMPTZ DEFAULT NOW(),
        last_activity_at TIMESTAMPTZ DEFAULT NOW(),
        last_login_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Ensure columns exist on existing table installations
    await client.query(`
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS state VARCHAR(100) DEFAULT '';
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS district VARCHAR(100) DEFAULT '';
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS village VARCHAR(100) DEFAULT '';
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20) DEFAULT '';
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS formatted_address TEXT DEFAULT '';
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS accuracy DOUBLE PRECISION DEFAULT 0;
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS location_source VARCHAR(30) DEFAULT 'GPS';
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ DEFAULT NOW();
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ DEFAULT NOW();
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ DEFAULT NOW();
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS login_count INTEGER DEFAULT 1;
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(10) DEFAULT 'en';
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ DEFAULT NULL;
      ALTER TABLE farmers ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1;
    `);

    // Indexes on Farmers
    await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_phone ON farmers(phone);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_state ON farmers(state);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_district ON farmers(district);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_last_seen ON farmers(last_seen_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_last_activity ON farmers(last_activity_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_created_at ON farmers(created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_city ON farmers(city);`);
    try {
      await client.query(`CREATE INDEX IF NOT EXISTS idx_farmers_geom ON farmers USING GIST(geom);`);
    } catch (e) {
      // Spatial index fallback if geom not available
    }

    // User Login Events Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_login_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        ip_address VARCHAR(100),
        user_agent TEXT,
        login_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_user_login_events_farmer ON user_login_events(farmer_id, login_at DESC);`);

    // User Activity Logs Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_activity_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        activity_type VARCHAR(50) NOT NULL,
        details JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_user_activity_farmer ON user_activity_logs(farmer_id, created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_user_activity_type ON user_activity_logs(activity_type);`);

    // Weather Alerts Log Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS weather_alerts_log (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        phone VARCHAR(50),
        crop VARCHAR(100),
        message TEXT NOT NULL,
        priority VARCHAR(20) DEFAULT 'MEDIUM',
        channel VARCHAR(20) DEFAULT 'SMS',
        status VARCHAR(50) DEFAULT 'SENT',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Seasonal Recommendations Server Cache Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS seasonal_cache (
        key TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_seasonal_cache_expires_at ON seasonal_cache(expires_at);`);

    // Notification Devices Table (FCM Registration Tokens linked to Farmers)
    await client.query(`
      CREATE TABLE IF NOT EXISTS notification_devices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        fcm_token TEXT NOT NULL UNIQUE,
        device_type VARCHAR(50) DEFAULT 'web',
        browser_info TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        last_used_at TIMESTAMPTZ DEFAULT NOW(),
        is_active BOOLEAN DEFAULT TRUE
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_notification_devices_farmer ON notification_devices(farmer_id, is_active);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_notification_devices_token ON notification_devices(fcm_token);`);

    // In-App Notifications Table (PostgreSQL as Source of Truth)
    await client.query(`
      CREATE TABLE IF NOT EXISTS in_app_notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        type VARCHAR(50) DEFAULT 'GENERAL',
        priority VARCHAR(20) DEFAULT 'MEDIUM',
        source VARCHAR(50) DEFAULT 'SYSTEM',
        action_url VARCHAR(255) DEFAULT '/dashboard.html',
        is_read BOOLEAN DEFAULT FALSE,
        metadata JSONB DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_in_app_notifications_farmer ON in_app_notifications(farmer_id, created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_in_app_notifications_unread ON in_app_notifications(farmer_id, is_read);`);

    // Notification Preferences Table (Farmer-controlled alert settings)
    await client.query(`
      CREATE TABLE IF NOT EXISTS notification_preferences (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID UNIQUE REFERENCES farmers(id) ON DELETE CASCADE,
        weather_alerts BOOLEAN DEFAULT TRUE,
        crop_alerts BOOLEAN DEFAULT TRUE,
        mandi_alerts BOOLEAN DEFAULT TRUE,
        ai_advisory BOOLEAN DEFAULT TRUE,
        news_alerts BOOLEAN DEFAULT FALSE,
        scheme_alerts BOOLEAN DEFAULT FALSE,
        critical_always BOOLEAN DEFAULT TRUE,
        quiet_hours_enabled BOOLEAN DEFAULT FALSE,
        quiet_start_hour INTEGER DEFAULT 22,
        quiet_end_hour INTEGER DEFAULT 6,
        mandi_crop_preferences JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await client.query(`ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS mandi_crop_preferences JSONB DEFAULT '[]'::jsonb;`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_notification_preferences_farmer ON notification_preferences(farmer_id);`);

    // Farmer Crops Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS farmer_crops (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        crop_name VARCHAR(100) NOT NULL,
        acres DOUBLE PRECISION DEFAULT 0,
        sowing_date DATE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Weather Data Table (Persistent Storage with PostGIS & JSONB)
    await client.query(`
      CREATE TABLE IF NOT EXISTS weather_data (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        geom GEOMETRY(Point, 4326),
        city VARCHAR(255),
        temperature DOUBLE PRECISION,
        feels_like DOUBLE PRECISION,
        humidity INTEGER,
        wind_speed DOUBLE PRECISION,
        condition VARCHAR(100),
        description VARCHAR(255),
        precipitation DOUBLE PRECISION DEFAULT 0,
        raw_data JSONB,
        recorded_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    try {
      await client.query(`CREATE INDEX IF NOT EXISTS idx_weather_data_geom ON weather_data USING GIST(geom);`);
    } catch (e) {}
    await client.query(`CREATE INDEX IF NOT EXISTS idx_weather_data_recorded ON weather_data(recorded_at DESC);`);

    // 1. Mandi Prices Table (India-wide)
    await client.query(`
      CREATE TABLE IF NOT EXISTS market_prices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        state VARCHAR(100) NOT NULL,
        district VARCHAR(100) NOT NULL,
        market VARCHAR(150) NOT NULL,
        commodity VARCHAR(100) NOT NULL,
        variety VARCHAR(100) DEFAULT 'Other',
        grade VARCHAR(50) DEFAULT 'FAQ',
        arrival_date DATE NOT NULL,
        min_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
        max_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
        modal_price NUMERIC(10, 2) NOT NULL DEFAULT 0,
        price_unit VARCHAR(50) DEFAULT '₹/Quintal',
        source VARCHAR(100) DEFAULT 'data.gov.in',
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        geom GEOMETRY(Point, 4326),
        fetched_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        CONSTRAINT uq_market_price_entry UNIQUE (state, district, market, commodity, variety, grade, arrival_date)
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_market_prices_state_district_commodity ON market_prices(state, district, commodity);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_market_prices_commodity ON market_prices(commodity);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_market_prices_market ON market_prices(market);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_market_prices_arrival_date ON market_prices(arrival_date DESC);`);
    try {
      await client.query(`CREATE INDEX IF NOT EXISTS idx_market_prices_geom ON market_prices USING GIST(geom);`);
    } catch (e) {}

    // 2. Mandi Sync Logs Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS market_sync_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        started_at TIMESTAMPTZ DEFAULT NOW(),
        completed_at TIMESTAMPTZ,
        status VARCHAR(50) DEFAULT 'RUNNING',
        records_received INTEGER DEFAULT 0,
        records_inserted INTEGER DEFAULT 0,
        records_updated INTEGER DEFAULT 0,
        records_failed INTEGER DEFAULT 0,
        error_message TEXT,
        trigger_source VARCHAR(40) DEFAULT 'manual',
        scheduled_at TIMESTAMPTZ,
        api_status_code INTEGER,
        db_status VARCHAR(30) DEFAULT 'PENDING',
        retry_count INTEGER DEFAULT 0,
        retry_details JSONB DEFAULT '[]'::jsonb,
        next_scheduled_at TIMESTAMPTZ,
        duration_ms INTEGER DEFAULT 0,
        next_offset INTEGER DEFAULT 0,
        records_skipped INTEGER DEFAULT 0
      );
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS trigger_source VARCHAR(40) DEFAULT 'manual';
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS api_status_code INTEGER;
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS db_status VARCHAR(30) DEFAULT 'PENDING';
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0;
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS retry_details JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS next_scheduled_at TIMESTAMPTZ;
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS duration_ms INTEGER DEFAULT 0;
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS next_offset INTEGER DEFAULT 0;
      ALTER TABLE market_sync_logs ADD COLUMN IF NOT EXISTS records_skipped INTEGER DEFAULT 0;
      CREATE INDEX IF NOT EXISTS idx_market_sync_logs_status_started ON market_sync_logs(status, started_at DESC);
    `);

    // 3. Community Marketplace Listings Table (Farmer/FPO Sell offers & Buyer requirements)
    await client.query(`
      CREATE TABLE IF NOT EXISTS marketplace_listings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        type VARCHAR(20) NOT NULL, -- 'SELL' or 'BUY'
        commodity VARCHAR(100) NOT NULL,
        variety VARCHAR(100),
        quantity_qtl NUMERIC(10, 2) NOT NULL,
        price_per_qtl NUMERIC(10, 2) NOT NULL,
        description TEXT,
        contact_phone VARCHAR(50) NOT NULL,
        city VARCHAR(100),
        state VARCHAR(100),
        latitude DOUBLE PRECISION,
        longitude DOUBLE PRECISION,
        geom GEOMETRY(Point, 4326),
        status VARCHAR(20) DEFAULT 'ACTIVE',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_type ON marketplace_listings(type);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_marketplace_listings_commodity ON marketplace_listings(commodity);`);

    // 4. Administrator Accounts Table
    await client.query(`
      CREATE TABLE IF NOT EXISTS admins (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(255) NOT NULL DEFAULT 'Administrator',
        email VARCHAR(255) UNIQUE NOT NULL,
        mobile VARCHAR(50) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role VARCHAR(50) NOT NULL DEFAULT 'ADMIN',
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    await client.query(`
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ DEFAULT NULL;
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_admins_email ON admins(email);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_admins_mobile ON admins(mobile);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_admins_role ON admins(role);`);

    // 5. Notification Channel & Mandi Price Alert Additions
    await client.query(`
      ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS sms_enabled BOOLEAN DEFAULT FALSE;
      ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS voice_call_enabled BOOLEAN DEFAULT FALSE;
      ALTER TABLE notification_preferences ADD COLUMN IF NOT EXISTS daily_paid_cap INTEGER DEFAULT 2;
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS mandi_price_alerts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farmer_id UUID REFERENCES farmers(id) ON DELETE CASCADE,
        commodity VARCHAR(100) NOT NULL,
        state VARCHAR(100) DEFAULT '',
        market VARCHAR(150) DEFAULT '',
        direction VARCHAR(20) NOT NULL DEFAULT 'above',
        target_price NUMERIC(10, 2) NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        last_triggered_at TIMESTAMPTZ,
        last_triggered_price NUMERIC(10, 2),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_mandi_price_alerts_farmer ON mandi_price_alerts(farmer_id, is_active);
    `);

    console.log('✅ PostgreSQL Tables & Indexes Verified/Created Successfully.');
  } catch (err) {
    console.error('❌ Error during schema initialization:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  initDb
};
