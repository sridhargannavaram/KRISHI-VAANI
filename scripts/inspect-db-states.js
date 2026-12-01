const { query } = require('../backend/config/db');

async function inspectDb() {
  try {
    const totalStatesRes = await query('SELECT COUNT(DISTINCT state) as count, array_agg(DISTINCT state ORDER BY state) as states FROM market_prices');
    console.log('Total distinct states in database:', totalStatesRes.rows[0].count);
    console.log('All states in database:', totalStatesRes.rows[0].states);

    const commsRes = await query(`
      SELECT 
        commodity, 
        COUNT(*) as rows, 
        COUNT(DISTINCT state) as states_count, 
        COUNT(DISTINCT CASE WHEN modal_price > 0 THEN state END) as valid_states_count 
      FROM market_prices 
      GROUP BY commodity 
      ORDER BY states_count DESC 
      LIMIT 20
    `);
    console.log('\nTop 20 commodities by states:');
    console.table(commsRes.rows);

    const tomatoStates = await query(`
      SELECT state, COUNT(*) as count, ROUND(AVG(modal_price)::numeric, 0) as avg_modal
      FROM market_prices
      WHERE LOWER(commodity) = 'tomato' AND modal_price > 0
      GROUP BY state
      ORDER BY avg_modal DESC
    `);
    console.log('\nTomato states with modal_price > 0:', tomatoStates.rows.length);
    console.table(tomatoStates.rows);

    const onionStates = await query(`
      SELECT state, COUNT(*) as count, ROUND(AVG(modal_price)::numeric, 0) as avg_modal
      FROM market_prices
      WHERE LOWER(commodity) = 'onion' AND modal_price > 0
      GROUP BY state
      ORDER BY avg_modal DESC
    `);
    console.log('\nOnion states with modal_price > 0:', onionStates.rows.length);
    console.table(onionStates.rows);

    const potatoStates = await query(`
      SELECT state, COUNT(*) as count, ROUND(AVG(modal_price)::numeric, 0) as avg_modal
      FROM market_prices
      WHERE LOWER(commodity) = 'potato' AND modal_price > 0
      GROUP BY state
      ORDER BY avg_modal DESC
    `);
    console.log('\nPotato states with modal_price > 0:', potatoStates.rows.length);
    console.table(potatoStates.rows);
    const aliasesRes = await query(`
      SELECT DISTINCT commodity 
      FROM market_prices 
      WHERE LOWER(commodity) LIKE '%tomato%' 
         OR LOWER(commodity) LIKE '%onion%' 
         OR LOWER(commodity) LIKE '%potato%'
    `);
    console.log('\nRelated commodities:');
    console.table(aliasesRes.rows);
  } catch (err) {
    console.error('Error during DB inspection:', err);
  } finally {
    process.exit(0);
  }
}

inspectDb();
