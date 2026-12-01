const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:4000';

async function runStateComparisonTests() {
    console.log('========================================================================');
    console.log('🧪 Starting Krishi Vaani State-Wise Real Bar Chart E2E Test Suite');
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
        // --- 1. Load Price Trends Page directly via #trends ---
        console.log('\n--- Test 1: Navigation to Price Trends & Placement Verification ---');
        await page.goto(`${BASE_URL}/marketplace.html#trends`, { waitUntil: 'networkidle2', timeout: 15000 });
        await new Promise(r => setTimeout(r, 1500));

        // Check if State Comparison section exists
        const stateCompEl = await page.$('#trendsSection_StateComparison');
        assert(stateCompEl !== null, '#trendsSection_StateComparison exists in the DOM');

        // Check DOM ordering: .trends-filter-card -> #trendsSection_StateComparison -> #trendsSection_BestMarkets
        const domOrder = await page.evaluate(() => {
            const container = document.getElementById('mandiSubtabContent_trends');
            if (!container) return null;
            const filterCard = container.querySelector('.trends-filter-card');
            const stateComp = document.getElementById('trendsSection_StateComparison');
            const bestMarkets = document.getElementById('trendsSection_BestMarkets');

            if (!filterCard || !stateComp || !bestMarkets) return { error: 'One or more elements missing' };

            const isStateCompAfterFilter = (filterCard.compareDocumentPosition(stateComp) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
            const isBestMarketsAfterStateComp = (stateComp.compareDocumentPosition(bestMarkets) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

            return { isStateCompAfterFilter, isBestMarketsAfterStateComp };
        });

        assert(domOrder && domOrder.isStateCompAfterFilter, 'State Comparison is placed below the filter card');
        assert(domOrder && domOrder.isBestMarketsAfterStateComp, 'State Comparison is placed above the Best Markets section');

        // Check Card Title and Subtitle
        console.log('\n--- Test 2: Card Header & Subtitle Verification ---');
        const headerInfo = await page.evaluate(() => {
            const h3 = document.querySelector('#trendsSection_StateComparison .state-comparison-title-group h3');
            const subtitle = document.querySelector('#trendsSection_StateComparison .state-comparison-subtitle');
            return {
                titleText: h3 ? h3.textContent.trim() : '',
                subtitleText: subtitle ? subtitle.textContent.trim() : ''
            };
        });

        assert(headerInfo.titleText.includes('State-wise Price Comparison'), 'Card title is "State-wise Price Comparison"', headerInfo.titleText);
        assert(headerInfo.subtitleText.includes("Compare the selected crop's modal prices across states."), 'Card subtitle matches specification', headerInfo.subtitleText);

        // Check Compact Summary Indicators
        console.log('\n--- Test 3: Compact Summary Indicators ---');
        const summaryIndicators = await page.evaluate(() => {
            const boxes = Array.from(document.querySelectorAll('#trendsSection_StateComparison .state-summary-box'));
            return boxes.map(b => ({
                label: b.querySelector('.state-summary-label')?.textContent.trim() || '',
                val: b.querySelector('.state-summary-val')?.textContent.trim() || '',
                sub: b.querySelector('.state-summary-sub')?.textContent.trim() || ''
            }));
        });

        assert(summaryIndicators.length === 3, 'Found 3 compact summary indicators', `Count: ${summaryIndicators.length}`);
        const highestBox = summaryIndicators.find(b => b.label.toLowerCase().includes('highest'));
        const lowestBox = summaryIndicators.find(b => b.label.toLowerCase().includes('lowest'));
        const countBox = summaryIndicators.find(b => b.label.toLowerCase().includes('states with data') || b.label.toLowerCase().includes('states'));

        assert(highestBox && highestBox.val.includes('₹'), 'Highest modal price indicator displays valid rupee figure', highestBox?.val);
        assert(lowestBox && lowestBox.val.includes('₹'), 'Lowest modal price indicator displays valid rupee figure', lowestBox?.val);
        assert(countBox && countBox.val.includes('States'), 'States count indicator displays total comparable states', countBox?.val);

        // Check Real Horizontal Bar Chart & Legend
        console.log('\n--- Test 4: Real Horizontal Bar Chart, Axes & Legend ---');
        const legendItems = await page.evaluate(() => {
            const items = Array.from(document.querySelectorAll('#trendsSection_StateComparison .state-legend-item'));
            return items.map(el => el.textContent.trim());
        });
        assert(legendItems.length >= 3, 'Chart has legend indicating Highest, Lowest, and Other States', legendItems.join(' | '));

        const chartInspect = await page.evaluate(() => {
            const canvas = document.getElementById('statePriceBarChart');
            if (!canvas) return { error: 'Canvas #statePriceBarChart not found' };
            const chart = typeof Chart !== 'undefined' ? Chart.getChart(canvas) : null;
            if (!chart) return { error: 'Chart.js instance not attached to canvas' };

            const dataset = chart.data.datasets[0];
            return {
                chartType: chart.config.type,
                indexAxis: chart.config.options?.indexAxis,
                labels: chart.data.labels,
                data: dataset.data,
                bgColors: dataset.backgroundColor,
                borderColors: dataset.borderColor,
                xScaleMin: chart.scales.x?.min,
                xScaleTitle: chart.config.options?.scales?.x?.title?.text,
                hasSharedXAxis: Boolean(chart.scales.x),
                hasYAxis: Boolean(chart.scales.y),
                pluginsCount: (chart.config.plugins || []).length
            };
        });

        assert(!chartInspect.error, 'Real Chart.js instance is initialized on #statePriceBarChart', chartInspect.error);
        assert(chartInspect.chartType === 'bar' && chartInspect.indexAxis === 'y', 'Chart is a proper horizontal bar chart (type: bar, indexAxis: y)');
        assert(chartInspect.hasSharedXAxis, 'Chart has shared numeric X-axis');
        assert(chartInspect.hasYAxis, 'Chart has Y-axis for state names');
        assert(chartInspect.labels && chartInspect.labels.length > 0, 'Chart displays state names along Y-axis', `States: ${chartInspect.labels.length}`);

        // Check colors: highest is green, lowest is amber/orange, others neutral
        const maxPrice = Math.max(...chartInspect.data);
        const minPrice = Math.min(...chartInspect.data);
        const maxIndex = chartInspect.data.indexOf(maxPrice);
        const minIndex = chartInspect.data.indexOf(minPrice);

        const highestColor = chartInspect.bgColors[maxIndex];
        const lowestColor = chartInspect.bgColors[minIndex];
        const neutralColors = chartInspect.bgColors.filter((c, idx) => idx !== maxIndex && idx !== minIndex);

        assert(highestColor === '#16a34a' || highestColor === '#22c55e', 'Highest price bar is highlighted in green', highestColor);
        assert(lowestColor === '#f59e0b' || lowestColor === '#d97706', 'Lowest price bar is highlighted in contrasting amber/orange', lowestColor);
        assert(neutralColors.every(c => c === '#94a3b8' || c === '#4B6372'), 'Other state bars use consistent neutral shade', neutralColors[0]);

        // Check Sorting (Default: Descending)
        console.log('\n--- Test 5: Sorting Control Verification ---');
        let isSortedDesc = true;
        for (let i = 0; i < chartInspect.data.length - 1; i++) {
            if (chartInspect.data[i] < chartInspect.data[i + 1]) {
                isSortedDesc = false;
                break;
            }
        }
        assert(isSortedDesc, 'Initial chart order is sorted by highest price first (descending)');

        // Change sort to "Lowest price first"
        await page.select('#statePriceSortSelect', 'asc');
        await new Promise(r => setTimeout(r, 600));

        const chartAscData = await page.evaluate(() => {
            const canvas = document.getElementById('statePriceBarChart');
            const chart = typeof Chart !== 'undefined' ? Chart.getChart(canvas) : null;
            return chart ? chart.data.datasets[0].data : [];
        });

        let isSortedAsc = true;
        for (let i = 0; i < chartAscData.length - 1; i++) {
            if (chartAscData[i] > chartAscData[i + 1]) {
                isSortedAsc = false;
                break;
            }
        }
        assert(isSortedAsc, 'Selecting "Lowest price first" sorts chart in ascending order', chartAscData.slice(0, 3).join(', '));

        // Switch back to descending
        await page.select('#statePriceSortSelect', 'desc');
        await new Promise(r => setTimeout(r, 600));

        // Test 6: "View all states" toggle
        console.log('\n--- Test 6: View All States Toggle ---');
        const toggleExists = await page.$('.state-view-toggle-btn') !== null;
        if (toggleExists) {
            const initialCount = chartInspect.labels.length;
            assert(initialCount <= 10, 'Initial display limits states to at most 10', `Showing: ${initialCount}`);

            // Click View all states
            await page.click('.state-view-toggle-btn');
            await new Promise(r => setTimeout(r, 600));

            const expandedCount = await page.evaluate(() => {
                const canvas = document.getElementById('statePriceBarChart');
                const chart = typeof Chart !== 'undefined' ? Chart.getChart(canvas) : null;
                return chart ? chart.data.labels.length : 0;
            });
            assert(expandedCount >= initialCount, 'Clicking "View all states" expands chart bars', `Count: ${expandedCount}`);

            // Click collapse
            await page.click('.state-view-toggle-btn');
            await new Promise(r => setTimeout(r, 600));
            const collapsedCount = await page.evaluate(() => {
                const canvas = document.getElementById('statePriceBarChart');
                const chart = typeof Chart !== 'undefined' ? Chart.getChart(canvas) : null;
                return chart ? chart.data.labels.length : 0;
            });
            assert(collapsedCount <= 10, 'Clicking toggle again collapses back to top 10', `Count: ${collapsedCount}`);
        }

        // Test 7: Dynamic Crop Selection (Quick Crops)
        console.log('\n--- Test 7: Dynamic Crop Selection (Onion, Wheat) ---');
        // Click Onion Quick Crop
        await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('.quick-crop-btn'));
            const onionBtn = btns.find(b => b.textContent.trim().toLowerCase() === 'onion');
            if (onionBtn) onionBtn.click();
        });
        await new Promise(r => setTimeout(r, 1200));

        const onionChartLabels = await page.evaluate(() => {
            const canvas = document.getElementById('statePriceBarChart');
            const chart = typeof Chart !== 'undefined' ? Chart.getChart(canvas) : null;
            return chart ? chart.data.labels : [];
        });
        assert(onionChartLabels.length > 0, 'Selecting "Onion" updates State Comparison Chart with real Onion data', `States: ${onionChartLabels.length}`);

        // Click Wheat Quick Crop
        await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('.quick-crop-btn'));
            const wheatBtn = btns.find(b => b.textContent.trim().toLowerCase() === 'wheat');
            if (wheatBtn) wheatBtn.click();
        });
        await new Promise(r => setTimeout(r, 1200));

        const wheatChartLabels = await page.evaluate(() => {
            const canvas = document.getElementById('statePriceBarChart');
            const chart = typeof Chart !== 'undefined' ? Chart.getChart(canvas) : null;
            return chart ? chart.data.labels : [];
        });
        assert(wheatChartLabels.length > 0, 'Selecting "Wheat" updates State Comparison Chart with real Wheat data', `States: ${wheatChartLabels.length}`);

        // Test 8: District Filter Notice
        console.log('\n--- Test 8: District Filter Limitation Notice ---');
        await page.evaluate(() => {
            const distInput = document.getElementById('trendsDistrictInput');
            if (distInput) {
                distInput.value = 'Pune';
                window.trendsSetDistrict('Pune');
            }
        });
        await new Promise(r => setTimeout(r, 1200));

        const districtNotice = await page.evaluate(() => {
            const notice = document.querySelector('#trendsSection_StateComparison .state-district-notice');
            return notice ? notice.textContent.trim() : null;
        });

        assert(districtNotice !== null && districtNotice.includes('District Filter Active'), 'District filter limitation notice is shown when district filter is active', districtNotice?.substring(0, 80));

        // Reset filters
        await page.evaluate(() => window.trendsResetFilters());
        await new Promise(r => setTimeout(r, 1200));

        // Test 9: Mobile Viewport Rendering
        console.log('\n--- Test 9: Mobile Viewport Rendering ---');
        await page.setViewport({ width: 375, height: 812 });
        await new Promise(r => setTimeout(r, 600));

        const mobileOk = await page.evaluate(() => {
            const card = document.querySelector('#trendsSection_StateComparison .state-comparison-card');
            const canvas = document.getElementById('statePriceBarChart');
            if (!card || !canvas) return false;
            const cardRect = card.getBoundingClientRect();
            const canvasRect = canvas.getBoundingClientRect();
            return cardRect.width <= 375 && canvasRect.width <= cardRect.width;
        });
        assert(mobileOk, 'State-wise real bar chart resizes cleanly on 375px mobile viewport');

        // Reset viewport
        await page.setViewport({ width: 1440, height: 900 });

        // Test 10: Preservation of Existing Pages
        console.log('\n--- Test 10: Preservation of Existing Pages & Zero Errors ---');
        await page.goto(`${BASE_URL}/marketplace.html#prices`, { waitUntil: 'networkidle2', timeout: 15000 });
        await new Promise(r => setTimeout(r, 600));

        const marketPricesTable = await page.$('#mandiPricesTable, .mandi-price-table, table') !== null;
        assert(marketPricesTable, 'Market Prices page remains fully functional and preserves its table');

        assert(consoleErrors.length === 0, 'No console errors detected during tests', consoleErrors.join('; '));

    } catch (err) {
        console.error('Fatal error during test execution:', err);
        failCount++;
    } finally {
        await browser.close();
    }

    console.log('\n========================================================================');
    console.log(`🏁 Test Summary: ${passCount} PASSED, ${failCount} FAILED`);
    console.log('========================================================================');

    process.exit(failCount > 0 ? 1 : 0);
}

runStateComparisonTests();
