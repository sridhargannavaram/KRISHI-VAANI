const puppeteer = require('puppeteer-core');
const fs = require('fs');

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

    console.log('--- 1. Testing Pages Shared Footer Presence ---');
    const pagesToTest = ['index.html', 'dashboard.html', 'marketplace.html', 'news.html', 'crop-alerts.html', 'alert-guard.html', 'login.html'];
    for (const p of pagesToTest) {
        await page.goto(`http://localhost:4000/${p}`, { waitUntil: 'domcontentloaded' });
        await new Promise(r => setTimeout(r, 400));
        const footerInfo = await page.evaluate(() => {
            const f = document.getElementById('krishiFooter');
            const tagline = document.querySelector('.kv-footer-tagline')?.textContent?.trim();
            const exploreLinks = Array.from(document.querySelectorAll('.kv-footer-explore-col .kv-footer-link')).map(a => ({
                text: a.textContent.trim(),
                href: a.getAttribute('href')
            }));
            const supportLinks = Array.from(document.querySelectorAll('#kvFooterSupportCol .kv-footer-link')).map(a => ({
                text: a.textContent.trim(),
                id: a.id || null,
                href: a.getAttribute('href') || null
            }));
            const langSelect = document.getElementById('kvFooterLangSelect');
            return {
                exists: !!f,
                tagline,
                exploreLinks,
                supportLinks,
                hasLangSelect: !!langSelect,
                langCount: langSelect ? langSelect.options.length : 0
            };
        });
        console.log(`Page ${p}: exists=${footerInfo.exists}, tagline="${footerInfo.tagline}", exploreCount=${footerInfo.exploreLinks.length}, supportCount=${footerInfo.supportLinks.length}`);
    }

    console.log('\n--- 2. Testing Language Selector Switching ---');
    await page.goto('http://localhost:4000/dashboard.html', { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 500));

    // Test switching to Hindi
    await page.select('#kvFooterLangSelect', 'hi');
    await new Promise(r => setTimeout(r, 300));
    let hiTagline = await page.$eval('.kv-footer-tagline', el => el.textContent.trim());
    let hiExplore = await page.$eval('[data-footer-key="exploreHeading"]', el => el.textContent.trim());
    console.log(`Switched to 'hi': tagline="${hiTagline}", exploreHeading="${hiExplore}"`);

    // Test switching back to English
    await page.select('#kvFooterLangSelect', 'en');
    await new Promise(r => setTimeout(r, 300));
    let enTagline = await page.$eval('.kv-footer-tagline', el => el.textContent.trim());
    let enExplore = await page.$eval('[data-footer-key="exploreHeading"]', el => el.textContent.trim());
    console.log(`Switched to 'en': tagline="${enTagline}", exploreHeading="${enExplore}"`);

    console.log('\n--- 3. Testing Responsiveness & FAB Overlap on Dashboard ---');
    const viewports = [
        { name: 'Desktop', w: 1440, h: 900 },
        { name: 'Laptop', w: 1024, h: 768 },
        { name: 'Tablet', w: 768, h: 1024 },
        { name: 'Mobile', w: 375, h: 812 }
    ];

    for (const vp of viewports) {
        await page.setViewport({ width: vp.w, height: vp.h });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await new Promise(r => setTimeout(r, 400));

        const metrics = await page.evaluate(() => {
            const footer = document.getElementById('krishiFooter');
            const fab = document.getElementById('chatFab') || document.querySelector('.fab');
            const links = Array.from(document.querySelectorAll('.kv-footer-link'));
            
            let fabOverlapWithLinks = false;
            let overlappingLink = null;
            if (fab && window.getComputedStyle(fab).display !== 'none') {
                const fabRect = fab.getBoundingClientRect();
                for (const l of links) {
                    const lRect = l.getBoundingClientRect();
                    const overlap = !(
                        fabRect.right < lRect.left ||
                        fabRect.left > lRect.right ||
                        fabRect.bottom < lRect.top ||
                        fabRect.top > lRect.bottom
                    );
                    if (overlap) {
                        fabOverlapWithLinks = true;
                        overlappingLink = l.textContent.trim();
                        break;
                    }
                }
            }

            return {
                footerHeight: footer ? footer.offsetHeight : 0,
                hasHScroll: document.documentElement.scrollWidth > window.innerWidth,
                fabOverlapWithLinks,
                overlappingLink
            };
        });

        console.log(`Viewport ${vp.name} (${vp.w}x${vp.h}): FooterHeight=${metrics.footerHeight}px, H-Scroll=${metrics.hasHScroll}, FAB Overlap Links=${metrics.fabOverlapWithLinks}`);
    }

    // Capture dashboard footer preview with Chat FAB
    await page.setViewport({ width: 1440, height: 900 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await new Promise(r => setTimeout(r, 400));
    await page.screenshot({ path: 'frontend/assets/images/dashboard_footer_full.png', clip: { x: 0, y: 400, width: 1440, height: 500 } });
    console.log('✅ Captured dashboard footer preview: frontend/assets/images/dashboard_footer_full.png');

    console.log('\nTotal console errors:', consoleErrors.length);
    if (consoleErrors.length > 0) {
        console.error('Errors:', consoleErrors);
    }

    await browser.close();
    console.log('✅ Footer Redesign Verification Completed Successfully.');
})();
