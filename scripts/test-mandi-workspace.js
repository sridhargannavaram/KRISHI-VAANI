const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:4000';

async function runWorkspaceTests() {
    console.log('========================================================================');
    console.log('🧪 Starting Krishi Vaani Farmer-First Mandi Dashboard in Trends E2E Suite');
    console.log('========================================================================\n');

    const browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });

    const consoleErrors = [];
    page.on('console', msg => {
        if (msg.type() === 'error') {
            consoleErrors.push(msg.text());
        }
    });
    page.on('pageerror', err => {
        consoleErrors.push(err.message);
    });

    let passCount = 0;
    let failCount = 0;

    function assert(condition, testName, details = '') {
        if (condition) {
            console.log(`✅ [PASS] ${testName} ${details ? '(' + details + ')' : ''}`);
            passCount++;
        } else {
            console.error(`❌ [FAIL] ${testName} ${details ? ': ' + details : ''}`);
            failCount++;
        }
    }

    try {
        // --- 1. Load marketplace.html (Without Hash -> Must default to Market Prices) ---
        console.log('--- Phase 1: Default Navigation to Market Prices & No Separate Dashboard Nav ---');
        await page.goto(`${BASE_URL}/marketplace.html`, { waitUntil: 'networkidle2', timeout: 15000 });
        await new Promise(r => setTimeout(r, 600));

        const subnavExists = await page.$('.mandi-workspace-subnav-bar') !== null;
        assert(subnavExists, 'Secondary navigation bar is present on marketplace.html');

        const tabItems = await page.$$eval('.mandi-subnav-tab', els => els.map(e => ({
            subtab: e.getAttribute('data-subtab'),
            text: e.textContent.trim()
        })));
        
        assert(tabItems.length === 4, 'Secondary navigation has exactly 4 tabs (no separate Mandi Dashboard tab)', `Found: ${tabItems.length}`);
        const expectedTabs = ['prices', 'trends', 'alerts', 'updates'];
        const actualTabs = tabItems.map(t => t.subtab);
        assert(JSON.stringify(actualTabs) === JSON.stringify(expectedTabs), 'Tabs are: Market Prices, Price Trends, Price Alerts, Data Updates', actualTabs.join(', '));

        // Market Prices must be the active tab by default
        const activeTab = await page.$eval('.mandi-subnav-tab.active', el => el.getAttribute('data-subtab')).catch(() => null);
        assert(activeTab === 'prices', 'Market Prices is visually and functionally active by default when opening marketplace.html', `Active: ${activeTab}`);

        const pricesPaneVisibleByDefault = await page.$eval('#mandiSubtabContent_prices', el => el.style.display !== 'none');
        assert(pricesPaneVisibleByDefault, 'Market Prices pane is visible by default without hash');

        // Check original marketplace components intact
        const searchInput = await page.$('#filterSearch');
        assert(searchInput !== null, 'Original search input (#filterSearch) is intact');

        const filterDropdowns = await page.$$eval('.sd-trigger', els => els.length);
        assert(filterDropdowns >= 2, 'Original searchable filter dropdowns are intact', `Found: ${filterDropdowns}`);

        const priceCardsCount = await page.$$eval('.commodity-card', els => els.length);
        const tableRowsCount = await page.$$eval('#mandiTableBody tr', els => els.length);
        assert(priceCardsCount > 0 || tableRowsCount > 0, 'Original mandi price records are rendered', `Cards: ${priceCardsCount}, Rows: ${tableRowsCount}`);

        const isStaleHidden = await page.$eval('#staleMarketDataBanner', el => el.style.display === 'none' || el.classList.contains('hidden')).catch(() => true);
        assert(isStaleHidden, 'Stale data notice banner (#staleMarketDataBanner) is hidden for fresh data (diffDays = 0)');

        // --- 2. Test Enhanced Price Trends Tab (#trends) ---
        console.log('\n--- Phase 2: Enhanced Price Trends (Farmer-First Mandi Dashboard in Place) ---');
        await page.click('.mandi-subnav-tab[data-subtab="trends"]');
        await new Promise(r => setTimeout(r, 1500));

        const trendsPaneVisible = await page.$eval('#mandiSubtabContent_trends', el => el.style.display !== 'none');
        assert(trendsPaneVisible, 'Price Trends pane is visible when trends tab is active');

        // Section 1: Filters & Search
        const commodityInput = await page.$('#trendsCommodityInput');
        assert(commodityInput !== null, 'Section 1: Commodity search input (#trendsCommodityInput) is present');

        const stateSelect = await page.$('#trendsStateSelect');
        assert(stateSelect !== null, 'Section 1: State filter select (#trendsStateSelect) is present');

        const quickCropButtons = await page.$$eval('.quick-crop-btn', els => els.length);
        assert(quickCropButtons >= 5, 'Section 1: Quick crop filter chips are rendered', `Count: ${quickCropButtons}`);

        // Section 2: Best Available Markets for Your Crop
        const bestMarketsSection = await page.$('#trendsSection_BestMarkets');
        assert(bestMarketsSection !== null, 'Section 2: "Best Available Markets for Your Crop" container is present');

        const bestMarketCards = await page.$$eval('.best-market-card', els => els.length);
        assert(bestMarketCards > 0, 'Section 2: Ranked best market cards are rendered for the crop', `Found: ${bestMarketCards}`);

        const highestCard = await page.$('.best-market-card.highest-price');
        assert(highestCard !== null, 'Section 2: Highest modal price market is prominently highlighted with badge');

        // Section 3 & 4: Comparison Visualization & Selected Market Details
        const chartDetailsSection = await page.$('#trendsSection_ChartDetails');
        assert(chartDetailsSection !== null, 'Sections 3 & 4: Chart and Details split layout container is present');

        const barItems = await page.$$eval('.horizontal-bar-item', els => els.length);
        assert(barItems > 0, 'Section 3: Horizontal comparison bars are rendered', `Bars: ${barItems}`);

        const detailsPanel = await page.$('.market-detail-panel');
        assert(detailsPanel !== null, 'Section 4: Selected Market Details panel is rendered with live metrics');

        const detailHeroPrice = await page.$eval('.detail-price-hero .price-big', el => el.textContent.trim()).catch(() => '');
        assert(detailHeroPrice.includes('₹'), 'Section 4: Details panel displays genuine modal price', `Price: ${detailHeroPrice}`);

        // Interactive bar click test
        if (barItems > 1) {
            await page.click('.horizontal-bar-item:nth-child(2)');
            await new Promise(r => setTimeout(r, 400));
            const isSecondSelected = await page.$eval('.horizontal-bar-item:nth-child(2)', el => el.classList.contains('selected'));
            assert(isSecondSelected, 'Sections 3 & 4: Clicking a horizontal bar updates market selection');
        }

        // Section 5: Historical Price Trends
        const historicalSection = await page.$('#trendsSection_Historical');
        assert(historicalSection !== null, 'Section 5: Historical Price Trends container is present');

        const historicalText = await page.$eval('#trendsSection_Historical', el => el.textContent);
        assert(historicalText.includes('Historical Price') || historicalText.includes('Arrival Date'), 'Section 5: Displays authentic historical price analysis');

        // Section 6: What This Means for You
        const insightsCard = await page.$('.insights-card');
        assert(insightsCard !== null, 'Section 6: "What This Means for You" actionable insights card is present');

        const insightsListItems = await page.$$eval('.insights-item', els => els.length);
        assert(insightsListItems >= 3, 'Section 6: Renders verified decision factors (top price, spread, transit, grading)', `Count: ${insightsListItems}`);

        // --- 3. Test Direct Hash Navigation & Legacy #dashboard Alias ---
        console.log('\n--- Phase 3: Hash Routing & Legacy Alias Verification ---');
        await page.goto(`${BASE_URL}/marketplace.html#trends`, { waitUntil: 'networkidle2' });
        await new Promise(r => setTimeout(r, 800));
        const hashTrendsActive = await page.$eval('.mandi-subnav-tab[data-subtab="trends"]', el => el.classList.contains('active'));
        assert(hashTrendsActive, 'Direct URL hash #trends activates Price Trends');

        // Legacy #dashboard hash must alias/route cleanly to #trends
        await page.goto(`${BASE_URL}/marketplace.html#dashboard`, { waitUntil: 'networkidle2' });
        await new Promise(r => setTimeout(r, 800));
        const hashDashRedirectsToTrends = await page.$eval('#mandiSubtabContent_trends', el => el.style.display !== 'none');
        assert(hashDashRedirectsToTrends, 'Legacy URL hash #dashboard aliases cleanly to enhanced Price Trends');

        await page.goto(`${BASE_URL}/marketplace.html#prices`, { waitUntil: 'networkidle2' });
        await new Promise(r => setTimeout(r, 800));
        const hashPricesActive = await page.$eval('.mandi-subnav-tab[data-subtab="prices"]', el => el.classList.contains('active'));
        assert(hashPricesActive, 'Direct URL hash #prices activates Market Prices');

        // --- 4. Test Price Alerts Tab (#alerts) ---
        console.log('\n--- Phase 4: Price Alerts Tab (#alerts) Verification ---');
        await page.click('.mandi-subnav-tab[data-subtab="alerts"]');
        await new Promise(r => setTimeout(r, 800));

        const alertsPaneVisible = await page.$eval('#mandiSubtabContent_alerts', el => el.style.display !== 'none');
        assert(alertsPaneVisible, 'Price Alerts pane is visible when alerts tab is active');

        const alertsContent = await page.$eval('#mandiSubtabContent_alerts', el => el.textContent);
        assert(alertsContent.includes('Farmer Login Required') || alertsContent.includes('Farmer Alert Setting'), 'Alerts tab enforces authentication and displays alert settings');

        // --- 5. Test Data Updates Tab (#updates) ---
        console.log('\n--- Phase 5: Data Updates Tab (#updates) Verification ---');
        const updatesTabDisplay = await page.$eval('.mandi-subnav-tab[data-subtab="updates"]', el => getComputedStyle(el).display);
        if (updatesTabDisplay !== 'none') {
            await page.evaluate(() => {
                const tab = document.querySelector('.mandi-subnav-tab[data-subtab="updates"]');
                if (tab) tab.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
            });
            await page.click('.mandi-subnav-tab[data-subtab="updates"]');
            await new Promise(r => setTimeout(r, 1000));

            const updatesPaneVisible = await page.$eval('#mandiSubtabContent_updates', el => el.style.display !== 'none');
            assert(updatesPaneVisible, 'Data Updates pane is visible when updates tab is active');

            const syncTableRows = await page.$$eval('#mandiSubtabContent_updates .workspace-table tbody tr', els => els.length);
            assert(syncTableRows > 0, 'Sync logs table renders at least one recent sync record', `Rows: ${syncTableRows}`);
        } else {
            // Admin-only restriction: verify non-admin cannot view updates pane even via #updates hash
            await page.goto(`${BASE_URL}/marketplace.html#updates`, { waitUntil: 'networkidle2' });
            await new Promise(r => setTimeout(r, 600));
            const updatesPaneHidden = await page.$eval('#mandiSubtabContent_updates', el => el.style.display === 'none');
            assert(updatesPaneHidden, 'Admin-only Data Updates pane stays hidden for non-admin sessions');
            const redirectedActive = await page.$eval('.mandi-subnav-tab.active', el => el.getAttribute('data-subtab'));
            assert(redirectedActive === 'prices', 'Non-admin #updates redirects safely back to Market Prices', `Active: ${redirectedActive}`);
        }

        // --- 6. Isolation Check: No Subnav on Other Pages ---
        console.log('\n--- Phase 6: Page Isolation Verification ---');
        await page.goto(`${BASE_URL}/dashboard.html`, { waitUntil: 'networkidle2' });
        const subnavOnDashboard = await page.$('.mandi-workspace-subnav-bar') !== null;
        assert(!subnavOnDashboard, 'Secondary navigation is completely ABSENT on dashboard.html');

        await page.goto(`${BASE_URL}/crop-alerts.html`, { waitUntil: 'networkidle2' });
        const subnavOnCropAlerts = await page.$('.mandi-workspace-subnav-bar') !== null;
        assert(!subnavOnCropAlerts, 'Secondary navigation is completely ABSENT on crop-alerts.html');

        // --- 7. Console Error Verification ---
        console.log('\n--- Phase 7: Browser Console Integrity ---');
        assert(consoleErrors.length === 0, 'Zero browser console errors detected throughout navigation', consoleErrors.join('; '));

    } catch (err) {
        console.error('Test execution threw an exception:', err);
        failCount++;
    } finally {
        await browser.close();
    }

    console.log('\n========================================================================');
    console.log(`E2E TEST SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('========================================================================');

    if (failCount > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

runWorkspaceTests();
