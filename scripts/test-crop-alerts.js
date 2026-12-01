const puppeteer = require('puppeteer-core');
const http = require('http');

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE_URL = 'http://localhost:4000';

function apiRequest(path, method = 'GET', body = null, token = null) {
    return new Promise((resolve, reject) => {
        const url = new URL(path, BASE_URL);
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const req = http.request(url, { method, headers }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = data ? JSON.parse(data) : {};
                    resolve({ status: res.statusCode, data: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, raw: data });
                }
            });
        });
        req.on('error', reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
    });
}

async function runCropAlertsSuite() {
    console.log('========================================================================');
    console.log('🧪 Starting Krishi Vaani Mandi Crop Alerts & FCM Preferences Test Suite');
    console.log('========================================================================\n');

    let passCount = 0;
    let failCount = 0;

    function assert(cond, name, details = '') {
        if (cond) {
            console.log(`✅ [PASS] ${name} ${details ? '(' + details + ')' : ''}`);
            passCount++;
        } else {
            console.error(`❌ [FAIL] ${name} ${details ? ': ' + details : ''}`);
            failCount++;
        }
    }

    try {
        // --- 1. Authenticate Farmer ---
        console.log('--- Phase 1: Authentication & Preference Persistence API ---');
        const loginRes = await apiRequest('/api/auth/dev-login', 'POST', {
            phone: '+919876543211',
            password: 'password123'
        });
        assert(loginRes.status === 200 && loginRes.data.token, 'Authenticated test farmer via dev-login');
        const token = loginRes.data.token;
        const farmer = loginRes.data.farmer;

        // --- 2. Test Preferences API Persistence ---
        const testCrops = [
            { crop: 'Tomato', enabled: true },
            { crop: 'Onion', enabled: false },
            { crop: 'Cotton', enabled: true }
        ];

        const saveRes = await apiRequest('/api/notifications/preferences', 'PUT', {
            mandi_alerts: true,
            mandi_crop_preferences: testCrops
        }, token);
        assert(saveRes.status === 200, 'Saved crop preferences via PUT /api/notifications/preferences');

        const getRes = await apiRequest('/api/notifications/preferences', 'GET', null, token);
        assert(getRes.status === 200, 'Fetched notification preferences via GET /api/notifications/preferences');
        
        const savedCrops = getRes.data.preferences?.mandi_crop_preferences || [];
        assert(savedCrops.length === 3, 'Restored exact number of saved crop preferences (3)', `Found: ${savedCrops.length}`);

        const tomatoPref = savedCrops.find(c => c.crop.toLowerCase() === 'tomato');
        const onionPref = savedCrops.find(c => c.crop.toLowerCase() === 'onion');
        assert(tomatoPref && tomatoPref.enabled === true, 'Tomato is enabled (Alerts ON)');
        assert(onionPref && onionPref.enabled === false, 'Onion is disabled (Alerts OFF)');

        // Duplicate prevention check
        const dupRes = await apiRequest('/api/notifications/preferences', 'PUT', {
            mandi_crop_preferences: [
                { crop: 'Tomato', enabled: true },
                { crop: 'tomato', enabled: false },
                { crop: 'TOMATO', enabled: true },
                { crop: 'Wheat', enabled: true }
            ]
        }, token);
        const dedupeGet = await apiRequest('/api/notifications/preferences', 'GET', null, token);
        const dedupedList = dedupeGet.data.preferences?.mandi_crop_preferences || [];
        const tomatoCount = dedupedList.filter(c => c.crop.toLowerCase() === 'tomato').length;
        assert(tomatoCount === 1, 'Duplicate crop entries are sanitized to 1 entry', `Count: ${tomatoCount}`);

        // Restore desired test set
        await apiRequest('/api/notifications/preferences', 'PUT', {
            mandi_alerts: true,
            mandi_crop_preferences: testCrops
        }, token);

        // --- 3. Test Mandi Alert Evaluation ---
        console.log('\n--- Phase 2: Per-Crop Alert Filtering Evaluation ---');
        // Enabled crop (Tomato) should process
        const alertTomato = await apiRequest('/api/notifications/test-mandi-alert', 'POST', {
            crop: 'Tomato',
            mandi: 'Kurnool Market',
            price: 2600,
            change: 14
        }, token);
        assert(alertTomato.status === 200, 'Processed alert for enabled crop (Tomato)');
        assert(!alertTomato.data.result?.suppressed, 'Enabled crop (Tomato) is NOT suppressed');

        // Disabled crop (Onion) should be suppressed
        const alertOnion = await apiRequest('/api/notifications/test-mandi-alert', 'POST', {
            crop: 'Onion',
            mandi: 'Lasalgaon Market',
            price: 1800,
            change: -12
        }, token);
        assert(alertOnion.status === 200, 'Evaluated alert for disabled crop (Onion)');
        assert(alertOnion.data.result?.suppressed === true, 'Disabled crop (Onion) is suppressed per farmer preference');

        // Unselected crop (Wheat) should be suppressed
        const alertWheat = await apiRequest('/api/notifications/test-mandi-alert', 'POST', {
            crop: 'Wheat',
            mandi: 'Khanna Market',
            price: 2450,
            change: 8
        }, token);
        assert(alertWheat.status === 200, 'Evaluated alert for unselected crop (Wheat)');
        assert(alertWheat.data.result?.suppressed === true, 'Unselected crop (Wheat) is suppressed per farmer preference');

        // Global Mandi alerts disabled -> suppress even enabled crops
        await apiRequest('/api/notifications/preferences', 'PUT', { mandi_alerts: false }, token);
        const alertTomatoSuppressed = await apiRequest('/api/notifications/test-mandi-alert', 'POST', {
            crop: 'Tomato',
            mandi: 'Kurnool Market',
            price: 2700,
            change: 18
        }, token);
        assert(alertTomatoSuppressed.data.result?.suppressed === true, 'Global mandi_alerts=false suppresses all mandi notifications');

        // Restore global alerts enabled
        await apiRequest('/api/notifications/preferences', 'PUT', { mandi_alerts: true }, token);

        // --- 4. Browser UI & Interaction Test (Puppeteer) ---
        console.log('\n--- Phase 3: Browser UI, Crop Selection & Layout Integrity ---');
        const browser = await puppeteer.launch({
            executablePath: CHROME_PATH,
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });

        const page = await browser.newPage();
        await page.setViewport({ width: 1440, height: 900 });

        const consoleErrors = [];
        page.on('console', msg => {
            if (msg.type() === 'error') consoleErrors.push(msg.text());
        });
        page.on('pageerror', err => consoleErrors.push(err.message));

        // Inject authentication token into localStorage
        await page.goto(`${BASE_URL}/marketplace.html`, { waitUntil: 'domcontentloaded' });
        await page.evaluate((tok, fData) => {
            localStorage.setItem('token', tok);
            localStorage.setItem('farmer', JSON.stringify(fData));
        }, token, farmer);

        // Navigate directly to Price Alerts tab
        await page.goto(`${BASE_URL}/marketplace.html#alerts`, { waitUntil: 'networkidle2' });
        await new Promise(r => setTimeout(r, 1200));

        // 4a. Check Alert Setting Card and Section Placement
        const alertsPaneVisible = await page.$eval('#mandiSubtabContent_alerts', el => el.style.display !== 'none');
        assert(alertsPaneVisible, 'Price Alerts pane (#mandiSubtabContent_alerts) is active and visible');

        const sectionHeading = await page.$eval('.crop-alert-header h3', el => el.textContent.trim());
        assert(sectionHeading.includes('Select Crops for Price Alerts'), 'New section titled "Select Crops for Price Alerts" is present', sectionHeading);

        const dailyMovementSetting = await page.$('#chkMandiAlerts');
        assert(dailyMovementSetting !== null, 'Existing "Daily Mandi Price Movements" toggle is preserved');

        // 4b. Check Section Placement: directly below Daily Movements inside Farmer Alert Setting card
        const isDirectlyInside = await page.evaluate(() => {
            const subsection = document.getElementById('cropAlertsSubSection');
            const parentCard = subsection ? subsection.closest('.workspace-card') : null;
            if (!parentCard) return false;
            const cardTitle = parentCard.querySelector('.workspace-card-title')?.textContent || '';
            return cardTitle.includes('Farmer Alert Setting');
        });
        assert(isDirectlyInside, 'Crop alert section is located directly inside the Farmer Alert Setting card');

        // 4c. Check Search Field and Available Crops
        const searchInput = await page.$('#cropAlertSearchInput');
        assert(searchInput !== null, 'Search crops input field (#cropAlertSearchInput) is rendered');

        const availableChipsCount = await page.$$eval('.crop-choice-chip', els => els.length);
        assert(availableChipsCount >= 8, 'Available crops list chips are loaded from database/API', `Count: ${availableChipsCount}`);

        // 4d. Check Selected Crops List (Restored from previous API save)
        const selectedItems = await page.$$eval('.selected-crop-item', els => els.map(e => ({
            crop: e.getAttribute('data-crop'),
            statusText: e.querySelector('.crop-status-pill')?.textContent.trim(),
            isChecked: e.querySelector('input[type="checkbox"]')?.checked
        })));
        assert(selectedItems.length === 3, 'Restored saved selected crops in UI list (3)', `Found: ${selectedItems.length}`);

        const tomatoItem = selectedItems.find(i => i.crop.toLowerCase() === 'tomato');
        const onionItem = selectedItems.find(i => i.crop.toLowerCase() === 'onion');
        assert(tomatoItem && tomatoItem.statusText === 'Alerts ON' && tomatoItem.isChecked === true, 'Tomato UI shows "Alerts ON" and toggle checked');
        assert(onionItem && onionItem.statusText === 'Alerts OFF' && onionItem.isChecked === false, 'Onion UI shows "Alerts OFF" and toggle unchecked');

        // 4e. Test Interactive Toggle
        console.log('\n--- Phase 4: Interactive Toggling, Adding & Deleting Crops ---');
        // Toggle Onion ON in UI
        await page.evaluate(() => {
            const onionRow = document.querySelector('.selected-crop-item[data-crop="Onion"]');
            const checkbox = onionRow.querySelector('input[type="checkbox"]');
            checkbox.checked = true;
            checkbox.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await new Promise(r => setTimeout(r, 200));

        const updatedOnionStatus = await page.$eval('.selected-crop-item[data-crop="Onion"] .crop-status-pill', el => el.textContent.trim());
        assert(updatedOnionStatus === 'Alerts ON', 'Toggling Onion switch immediately updates label to "Alerts ON"');

        // 4f. Test Adding a New Crop via Chip
        await page.evaluate(() => {
            // Find Potato or Banana chip
            const chips = Array.from(document.querySelectorAll('.crop-choice-chip'));
            const potatoChip = chips.find(c => c.textContent.toLowerCase().includes('potato'));
            if (potatoChip) potatoChip.click();
        });
        await new Promise(r => setTimeout(r, 300));

        const potatoInList = await page.$('.selected-crop-item[data-crop="Potato"]') !== null;
        assert(potatoInList, 'Clicking available crop chip adds Potato to Selected Crops list');

        // 4g. Test Removing a Crop
        await page.evaluate(() => {
            const cottonRow = document.querySelector('.selected-crop-item[data-crop="Cotton"]');
            const removeBtn = cottonRow.querySelector('.remove-crop-item-btn');
            if (removeBtn) removeBtn.click();
        });
        await new Promise(r => setTimeout(r, 200));

        const cottonInList = await page.$('.selected-crop-item[data-crop="Cotton"]') !== null;
        assert(!cottonInList, 'Clicking trash button removes Cotton from Selected Crops list');

        // 4h. Test Save Preferences Button
        console.log('\n--- Phase 5: Saving & Refreshing Preferences ---');
        await page.click('#btnSaveCropAlerts');
        await new Promise(r => setTimeout(r, 800));

        const feedbackText = await page.$eval('#cropAlertsFeedbackMsg', el => el.textContent.trim());
        assert(feedbackText.includes('Crop alert preferences saved successfully'), 'Save button saves preferences and displays success message', feedbackText);

        // 4i. Test Refresh Persistence
        await page.reload({ waitUntil: 'networkidle2' });
        await new Promise(r => setTimeout(r, 1200));

        const refreshedItems = await page.$$eval('.selected-crop-item', els => els.map(e => ({
            crop: e.getAttribute('data-crop'),
            statusText: e.querySelector('.crop-status-pill')?.textContent.trim()
        })));

        const refreshedPotato = refreshedItems.find(i => i.crop.toLowerCase() === 'potato');
        const refreshedCotton = refreshedItems.find(i => i.crop.toLowerCase() === 'cotton');
        const refreshedOnion = refreshedItems.find(i => i.crop.toLowerCase() === 'onion');

        assert(refreshedPotato !== undefined, 'Potato persists after page reload');
        assert(refreshedCotton === undefined, 'Removed Cotton remains absent after page reload');
        assert(refreshedOnion && refreshedOnion.statusText === 'Alerts ON', 'Onion persists with updated "Alerts ON" state after page reload');

        // 4j. Check Delivery Channel Availability & How Alerts Function Cards
        console.log('\n--- Phase 6: Existing Channels & Explanatory Sections Preservation ---');
        const deliveryChannelsTitle = await page.evaluate(() => {
            const cards = Array.from(document.querySelectorAll('.workspace-card'));
            return cards.some(c => c.textContent.includes('Delivery Channel Availability'));
        });
        assert(deliveryChannelsTitle, 'Preserved existing "Delivery Channel Availability" card');

        const webPushChannel = await page.evaluate(() => document.body.textContent.includes('Web Push (FCM)'));
        const notifCenterChannel = await page.evaluate(() => document.body.textContent.includes('Notification Center'));
        const whatsappChannel = await page.evaluate(() => document.body.textContent.includes('WhatsApp & SMS'));
        assert(webPushChannel && notifCenterChannel && whatsappChannel, 'All 3 delivery channels present with existing statuses');

        const howAlertsFunction = await page.evaluate(() => document.body.textContent.includes('How Price Alerts Function'));
        assert(howAlertsFunction, 'Preserved/rendered "How Price Alerts Function" card with crop alert details');

        // 4k. Zero console errors
        const cleanErrors = consoleErrors.filter(e => !e.includes('favicon'));
        assert(cleanErrors.length === 0, 'Zero browser console errors detected', cleanErrors.join('; '));

        await browser.close();

        console.log('\n========================================================================');
        console.log(`CROP ALERTS TEST SUMMARY: ${passCount} PASSED, ${failCount} FAILED`);
        console.log('========================================================================\n');

        if (failCount > 0) process.exit(1);
        process.exit(0);

    } catch (err) {
        console.error('Fatal Test Suite Error:', err);
        process.exit(1);
    }
}

runCropAlertsSuite();
