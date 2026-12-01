const { syncMandiData } = require('../backend/services/mandiSyncService');

async function main() {
  console.log('🚀 Initiating controlled live synchronization (1,000 records in 2 pages of 500)...');
  const startTime = Date.now();
  const result = await syncMandiData({ maxRecords: 1000, pageSize: 500, maxPages: 2 });
  const durationSec = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log('SYNC_RESULT:', JSON.stringify({ ...result, durationSec }, null, 2));
  process.exit(result.success ? 0 : 1);
}

main().catch(err => {
  console.error('Controlled sync crashed:', err);
  process.exit(1);
});
