const { query } = require('../backend/config/db');

async function checkStats() {
  const totalRes = await query('SELECT COUNT(*) as total, MAX(arrival_date)::text as max_date FROM market_prices');
  const maxDate = totalRes.rows[0].max_date;
  const countMax = await query('SELECT COUNT(*) as count FROM market_prices WHERE arrival_date = $1', [maxDate]);
  const syncLogRes = await query('SELECT * FROM market_sync_logs ORDER BY started_at DESC LIMIT 1');
  console.log('DB_STATS:', JSON.stringify({
    total: parseInt(totalRes.rows[0].total),
    max_date: maxDate,
    count_max: parseInt(countMax.rows[0].count),
    last_log: syncLogRes.rows[0] || null
  }, null, 2));
  process.exit(0);
}

checkStats().catch(err => {
  console.error(err);
  process.exit(1);
});
