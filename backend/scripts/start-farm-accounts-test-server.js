const assert = require('assert');
const bcrypt = require('bcrypt');
const { resolveTargetConnection, runMigration } = require('./migrate-farm-accounts');

// Strictly isolate TEST_DATABASE_URL before loading db or server
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'local_test_jwt_secret_minimum_32_characters';

const db = require('../config/db');
const app = require('../server');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Server MUST run strictly on TEST_DATABASE_URL');

async function seedDemoTestFarmer() {
  const demoPhone = '9999000011';
  const existing = await db.query('SELECT id, name, phone FROM farmers WHERE phone = $1', [demoPhone]);
  let farmer = existing.rows[0];
  if (!farmer) {
    const hash = await bcrypt.hash('DemoFarm@2026', 10);
    const ins = await db.query(
      `INSERT INTO farmers (name, phone, password, city, state, is_active)
       VALUES ($1, $2, $3, $4, $5, true)
       RETURNING id, name, phone`,
      ['Demo Test Farmer', demoPhone, hash, 'Tumakuru', 'Karnataka']
    );
    farmer = ins.rows[0];
  }

  const plotCnt = await db.query('SELECT COUNT(*)::int AS cnt FROM farm_plots WHERE farmer_id = $1', [farmer.id]);
  if (plotCnt.rows[0].cnt === 0) {
    await db.query(
      `INSERT INTO farm_plots (farmer_id, name, crop_name, area_acres, geojson_polygon, center_lat, center_lng)
       VALUES ($1, 'North Field', 'Paddy', 2.5, '{}'::jsonb, 0, 0), ($1, 'Canal Plot', 'Ragi', 1.5, '{}'::jsonb, 0, 0)`,
      [farmer.id]
    );
  }
  return { demoPhone, farmer };
}

async function main() {
  const mig = await runMigration(testUrl);
  console.log('Test DB migrations:', mig.applied.map(m => `${m.version}:${m.status}`).join(', '));
  const { demoPhone, farmer } = await seedDemoTestFarmer();
  const port = Number(process.env.PORT || 4100);

  const server = app.listen(port, '127.0.0.1', () => {
    console.log('');
    console.log('==========================================================');
    console.log('Krishi Vaani Farm Accounts LOCAL TEST SERVER');
    console.log(`Database Target : TEST_DATABASE_URL (verified isolated)`);
    console.log(`URL             : http://127.0.0.1:${port}/login.html`);
    console.log(`Dashboard URL   : http://127.0.0.1:${port}/dashboard.html`);
    console.log(`Farm Accounts   : http://127.0.0.1:${port}/farm-accounts.html`);
    console.log(`Demo Login Phone: ${demoPhone}`);
    console.log(`Demo Password   : DemoFarm@2026`);
    console.log(`Demo Farmer ID  : ${farmer.id}`);
    console.log('Press Ctrl+C to stop.');
    console.log('==========================================================');
  });

  process.on('SIGINT', async () => {
    server.close();
    await db.pool.end().catch(() => {});
    process.exit(0);
  });
}

main().catch((err) => {
  console.error('Failed to start Farm Accounts test server:', err.message);
  process.exit(1);
});
