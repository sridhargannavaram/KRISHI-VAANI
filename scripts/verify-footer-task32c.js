const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');

async function findChrome() {
    const paths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Users\\gsridhar\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    ];
    for (const p of paths) {
        if (fs.existsSync(p)) return p;
    }
    throw new Error('No Chrome or Edge found');
}

async function run() {
    const chromePath = await findChrome();
    const browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    const consoleErrors = [];
    const failedRequests = [];

    page.on('console', msg => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('requestfailed', req => {
        failedRequests.push(req.url());
    });

    const viewports = [1280, 768, 390, 360];
    const results = {};

    for (const pageName of ['dashboard.html', 'login.html']) {
        results[pageName] = {};
        const url = `http://localhost:4000/${pageName}`;

        for (const width of viewports) {
            await page.setViewport({ width, height: 800, deviceScaleFactor: 1 });
            await page.goto(url, { waitUntil: 'domcontentloaded' });
            await new Promise(r => setTimeout(r, 600));

            const data = await page.evaluate((w) => {
                const footer = document.getElementById('krishiFooter');
                const container = document.querySelector('.kv-footer-container');
                const fab = document.querySelector('.fab') || document.getElementById('chatbotToggle');

                const fRect = footer ? footer.getBoundingClientRect() : null;
                const cRect = container ? container.getBoundingClientRect() : null;
                const fabRect = fab ? fab.getBoundingClientRect() : null;

                // Check horizontal overflow
                const docWidth = document.documentElement.scrollWidth;
                const winWidth = window.innerWidth;
                const hasHOverflow = docWidth > winWidth;

                // Check chat button overlap with footer content (container)
                let fabOverlap = false;
                if (fabRect && cRect && fab && window.getComputedStyle(fab).display !== 'none') {
                    // Check if rectangles intersect
                    const noOverlap = (
                        fabRect.right < cRect.left ||
                        fabRect.left > cRect.right ||
                        fabRect.bottom < cRect.top ||
                        fabRect.top > cRect.bottom
                    );
                    fabOverlap = !noOverlap;
                }

                return {
                    footerHeight: fRect ? fRect.height : 0,
                    footerRect: fRect,
                    containerRect: cRect,
                    fabRect,
                    hasHOverflow,
                    docWidth,
                    winWidth,
                    fabOverlap
                };
            }, width);

            results[pageName][width] = data;
        }
    }

    console.log('=== VIEWPORT HEIGHTS & OVERLAP RESULTS ===');
    console.log(JSON.stringify(results, null, 2));

    // Test Language Chips Clicking on Dashboard
    console.log('\n=== TESTING 7 LANGUAGE CHIPS CLICKING ===');
    await page.setViewport({ width: 1280, height: 800 });
    const dashUrl = 'http://localhost:4000/dashboard.html';
    await page.goto(dashUrl, { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 600));

    const langCodes = ['en', 'kn', 'hi', 'te', 'ta', 'ml', 'mr'];
    const langResults = [];

    for (const code of langCodes) {
        let netReqs = 0;
        const reqListener = () => { netReqs++; };
        page.on('request', reqListener);

        // Click the chip
        await page.evaluate((targetCode) => {
            const chip = document.querySelector(`.kv-lang-chip[data-lang="${targetCode}"]`);
            if (chip) chip.click();
        }, code);

        await new Promise(r => setTimeout(r, 200));
        page.off('request', reqListener);

        const state = await page.evaluate((targetCode) => {
            const activeChip = document.querySelector('.kv-lang-chip.active');
            const activeCode = activeChip ? activeChip.getAttribute('data-lang') : null;
            const ariaCurrent = activeChip ? activeChip.getAttribute('aria-current') : null;
            const tagline = document.querySelector('.kv-footer-tagline')?.textContent || '';
            const exploreHeading = document.querySelector('.kv-footer-col [data-footer-key="exploreHeading"]')?.textContent || '';
            const supportHeading = document.querySelector('.kv-footer-col [data-footer-key="supportHeading"]')?.textContent || '';

            return {
                activeCode,
                ariaCurrent,
                tagline,
                exploreHeading,
                supportHeading
            };
        }, code);

        langResults.push({
            clicked: code,
            netRequests: netReqs,
            state
        });
    }

    console.log(JSON.stringify(langResults, null, 2));

    console.log('\nConsole Errors:', consoleErrors.length);
    if (consoleErrors.length > 0) console.log(consoleErrors);
    console.log('Failed Requests:', failedRequests.length);
    if (failedRequests.length > 0) console.log(failedRequests);

    await browser.close();
}

run().catch(console.error);
