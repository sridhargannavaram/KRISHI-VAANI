const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const axios = require('axios');

const { resolveTargetConnection, runMigration } = require('../backend/scripts/migrate-farm-accounts');
const testUrl = resolveTargetConnection('test');
process.env.DATABASE_URL = testUrl;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'test';
process.env.ALERTGUARD_DRY_RUN = 'true';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_minimum_32_characters_12345';
process.env.CRON_SECRET = process.env.CRON_SECRET || 'test_tls_cron_secret_12345';

const db = require('../backend/config/db');
const app = require('../backend/server');
const newsRoutes = require('../backend/routes/news');
const subsidiesSync = require('../backend/services/subsidiesSyncService');

assert.strictEqual(db.pool.options.connectionString, testUrl, 'Tests must run strictly on TEST_DATABASE_URL');

// ---------- Minimal Pure-Node X.509 v3 Certificate Generator (zero OpenSSL CLI dependency) ----------
function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
function derTag(tag, content) {
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(content);
  return Buffer.concat([Buffer.from([tag]), derLen(buf.length), buf]);
}
function derSeq(...items) {
  return derTag(0x30, Buffer.concat(items));
}
function derSet(...items) {
  return derTag(0x31, Buffer.concat(items));
}
function derInt(numOrBuf) {
  let buf = Buffer.isBuffer(numOrBuf)
    ? numOrBuf
    : Buffer.from(BigInt(numOrBuf).toString(16).padStart(2, '0').replace(/^([a-f0-9])([a-f0-9]{2})*$/i, (m) => (m.length % 2 ? `0${m}` : m)), 'hex');
  if (buf.length === 0) buf = Buffer.from([0]);
  if (buf[0] & 0x80) buf = Buffer.concat([Buffer.from([0]), buf]);
  return derTag(0x02, buf);
}
function derBitString(buf) {
  return derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
}
function derOctet(buf) {
  return derTag(0x04, buf);
}
function derUtcTime(date) {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return derTag(0x17, Buffer.from(`${yy}${mm}${dd}${hh}${mi}${ss}Z`, 'ascii'));
}
function derName(cn) {
  const oidCN = Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]);
  return derSeq(derSet(derSeq(oidCN, derTag(0x0c, Buffer.from(cn, 'utf8')))));
}
function derToPem(derBuf, label = 'CERTIFICATE') {
  const b64 = derBuf.toString('base64').match(/.{1,64}/g).join('\n');
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`;
}

const OID_SHA256_RSA = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]);
const ALG_SHA256_RSA = derSeq(OID_SHA256_RSA, Buffer.from([0x05, 0x00]));

function buildX509Cert({
  subjectCn,
  issuerCn,
  publicKey,
  signingPrivateKey,
  serial,
  notBefore,
  notAfter,
  isCa = false,
  sanDns = null,
  sanIp = null
}) {
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const extensions = [];

  // basicConstraints (2.5.29.19) critical=true
  const oidBasicConstraints = Buffer.from([0x06, 0x03, 0x55, 0x1d, 0x13]);
  const bcValue = isCa ? derSeq(Buffer.from([0x01, 0x01, 0xff])) : derSeq();
  extensions.push(derSeq(oidBasicConstraints, Buffer.from([0x01, 0x01, 0xff]), derOctet(bcValue)));

  if (sanDns || sanIp) {
    const oidSan = Buffer.from([0x06, 0x03, 0x55, 0x1d, 0x11]);
    const sanItems = [];
    if (sanDns) sanItems.push(derTag(0x82, Buffer.from(sanDns, 'ascii')));
    if (sanIp) {
      const ipBytes = Buffer.from(sanIp.split('.').map(n => Number(n)));
      sanItems.push(derTag(0x87, ipBytes));
    }
    extensions.push(derSeq(oidSan, derOctet(derSeq(...sanItems))));
  }

  const tbs = derSeq(
    derTag(0xa0, derInt(2)), // v3
    derInt(serial),
    ALG_SHA256_RSA,
    derName(issuerCn),
    derSeq(derUtcTime(notBefore), derUtcTime(notAfter)),
    derName(subjectCn),
    spkiDer,
    derTag(0xa3, derSeq(...extensions))
  );

  const signature = crypto.sign('RSA-SHA256', tbs, signingPrivateKey);
  return derToPem(derSeq(tbs, ALG_SHA256_RSA, derBitString(signature)));
}

function generateTestPki() {
  const now = Date.now();
  const pastStart = new Date(now - 3600 * 1000);
  const futureEnd = new Date(now + 7 * 24 * 3600 * 1000);
  const expiredStart = new Date(now - 30 * 24 * 3600 * 1000);
  const expiredEnd = new Date(now - 24 * 3600 * 1000);

  const caKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const caCertPem = buildX509Cert({
    subjectCn: 'KrishiVaani Test Root CA',
    issuerCn: 'KrishiVaani Test Root CA',
    publicKey: caKeys.publicKey,
    signingPrivateKey: caKeys.privateKey,
    serial: 1001,
    notBefore: pastStart,
    notAfter: futureEnd,
    isCa: true
  });

  const validKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const validCertPem = buildX509Cert({
    subjectCn: 'localhost',
    issuerCn: 'KrishiVaani Test Root CA',
    publicKey: validKeys.publicKey,
    signingPrivateKey: caKeys.privateKey,
    serial: 1002,
    notBefore: pastStart,
    notAfter: futureEnd,
    isCa: false,
    sanDns: 'localhost',
    sanIp: '127.0.0.1'
  });

  const expiredKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const expiredCertPem = buildX509Cert({
    subjectCn: 'localhost',
    issuerCn: 'KrishiVaani Test Root CA',
    publicKey: expiredKeys.publicKey,
    signingPrivateKey: caKeys.privateKey,
    serial: 1003,
    notBefore: expiredStart,
    notAfter: expiredEnd,
    isCa: false,
    sanDns: 'localhost',
    sanIp: '127.0.0.1'
  });

  const selfKeys = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const selfCertPem = buildX509Cert({
    subjectCn: 'localhost',
    issuerCn: 'Untrusted Self Signed Entity',
    publicKey: selfKeys.publicKey,
    signingPrivateKey: selfKeys.privateKey,
    serial: 1004,
    notBefore: pastStart,
    notAfter: futureEnd,
    isCa: false,
    sanDns: 'localhost',
    sanIp: '127.0.0.1'
  });

  return {
    caCertPem,
    validKeyPem: validKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    validCertPem,
    expiredKeyPem: expiredKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    expiredCertPem,
    selfKeyPem: selfKeys.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    selfCertPem
  };
}

async function startServer(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, port };
}

async function stopServer(server) {
  if (!server) return;
  await new Promise((resolve) => server.close(() => resolve()));
}

async function cleanupLocksInDb() {
  await db.pool.query(
    `DELETE FROM seasonal_cache WHERE key = ANY($1::text[])`,
    [['subsidies_sync_lock_v1', 'news_sync_cron_lock_v1', 'newsdata_lock_v1_en', 'newsdata_lock_v1_hi', 'newsdata_lock_v1_te']]
  );
}

async function main() {
  await runMigration(testUrl);
  await cleanupLocksInDb();

  const results = [];
  const pki = generateTestPki();
  const serversToClose = [];
  const origPoolQuery = db.pool.query.bind(db.pool);
  const origAxiosGet = axios.get;

  try {
    // 1. Strict TLS agent defaults & no rejectUnauthorized:false on gov/news HTTP clients
    assert.strictEqual(subsidiesSync.govIpv4Agent.options.rejectUnauthorized, true, 'govIpv4Agent must enforce rejectUnauthorized: true');
    const subsidiesSrc = fs.readFileSync(path.join(__dirname, '../backend/services/subsidiesSyncService.js'), 'utf8');
    const newsSrc = fs.readFileSync(path.join(__dirname, '../backend/routes/news.js'), 'utf8');
    assert(!/rejectUnauthorized\s*:\s*false/i.test(subsidiesSrc), 'subsidiesSyncService must not contain rejectUnauthorized: false');
    assert(!/rejectUnauthorized\s*:\s*false/i.test(newsSrc), 'news.js must not contain rejectUnauthorized: false');
    assert(!/NODE_TLS_REJECT_UNAUTHORIZED/i.test(subsidiesSrc) && !/NODE_TLS_REJECT_UNAUTHORIZED/i.test(newsSrc), 'Must not weaken global Node TLS verification');
    results.push({ test: '1_strict_tls_config_no_bypass', pass: true });

    // 2. Valid TLS cert succeeds and preserves PIB RSS response parsing
    const validRssXml = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
      <item>
        <title>PM-KISAN 22nd Installment Released for Farmers</title>
        <link>https://pib.gov.in/PressReleasePage.aspx?PRID=999001</link>
        <description>Rs 2000 installment release update for PM-KISAN registered beneficiaries.</description>
        <pubDate>Tue, 29 Dec 2026 06:00:00 GMT</pubDate>
      </item>
    </channel></rss>`;
    const validHttps = await startServer(https.createServer({ key: pki.validKeyPem, cert: pki.validCertPem }, (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/xml' });
      res.end(validRssXml);
    }));
    serversToClose.push(validHttps.server);

    const validCaAgent = new https.Agent({ ca: pki.caCertPem, rejectUnauthorized: true });
    const okFetch = await subsidiesSync.fetchWithRetry(`https://127.0.0.1:${validHttps.port}/RssMain.aspx`, 3, { httpsAgent: validCaAgent });
    assert.strictEqual(okFetch.ok, true, `Valid CA-signed TLS server should succeed: ${okFetch.error}`);
    assert.strictEqual(okFetch.status, 200);
    const parsedItems = subsidiesSync.parsePibRssItems(okFetch.data);
    assert.strictEqual(parsedItems.length, 1);
    assert.strictEqual(parsedItems[0].url, 'https://pib.gov.in/PressReleasePage.aspx?PRID=999001');
    results.push({ test: '2_valid_tls_gov_fetch_and_rss_parsing', pass: true });

    // 3. Invalid / untrusted self-signed cert rejected cleanly (no bypass, no HTTP fallback)
    const selfHttps = await startServer(https.createServer({ key: pki.selfKeyPem, cert: pki.selfCertPem }, (_req, res) => {
      res.writeHead(200);
      res.end('should-not-trust');
    }));
    serversToClose.push(selfHttps.server);

    const selfReject = await subsidiesSync.fetchWithRetry(`https://127.0.0.1:${selfHttps.port}/`, 3, { httpsAgent: validCaAgent });
    assert.strictEqual(selfReject.ok, false, 'Self-signed certificate must be rejected');
    assert.strictEqual(selfReject.tlsError, true, `Expected tlsError=true, got: ${JSON.stringify(selfReject)}`);
    assert.strictEqual(selfReject.attemptsTried, 1, 'TLS cert failure should fail fast without retrying or HTTP fallback');
    results.push({ test: '3_self_signed_cert_rejected', pass: true, error: selfReject.error });

    // 4. Expired certificate rejected even when signed by trusted CA
    const expiredHttps = await startServer(https.createServer({ key: pki.expiredKeyPem, cert: pki.expiredCertPem }, (_req, res) => {
      res.writeHead(200);
      res.end('should-not-trust-expired');
    }));
    serversToClose.push(expiredHttps.server);

    const expiredReject = await subsidiesSync.fetchWithRetry(`https://127.0.0.1:${expiredHttps.port}/`, 3, { httpsAgent: validCaAgent });
    assert.strictEqual(expiredReject.ok, false, 'Expired certificate must be rejected');
    assert.strictEqual(expiredReject.tlsError, true, `Expected tlsError=true for expired cert, got: ${JSON.stringify(expiredReject)}`);
    results.push({ test: '4_expired_cert_rejected', pass: true, error: expiredReject.error });

    // 5. No insecure HTTP URLs or HTTPS->HTTP downgrade redirects
    let plainHttpHits = 0;
    const plainHttpTarget = await startServer(http.createServer((_req, res) => {
      plainHttpHits++;
      res.writeHead(200);
      res.end('insecure-http-content');
    }));
    serversToClose.push(plainHttpTarget.server);

    const directHttpBlocked = await subsidiesSync.fetchWithRetry(`http://127.0.0.1:${plainHttpTarget.port}/`, 3);
    assert.strictEqual(directHttpBlocked.ok, false);
    assert.strictEqual(directHttpBlocked.error, 'insecure_protocol_blocked');
    assert.strictEqual(plainHttpHits, 0, 'Plain HTTP target must never be contacted');

    const redirectDowngradeHttps = await startServer(https.createServer({ key: pki.validKeyPem, cert: pki.validCertPem }, (_req, res) => {
      res.writeHead(302, { Location: `http://127.0.0.1:${plainHttpTarget.port}/downgraded` });
      res.end();
    }));
    serversToClose.push(redirectDowngradeHttps.server);

    const downgradeBlocked = await subsidiesSync.fetchWithRetry(`https://127.0.0.1:${redirectDowngradeHttps.port}/start`, 3, { httpsAgent: validCaAgent });
    assert.strictEqual(downgradeBlocked.ok, false, 'HTTPS->HTTP downgrade redirect must be blocked');
    assert.strictEqual(downgradeBlocked.error, 'insecure_redirect_blocked');
    assert.strictEqual(downgradeBlocked.attemptsTried, 1, 'Insecure HTTP redirect should fail immediately');
    assert.strictEqual(plainHttpHits, 0, 'Insecure HTTP redirect destination must never be requested');
    results.push({ test: '5_insecure_http_and_downgrade_redirect_blocked', pass: true });

    // 6. News and Subsidies lock acquisition + lock ownership release on TEST_DATABASE_URL
    const subLock = await subsidiesSync.acquireSubsidySyncLease({ timeoutMs: 5000 });
    assert.strictEqual(subLock.acquired, true);
    assert(typeof subLock.lockToken === 'string' && subLock.lockToken.length >= 16);

    const wrongSubRelease = await subsidiesSync.releaseSubsidySyncLease('wrong_attacker_token_123');
    assert.strictEqual(wrongSubRelease.released, false, 'Non-owner must NOT release subsidy lock');

    const contendedSubLock = await subsidiesSync.acquireSubsidySyncLease({ timeoutMs: 5000 });
    assert.strictEqual(contendedSubLock.acquired, false);
    assert.strictEqual(contendedSubLock.reason, 'lock_held');

    const rightSubRelease = await subsidiesSync.releaseSubsidySyncLease(subLock.lockToken);
    assert.strictEqual(rightSubRelease.released, true, 'Owner must release subsidy lock cleanly');

    const newsHelpers = newsRoutes._newsSyncTestHelpers;
    const newsCronLock = await newsHelpers.acquireNewsSyncCronLock({ timeoutMs: 5000 });
    assert.strictEqual(newsCronLock.acquired, true);
    const wrongNewsRelease = await newsHelpers.releaseNewsSyncCronLock('wrong_news_token');
    assert.strictEqual(wrongNewsRelease.released, false, 'Non-owner must NOT release news cron lock');
    const rightNewsRelease = await newsHelpers.releaseNewsSyncCronLock(newsCronLock.lockToken);
    assert.strictEqual(rightNewsRelease.released, true);

    const poolLock = await newsHelpers.acquireNewsDataLease('hi', { timeoutMs: 5000 });
    assert.strictEqual(poolLock.acquired, true);
    const wrongPoolRelease = await newsHelpers.releaseNewsDataLease('hi', 'wrong_pool_token');
    assert.strictEqual(wrongPoolRelease.released, false, 'Non-owner must NOT release newsdata lease');
    const rightPoolRelease = await newsHelpers.releaseNewsDataLease('hi', poolLock.lockToken);
    assert.strictEqual(rightPoolRelease.released, true);
    results.push({ test: '6_lock_acquire_and_ownership_verification_live_db', pass: true });

    // 7. Active lock contention prevents second job execution (News + Subsidies)
    const apiSrv = await startServer(http.createServer(app));
    serversToClose.push(apiSrv.server);
    const apiBase = `http://127.0.0.1:${apiSrv.port}`;

    let govHttpCallsDuringTest = 0;
    axios.get = async (url, cfg) => {
      const u = String(url || '');
      if (u.startsWith(apiBase)) return origAxiosGet(url, cfg);
      govHttpCallsDuringTest++;
      return origAxiosGet(url, cfg);
    };

    const heldSub = await subsidiesSync.acquireSubsidySyncLease({ timeoutMs: 5000, ttlSeconds: 60 });
    assert.strictEqual(heldSub.acquired, true);
    const subSyncHeld = await origAxiosGet(`${apiBase}/api/subsidies/sync-cron`, {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      validateStatus: () => true
    });
    assert.strictEqual(subSyncHeld.status, 200);
    assert.strictEqual(subSyncHeld.data.status, 'SKIPPED_LOCKED');
    assert.strictEqual(govHttpCallsDuringTest, 0, 'Contended subsidy lock must prevent job work');
    await subsidiesSync.releaseSubsidySyncLease(heldSub.lockToken);

    const heldNews = await newsHelpers.acquireNewsSyncCronLock({ timeoutMs: 5000 });
    assert.strictEqual(heldNews.acquired, true);
    const newsSyncHeld = await origAxiosGet(`${apiBase}/api/news/sync-cron`, {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      validateStatus: () => true
    });
    assert.strictEqual(newsSyncHeld.status, 200);
    assert.strictEqual(newsSyncHeld.data.status, 'SKIPPED_LOCKED');
    await newsHelpers.releaseNewsSyncCronLock(heldNews.lockToken);
    results.push({ test: '7_concurrent_lock_contention_blocks_second_job', pass: true });

    // 8. Database failure fails closed (NEVER acquires lock / NEVER runs cron -> HTTP 503)
    db.pool.query = async (sql, params = []) => {
      const s = String(sql || '');
      if (s.includes('INSERT INTO seasonal_cache')) {
        const err = new Error('connect ECONNREFUSED 127.0.0.1:5432');
        err.code = 'ECONNREFUSED';
        throw err;
      }
      return origPoolQuery(sql, params);
    };

    const subLockDbErr = await subsidiesSync.acquireSubsidySyncLease({ timeoutMs: 1000 });
    assert.strictEqual(subLockDbErr.acquired, false, 'Subsidy lock must FAIL CLOSED on DB error');
    assert.strictEqual(subLockDbErr.dbAvailable, false);
    assert.strictEqual(subLockDbErr.reason, 'db_error');

    const newsLockDbErr = await newsHelpers.acquireNewsSyncCronLock({ timeoutMs: 1000 });
    assert.strictEqual(newsLockDbErr.acquired, false, 'News cron lock must FAIL CLOSED on DB error');
    assert.strictEqual(newsLockDbErr.dbAvailable, false);
    assert.strictEqual(newsLockDbErr.reason, 'db_error');

    const poolLeaseDbErr = await newsHelpers.acquireNewsDataLease('en', { timeoutMs: 1000 });
    assert.strictEqual(poolLeaseDbErr.acquired, false, 'NewsData pool lease must FAIL CLOSED on DB error');
    assert.strictEqual(poolLeaseDbErr.dbAvailable, false);
    assert.strictEqual(poolLeaseDbErr.reason, 'db_error');

    govHttpCallsDuringTest = 0;
    const subCronDbErrResp = await origAxiosGet(`${apiBase}/api/subsidies/sync-cron`, {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      validateStatus: () => true
    });
    assert.strictEqual(subCronDbErrResp.status, 503, 'Subsidies sync-cron must return 503 on fail-closed DB lock failure');
    assert.strictEqual(subCronDbErrResp.data.success, false);
    assert.strictEqual(subCronDbErrResp.data.status, 'LOCK_UNAVAILABLE');
    assert.strictEqual(govHttpCallsDuringTest, 0, 'Fail-closed subsidy cron must execute zero upstream fetches');

    const newsCronDbErrResp = await origAxiosGet(`${apiBase}/api/news/sync-cron`, {
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      validateStatus: () => true
    });
    assert.strictEqual(newsCronDbErrResp.status, 503, 'News sync-cron must return 503 on fail-closed DB lock failure');
    assert.strictEqual(newsCronDbErrResp.data.success, false);
    assert.strictEqual(newsCronDbErrResp.data.status, 'LOCK_UNAVAILABLE');
    results.push({ test: '8_db_failure_fails_closed_blocks_execution', pass: true });

    // 9. Lock acquisition timeout fails closed cleanly without executing protected work
    db.pool.query = async (sql, params = []) => {
      const s = String(sql || '');
      if (s.includes('INSERT INTO seasonal_cache')) {
        return new Promise(() => {}); // Hang indefinitely until timeout fires
      }
      return origPoolQuery(sql, params);
    };

    const subTimeout = await subsidiesSync.runDailySubsidiesSync({ triggerSource: 'test', lockTimeoutMs: 60 });
    assert.strictEqual(subTimeout.status, 'LOCK_UNAVAILABLE');
    assert(/timed out/i.test(subTimeout.reason), `Expected timeout reason, got: ${subTimeout.reason}`);

    const newsTimeout = await newsHelpers.runDailyNewsSync({ triggerSource: 'test', lockTimeoutMs: 60 });
    assert.strictEqual(newsTimeout.status, 'LOCK_UNAVAILABLE');
    assert(/timed out/i.test(newsTimeout.reason), `Expected timeout reason, got: ${newsTimeout.reason}`);
    results.push({ test: '9_lock_timeout_fails_closed', pass: true });

    // Restore real DB pool.query for remaining live DB tests
    db.pool.query = origPoolQuery;

    // 10. Expired lock recovery in TEST_DATABASE_URL (stale dead lock recovered; dead token cannot release new owner)
    await db.pool.query(
      `INSERT INTO seasonal_cache (key, payload, expires_at)
       VALUES ($1, $2::jsonb, NOW() - INTERVAL '5 seconds'),
              ($3, $4::jsonb, NOW() - INTERVAL '5 seconds')
       ON CONFLICT (key) DO UPDATE SET payload = EXCLUDED.payload, expires_at = EXCLUDED.expires_at`,
      [
        'subsidies_sync_lock_v1',
        JSON.stringify({ locked: true, lockToken: 'dead_worker_sub_token' }),
        'news_sync_cron_lock_v1',
        JSON.stringify({ locked: true, lockToken: 'dead_worker_news_token' })
      ]
    );
    const recoveredSub = await subsidiesSync.acquireSubsidySyncLease({ timeoutMs: 5000 });
    const recoveredNews = await newsHelpers.acquireNewsSyncCronLock({ timeoutMs: 5000 });
    assert.strictEqual(recoveredSub.acquired, true, 'Expired subsidy lock must be recoverable');
    assert.strictEqual(recoveredNews.acquired, true, 'Expired news cron lock must be recoverable');
    assert.strictEqual((await subsidiesSync.releaseSubsidySyncLease('dead_worker_sub_token')).released, false);
    assert.strictEqual((await newsHelpers.releaseNewsSyncCronLock('dead_worker_news_token')).released, false);
    assert.strictEqual((await subsidiesSync.releaseSubsidySyncLease(recoveredSub.lockToken)).released, true);
    assert.strictEqual((await newsHelpers.releaseNewsSyncCronLock(recoveredNews.lockToken)).released, true);
    results.push({ test: '10_expired_lock_recovery_and_stale_token_isolation', pass: true });

    // 11. Job failure inside protected block still releases owned lock cleanly (Subsidies + News)
    subsidiesSync._clearInMemoryCacheForTests();
    let simulatedSubFailure = false;
    db.pool.query = async (sql, params = []) => {
      const s = String(sql || '');
      const k = String(params[0] || '');
      if (s.includes('INSERT INTO seasonal_cache') && k === 'subsidies_sync_status_v1') {
        simulatedSubFailure = true;
        throw new Error('simulated_subsidy_save_boom');
      }
      return origPoolQuery(sql, params);
    };
    axios.get = async (url, cfg) => {
      const u = String(url || '');
      if (u.startsWith(apiBase)) return origAxiosGet(url, cfg);
      return { status: 200, data: '<html><body>ok</body></html>', headers: {} };
    };
    await subsidiesSync.runDailySubsidiesSync({ triggerSource: 'test', lockTimeoutMs: 5000 });
    assert.strictEqual(simulatedSubFailure, true);
    db.pool.query = origPoolQuery;
    const subLockAfterFailure = await db.pool.query(
      `SELECT key FROM seasonal_cache WHERE key = 'subsidies_sync_lock_v1'`
    );
    assert.strictEqual(subLockAfterFailure.rowCount, 0, 'Subsidy lock must be released in finally even when sync fails');

    let simulatedNewsFailure = false;
    db.pool.query = async (sql, params = []) => {
      const s = String(sql || '');
      const k = String(params[0] || '');
      if (s.includes('INSERT INTO seasonal_cache') && k === 'news_sync_status_v1') {
        simulatedNewsFailure = true;
        throw new Error('simulated_news_status_save_boom');
      }
      return origPoolQuery(sql, params);
    };
    await newsHelpers.runDailyNewsSync({ triggerSource: 'test', lockTimeoutMs: 5000, warmTranslations: false });
    assert.strictEqual(simulatedNewsFailure, true);
    db.pool.query = origPoolQuery;
    const newsLockAfterFailure = await db.pool.query(
      `SELECT key FROM seasonal_cache WHERE key = 'news_sync_cron_lock_v1'`
    );
    assert.strictEqual(newsLockAfterFailure.rowCount, 0, 'News cron lock must be released in finally even when sync throws');
    results.push({ test: '11_job_failure_releases_owned_lock_cleanly', pass: true });

    // 12. Existing transient retry & HTTP 503->200 recovery preserved under strict TLS
    axios.get = origAxiosGet;
    let retryHits = 0;
    const flakyHttps = await startServer(https.createServer({ key: pki.validKeyPem, cert: pki.validCertPem }, (_req, res) => {
      retryHits++;
      if (retryHits < 3) {
        res.writeHead(503);
        res.end('temporary overload');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body><h1>PM-KISAN Portal OK</h1></body></html>');
    }));
    serversToClose.push(flakyHttps.server);

    const flakyOk = await subsidiesSync.fetchWithRetry(`https://127.0.0.1:${flakyHttps.port}/`, 3, { httpsAgent: validCaAgent });
    assert.strictEqual(flakyOk.ok, true);
    assert.strictEqual(flakyOk.attemptsTried, 3, 'Transient 503 must preserve 3-attempt retry behavior');
    assert(flakyOk.portalContentHash && flakyOk.portalContentHash.length === 16);
    results.push({ test: '12_transient_http_retry_and_digest_preserved', pass: true });

    // 13. NewsData pool lease fail-closed & shared lock ownership invariant
    const origHttpsGet = https.get;
    let newsDataUpstreamCalls = 0;
    https.get = (...args) => {
      newsDataUpstreamCalls++;
      return origHttpsGet(...args);
    };
    const origUseNewsData = process.env.USE_NEWSDATA_API;
    const origNewsDataKey = process.env.NEWSDATA_API_KEY;
    process.env.USE_NEWSDATA_API = 'true';
    process.env.NEWSDATA_API_KEY = 'pub_test_dummy_key_for_lock_check';
    db.pool.query = async (sql, params = []) => {
      const s = String(sql || '');
      if (s.includes('INSERT INTO seasonal_cache')) {
        const err = new Error('connect ECONNREFUSED 127.0.0.1:5432');
        err.code = 'ECONNREFUSED';
        throw err;
      }
      if (s.includes('SELECT payload FROM seasonal_cache')) {
        return { rows: [], rowCount: 0 };
      }
      return origPoolQuery(sql, params);
    };
    try {
      const rNewsDbErr = await origAxiosGet(`${apiBase}/api/news?lang=en&fresh=1`, { validateStatus: () => true });
      assert(rNewsDbErr.status === 503 || rNewsDbErr.status === 200);
      assert.strictEqual(newsDataUpstreamCalls, 0, 'Fail-closed NewsData lease must not call upstream NewsData.io on DB error');
    } finally {
      https.get = origHttpsGet;
      db.pool.query = origPoolQuery;
      if (origUseNewsData === undefined) delete process.env.USE_NEWSDATA_API;
      else process.env.USE_NEWSDATA_API = origUseNewsData;
      if (origNewsDataKey === undefined) delete process.env.NEWSDATA_API_KEY;
      else process.env.NEWSDATA_API_KEY = origNewsDataKey;
    }
    assert(fs.readFileSync(path.join(__dirname, '../backend/services/seasonalLockService.js'), 'utf8').includes('lockToken'));
    results.push({ test: '13_newsdata_fail_closed_and_ownership_invariant', pass: true });

    console.log(JSON.stringify({ ok: true, passed: results.length, results }, null, 2));
  } finally {
    db.pool.query = origPoolQuery;
    axios.get = origAxiosGet;
    await cleanupLocksInDb().catch(() => {});
    for (const s of serversToClose) {
      await stopServer(s).catch(() => {});
    }
    await db.pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('❌ TLS and Cron Lock Reliability tests failed:', err);
  process.exit(1);
});
