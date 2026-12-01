const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

(async () => {
    const browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    const consoleErrors = [];
    page.on('console', msg => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    console.log('--- 1. Navigating to Price Trends ---');
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto('http://localhost:4000/marketplace.html#trends', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));

    // Verify placement order
    const sectionOrder = await page.evaluate(() => {
        const parent = document.getElementById('priceTrendsWorkspace');
        if (!parent) return null;
        const children = Array.from(parent.children).map(c => c.id || c.className);
        return children;
    });
    console.log('Section order under #priceTrendsWorkspace:', sectionOrder);

    // Verify State-wise Price Comparison details for Tomato
    const tomatoStateInfo = await page.evaluate(() => {
        const card = document.querySelector('.state-comparison-card');
        const title = card ? card.querySelector('.state-comparison-title-group h3')?.textContent?.trim() : null;
        const summaryBoxes = Array.from(card.querySelectorAll('.state-summary-box')).map(b => ({
            label: b.querySelector('.state-summary-label')?.textContent?.trim(),
            val: b.querySelector('.state-summary-val')?.textContent?.trim(),
            sub: b.querySelector('.state-summary-sub')?.textContent?.trim()
        }));
        const legendItems = Array.from(card.querySelectorAll('.state-legend-item')).map(l => l.textContent?.trim());
        const sortOptions = Array.from(card.querySelectorAll('#statePriceSortSelect option')).map(o => ({
            val: o.value,
            text: o.textContent.trim(),
            selected: o.selected
        }));
        const chartCanvas = document.getElementById('statePriceBarChart');
        let chartMeta = null;
        if (window.Chart) {
            const chartInstance = Object.values(window.Chart.instances || {})[0];
            if (chartInstance) {
                chartMeta = {
                    type: chartInstance.config.type,
                    indexAxis: chartInstance.config.options.indexAxis,
                    labelsCount: chartInstance.data.labels.length,
                    labels: chartInstance.data.labels,
                    prices: chartInstance.data.datasets[0].data,
                    backgroundColors: chartInstance.data.datasets[0].backgroundColor,
                    borderColors: chartInstance.data.datasets[0].borderColor
                };
            }
        }
        return {
            title,
            summaryBoxes,
            legendItems,
            sortOptions,
            hasCanvas: !!chartCanvas,
            chartMeta
        };
    });

    console.log('\n--- 2. Tomato Vertical Chart Inspection ---');
    console.log('Title:', tomatoStateInfo.title);
    console.log('Summary Boxes:', JSON.stringify(tomatoStateInfo.summaryBoxes, null, 2));
    console.log('Legend:', JSON.stringify(tomatoStateInfo.legendItems, null, 2));
    console.log('Sort Options:', JSON.stringify(tomatoStateInfo.sortOptions, null, 2));
    if (tomatoStateInfo.chartMeta) {
        console.log('Chart Type:', tomatoStateInfo.chartMeta.type);
        console.log('IndexAxis (x = vertical bars):', tomatoStateInfo.chartMeta.indexAxis);
        console.log('Total States Rendered:', tomatoStateInfo.chartMeta.labelsCount);
        console.log('States:', tomatoStateInfo.chartMeta.labels);
        console.log('Sample background colors:', tomatoStateInfo.chartMeta.backgroundColors.slice(0, 3));
    }

    // Capture desktop screenshot of the state comparison card
    const cardEl = await page.$('.state-comparison-card');
    if (cardEl) {
        await cardEl.screenshot({ path: 'frontend/assets/images/state_comparison_vertical_desktop.png' });
        console.log('✅ Desktop screenshot saved: frontend/assets/images/state_comparison_vertical_desktop.png');
    }

    // Test Sorting to "State name A–Z"
    console.log('\n--- 3. Testing Sort by State Name A–Z ---');
    await page.select('#statePriceSortSelect', 'alpha');
    await new Promise(r => setTimeout(r, 600));

    const alphaSortLabels = await page.evaluate(() => {
        const chartInstance = Object.values(window.Chart.instances || {})[0];
        return chartInstance ? chartInstance.data.labels.slice(0, 5) : [];
    });
    console.log('First 5 states sorted A-Z:', alphaSortLabels);

    // Test Sorting to "Lowest price first"
    console.log('\n--- 4. Testing Sort by Lowest Price First ---');
    await page.select('#statePriceSortSelect', 'asc');
    await new Promise(r => setTimeout(r, 600));

    const ascSortInfo = await page.evaluate(() => {
        const chartInstance = Object.values(window.Chart.instances || {})[0];
        return chartInstance ? {
            firstState: chartInstance.data.labels[0],
            firstPrice: chartInstance.data.datasets[0].data[0],
            firstBorderColor: chartInstance.data.datasets[0].borderColor[0]
        } : null;
    });
    console.log('Ascending sort first bar (lowest price):', ascSortInfo);

    // Switch back to Highest price first
    await page.select('#statePriceSortSelect', 'desc');
    await new Promise(r => setTimeout(r, 400));

    // Test Dynamic Crop Selection: Click Onion
    console.log('\n--- 5. Testing Dynamic Crop Selection (Onion) ---');
    await page.evaluate(() => {
        if (typeof window.trendsSetCrop === 'function') {
            window.trendsSetCrop('Onion');
        }
    });
    await new Promise(r => setTimeout(r, 1200));

    const onionCropInfo = await page.evaluate(() => {
        const card = document.querySelector('.state-comparison-card');
        const summary = Array.from(card.querySelectorAll('.state-summary-box')).map(b => b.querySelector('.state-summary-val')?.textContent?.trim());
        const chartInstance = Object.values(window.Chart.instances || {})[0];
        return {
            summary,
            statesCount: chartInstance ? chartInstance.data.labels.length : 0,
            firstState: chartInstance ? chartInstance.data.labels[0] : null,
            firstPrice: chartInstance ? chartInstance.data.datasets[0].data[0] : null,
            firstBorderColor: chartInstance ? chartInstance.data.datasets[0].borderColor[0] : null
        };
    });
    console.log('Onion State Comparison Info:', onionCropInfo);

    // Test Dynamic Crop Selection: Click Wheat
    console.log('\n--- 6. Testing Dynamic Crop Selection (Wheat) ---');
    await page.evaluate(() => {
        if (typeof window.trendsSetCrop === 'function') {
            window.trendsSetCrop('Wheat');
        }
    });
    await new Promise(r => setTimeout(r, 1200));

    const wheatCropInfo = await page.evaluate(() => {
        const card = document.querySelector('.state-comparison-card');
        const summary = Array.from(card.querySelectorAll('.state-summary-box')).map(b => b.querySelector('.state-summary-val')?.textContent?.trim());
        const chartInstance = Object.values(window.Chart.instances || {})[0];
        return {
            summary,
            statesCount: chartInstance ? chartInstance.data.labels.length : 0,
            states: chartInstance ? chartInstance.data.labels : []
        };
    });
    console.log('Wheat State Comparison Info:', wheatCropInfo);

    // Switch back to Tomato
    await page.evaluate(() => {
        if (typeof window.trendsSetCrop === 'function') {
            window.trendsSetCrop('Tomato');
        }
    });
    await new Promise(r => setTimeout(r, 1200));

    // Capture mobile screenshot (375x812)
    console.log('\n--- 7. Testing Mobile Viewport & Capturing Screenshot ---');
    await page.setViewport({ width: 375, height: 812 });
    await new Promise(r => setTimeout(r, 500));
    const mobileCardEl = await page.$('.state-comparison-card');
    if (mobileCardEl) {
        await mobileCardEl.screenshot({ path: 'frontend/assets/images/state_comparison_vertical_mobile.png' });
        console.log('✅ Mobile screenshot saved: frontend/assets/images/state_comparison_vertical_mobile.png');
    }

    console.log('\nConsole Errors:', consoleErrors.length);
    if (consoleErrors.length > 0) console.error('Errors:', consoleErrors);

    await browser.close();
    console.log('✅ Vertical Bar Chart Verification Completed Successfully.');
})();
