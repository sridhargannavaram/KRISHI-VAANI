const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const http = require('http');

async function findChrome() {
    return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
}

function getDevLoginSession() {
    return new Promise((resolve, reject) => {
        const req = http.request('http://localhost:4000/api/auth/dev-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve(parsed);
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.write(JSON.stringify({ phone: '+919876543211', password: 'password123' }));
        req.end();
    });
}

async function run() {
    console.log('Fetching dev-login session...');
    const session = await getDevLoginSession();
    console.log('Got session for:', session.farmer.name, session.farmer.city);

    const browser = await puppeteer.launch({
        executablePath: await findChrome(),
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    const artifactsDir = 'C:\\Users\\gsridhar\\.gemini\\antigravity-ide\\brain\\41f08df7-ac96-429d-9c8a-a032cebf759e';
    const tempMedia = path.join(artifactsDir, '.tempmediaStorage');
    if (!fs.existsSync(tempMedia)) fs.mkdirSync(tempMedia, { recursive: true });

    await page.setViewport({ width: 1280, height: 950 });

    await page.evaluateOnNewDocument((tok, far) => {
        localStorage.setItem('token', tok);
        localStorage.setItem('farmer', JSON.stringify(far));
    }, session.token, session.farmer);

    console.log('Navigating to dashboard...');
    await page.goto('http://localhost:4000/dashboard.html', { waitUntil: 'domcontentloaded' });
    await new Promise(r => setTimeout(r, 2500));

    // Capture Weather and Header section
    const weatherImg = path.join(tempMedia, 'media_inspect_weather_live.png');
    await page.screenshot({ path: weatherImg });
    console.log('Saved dashboard view:', weatherImg);

    // Read Weather Data from page
    const weatherInfo = await page.evaluate(() => {
        const textOf = (sel) => document.querySelector(sel)?.innerText?.trim() || null;
        return {
            location: textOf('#userLocation') || textOf('#dashLocation') || textOf('.location-badge') || textOf('.farmer-loc') || textOf('.profile-location'),
            temp: textOf('#currentTemp') || textOf('.temp-val') || textOf('.temperature') || textOf('#weatherTemp'),
            summary: textOf('#weatherDesc') || textOf('.weather-condition') || textOf('#weatherCondition'),
            humidity: textOf('#humidityVal') || textOf('[data-weather="humidity"]') || textOf('#weatherHumidity'),
            wind: textOf('#windVal') || textOf('[data-weather="wind"]') || textOf('#weatherWind'),
            forecastCards: Array.from(document.querySelectorAll('.forecast-card, .weather-forecast-item')).map(c => c.innerText?.trim().replace(/\n+/g, ' ')),
            advisoryCards: Array.from(document.querySelectorAll('.status-card, .agri-status-card')).map(c => ({
                title: c.querySelector('h3, h4, .status-title')?.innerText?.trim(),
                val: c.querySelector('.status-val, .val, p')?.innerText?.trim()
            }))
        };
    });
    console.log('\n=== WEATHER & AGRI STATUS DATA ===', JSON.stringify(weatherInfo, null, 2));

    // Scroll to Seasonal Crops section
    await page.evaluate(() => {
        const el = document.getElementById('seasonalContainerLayout') || document.getElementById('seasonalCropsContainer') || document.querySelector('.seasonal-section-container');
        if (el) el.scrollIntoView({ behavior: 'instant', block: 'center' });
    });
    await new Promise(r => setTimeout(r, 800));

    // Test across languages: English, Kannada, Hindi, Telugu, Marathi
    const testLangs = ['en', 'kn', 'hi', 'te', 'mr'];
    const cropLangsOutput = {};

    for (const lang of testLangs) {
        await page.evaluate((target) => {
            const chip = document.querySelector(`.kv-lang-chip[data-lang-code="${target}"]`);
            if (chip) chip.click();
            else if (typeof updateUILanguage === 'function') updateUILanguage(target);
        }, lang);

        await new Promise(r => setTimeout(r, 600));

        const data = await page.evaluate(() => {
            const sectionTitle = document.querySelector('#seasonalHeading, .seasonal-section-title, #seasonalContainerLayout h2, #seasonalContainerLayout h3')?.innerText?.trim();
            const cards = Array.from(document.querySelectorAll('.crop-card, .seasonal-crop-card, [data-crop-card]')).map(c => ({
                name: c.querySelector('.crop-title, h4, h3, .crop-name')?.innerText?.trim(),
                category: c.querySelector('.crop-badge, .crop-category, .cat-badge')?.innerText?.trim(),
                tip: c.querySelector('.crop-ai-tip, .crop-desc, p')?.innerText?.trim()
            }));
            return { sectionTitle, cards };
        });

        cropLangsOutput[lang] = data;

        // Screenshot the seasonal section
        const seasonalEl = await page.$('#seasonalContainerLayout') || await page.$('#seasonalCropsContainer') || await page.$('.seasonal-section-container');
        const cropImg = path.join(tempMedia, `media_seasonal_crop_${lang}.png`);
        if (seasonalEl) {
            await seasonalEl.screenshot({ path: cropImg });
            console.log(`Saved screenshot for ${lang}:`, cropImg);
        }
    }

    console.log('\n=== SEASONAL CROPS DYNAMIC LANGUAGE RESULTS ===');
    console.log(JSON.stringify(cropLangsOutput, null, 2));

    await browser.close();
}

run().catch(console.error);
