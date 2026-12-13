const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');

const candidateEnvs = [
  path.resolve(__dirname, '..', '.env'),
  path.resolve(process.cwd(), 'backend', '.env'),
  path.resolve(process.cwd(), '.env')
];
for (const envPath of candidateEnvs) {
  if (fs.existsSync(envPath)) {
    require('dotenv').config({ path: envPath });
  }
}

function extractProjectInfo(connStr) {
  const u = new URL(String(connStr || '').trim());
  const user = decodeURIComponent(u.username || '');
  const um = user.match(/^postgres\.([a-z0-9]+)$/i);
  const hm = u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i);
  return {
    host: u.hostname,
    port: u.port || '5432',
    db: u.pathname.replace(/^\//, ''),
    ref: (um && um[1]) || (hm && hm[1]) || null
  };
}

function resolveTargetConnection(targetMode) {
  const liveUrl = (process.env.DATABASE_URL || '').trim();
  const testUrl = (process.env.TEST_DATABASE_URL || '').trim();

  if (targetMode === 'test') {
    if (!testUrl) {
      throw new Error('SAFETY ABORT: TEST_DATABASE_URL is missing. Refusing to run test migration.');
    }
    if (liveUrl) {
      if (testUrl === liveUrl) {
        throw new Error('SAFETY ABORT: TEST_DATABASE_URL matches DATABASE_URL.');
      }
      const a = extractProjectInfo(liveUrl);
      const b = extractProjectInfo(testUrl);
      if ((a.ref && b.ref && a.ref === b.ref) || (a.host === b.host && a.db === b.db && (!a.ref || !b.ref))) {
        throw new Error('SAFETY ABORT: TEST_DATABASE_URL points to the same Supabase project/database as DATABASE_URL.');
      }
    }
    return testUrl;
  }

  throw new Error(`Unsupported target mode "${targetMode}". Pass --target=test for disposable test DB migration.`);
}

async function runMigration(connectionString) {
  const migDir = path.resolve(__dirname, '..', 'migrations');
  const files = fs.readdirSync(migDir).filter(f => /^\d+.*\.sql$/i.test(f)).sort();
  if (files.length === 0) {
    throw new Error('No SQL migration files found in backend/migrations.');
  }

  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes('supabase') ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 15000
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const verRes = await client.query("SELECT current_setting('server_version_num')::int AS ver_num");
    const verNum = verRes.rows[0].ver_num;
    if (verNum < 150000) {
      throw new Error(`PostgreSQL 15+ required (found server_version_num=${verNum}).`);
    }

    await client.query("SELECT pg_advisory_xact_lock(hashtext('kv_farm_accounts_mig_runner'))");

    const applied = [];
    let schemaMigExists = false;
    const smCheck = await client.query(
      `SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists`
    );
    schemaMigExists = Boolean(smCheck.rows[0]?.exists);

    for (const file of files) {
      const version = file.replace(/\.sql$/i, '');
      const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');

      let recorded = null;
      if (schemaMigExists) {
        const res = await client.query(
          `SELECT script_checksum FROM schema_migrations WHERE version = $1 LIMIT 1`,
          [version]
        );
        recorded = res.rows[0] || null;
      }

      if (recorded) {
        if (recorded.script_checksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for ${version} (stored=${recorded.script_checksum}, file=${checksum})`
          );
        }
        applied.push({ version, status: 'already_applied', checksum });
        continue;
      }

      await client.query(sql);
      schemaMigExists = true;
      await client.query(
        `INSERT INTO schema_migrations (version, script_checksum)
         VALUES ($1, $2)
         ON CONFLICT (version) DO NOTHING`,
        [version, checksum]
      );
      applied.push({ version, status: 'applied', checksum });
    }

    await client.query('COMMIT');
    return {
      ok: true,
      pgVersionNum: verNum,
      applied,
      version: applied[applied.length - 1]?.version,
      checksum: applied[applied.length - 1]?.checksum
    };
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  const argTarget = process.argv.find(a => a.startsWith('--target='));
  const targetMode = argTarget ? argTarget.split('=')[1] : '';
  const connStr = resolveTargetConnection(targetMode);
  runMigration(connStr)
    .then(res => {
      console.log('MIGRATION_OK:', JSON.stringify(res));
    })
    .catch(err => {
      console.error('MIGRATION_FAILED:', err.message);
      process.exit(1);
    });
}

module.exports = {
  extractProjectInfo,
  resolveTargetConnection,
  runMigration
};
