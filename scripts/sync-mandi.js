const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../backend/.env') });

const { syncMandiData } = require('../backend/services/mandiSyncService');
const { query, pool } = require('../backend/config/db');

async function main() {
  console.log('🌾 Krishi Vaani - Standalone Mandi Sync Script');
  console.log('Environment loaded from:', path.resolve(__dirname, '../backend/.env'));

  // 1. Check current newest arrival_date in database
  let beforeArrivalDate = 'None';
  let beforeCount = 0;
  try {
    const r1 = await query('SELECT MAX(arrival_date) as max_date, COUNT(*) as cnt FROM market_prices');
    beforeArrivalDate = r1.rows[0]?.max_date ? new Date(r1.rows[0].max_date).toISOString().split('T')[0] : 'None';
    beforeCount = parseInt(r1.rows[0]?.cnt || '0', 10);
  } catch(e) {
    console.warn('Could not query current arrival_date:', e.message);
  }

  console.log(`📊 DB Status before sync: ${beforeCount} total records | Newest arrival_date: ${beforeArrivalDate}`);

  // 2. Run syncMandiData
  console.log('🚀 Executing syncMandiData()...');
  const syncResult = await syncMandiData(6000);
  console.log('Sync Result:', JSON.stringify(syncResult, null, 2));

  // 3. Check newest arrival_date and count after sync
  let afterArrivalDate = beforeArrivalDate;
  let afterCount = beforeCount;
  try {
    const r2 = await query('SELECT MAX(arrival_date) as max_date, COUNT(*) as cnt FROM market_prices');
    afterArrivalDate = r2.rows[0]?.max_date ? new Date(r2.rows[0].max_date).toISOString().split('T')[0] : 'None';
    afterCount = parseInt(r2.rows[0]?.cnt || '0', 10);
  } catch(e) {
    console.warn('Could not query arrival_date after sync:', e.message);
  }

  const inserted = syncResult.processed || (afterCount - beforeCount) || 0;
  console.log('----------------------------------------------------');
  console.log(`Records inserted/updated: ${inserted}`);
  console.log(`Previous newest arrival_date: ${beforeArrivalDate}`);
  console.log(`Newest arrival_date in database: ${afterArrivalDate}`);
  console.log('----------------------------------------------------');

  // Close DB pool so process exits cleanly
  if (pool && typeof pool.end === 'function') {
    try { await pool.end(); } catch(e) {}
  }

  if (!syncResult.success) {
    console.error(`SYNC FAILED: ${syncResult.error || 'Unknown error'}`);
    process.exit(1);
  }

  process.exit(0);
}

main().catch(async (err) => {
  console.error('Fatal error during mandi sync script:', err);
  if (pool && typeof pool.end === 'function') {
    try { await pool.end(); } catch(e) {}
  }
  process.exit(1);
});
