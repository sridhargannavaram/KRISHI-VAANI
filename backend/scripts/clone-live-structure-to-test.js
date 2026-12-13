const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { resolveTargetConnection } = require('./migrate-farm-accounts');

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

async function cloneLiveStructureToTest() {
  const testUrl = resolveTargetConnection('test');
  const liveUrl = (process.env.DATABASE_URL || '').trim();
  if (!liveUrl) {
    throw new Error('DATABASE_URL is required to read table structure.');
  }

  const livePool = new Pool({ connectionString: liveUrl, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });
  const testPool = new Pool({ connectionString: testUrl, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 15000 });

  let tablesMeta = [];
  let colsMeta = [];
  let consMeta = [];
  let idxsMeta = [];
  let seqMeta = [];

  // STRICT READ-ONLY catalog inspection on live database — NO row data read!
  const lc = await livePool.connect();
  try {
    await lc.query('BEGIN TRANSACTION READ ONLY');

    tablesMeta = (await lc.query(`
      SELECT c.relname AS tbl
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND pg_get_userbyid(c.relowner) = 'postgres'
      ORDER BY c.relname
    `)).rows;

    colsMeta = (await lc.query(`
      SELECT c.relname AS tbl,
             a.attname AS col,
             format_type(a.atttypid, a.atttypmod) AS typ,
             a.attnotnull AS not_null,
             pg_get_expr(d.adbin, d.adrelid) AS def_expr
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid
      LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND pg_get_userbyid(c.relowner) = 'postgres'
        AND a.attnum > 0
        AND NOT a.attisdropped
      ORDER BY c.relname, a.attnum
    `)).rows;

    seqMeta = (await lc.query(`
      SELECT c.relname AS seq_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind = 'S'
        AND pg_get_userbyid(c.relowner) = 'postgres'
      ORDER BY c.relname
    `)).rows;

    consMeta = (await lc.query(`
      SELECT tc.relname AS tbl,
             con.conname,
             con.contype,
             pg_get_constraintdef(con.oid) AS def
      FROM pg_constraint con
      JOIN pg_class tc ON tc.oid = con.conrelid
      WHERE con.connamespace = 'public'::regnamespace
        AND pg_get_userbyid(tc.relowner) = 'postgres'
      ORDER BY CASE con.contype WHEN 'p' THEN 1 WHEN 'u' THEN 2 WHEN 'c' THEN 3 WHEN 'f' THEN 4 ELSE 5 END,
               tc.relname, con.conname
    `)).rows;

    idxsMeta = (await lc.query(`
      SELECT tablename AS tbl, indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = ANY($1)
        AND indexname NOT IN (
          SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace
        )
      ORDER BY tablename, indexname
    `, [tablesMeta.map(r => r.tbl)])).rows;

    await lc.query('COMMIT');
  } finally {
    lc.release();
    await livePool.end();
  }

  // Apply structure ONLY onto disposable TEST_DATABASE_URL
  const tc = await testPool.connect();
  try {
    await tc.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
    await tc.query('CREATE EXTENSION IF NOT EXISTS postgis');

    for (const s of seqMeta) {
      await tc.query(`CREATE SEQUENCE IF NOT EXISTS public."${s.seq_name}"`);
    }

    const colsByTbl = new Map();
    for (const c of colsMeta) {
      if (!colsByTbl.has(c.tbl)) colsByTbl.set(c.tbl, []);
      colsByTbl.get(c.tbl).push(c);
    }

    const pksByTbl = new Map();
    for (const con of consMeta.filter(x => x.contype === 'p')) {
      pksByTbl.set(con.tbl, con);
    }

    // 1. Create tables (or add any missing columns if base farmers/farm_plots already existed)
    for (const { tbl } of tablesMeta) {
      const cols = colsByTbl.get(tbl) || [];
      const pk = pksByTbl.get(tbl);
      const colDefs = cols.map(c => {
        const defClause = c.def_expr ? ` DEFAULT ${c.def_expr}` : '';
        const nullClause = c.not_null ? ' NOT NULL' : '';
        return `"${c.col}" ${c.typ}${nullClause}${defClause}`;
      });
      if (pk) {
        colDefs.push(`CONSTRAINT "${pk.conname}" ${pk.def}`);
      }
      await tc.query(`CREATE TABLE IF NOT EXISTS public."${tbl}" (\n  ${colDefs.join(',\n  ')}\n)`);

      for (const c of cols) {
        const defClause = c.def_expr ? ` DEFAULT ${c.def_expr}` : '';
        await tc.query(`ALTER TABLE public."${tbl}" ADD COLUMN IF NOT EXISTS "${c.col}" ${c.typ}${defClause}`);
      }
    }

    // 2. Apply unique, check, and foreign-key constraints cleanly (if absent)
    for (const con of consMeta.filter(x => x.contype !== 'p')) {
      const exists = await tc.query(
        `SELECT 1 FROM pg_constraint WHERE conrelid = $1::regclass AND conname = $2 LIMIT 1`,
        [`public.${con.tbl}`, con.conname]
      );
      if (exists.rowCount === 0) {
        await tc.query(`ALTER TABLE public."${con.tbl}" ADD CONSTRAINT "${con.conname}" ${con.def}`);
      }
    }

    // 3. Apply non-constraint indexes
    for (const idx of idxsMeta) {
      const safeDef = idx.indexdef
        .replace(/^CREATE UNIQUE INDEX /i, 'CREATE UNIQUE INDEX IF NOT EXISTS ')
        .replace(/^CREATE INDEX /i, 'CREATE INDEX IF NOT EXISTS ');
      await tc.query(safeDef);
    }

    return {
      clonedTablesCount: tablesMeta.length,
      tables: tablesMeta.map(r => r.tbl),
      constraintsCount: consMeta.length,
      indexesCount: idxsMeta.length
    };
  } finally {
    tc.release();
    await testPool.end();
  }
}

if (require.main === module) {
  cloneLiveStructureToTest()
    .then(res => console.log('STRUCTURE_CLONED:', JSON.stringify(res)))
    .catch(err => {
      console.error('STRUCTURE_CLONE_FAILED:', err.message);
      process.exit(1);
    });
}

module.exports = { cloneLiveStructureToTest };
