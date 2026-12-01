const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

(async () => {
    const browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1100 });
    await page.goto('http://localhost:4000/marketplace.html#trends', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1500));

    const card = await page.$('.state-comparison-card');
    if (card) {
        await card.screenshot({ path: 'frontend/assets/images/state_comparison_preview.png' });
        console.log('✅ Screenshot captured successfully: frontend/assets/images/state_comparison_preview.png');
    } else {
        console.log('❌ Card not found');
    }

    await browser.close();
})();
