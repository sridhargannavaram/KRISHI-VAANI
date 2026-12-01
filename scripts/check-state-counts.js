const { query } = require('../backend/config/db');

async function checkAllCommodities() {
  const comms = await query('SELECT DISTINCT commodity FROM market_prices ORDER BY commodity');
  console.log('Total distinct commodities in DB:', comms.rows.length);
  
  for (const row of comms.rows) {
    const c = row.commodity;
    const res = await query(`
      WITH latest_market_prices AS (
        SELECT DISTINCT ON (state, market)
          state, market, district, commodity, variety, modal_price, min_price, max_price, arrival_date, price_unit
        FROM market_prices
        WHERE LOWER(commodity) = LOWER($1) AND modal_price > 0
        ORDER BY state, market, arrival_date DESC
      )
      SELECT COUNT(DISTINCT state) as state_count FROM latest_market_prices
    `, [c]);
    
    const count = parseInt(res.rows[0].state_count, 10);
    console.log(`Commodity: ${c.padEnd(25)} -> ${count} states`);
  }
  process.exit(0);
}
checkAllCommodities();
