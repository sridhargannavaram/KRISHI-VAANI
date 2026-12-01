const puppeteer = require('puppeteer-core');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

(async () => {
    const browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto('http://localhost:4000/marketplace.html#trends', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1200));

    // 1. Tomato check
    const tomatoRes = await page.evaluate(() => {
        const chartInstance = Object.values(window.Chart.instances || {})[0];
        const countBox = document.querySelector('.state-summary-box.highlight-count .state-summary-val')?.textContent?.trim();
        return {
            commodity: 'Tomato',
            countBox,
            chartStatesCount: chartInstance ? chartInstance.data.labels.length : 0,
            states: chartInstance ? chartInstance.data.labels : []
        };
    });
    console.log('Tomato Check:', tomatoRes);

    // 2. Select Onion
    await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('.quick-crop-btn'));
        const b = btns.find(el => el.textContent.trim().toLowerCase() === 'onion');
        if (b) b.click();
    });
    await new Promise(r => setTimeout(r, 1200));

    const onionRes = await page.evaluate(() => {
        const chartInstance = Object.values(window.Chart.instances || {})[0];
        const countBox = document.querySelector('.state-summary-box.highlight-count .state-summary-val')?.textContent?.trim();
        return {
            commodity: 'Onion',
            countBox,
            chartStatesCount: chartInstance ? chartInstance.data.labels.length : 0,
            states: chartInstance ? chartInstance.data.labels : []
        };
    });
    console.log('Onion Check:', onionRes);

    const cardEl = await page.$('.state-comparison-card');
    if (cardEl) {
        await cardEl.screenshot({ path: 'frontend/assets/images/state_comparison_onion.png' });
        console.log('✅ Onion screenshot saved: frontend/assets/images/state_comparison_onion.png');
    }

    // 3. Select Potato
    await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('.quick-crop-btn'));
        const b = btns.find(el => el.textContent.trim().toLowerCase() === 'potato');
        if (b) b.click();
    });
    await new Promise(r => setTimeout(r, 1200));

    const potatoRes = await page.evaluate(() => {
        const chartInstance = Object.values(window.Chart.instances || {})[0];
        const countBox = document.querySelector('.state-summary-box.highlight-count .state-summary-val')?.textContent?.trim();
        return {
            commodity: 'Potato',
            countBox,
            chartStatesCount: chartInstance ? chartInstance.data.labels.length : 0,
            states: chartInstance ? chartInstance.data.labels : []
        };
    });
    console.log('Potato Check:', potatoRes);

    await browser.close();
})();
