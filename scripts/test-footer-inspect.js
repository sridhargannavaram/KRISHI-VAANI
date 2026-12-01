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
    console.log('Using browser:', chromePath);
    const browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();

    for (const file of ['dashboard.html', 'login.html']) {
        const filePath = 'file://' + path.resolve(__dirname, '../frontend', file).replace(/\\/g, '/');
        console.log('\n--- Inspecting', file, '---');
        await page.goto(filePath, { waitUntil: 'domcontentloaded' });
        await new Promise(r => setTimeout(r, 800));

        const footerInfo = await page.evaluate(() => {
            const footer = document.getElementById('krishiFooter');
            if (!footer) return { exists: false };
            const rect = footer.getBoundingClientRect();
            const cs = window.getComputedStyle(footer);
            const bodyCs = window.getComputedStyle(document.body);
            const htmlCs = window.getComputedStyle(document.documentElement);

            // Check elements after footer in DOM
            let nextEl = footer.nextElementSibling;
            const afterElements = [];
            while (nextEl) {
                const nRect = nextEl.getBoundingClientRect();
                const nCs = window.getComputedStyle(nextEl);
                afterElements.push({
                    tag: nextEl.tagName,
                    id: nextEl.id,
                    class: nextEl.className,
                    display: nCs.display,
                    height: nRect.height,
                    bg: nCs.backgroundColor
                });
                nextEl = nextEl.nextElementSibling;
            }

            // Check chatbot toggle FAB
            const fab = document.querySelector('.fab') || document.getElementById('chatbotToggle');
            let fabInfo = null;
            if (fab) {
                const fRect = fab.getBoundingClientRect();
                const fCs = window.getComputedStyle(fab);
                fabInfo = {
                    top: fRect.top,
                    bottom: fRect.bottom,
                    left: fRect.left,
                    right: fRect.right,
                    width: fRect.width,
                    height: fRect.height,
                    position: fCs.position,
                    bottomOffset: fCs.bottom,
                    rightOffset: fCs.right
                };
            }

            return {
                exists: true,
                rect: { top: rect.top, bottom: rect.bottom, height: rect.height, width: rect.width },
                viewport: { innerHeight: window.innerHeight, innerWidth: window.innerWidth },
                bodyHeight: document.body.offsetHeight,
                footerMarginTop: cs.marginTop,
                footerPaddingBottom: cs.paddingBottom,
                footerBg: cs.backgroundColor,
                bodyBg: bodyCs.backgroundColor,
                htmlBg: htmlCs.backgroundColor,
                afterElements,
                fabInfo
            };
        });

        console.log(JSON.stringify(footerInfo, null, 2));
    }

    await browser.close();
}

run().catch(console.error);
