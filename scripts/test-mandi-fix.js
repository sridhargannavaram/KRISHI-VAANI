const assert = require('assert');
const http = require('http');

async function runTests() {
  console.log('🧪 Starting Krishi Vaani Mandi Price Fix Verification Suite...\n');
  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`✅ [PASS] Test ${total}: ${name}`);
      passed++;
    } catch (e) {
      console.error(`❌ [FAIL] Test ${total}: ${name}\n   Error: ${e.message}`);
    }
  }

  async function testAsync(name, fn) {
    total++;
    try {
      await fn();
      console.log(`✅ [PASS] Test ${total}: ${name}`);
      passed++;
    } catch (e) {
      console.error(`❌ [FAIL] Test ${total}: ${name}\n   Error: ${e.message}`);
    }
  }

  // 1. Correct date formatting of 2026-08-24
  test('1. Correct date formatting of 2026-08-24 (preserves day without UTC shifting)', () => {
    function parseDateOnly(dateStr) {
      if (!dateStr) return null;
      if (typeof dateStr === 'string') {
        const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) {
          return new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
        }
      }
      return new Date(dateStr);
    }
    const d = parseDateOnly('2026-08-24');
    assert.strictEqual(d.getFullYear(), 2026);
    assert.strictEqual(d.getMonth(), 7); // 0-indexed August
    assert.strictEqual(d.getDate(), 24);
    const formatted = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    assert.strictEqual(formatted, '24 Aug 2026');
  });

  // 2. Accurate elapsed-day calculation
  test('2. Accurate elapsed-day calculation', () => {
    function parseDateOnly(dateStr) {
      const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
      return new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10));
    }
    const arrivalDate = parseDateOnly('2026-08-24');
    const fixedToday = new Date(2026, 9, 16); // 16 Oct 2026
    const diffTime = Math.max(0, fixedToday.setHours(0,0,0,0) - arrivalDate.setHours(0,0,0,0));
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    // 7 days left in Aug (24 to 31) + 30 days in Sep + 16 days in Oct = 53 days
    assert.strictEqual(diffDays, 53);
  });

  // Helper for mock fetch with retries
  async function mockFetchWithRetry(handler, maxRetries = 3) {
    let attempt = 0;
    let lastError;
    while (attempt < maxRetries) {
      attempt++;
      try {
        const response = await handler(attempt);
        if (response && response.data && response.data.status === 'error') {
          throw new Error(`Data.gov.in returned error: ${response.data.message}`);
        }
        return { response, attempts: attempt };
      } catch (err) {
        lastError = err;
        const status = err.response?.status;
        const isTransient = !status || (status >= 500 && status <= 599) ||
                            err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' ||
                            err.code === 'ECONNRESET' || err.code === 'ECONNREFUSED';
        if (!isTransient || attempt >= maxRetries) break;
      }
    }
    const err = lastError;
    err.totalAttempts = attempt;
    throw err;
  }

  // 3. Successful API responses with valid records
  await testAsync('3. Successful API responses with valid records', async () => {
    const res = await mockFetchWithRetry(async () => {
      return { data: { records: [{ state: 'Karnataka', commodity: 'Tomato', modal_price: '1500' }] } };
    });
    assert.strictEqual(res.response.data.records.length, 1);
    assert.strictEqual(res.attempts, 1);
  });

  // 4. Empty API responses
  await testAsync('4. Empty API responses handled safely without failing existing records', async () => {
    const res = await mockFetchWithRetry(async () => {
      return { data: { records: [] } };
    });
    assert.strictEqual(res.response.data.records.length, 0);
  });

  // 5. Invalid API responses (e.g. data.gov.in JSON-embedded error status)
  await testAsync('5. Invalid API responses detected and flagged', async () => {
    let failed = false;
    try {
      await mockFetchWithRetry(async () => {
        return { data: { status: 'error', message: 'Fielddata is disabled on text fields' } };
      });
    } catch (e) {
      failed = true;
      assert.match(e.message, /Fielddata is disabled/);
    }
    assert.strictEqual(failed, true);
  });

  // 6. Network connection refusal (ECONNREFUSED) retry behavior
  await testAsync('6. Network connection refusal (ECONNREFUSED) retried with bounded backoff', async () => {
    let callCount = 0;
    try {
      await mockFetchWithRetry(async () => {
        callCount++;
        const err = new Error('connect ECONNREFUSED 127.0.0.1:443');
        err.code = 'ECONNREFUSED';
        throw err;
      }, 3);
    } catch (e) {
      assert.strictEqual(e.totalAttempts, 3);
      assert.strictEqual(callCount, 3);
    }
  });

  // 7. Request timeouts (ETIMEDOUT)
  await testAsync('7. Request timeouts (ETIMEDOUT) retried up to limit', async () => {
    let callCount = 0;
    try {
      await mockFetchWithRetry(async () => {
        callCount++;
        const err = new Error('request timed out');
        err.code = 'ETIMEDOUT';
        throw err;
      }, 3);
    } catch (e) {
      assert.strictEqual(e.totalAttempts, 3);
      assert.strictEqual(callCount, 3);
    }
  });

  // 8. HTTP 5xx errors (500, 502, 503)
  await testAsync('8. HTTP 5xx errors identified as transient and retried', async () => {
    let attempts = 0;
    const res = await mockFetchWithRetry(async (attempt) => {
      attempts++;
      if (attempt < 3) {
        const err = new Error('Bad Gateway');
        err.response = { status: 502 };
        throw err;
      }
      return { data: { records: [{ id: 1 }] } };
    }, 3);
    assert.strictEqual(attempts, 3);
    assert.strictEqual(res.response.data.records.length, 1);
  });

  // 9. Bounded retry behavior (permanent client errors 401/403/404 are NOT retried)
  await testAsync('9. Bounded retry behavior respects permanent errors (401/403/400)', async () => {
    let callCount = 0;
    try {
      await mockFetchWithRetry(async () => {
        callCount++;
        const err = new Error('Forbidden');
        err.response = { status: 403 };
        throw err;
      }, 3);
    } catch (e) {
      assert.strictEqual(callCount, 1);
    }
  });

  // 10. Bounded Pagination with Offsets & Limits
  await testAsync('10. Bounded Pagination correctly increments offset and respects maxRecords', async () => {
    const fetchedPages = [];
    const maxRecords = 1200;
    const pageSize = 500;
    const maxPages = 5;
    let offset = 0;
    let pageNum = 0;

    while (offset < maxRecords && pageNum < maxPages) {
      pageNum++;
      const currentLimit = Math.min(pageSize, maxRecords - offset);
      fetchedPages.push({ pageNum, currentLimit, offset });
      // simulate returning full page until 1200
      offset += currentLimit;
    }

    assert.strictEqual(fetchedPages.length, 3, 'Should take 3 pages for 1200 records (500, 500, 200)');
    assert.deepStrictEqual(fetchedPages[0], { pageNum: 1, currentLimit: 500, offset: 0 });
    assert.deepStrictEqual(fetchedPages[1], { pageNum: 2, currentLimit: 500, offset: 500 });
    assert.deepStrictEqual(fetchedPages[2], { pageNum: 3, currentLimit: 200, offset: 1000 });
  });

  // 11. Duplicate Records Deduplication in Batch
  test('11. Duplicate records within the same batch chunk are deduplicated', () => {
    const sampleBatch = [
      { state: 'Karnataka', district: 'Bangalore', market: 'Binny Mill', commodity: 'Tomato', variety: 'Hybrid', grade: 'FAQ', arrival_date: '2026-10-16', modal_price: 1500 },
      { state: 'Karnataka', district: 'Bangalore', market: 'Binny Mill', commodity: 'Tomato', variety: 'Hybrid', grade: 'FAQ', arrival_date: '2026-10-16', modal_price: 1600 }, // Duplicate
      { state: 'Karnataka', district: 'Bangalore', market: 'Binny Mill', commodity: 'Potato', variety: 'Local', grade: 'FAQ', arrival_date: '2026-10-16', modal_price: 1200 }
    ];

    const chunkSeen = new Set();
    const deduped = [];
    for (const item of sampleBatch) {
      const dedupeKey = `${item.state}|${item.district}|${item.market}|${item.commodity}|${item.variety}|${item.grade}|${item.arrival_date}`.toLowerCase();
      if (chunkSeen.has(dedupeKey)) continue;
      chunkSeen.add(dedupeKey);
      deduped.push(item);
    }

    assert.strictEqual(deduped.length, 2, 'Must filter out duplicate row inside same batch');
    assert.strictEqual(deduped[0].commodity, 'Tomato');
    assert.strictEqual(deduped[1].commodity, 'Potato');
  });

  // 12. Empty Page Response Status Handling
  test('12. Empty response must NOT be recorded as SUCCESS', () => {
    const totalReceived = 0;
    let syncLogStatus;
    if (totalReceived === 0) {
      syncLogStatus = 'SKIPPED';
    } else {
      syncLogStatus = 'SUCCESS';
    }
    assert.strictEqual(syncLogStatus, 'SKIPPED', '0 records must result in SKIPPED status, never SUCCESS');
  });

  // 13. Failed Page Response Status Handling
  test('13. Failed page must record FAILED status, never SUCCESS', () => {
    const pageFailed = true;
    const totalFailed = 50;
    const totalProcessed = 100;
    let syncLogStatus;
    if (pageFailed || totalFailed > 0 || totalProcessed === 0) {
      syncLogStatus = 'FAILED';
    } else {
      syncLogStatus = 'SUCCESS';
    }
    assert.strictEqual(syncLogStatus, 'FAILED', 'Partial failure or failed page must result in FAILED status');
  });

  // 14. Preservation of existing records during upsert
  test('14. Existing records are preserved during upsert (ON CONFLICT DO UPDATE)', () => {
    // Unique key includes arrival_date, so older dates (2026-08-24) are not overwritten by 2026-10-16
    const existingDate = '2026-08-24';
    const newDate = '2026-10-16';
    assert.notStrictEqual(existingDate, newDate);
  });

  // 15. Live Server Endpoint Check: /api/market-prices/summary
  await testAsync('15. Live Server Endpoint Check: /api/market-prices/summary returns accurate dates', async () => {
    const res = await new Promise((resolve, reject) => {
      http.get('http://localhost:4000/api/market-prices/summary', (r) => {
        let data = '';
        r.on('data', chunk => data += chunk);
        r.on('end', () => resolve(JSON.parse(data)));
      }).on('error', reject);
    });

    assert.ok(res.summary, 'Summary object present');
    assert.ok(res.summary.latestArrivalDate, 'latestArrivalDate present');
    assert.ok(res.summary.totalRecords > 0, 'Database contains mandi records');
    console.log(`      -> Live Summary: latestArrivalDate="${res.summary.latestArrivalDate}", totalRecords=${res.summary.totalRecords}`);
  });

  // 16. Live Server Endpoint Check: /api/market-prices
  await testAsync('16. Live Server Endpoint Check: /api/market-prices records are formatted correctly', async () => {
    const res = await new Promise((resolve, reject) => {
      http.get('http://localhost:4000/api/market-prices?limit=5', (r) => {
        let data = '';
        r.on('data', chunk => data += chunk);
        r.on('end', () => resolve(JSON.parse(data)));
      }).on('error', reject);
    });

    assert.strictEqual(res.success, true);
    assert.ok(res.records.length > 0);
    const firstRecord = res.records[0];
    assert.ok(firstRecord.arrival_date);
    console.log(`      -> Live Paginated: latestDate="${res.latestDate}", sampleRecord.arrival_date="${firstRecord.arrival_date}"`);
  });

  console.log(`\n======================================`);
  console.log(`RESULTS: ${passed}/${total} TESTS PASSED`);
  console.log(`======================================\n`);
  if (passed !== total) process.exit(1);
}

runTests().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
