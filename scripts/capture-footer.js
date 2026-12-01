const puppeteer = require('puppeteer-core');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

(async () => {
    const browser = await puppeteer.launch({
        executablePath: CHROME_PATH,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();

    // 1. Desktop 1440x900
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('http://localhost:4000/index.html', { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 800));

    let footer = await page.$('#krishiFooter');
    if (footer) {
        await footer.screenshot({ path: 'frontend/assets/images/footer_desktop.png' });
        console.log('✅ Desktop footer screenshot: frontend/assets/images/footer_desktop.png');
    }

    // 2. Tablet 768x1024
    await page.setViewport({ width: 768, height: 1024 });
    await new Promise(r => setTimeout(r, 400));
    footer = await page.$('#krishiFooter');
    if (footer) {
        await footer.screenshot({ path: 'frontend/assets/images/footer_tablet.png' });
        console.log('✅ Tablet footer screenshot: frontend/assets/images/footer_tablet.png');
    }

    // 3. Mobile 375x667
    await page.setViewport({ width: 375, height: 812 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await new Promise(r => setTimeout(r, 400));
    footer = await page.$('#krishiFooter');
    if (footer) {
        await footer.screenshot({ path: 'frontend/assets/images/footer_mobile.png' });
        console.log('✅ Mobile footer screenshot: frontend/assets/images/footer_mobile.png');
    }

    // 4. Test floating action button clearance
    const fabBox = await page.evaluate(() => {
        const fab = document.querySelector('.fab');
        const footerEl = document.getElementById('krishiFooter');
        if (!fab || !footerEl) return null;
        const fRect = footerEl.getBoundingClientRect();
        const bRect = fab.getBoundingClientRect();
        return {
            fabBottom: bRect.bottom,
            fabRight: bRect.right,
            footerTop: fRect.top,
            footerBottom: fRect.bottom,
            footerPaddingBottom: window.getComputedStyle(footerEl).paddingBottom
        };
    });
    console.log('Floating button metrics:', fabBox);

    await browser.close();
})();
