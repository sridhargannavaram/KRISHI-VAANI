/**
 * Database Initialization Script for KRISHI VAANI
 * Runs schema creation and coordinates backfill once during setup / migrations.
 * Usage: node scripts/init-db.js
 */

require('dotenv').config();
require('dotenv').config({ path: require('path').resolve(__dirname, '../backend/.env') });

const { initDb, pool } = require('../backend/config/db');
const { backfillMarketCoordinates } = require('../backend/services/geocodingService');

async function main() {
  console.log('🚀 Running KRISHI VAANI database initialization script...');
  try {
    await initDb();
    console.log('✅ Schema and base indexes successfully verified/created.');

    // Composite index for fast 5-day notifications isolation & history queries
    const compositeIndexSql = `CREATE INDEX IF NOT EXISTS idx_in_app_notifications_farmer_created ON in_app_notifications(farmer_id, created_at DESC);`;
    console.log('⚡ Ensuring composite index on in_app_notifications:');
    console.log('   Statement:', compositeIndexSql);
    await pool.query(compositeIndexSql);
    console.log('✅ Composite index on in_app_notifications(farmer_id, created_at DESC) active.');

    console.log('🌍 Running market coordinates backfill...');
    await backfillMarketCoordinates();
    console.log('✅ Market coordinates backfill completed.');
  } catch (err) {
    console.error('❌ Error initializing database:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
    console.log('🔒 Database pool closed.');
  }
}

main();
