(function (window) {
  'use strict';

  const TOPICS_META = [
    { id: 'registration-login', num: 1, icon: 'fa-user-plus', access: 'public', link: 'register.html', img: 'assets/images/help/topic-01-register-login.webp' },
    { id: 'farmer-dashboard', num: 2, icon: 'fa-gauge-high', access: 'auth', link: 'dashboard.html', img: 'assets/images/help/topic-02-dashboard.webp' },
    { id: 'weather', num: 3, icon: 'fa-cloud-sun-rain', access: 'mixed', link: 'dashboard.html', img: 'assets/images/help/topic-03-weather.webp' },
    { id: 'mandi-prices', num: 4, icon: 'fa-indian-rupee-sign', access: 'public', link: 'marketplace.html', img: 'assets/images/help/topic-04-mandi-prices.webp' },
    { id: 'crop-alerts', num: 5, icon: 'fa-shield-halved', access: 'mixed', link: 'crop-alerts.html', img: 'assets/images/help/topic-05-crop-alerts.webp' },
    { id: 'notifications', num: 6, icon: 'fa-bell', access: 'auth', link: 'alert-guard.html', img: 'assets/images/help/topic-06-notifications.webp' },
    { id: 'ai-chatbot', num: 7, icon: 'fa-robot', access: 'mixed', link: 'dashboard.html', img: 'assets/images/help/topic-07-ai-chatbot.webp' },
    { id: 'agri-news', num: 8, icon: 'fa-newspaper', access: 'public', link: 'news.html', img: 'assets/images/help/topic-08-agri-news.webp' },
    { id: 'government-subsidies', num: 9, icon: 'fa-landmark', access: 'public', link: 'subsidies.html', img: 'assets/images/help/topic-09-subsidies.webp' },
    { id: 'marketplace', num: 10, icon: 'fa-store', access: 'mixed', link: 'marketplace.html', img: 'assets/images/help/topic-10-marketplace.webp' },
    { id: 'farm-accounts', num: 11, icon: 'fa-book-open', access: 'auth', link: 'farm-accounts.html', img: 'assets/images/help/topic-11-farm-accounts.webp' },
    { id: 'profile-language', num: 12, icon: 'fa-sliders', access: 'mixed', link: 'dashboard.html', img: 'assets/images/help/topic-12-profile-language.webp' },
    { id: 'pwa-install', num: 13, icon: 'fa-mobile-screen-button', access: 'public', link: 'index.html', img: 'assets/images/help/topic-13-pwa-install.webp' }
  ];

  const PACKS = {
    en: {
      ui: {
        badge: 'HELP CENTRE • HOW TO USE KRISHI VAANI',
        heroTitle: 'KRISHI VAANI Farmer Help Centre',
        heroSubtitle: 'Simple step-by-step instructions for every feature in KRISHI VAANI—from registration and daily mandi prices to weather, crop alerts, subsidies, and Farm Accounts.',
        searchPlaceholder: 'Search help topics (e.g. mandi, weather, password, subsidy, install)...',
        clearSearch: 'Clear',
        topicsHeading: 'All 13 Help Topics',
        mobileTopicsBtn: 'Browse Topics',
        gettingStartedEyebrow: 'FOR NEW FARMERS',
        gettingStartedTitle: 'Getting Started in 3 Simple Steps',
        gettingStartedDesc: 'New to KRISHI VAANI? Follow these three steps to set up your farm profile and receive local advice in your own language.',
        gettingStartedCta1: 'Create Free Account',
        gettingStartedCta2: 'Check Mandi Prices',
        whatItDoesLabel: 'What this feature does',
        whereToFindLabel: 'Where to find it',
        stepsLabel: 'Step-by-step instructions',
        exampleLabel: 'Example',
        importantLabel: 'Important to know',
        openFeatureLabel: 'Open Feature',
        loginRequiredTag: 'Login Required',
        publicTag: 'Open Without Login',
        mixedTag: 'View Open / Save Requires Login',
        prevTopicLabel: 'Previous Topic',
        nextTopicLabel: 'Next Topic',
        backToTopLabel: 'Topics',
        backHomeLabel: 'Back to Home',
        backDashLabel: 'Back to Dashboard',
        noResultsTitle: 'No matching help topics found',
        noResultsDesc: 'Try searching simpler words such as weather, mandi, alerts, subsidy, accounts, password, or install.',
        showingCount: '{shown} of {total} topics shown'
      },
      gettingStartedSteps: [
        { title: 'Pick Your Language', desc: 'Use the language selector at the top to choose English, Hindi, Kannada, Telugu, Tamil, or Malayalam.' },
        { title: 'Register & Set Farm Location', desc: 'Tap Get Started, enter your 10-digit mobile number, select your State/UT using search, and tap GPS so weather and markets match your area.' },
        { title: 'Check Your Morning Farm Brief', desc: 'Open Dashboard every day for live weather, Today’s Agricultural Status, Nearby Markets, and Crop Alerts.' }
      ],
      topics: {
        'registration-login': {
          title: 'Registration and Login',
          summary: 'Create a free farmer account in under one minute and sign in safely.',
          keywords: 'register signup login password phone state union territory otp gps account',
          whatItDoes: 'Saves your farm location, crops, language preference, custom weather alerts, and Farm Accounts securely across devices.',
          whereToFind: 'Public Homepage → tap "Get Started" (register.html) for a new account, or "Login" (login.html) if you already registered.',
          steps: [
            'On the homepage, tap "Get Started".',
            'Enter your Full Name and 10-digit mobile number (or include +91).',
            'Create a password of at least 8 characters (tap the eye icon to verify spelling).',
            'Open the State dropdown, type part of your State or Union Territory inside "Search state or union territory..." (all 28 States and 8 UTs are listed alphabetically), and select it.',
            'Enter District / City / Village, or tap "GPS" to auto-fill coordinates, then tap "Sign Up".',
            'Next time, tap "Login", enter your mobile number and password, and tap "Login".'
          ],
          example: 'Ramesh types "Karn" in the State box, selects "Karnataka", taps "GPS" near Mandya, sets an 8-character password, and reaches his Dashboard immediately.',
          importantNotes: [
            'KRISHI VAANI uses mobile number + password login (there is no SMS OTP delay).',
            'Never share your password with anyone. If you forget it, check "Need help with your password?" on the Login page and contact your local coordinator.'
          ],
          caption: 'Farmer Registration screen showing the alphabetical 36-State & UT searchable dropdown.'
        },
        'farmer-dashboard': {
          title: 'Farmer Dashboard & Navigation',
          summary: 'Your daily command centre showing weather, crop advice, saved crops, and quick links.',
          keywords: 'dashboard home navigation cards saved crops farm log nearby markets',
          whatItDoes: 'Brings together your live weather, Today’s Agricultural Status, Seasonal Crop Recommendations, AI Crop Advisor, My Saved Crops, Farm Accounts shortcut, and Nearby Markets on one screen.',
          whereToFind: 'Opens automatically right after signing in (dashboard.html), or tap "Dashboard" in the top bar or bottom mobile dock.',
          steps: [
            'Check the top greeting bar to confirm your village/district name.',
            'Read the three color-coded cards under "Today’s Agricultural Status" (Crop Alerts, Rain & Weather Risk, Recommended Action).',
            'Tap "Listen Brief" if you prefer listening to the daily summary out loud.',
            'Scroll down to view "Seasonal Crop Recommendations", add your own crops under "My Saved Crops (+ Add Crop)", or tap "Open Farm Accounts".',
            'Use the top navigation row (Dashboard, Marketplace, Crop Alerts, Agri-News, Farm Accounts, Help) or the bottom mobile bar to switch pages anytime.'
          ],
          example: 'In the morning, Ramesh opens Dashboard, taps "Listen Brief", checks Today’s Agricultural Status ("Low Risk"), and taps "+ Add Crop" to record 2 acres of Tomato.',
          importantNotes: [
            'Login is required to open dashboard.html.',
            'Use "My Saved Crops" so KRISHI VAANI remembers your crops across phone and computer.'
          ],
          caption: 'Farmer Dashboard showing Farming Tip, Farm Accounts Ledger card, My Saved Crops, and Nearby Markets.'
        },
        'weather': {
          title: 'Weather Forecasts & Spray Windows',
          summary: 'Check live local temperature, humidity, wind, rain risk, and hourly spraying windows.',
          keywords: 'weather rain temperature humidity wind spray window forecast map gps location',
          whatItDoes: 'Shows live weather conditions for your farm GPS coordinates along with 24-hour and 48-hour rainfall totals, "Best Spray Slot" / "Rain Peak" markers, and an interactive location map.',
          whereToFind: 'Dashboard top section after signing in, and Current Weather Summary on Crop Alerts (crop-alerts.html). Public weather APIs also support homepage previews.',
          steps: [
            'Open Dashboard after logging in.',
            'Tap "Refresh Location" next to your village name if you moved to a different field or want fresh GPS readings.',
            'Review the 5 reading cards: Humidity (%), Wind (m/s), Pressure (hPa), Visibility (km), and Feels Like.',
            'Check the Spray Window line under Today’s Agricultural Status and scroll to the 24-Hour Weather Forecast for "Best Spray Slot" and "Rain Peak".',
            'Tap "Hide Map" if you want a more compact screen on mobile phones.'
          ],
          example: 'Before spraying pesticide, a farmer checks Dashboard weather: wind is 3.2 m/s and 24h rain probability is 0%, showing a safe evening spray window.',
          importantNotes: [
            'Allow Location / GPS permission in your browser when tapping "Refresh Location" for accurate village weather.',
            'If GPS is blocked, update coordinates inside your Profile or Registration details.'
          ],
          caption: 'Dashboard Weather card displaying live conditions, 5 metrics, Today’s Agricultural Status, and Spray Window.'
        },
        'mandi-prices': {
          title: 'Mandi Prices & Comparisons',
          summary: 'Search daily APMC market prices, check price trends, and compare nearby mandis.',
          keywords: 'mandi price market apmc commodity modal rate tomato onion paddy trends nearby map',
          whatItDoes: 'Lets farmers inspect daily Agmarknet / Data.gov.in APMC modal, minimum, and maximum commodity rates across Indian states, view historical Price Trends, and locate Nearby Markets on a map.',
          whereToFind: 'Tap "Marketplace" in the top bar, mobile dock, or footer (marketplace.html). Accessible both before and after login.',
          steps: [
            'Open "Marketplace" (marketplace.html). The default tab at the top is "Market Prices".',
            'Choose Type "Market Prices (Govt)", select your State, District, and Commodity (or tap a quick crop chip such as Tomato, Onion, Paddy, Wheat), then tap "Apply".',
            'Check the Summary Strip (Active Mandis, Total Mandis, States Covered, Commodities, Latest Price Date) and compare modal ₹/Qtl prices in the table.',
            'Switch to the "Price Trends" tab at the top to see price movement charts over recent dates.',
            'Tap "Price Alerts" (requires login) to get alerted when a crop price crosses your target rate, or tap "Map" under Nearby Markets.'
          ],
          example: 'A farmer selects State = Karnataka, taps the "Tomato" chip, clicks "Apply", and compares modal prices between Bengaluru APMC and nearby district mandis.',
          importantNotes: [
            'Browsing "Market Prices" and "Price Trends" works without login; setting saved "Price Alerts" requires login.',
            'Some mandis do not publish rates on weekly holidays. Tap the Reset button beside "Apply" or choose "All Districts" if a table is empty.'
          ],
          caption: 'Marketplace "Market Prices" view showing live summary counters, State/District/Commodity filters, and crop chips.'
        },
        'crop-alerts': {
          title: 'Crop Alerts & AlertGuard',
          summary: 'Monitor weather-linked crop disease risks, 5-day outlooks, and custom thresholds.',
          keywords: 'crop alerts alertguard disease fungal pest spray outlook thresholds rules',
          whatItDoes: 'Combines the Smart Crop Alert Engine (crop-specific risks, 48h spray/irrigation advice, 5-day charts, voice playback) with AlertGuard Settings where you save custom temperature, humidity, wind, and heavy rain thresholds.',
          whereToFind: 'Tap "Crop Alerts" in the top navigation bar or mobile dock (crop-alerts.html), or "Alert Guard" in the footer / profile Notifications menu (alert-guard.html).',
          steps: [
            'Open "Crop Alerts" (crop-alerts.html).',
            'Stay on the "Smart Crop Alert Engine" tab and tap your crop chip (such as Rice, Wheat, Tomato, Potato, Onion, Cotton, Chilli, or Ragi).',
            'Inspect the 48h Spray Window, Irrigation Advice, and Crop Protection Status cards, or tap "Listen Alerts" to hear warnings read aloud.',
            'Scroll down for the "5-Day Field Outlook" and 4 forecast charts (Temperature, Humidity, Wind Speed, Pressure).',
            'To customize automatic alerts, switch to the "AlertGuard Settings" tab (login required), type your crop name to auto-fill thresholds, adjust sliders/checkboxes, and tap "Save & Check Current Weather".'
          ],
          example: 'A tomato grower selects "Tomato", sees high humidity warning for blight risk, and sets AlertGuard Humidity threshold to 80% with Heavy Rain Alerts checked.',
          importantNotes: [
            'Viewing general crop analysis works publicly, while saving personalized AlertGuard rules to your account requires signing in.',
            'Crop advisories support decision-making; always verify with your local agriculture officer before major chemical applications.'
          ],
          caption: 'Smart Crop Alert Engine showing crop pills, AlertGuard banner, Current Weather Summary, and 48h guidance.'
        },
        'notifications': {
          title: 'Notifications & Alert History',
          summary: 'Turn on live browser/device alerts and read past notifications in your language.',
          keywords: 'notifications bell turn on alerts push history unread weather crops market schemes',
          whatItDoes: 'Delivers timely weather, crop risk, mandi target, and scheme alerts in-app and via web push notifications, automatically formatted in the farmer’s saved language preference.',
          whereToFind: 'Login and tap the Bell icon in the top-right header (every farmer page) or visit alert-guard.html.',
          steps: [
            'Sign in to your KRISHI VAANI account.',
            'Tap the Bell icon in the top-right header bar to open "Alerts & Notifications".',
            'If prompted, tap the green "Turn on alerts" button and click "Allow" in your browser permission popup.',
            'Filter notifications using the tabs: "All", "Weather", "Crops", "Market", or "Schemes".',
            'Tap any alert to mark it read, or tap "Mark all read" to clear unread counters.'
          ],
          example: 'After switching account language to Kannada and tapping "Turn on alerts", future rain and crop alerts appear in the notification drawer with Kannada titles and messages.',
          importantNotes: [
            'Login is required to receive personalized notifications and view notification history.',
            'Changing language while logged in updates your account preference for future notifications; existing older history stays in the language in which it was originally generated.'
          ],
          caption: 'Alerts & Notifications drawer showing "Turn on alerts" button and category filter tabs.'
        },
        'ai-chatbot': {
          title: 'AI Chatbot (Krishi AI & Crop Advisor)',
          summary: 'Ask farming questions by text or voice and get quick localized answers.',
          keywords: 'ai chatbot krishi ai advisor ask question voice mic pests fertilizer soil subsidies assistant',
          whatItDoes: 'Provides conversational farming guidance via the green "Krishi AI" chat window, seasonal & crop Q&A in the Dashboard "AI Crop Advisor", and scheme-specific answers in the "Subsidies & Schemes Assistant".',
          whereToFind: 'Tap the green "Krishi AI" button in the top bar on farmer pages (#chatFab), use "AI Crop Advisor" on Dashboard, or use "Subsidies & Schemes Assistant" inside subsidies.html.',
          steps: [
            'Sign in and tap the green "Krishi AI" button at the top right (available across Dashboard, Marketplace, Crop Alerts, Agri-News, and Farm Accounts).',
            'Tap a quick starter chip ("Crop Pests", "Spray Today?", "Soil & Water") or type your own farming question.',
            'Tap the microphone icon to speak your question instead of typing, or tap "Listen" on a reply to hear it spoken.',
            'On the Dashboard, you can also type a crop into "AI Crop Advisor", click "Get Advice", and store helpful results inside "Saved Farm Log".'
          ],
          example: 'A farmer opens Krishi AI, asks "Yellow leaves on paddy after heavy rain — what should I check?", and taps Listen to hear drainage and nutrient tips.',
          importantNotes: [
            'Krishi AI chat and Saved Farm Log require logging in; Subsidies & Schemes Assistant works on subsidies.html even without login (subject to fair-use rate limits).',
            'Avoid typing private bank details, Aadhaar numbers, or passwords into chat messages.'
          ],
          caption: 'Krishi AI assistant open on Dashboard with starter prompts, voice input mic, and Listen button.'
        },
        'agri-news': {
          title: 'Agricultural News (Agri-News)',
          summary: 'Read verified Indian farming news, monsoon reports, and agri-tech updates in your language.',
          keywords: 'news agri-news articles weather schemes tech saved bookmark translate',
          whatItDoes: 'Collects agricultural news across India and displays articles with search, topic filters, bookmarks ("Saved"), and automatic translation into all 6 supported KRISHI VAANI languages.',
          whereToFind: 'Tap "Agri-News" in the top navigation bar, bottom mobile dock, or footer (news.html). Accessible both publicly and when logged in.',
          steps: [
            'Open "Agri-News" (news.html).',
            'Use the search bar to look for topics such as monsoon, wheat MSP, drip irrigation, or crop insurance.',
            'Filter articles by category pill: "All News", "Crops & Market", "Weather", "Govt Schemes", "Agri-Tech", or "Saved".',
            'Change your app language anytime using the top language selector to read news summaries in Hindi, Kannada, Telugu, Tamil, Malayalam, or English.',
            'Use the bookmark button on important news stories to review them later under "Saved".'
          ],
          example: 'A farmer selects "Govt Schemes" in Agri-News, reads the latest solar pump announcement in Telugu, and bookmarks it under "Saved".',
          importantNotes: [
            'Agri-News can be browsed freely without logging in.',
            'Bookmarks in "Saved" are stored on your current browser.'
          ],
          caption: 'Farmer News & Updates page with search bar, category filters, Saved tab, and Subsidies switcher.'
        },
        'government-subsidies': {
          title: 'Government Subsidies & Schemes',
          summary: 'Explore Central & State schemes, check portal status, and ask eligibility questions.',
          keywords: 'subsidies schemes pm-kisan pmfby tractor irrigation solar loan eligibility documents portal',
          whatItDoes: 'Lists 18+ Central and State agricultural subsidy schemes with direct verified government portal links, application status tracking, multi-filter search, and an interactive Subsidies & Schemes Assistant.',
          whereToFind: 'Open "Agri-News" and tap the "Subsidies for Farmers" toggle pill at the top, or open subsidies.html directly.',
          steps: [
            'Open "Subsidies for Farmers" (subsidies.html).',
            'Search by keyword (e.g., PM-KISAN, tractor, solar, irrigation) or filter using Government Level, State, Application Status, and category pills.',
            'Check the green/amber portal status bar on each scheme card and tap the official government portal link to apply directly.',
            'Scroll to "Subsidies & Schemes Assistant", select a scheme (or All Schemes), and tap quick buttons like "Am I eligible?", "Benefits & Subsidy", or "Documents Needed".',
            'If logged in, tap the scheme alerts button to track subsidy updates.'
          ],
          example: 'A farmer filters State = Karnataka and taps "Irrigation Subsidies" to compare micro-irrigation schemes, then clicks "Documents Needed" in the assistant.',
          importantNotes: [
            'KRISHI VAANI never charges fees or collects applications directly—always apply only through the linked official government portal.',
            'Public scheme browsing and assistant Q&A work without login; saving scheme notification alerts requires login.'
          ],
          caption: 'Subsidies for Farmers page displaying filters, portal health status bar, and Subsidies & Schemes Assistant.'
        },
        'marketplace': {
          title: 'Marketplace (Buy & Sell Produce)',
          summary: 'Browse farmer sell offers and buyer requirements, or post your own harvest listing.',
          keywords: 'marketplace sell buy farmer offers buyer requirements post listing my listings produce',
          whatItDoes: 'Connects farmers directly with buyers and FPOs alongside APMC mandi rates, allowing users to view verified sell offers, buyer requirements, crop filters, and nearby market maps.',
          whereToFind: 'Open "Marketplace" (marketplace.html) from the top bar, mobile dock, or footer.',
          steps: [
            'On marketplace.html, switch between "Farmer Sell Offers" and "Buyer Requirements" tabs above the results list.',
            'Filter listings using State, District, Commodity, City/Market, Min/Max Price, or Min Quantity, and tap "Apply".',
            'Tap any listing card to inspect full produce details and location.',
            'To sell produce or post a requirement (login required), tap the green "+ Post Listing" button, fill crop, quantity, price, and contact details, and submit.',
            'Tap "My Listings" anytime to edit, mark status, or delete your own posts.'
          ],
          example: 'After harvesting 25 quintals of onion, a farmer logs in, opens Marketplace, taps "+ Post Listing", enters ₹1,850/Qtl, and manages enquiries under "My Listings".',
          importantNotes: [
            'Viewing public listings works without login; creating, editing, or deleting listings under "+ Post Listing" / "My Listings" requires login.',
            'Verify buyer/seller details independently before finalizing payment or transport.'
          ],
          caption: 'Marketplace showing Farmer Sell Offers, Buyer Requirements, My Listings tabs, and Nearby Markets.'
        },
        'farm-accounts': {
          title: 'Farm Accounts Ledger',
          summary: 'Record harvests, stock, sales, buyer payments, paid expenses, and cash balance.',
          keywords: 'farm accounts ledger harvest stock sales payment expense loss profit cash balance records',
          whatItDoes: 'Provides a structured crop-and-season accounting ledger with 6 live KPI counters (Harvested, Stock Left, Sales Amount, Money Pending, Paid Expenses, Cash Balance) and 7 easy entry tabs.',
          whereToFind: 'Login and tap "Farm Accounts" in the top bar or mobile dock, or tap "Open Farm Accounts" on the Dashboard (farm-accounts.html).',
          steps: [
            'Open "Farm Accounts" (farm-accounts.html) while signed in.',
            'Tap "Add Harvest" to record Crop Name, Season (Kharif/Rabi/Summer/Zaid), Harvest Date, Quantity, and Unit (kg, quintal, or tonne).',
            'Tap "Add Sale" when you sell produce; Stock Left updates automatically in kilograms and Sales Amount increases.',
            'When a buyer pays you (fully or partially), record it under "Add Payment" so "Money Pending" and "Cash Balance" update cleanly.',
            'Log seeds, fertilizer, transport, or hired labor under "Add Expense", record spoiled/home-used grain under "Own Use / Loss", and inspect everything in "Summary" and "Records".'
          ],
          example: 'Suresh records 10 quintals of Paddy (1,000 kg), sells 6 quintals for ₹14,400, records ₹10,000 payment received, and logs ₹2,500 fertilizer expense—Cash Balance shows ₹7,500 and Stock Left shows 400 kg.',
          importantNotes: [
            'Login is required; each farmer’s ledger is strictly private to their account.',
            'As noted on screen: unsold crop and unpaid family labor are not counted in Cash Balance until recorded as a sale/payment.',
            'Entries use safe cancellation instead of destructive deletion so audit history stays accurate.'
          ],
          caption: 'Farm Accounts Ledger showing the 6 live summary boxes and 7 simple recording tabs.'
        },
        'profile-language': {
          title: 'Profile & Language Settings',
          summary: 'Update your profile photo, name, phone, password, dark/light theme, and app language.',
          keywords: 'profile settings language dark light theme change password photo avatar logout account',
          whatItDoes: 'Lets farmers switch among all 6 supported languages, change Dark/Light/System appearance, update profile name/phone/avatar photo, and securely change password or sign out.',
          whereToFind: 'Top-right header on farmer pages: Language dropdown (#langSelect) and Profile button (#profileDropdownBtn).',
          steps: [
            'Use the top-right Globe / Language dropdown anytime to switch between English, Hindi, Kannada, Telugu, Tamil, and Malayalam.',
            'To manage your account (login required), tap your name badge at the top right to open the Profile menu.',
            'Tap "My Profile" at the top of the menu to edit your Full Name, Mobile Number, or upload a Profile Photo ("Change Photo").',
            'Tap Dark, Light, or System pills next to "Appearance" to change screen brightness for daytime fields or night reading.',
            'Open "Settings" or "Change Password" to update your password safely, or tap "Logout" on shared phones.'
          ],
          example: 'When logged in, switching the top-right dropdown from English to Telugu immediately translates menus and updates your saved database preference for future notifications.',
          importantNotes: [
            'Profile edits, photo uploads, and password changes require login.',
            'For security, changing your password or tapping "Logout" immediately invalidates old login tokens across older sessions.'
          ],
          caption: 'Dashboard header showing Language selector and open Profile menu (My Profile, Appearance, Notifications, Settings, Install App, Logout).'
        },
        'pwa-install': {
          title: 'Installing KRISHI VAANI as a Mobile App (PWA)',
          summary: 'Add KRISHI VAANI to your phone home screen for fast opening and offline support.',
          keywords: 'install app pwa mobile android iphone home screen offline icon download',
          whatItDoes: 'Installs KRISHI VAANI as a lightweight Progressive Web App (PWA) directly from your browser without heavy app-store downloads, and caches visited public pages/assets for weak village internet.',
          whereToFind: 'Tap "Install App" in the header / Profile menu / Mobile Drawer on farmer pages, or "Install App" inside the shared footer.',
          steps: [
            'Open KRISHI VAANI in Chrome/Edge (Android) or Safari (iPhone).',
            'Tap "Install App" in the top bar (desktop/tablet), mobile hamburger menu drawer, or page footer.',
            'On Android Chrome: confirm by tapping "Install" in the browser popup (or browser menu ⋮ → "Install app" / "Add to Home screen").',
            'On iPhone Safari: tap the Share button (square with up arrow) and choose "Add to Home Screen".',
            'Open the KRISHI VAANI icon from your home screen anytime—previously visited pages and public Market/News/Help data stay available even if signal drops briefly.'
          ],
          example: 'After tapping "Install App" in the mobile drawer on Android Chrome, a KRISHI VAANI icon appears beside WhatsApp and opens straight to Dashboard.',
          importantNotes: [
            'Private pages require signing in at least once; offline cache stores only safe public/app-shell pages and never exposes private farmer data after logout.',
            'If signal drops while opening an uncached page, a clean offline screen appears and automatically reloads once internet returns.'
          ],
          caption: 'Mobile Drawer showing the "Install App" option alongside My Profile and navigation menu.'
        }
      }
    },

    hi: {
      ui: {
        badge: 'सहायता केंद्र • कृषि वाणी उपयोग गाइड',
        heroTitle: 'कृषि वाणी (KRISHI VAANI) किसान सहायता केंद्र',
        heroSubtitle: 'पंजीकरण और मंडी भाव से लेकर मौसम, फसल अलर्ट, सरकारी सब्सिडी और फार्म अकाउंट्स तक—हर सुविधा के लिए आसान चरण-दर-चरण जानकारी।',
        searchPlaceholder: 'सहायता विषय खोजें (जैसे मंडी, मौसम, पासवर्ड, सब्सिडी, इंस्टॉल)...',
        clearSearch: 'साफ़ करें',
        topicsHeading: 'सभी 13 सहायता विषय',
        mobileTopicsBtn: 'विषय चुनें',
        gettingStartedEyebrow: 'नए किसानों के लिए',
        gettingStartedTitle: '3 आसान चरणों में शुरुआत करें',
        gettingStartedDesc: 'क्या आप पहली बार कृषि वाणी उपयोग कर रहे हैं? अपनी भाषा में स्थानीय सलाह पाने के लिए ये तीन कदम अपनाएं।',
        gettingStartedCta1: 'निःशुल्क खाता बनाएं',
        gettingStartedCta2: 'मंडी भाव देखें',
        whatItDoesLabel: 'यह सुविधा क्या करती है',
        whereToFindLabel: 'यह कहाँ मिलेगी',
        stepsLabel: 'कदम-दर-कदम तरीका',
        exampleLabel: 'उदाहरण',
        importantLabel: 'ज़रूरी बातें',
        openFeatureLabel: 'सुविधा खोलें',
        loginRequiredTag: 'लॉगिन आवश्यक है',
        publicTag: 'बिना लॉगिन खुला है',
        mixedTag: 'देखना खुला / सहेजने हेतु लॉगिन',
        prevTopicLabel: 'पिछला विषय',
        nextTopicLabel: 'अगला विषय',
        backToTopLabel: 'सभी विषय',
        backHomeLabel: 'होम पेज पर लौटें',
        backDashLabel: 'डैशबोर्ड पर लौटें',
        noResultsTitle: 'कोई मिलता-जुलता विषय नहीं मिला',
        noResultsDesc: 'मौसम, मंडी, अलर्ट, सब्सिडी, हिसाब, पासवर्ड या इंस्टॉल जैसे सरल शब्द खोजें।',
        showingCount: '{total} में से {shown} विषय दिख रहे हैं'
      },
      gettingStartedSteps: [
        { title: 'अपनी भाषा चुनें', desc: 'ऊपर दिए भाषा मेनू से हिन्दी, English, ಕನ್ನಡ, తెలుగు, தமிழ் या മലയാളം चुनें।' },
        { title: 'खाता बनाएं और गाँव सेट करें', desc: '"शुरू करें (Get Started)" दबाएं, 10 अंकों का मोबाइल नंबर डालें, खोजकर राज्य/UT चुनें और GPS से लोकेशन भरें।' },
        { title: 'सुबह अपना कृषि सारांश देखें', desc: 'हर दिन डैशबोर्ड खोलकर मौसम, आज की कृषि स्थिति, नज़दीकी मंडी भाव और फसल अलर्ट जांचें।' }
      ],
      topics: {
        'registration-login': {
          title: 'पंजीकरण और लॉग इन',
          summary: '1 मिनट से कम समय में निःशुल्क किसान खाता बनाएं और सुरक्षित लॉग इन करें।',
          keywords: 'पंजीकरण लॉगिन पासवर्ड मोबाइल राज्य केंद्र शासित प्रदेश gps खाता',
          whatItDoes: 'आपका गाँव/लोकेशन, फसलें, पसंदीदा भाषा, कस्टम मौसम अलर्ट और फार्म अकाउंट्स सुरक्षित रखता है।',
          whereToFind: 'होम पेज पर "Get Started" (register.html) से नया खाता बनाएं या "Login" (login.html) से साइन इन करें।',
          steps: [
            'होम पेज पर "Get Started" दबाएं।',
            'अपना पूरा नाम और 10 अंकों का मोबाइल नंबर (+91 सहित या बिना) भरें।',
            'कम से कम 8 अक्षरों का पासवर्ड बनाएं (आँख आइकन से जांच सकते हैं)।',
            '"State" बॉक्स खोलें, "Search state or union territory..." में राज्य का नाम टाइप करें (सभी 28 राज्य और 8 केंद्र शासित प्रदेश वर्णमाला क्रम में हैं) और चुनें।',
            'ज़िला/शहर/गाँव लिखें या "GPS" दबाकर सटीक निर्देशांक भरें, फिर "Sign Up" दबाएं।',
            'अगली बार "Login" पर मोबाइल नंबर और पासवर्ड डालकर लॉग इन करें।'
          ],
          example: 'रमेश राज्य खोज में "Madh" टाइप कर "Madhya Pradesh" चुनते हैं, GPS से गाँव भरते हैं और 8-अक्षर का पासवर्ड बनाकर सीधे डैशबोर्ड पर पहुंच जाते हैं।',
          importantNotes: [
            'कृषि वाणी मोबाइल नंबर और पासवर्ड से लॉग इन कराता है (SMS OTP के इंतज़ार की ज़रूरत नहीं)।',
            'अपना पासवर्ड किसी से साझा न करें। पासवर्ड भूलने पर लॉग इन पेज पर "Need help with your password?" देखें।'
          ],
          caption: 'पंजीकरण पेज जहाँ खोज सुविधा के साथ सभी 36 राज्यों और केंद्र शासित प्रदेशों की सूची दिखती है।'
        },
        'farmer-dashboard': {
          title: 'किसान डैशबोर्ड और नेविगेशन',
          summary: 'मौसम, फसल सलाह, सहेजी गई फसलें और त्वरित लिंक एक ही स्क्रीन पर।',
          keywords: 'डैशबोर्ड नेविगेशन कार्ड फसलें मंडी फार्म अकाउंट्स',
          whatItDoes: 'ताज़ा मौसम, आज की कृषि स्थिति, मौसमी फसल सुझाव, AI फसल सलाहकार, मेरी फसलें, फार्म अकाउंट्स शॉर्टकट और नज़दीकी मंडियों को एक जगह दिखाता है।',
          whereToFind: 'लॉग इन के तुरंत बाद खुलता है (dashboard.html), या ऊपर मेनू / नीचे मोबाइल बार में "Dashboard" दबाएं।',
          steps: [
            'सबसे ऊपर स्वागत पट्टी में अपना गाँव/ज़िला जांचें।',
            '"Today’s Agricultural Status" के तीन रंगीन कार्ड (फसल स्वास्थ्य, बारिश जोखिम, अनुशंसित कार्य) पढ़ें।',
            'सारांश सुनने के लिए "Listen Brief" बटन दबाएं।',
            'नीचे "Seasonal Crop Recommendations" देखें, "My Saved Crops (+ Add Crop)" में अपनी फसल जोड़ें या "Open Farm Accounts" खोलें।',
            'ऊपर या नीचे दिए मेनू (Dashboard, Marketplace, Crop Alerts, Agri-News, Farm Accounts, Help) से किसी भी पेज पर जाएं।'
          ],
          example: 'रमेश सुबह डैशबोर्ड खोलते हैं, "Listen Brief" सुनते हैं और "+ Add Crop" से अपनी 2 एकड़ टमाटर फसल जोड़ते हैं।',
          importantNotes: [
            'डैशबोर्ड देखने के लिए लॉग इन होना आवश्यक है।',
            'किसी भी डिवाइस पर अपनी फसलें देखने के लिए उन्हें "My Saved Crops" में सहेजें।'
          ],
          caption: 'डैशबोर्ड के कार्ड: खेती सलाह, फार्म अकाउंट्स बहीखाता, मेरी फसलें और नज़दीकी मंडी भाव।'
        },
        'weather': {
          title: 'मौसम जानकारी और छिड़काव समय',
          summary: 'स्थानीय तापमान, नमी, हवा, बारिश और छिड़काव का सही समय देखें।',
          keywords: 'मौसम बारिश तापमान नमी हवा छिड़काव स्प्रे नक्शा gps',
          whatItDoes: 'आपके खेत की GPS लोकेशन के लिए ताज़ा तापमान, नमी, हवा की गति, 24–48 घंटे की बारिश संभावना, "Best Spray Slot" और इंटरैक्टिव मानचित्र दिखाता है।',
          whereToFind: 'लॉग इन के बाद डैशबोर्ड के ऊपरी भाग में, और Crop Alerts (crop-alerts.html) के मौसम सारांश में।',
          steps: [
            'डैशबोर्ड खोलें और गाँव के नाम के पास लोकेशन देखें।',
            'नए खेत या बदली लोकेशन के लिए "Refresh Location" दबाएं।',
            '5 मौसम कार्ड (Humidity, Wind, Pressure, Visibility, Feels Like) जांचें।',
            'छिड़काव से पहले Spray Window और 24-Hour Weather Forecast में "Best Spray Slot" व "Rain Peak" देखें।',
            'मोबाइल पर जगह बचाने के लिए मानचित्र के ऊपर "Hide Map" दबा सकते हैं।'
          ],
          example: 'दवाई छिड़कने से पहले किसान देखते हैं कि हवा 3.2 m/s और बारिश 0% है, इसलिए शाम का समय सुरक्षित है।',
          importantNotes: [
            '"Refresh Location" के लिए ब्राउज़र में Location/GPS अनुमति ज़रूरी है।',
            'GPS बंद हो तो प्रोफ़ाइल या पंजीकरण में अक्षांश/देशांतर अपडेट कर सकते हैं।'
          ],
          caption: 'डैशबोर्ड मौसम कार्ड: 5 मौसम रीडिंग, आज की कृषि स्थिति और छिड़काव समय।'
        },
        'mandi-prices': {
          title: 'मंडी भाव और बाज़ार तुलना',
          summary: 'दैनिक सरकारी APMC मंडी भाव, मूल्य रुझान और नज़दीकी मंडियां खोजें।',
          keywords: 'मंडी भाव बाजार apmc टमाटर प्याज धान गेहूं मूल्य रुझान',
          whatItDoes: 'भारत की मंडियों के दैनिक Agmarknet मॉडल, न्यूनतम व अधिकतम भाव, पिछले दिनों के "Price Trends" और "Nearby Markets" का नक्शा दिखाता है।',
          whereToFind: 'ऊपर मेनू, मोबाइल बार या फ़ुटर में "Marketplace" (marketplace.html) खोलें। बिना लॉग इन भी देखा जा सकता है।',
          steps: [
            '"Marketplace" खोलें। सबसे पहले "Market Prices" टैब चुना होता है।',
            'Type में "Market Prices (Govt)" चुनें, फिर State, District और Commodity चुनें (या टमाटर, प्याज, धान जैसे फसल बटन दबाएं) और "Apply" क्लिक करें।',
            'ऊपर सारांश पट्टी (Active Mandis, Total Mandis, States Covered, Commodities, Latest Date) और तालिका में ₹/क्विंटल भाव तुलना करें।',
            'भाव का उतार-चढ़ाव देखने के लिए ऊपर "Price Trends" टैब चुनें।',
            'लक्ष्य मूल्य अलर्ट सेट करने के लिए "Price Alerts" टैब (लॉगिन आवश्यक) खोलें।'
          ],
          example: 'किसान राज्य = कर्नाटक और टमाटर बटन चुनकर "Apply" दबाते हैं और आसपास की मंडियों के मॉडल भाव की तुलना करते हैं।',
          importantNotes: [
            'मंडी भाव और मूल्य रुझान बिना लॉग इन देखे जा सकते हैं; "Price Alerts" सहेजने के लिए लॉग इन ज़रूरी है।',
            'अवकाश के दिन कुछ मंडियों का डेटा खाली हो सकता है—Reset बटन दबाकर पूरे राज्य के भाव देखें।'
          ],
          caption: 'मंडी बाज़ार पेज: सारांश आंकड़े, राज्य/ज़िला फ़िल्टर और फसल बटन।'
        },
        'crop-alerts': {
          title: 'फसल अलर्ट और AlertGuard',
          summary: 'मौसम आधारित फसल रोग जोखिम, 5-दिन का अनुमान और कस्टम नियम देखें।',
          keywords: 'फसल अलर्ट alertguard रोग कीट चेतावनी नियम तापमान बारिश',
          whatItDoes: 'Smart Crop Alert Engine (फसल अनुसार रोग चेतावनी, 48h स्प्रे/सिंचाई सलाह, 5-दिन का पूर्वानुमान, आवाज़ में सुनना) और कस्टम AlertGuard सीमाएं देता है।',
          whereToFind: 'ऊपर मेनू या मोबाइल बार में "Crop Alerts" (crop-alerts.html), या फ़ुटर / प्रोफ़ाइल से "Alert Guard" (alert-guard.html)।',
          steps: [
            '"Crop Alerts" (crop-alerts.html) खोलें।',
            '"Smart Crop Alert Engine" टैब पर अपनी फसल (धान, गेहूं, टमाटर, आलू, प्याज, कपास, मिर्च आदि) चुनें।',
            '48h Spray Window, Irrigation Advice और Crop Protection Status पढ़ें या "Listen Alerts" दबाकर सुनें।',
            'नीचे स्क्रॉल कर "5-Day Field Outlook" और तापमान/नमी/हवा/दाब के 4 ग्राफ़ देखें।',
            'अपनी खुद की अलर्ट सीमा सेट करने के लिए "AlertGuard Settings" टैब (लॉगिन आवश्यक) में फसल का नाम डालकर सीमा भरें और "Save & Check Current Weather" दबाएं।'
          ],
          example: 'टमाटर उगाने वाले किसान "Tomato" चुनकर अधिक नमी की चेतावनी देखते हैं और AlertGuard में 80% नमी व भारी बारिश अलर्ट चालू करते हैं।',
          importantNotes: [
            'सामान्य फसल विश्लेषण बिना लॉग इन उपलब्ध है; अपने कस्टम AlertGuard नियम सहेजने के लिए लॉग इन ज़रूरी है।',
            'गंभीर निर्णय से पहले स्थानीय कृषि अधिकारी से परामर्श अवश्य लें।'
          ],
          caption: 'Smart Crop Alert Engine: फसल चयन, सक्रिय AlertGuard पट्टी और मौसम सारांश।'
        },
        'notifications': {
          title: 'सूचनाएं (Notifications) और भाषा सटीकता',
          summary: 'तुरंत पुश अलर्ट चालू करें और अपनी भाषा में पिछली सूचनाएं पढ़ें।',
          keywords: 'सूचनाएं अलर्ट घंटी push notification इतिहास भाषा',
          whatItDoes: 'मौसम, फसल जोखिम, मंडी भाव और सब्सिडी से जुड़े अलर्ट इन-ऐप व पुश नोटिफिकेशन द्वारा आपकी चुनी हुई भाषा में भेजता है।',
          whereToFind: 'लॉग इन करने के बाद किसी भी पेज के ऊपर दाएं कोने में घंटी आइकन (🔔) दबाएं या alert-guard.html खोलें।',
          steps: [
            'अपने कृषि वाणी खाते में लॉग इन करें।',
            'ऊपर दाएं कोने में घंटी आइकन दबाकर "Alerts & Notifications" खोलें।',
            'हरे रंग का "Turn on alerts" बटन दबाएं और ब्राउज़र पॉपअप में "Allow" चुनें।',
            '"All", "Weather", "Crops", "Market" या "Schemes" टैब से सूचनाएं छांटें।',
            'सभी सूचनाएं पढ़ी हुई मार्क करने के लिए "Mark all read" दबाएं।'
          ],
          example: 'भाषा को हिन्दी चुनकर "Turn on alerts" चालू करने के बाद, आने वाले सभी बारिश व फसल अलर्ट हिन्दी शीर्षक और संदेश में दिखते हैं।',
          importantNotes: [
            'सूचना इतिहास और व्यक्तिगत अलर्ट के लिए लॉग इन आवश्यक है।',
            'लॉग इन अवस्था में भाषा बदलने पर भविष्य के सभी नए अलर्ट नई भाषा में आते हैं।'
          ],
          caption: 'Alerts & Notifications पैनल: "Turn on alerts" बटन और श्रेणी टैब।'
        },
        'ai-chatbot': {
          title: 'AI चैटबॉट (Krishi AI और सलाहकार)',
          summary: 'टाइप करके या बोलकर खेती के सवाल पूछें और सरल जवाब पाएं।',
          keywords: 'ai चैटबॉट krishi ai सवाल कीट खाद मिट्टी आवाज माइक',
          whatItDoes: 'हरे "Krishi AI" चैटबॉट, डैशबोर्ड के "AI Crop Advisor" और सब्सिडी पेज के "Subsidies & Schemes Assistant" से तुरंत कृषि मार्गदर्शन देता है।',
          whereToFind: 'लॉग इन के बाद ऊपर दाएं हरा "Krishi AI" बटन, डैशबोर्ड पर "AI Crop Advisor", या subsidies.html पर सब्सिडी सहायक।',
          steps: [
            'लॉग इन करें और ऊपर दाएं "Krishi AI" बटन दबाएं।',
            'त्वरित बटन ("Crop Pests", "Spray Today?", "Soil & Water") चुनें या अपना सवाल लिखें।',
            'बोलकर पूछने के लिए माइक आइकन दबाएं, और जवाब सुनने के लिए "Listen" दबाएं।',
            'डैशबोर्ड में "AI Crop Advisor" में फसल लिखकर "Get Advice" दबाएं और सुझाव को "Saved Farm Log" में सहेजें।'
          ],
          example: 'किसान Krishi AI खोलकर पूछते हैं: "बारिश के बाद धान की पत्तियां पीली पड़ रही हैं, क्या करूं?" और Listen दबाकर सलाह सुनते हैं।',
          importantNotes: [
            'Krishi AI चैट व Saved Farm Log के लिए लॉग इन आवश्यक है; Subsidies Assistant बिना लॉग इन भी चलता है।',
            'चैट में कभी भी आधार नंबर, बैंक विवरण या पासवर्ड न लिखें।'
          ],
          caption: 'डैशबोर्ड पर खुला Krishi AI चैट विंडो: त्वरित सुझाव, माइक और Listen बटन।'
        },
        'agri-news': {
          title: 'कृषि समाचार (Agri-News)',
          summary: 'भारत के ताज़ा खेती समाचार, मौसम और योजनाओं की खबरें अपनी भाषा में पढ़ें।',
          keywords: 'समाचार न्यूज योजनाएं मौसम कृषि तकनीक बुकमार्क',
          whatItDoes: 'देश भर के कृषि समाचार दिखाता है जिन्हें आप खोज सकते हैं, श्रेणी से छांट सकते हैं, Saved में सहेज सकते हैं और सभी 6 भाषाओं में पढ़ सकते हैं।',
          whereToFind: 'ऊपर मेनू, मोबाइल बार या फ़ुटर में "Agri-News" (news.html) खोलें। बिना लॉग इन उपलब्ध है।',
          steps: [
            '"Agri-News" (news.html) खोलें।',
            'खोज बॉक्स में मानसून, MSP, सिंचाई या फसल बीमा जैसे शब्द लिखकर खोजें।',
            'श्रेणी बटन चुनें: "All News", "Crops & Market", "Weather", "Govt Schemes", "Agri-Tech", या "Saved"।',
            'अपनी भाषा में पढ़ने के लिए ऊपर भाषा चयन से हिन्दी या अपनी पसंद की भाषा चुनें।',
            'जरूरी खबर को बाद में पढ़ने के लिए बुकमार्क कर "Saved" में रखें।'
          ],
          example: 'किसान "Govt Schemes" बटन चुनकर सोलर पंप से जुड़ी खबर हिन्दी में पढ़ते हैं और बुकमार्क कर लेते हैं।',
          importantNotes: [
            'कृषि समाचार पढ़ने के लिए लॉग इन ज़रूरी नहीं है।',
            'Saved की गई खबरें आपके वर्तमान ब्राउज़र में सुरक्षित रहती हैं।'
          ],
          caption: 'Farmer News & Updates पेज: खोज बॉक्स, श्रेणी फ़िल्टर और सब्सिडी स्विच बटन।'
        },
        'government-subsidies': {
          title: 'सरकारी सब्सिडी और योजनाएं',
          summary: 'केंद्र व राज्य योजनाएं खोजें, पात्रता जांचें और आधिकारिक पोर्टल खोलें।',
          keywords: 'सब्सिडी योजना pm-kisan ट्रैक्टर सिंचाई सोलर पोर्टल दस्तावेज पात्रता',
          whatItDoes: '18+ केंद्र और राज्य कृषि योजनाओं की जानकारी, आधिकारिक पोर्टल स्थिति, आसान फ़िल्टर और Subsidies & Schemes Assistant प्रदान करता है।',
          whereToFind: '"Agri-News" खोलकर ऊपर "Subsidies for Farmers" पिल दबाएं, या सीधे subsidies.html खोलें।',
          steps: [
            '"Subsidies for Farmers" (subsidies.html) खोलें।',
            'कीवर्ड (जैसे PM-KISAN, ट्रैक्टर, सोलर) लिखें या स्तर, राज्य, आवेदन स्थिति व श्रेणी से फ़िल्टर करें।',
            'प्रत्येक योजना कार्ड पर आधिकारिक सरकारी पोर्टल की स्थिति देखें और आवेदन के लिए आधिकारिक लिंक खोलें।',
            '"Subsidies & Schemes Assistant" में योजना चुनकर "Am I eligible?", "Benefits & Subsidy" या "Documents Needed" पूछें।'
          ],
          example: 'किसान राज्य चुनकर "Irrigation Subsidies" पर क्लिक करते हैं और सहायक से ज़रूरी दस्तावेजों की सूची पूछते हैं।',
          importantNotes: [
            'कृषि वाणी कोई शुल्क नहीं लेता और न ही सीधे फॉर्म भरवाता है—आवेदन केवल आधिकारिक सरकारी पोर्टल से ही करें।',
            'योजनाएं व सहायक बिना लॉग इन चलते हैं; योजना अलर्ट सहेजने के लिए लॉग इन ज़रूरी है।'
          ],
          caption: 'Subsidies for Farmers पेज: फ़िल्टर, पोर्टल जांच और सब्सिडी सहायक।'
        },
        'marketplace': {
          title: 'किसान बाज़ार (Marketplace खरीद-बिक्री)',
          summary: 'किसान बिक्री प्रस्ताव व खरीदार मांग देखें, या अपनी उपज पोस्ट करें।',
          keywords: 'बाजार खरीद बिक्री प्रस्ताव मांग पोस्ट लिस्टिंग उपज',
          whatItDoes: 'किसानों और खरीदारों/FPO को सीधे जोड़ता है जहाँ आप बिक्री प्रस्ताव, खरीदार आवश्यकताएं और अपनी पोस्ट की गई फसलें प्रबंधित कर सकते हैं।',
          whereToFind: 'ऊपर मेनू, मोबाइल बार या फ़ुटर से "Marketplace" (marketplace.html) खोलें।',
          steps: [
            'marketplace.html पर तालिका के ऊपर "Farmer Sell Offers" या "Buyer Requirements" टैब चुनें।',
            'राज्य, ज़िला, फसल, कीमत या मात्रा फ़िल्टर चुनकर "Apply" दबाएं।',
            'पूरा विवरण देखने के लिए किसी भी कार्ड पर क्लिक करें।',
            'अपनी फसल बेचने या मांग डालने के लिए लॉग इन करें, हरा "+ Post Listing" बटन दबाएं और विवरण सबमिट करें।',
            'अपनी पुरानी पोस्ट संपादित करने या हटाने के लिए "My Listings" टैब खोलें।'
          ],
          example: '25 क्विंटल प्याज की कटाई के बाद किसान लॉग इन कर "+ Post Listing" में ₹1,850/क्विंटल दर डालते हैं।',
          importantNotes: [
            'प्रस्ताव देखना बिना लॉग इन खुला है; "+ Post Listing" और "My Listings" के लिए लॉग इन ज़रूरी है।',
            'पैसे या माल के लेन-देन से पहले खरीदार/विक्रेता की पुष्टि स्वयं अवश्य करें।'
          ],
          caption: 'Marketplace पेज: Farmer Sell Offers, Buyer Requirements और Nearby Markets।'
        },
        'farm-accounts': {
          title: 'फार्म अकाउंट्स बहीखाता (Farm Accounts)',
          summary: 'कटाई, बचा स्टॉक, बिक्री, बकाया, खर्च और नकद शेष का पूरा हिसाब रखें।',
          keywords: 'फार्म अकाउंट्स बहीखाता हिसाब कटाई बिक्री खर्च भुगतान स्टॉक लाभ',
          whatItDoes: '6 लाइव सारांश कार्ड (Harvested, Stock Left, Sales Amount, Money Pending, Paid Expenses, Cash Balance) और 7 आसान टैब के साथ डिजिटल बहीखाता देता है।',
          whereToFind: 'लॉग इन कर ऊपर मेनू / मोबाइल बार में "Farm Accounts" दबाएं या डैशबोर्ड पर "Open Farm Accounts" (farm-accounts.html) खोलें।',
          steps: [
            'लॉग इन स्थिति में "Farm Accounts" (farm-accounts.html) खोलें।',
            '"Add Harvest" में फसल, सीजन (Kharif/Rabi/Summer/Zaid), तारीख, मात्रा और इकाई (kg/quintal/tonne) दर्ज करें।',
            'फसल बेचने पर "Add Sale" भरें—बचा स्टॉक अपने आप कम होगा और बिक्री राशि जुड़ जाएगी।',
            'खरीदार से पैसा मिलने पर "Add Payment" दर्ज करें ताकि "Money Pending" और "Cash Balance" सही अपडेट हों।',
            'बीज, खाद, मजदूरी के लिए "Add Expense", घर उपयोग/नुकसान के लिए "Own Use / Loss" और पूरा लेखा "Summary" व "Records" में देखें।'
          ],
          example: 'सुरेश 10 क्विंटल (1,000 kg) धान जोड़ते हैं, 6 क्विंटल ₹14,400 में बेचते हैं, ₹10,000 प्राप्त भुगतान और ₹2,500 खाद खर्च लिखते हैं—Cash Balance ₹7,500 और Stock Left 400 kg दिखता है।',
          importantNotes: [
            'लॉग इन आवश्यक है; हर किसान का हिसाब पूरी तरह निजी रहता है।',
            'बिना बिका स्टॉक और बिना भुगतान वाला पारिवारिक श्रम Cash Balance में नहीं जुड़ता।'
          ],
          caption: 'Farm Accounts बहीखाता: 6 मुख्य संख्या कार्ड और 7 सरल टैब।'
        },
        'profile-language': {
          title: 'प्रोफ़ाइल और भाषा सेटिंग्स',
          summary: 'फोटो, नाम, मोबाइल, पासवर्ड, डार्क/लाइट थीम और ऐप भाषा बदलें।',
          keywords: 'प्रोफाइल भाषा सेटिंग्स थीम डार्क लाइट पासवर्ड फोटो लॉगआउट',
          whatItDoes: 'सभी 6 भाषाओं में स्विच करने, दिन/रात की थीम बदलने, प्रोफ़ाइल नाम/नंबर/फोटो अपडेट करने, पासवर्ड बदलने और लॉग आउट करने की सुविधा देता है।',
          whereToFind: 'किसान पेजों के ऊपर दाएं: भाषा मेनू (#langSelect) और प्रोफ़ाइल बटन (#profileDropdownBtn)।',
          steps: [
            'ऊपर दाएं भाषा ड्रॉपडाउन से कभी भी English, हिन्दी, ಕನ್ನಡ, తెలుగు, தமிழ் या മലയാളം चुनें।',
            'खाता विकल्पों के लिए (लॉग इन आवश्यक) अपने नाम वाले बटन पर क्लिक करें।',
            'नाम, मोबाइल नंबर या फोटो ("Change Photo") बदलने के लिए "My Profile" खोलें।',
            '"Appearance" के पास डार्क, लाइट या सिस्टम आइकन दबाकर स्क्रीन थीम बदलें।',
            '"Settings" / "Change Password" से पासवर्ड अपडेट करें या साझा फोन पर "Logout" करें।'
          ],
          example: 'लॉग इन अवस्था में भाषा बदलने पर पूरा इंटरफ़ेस तुरंत नई भाषा में दिखता है और भविष्य के अलर्ट उसी भाषा में सहेजे जाते हैं।',
          importantNotes: [
            'प्रोफ़ाइल संपादन, फोटो और पासवर्ड बदलने के लिए लॉग इन आवश्यक है।',
            'सुरक्षा हेतु पासवर्ड बदलने या Logout करने पर पुराने डिवाइस सत्र तुरंत बंद हो जाते हैं।'
          ],
          caption: 'डैशबोर्ड हेडर: भाषा चयन और प्रोफ़ाइल मेनू (My Profile, Appearance, Notifications, Settings, Install App, Logout)।'
        },
        'pwa-install': {
          title: 'मोबाइल ऐप (PWA) के रूप में इंस्टॉल करें',
          summary: 'तेज़ उपयोग और कम नेटवर्क में भी सहायता के लिए होम स्क्रीन पर जोड़ें।',
          keywords: 'इंस्टॉल ऐप मोबाइल pwa होम स्क्रीन ऑफलाइन android iphone',
          whatItDoes: 'बिना बड़े ऐप स्टोर डाउनलोड के सीधे ब्राउज़र से कृषि वाणी को फोन की होम स्क्रीन पर ऐप की तरह जोड़ता है और देखे गए सार्वजनिक पेज ऑफलाइन कैश करता है।',
          whereToFind: 'हेडर, प्रोफ़ाइल मेनू, मोबाइल ड्रॉअर या फ़ुटर में "Install App" बटन।',
          steps: [
            'Android Chrome/Edge या iPhone Safari में कृषि वाणी खोलें।',
            'ऊपर बार, मोबाइल ड्रॉअर या फ़ुटर में "Install App" दबाएं।',
            'Android Chrome में "Install" पॉपअप की पुष्टि करें (या ब्राउज़र मेनू ⋮ → "Install app")।',
            'iPhone Safari में नीचे Share आइकन दबाकर "Add to Home Screen" चुनें।',
            'अब होम स्क्रीन के कृषि वाणी आइकन से सीधे खोलें—कम नेटवर्क पर भी पहले देखे गए मंडी/समाचार/सहायता पेज खुल जाते हैं।'
          ],
          example: 'मोबाइल ड्रॉअर से "Install App" दबाने पर किसान के फोन में कृषि वाणी का आइकन जुड़ जाता है जो सीधे डैशबोर्ड खोलता है।',
          importantNotes: [
            'निजी पेजों के लिए कम से कम एक बार लॉग इन होना ज़रूरी है; लॉग आउट के बाद ऑफलाइन कैश निजी डेटा सुरक्षित रूप से साफ कर देता है।',
            'इंटरनेट कटने पर साफ ऑफलाइन स्क्रीन दिखती है और नेटवर्क लौटते ही पेज अपडेट हो जाता है।'
          ],
          caption: 'मोबाइल ड्रॉअर मेनू जहाँ My Profile, Install App और नेविगेशन विकल्प दिखते हैं।'
        }
      }
    },

    kn: {
      ui: {
        badge: 'ಸಹಾಯ ಕೇಂದ್ರ • ಕೃಷಿ ವಾಣಿ ಬಳಕೆ ಮಾರ್ಗದರ್ಶಿ',
        heroTitle: 'ಕೃಷಿ ವಾಣಿ (KRISHI VAANI) ರೈತ ಸಹಾಯ ಕೇಂದ್ರ',
        heroSubtitle: 'ನೋಂದಣಿ ಮತ್ತು ದೈನಂದಿನ ಮಂಡಿ ಬೆಲೆಗಳಿಂದ ಹವಾಮಾನ, ಬೆಳೆ ಎಚ್ಚರಿಕೆಗಳು, ಸರ್ಕಾರಿ ಸಬ್ಸಿಡಿಗಳು ಮತ್ತು ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್‌ವರೆಗೆ ಪ್ರತಿ ಸೌಲಭ್ಯದ ಸರಳ ಹಂತ-ಹಂತದ ವಿವರಣೆ.',
        searchPlaceholder: 'ಸಹಾಯ ವಿಷಯ ಹುಡುಕಿ (ಉದಾ: ಮಂಡಿ, ಹವಾಮಾನ, ಪಾಸ್‌ವರ್ಡ್, ಸಬ್ಸಿಡಿ, ಇನ್‌ಸ್ಟಾಲ್)...',
        clearSearch: 'ತೆರವು',
        topicsHeading: 'ಎಲ್ಲಾ 13 ಸಹಾಯ ವಿಷಯಗಳು',
        mobileTopicsBtn: 'ವಿಷಯಗಳು',
        gettingStartedEyebrow: 'ಹೊಸ ರೈತರಿಗಾಗಿ',
        gettingStartedTitle: '3 ಸರಳ ಹಂತಗಳಲ್ಲಿ ಪ್ರಾರಂಭಿಸಿ',
        gettingStartedDesc: 'ಕೃಷಿ ವಾಣಿಯನ್ನು ಮೊದಲ ಬಾರಿ ಬಳಸುತ್ತಿದ್ದೀರಾ? ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಸ್ಥಳೀಯ ಕೃಷಿ ಸಲಹೆ ಪಡೆಯಲು ಈ ಮೂರು ಹಂತಗಳನ್ನು ಅನುಸರಿಸಿ.',
        gettingStartedCta1: 'ಉಚಿತ ಖಾತೆ ತೆರೆಯಿರಿ',
        gettingStartedCta2: 'ಮಂಡಿ ಬೆಲೆ ನೋಡಿ',
        whatItDoesLabel: 'ಈ ಸೌಲಭ್ಯ ಏನು ಮಾಡುತ್ತದೆ',
        whereToFindLabel: 'ಇದು ಎಲ್ಲಿ ಸಿಗುತ್ತದೆ',
        stepsLabel: 'ಹಂತ-ಹಂತದ ಸೂಚನೆಗಳು',
        exampleLabel: 'ಉದಾಹರಣೆ',
        importantLabel: 'ತಿಳಿದಿರಬೇಕಾದ ಪ್ರಮುಖ ಅಂಶಗಳು',
        openFeatureLabel: 'ಪುಟ ತೆರೆಯಿರಿ',
        loginRequiredTag: 'ಲಾಗಿನ್ ಅಗತ್ಯವಿದೆ',
        publicTag: 'ಲಾಗಿನ್ ಇಲ್ಲದೇ ಲಭ್ಯ',
        mixedTag: 'ನೋಡಲು ಮುಕ್ತ / ಉಳಿಸಲು ಲಾಗಿನ್',
        prevTopicLabel: 'ಹಿಂದಿನ ವಿಷಯ',
        nextTopicLabel: 'ಮುಂದಿನ ವಿಷಯ',
        backToTopLabel: 'ವಿಷಯ ಪಟ್ಟಿ',
        backHomeLabel: 'ಮುಖಪುಟಕ್ಕೆ ಹಿಂತಿರುಗಿ',
        backDashLabel: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಿ',
        noResultsTitle: 'ಹೊಂದಾಣಿಕೆಯ ವಿಷಯ ಕಂಡುಬಂದಿಲ್ಲ',
        noResultsDesc: 'ಹವಾಮಾನ, ಮಂಡಿ, ಎಚ್ಚರಿಕೆ, ಸಬ್ಸಿಡಿ, ಲೆಕ್ಕ, ಪಾಸ್‌ವರ್ಡ್ ಅಥವಾ ಇನ್‌ಸ್ಟಾಲ್ ನಂತಹ ಸರಳ ಪದಗಳನ್ನು ಹುಡುಕಿ.',
        showingCount: '{total} ರಲ್ಲಿ {shown} ವಿಷಯಗಳು ಕಾಣಿಸುತ್ತಿವೆ'
      },
      gettingStartedSteps: [
        { title: 'ನಿಮ್ಮ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ', desc: 'ಮೇಲ್ಭಾಗದ ಭಾಷಾ ಪಟ್ಟಿಯಿಂದ ಕನ್ನಡ, English, हिन्दी, తెలుగు, தமிழ் ಅಥವಾ മലയാളം ಆಯ್ಕೆಮಾಡಿ.' },
        { title: 'ನೋಂದಣಿ ಮಾಡಿ ಮತ್ತು ಸ್ಥಳ ಉಳಿಸಿ', desc: '"Get Started" ಒತ್ತಿ, 10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನಮೂದಿಸಿ, ಹುಡುಕಾಟದ ಮೂಲಕ ರಾಜ್ಯ/UT ಆಯ್ಕೆಮಾಡಿ ಹಾಗೂ GPS ಒತ್ತಿ.' },
        { title: 'ಬೆಳಗಿನ ಕೃಷಿ ವರದಿ ನೋಡಿ', desc: 'ಪ್ರತಿದಿನ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆದು ಹವಾಮಾನ, ಇಂದಿನ ಕೃಷಿ ಸ್ಥಿತಿ, ಹತ್ತಿರದ ಮಂಡಿ ಬೆಲೆ ಮತ್ತು ಬೆಳೆ ಎಚ್ಚರಿಕೆ ನೋಡಿ.' }
      ],
      topics: {
        'registration-login': {
          title: 'ನೋಂದಣಿ ಮತ್ತು ಲಾಗಿನ್',
          summary: 'ಒಂದು ನಿಮಿಷದೊಳಗೆ ಉಚಿತ ರೈತ ಖಾತೆ ರಚಿಸಿ ಮತ್ತು ಸುರಕ್ಷಿತವಾಗಿ ಲಾಗಿನ್ ಆಗಿ.',
          keywords: 'ನೋಂದಣಿ ಲಾಗಿನ್ ಪಾಸ್‌ವರ್ಡ್ ಮೊಬೈಲ್ ರಾಜ್ಯ ಕೇಂದ್ರಾಡಳಿತ gps ಖಾತೆ',
          whatItDoes: 'ನಿಮ್ಮ ಗ್ರಾಮದ ಸ್ಥಳ, ಬೆಳೆಗಳು, ಭಾಷಾ ಆದ್ಯತೆ, ಹವಾಮಾನ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್ ದಾಖಲೆಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸುತ್ತದೆ.',
          whereToFind: 'ಮುಖಪುಟದಲ್ಲಿ ಹೊಸ ಖಾತೆಗೆ "Get Started" (register.html) ಅಥವಾ ಈಗಾಗಲೇ ಖಾತೆ ಇದ್ದರೆ "Login" (login.html) ಒತ್ತಿ.',
          steps: [
            'ಮುಖಪುಟದಲ್ಲಿ "Get Started" ಒತ್ತಿ.',
            'ನಿಮ್ಮ ಪೂರ್ಣ ಹೆಸರು ಮತ್ತು 10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (+91 ಸಹಿತ ಅಥವಾ ಇಲ್ಲದೇ) ನಮೂದಿಸಿ.',
            'ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳ ಪಾಸ್‌ವರ್ಡ್ ರಚಿಸಿ (ಕಣ್ಣಿನ ಐಕಾನ್ ಒತ್ತಿ ಪರಿಶೀಲಿಸಬಹುದು).',
            'State ಪಟ್ಟಿ ತೆರೆಯಿರಿ, "Search state or union territory..." ನಲ್ಲಿ ರಾಜ್ಯದ ಹೆಸರು ಟೈಪ್ ಮಾಡಿ (ಎಲ್ಲಾ 28 ರಾಜ್ಯಗಳು ಮತ್ತು 8 UTಗಳು ಅಕ್ಷರಮಾಲೆಯ ಕ್ರಮದಲ್ಲಿವೆ) ಆಯ್ಕೆಮಾಡಿ.',
            'ಜಿಲ್ಲೆ / ನಗರ / ಗ್ರಾಮ ನಮೂದಿಸಿ ಅಥವಾ "GPS" ಒತ್ತಿ, ನಂತರ "Sign Up" ಒತ್ತಿ.',
            'ಮುಂದಿನ ಬಾರಿ "Login" ಒತ್ತಿ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ.'
          ],
          example: 'ರಮೇಶ್ ರಾಜ್ಯ ಹುಡುಕಾಟದಲ್ಲಿ "Karn" ಟೈಪ್ ಮಾಡಿ "Karnataka" ಆಯ್ಕೆಮಾಡಿ, ಮಂಡ್ಯ ಹತ್ತಿರ GPS ಒತ್ತಿ ತಕ್ಷಣ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯುತ್ತಾರೆ.',
          importantNotes: [
            'ಕೃಷಿ ವಾಣಿ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಲಾಗಿನ್ ಬಳಸುತ್ತದೆ (SMS OTP ಕಾಯುವ ಅಗತ್ಯವಿಲ್ಲ).',
            'ಪಾಸ್‌ವರ್ಡ್ ಮರೆತರೆ ಲಾಗಿನ್ ಪುಟದ "Need help with your password?" ನೋಡಿ.'
          ],
          caption: 'ಅಕ್ಷರಮಾಲೆ ಕ್ರಮದಲ್ಲಿ ಹುಡುಕಬಹುದಾದ 36 ರಾಜ್ಯ/UT ಪಟ್ಟಿಯೊಂದಿಗೆ ರೈತ ನೋಂದಣಿ ಪರದೆ.'
        },
        'farmer-dashboard': {
          title: 'ರೈತರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಮತ್ತು ನ್ಯಾವಿಗೇಷನ್',
          summary: 'ದೈನಂದಿನ ಹವಾಮಾನ, ಬೆಳೆ ಸಲಹೆ, ಉಳಿಸಿದ ಬೆಳೆಗಳು ಮತ್ತು ಮುಖ್ಯ ಸೇವೆಗಳ ಕಾರ್ಡ್‌ಗಳು.',
          keywords: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ನ್ಯಾವಿಗೇಷನ್ ಕಾರ್ಡ್ ಬೆಳೆಗಳು ಮಂಡಿ ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್',
          whatItDoes: 'ಪ್ರಸ್ತುತ ಹವಾಮಾನ, ಇಂದಿನ ಕೃಷಿ ಸ್ಥಿತಿ, ಹಂಗಾಮಿ ಬೆಳೆ ಸಲಹೆಗಳು, AI ಬೆಳೆ ಸಲಹೆಗಾರ, ನನ್ನ ಬೆಳೆಗಳು, ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್ ಮತ್ತು ಹತ್ತಿರದ ಮಂಡಿಗಳನ್ನು ಒಂದೇ ಪುಟದಲ್ಲಿ ತೋರಿಸುತ್ತದೆ.',
          whereToFind: 'ಲಾಗಿನ್ ಆದ ತಕ್ಷಣ ತೆರೆಯುತ್ತದೆ (dashboard.html), ಅಥವಾ ಮೇಲಿನ/ಕೆಳಗಿನ ನ್ಯಾವಿಗೇಷನ್‌ನಲ್ಲಿ "Dashboard" ಒತ್ತಿ.',
          steps: [
            'ಮೇಲ್ಭಾಗದಲ್ಲಿ ನಿಮ್ಮ ಗ್ರಾಮ/ಜಿಲ್ಲೆಯ ಹೆಸರು ಸರಿಯಾಗಿದೆಯೇ ನೋಡಿ.',
            '"Today’s Agricultural Status" ಅಡಿಯಲ್ಲಿರುವ 3 ಬಣ್ಣದ ಕಾರ್ಡ್‌ಗಳನ್ನು (ಬೆಳೆ ಸ್ಥಿತಿ, ಮಳೆ ಅಪಾಯ, ಶಿಫಾರಸು ಕ್ರಮ) ಓದಿ.',
            'ವರದಿಯನ್ನು ಕೇಳಲು "Listen Brief" ಒತ್ತಿ.',
            'ಕೆಳಗೆ "Seasonal Crop Recommendations", "My Saved Crops (+ Add Crop)" ಮತ್ತು "Open Farm Accounts" ಬಳಸಿ.',
            'ಬೇರೆ ವಿಭಾಗಗಳಿಗೆ ಹೋಗಲು ಮೇಲಿನ ಮೆನು ಅಥವಾ ಕೆಳಗಿನ ಮೊಬೈಲ್ ಬಾರ್ (Dashboard, Marketplace, Crop Alerts, Agri-News, Farm Accounts, Help) ಬಳಸಿ.'
          ],
          example: 'ಬೆಳಿಗ್ಗೆ ರಮೇಶ್ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆದು "Listen Brief" ಕೇಳುತ್ತಾರೆ ಮತ್ತು "+ Add Crop" ಮೂಲಕ 2 ಎಕರೆ ಟೊಮೆಟೊ ಸೇರಿಸುತ್ತಾರೆ.',
          importantNotes: [
            'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಲು ಲಾಗಿನ್ ಅಗತ್ಯವಿದೆ.',
            'ಎಲ್ಲಾ ಸಾಧನಗಳಲ್ಲಿ ನಿಮ್ಮ ಬೆಳೆ ವಿವರ ಉಳಿಸಲು "My Saved Crops" ಬಳಸಿ.'
          ],
          caption: 'ರೈತರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್: ಕೃಷಿ ಸಲಹೆ, ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್, ಉಳಿಸಿದ ಬೆಳೆಗಳು ಮತ್ತು ಹತ್ತಿರದ ಮಂಡಿಗಳು.'
        },
        'weather': {
          title: 'ಹವಾಮಾನ ಮಾಹಿತಿ ಮತ್ತು ಸಿಂಪಡಣೆ ಸಮಯ',
          summary: 'ತಾಪಮಾನ, ತೇವಾಂಶ, ಗಾಳಿ, ಮಳೆ ಮುನ್ಸೂಚನೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಸಿಂಪಡಣೆ ಸಮಯ ನೋಡಿ.',
          keywords: 'ಹವಾಮಾನ ಮಳೆ ತಾಪಮಾನ ತೇವಾಂಶ ಗಾಳಿ ಸಿಂಪಡಣೆ ನಕ್ಷೆ gps',
          whatItDoes: 'ನಿಮ್ಮ GPS ಸ್ಥಳಕ್ಕೆ ತಕ್ಕ ತಾಪಮಾನ, ತೇವಾಂಶ, ಗಾಳಿ ವೇಗ, 24–48 ಗಂಟೆಯ ಮಳೆ ಪ್ರಮಾಣ, "Best Spray Slot" ಮತ್ತು ಗ್ರಾಮ ಹುಡುಕಾಟ ನಕ್ಷೆಯನ್ನು ತೋರಿಸುತ್ತದೆ.',
          whereToFind: 'ಲಾಗಿನ್ ಆದ ನಂತರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಮೇಲ್ಭಾಗದಲ್ಲಿ ಹಾಗೂ Crop Alerts ಪುಟದ ಹವಾಮಾನ ಸಾರಾಂಶದಲ್ಲಿ.',
          steps: [
            'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ತೆರೆಯಿರಿ.',
            'ಹೊಸ ಸ್ಥಳ ಅಥವಾ ನಿಖರ GPS ಪಡೆಯಲು "Refresh Location" ಒತ್ತಿ.',
            '5 ಹವಾಮಾನ ಕಾರ್ಡ್‌ಗಳನ್ನು (Humidity, Wind, Pressure, Visibility, Feels Like) ಪರಿಶೀಲಿಸಿ.',
            'ಔಷಧಿ ಸಿಂಪಡಿಸುವ ಮುನ್ನ Spray Window ಹಾಗೂ 24 ಗಂಟೆಯ ಮುನ್ಸೂಚನೆಯಲ್ಲಿ "Best Spray Slot" ಮತ್ತು "Rain Peak" ನೋಡಿ.',
            'ಸಣ್ಣ ಪರದೆಯಲ್ಲಿ ಸ್ಥಳ ಉಳಿಸಲು "Hide Map" ಒತ್ತಬಹುದು.'
          ],
          example: 'ಸಿಂಪಡಣೆಗೂ ಮುನ್ನ ರೈತ ಗಾಳಿ 3.2 m/s ಮತ್ತು ಮಳೆ 0% ಇರುವುದನ್ನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳುತ್ತಾರೆ.',
          importantNotes: [
            '"Refresh Location" ಬಳಸಲು ಬ್ರೌಸರ್‌ನಲ್ಲಿ Location/GPS ಅನುಮತಿ ನೀಡಿ.',
            'GPS ಸಿಗದಿದ್ದರೆ ಪ್ರೊಫೈಲ್‌ನಲ್ಲಿ ಸ್ಥಳಾಂಕಗಳನ್ನು ನವೀಕರಿಸಬಹುದು.'
          ],
          caption: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಹವಾಮಾನ ಕಾರ್ಡ್: 5 ಅಳತೆಗಳು, ಇಂದಿನ ಕೃಷಿ ಸ್ಥಿತಿ ಮತ್ತು ಸಿಂಪಡಣೆ ಸಮಯ.'
        },
        'mandi-prices': {
          title: 'ಮಂಡಿ ಬೆಲೆಗಳು ಮತ್ತು ಮಾರುಕಟ್ಟೆ ಹೋಲಿಕೆ',
          summary: 'ದೈನಂದಿನ ಸರ್ಕಾರಿ APMC ದರಗಳು, ಬೆಲೆ ಪ್ರವೃತ್ತಿ ಮತ್ತು ಹತ್ತಿರದ ಮಂಡಿಗಳನ್ನು ಹುಡುಕಿ.',
          keywords: 'ಮಂಡಿ ಬೆಲೆ ಮಾರುಕಟ್ಟೆ apmc ಟೊಮೆಟೊ ಈರುಳ್ಳಿ ಭತ್ತ ಪ್ರವೃತ್ತಿ ನಕ್ಷೆ',
          whatItDoes: 'ಭಾರತದ APMC ಮಂಡಿಗಳ ದೈನಂದಿನ ಮಾದರಿ/ಕನಿಷ್ಠ/ಗರಿಷ್ಠ ದರಗಳು, "Price Trends" ಚಾರ್ಟ್ ಮತ್ತು ಹತ್ತಿರದ ಮಂಡಿಗಳ ನಕ್ಷೆಯನ್ನು ನೀಡುತ್ತದೆ.',
          whereToFind: 'ಮೇಲಿನ ಮೆನು, ಮೊಬೈಲ್ ಬಾರ್ ಅಥವಾ ಫುಟರ್‌ನಲ್ಲಿ "Marketplace" (marketplace.html) ತೆರೆಯಿರಿ.',
          steps: [
            '"Marketplace" ತೆರೆಯಿರಿ; ಮೊದಲೇ "Market Prices" ಟ್ಯಾಬ್ ಆಯ್ಕೆಯಾಗಿರುತ್ತದೆ.',
            'Type ನಲ್ಲಿ "Market Prices (Govt)" ಆರಿಸಿ, ರಾಜ್ಯ, ಜಿಲ್ಲೆ, ಬೆಳೆ ಆಯ್ಕೆಮಾಡಿ (ಅಥವಾ ಟೊಮೆಟೊ/ಭತ್ತ ಚಿಪ್ ಒತ್ತಿ) "Apply" ಒತ್ತಿ.',
            'ಸಾರಾಂಶ ಪಟ್ಟಿ ಮತ್ತು ಕೋಷ್ಟಕದಲ್ಲಿ ₹/ಕ್ವಿಂಟಾಲ್ ಮಾದರಿ ದರಗಳನ್ನು ಹೋಲಿಸಿ.',
            'ಹಿಂದಿನ ದಿನಗಳ ಬೆಲೆ ಬದಲಾವಣೆ ನೋಡಲು "Price Trends" ಟ್ಯಾಬ್ ಒತ್ತಿ.',
            'ಬೆಲೆ ಗುರಿ ಎಚ್ಚರಿಕೆಗೆ "Price Alerts" ಟ್ಯಾಬ್ (ಲಾಗಿನ್ ಅಗತ್ಯ) ಬಳಸಿ.'
          ],
          example: 'ರೈತರು Karnataka ಮತ್ತು Tomato ಆಯ್ಕೆಮಾಡಿ "Apply" ಒತ್ತಿ ಹತ್ತಿರದ APMC ಮಂಡಿಗಳ ದರ ಹೋಲಿಸುತ್ತಾರೆ.',
          importantNotes: [
            'ಮಂಡಿ ದರ ಮತ್ತು Price Trends ನೋಡಲು ಲಾಗಿನ್ ಬೇಕಿಲ್ಲ; Price Alerts ಉಳಿಸಲು ಲಾಗಿನ್ ಅಗತ್ಯ.',
            'ರಜಾ ದಿನಗಳಲ್ಲಿ ಕೆಲವು ಮಂಡಿಗಳು ಖಾಲಿ ಕಾಣಿಸಬಹುದು; Reset ಅಥವಾ "All Districts" ಒತ್ತಿ.'
          ],
          caption: 'ಮಾರುಕಟ್ಟೆ ಪುಟ: ಮಂಡಿ ಅಂಕಿಅಂಶಗಳು, ರಾಜ್ಯ/ಜಿಲ್ಲೆ ಫಿಲ್ಟರ್ ಮತ್ತು ಬೆಳೆ ಬಟನ್‌ಗಳು.'
        },
        'crop-alerts': {
          title: 'ಬೆಳೆ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು AlertGuard',
          summary: 'ಬೆಳೆ ರೋಗ ಅಪಾಯ, 5 ದಿನಗಳ ಮುನ್ನೋಟ ಮತ್ತು ನಿಮ್ಮದೇ ಎಚ್ಚರಿಕೆ ನಿಯಮಗಳನ್ನು ಹೊಂದಿಸಿ.',
          keywords: 'ಬೆಳೆ ಎಚ್ಚರಿಕೆ alertguard ರೋಗ ಕೀಟ ಸಿಂಪಡಣೆ ನಿಯಮ ತಾಪಮಾನ ಮಳೆ',
          whatItDoes: 'Smart Crop Alert Engine (ಬೆಳೆ ಆಧಾರಿತ ಎಚ್ಚರಿಕೆ, 48 ಗಂಟೆಯ ಸಿಂಪಡಣೆ/ನೀರಾವರಿ ಸಲಹೆ, 5 ದಿನಗಳ ಚಾರ್ಟ್, Listen Alerts ಧ್ವನಿ) ಮತ್ತು AlertGuard ನಿಯಮಗಳನ್ನು ಒದಗಿಸುತ್ತದೆ.',
          whereToFind: 'ಮೇಲಿನ ಮೆನು ಅಥವಾ ಮೊಬೈಲ್ ಬಾರ್‌ನಲ್ಲಿ "Crop Alerts" (crop-alerts.html), ಅಥವಾ ಫುಟರ್‌ನಲ್ಲಿ "Alert Guard" (alert-guard.html).',
          steps: [
            '"Crop Alerts" (crop-alerts.html) ತೆರೆಯಿರಿ.',
            '"Smart Crop Alert Engine" ನಲ್ಲಿ ನಿಮ್ಮ ಬೆಳೆ (ಭತ್ತ, ಗೋಧಿ, ಟೊಮೆಟೊ, ರಾಗಿ, ಹತ್ತಿ, ಮೆಣಸಿನಕಾಯಿ ಇತ್ಯಾದಿ) ಆಯ್ಕೆಮಾಡಿ.',
            '48h Spray Window, Irrigation Advice ನೋಡಿ ಅಥವಾ ಕೇಳಲು "Listen Alerts" ಒತ್ತಿ.',
            'ಕೆಳಗೆ "5-Day Field Outlook" ಮತ್ತು ತಾಪಮಾನ/ತೇವಾಂಶ/ಗಾಳಿ/ಒತ್ತಡ ಚಾರ್ಟ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಿ.',
            'ಸ್ವಯಂಚಾಲಿತ ಎಚ್ಚರಿಕೆಗೆ "AlertGuard Settings" ಟ್ಯಾಬ್ (ಲಾಗಿನ್ ಅಗತ್ಯ) ನಲ್ಲಿ ಬೆಳೆ ಹೆಸರು ನಮೂದಿಸಿ "Save & Check Current Weather" ಒತ್ತಿ.'
          ],
          example: 'ಟೊಮೆಟೊ ರೈತರು ಹೆಚ್ಚಿನ ತೇವಾಂಶ ಎಚ್ಚರಿಕೆ ನೋಡಿ AlertGuard ನಲ್ಲಿ 80% ತೇವಾಂಶ ಮತ್ತು Heavy Rain Alerts ಉಳಿಸುತ್ತಾರೆ.',
          importantNotes: [
            'ಸಾಮಾನ್ಯ ಬೆಳೆ ಎಚ್ಚರಿಕೆ ಲಾಗಿನ್ ಇಲ್ಲದೇ ಕಾಣುತ್ತದೆ; ವೈಯಕ್ತಿಕ AlertGuard ನಿಯಮ ಉಳಿಸಲು ಲಾಗಿನ್ ಅಗತ್ಯ.',
            'ಮುಖ್ಯ ಕೃಷಿ ಕ್ರಮಕ್ಕೂ ಮುನ್ನ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.'
          ],
          caption: 'Smart Crop Alert Engine: ಬೆಳೆ ಆಯ್ಕೆಗಳು, ಸಕ್ರಿಯ AlertGuard ಮತ್ತು ಹವಾಮಾನ ಸಾರಾಂಶ.'
        },
        'notifications': {
          title: 'ನೋಟಿಫಿಕೇಶನ್‌ಗಳು ಮತ್ತು ಎಚ್ಚರಿಕೆ ಇತಿಹಾಸ',
          summary: 'ತಕ್ಷಣದ ಬ್ರೌಸರ್ ಅಲರ್ಟ್ ಆನ್ ಮಾಡಿ ಮತ್ತು ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಇತಿಹಾಸ ಓದಿ.',
          keywords: 'ನೋಟಿಫಿಕೇಶನ್ ಗಂಟೆ ಎಚ್ಚರಿಕೆ ಪುಶ್ ಇತಿಹಾಸ ಭಾಷೆ',
          whatItDoes: 'ಹವಾಮಾನ, ಬೆಳೆ ರೋಗ, ಮಂಡಿ ದರ ಮತ್ತು ಯೋಜನೆಗಳ ಕುರಿತ ಎಚ್ಚರಿಕೆಗಳನ್ನು ನಿಮ್ಮ ಉಳಿಸಿದ ಭಾಷೆಯಲ್ಲಿ ಕಳುಹಿಸುತ್ತದೆ.',
          whereToFind: 'ಲಾಗಿನ್ ಆದ ನಂತರ ಯಾವುದೇ ಪುಟದ ಮೇಲ್ಭಾಗದ ಬಲಭಾಗದಲ್ಲಿ ಗಂಟೆ ಐಕಾನ್ (🔔) ಒತ್ತಿ ಅಥವಾ alert-guard.html ತೆರೆಯಿರಿ.',
          steps: [
            'ನಿಮ್ಮ ಕೃಷಿ ವಾಣಿ ಖಾತೆಗೆ ಲಾಗಿನ್ ಆಗಿ.',
            'ಮೇಲ್ಭಾಗದಲ್ಲಿ ಗಂಟೆ ಐಕಾನ್ ಒತ್ತಿ "Alerts & Notifications" ತೆರೆಯಿರಿ.',
            'ಹಸಿರು "Turn on alerts" ಬಟನ್ ಒತ್ತಿ ಬ್ರೌಸರ್ ಅನುಮತಿಯಲ್ಲಿ "Allow" ಆಯ್ಕೆಮಾಡಿ.',
            '"All", "Weather", "Crops", "Market", ಅಥವಾ "Schemes" ಟ್ಯಾಬ್ ಬಳಸಿ ಫಿಲ್ಟರ್ ಮಾಡಿ.',
            'ಓದಿದಂತೆ ಗುರುತಿಸಲು "Mark all read" ಒತ್ತಿ.'
          ],
          example: 'ಕನ್ನಡ ಭಾಷೆ ಆಯ್ಕೆಮಾಡಿ "Turn on alerts" ಆನ್ ಮಾಡಿದ ಬಳಿಕ ಬರುವ ಹೊಸ ಎಚ್ಚರಿಕೆಗಳು ಕನ್ನಡದಲ್ಲೇ ಕಾಣಿಸುತ್ತವೆ.',
          importantNotes: [
            'ವೈಯಕ್ತಿಕ ನೋಟಿಫಿಕೇಶನ್ ಮತ್ತು ಇತಿಹಾಸಕ್ಕೆ ಲಾಗಿನ್ ಅಗತ್ಯವಿದೆ.',
            'ಲಾಗಿನ್ ಆಗಿರುವಾಗ ಭಾಷೆ ಬದಲಾಯಿಸಿದರೆ ಮುಂದಿನ ಎಲ್ಲಾ ಹೊಸ ಎಚ್ಚರಿಕೆಗಳು ಹೊಸ ಭಾಷೆಯಲ್ಲಿ ಬರುತ್ತವೆ.'
          ],
          caption: 'Alerts & Notifications ಪೆಟ್ಟಿಗೆ: Turn on alerts ಬಟನ್ ಮತ್ತು ವರ್ಗ ಫಿಲ್ಟರ್‌ಗಳು.'
        },
        'ai-chatbot': {
          title: 'AI ಚಾಟ್‌ಬಾಟ್ (Krishi AI ಮತ್ತು ಸಲಹೆಗಾರ)',
          summary: 'ಕೀಟ, ರಸಗೊಬ್ಬರ, ಮಣ್ಣು ಅಥವಾ ಹವಾಮಾನದ ಪ್ರಶ್ನೆಗಳನ್ನು ಟೈಪ್ ಮಾಡಿ ಅಥವಾ ಮಾತನಾಡಿ ಕೇಳಿ.',
          keywords: 'ai ಚಾಟ್‌ಬಾಟ್ krishi ai ಸಲಹೆಗಾರ ಕೀಟ ಗೊಬ್ಬರ ಮೈಕ್ ಧ್ವನಿ',
          whatItDoes: 'ಮೇಲ್ಭಾಗದ "Krishi AI" ಚಾಟ್, ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನ "AI Crop Advisor" ಮತ್ತು ಸಬ್ಸಿಡಿ ಪುಟದ ಸಹಾಯಕದ ಮೂಲಕ ಕೃಷಿ ಮಾರ್ಗದರ್ಶನ ನೀಡುತ್ತದೆ.',
          whereToFind: 'ಲಾಗಿನ್ ಆದ ಬಳಿಕ ಮೇಲ್ಭಾಗದ ಹಸಿರು "Krishi AI" ಬಟನ್, ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ AI Crop Advisor ಅಥವಾ subsidies.html ಸಹಾಯಕ.',
          steps: [
            'ಲಾಗಿನ್ ಮಾಡಿ ಮೇಲ್ಭಾಗದ ಹಸಿರು "Krishi AI" ಬಟನ್ ಒತ್ತಿ.',
            '"Crop Pests", "Spray Today?", "Soil & Water" ಬಟನ್ ಒತ್ತಿ ಅಥವಾ ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಬರೆಯಿರಿ.',
            'ಮಾತನಾಡಿ ಕೇಳಲು ಮೈಕ್ ಐಕಾನ್ ಒತ್ತಿ; ಉತ್ತರ ಕೇಳಲು "Listen" ಒತ್ತಿ.',
            'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ "AI Crop Advisor" ನಲ್ಲಿ ಬೆಳೆ ಬರೆದು "Get Advice" ಒತ್ತಿ "Saved Farm Log" ನಲ್ಲಿ ಉಳಿಸಿ.'
          ],
          example: 'ರೈತರು Krishi AI ನಲ್ಲಿ "ಮಳೆಯ ನಂತರ ಭತ್ತದ ಎಲೆ ಹಳದಿಯಾಗಿದೆ, ಏನು ಮಾಡಬೇಕು?" ಎಂದು ಕೇಳಿ Listen ಮೂಲಕ ಕೇಳುತ್ತಾರೆ.',
          importantNotes: [
            'Krishi AI ಮತ್ತು Saved Farm Log ಗೆ ಲಾಗಿನ್ ಅಗತ್ಯ; ಸಬ್ಸಿಡಿ ಸಹಾಯಕ ಲಾಗಿನ್ ಇಲ್ಲದೇ ಕೆಲಸ ಮಾಡುತ್ತದೆ.',
            'ಚಾಟ್‌ನಲ್ಲಿ ಪಾಸ್‌ವರ್ಡ್, ಆಧಾರ್ ಅಥವಾ ಬ್ಯಾಂಕ್ ವಿವರಗಳನ್ನು ಬರೆಯಬೇಡಿ.'
          ],
          caption: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ ತೆರೆದ Krishi AI ಚಾಟ್: ತ್ವರಿತ ಪ್ರಶ್ನೆಗಳು, ಮೈಕ್ ಮತ್ತು Listen ಬಟನ್.'
        },
        'agri-news': {
          title: 'ಕೃಷಿ ಸುದ್ದಿ (Agri-News)',
          summary: 'ಭಾರತೀಯ ಕೃಷಿ ಸುದ್ದಿ, ಹವಾಮಾನ ಮತ್ತು ಯೋಜನೆಗಳ ವರದಿಗಳನ್ನು ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಓದಿ.',
          keywords: 'ಕೃಷಿ ಸುದ್ದಿ ವರದಿ ಯೋಜನೆ ಹವಾಮಾನ ತಂತ್ರಜ್ಞಾನ saved',
          whatItDoes: 'ದೇಶದ ಕೃಷಿ ಸುದ್ದಿಗಳನ್ನು 6 ಭಾಷೆಗಳಲ್ಲಿ ಅನುವಾದಿಸಿ, ಹುಡುಕಾಟ, ವರ್ಗ ಫಿಲ್ಟರ್ ಮತ್ತು Saved ಬುಕ್‌ಮಾರ್ಕ್‌ಗಳೊಂದಿಗೆ ತೋರಿಸುತ್ತದೆ.',
          whereToFind: 'ಮೇಲಿನ ಮೆನು, ಮೊಬೈಲ್ ಬಾರ್ ಅಥವಾ ಫುಟರ್‌ನಲ್ಲಿ "Agri-News" (news.html) ತೆರೆಯಿರಿ.',
          steps: [
            '"Agri-News" (news.html) ತೆರೆಯಿರಿ.',
            'ಹುಡುಕಾಟ ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಮುಂಗಾರು, MSP ಅಥವಾ ನೀರಾವರಿ ಪದಗಳನ್ನು ಹುಡುಕಿ.',
            '"All News", "Crops & Market", "Weather", "Govt Schemes", "Agri-Tech", ಅಥವಾ "Saved" ಚಿಪ್ ಆಯ್ಕೆಮಾಡಿ.',
            'ಕನ್ನಡದಲ್ಲಿ ಓದಲು ಮೇಲಿನ ಭಾಷಾ ಪಟ್ಟಿಯಲ್ಲಿ ಕನ್ನಡ ಆಯ್ಕೆಮಾಡಿ.',
            'ಮುಖ್ಯ ಸುದ್ದಿಗಳನ್ನು ಉಳಿಸಲು ಬುಕ್‌ಮಾರ್ಕ್ ಒತ್ತಿ "Saved" ನಲ್ಲಿ ನೋಡಿ.'
          ],
          example: 'ರೈತರು "Govt Schemes" ಆರಿಸಿ ಸೋಲಾರ್ ಪಂಪ್ ಸುದ್ದಿಯನ್ನು ಕನ್ನಡದಲ್ಲಿ ಓದಿ Saved ನಲ್ಲಿ ಉಳಿಸುತ್ತಾರೆ.',
          importantNotes: [
            'ಕೃಷಿ ಸುದ್ದಿ ಓದಲು ಲಾಗಿನ್ ಅಗತ್ಯವಿಲ್ಲ.',
            'Saved ಸುದ್ದಿಗಳು ಪ್ರಸ್ತುತ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಉಳಿಯುತ್ತವೆ.'
          ],
          caption: 'ಕೃಷಿ ಸುದ್ದಿ ಪುಟ: ಹುಡುಕಾಟ, ವರ್ಗ ಫಿಲ್ಟರ್‌ಗಳು ಮತ್ತು ಸಬ್ಸಿಡಿ ಬಟನ್.'
        },
        'government-subsidies': {
          title: 'ಸರ್ಕಾರಿ ಸಬ್ಸಿಡಿ ಮತ್ತು ಯೋಜನೆಗಳು',
          summary: 'ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಕೃಷಿ ಯೋಜನೆಗಳನ್ನು ಹುಡುಕಿ, ಅರ್ಹತೆ ಮತ್ತು ಪೋರ್ಟಲ್ ಲಿಂಕ್ ನೋಡಿ.',
          keywords: 'ಸಬ್ಸಿಡಿ ಯೋಜನೆ pm-kisan ಟ್ರ್ಯಾಕ್ಟರ್ ಸೋಲಾರ್ ನೀರಾವರಿ ಅರ್ಹತೆ ದಾಖಲೆ',
          whatItDoes: '18+ ಕೇಂದ್ರ ಮತ್ತು ರಾಜ್ಯ ಸರ್ಕಾರಿ ಯೋಜನೆಗಳು, ಅಧಿಕೃತ ಪೋರ್ಟಲ್ ಸ್ಥಿತಿ, ಫಿಲ್ಟರ್‌ಗಳು ಮತ್ತು Subsidies & Schemes Assistant ನೀಡುತ್ತದೆ.',
          whereToFind: '"Agri-News" ತೆರೆದು ಮೇಲ್ಭಾಗದ "Subsidies for Farmers" ಒತ್ತಿ ಅಥವಾ ನೇರವಾಗಿ subsidies.html ತೆರೆಯಿರಿ.',
          steps: [
            '"Subsidies for Farmers" (subsidies.html) ತೆರೆಯಿರಿ.',
            'ಯೋಜನೆ ಹುಡುಕಿ ಅಥವಾ ಸರ್ಕಾರದ ಹಂತ, ರಾಜ್ಯ, ಸ್ಥಿತಿ ಮತ್ತು ವರ್ಗಗಳಿಂದ ಫಿಲ್ಟರ್ ಮಾಡಿ.',
            'ಪ್ರತಿ ಕಾರ್ಡ್‌ನಲ್ಲಿರುವ ಅಧಿಕೃತ ಸರ್ಕಾರಿ ಪೋರ್ಟಲ್ ಲಿಂಕ್ ಮೂಲಕ ನೇರ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.',
            '"Subsidies & Schemes Assistant" ನಲ್ಲಿ "Am I eligible?", "Benefits & Subsidy" ಅಥವಾ "Documents Needed" ಕೇಳಿ.'
          ],
          example: 'ಕರ್ನಾಟಕದ ರೈತರು "Irrigation Subsidies" ಆರಿಸಿ ಹನಿ ನೀರಾವರಿ ಸಬ್ಸಿಡಿಗೆ ಬೇಕಾದ ದಾಖಲೆಗಳನ್ನು ಸಹಾಯಕನಲ್ಲಿ ಕೇಳುತ್ತಾರೆ.',
          importantNotes: [
            'ಕೃಷಿ ವಾಣಿ ಯಾವುದೇ ಶುಲ್ಕ ಪಡೆಯುವುದಿಲ್ಲ; ಅಧಿಕೃತ ಸರ್ಕಾರಿ ಪೋರ್ಟಲ್ ಮೂಲಕವೇ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.',
            'ಯೋಜನೆ ಹುಡುಕಾಟ ಲಾಗಿನ್ ಇಲ್ಲದೇ ಲಭ್ಯ; ಸಬ್ಸಿಡಿ ಅಲರ್ಟ್ ಉಳಿಸಲು ಲಾಗಿನ್ ಅಗತ್ಯ.'
          ],
          caption: 'ರೈತರ ಸಬ್ಸಿಡಿ ಪುಟ: ಫಿಲ್ಟರ್‌ಗಳು, ಪೋರ್ಟಲ್ ಸ್ಥಿತಿ ಮತ್ತು ಯೋಜನೆ ಸಹಾಯಕ.'
        },
        'marketplace': {
          title: 'ಮಾರುಕಟ್ಟೆ (ಖರೀದಿ ಮತ್ತು ಮಾರಾಟ)',
          summary: 'ರೈತರ ಮಾರಾಟ ಪಟ್ಟಿ, ಖರೀದಿದಾರರ ಬೇಡಿಕೆ ನೋಡಿ ಅಥವಾ ನಿಮ್ಮ ಬೆಳೆ ಪ್ರಕಟಿಸಿ.',
          keywords: 'ಮಾರುಕಟ್ಟೆ ಮಾರಾಟ ಖರೀದಿ ರೈತ ಪಟ್ಟಿ ಬೇಡಿಕೆ ಪೋಸ್ಟ್',
          whatItDoes: 'ರೈತರನ್ನು ನೇರವಾಗಿ ಖರೀದಿದಾರರು ಮತ್ತು FPOಗಳೊಂದಿಗೆ ಸಂಪರ್ಕಿಸುತ್ತದೆ; ಮಾರಾಟ ಪ್ರಸ್ತಾವ, ಬೇಡಿಕೆ ಹಾಗೂ ಸ್ವಂತ ಪಟ್ಟಿಗಳ ನಿರ್ವಹಣೆ ಒದಗಿಸುತ್ತದೆ.',
          whereToFind: 'ಮೇಲಿನ ಮೆನು, ಮೊಬೈಲ್ ಬಾರ್ ಅಥವಾ ಫುಟರ್‌ನಿಂದ "Marketplace" (marketplace.html) ತೆರೆಯಿರಿ.',
          steps: [
            'marketplace.html ನಲ್ಲಿ "Farmer Sell Offers" ಅಥವಾ "Buyer Requirements" ಟ್ಯಾಬ್ ಆಯ್ಕೆಮಾಡಿ.',
            'ರಾಜ್ಯ, ಜಿಲ್ಲೆ, ಬೆಳೆ, ಬೆಲೆ ಅಥವಾ ಪ್ರಮಾಣದ ಫಿಲ್ಟರ್‌ಗಳೊಂದಿಗೆ "Apply" ಒತ್ತಿ.',
            'ವಿವರ ನೋಡಲು ಯಾವುದೇ ಪಟ್ಟಿಯನ್ನು ಕ್ಲಿಕ್ ಮಾಡಿ.',
            'ಉತ್ಪನ್ನ ಪೋಸ್ಟ್ ಮಾಡಲು ಲಾಗಿನ್ ಆಗಿ, "+ Post Listing" ಒತ್ತಿ ಬೆಳೆ, ಪ್ರಮಾಣ ಮತ್ತು ದರ ನಮೂದಿಸಿ.',
            'ನಿಮ್ಮ ಪೋಸ್ಟ್‌ಗಳನ್ನು ಬದಲಾಯಿಸಲು "My Listings" ಬಳಸಿ.'
          ],
          example: '25 ಕ್ವಿಂಟಾಲ್ ಈರುಳ್ಳಿ ಕೊಯ್ಲು ಮಾಡಿದ ರೈತರು ಲಾಗಿನ್ ಆಗಿ "+ Post Listing" ನಲ್ಲಿ ₹1,850/ಕ್ವಿಂಟಾಲ್ ಪೋಸ್ಟ್ ಮಾಡುತ್ತಾರೆ.',
          importantNotes: [
            'ಪಟ್ಟಿಗಳನ್ನು ನೋಡಲು ಲಾಗಿನ್ ಬೇಕಿಲ್ಲ; ಪೋಸ್ಟ್ ಮಾಡಲು ಮತ್ತು "My Listings" ಗೆ ಲಾಗಿನ್ ಅಗತ್ಯ.',
            'ವ್ಯವಹಾರಕ್ಕೂ ಮುನ್ನ ಖರೀದಿದಾರ/ಮಾರಾಟಗಾರರ ವಿವರಗಳನ್ನು ಸ್ವತಃ ಪರಿಶೀಲಿಸಿ.'
          ],
          caption: 'ಮಾರುಕಟ್ಟೆ ಪುಟ: Farmer Sell Offers, Buyer Requirements ಮತ್ತು ಹತ್ತಿರದ ಮಂಡಿಗಳು.'
        },
        'farm-accounts': {
          title: 'ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್ ಲೆಡ್ಜರ್ (ಕೃಷಿ ಲೆಕ್ಕ)',
          summary: 'ಕೊಯ್ಲು, ಉಳಿದ ದಾಸ್ತಾನು, ಮಾರಾಟ, ಬಾಕಿ ಹಣ, ಖರ್ಚು ಮತ್ತು ನಗದು ಬಾಕಿ ದಾಖಲಿಸಿ.',
          keywords: 'ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್ ಲೆಕ್ಕ ಕೊಯ್ಲು ದಾಸ್ತಾನು ಮಾರಾಟ ಖರ್ಚು ನಗದು ಬಾಕಿ',
          whatItDoes: '6 ಲೈವ್ ಅಂಕಿಅಂಶ ಪೆಟ್ಟಿಗೆಗಳು (Harvested, Stock Left, Sales Amount, Money Pending, Paid Expenses, Cash Balance) ಮತ್ತು 7 ದಾಖಲಾತಿ ಟ್ಯಾಬ್‌ಗಳನ್ನು ನೀಡುತ್ತದೆ.',
          whereToFind: 'ಲಾಗಿನ್ ಆಗಿ ಮೇಲಿನ ಮೆನು/ಮೊಬೈಲ್ ಬಾರ್‌ನಲ್ಲಿ "Farm Accounts" ಅಥವಾ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ನಲ್ಲಿ "Open Farm Accounts" (farm-accounts.html) ಒತ್ತಿ.',
          steps: [
            'ಲಾಗಿನ್ ಸ್ಥಿತಿಯಲ್ಲಿ "Farm Accounts" (farm-accounts.html) ತೆರೆಯಿರಿ.',
            '"Add Harvest" ನಲ್ಲಿ ಬೆಳೆ, ಹಂಗಾಮು, ದಿನಾಂಕ ಮತ್ತು ತೂಕ (kg/quintal/tonne) ದಾಖಲಿಸಿ.',
            'ಬೆಳೆ ಮಾರಾಟವಾದಾಗ "Add Sale" ನಮೂದಿಸಿ—Stock Left ತಾನಾಗಿ ಕಡಿಮೆಯಾಗುತ್ತದೆ.',
            'ಖರೀದಿದಾರರಿಂದ ಹಣ ಬಂದಾಗ "Add Payment" ನಮೂದಿಸಿ; ಆಗ Cash Balance ಮತ್ತು Money Pending ನವೀಕರಣವಾಗುತ್ತದೆ.',
            'ಬೀಜ/ಗೊಬ್ಬರ/ಕೂಲಿ ವೆಚ್ಚಕ್ಕೆ "Add Expense", ಮನೆ ಬಳಕೆ/ನಷ್ಟಕ್ಕೆ "Own Use / Loss" ಮತ್ತು ಸಂಪೂರ್ಣ ಪಟ್ಟಿಗೆ "Summary" / "Records" ನೋಡಿ.'
          ],
          example: 'ಸುರೇಶ್ 10 ಕ್ವಿಂಟಾಲ್ (1,000 kg) ಭತ್ತ ಸೇರಿಸಿ, 6 ಕ್ವಿಂಟಾಲ್ ₹14,400 ಕ್ಕೆ ಮಾರಿ, ₹10,000 ಪಾವತಿ ಮತ್ತು ₹2,500 ಗೊಬ್ಬರ ಖರ್ಚು ಬರೆದರೆ Cash Balance ₹7,500 ಮತ್ತು Stock Left 400 kg ತೋರಿಸುತ್ತದೆ.',
          importantNotes: [
            'ಲಾಗಿನ್ ಅಗತ್ಯ; ನಿಮ್ಮ ಲೆಕ್ಕಾಚಾರಗಳು ನಿಮ್ಮ ಖಾತೆಗೆ ಮಾತ್ರ ಸುರಕ್ಷಿತವಾಗಿರುತ್ತವೆ.',
            'ಮಾರಾಟವಾಗದ ಬೆಳೆ ಮತ್ತು ಪಾವತಿಸದ ಕುಟುಂಬ ಶ್ರಮ ನಗದು ಬಾಕಿಯಲ್ಲಿ ಸೇರುವುದಿಲ್ಲ.'
          ],
          caption: 'ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್ ಲೆಡ್ಜರ್: 6 ಸಾರಾಂಶ ಪೆಟ್ಟಿಗೆಗಳು ಮತ್ತು 7 ಸರಳ ಟ್ಯಾಬ್‌ಗಳು.'
        },
        'profile-language': {
          title: 'ಪ್ರೊಫೈಲ್ ಮತ್ತು ಭಾಷಾ ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
          summary: 'ಹೆಸರು, ಫೋಟೋ, ಮೊಬೈಲ್, ಪಾಸ್‌ವರ್ಡ್, ಡಾರ್ಕ್/ಲೈಟ್ ಥೀಮ್ ಮತ್ತು ಭಾಷೆ ಬದಲಿಸಿ.',
          keywords: 'ಪ್ರೊಫೈಲ್ ಭಾಷೆ ಸೆಟ್ಟಿಂಗ್ ಥೀಮ್ ಪಾಸ್‌ವರ್ಡ್ ಫೋಟೋ ಲಾಗೌಟ್',
          whatItDoes: 'ಎಲ್ಲಾ 6 ಭಾಷೆಗಳಲ್ಲಿ ಬದಲಾಯಿಸಲು, ಡಾರ್ಕ್/ಲೈಟ್ ಥೀಮ್ ಹೊಂದಿಸಲು, ಪ್ರೊಫೈಲ್ ವಿವರ/ಫೋಟೋ ನವೀಕರಿಸಲು ಹಾಗೂ ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ.',
          whereToFind: 'ರೈತ ಪುಟಗಳ ಮೇಲ್ಭಾಗದ ಬಲಭಾಗ: ಭಾಷೆ ಪಟ್ಟಿ (#langSelect) ಮತ್ತು ಪ್ರೊಫೈಲ್ ಮೆನು (#profileDropdownBtn).',
          steps: [
            'ಯಾವಾಗ ಬೇಕಾದರೂ ಮೇಲಿನ ಭಾಷಾ ಪಟ್ಟಿಯಿಂದ ಕನ್ನಡ, English, हिन्दी, తెలుగు, தமிழ் ಅಥವಾ മലയാളം ಆಯ್ಕೆಮಾಡಿ.',
            'ಖಾತೆ ಆಯ್ಕೆಗಳಿಗಾಗಿ (ಲಾಗಿನ್ ಅಗತ್ಯ) ಮೇಲಿನ ಬಲಭಾಗದ ನಿಮ್ಮ ಹೆಸರಿನ ಬಟನ್ ಒತ್ತಿ.',
            'ಹೆಸರು, ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಅಥವಾ ಫೋಟೋ ("Change Photo") ಬದಲಾಯಿಸಲು "My Profile" ತೆರೆಯಿರಿ.',
            '"Appearance" ಹತ್ತಿರ ಡಾರ್ಕ್, ಲೈಟ್ ಅಥವಾ ಸಿಸ್ಟಮ್ ಐಕಾನ್ ಒತ್ತಿ.',
            '"Settings" / "Change Password" ಮೂಲಕ ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಿ ಅಥವಾ ಹಂಚಿದ ಫೋನ್‌ನಲ್ಲಿ "Logout" ಒತ್ತಿ.'
          ],
          example: 'ಲಾಗಿನ್ ಆದಾಗ ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಿದರೆ ತಕ್ಷಣ ಎಲ್ಲಾ ಮೆನು ಕನ್ನಡಕ್ಕೆ ತಿರುಗುತ್ತದೆ ಮತ್ತು ಮುಂದಿನ ಎಚ್ಚರಿಕೆಗಳೂ ಕನ್ನಡದಲ್ಲೇ ಬರುತ್ತವೆ.',
          importantNotes: [
            'ಪ್ರೊಫೈಲ್ ಬದಲಾವಣೆ, ಫೋಟೋ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್‌ಗೆ ಲಾಗಿನ್ ಅಗತ್ಯವಿದೆ.',
            'ಪಾಸ್‌ವರ್ಡ್ ಬದಲಿಸಿದರೆ ಅಥವಾ Logout ಒತ್ತಿದರೆ ಹಳೆಯ ಸೆಷನ್‌ಗಳು ಸುರಕ್ಷಿತವಾಗಿ ರದ್ದಾಗುತ್ತವೆ.'
          ],
          caption: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್ ಹೆಡರ್: ಭಾಷಾ ಪಟ್ಟಿ ಮತ್ತು ಪ್ರೊಫೈಲ್ ಮೆನು (My Profile, Appearance, Notifications, Settings, Install App, Logout).'
        },
        'pwa-install': {
          title: 'ಮೊಬೈಲ್ ಆ್ಯಪ್ (PWA) ಆಗಿ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ',
          summary: 'ವೇಗದ ಪ್ರವೇಶ ಮತ್ತು ಆಫ್‌ಲೈನ್ ಬೆಂಬಲಕ್ಕಾಗಿ ಫೋನ್ ಹೋಮ್ ಸ್ಕ್ರೀನ್‌ಗೆ ಸೇರಿಸಿ.',
          keywords: 'ಇನ್‌ಸ್ಟಾಲ್ ಆ್ಯಪ್ ಮೊಬೈಲ್ pwa ಹೋಮ್ ಸ್ಕ್ರೀನ್ ಆಫ್‌ಲೈನ್',
          whatItDoes: 'ದೊಡ್ಡ ಆ್ಯಪ್ ಸ್ಟೋರ್ ಡೌನ್‌ಲೋಡ್ ಇಲ್ಲದೆ ಬ್ರೌಸರ್‌ನಿಂದಲೇ ಕೃಷಿ ವಾಣಿಯನ್ನು ಹೋಮ್ ಸ್ಕ್ರೀನ್ ಆ್ಯಪ್ ಆಗಿ ಸೇರಿಸುತ್ತದೆ ಮತ್ತು ಭೇಟಿ ನೀಡಿದ ಸಾರ್ವಜನಿಕ ಪುಟಗಳನ್ನು ಆಫ್‌ಲೈನ್‌ಗೆ ಉಳಿಸುತ್ತದೆ.',
          whereToFind: 'ಹೆಡರ್, ಪ್ರೊಫೈಲ್ ಮೆನು, ಮೊಬೈಲ್ ಡ್ರಾಯರ್ ಅಥವಾ ಫುಟರ್‌ನಲ್ಲಿರುವ "Install App" ಬಟನ್.',
          steps: [
            'Android Chrome/Edge ಅಥವಾ iPhone Safari ನಲ್ಲಿ ಕೃಷಿ ವಾಣಿ ತೆರೆಯಿರಿ.',
            'ಮೇಲ್ಭಾಗದ "Install App" ಅಥವಾ ಮೊಬೈಲ್ ಮೆನು / ಫುಟರ್‌ನಲ್ಲಿ "Install App" ಒತ್ತಿ.',
            'Android Chrome ನಲ್ಲಿ "Install" ದೃಢೀಕರಿಸಿ (ಅಥವಾ ⋮ ಮೆನು → "Install app").',
            'iPhone Safari ನಲ್ಲಿ Share ಐಕಾನ್ ಒತ್ತಿ "Add to Home Screen" ಆಯ್ಕೆಮಾಡಿ.',
            'ಹೋಮ್ ಸ್ಕ್ರೀನ್ ಐಕಾನ್‌ನಿಂದ ತೆರೆಯಿರಿ—ಕಡಿಮೆ ಇಂಟರ್ನೆಟ್ ಇದ್ದರೂ ಭೇಟಿ ನೀಡಿದ ಮಾರುಕಟ್ಟೆ/ಸುದ್ದಿ/ಸಹಾಯ ಪುಟಗಳು ಕಾಣಿಸುತ್ತವೆ.'
          ],
          example: 'ಮೊಬೈಲ್ ಡ್ರಾಯರ್‌ನಲ್ಲಿ "Install App" ಒತ್ತಿದ ತಕ್ಷಣ ರೈತರ ಫೋನ್ ಹೋಮ್ ಸ್ಕ್ರೀನ್‌ನಲ್ಲಿ ಕೃಷಿ ವಾಣಿ ಐಕಾನ್ ಕಾಣಿಸುತ್ತದೆ.',
          importantNotes: [
            'ಖಾಸಗಿ ಪುಟಗಳಿಗೆ ಕನಿಷ್ಠ ಒಮ್ಮೆ ಲಾಗಿನ್ ಅಗತ್ಯ; Logout ಬಳಿಕ ಆಫ್‌ಲೈನ್ ಕ್ಯಾಶ್ ಖಾಸಗಿ ಡೇಟಾವನ್ನು ತೆರವುಗೊಳಿಸುತ್ತದೆ.',
            'ನೆಟ್‌ವರ್ಕ್ ಸಂಪೂರ್ಣ ಕಡಿತಗೊಂಡರೆ ಸುರಕ್ಷಿತ ಆಫ್‌ಲೈನ್ ಪರದೆ ಕಾಣಿಸುತ್ತದೆ.'
          ],
          caption: 'ಮೊಬೈಲ್ ಡ್ರಾಯರ್: Install App, My Profile, Notifications ಮತ್ತು ಮೆನು ಲಿಂಕ್‌ಗಳು.'
        }
      }
    },

    te: {
      ui: {
        badge: 'సహాయ కేంద్రం • కృషి వాణి వినియోగ మార్గదర్శి',
        heroTitle: 'కృషి వాణి (KRISHI VAANI) రైతు సహాయ కేంద్రం',
        heroSubtitle: 'రిజిస్ట్రేషన్ మరియు మండి ధరల నుండి వాతావరణం, పంట అలర్ట్‌లు, ప్రభుత్వ సబ్సిడీలు మరియు ఫామ్ అకౌంట్స్ వరకు ప్రతి ఫీచర్‌కు సులభమైన దశల వారీ సూచనలు.',
        searchPlaceholder: 'సహాయ అంశాలను వెతకండి (ఉదా: మండి, వాతావరణం, పాస్‌వర్డ్, సబ్సిడీ, ఇన్‌స్టాల్)...',
        clearSearch: 'క్లియర్',
        topicsHeading: 'మొత్తం 13 సహాయ అంశాలు',
        mobileTopicsBtn: 'అంశాలు చూడండి',
        gettingStartedEyebrow: 'కొత్త రైతుల కోసం',
        gettingStartedTitle: '3 సులభ దశల్లో ప్రారంభించండి',
        gettingStartedDesc: 'కృషి వాణిని కొత్తగా ఉపయోగిస్తున్నారా? మీ భాషలో స్థానిక వ్యవసాయ సమాచారం పొందడానికి ఈ మూడు దశలను అనుసరించండి.',
        gettingStartedCta1: 'ఉచిత ఖాతా తెరవండి',
        gettingStartedCta2: 'మండి ధరలు చూడండి',
        whatItDoesLabel: 'ఈ ఫీచర్ ఏమి చేస్తుంది',
        whereToFindLabel: 'ఇది ఎక్కడ ఉంటుంది',
        stepsLabel: 'దశల వారీ సూచనలు',
        exampleLabel: 'ఉదాహరణ',
        importantLabel: 'తెలుసుకోవలసిన ముఖ్య విషయాలు',
        openFeatureLabel: 'పేజీ తెరవండి',
        loginRequiredTag: 'లాగిన్ అవసరం',
        publicTag: 'లాగిన్ లేకుండా తెరుచుకుంటుంది',
        mixedTag: 'చూడడం ఉచితం / సేవ్ చేయడానికి లాగిన్',
        prevTopicLabel: 'ముందటి అంశం',
        nextTopicLabel: 'తదుపరి అంశం',
        backToTopLabel: 'అంశాల జాబితా',
        backHomeLabel: 'హోమ్ పేజీకి వెళ్ళండి',
        backDashLabel: 'డ్యాష్‌బోర్డ్‌కు వెళ్ళండి',
        noResultsTitle: 'సరిపోయే సహాయ అంశాలు కనిపించలేదు',
        noResultsDesc: 'వాతావరణం, మండి, అలర్ట్, సబ్సిడీ, ఖాతా, పాస్‌వర్డ్ లేదా ఇన్‌స్టాల్ వంటి సులభమైన పదాలను వెతకండి.',
        showingCount: '{total} లో {shown} అంశాలు కనిపిస్తున్నాయి'
      },
      gettingStartedSteps: [
        { title: 'మీ భాషను ఎంచుకోండి', desc: 'పైనున్న భాషా మెను ద్వారా తెలుగు, English, हिन्दी, ಕನ್ನಡ, தமிழ் లేదా മലയാളം ఎంచుకోండి.' },
        { title: 'ఖాతా తెరిచి లోకేషన్ సెట్ చేయండి', desc: '"Get Started" నొక్కి, 10 అంకెల ఫోన్ నంబర్ ఇవ్వండి, సెర్చ్ ద్వారా రాష్ట్రం/UT ఎంచుకొని GPS నొక్కండి.' },
        { title: 'ప్రతి ఉదయం డ్యాష్‌బోర్డ్ చూడండి', desc: 'ప్రతిరోజూ వాతావరణం, నేటి వ్యవసాయ స్థితి, సమీప మండి ధరలు మరియు పంట అలర్ట్‌లను తనిఖీ చేయండి.' }
      ],
      topics: {
        'registration-login': {
          title: 'రిజిస్ట్రేషన్ మరియు లాగిన్',
          summary: 'ఒక నిమిషం లోపు ఉచిత రైతు ఖాతాను సృష్టించి సురక్షితంగా లాగిన్ అవ్వండి.',
          keywords: 'రిజిస్ట్రేషన్ లాగిన్ పాస్‌వర్డ్ ఫోన్ రాష్ట్రం యూటీ gps ఖాతా',
          whatItDoes: 'మీ గ్రామం లోకేషన్, పంటలు, భాషా ప్రాధాన్యత, కస్టమ్ అలర్ట్‌లు మరియు ఫామ్ అకౌంట్స్ వివరాలను భద్రపరుస్తుంది.',
          whereToFind: 'హోమ్ పేజీలో కొత్త ఖాతా కోసం "Get Started" (register.html) లేదా ఉన్న ఖాతా కోసం "Login" (login.html) నొక్కండి.',
          steps: [
            'హోమ్ పేజీలో "Get Started" నొక్కండి.',
            'మీ పూర్తి పేరు మరియు 10 అంకెల మొబైల్ నంబర్ (+91తో సహా లేదా లేకుండా) నమోదు చేయండి.',
            'కనీసం 8 అక్షరాల పాస్‌వర్డ్ సెట్ చేయండి (కన్ను గుర్తు నొక్కి తనిఖీ చేయవచ్చు).',
            'State బాక్స్ తెరిచి, "Search state or union territory..." లో రాష్ట్రం పేరు టైప్ చేసి (మొత్తం 28 రాష్ట్రాలు, 8 UTలు అక్షర క్రమంలో ఉన్నాయి) ఎంచుకోండి.',
            'జిల్లా / పట్టణం / గ్రామం నమోదు చేసి లేదా "GPS" నొక్కి, "Sign Up" నొక్కండి.',
            'తర్వాత ఎప్పుడైనా "Login" నొక్కి ఫోన్ నంబర్ మరియు పాస్‌వర్డ్‌తో ప్రవేశించండి.'
          ],
          example: 'రమేష్ రాష్ట్ర సెర్చ్‌లో "Andh" అని టైప్ చేసి "Andhra Pradesh" ఎంచుకొని, GPS నొక్కి వెంటనే డ్యాష్‌బోర్డ్‌లోకి వెళ్తారు.',
          importantNotes: [
            'కృషి వాణి మొబైల్ నంబర్ + పాస్‌వర్డ్ లాగిన్ ఉపయోగిస్తుంది (SMS OTP ఆలస్యం ఉండదు).',
            'పాస్‌వర్డ్ మర్చిపోతే లాగిన్ పేజీలోని "Need help with your password?" చూడండి.'
          ],
          caption: 'అక్షర క్రమంలో సెర్చ్ చేయగల 36 రాష్ట్రాలు/యూటీల జాబితాతో రైతు రిజిస్ట్రేషన్ పేజీ.'
        },
        'farmer-dashboard': {
          title: 'రైతు డ్యాష్‌బోర్డ్ & నావిగేషన్',
          summary: 'నేటి వాతావరణం, పంట సలహా, సేవ్ చేసిన పంటలు మరియు ముఖ్య లింక్‌లు ఒకే చోట.',
          keywords: 'డ్యాష్‌బోర్డ్ నావిగేషన్ కార్డులు పంటలు మండి ఫామ్ అకౌంట్స్',
          whatItDoes: 'ప్రస్తుత వాతావరణం, నేటి వ్యవసాయ స్థితి, సీజనల్ పంట సూచనలు, AI పంట సలహాదారు, సేవ్ చేసిన పంటలు, ఫామ్ అకౌంట్స్ మరియు సమీప మండీలను చూపిస్తుంది.',
          whereToFind: 'లాగిన్ అయిన వెంటనే తెరుచుకుంటుంది (dashboard.html), లేదా పై బార్ / క్రింది మొబైల్ మెనులో "Dashboard" నొక్కండి.',
          steps: [
            'పైభాగంలో మీ గ్రామం/జిల్లా పేరును తనిఖీ చేయండి.',
            '"Today’s Agricultural Status" లోని 3 కార్డులను (పంట ఆరోగ్యం, వర్షం ప్రమాదం, సూచించిన చర్య) చదవండి.',
            'వివరణ వినడానికి "Listen Brief" నొక్కండి.',
            'క్రింద "Seasonal Crop Recommendations", "My Saved Crops (+ Add Crop)" మరియు "Open Farm Accounts" ఉపయోగించండి.',
            'ఇతర పేజీలకు వెళ్ళడానికి పై బార్ లేదా మొబైల్ డాక్ (Dashboard, Marketplace, Crop Alerts, Agri-News, Farm Accounts, Help) నొక్కండి.'
          ],
          example: 'రమేష్ ఉదయం డ్యాష్‌బోర్డ్ తెరిచి "Listen Brief" విని, "+ Add Crop" తో 2 ఎకరాల టమాటా పంటను సేవ్ చేస్తారు.',
          importantNotes: [
            'డ్యాష్‌బోర్డ్ చూడడానికి లాగిన్ అవసరం.',
            'అన్ని ఫోన్‌లు/కంప్యూటర్లలో పంట వివరాలు కనిపించడానికి "My Saved Crops" లో సేవ్ చేయండి.'
          ],
          caption: 'రైతు డ్యాష్‌బోర్డ్: వ్యవసాయ సూచన, ఫామ్ అకౌంట్స్ కార్డు, సేవ్ చేసిన పంటలు మరియు సమీప మండీలు.'
        },
        'weather': {
          title: 'వాతావరణ సమాచారం & పిచికారీ సమయం',
          summary: 'స్థానిక ఉష్ణోగ్రత, తేమ, గాలి, వర్ష సూచన మరియు సురక్షిత పిచికారీ సమయాన్ని చూడండి.',
          keywords: 'వాతావరణం వర్షం ఉష్ణోగ్రత తేమ గాలి పిచికారీ మ్యాప్ gps',
          whatItDoes: 'మీ GPS లోకేషన్ ఆధారంగా ప్రస్తుత వాతావరణం, 24–48 గంటల వర్షపాతం, "Best Spray Slot" / "Rain Peak" గుర్తులు మరియు గ్రామ సెర్చ్ మ్యాప్‌ను చూపిస్తుంది.',
          whereToFind: 'లాగిన్ తర్వాత డ్యాష్‌బోర్డ్ పైభాగంలో మరియు Crop Alerts (crop-alerts.html) వాతావరణ సారాంశంలో.',
          steps: [
            'డ్యాష్‌బోర్డ్ తెరవండి.',
            'కొత్త పొలం లేదా తాజా GPS లోకేషన్ కోసం "Refresh Location" నొక్కండి.',
            '5 రీడింగ్‌లను (Humidity, Wind, Pressure, Visibility, Feels Like) గమనించండి.',
            'మందు పిచికారీకి ముందు Spray Window మరియు 24-Hour Weather Forecast లో "Best Spray Slot" చూడండి.',
            'మొబైల్ స్క్రీన్ పై స్థలం ఆదా చేయడానికి "Hide Map" నొక్కవచ్చు.'
          ],
          example: 'పిచికారీ ముందు గాలి వేగం 3.2 m/s మరియు వర్షం 0% ఉందని చూసుకొని రైతు సాయంత్రం సురక్షితంగా పిచికారీ చేస్తారు.',
          importantNotes: [
            '"Refresh Location" పనిచేయడానికి బ్రౌజర్‌కు GPS/Location అనుమతి ఇవ్వండి.',
            'GPS ఆగిపోతే ప్రొఫైల్‌లో కోఆర్డినేట్లు మార్చవచ్చు.'
          ],
          caption: 'డ్యాష్‌బోర్డ్ వాతావరణ కార్డు: 5 వాతావరణ కొలతలు, నేటి వ్యవసాయ స్థితి మరియు పిచికారీ సమయం.'
        },
        'mandi-prices': {
          title: 'మండి ధరలు & మార్కెట్ పోలిక',
          summary: 'రోజువారీ APMC మండి ధరలు, ధరల ధోరణి మరియు సమీప మండీలను వెతకండి.',
          keywords: 'మండి ధర మార్కెట్ apmc టమాటా ఉల్లి వరి ధోరణి మ్యాప్',
          whatItDoes: 'భారతదేశం అంతటా ఉన్న ప్రభుత్వ APMC మండీల మోడల్, కనిష్ట మరియు గరిష్ట ధరలు, "Price Trends" చార్ట్‌లు మరియు సమీప మండీల మ్యాప్‌ను చూపిస్తుంది.',
          whereToFind: 'పై మెను, మొబైల్ డాక్ లేదా ఫుటర్‌లోని "Marketplace" (marketplace.html) ద్వారా.',
          steps: [
            '"Marketplace" తెరవండి; డిఫాల్ట్‌గా "Market Prices" ట్యాబ్ ఉంటుంది.',
            'Type లో "Market Prices (Govt)" ఉంచి, రాష్ట్రం, జిల్లా, పంట ఎంచుకొని (లేదా టమాటా, ఉల్లి, వరి చిప్ నొక్కి) "Apply" నొక్కండి.',
            'సారాంశ పట్టీ మరియు పట్టికలో ₹/క్వింటాల్ ధరలను పోల్చండి.',
            'గత రోజుల ధర మార్పులు చూడడానికి "Price Trends" ట్యాబ్ నొక్కండి.',
            'మీ లక్ష్య ధరకు అలర్ట్ పొందడానికి "Price Alerts" (లాగిన్ అవసరం) ఉపయోగించండి.'
          ],
          example: 'రైతు ఆంధ్రప్రదేశ్, టమాటా ఎంచుకొని "Apply" నొక్కి సమీప APMC మండీల ధరలను పోలుస్తారు.',
          importantNotes: [
            'మండి ధరలు మరియు Price Trends లాగిన్ లేకుండా చూడవచ్చు; Price Alerts సేవ్ చేయడానికి లాగిన్ అవసరం.',
            'సెలవు దినాలలో డేటా లేకపోతే Reset బటన్ లేదా "All Districts" నొక్కండి.'
          ],
          caption: 'మార్కెట్‌ప్లేస్ పేజీ: మండి గణాంకాలు, రాష్ట్రం/జిల్లా ఫిల్టర్‌లు మరియు పంట చిప్స్.'
        },
        'crop-alerts': {
          title: 'పంట అలర్ట్‌లు & AlertGuard',
          summary: 'పంట వ్యాధుల ప్రమాదం, 5-రోజుల అంచనా మరియు మీ స్వంత అలర్ట్ నియమాలను సెట్ చేయండి.',
          keywords: 'పంట అలర్ట్ alertguard తెగులు రోగం పిచికారీ నియమాలు ఉష్ణోగ్రత వర్షం',
          whatItDoes: 'Smart Crop Alert Engine (పంటల వారీ హెచ్చరికలు, 48h పిచికారీ/నీటిపారుదల సలహా, 5-రోజుల చార్టులు, Listen Alerts ఆడియో) మరియు AlertGuard నియమాలను అందిస్తుంది.',
          whereToFind: 'పై మెను లేదా మొబైల్ బార్‌లో "Crop Alerts" (crop-alerts.html), లేదా ఫుటర్‌లో "Alert Guard" (alert-guard.html).',
          steps: [
            '"Crop Alerts" (crop-alerts.html) తెరవండి.',
            '"Smart Crop Alert Engine" పై మీ పంటను (వరి, గోధుమ, టమాటా, పత్తి, మిర్చి, రాగి మొదలైనవి) ఎంచుకోండి.',
            '48h Spray Window, Irrigation Advice చూడండి లేదా వినడానికి "Listen Alerts" నొక్కండి.',
            'క్రింద "5-Day Field Outlook" మరియు 4 వాతావరణ చార్టులను గమనించండి.',
            'స్వంత అలర్ట్ పరిమితుల కోసం "AlertGuard Settings" ట్యాబ్ (లాగిన్ అవసరం) లో పంట పేరు టైప్ చేసి "Save & Check Current Weather" నొక్కండి.'
          ],
          example: 'టమాటా రైతు అధిక తేమ హెచ్చరిక చూసి AlertGuard లో 80% తేమ మరియు Heavy Rain Alerts సేవ్ చేస్తారు.',
          importantNotes: [
            'సాధారణ పంట విశ్లేషణ లాగిన్ లేకుండా కనిపిస్తుంది; కస్టమ్ AlertGuard నియమాలు సేవ్ చేయడానికి లాగిన్ అవసరం.',
            'కీలక నిర్ణయాలకు ముందు స్థానిక వ్యవసాయ అధికారి సలహా తీసుకోండి.'
          ],
          caption: 'Smart Crop Alert Engine: పంట ఎంపిక, AlertGuard స్థితి మరియు వాతావరణ సారాంశం.'
        },
        'notifications': {
          title: 'నోటిఫికేషన్లు & అలర్ట్ చరిత్ర',
          summary: 'తక్షణ అలర్ట్‌లను ఆన్ చేయండి మరియు మీ భాషలో నోటిఫికేషన్లను చదవండి.',
          keywords: 'నోటిఫికేషన్ గంట అలర్ట్ పుష్ చరిత్ర భాష',
          whatItDoes: 'వాతావరణం, పంట ప్రమాదాలు, మండి ధరలు మరియు పథకాల అలర్ట్‌లను మీ సేవ్ చేసిన భాషలో ఇన్-యాప్ మరియు పుష్ ద్వారా పంపుతుంది.',
          whereToFind: 'లాగిన్ అయిన తర్వాత ఏ పేజీలోనైనా పై కుడివైపు గంట గుర్తు (🔔) నొక్కండి లేదా alert-guard.html తెరవండి.',
          steps: [
            'మీ కృషి వాణి ఖాతాలోకి లాగిన్ అవ్వండి.',
            'పై కుడివైపు ఉన్న గంట గుర్తు నొక్కి "Alerts & Notifications" తెరవండి.',
            'ఆకుపచ్చ "Turn on alerts" బటన్ నొక్కి బ్రౌజర్ అనుమతిలో "Allow" ఎంచుకోండి.',
            '"All", "Weather", "Crops", "Market", "Schemes" ట్యాబ్‌లతో అలర్ట్‌లను ఫిల్టర్ చేయండి.',
            'అన్ని చదివినట్లు గుర్తించడానికి "Mark all read" నొక్కండి.'
          ],
          example: 'లాగిన్ తర్వాత తెలుగు భాష ఎంచుకొని "Turn on alerts" ఆన్ చేస్తే, తర్వాతి వర్షం మరియు పంట అలర్ట్‌లు తెలుగులోనే వస్తాయి.',
          importantNotes: [
            'వ్యక్తిగత నోటిఫికేషన్లు మరియు చరిత్ర చూడడానికి లాగిన్ అవసరం.',
            'లాగిన్ అయినప్పుడే భాష మార్చితే తర్వాతి కొత్త అలర్ట్‌లు కొత్త భాషలో వస్తాయి.'
          ],
          caption: 'Alerts & Notifications విండో: Turn on alerts బటన్ మరియు వర్గం ట్యాబ్‌లు.'
        },
        'ai-chatbot': {
          title: 'AI చాట్‌బాట్ (Krishi AI & సలహాదారు)',
          summary: 'వ్యవసాయ సందేహాలను టైప్ చేసి లేదా మాట్లాడి అడిగి వెంటనే సమాధానం పొందండి.',
          keywords: 'ai చాట్‌బాట్ krishi ai సలహాదారు తెగుళ్లు ఎరువులు నేల మైక్ వాయిస్',
          whatItDoes: 'హెడర్‌లోని ఆకుపచ్చ "Krishi AI" చాట్, డ్యాష్‌బోర్డ్ "AI Crop Advisor" మరియు సబ్సిడీ పేజీ అసిస్టెంట్ ద్వారా వ్యవసాయ సలహాలు అందిస్తుంది.',
          whereToFind: 'లాగిన్ తర్వాత పై కుడివైపు "Krishi AI" బటన్, డ్యాష్‌బోర్డ్‌లో AI Crop Advisor లేదా subsidies.html లో సబ్సిడీ అసిస్టెంట్.',
          steps: [
            'లాగిన్ చేసి పై కుడివైపు ఆకుపచ్చ "Krishi AI" బటన్ నొక్కండి.',
            '"Crop Pests", "Spray Today?", "Soil & Water" వంటి సూచనలు ఎంచుకోండి లేదా మీ ప్రశ్న టైప్ చేయండి.',
            'మాట్లాడి అడగడానికి మైక్ గుర్తు నొక్కండి; సమాధానం వినడానికి "Listen" నొక్కండి.',
            'డ్యాష్‌బోర్డ్ "AI Crop Advisor" లో పంట పేరు రాసి "Get Advice" నొక్కి "Saved Farm Log" లో సేవ్ చేయండి.'
          ],
          example: 'రైతు Krishi AI లో "భారీ వర్షం తర్వాత వరి ఆకులు పసుపు రంగులోకి మారాయి, ఏం చేయాలి?" అని అడిగి Listen నొక్కి వింటారు.',
          importantNotes: [
            'Krishi AI చాట్ మరియు Saved Farm Log కు లాగిన్ అవసరం; సబ్సిడీ అసిస్టెంట్ లాగిన్ లేకుండానే పనిచేస్తుంది.',
            'చాట్‌లో పాస్‌వర్డ్‌లు, ఆధార్ లేదా బ్యాంక్ వివరాలు రాయకండి.'
          ],
          caption: 'డ్యాష్‌బోర్డ్‌పై తెరిచిన Krishi AI చాట్ విండో: త్వరిత బటన్లు, మైక్ మరియు Listen.'
        },
        'agri-news': {
          title: 'వ్యవసాయ వార్తలు (Agri-News)',
          summary: 'భారతీయ వ్యవసాయ వార్తలు, వాతావరణం మరియు ప్రభుత్వ పథకాల సమాచారాన్ని మీ భాషలో చదవండి.',
          keywords: 'వార్తలు న్యూస్ పథకాలు వాతావరణం సాంకేతికత saved',
          whatItDoes: 'దేశవ్యాప్తంగా వచ్చే వ్యవసాయ వార్తలను 6 భాషల్లో అనువదించి, సెర్చ్, వర్గం ఫిల్టర్లు మరియు Saved బుక్‌మార్క్‌లతో చూపిస్తుంది.',
          whereToFind: 'పై మెను, మొబైల్ డాక్ లేదా ఫుటర్‌లో "Agri-News" (news.html) తెరవండి. లాగిన్ లేకుండానే చూడవచ్చు.',
          steps: [
            '"Agri-News" (news.html) తెరవండి.',
            'సెర్చ్ బాక్స్‌లో రుతుపవనాలు, MSP లేదా పంట బీమా వంటి పదాలను వెతకండి.',
            '"All News", "Crops & Market", "Weather", "Govt Schemes", "Agri-Tech", "Saved" వర్గాలను ఎంచుకోండి.',
            'పై భాషా మెనులో తెలుగు ఎంచుకొని తెలుగులో చదవండి.',
            'ముఖ్యమైన వార్తలను తర్వాత చదవడానికి బుక్‌మార్క్ చేసి "Saved" లో చూడండి.'
          ],
          example: 'రైతు "Govt Schemes" ఎంచుకొని సోలార్ పంప్ వార్తను తెలుగులో చదివి Saved లో సేవ్ చేసుకుంటారు.',
          importantNotes: [
            'వ్యవసాయ వార్తలు చదవడానికి లాగిన్ అవసరం లేదు.',
            'Saved వార్తలు ప్రస్తుత బ్రౌజర్‌లో భద్రపరచబడతాయి.'
          ],
          caption: 'Farmer News & Updates పేజీ: సెర్చ్ బార్, వర్గం ఫిల్టర్లు మరియు సబ్సిడీ బటన్.'
        },
        'government-subsidies': {
          title: 'ప్రభుత్వ సబ్సిడీలు & పథకాలు',
          summary: 'కేంద్ర మరియు రాష్ట్ర పథకాలను వెతకండి, అర్హత తెలుసుకోండి మరియు పోర్టల్ లింక్ పొందండి.',
          keywords: 'సబ్సిడీ పథకం pm-kisan ట్రాక్టర్ సోలార్ నీటిపారుదల అర్హత పత్రాలు',
          whatItDoes: '18+ కేంద్ర మరియు రాష్ట్ర వ్యవసాయ పథకాలు, అధికారిక పోర్టల్ స్థితి, సులభ ఫిల్టర్లు మరియు Subsidies & Schemes Assistant ను అందిస్తుంది.',
          whereToFind: '"Agri-News" లో పైనున్న "Subsidies for Farmers" నొక్కండి లేదా నేరుగా subsidies.html తెరవండి.',
          steps: [
            '"Subsidies for Farmers" (subsidies.html) తెరవండి.',
            'PM-KISAN లేదా సోలార్ వంటి పదాలతో వెతకండి లేదా ప్రభుత్వం, రాష్ట్రం, స్థితి మరియు వర్గాలతో ఫిల్టర్ చేయండి.',
            'ప్రతి పథకం కార్డులోని అధికారిక ప్రభుత్వ పోర్టల్ లింక్ ద్వారా దరఖాస్తు చేసుకోండి.',
            '"Subsidies & Schemes Assistant" లో "Am I eligible?", "Benefits & Subsidy", "Documents Needed" అడగండి.'
          ],
          example: 'రైతు తమ రాష్ట్రాన్ని ఎంచుకొని "Irrigation Subsidies" నొక్కి, కావాల్సిన పత్రాల జాబితాను అసిస్టెంట్‌ను అడుగుతారు.',
          importantNotes: [
            'కృషి వాణి ఎలాంటి రుసుము వసూలు చేయదు; అధికారిక ప్రభుత్వ పోర్టల్ ద్వారా మాత్రమే దరఖాస్తు చేయండి.',
            'పథకాల శోధన లాగిన్ లేకుండానే పనిచేస్తుంది; అలర్ట్‌ల కోసం లాగిన్ అవసరం.'
          ],
          caption: 'Subsidies for Farmers పేజీ: ఫిల్టర్లు, పోర్టల్ స్థితి మరియు స్కీమ్స్ అసిస్టెంట్.'
        },
        'marketplace': {
          title: 'మార్కెట్‌ప్లేస్ (కొనుగోలు & అమ్మకం)',
          summary: 'రైతుల అమ్మకాలు, కొనుగోలుదారుల అవసరాలు చూడండి లేదా మీ పంటను పోస్ట్ చేయండి.',
          keywords: 'మార్కెట్‌ప్లేస్ అమ్మకం కొనుగోలు పోస్ట్ లిస్టింగ్ పంట',
          whatItDoes: 'రైతులను కొనుగోలుదారులు మరియు FPOలతో నేరుగా కలుపుతుంది; అమ్మకపు ప్రకటనలు, కొనుగోలు అవసరాలు మరియు మీ లిస్టింగ్‌ల నిర్వహణ అందిస్తుంది.',
          whereToFind: 'పై బార్, మొబైల్ డాక్ లేదా ఫుటర్‌లో "Marketplace" (marketplace.html) తెరవండి.',
          steps: [
            'marketplace.html లో "Farmer Sell Offers" లేదా "Buyer Requirements" ట్యాబ్ ఎంచుకోండి.',
            'రాష్ట్రం, జిల్లా, పంట, ధర లేదా పరిమాణం ఫిల్టర్‌లతో "Apply" నొక్కండి.',
            'పూర్తి వివరాలకు ఏదైనా కార్డుపై క్లిక్ చేయండి.',
            'మీ పంటను అమ్మడానికి లాగిన్ చేసి "+ Post Listing" నొక్కి వివరాలు సమర్పించండి.',
            'మీ పోస్ట్‌లను మార్చడానికి లేదా తొలగించడానికి "My Listings" ట్యాబ్ చూడండి.'
          ],
          example: '25 క్వింటాళ్ల ఉల్లిపాయలు కోసిన రైతు లాగిన్ చేసి "+ Post Listing" లో ₹1,850/క్వింటాల్ ధరతో ప్రకటన వేస్తారు.',
          importantNotes: [
            'ప్రకటనలు చూడడం లాగిన్ లేకుండా ఉచితం; "+ Post Listing" మరియు "My Listings" కు లాగిన్ అవసరం.',
            'లావాదేవీలకు ముందు కొనుగోలుదారు/అమ్మకందారు వివరాలను స్వయంగా సరిచూసుకోండి.'
          ],
          caption: 'Marketplace లో Farmer Sell Offers, Buyer Requirements మరియు సమీప మండీలు.'
        },
        'farm-accounts': {
          title: 'ఫామ్ అకౌంట్స్ ఖాతా పుస్తకం',
          summary: 'కోసిన పంట, మిగిలిన స్టాక్, అమ్మకాలు, బాకీ, ఖర్చులు మరియు నగదు నిల్వ నమోదు చేయండి.',
          keywords: 'ఫామ్ అకౌంట్స్ లెక్క పంట స్టాక్ అమ్మకం ఖర్చు చెల్లింపు నగదు',
          whatItDoes: '6 లైవ్ గణాంక కార్డులు (Harvested, Stock Left, Sales Amount, Money Pending, Paid Expenses, Cash Balance) మరియు 7 సులభ ట్యాబ్‌లతో ఖాతా పుస్తకాన్ని అందిస్తుంది.',
          whereToFind: 'లాగిన్ చేసి పై బార్ / మొబైల్ డాక్‌లో "Farm Accounts" లేదా డ్యాష్‌బోర్డ్‌లో "Open Farm Accounts" (farm-accounts.html) నొక్కండి.',
          steps: [
            'లాగిన్ తర్వాత "Farm Accounts" (farm-accounts.html) తెరవండి.',
            '"Add Harvest" లో పంట పేరు, సీజన్ (Kharif/Rabi/Summer/Zaid), తేదీ మరియు పరిమాణం (kg/quintal/tonne) నమోదు చేయండి.',
            'పంట అమ్మినప్పుడు "Add Sale" నమోదు చేయండి—Stock Left స్వయంగా తగ్గుతుంది.',
            'కొనుగోలుదారు డబ్బు ఇచ్చినప్పుడు "Add Payment" నమోదు చేస్తే Cash Balance మరియు Money Pending అప్‌డేట్ అవుతాయి.',
            'విత్తనాలు/ఎరువులు/కూలీ కోసం "Add Expense", ఇంటి వాడకం/నష్టం కోసం "Own Use / Loss" మరియు పూర్తి వివరాలు "Summary" / "Records" లో చూడండి.'
          ],
          example: 'సురేష్ 10 క్వింటాళ్ల (1,000 kg) వరి నమోదు చేసి, 6 క్వింటాళ్లు ₹14,400 కు అమ్మి, ₹10,000 చెల్లింపు మరియు ₹2,500 ఎరువు ఖర్చు రాస్తే Cash Balance ₹7,500, Stock Left 400 kg కనిపిస్తుంది.',
          importantNotes: [
            'లాగిన్ అవసరం; ప్రతి రైతు లెక్కలు వారి ఖాతాలో పూర్తిగా గోప్యంగా ఉంటాయి.',
            'అమ్మని పంట మరియు చెల్లించని కుటుంబ శ్రమ నగదు నిల్వలో లెక్కించబడవు.'
          ],
          caption: 'Farm Accounts ఖాతా పుస్తకం: 6 సారాంశ కార్డులు మరియు 7 నమోదు ట్యాబ్‌లు.'
        },
        'profile-language': {
          title: 'ప్రొఫైల్ & భాష సెట్టింగ్స్',
          summary: 'పేరు, ఫోటో, ఫోన్ నంబర్, పాస్‌వర్డ్, డార్క్/లైట్ థీమ్ మరియు యాప్ భాషను మార్చండి.',
          keywords: 'ప్రొఫైల్ భాష సెట్టింగ్స్ థీమ్ పాస్‌వర్డ్ ఫోటో లాగౌట్',
          whatItDoes: 'అన్ని 6 భాషల మధ్య మారడానికి, డార్క్/లైట్ థీమ్ ఎంచుకోవడానికి, ప్రొఫైల్/ఫోటో మార్చడానికి మరియు పాస్‌వర్డ్ అప్‌డేట్ చేయడానికి వీలు కల్పిస్తుంది.',
          whereToFind: 'రైతు పేజీల పై కుడివైపు: భాష మెను (#langSelect) మరియు ప్రొఫైల్ బటన్ (#profileDropdownBtn).',
          steps: [
            'పై కుడివైపు భాష డ్రాప్‌డౌన్ నుండి ఎప్పుడైనా తెలుగు, English, हिन्दी, ಕನ್ನಡ, தமிழ் లేదా മലയാളം ఎంచుకోండి.',
            'ఖాతా సెట్టింగ్స్ కోసం (లాగిన్ అవసరం) పై కుడివైపు మీ పేరుపై నొక్కండి.',
            'పేరు, మొబైల్ నంబర్ లేదా ఫోటో ("Change Photo") మార్చడానికి "My Profile" తెరవండి.',
            '"Appearance" పక్కన డార్క్, లైట్ లేదా సిస్టమ్ థీమ్ నొక్కండి.',
            '"Settings" / "Change Password" ద్వారా పాస్‌వర్డ్ మార్చండి లేదా పబ్లిక్ ఫోన్‌లో "Logout" నొక్కండి.'
          ],
          example: 'లాగిన్ చేసిన తర్వాత తెలుగు ఎంచుకుంటే వెంటనే మెనూ తెలుగులోకి మారుతుంది మరియు భవిష్యత్తు నోటిఫికేషన్లు కూడా తెలుగులోనే వస్తాయి.',
          importantNotes: [
            'ప్రొఫైల్ మార్పులు, ఫోటో మరియు పాస్‌వర్డ్ మార్పుకు లాగిన్ అవసరం.',
            'పాస్‌వర్డ్ మార్చినప్పుడు లేదా Logout చేసినప్పుడు పాత సెషన్లు సురక్షితంగా ముగుస్తాయి.'
          ],
          caption: 'డ్యాష్‌ಬోర్డ్ హెడర్: భాష మెను మరియు ప్రొఫైల్ వివరాల జాబితా.'
        },
        'pwa-install': {
          title: 'మొబైల్ యాప్ (PWA) లా ఇన్‌స్టాల్ చేయండి',
          summary: 'వేగంగా తెరవడానికి మరియు ఆఫ్‌లైన్ సౌకర్యం కోసం ఫోన్ హోమ్ స్క్రీన్‌కు జోడించండి.',
          keywords: 'ఇన్‌స్టాల్ యాప్ మొబైల్ pwa హోమ్ స్క్రీన్ ఆఫ్‌లైన్',
          whatItDoes: 'భారీ యాప్ డౌన్‌లోడ్ అవసరం లేకుండానే బ్రౌజర్ నుండి నేరుగా హోమ్ స్క్రీన్ యాప్‌గా ఇన్‌స్టాల్ చేస్తుంది మరియు చూసిన పబ్లిక్ పేజీలను ఆఫ్‌లైన్‌లో నిల్వ చేస్తుంది.',
          whereToFind: 'హెడర్, ప్రొఫైల్ మెను, మొబైల్ డ్రాయర్ లేదా ఫుటర్‌లో "Install App" బటన్.',
          steps: [
            'Android Chrome/Edge లేదా iPhone Safari లో కృషి వాణిని తెరవండి.',
            'పై బార్, మొబైల్ డ్రాయర్ లేదా ఫుటర్‌లోని "Install App" నొక్కండి.',
            'Android Chrome లో "Install" పాప్‌అప్‌ను నిర్ధారించండి (లేదా ⋮ మెను → "Install app").',
            'iPhone Safari లో Share గుర్తు నొక్కి "Add to Home Screen" ఎంచుకోండి.',
            'హోమ్ స్క్రీన్‌లోని కృషి వాణి ఐకాన్ నుండి తెరవండి—ఇంటర్నెట్ తక్కువగా ఉన్నప్పుడు కూడా గతంలో చూసిన మార్కెట్/వార్తలు/సహాయ పేజీలు కనిపిస్తాయి.'
          ],
          example: 'మొబైల్ డ్రాయర్‌లో "Install App" నొక్కిన తర్వాత రైతు ఫోన్ హోమ్ స్క್ರೀన్‌పై కృషి వాణి ఐకాన్ వస్తుంది.',
          importantNotes: [
            'వ్యక్తిగత పేజీలకు కనీసం ఒక్కసారైనా లాగిన్ అవసరం; Logout తర్వాత ఆఫ్‌లైన్ క్యాష్ ప్రైవేట్ డేటాను తొలగిస్తుంది.',
            'సిగ్నల్ పోయినప్పుడు ఆఫ్‌లైన్ స్క్రీన్ కనిపిస్తుంది మరియు ఇంటర్నెట్ రాగానే తిరిగి లోడ్ అవుతుంది.'
          ],
          caption: 'మొబైల్ డ್ರಾಯರ್: Install App, My Profile, Notifications మరియు మెನು లింకులు.'
        }
      }
    },

    ta: {
      ui: {
        badge: 'உதவி மையம் • கிருஷி வாணி வழிகாட்டி',
        heroTitle: 'கிருஷி வாணி (KRISHI VAANI) விவசாயி உதவி மையம்',
        heroSubtitle: 'பதிவு மற்றும் தினசரி மண்டி விலைகள் முதல் வானிலை, பயிர் எச்சரிக்கைகள், அரசு மானியங்கள் மற்றும் பண்ணைக் கணக்குகள் வரை எளிய படிப்படியான வழிகாட்டி.',
        searchPlaceholder: 'உதவி தலைப்புகளைத் தேடுங்கள் (எ.கா. மண்டி, வானிலை, கடவுச்சொல், மானியம், நிறுவு)...',
        clearSearch: 'அழி',
        topicsHeading: 'அனைத்து 13 உதவி தலைப்புகள்',
        mobileTopicsBtn: 'தலைப்புகள்',
        gettingStartedEyebrow: 'புதிய விவசாயிகளுக்கு',
        gettingStartedTitle: '3 எளிய படிகளில் தொடங்குங்கள்',
        gettingStartedDesc: 'கிருஷி வாணியைப் புதிதாகப் பயன்படுத்துகிறீர்களா? உங்கள் மொழியில் உள்ளூர் வேளாண் தகவல்களைப் பெற இந்த மூன்று படிகளைப் பின்பற்றுங்கள்.',
        gettingStartedCta1: 'இலவச கணக்கு தொடங்க',
        gettingStartedCta2: 'மண்டி விலைகள் பார்க்க',
        whatItDoesLabel: 'இந்த வசதி என்ன செய்கிறது',
        whereToFindLabel: 'இது எங்கே உள்ளது',
        stepsLabel: 'படிப்படியான வழிமுறைகள்',
        exampleLabel: 'உதாரணம்',
        importantLabel: 'முக்கிய குறிப்புகள்',
        openFeatureLabel: 'பக்கத்தைத் திற',
        loginRequiredTag: 'உள்நுழைவு தேவை',
        publicTag: 'உள்நுழைவு இன்றி பார்க்கலாம்',
        mixedTag: 'பார்க்கலாம் / சேமிக்க உள்நுழைவு தேவை',
        prevTopicLabel: 'முந்தைய தலைப்பு',
        nextTopicLabel: 'அடுத்த தலைப்பு',
        backToTopLabel: 'தலைப்புகள்',
        backHomeLabel: 'முகப்பிற்குச் செல்',
        backDashLabel: 'டாஷ்போர்டுக்குச் செல்',
        noResultsTitle: 'பொருத்தமான தலைப்புகள் இல்லை',
        noResultsDesc: 'வானிலை, மண்டி, எச்சரிக்கை, மானியம், கணக்கு, கடவுச்சொல் போன்ற எளிய சொற்களைத் தேடுங்கள்.',
        showingCount: '{total} இல் {shown} தலைப்புகள்'
      },
      gettingStartedSteps: [
        { title: 'உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்', desc: 'மேலே உள்ள மொழிப் பட்டியலில் தமிழ், English, हिन्दी, ಕನ್ನಡ, తెలుగు அல்லது മലയാളം தேர்வு செய்யவும்.' },
        { title: 'கணக்கு தொடங்கி ஊரை அமைக்கவும்', desc: '"Get Started" அழுத்தி, 10 இலக்க எண், மாநிலம் தேடல் மற்றும் GPS மூலம் உங்கள் பகுதியைச் சேமிக்கவும்.' },
        { title: 'தினசரி காலை விவசாய சுருக்கத்தைப் பார்க்கவும்', desc: 'டாஷ்போர்டைத் திறந்து வானிலை, இன்றைய வேளாண் நிலை, அருகிலுள்ள மண்டி விலைகள் மற்றும் பயிர் எச்சரிக்கைகளைப் பார்க்கவும்.' }
      ],
      topics: {
        'registration-login': {
          title: 'பதிவு மற்றும் உள்நுழைவு',
          summary: 'ஒரு நிமிடத்திற்குள் இலவச விவசாயி கணக்கு உருவாக்கி பாதுகாப்பாக உள்நுழையுங்கள்.',
          keywords: 'பதிவு உள்நுழைவு கடவுச்சொல் எண் மாநிலம் gps கணக்கு',
          whatItDoes: 'உங்கள் கிராமம், பயிர்கள், மொழி விருப்பம், தனிப்பயன் வானிலை எச்சரிக்கைகள் மற்றும் பண்ணைக் கணக்குகளைப் பாதுகாப்பாக சேமிக்கிறது.',
          whereToFind: 'முகப்புப் பக்கத்தில் புதிய கணக்கிற்கு "Get Started" (register.html) அல்லது உள்நுழைய "Login" (login.html) அழுத்தவும்.',
          steps: [
            'முகப்பில் "Get Started" பொத்தானை அழுத்தவும்.',
            'உங்கள் முழுப் பெயர் மற்றும் 10 இலக்க கைபேசி எண்ணை (+91 உடன் அல்லது இல்லாமல்) உள்ளிடவும்.',
            'குறைந்தது 8 எழுத்துகள் கொண்ட கடவுச்சொல்லை உருவாக்கவும் (கண் ஐகானால் சரிபார்க்கலாம்).',
            'State பெட்டியைத் திறந்து, "Search state or union territory..." இல் மாநிலப் பெயரைத் தட்டச்சு செய்து (அனைத்து 28 மாநிலங்கள் மற்றும் 8 யூனியன் பிரதேசங்கள் அகரவரிசையில் உள்ளன) தேர்வு செய்யவும்.',
            'மாவட்டம் / நகரம் / கிராமத்தை உள்ளிடவும் அல்லது "GPS" அழுத்தி பின்னர் "Sign Up" அழுத்தவும்.',
            'மீண்டும் வர "Login" பக்கத்தில் கைபேசி எண் மற்றும் கடவுச்சொல்லை உள்ளிடவும்.'
          ],
          example: 'ரமேஷ் மாநிலத் தேடலில் "Tam" எனத் தட்டச்சு செய்து "Tamil Nadu" தேர்ந்தெடுத்து GPS மூலம் உடனே டாஷ்போர்டுக்குச் செல்கிறார்.',
          importantNotes: [
            'கிருஷி வாணி கைபேசி எண் + கடவுச்சொல் உள்நுழைவைப் பயன்படுத்துகிறது (SMS OTP தாமதம் இல்லை).',
            'கடவுச்சொல் மறந்தால் Login பக்கத்தில் "Need help with your password?" பார்க்கவும்.'
          ],
          caption: '36 மாநிலங்கள் மற்றும் யூனியன் பிரதேசங்களைத் தேடக்கூடிய பதிவு பக்கம்.'
        },
        'farmer-dashboard': {
          title: 'விவசாயி டாஷ்போர்டு & வழிசெலுத்தல்',
          summary: 'இன்றைய வானிலை, பயிர் ஆலோசனை, சேமித்த பயிர்கள் மற்றும் முக்கிய இணைப்புகள் ஒரே இடத்தில்.',
          keywords: 'டாஷ்போர்டு முகப்பு அட்டைகள் பயிர்கள் மண்டி கணக்கு',
          whatItDoes: 'தற்போதைய வானிலை, இன்றைய வேளாண் நிலை, பருவகாலப் பயிர் பரிந்துரைகள், AI பயிர் ஆலோசகர், எனது பயிர்கள் மற்றும் அருகிலுள்ள சந்தைகளை ஒரு திரையில் காட்டுகிறது.',
          whereToFind: 'உள்நுழைந்த உடனே திறக்கும் (dashboard.html), அல்லது மேல் பட்டி / கீழ் மொபைல் பட்டியில் "Dashboard" அழுத்தவும்.',
          steps: [
            'மேலே உள்ள வரவேற்புப் பகுதியில் உங்கள் கிராமம்/மாவட்டம் சரியாக உள்ளதா எனப் பார்க்கவும்.',
            '"Today’s Agricultural Status" கீழ் உள்ள 3 அட்டைகளை (பயிர் நிலை, மழை அபாயம், பரிந்துரை) படிக்கவும்.',
            'தினசரி சுருக்கத்தைக் கேட்க "Listen Brief" பொத்தானை அழுத்தவும்.',
            'கீழே "Seasonal Crop Recommendations", "My Saved Crops (+ Add Crop)" மற்றும் "Open Farm Accounts" பயன்படுத்தவும்.',
            'மேல் அல்லது கீழ் பட்டியில் உள்ள Dashboard, Marketplace, Crop Alerts, Agri-News, Farm Accounts, Help வழியாகப் பக்கங்களை மாற்றவும்.'
          ],
          example: 'ரமேஷ் காலையில் டாஷ்போர்டு திறந்து "Listen Brief" கேட்டு, "+ Add Crop" வழியாக 2 ஏக்கர் தக்காளியைச் சேர்க்கிறார்.',
          importantNotes: [
            'டாஷ்போர்டு பார்க்க உள்நுழைவு அவசியம்.',
            'எல்லா சாதனங்களிலும் உங்கள் பயிர்களைப் பார்க்க "My Saved Crops" இல் சேமிக்கவும்.'
          ],
          caption: 'விவசாயி டாஷ்போர்டு: வேளாண் குறிப்பு, பண்ணைக் கணக்கு, சேமித்த பயிர்கள் மற்றும் அருகிலுள்ள மண்டிகள்.'
        },
        'weather': {
          title: 'வானிலை தகவல் & தெளிப்பு நேரம்',
          summary: 'வெப்பநிலை, ஈரப்பதம், காற்று, மழை முன்னறிவிப்பு மற்றும் பாதுகாப்பான தெளிப்பு நேரத்தைப் பாருங்கள்.',
          keywords: 'வானிலை மழை வெப்பநிலை ஈரப்பதம் காற்று தெளிப்பு வரைபடம் gps',
          whatItDoes: 'உங்கள் GPS இடத்திற்கான தற்போதைய வானிலை, 24–48 மணி நேர மழை அளவு, "Best Spray Slot" / "Rain Peak" குறியீடுகள் மற்றும் ஊர் தேடல் வரைபடத்தைக் காட்டுகிறது.',
          whereToFind: 'உள்நுழைந்த பிறகு டாஷ்போர்டு மேல் பகுதியிலும் Crop Alerts (crop-alerts.html) வானிலை சுருக்கத்திலும்.',
          steps: [
            'டாஷ்போர்டைத் திறக்கவும்.',
            'புதிய வயல் அல்லது துல்லியமான GPS பெற "Refresh Location" அழுத்தவும்.',
            '5 அளவீடுகளை (Humidity, Wind, Pressure, Visibility, Feels Like) சரிபார்க்கவும்.',
            'மருந்து தெளிப்பதற்கு முன் Spray Window மற்றும் 24-Hour Weather Forecast இல் "Best Spray Slot" பார்க்கவும்.',
            'சிறிய திரையில் இடம் சேமிக்க "Hide Map" அழுத்தலாம்.'
          ],
          example: 'தெளிப்பதற்கு முன் காற்று 3.2 m/s மற்றும் மழை 0% எனப் பார்த்து விவசாயி மாலையில் பாதுகாப்பாகத் தெளிக்கிறார்.',
          importantNotes: [
            '"Refresh Location" செயல்பட உலாவியில் Location/GPS அனுமதி வழங்கவும்.',
            'GPS இல்லாவிட்டால் சுயவிவரத்தில் ஒருங்கிணைப்புகளைப் புதுப்பிக்கலாம்.'
          ],
          caption: 'டாஷ்போர்டு வானிலை அட்டை: 5 அளவீடுகள், இன்றைய வேளாண் நிலை மற்றும் தெளிப்பு நேரம்.'
        },
        'mandi-prices': {
          title: 'மண்டி விலைகள் & சந்தை ஒப்பீடு',
          summary: 'தினசரி அரசு APMC சந்தை விலைகள், விலை போக்கு மற்றும் அருகிலுள்ள மண்டிகளைத் தேடுங்கள்.',
          keywords: 'மண்டி விலை சந்தை apmc தக்காளி வெங்காயம் நெல் போக்கு வரைபடம்',
          whatItDoes: 'இந்தியாவின் APMC சந்தைகளின் மாதிரி/குறைந்த/அதிகபட்ச விலைகள், "Price Trends" வரைபடங்கள் மற்றும் அருகிலுள்ள சந்தைகளைக் காட்டுகிறது.',
          whereToFind: 'மேல் பட்டி, மொபைல் பட்டி அல்லது அடிக்குறிப்பில் "Marketplace" (marketplace.html) திறக்கவும்.',
          steps: [
            '"Marketplace" திறக்கவும்; முதலில் "Market Prices" தாவல் திறந்திருக்கும்.',
            'Type இல் "Market Prices (Govt)" தேர்வு செய்து, மாநிலம், மாவட்டம், பயிர் (அல்லது தக்காளி/நெல் பொத்தான்) தேர்வு செய்து "Apply" அழுத்தவும்.',
            'சுருக்கப் பட்டியையும் ₹/குவிண்டால் அட்டவணையையும் ஒப்பிடவும்.',
            'கடந்த நாட்களின் விலை மாற்றத்தைப் பார்க்க "Price Trends" தாவலைத் திறக்கவும்.',
            'விலை எச்சரிக்கை அமைக்க "Price Alerts" (உள்நுழைவு தேவை) பயன்படுத்தவும்.'
          ],
          example: 'விவசாயி Tamil Nadu மற்றும் தக்காளி தேர்வு செய்து "Apply" அழுத்தி அருகிலுள்ள APMC விலைகளை ஒப்பிடுகிறார்.',
          importantNotes: [
            'சந்தை விலை மற்றும் Price Trends பார்க்க உள்நுழைவு தேவையில்லை; Price Alerts சேமிக்க உள்நுழைவு தேவை.',
            'விடுமுறை நாட்களில் சில சந்தைகள் காலியாக இருக்கலாம்; Reset அல்லது "All Districts" அழுத்தவும்.'
          ],
          caption: 'Marketplace பக்கம்: சந்தை சுருக்கம், மாநில/மாவட்ட வடிகட்டி மற்றும் பயிர் பொத்தான்கள்.'
        },
        'crop-alerts': {
          title: 'பயிர் எச்சரிக்கைகள் & AlertGuard',
          summary: 'பயிர் நோய் அபாயம், 5-நாள் முன்னறிவிப்பு மற்றும் தனிப்பயன் எச்சரிக்கை விதிகளை அமைக்கவும்.',
          keywords: 'பயிர் எச்சரிக்கை alertguard நோய் பூச்சி தெளிப்பு விதி வெப்பநிலை மழை',
          whatItDoes: 'Smart Crop Alert Engine (பயிர் வாரியான எச்சரிக்கை, 48 மணி நேரத் தெளிப்பு/நீர்ப்பாசன ஆலோசனை, 5-நாள் வரைபடங்கள், குரல் வாசிப்பு) மற்றும் AlertGuard அமைப்புகளை வழங்குகிறது.',
          whereToFind: 'மேல் பட்டி அல்லது மொபைல் பட்டியில் "Crop Alerts" (crop-alerts.html), அல்லது அடிக்குறிப்பில் "Alert Guard" (alert-guard.html).',
          steps: [
            '"Crop Alerts" (crop-alerts.html) திறக்கவும்.',
            '"Smart Crop Alert Engine" தாவலில் உங்கள் பயிரை (நெல், கோதுமை, தக்காளி, பருத்தி, மிளகாய், ராகி முதலியன) தேர்வு செய்யவும்.',
            '48h Spray Window, Irrigation Advice படிக்கவும் அல்லது கேட்க "Listen Alerts" அழுத்தவும்.',
            'கீழே "5-Day Field Outlook" மற்றும் 4 வானிலை வரைபடங்களைப் பார்க்கவும்.',
            'தனிப்பயன் எச்சரிக்கைகளுக்கு "AlertGuard Settings" (உள்நுழைவு தேவை) சென்று பயிர் பெயரை தட்டச்சு செய்து "Save & Check Current Weather" அழுத்தவும்.'
          ],
          example: 'தக்காளி விவசாயி அதிக ஈரப்பத எச்சரிக்கையைப் பார்த்து AlertGuard இல் 80% ஈரப்பதம் மற்றும் கனமழை எச்சரிக்கையைச் சேமிக்கிறார்.',
          importantNotes: [
            'பொதுப் பயிர் பகுப்பாய்வு உள்நுழைவு இன்றி கிடைக்கும்; தனிப்பயன் AlertGuard விதிகளைச் சேமிக்க உள்நுழைவு தேவை.',
            'முக்கிய முடிவுகளுக்கு முன் உள்ளூர் வேளாண் அலுவலரை அணுகவும்.'
          ],
          caption: 'Smart Crop Alert Engine: பயிர் தேர்வு, AlertGuard நிலை மற்றும் வானிலை சுருக்கம்.'
        },
        'notifications': {
          title: 'அறிவிப்புகள் & எச்சரிக்கை வரலாறு',
          summary: 'உடனடி எச்சரிக்கைகளை இயக்கி உங்கள் மொழியில் அறிவிப்புகளைப் படியுங்கள்.',
          keywords: 'அறிவிப்பு மணி எச்சரிக்கை புஷ் வரலாறு மொழி',
          whatItDoes: 'வானிலை, பயிர் அபாயம், மண்டி விலை மற்றும் திட்ட அறிவிப்புகளை உங்கள் சேமித்த மொழியில் செயலியிலும் புஷ் வழியாகவும் வழங்குகிறது.',
          whereToFind: 'உள்நுழைந்த பிறகு எந்தப் பக்கத்திலும் மேல் வலதுபுறம் உள்ள மணி ஐகானை (🔔) அழுத்தவும் அல்லது alert-guard.html திறக்கவும்.',
          steps: [
            'உங்கள் கிருஷி வாணி கணக்கில் உள்நுழையவும்.',
            'மேல் வலதுபுறம் உள்ள மணி ஐகானை அழுத்தி "Alerts & Notifications" திறக்கவும்.',
            'பச்சை "Turn on alerts" பொத்தானை அழுத்தி உலாவி அனுமதியில் "Allow" கொடுக்கவும்.',
            '"All", "Weather", "Crops", "Market", "Schemes" தாவல்களால் வடிகட்டவும்.',
            'அனைத்தையும் படித்ததாகக் குறிக்க "Mark all read" அழுத்தவும்.'
          ],
          example: 'உள்நுழைந்த நிலையில் தமிழ் மொழியைத் தேர்ந்தெடுத்து "Turn on alerts" இயக்கினால், அடுத்த மழை மற்றும் பயிர் எச்சரிக்கைகள் தமிழில் வரும்.',
          importantNotes: [
            'தனிப்பயன் அறிவிப்புகள் மற்றும் வரலாற்றைப் பார்க்க உள்நுழைவு தேவை.',
            'உள்நுழைந்த நிலையில் மொழியை மாற்றினால் புதிய எச்சரிக்கைகள் புதிய மொழியில் வரும்.'
          ],
          caption: 'Alerts & Notifications பெட்டி: Turn on alerts பொத்தான் மற்றும் வகை வடிகட்டிகள்.'
        },
        'ai-chatbot': {
          title: 'AI உதவியாளர் (Krishi AI & பயிர் ஆலோசகர்)',
          summary: 'விவசாயக் கேள்விகளை தட்டச்சு செய்தோ பேசியோ கேட்டு உடனடி பதில் பெறுங்கள்.',
          keywords: 'ai உதவியாளர் krishi ai கேள்வி பூச்சி உரம் மண் குரல் மைக்',
          whatItDoes: 'மேல் பட்டியில் உள்ள பச்சை "Krishi AI" உரையாடல், டாஷ்போர்டு "AI Crop Advisor" மற்றும் மானிய உதவி மையம் மூலம் வேளாண் ஆலோசனை தருகிறது.',
          whereToFind: 'உள்நுழைந்த பிறகு மேல் வலதுபுறம் பச்சை "Krishi AI" பொத்தான், டாஷ்போர்டில் AI Crop Advisor அல்லது subsidies.html உதவி மையம்.',
          steps: [
            'உள்நுழைந்து மேல் வலதுபுறம் உள்ள பச்சை "Krishi AI" பொத்தானை அழுத்தவும்.',
            '"Crop Pests", "Spray Today?", "Soil & Water" பொத்தான்களை அழுத்தவும் அல்லது உங்கள் கேள்வியை எழுதவும்.',
            'பேசி கேட்க மைக் ஐகானை அழுத்தவும்; பதிலைக் கேட்க "Listen" அழுத்தவும்.',
            'டாஷ்போர்டில் "AI Crop Advisor" இல் பயிரை எழுதி "Get Advice" அழுத்தி "Saved Farm Log" இல் சேமிக்கவும்.'
          ],
          example: 'விவசாயி Krishi AI இல் "கனமழைக்குப் பிறகு நெல் இலைகள் மஞ்சளாகின்றன, என்ன செய்வது?" எனக் கேட்டு Listen அழுத்திக் கேட்கிறார்.',
          importantNotes: [
            'Krishi AI மற்றும் Saved Farm Log க்கு உள்நுழைவு தேவை; மானிய உதவியாளர் உள்நுழைவு இன்றி வேலை செய்யும்.',
            'உரையாடலில் கடவுச்சொல், ஆதார் அல்லது வங்கி விவரங்களை எழுதாதீர்கள்.'
          ],
          caption: 'டாஷ்போர்டில் திறந்த Krishi AI உரையாடல்: விரைவு கேள்விகள், மைக் மற்றும் Listen பொத்தான்.'
        },
        'agri-news': {
          title: 'வேளாண் செய்திகள் (Agri-News)',
          summary: 'இந்திய விவசாய செய்திகள், பருவமழை மற்றும் திட்ட தகவல்களை உங்கள் மொழியில் படியுங்கள்.',
          keywords: 'செய்திகள் திட்டங்கள் வானிலை தொழில்நுட்பம் saved',
          whatItDoes: 'இந்தியா முழுவதிலுமான வேளாண் செய்திகளை 6 மொழிகளில் மொழிபெயர்த்து, தேடல், வகை வடிகட்டி மற்றும் Saved சேமிப்புடன் வழங்குகிறது.',
          whereToFind: 'மேல் பட்டி, மொபைல் பட்டி அல்லது அடிக்குறிப்பில் "Agri-News" (news.html) திறக்கவும்.',
          steps: [
            '"Agri-News" (news.html) திறக்கவும்.',
            'தேடல் பெட்டியில் பருவமழை, MSP அல்லது பாசனம் போன்ற சொற்களைத் தேடுங்கள்.',
            '"All News", "Crops & Market", "Weather", "Govt Schemes", "Agri-Tech", "Saved" பொத்தான்களைப் பயன்படுத்தவும்.',
            'மேல் மொழிப் பட்டியலில் தமிழ் தேர்வு செய்து தமிழில் படிக்கவும்.',
            'முக்கிய செய்திகளைப் பின்னர் படிக்க "Saved" இல் சேமிக்கவும்.'
          ],
          example: 'விவசாயி "Govt Schemes" தேர்வு செய்து சோலார் பம்ப் செய்தியை தமிழில் படித்து சேமிக்கிறார்.',
          importantNotes: [
            'வேளாண் செய்திகளைப் படிக்க உள்நுழைவு தேவையில்லை.',
            'Saved செய்திகள் தற்போதைய உலாவியில் சேமிக்கப்படும்.'
          ],
          caption: 'வேளாண் செய்திகள் பக்கம்: தேடல், வகை வடிகட்டிகள் மற்றும் மானிய இணைப்பு.'
        },
        'government-subsidies': {
          title: 'அரசு மானியங்கள் & திட்டங்கள்',
          summary: 'மத்திய மற்றும் மாநிலத் திட்டங்களைத் தேடி, தகுதி மற்றும் அரசு போர்ட்டல் இணைப்பைப் பெறுங்கள்.',
          keywords: 'மானியம் திட்டம் pm-kisan டிராக்டர் சோலார் பாசனம் தகுதி ஆவணம்',
          whatItDoes: '18+ மத்திய மற்றும் மாநில வேளாண் மானியத் திட்டங்கள், அதிகாரப்பூர்வ போர்ட்டல் நிலை, வடிகட்டிகள் மற்றும் Subsidies & Schemes Assistant தருகிறது.',
          whereToFind: '"Agri-News" திறந்து மேலே "Subsidies for Farmers" அழுத்தவும் அல்லது நேராக subsidies.html திறக்கவும்.',
          steps: [
            '"Subsidies for Farmers" (subsidies.html) திறக்கவும்.',
            'PM-KISAN, சோலார் போன்ற சொற்களால் தேடவும் அல்லது நிலை, மாநிலம், வகை மூலம் வடிகட்டவும்.',
            'ஒவ்வொரு திட்ட அட்டையிலும் உள்ள அதிகாரப்பூர்வ அரசு போர்ட்டல் இணைப்பைத் திறந்து விண்ணப்பிக்கவும்.',
            '"Subsidies & Schemes Assistant" இல் "Am I eligible?", "Benefits & Subsidy", "Documents Needed" எனக் கேளுங்கள்.'
          ],
          example: 'விவசாயி Tamil Nadu மற்றும் "Irrigation Subsidies" தேர்வு செய்து தேவையான ஆவணங்களை உதவியாளரிடம் கேட்கிறார்.',
          importantNotes: [
            'கிருஷி வாணி கட்டணம் எதுவும் வசூலிக்காது; அதிகாரப்பூர்வ அரசு போர்ட்டலில் மட்டுமே விண்ணப்பிக்கவும்.',
            'திட்டங்களைப் பார்க்க உள்நுழைவு தேவையில்லை; எச்சரிக்கைகளுக்கு உள்நுழைவு தேவை.'
          ],
          caption: 'விவசாயி மானியங்கள் பக்கம்: வடிகட்டிகள், போர்ட்டல் நிலை மற்றும் திட்ட உதவியாளர்.'
        },
        'marketplace': {
          title: 'சந்தை (வாங்குதல் & விற்றல்)',
          summary: 'விவசாயி விற்பனைப் பதிவுகளையும் வாங்குபவர் தேவைகளையும் பார்க்கவும் அல்லது உங்கள் விளைபொருளைப் பதிவிடவும்.',
          keywords: 'சந்தை விற்பனை வாங்கல் பதிவு பட்டியல் விளைபொருள்',
          whatItDoes: 'விவசாயிகளை வாங்குபவர்கள் மற்றும் FPOக்களுடன் நேரடியாக இணைக்கிறது; விற்பனை சலுகைகள், வாங்குபவர் தேவைகள் மற்றும் உங்கள் பதிவுகளை நிர்வகிக்க உதவுகிறது.',
          whereToFind: 'மேல் பட்டி, மொபைல் பட்டி அல்லது அடிக்குறிப்பில் "Marketplace" (marketplace.html) திறக்கவும்.',
          steps: [
            'marketplace.html இல் "Farmer Sell Offers" அல்லது "Buyer Requirements" தாவலைத் தேர்வு செய்யவும்.',
            'மாநிலம், மாவட்டம், பயிர், விலை அல்லது அளவு வடிகட்டிகளுடன் "Apply" அழுத்தவும்.',
            'முழு விவரங்களைப் பார்க்க எந்த அட்டையையும் கிளிக் செய்யவும்.',
            'விளைபொருளை விற்க உள்நுழைந்து, "+ Post Listing" அழுத்தி விவரங்களைச் சமர்ப்பிக்கவும்.',
            'உங்கள் பதிவுகளை மாற்ற அல்லது நீக்க "My Listings" தாவலைப் பயன்படுத்தவும்.'
          ],
          example: '25 குவிண்டால் வெங்காயம் அறுவடை செய்த விவசாயி உள்நுழைந்து "+ Post Listing" இல் ₹1,850/குவிண்டால் எனப் பதிவிடுகிறார்.',
          importantNotes: [
            'பதிவுகளைப் பார்க்க உள்நுழைவு தேவையில்லை; "+ Post Listing" மற்றும் "My Listings" க்கு உள்நுழைவு தேவை.',
            'பரிவர்த்தனைக்கு முன் வாங்குபவர்/விற்பவர் விவரங்களைச் சரிபார்க்கவும்.'
          ],
          caption: 'Marketplace பக்கம்: Farmer Sell Offers, Buyer Requirements மற்றும் அருகிலுள்ள சந்தைகள்.'
        },
        'farm-accounts': {
          title: 'பண்ணைக் கணக்குப் புத்தகம் (Farm Accounts)',
          summary: 'அறுவடை, மீதமுள்ள இருப்பு, விற்பனை, நிலுவைத் தொகை, செலவுகள் மற்றும் ரொக்க இருப்பை பதிவு செய்யுங்கள்.',
          keywords: 'பண்ணை கணக்கு அறுவடை இருப்பு விற்பனை செலவு நிலுவை ரொக்கம்',
          whatItDoes: '6 நேரடி எண்ணிக்கை அட்டைகள் (Harvested, Stock Left, Sales Amount, Money Pending, Paid Expenses, Cash Balance) மற்றும் 7 எளிய தாவல்களுடன் கணக்குப் புத்தகம் தருகிறது.',
          whereToFind: 'உள்நுழைந்து மேல் பட்டி / மொபைல் பட்டியில் "Farm Accounts" அல்லது டாஷ்போர்டில் "Open Farm Accounts" (farm-accounts.html) அழுத்தவும்.',
          steps: [
            'உள்நுழைந்த நிலையில் "Farm Accounts" (farm-accounts.html) திறக்கவும்.',
            '"Add Harvest" இல் பயிர், பருவம், தேதி மற்றும் அளவு (kg/quintal/tonne) பதிவு செய்யவும்.',
            'பயிரை விற்கும்போது "Add Sale" சேர்க்கவும்—Stock Left தானாகக் குறையும்.',
            'வாங்குபவர் பணம் செலுத்தும்போது "Add Payment" பதிவு செய்தால் Cash Balance மற்றும் Money Pending புதுப்பிக்கப்படும்.',
            'விதை, உரம், கூலிக்கு "Add Expense", வீட்டு பயன்பாடு/இழப்புக்கு "Own Use / Loss" மற்றும் முழு விவரத்திற்கு "Summary" / "Records" பார்க்கவும்.'
          ],
          example: 'சுரேஷ் 10 குவிண்டால் (1,000 kg) நெல் சேர்த்து, 6 குவிண்டால் ₹14,400க்கு விற்று, ₹10,000 வரவு மற்றும் ₹2,500 உரச் செலவு எழுதினால் Cash Balance ₹7,500, Stock Left 400 kg காட்டும்.',
          importantNotes: [
            'உள்நுழைவு தேவை; ஒவ்வொரு விவசாயியின் கணக்கும் தனிப்பட்டதாக பாதுகாக்கப்படுகிறது.',
            'விற்கப்படாத பயிரும் ஊதியமற்ற குடும்ப உழைப்பும் ரொக்க இருப்பில் சேர்க்கப்படாது.'
          ],
          caption: 'பண்ணைக் கணக்குப் புத்தகம்: 6 சுருக்க அட்டைகள் மற்றும் 7 பதிவு தாவல்கள்.'
        },
        'profile-language': {
          title: 'சுயவிவரம் & மொழி அமைப்புகள்',
          summary: 'பெயர், புகைப்படம், கைபேசி எண், கடவுச்சொல், இரவு/பகல் தீம் மற்றும் மொழியை மாற்றவும்.',
          keywords: 'சுயவிவரம் மொழி அமைப்பு தீம் கடவுச்சொல் புகைப்படம் வெளியேறு',
          whatItDoes: '6 மொழிகளில் மாற்றவும், Dark/Light/System தீம் தேர்ந்தெடுக்கவும், சுயவிவரம்/புகைப்படம் மற்றும் கடவுச்சொல்லைப் பாதுகாப்பாக மாற்றவும் உதவுகிறது.',
          whereToFind: 'விவசாயி பக்கங்களின் மேல் வலதுபுறம்: மொழிப் பட்டியல் (#langSelect) மற்றும் சுயவிவர பொத்தான் (#profileDropdownBtn).',
          steps: [
            'மேல் வலதுபுறம் உள்ள மொழிப் பட்டியலில் எப்போதும் தமிழ், English, हिन्दी, ಕನ್ನಡ, తెలుగు அல்லது മലയാളം தேர்வு செய்யவும்.',
            'கணக்கு அமைப்புகளுக்கு (உள்நுழைவு தேவை) மேல் வலதுபுறம் உள்ள உங்கள் பெயரை அழுத்தவும்.',
            'பெயர், கைபேசி எண் அல்லது புகைப்படம் ("Change Photo") மாற்ற "My Profile" திறக்கவும்.',
            '"Appearance" அருகே Dark, Light அல்லது System ஐகானை அழுத்தவும்.',
            '"Settings" / "Change Password" மூலம் கடவுச்சொல்லை மாற்றவும் அல்லது பொது போனில் "Logout" செய்யவும்.'
          ],
          example: 'உள்நுழைந்த நிலையில் தமிழ் தேர்வு செய்தால் உடனே அனைத்து மெனுக்களும் தமிழாகி, புதிய அறிவிப்புகளும் தமிழில் வரும்.',
          importantNotes: [
            'சுயவிவர மாற்றம், புகைப்படம் மற்றும் கடவுச்சொல் மாற்றத்திற்கு உள்நுழைவு தேவை.',
            'கடவுச்சொல் மாற்றினால் அல்லது Logout செய்தால் பழைய அமர்வுகள் உடனே முடிவுக்கு வரும்.'
          ],
          caption: 'டாஷ்போர்டு தலைப்பு: மொழித் தேர்வு மற்றும் சுயவிவர மெனு.'
        },
        'pwa-install': {
          title: 'மொபைல் செயலியாக (PWA) நிறுவுதல்',
          summary: 'விரைவாகத் திறக்கவும் ஆஃப்லைன் வசதிக்கும் போன் முகப்புத் திரையில் சேர்க்கவும்.',
          keywords: 'நிறுவு செயலி மொபைல் pwa முகப்பு திரை ஆஃப்லைன்',
          whatItDoes: 'பெரிய ஆப் ஸ்டோர் பதிவிறக்கம் இன்றி உலாவியிலிருந்தே கிருஷி வாணியை முகப்புத் திரையில் சேர்த்து, பார்த்த பொதுப் பக்கங்களை ஆஃப்லைனில் சேமிக்கிறது.',
          whereToFind: 'தலைப்பு, சுயவிவர மெனு, மொபைல் மெனு அல்லது அடிக்குறிப்பில் உள்ள "Install App" பொத்தான்.',
          steps: [
            'Android Chrome/Edge அல்லது iPhone Safari இல் கிருஷி வாணியைத் திறக்கவும்.',
            'மேல் பட்டி, மொபைல் மெனு அல்லது அடிக்குறிப்பில் "Install App" அழுத்தவும்.',
            'Android Chrome இல் "Install" என்பதை உறுதிப்படுத்தவும் (அல்லது ⋮ → "Install app").',
            'iPhone Safari இல் Share பொத்தானை அழுத்தி "Add to Home Screen" தேர்வு செய்யவும்.',
            'முகப்புத் திரையில் உள்ள கிருஷி வாணி ஐகானால் திறக்கவும்—சிக்னல் குறைவாக இருந்தாலும் பார்த்த சந்தை/செய்தி/உதவி பக்கங்கள் திறக்கும்.'
          ],
          example: 'மொபைல் மெனுவில் "Install App" அழுத்தியதும் விவசாயியின் போன் முகப்புத் திரையில் கிருஷி வாணி ஐகான் சேரும்.',
          importantNotes: [
            'தனிப்பட்ட பக்கங்களுக்கு ஒரு முறையாவது உள்நுழைய வேண்டும்; Logout செய்தபின் ஆஃப்லைன் கேஷ் தனிப்பட்ட தரவை நீக்கிவிடும்.',
            'இணையம் இல்லாதபோது பாதுகாப்பான ஆஃப்லைன் திரை தோன்றி இணையம் வந்தவுடன் தானாகப் புதுப்பிக்கப்படும்.'
          ],
          caption: 'மொபைல் மெனு: Install App, My Profile, Notifications மற்றும் வழிசெலுத்தல் இணைப்புகள்.'
        }
      }
    },

    ml: {
      ui: {
        badge: 'സഹായ കേന്ദ്രം • കൃഷി വാണി ഉപയോഗ ഗൈഡ്',
        heroTitle: 'കൃഷി വാണി (KRISHI VAANI) കർഷക സഹായ കേന്ദ്രം',
        heroSubtitle: 'രജിസ്ട്രേഷനും ദിവസേനയുള്ള മണ്ഡി നിരക്കുകളും മുതൽ കാലാവസ്ഥ, വിള മുന്നറിയിപ്പുകൾ, സർക്കാർ സബ്സിഡികൾ, ഫാം അക്കൗണ്ട്സ് വരെ ലളിതമായ ഘട്ടം ഘട്ടമായുള്ള നിർദ്ദേശങ്ങൾ.',
        searchPlaceholder: 'സഹായ വിഷയങ്ങൾ തിരയുക (ഉദാ: മണ്ഡി, കാലാവസ്ഥ, പാസ്‌വേഡ്, സബ്സിഡി, ഇൻസ്റ്റാൾ)...',
        clearSearch: 'മായ്ക്കുക',
        topicsHeading: 'എല്ലാ 13 സഹായ വിഷയങ്ങളും',
        mobileTopicsBtn: 'വിഷയങ്ങൾ',
        gettingStartedEyebrow: 'പുതിയ കർഷകർക്കായി',
        gettingStartedTitle: '3 ലളിത ഘട്ടങ്ങളിൽ തുടങ്ങുക',
        gettingStartedDesc: 'കൃഷി വാണി ആദ്യമായി ഉപയോഗിക്കുകയാണോ? നിങ്ങളുടെ ഭാഷയിൽ പ്രാദേശിക കൃഷി വിവരങ്ങൾ ലഭിക്കാൻ ഈ മൂന്ന് ഘട്ടങ്ങൾ പാലിക്കുക.',
        gettingStartedCta1: 'സൗജന്യ അക്കൗണ്ട് തുടങ്ങുക',
        gettingStartedCta2: 'മണ്ഡി വിലകൾ കാണുക',
        whatItDoesLabel: 'ഈ സൗകര്യം എന്താണ് ചെയ്യുന്നത്',
        whereToFindLabel: 'ഇത് എവിടെ ലഭിക്കും',
        stepsLabel: 'ഘട്ടം ഘട്ടമായുള്ള നിർദ്ദേശങ്ങൾ',
        exampleLabel: 'ഉദാഹരണം',
        importantLabel: 'പ്രധാന കാര്യങ്ങൾ',
        openFeatureLabel: 'പേജ് തുറക്കുക',
        loginRequiredTag: 'ലോഗിൻ ആവശ്യമാണ്',
        publicTag: 'ലോഗിൻ ഇല്ലാതെ ലഭ്യം',
        mixedTag: 'കാണാൻ സൗജന്യം / സേവ് ചെയ്യാൻ ലോഗിൻ',
        prevTopicLabel: 'മുൻപത്തെ വിഷയം',
        nextTopicLabel: 'അടുത്ത വിഷയം',
        backToTopLabel: 'വിഷയങ്ങൾ',
        backHomeLabel: 'ഹോം പേജിലേക്ക് മടങ്ങുക',
        backDashLabel: 'ഡാഷ്‌ബോർഡിലേക്ക് മടങ്ങുക',
        noResultsTitle: 'പൊരുത്തപ്പെടുന്ന വിഷയങ്ങൾ കണ്ടെത്തിയില്ല',
        noResultsDesc: 'കാലാവസ്ഥ, മണ്ഡി, അലേർട്ട്, സബ്സിഡി, കണക്ക്, പാസ്‌വേഡ് പോലുള്ള ലളിതമായ വാക്കുകൾ തിരയുക.',
        showingCount: '{total} ൽ {shown} വിഷയങ്ങൾ'
      },
      gettingStartedSteps: [
        { title: 'നിങ്ങളുടെ ഭാഷ തിരഞ്ഞെടുക്കുക', desc: 'മുകളിലുള്ള ഭാഷാ മെനുവിൽ നിന്ന് മലയാളം, English, हिन्दी, ಕನ್ನಡ, తెలుగు അല്ലെങ്കിൽ தமிழ் തിരഞ്ഞെടുക്കുക.' },
        { title: 'അക്കൗണ്ട് തുടങ്ങി സ്ഥലം നൽകുക', desc: '"Get Started" അമർത്തി 10 അക്ക ഫോൺ നമ്പർ നൽകുക, തിരയലിലൂടെ സംസ്ഥാനം തിരഞ്ഞെടുത്ത് GPS അമർത്തുക.' },
        { title: 'എല്ലാ രാവിലെയും കാർഷിക വിവരങ്ങൾ കാണുക', desc: 'ഡാഷ്‌ബോർഡ് തുറന്ന് കാലാവസ്ഥ, ഇന്നത്തെ കാർഷിക നില, അടുത്തുള്ള മണ്ഡി നിരക്കുകൾ, വിള മുന്നറിയിപ്പുകൾ എന്നിവ പരിശോധിക്കുക.' }
      ],
      topics: {
        'registration-login': {
          title: 'രജിസ്ട്രേഷനും ലോഗിനും',
          summary: 'ഒരു മിനിറ്റിനുള്ളിൽ സൗജന്യ കർഷക അക്കൗണ്ട് നിർമ്മിച്ച് സുരക്ഷിതമായി ലോഗിൻ ചെയ്യുക.',
          keywords: 'രജിസ്ട്രേഷൻ ലോഗിൻ പാസ്‌വേഡ് ഫോൺ സംസ്ഥാനം gps അക്കൗണ്ട്',
          whatItDoes: 'നിങ്ങളുടെ ഗ്രാമം, വിളകൾ, ഭാഷാ മുൻഗണന, ഇഷ്‌ടാനുസൃത കാലാവസ്ഥാ മുന്നറിയിപ്പുകൾ, ഫാം അക്കൗണ്ട്സ് എന്നിവ സുരക്ഷിതമായി സൂക്ഷിക്കുന്നു.',
          whereToFind: 'ഹോം പേജിൽ പുതിയ അക്കൗണ്ടിനായി "Get Started" (register.html) അല്ലെങ്കിൽ ലോഗിൻ ചെയ്യാൻ "Login" (login.html) അമർത്തുക.',
          steps: [
            'ഹോം പേജിൽ "Get Started" അമർത്തുക.',
            'നിങ്ങളുടെ മുഴുവൻ പേരും 10 അക്ക മൊബൈൽ നമ്പറും (+91 സഹിതമോ അല്ലാതെയോ) നൽകുക.',
            'കുറഞ്ഞത് 8 അക്ഷരങ്ങളുള്ള പാസ്‌വേഡ് നൽകുക (കണ്ണ് ഐക്കണിലൂടെ പരിശോധിക്കാം).',
            'State ബോക്സ് തുറന്ന് "Search state or union territory..." ൽ സംസ്ഥാനത്തിന്റെ പേര് ടൈപ്പ് ചെയ്ത് (എല്ലാ 28 സംസ്ഥാനങ്ങളും 8 കേന്ദ്രഭരണ പ്രദേശങ്ങളും അക്ഷരമാലാക്രമത്തിൽ ഉണ്ട്) തിരഞ്ഞെടുക്കുക.',
            'ജില്ല / നഗരം / ഗ്രാമം നൽകുക അല്ലെങ്കിൽ "GPS" അമർത്തി "Sign Up" ക്ലിക്ക് ചെയ്യുക.',
            'അടുത്ത തവണ "Login" പേജിൽ ഫോൺ നമ്പറും പാസ്‌വേഡും നൽകി പ്രവേശിക്കുക.'
          ],
          example: 'രമേശ് സംസ്ഥാന തിരയലിൽ "Ker" എന്ന് ടൈപ്പ് ചെയ്ത് "Kerala" തിരഞ്ഞെടുത്ത് GPS അമർത്തി ഉടൻ ഡാഷ്‌ബോർഡിൽ എത്തുന്നു.',
          importantNotes: [
            'കൃഷി വാണി ഫോൺ നമ്പർ + പാസ്‌വേഡ് ലോഗിൻ ഉപയോഗിക്കുന്നു (SMS OTP കാത്തിരിപ്പില്ല).',
            'പാസ്‌വേഡ് മറന്നാൽ Login പേജിലെ "Need help with your password?" കാണുക.'
          ],
          caption: '36 സംസ്ഥാനങ്ങളും കേന്ദ്രഭരണ പ്രദേശങ്ങളും തിരയാവുന്ന രജിസ്ട്രേഷൻ പേജ്.'
        },
        'farmer-dashboard': {
          title: 'കർഷക ഡാഷ്‌ബോർഡും നാവിഗേഷനും',
          summary: 'ഇന്നത്തെ കാലാവസ്ഥ, വിള ഉപദേശം, സേവ് ചെയ്ത വിളകൾ, പ്രധാന ലിങ്കുകൾ എന്നിവ ഒരിടത്ത്.',
          keywords: 'ഡാഷ്‌ബോർഡ് നാവിഗേഷൻ കാർഡ് വിളകൾ മണ്ഡി ഫാം അക്കൗണ്ട്സ്',
          whatItDoes: 'ഇപ്പോഴത്തെ കാലാവസ്ഥ, ഇന്നത്തെ കാർഷിക നില, സീസണൽ വിള ശുപാർശകൾ, AI വിള ഉപദേശകൻ, എന്റെ വിളകൾ, അടുത്തുള്ള വിപണികൾ എന്നിവ ഒറ്റ സ്ക്രീനിൽ നൽകുന്നു.',
          whereToFind: 'ലോഗിൻ ചെയ്ത ഉടൻ തുറക്കും (dashboard.html), അല്ലെങ്കിൽ മുകളിലോ താഴെയോ ഉള്ള മെനുവിൽ "Dashboard" അമർത്തുക.',
          steps: [
            'മുകളിൽ നിങ്ങളുടെ ഗ്രാമം/ജില്ല ശരിയാണോ എന്ന് പരിശോധിക്കുക.',
            '"Today’s Agricultural Status" ന് കീഴിലുള്ള 3 കാർഡുകൾ (വിള ആരോഗ്യം, മഴ സാധ്യത, ശുപാർശ ചെയ്ത നടപടി) വായിക്കുക.',
            'ശബ്ദത്തിൽ കേൾക്കാൻ "Listen Brief" അമർത്തുക.',
            'താഴെ "Seasonal Crop Recommendations", "My Saved Crops (+ Add Crop)", "Open Farm Accounts" എന്നിവ ഉപയോഗിക്കുക.',
            'മുകളിലോ താഴെയോ ഉള്ള മെനു (Dashboard, Marketplace, Crop Alerts, Agri-News, Farm Accounts, Help) വഴി പേജുകൾ മാറുക.'
          ],
          example: 'രമേശ് രാവിലെ ഡാഷ്‌ബോർഡ് തുറന്ന് "Listen Brief" കേട്ട് "+ Add Crop" വഴി 2 ഏക്കർ തക്കാളി രേഖപ്പെടുത്തുന്നു.',
          importantNotes: [
            'ഡാഷ്‌ബോർഡ് തുറക്കാൻ ലോഗിൻ ആവശ്യമാണ്.',
            'എല്ലാ ഉപകരണങ്ങളിലും വിളകൾ കാണാൻ "My Saved Crops" ൽ സേവ് ചെയ്യുക.'
          ],
          caption: 'കർഷക ഡാഷ്‌ബോർഡ്: കാർഷിക നിർദ്ദേശം, ഫാം അക്കൗണ്ട്സ്, എന്റെ വിളകൾ, സമീപ വിപണികൾ.'
        },
        'weather': {
          title: 'കാലാവസ്ഥാ വിവരവും സ്പ്രേ സമയവും',
          summary: 'താപനില, ഈർപ്പം, കാറ്റ്, മഴ പ്രവചനം, സുരക്ഷിത സ്പ്രേ സമയം എന്നിവ പരിശോധിക്കുക.',
          keywords: 'കാലാവസ്ഥ മഴ താപനില ഈർപ്പം കാറ്റ് സ്പ്രേ മാപ്പ് gps',
          whatItDoes: 'നിങ്ങളുടെ GPS സ്ഥലത്തെ തത്സമയ കാലാവസ്ഥ, 24–48 മണിക്കൂർ മഴ കണക്ക്, "Best Spray Slot" / "Rain Peak" അടയാളങ്ങൾ, ഗ്രാമം തിരയൽ മാപ്പ് എന്നിവ നൽകുന്നു.',
          whereToFind: 'ലോഗിൻ ചെയ്ത ശേഷം ഡാഷ്‌ബോർഡിന്റെ മുകളിലും Crop Alerts (crop-alerts.html) കാലാവസ്ഥാ സംഗ്രഹത്തിലും.',
          steps: [
            'ഡാഷ്‌ബോർഡ് തുറക്കുക.',
            'പുതിയ കൃഷിയിടത്തിനോ കൃത്യമായ GPS നോ വേണ്ടി "Refresh Location" അമർത്തുക.',
            '5 അളവുകൾ (Humidity, Wind, Pressure, Visibility, Feels Like) പരിശോധിക്കുക.',
            'കീടനാശിനി തളിക്കുന്നതിന് മുമ്പ് Spray Window ഉം 24-Hour Weather Forecast ലെ "Best Spray Slot" ഉം കാണുക.',
            'ചെറിയ സ്ക്രീനിൽ സ്ഥലം ലാഭിക്കാൻ "Hide Map" അമർത്താം.'
          ],
          example: 'മരുന്ന് തളിക്കുന്നതിന് മുമ്പ് കാറ്റ് 3.2 m/s ഉം മഴ 0% ഉം ആണെന്ന് ഉറപ്പാക്കി കർഷകൻ വൈകുന്നേരം സുരക്ഷിതമായി തളിക്കുന്നു.',
          importantNotes: [
            '"Refresh Location" പ്രവർത്തിക്കാൻ ബ്രൗസറിൽ Location/GPS അനുമതി നൽകുക.',
            'GPS ലഭിച്ചില്ലെങ്കിൽ പ്രൊഫൈലിൽ കോർഡിനേറ്റുകൾ അപ്‌ഡേറ്റ് ചെയ്യാം.'
          ],
          caption: 'ഡാഷ്‌ബോർഡ് കാലാവസ്ഥാ കാർഡ്: 5 അളവുകൾ, ഇന്നത്തെ കാർഷിക നില, സ്പ്രേ സമയം.'
        },
        'mandi-prices': {
          title: 'മണ്ഡി വിലകളും വിപണി താരതമ്യവും',
          summary: 'ദിവസേനയുള്ള APMC മണ്ഡി നിരക്കുകൾ, വില പ്രവണത, സമീപ മണ്ഡികൾ എന്നിവ തിരയുക.',
          keywords: 'മണ്ഡി വില വിപണി apmc തക്കാളി ഉള്ളി നെല്ല് പ്രവണത മാപ്പ്',
          whatItDoes: 'ഇന്ത്യയിലെ APMC വിപണികളുടെ ദിവസേനയുള്ള മോഡൽ/കുറഞ്ഞ/കൂടിയ വിലകൾ, "Price Trends" ചാർട്ടുകൾ, സമീപ വിപണികളുടെ മാപ്പ് എന്നിവ കാണിക്കുന്നു.',
          whereToFind: 'മുകളിലെ മെനു, മൊബൈൽ ബാർ അല്ലെങ്കിൽ ഫുട്ടറിൽ "Marketplace" (marketplace.html) തുറക്കുക.',
          steps: [
            '"Marketplace" തുറക്കുക; ആദ്യം "Market Prices" ടാബ് സജീവമായിരിക്കും.',
            'Type ൽ "Market Prices (Govt)" തിരഞ്ഞെടുത്ത് സംസ്ഥാനം, ജില്ല, വിള (അല്ലെങ്കിൽ തക്കാളി/നെല്ല് ചിപ്പ്) നൽകി "Apply" അമർത്തുക.',
            'സംഗ്രഹ പട്ടികയും ₹/ക്വിന്റൽ നിരക്കുകളും താരതമ്യം ചെയ്യുക.',
            'കഴിഞ്ഞ ദിവസങ്ങളിലെ വില മാറ്റം കാണാൻ "Price Trends" ടാബ് അമർത്തുക.',
            'വില ലക്ഷ്യം എത്തുമ്പോൾ അറിയിപ്പ് ലഭിക്കാൻ "Price Alerts" (ലോഗിൻ ആവശ്യം) ഉപയോഗിക്കുക.'
          ],
          example: 'കർഷകൻ സംസ്ഥാനവും തക്കാളിയും തിരഞ്ഞെടുത്ത് "Apply" അമർത്തി സമീപ APMC മണ്ഡികളിലെ നിരക്കുകൾ താരതമ്യം ചെയ്യുന്നു.',
          importantNotes: [
            'മണ്ഡി വിലകളും Price Trends ഉം ലോഗിൻ ഇല്ലാതെ കാണാം; Price Alerts സേവ് ചെയ്യാൻ ലോഗിൻ ആവശ്യമാണ്.',
            'അവധി ദിവസങ്ങളിൽ ചില വിപണികൾ ശൂന്യമായിരിക്കാം; Reset അല്ലെങ്കിൽ "All Districts" അമർത്തുക.'
          ],
          caption: 'Marketplace പേജ്: മണ്ഡി സംഗ്രഹം, സംസ്ഥാന/ജില്ലാ ഫിൽട്ടറുകൾ, വിള ചിപ്പുകൾ.'
        },
        'crop-alerts': {
          title: 'വിള മുന്നറിയിപ്പുകളും AlertGuard ഉം',
          summary: 'വിള രോഗ സാധ്യത, 5 ദിവസത്തെ പ്രവചനം, സ്വന്തം അലേർട്ട് നിയമങ്ങൾ എന്നിവ സജ്ജമാക്കുക.',
          keywords: 'വിള മുന്നറിയിപ്പ് alertguard രോഗം കീടം സ്പ്രേ നിയമം താപനില മഴ',
          whatItDoes: 'Smart Crop Alert Engine (വിള അടിസ്ഥാനമാക്കിയുള്ള മുന്നറിയിപ്പ്, 48 മണിക്കൂർ സ്പ്രേ/നന ഉപദേശം, 5 ദിവസത്തെ ചാർട്ടുകൾ, ശബ്ദ വായന) ഉം AlertGuard ക്രമീകരണങ്ങളും നൽകുന്നു.',
          whereToFind: 'മുകളിലെ മെനുവിലോ മൊബൈൽ ബാറിലോ "Crop Alerts" (crop-alerts.html), അല്ലെങ്കിൽ ഫുട്ടറിൽ "Alert Guard" (alert-guard.html).',
          steps: [
            '"Crop Alerts" (crop-alerts.html) തുറക്കുക.',
            '"Smart Crop Alert Engine" ടാബിൽ നിങ്ങളുടെ വിള (നെല്ല്, ഗോതമ്പ്, തക്കാളി, പരുത്തി, മുളക്, റാഗി മുതലായവ) തിരഞ്ഞെടുക്കുക.',
            '48h Spray Window, Irrigation Advice വായിക്കുകയോ കേൾക്കാൻ "Listen Alerts" അമർത്തുകയോ ചെയ്യുക.',
            'താഴെ "5-Day Field Outlook" ഉം 4 കാലാവസ്ഥാ ചാർട്ടുകളും പരിശോധിക്കുക.',
            'സ്വന്തം അലേർട്ട് പരിധി നൽകാൻ "AlertGuard Settings" ടാബിൽ (ലോഗിൻ ആവശ്യം) വിളയുടെ പേര് നൽകി "Save & Check Current Weather" അമർത്തുക.'
          ],
          example: 'തക്കാളി കർഷകൻ ഉയർന്ന ഈർപ്പ മുന്നറിയിപ്പ് കണ്ട് AlertGuard ൽ 80% ഈർപ്പവും Heavy Rain Alerts ഉം സേവ് ചെയ്യുന്നു.',
          importantNotes: [
            'പൊതു വിള വിശകലനം ലോഗിൻ ഇല്ലാതെ കാണാം; സ്വന്തം AlertGuard നിയമങ്ങൾ സേവ് ചെയ്യാൻ ലോഗിൻ ആവശ്യമാണ്.',
            'പ്രധാന തീരുമാനങ്ങൾക്ക് മുമ്പ് പ്രാദേശിക കൃഷി ഓഫീസറുമായി ബന്ധപ്പെടുക.'
          ],
          caption: 'Smart Crop Alert Engine: വിള തിരഞ്ഞെടുപ്പ്, AlertGuard നില, കാലാവസ്ഥാ സംഗ്രഹം.'
        },
        'notifications': {
          title: 'നോട്ടിഫിക്കേഷനുകളും അലേർട്ട് ചരിത്രവും',
          summary: 'തത്സമയ അലേർട്ടുകൾ ഓണാക്കി നിങ്ങളുടെ ഭാഷയിൽ അറിയിപ്പുകൾ വായിക്കുക.',
          keywords: 'നോട്ടിഫിക്കേഷൻ മണി അലേർട്ട് പുഷ് ചരിത്രം ഭാഷ',
          whatItDoes: 'കാലാവസ്ഥ, വിള അപകടം, മണ്ഡി നിരക്ക്, സർക്കാർ പദ്ധതി അറിയിപ്പുകൾ നിങ്ങളുടെ സേവ് ചെയ്ത ഭാഷയിൽ ആപ്പിലും പുഷ് വഴിയും നൽകുന്നു.',
          whereToFind: 'ലോഗിൻ ചെയ്ത ശേഷം ഏത് പേജിലും മുകളിൽ വലതുവശത്തുള്ള മണി ഐക്കൺ (🔔) അമർത്തുക അല്ലെങ്കിൽ alert-guard.html തുറക്കുക.',
          steps: [
            'നിങ്ങളുടെ കൃഷി വാണി അക്കൗണ്ടിൽ ലോഗിൻ ചെയ്യുക.',
            'മുകളിൽ വലതുവശത്തുള്ള മണി ഐക്കൺ അമർത്തി "Alerts & Notifications" തുറക്കുക.',
            'പച്ച "Turn on alerts" ബട്ടൺ അമർത്തി ബ്രൗസർ അനുമതിയിൽ "Allow" തിരഞ്ഞെടുക്കുക.',
            '"All", "Weather", "Crops", "Market", "Schemes" ടാബുകൾ ഉപയോഗിച്ച് തരംതിരിക്കുക.',
            'എല്ലാം വായിച്ചതായി അടയാളപ്പെടുത്താൻ "Mark all read" അമർത്തുക.'
          ],
          example: 'ലോഗിൻ ചെയ്ത ശേഷം മലയാളം ഭാഷ തിരഞ്ഞെടുത്ത് "Turn on alerts" ഓണാക്കിയാൽ പുതിയ മഴ-വിള അറിയിപ്പുകൾ മലയാളത്തിൽ ലഭിക്കും.',
          importantNotes: [
            'വ്യക്തിഗത അറിയിപ്പുകൾക്കും ചരിത്രത്തിനും ലോഗിൻ ആവശ്യമാണ്.',
            'ലോഗിൻ ചെയ്ത ശേഷം ഭാഷ മാറ്റിയാൽ തുടർന്നു വരുന്ന പുതിയ അലേർട്ടുകൾ പുതിയ ഭാഷയിലായിരിക്കും.'
          ],
          caption: 'Alerts & Notifications ബോക്സ്: Turn on alerts ബട്ടണും വിഭാഗ ഫിൽട്ടറുകളും.'
        },
        'ai-chatbot': {
          title: 'AI ചാറ്റ്ബോട്ട് (Krishi AI & ഉപദേശകൻ)',
          summary: 'കൃഷി സംശയങ്ങൾ ടൈപ്പ് ചെയ്തോ സംസാരിച്ചോ ചോദിച്ച് ഉടൻ മറുപടി നേടുക.',
          keywords: 'ai ചാറ്റ്ബോട്ട് krishi ai ചോദ്യം കീടം വളം മണ്ണ് മൈക്ക് ശബ്ദം',
          whatItDoes: 'മുകളിലെ പച്ച "Krishi AI" ചാറ്റ്, ഡാഷ്‌ബോർഡിലെ "AI Crop Advisor", സബ്സിഡി പേജിലെ അസിസ്റ്റന്റ് എന്നിവയിലൂടെ കാർഷിക സഹായം നൽകുന്നു.',
          whereToFind: 'ലോഗിൻ ചെയ്ത ശേഷം മുകളിൽ വലതുവശത്തെ "Krishi AI" ബട്ടൺ, ഡാഷ്‌ബോർഡിലെ AI Crop Advisor അല്ലെങ്കിൽ subsidies.html അസിസ്റ്റന്റ്.',
          steps: [
            'ലോഗിൻ ചെയ്ത് മുകളിൽ വലതുവശത്തുള്ള പച്ച "Krishi AI" ബട്ടൺ അമർത്തുക.',
            '"Crop Pests", "Spray Today?", "Soil & Water" ബട്ടണുകൾ അമർത്തുക അല്ലെങ്കിൽ ചോദ്യം ടൈപ്പ് ചെയ്യുക.',
            'സംസാരിച്ച് ചോദിക്കാൻ മൈക്ക് ഐക്കൺ അമർത്തുക; മറുപടി കേൾക്കാൻ "Listen" അമർത്തുക.',
            'ഡാഷ്‌ബോർഡിൽ "AI Crop Advisor" ൽ വിളയുടെ പേര് നൽകി "Get Advice" അമർത്തി "Saved Farm Log" ൽ സൂക്ഷിക്കുക.'
          ],
          example: 'കർഷകൻ Krishi AI യിൽ "കനത്ത മഴയ്ക്ക് ശേഷം നെല്ലിന്റെ ഇലകൾ മഞ്ഞളിക്കുന്നു, എന്തുചെയ്യണം?" എന്ന് ചോദിച്ച് Listen വഴി കേൾക്കുന്നു.',
          importantNotes: [
            'Krishi AI ചാറ്റിനും Saved Farm Log നും ലോഗിൻ ആവശ്യമാണ്; സബ്സിഡി അസിസ്റ്റന്റ് ലോഗിൻ ഇല്ലാതെയും പ്രവർത്തിക്കും.',
            'ചാറ്റിൽ പാസ്‌വേഡ്, ആധാർ അല്ലെങ്കിൽ ബാങ്ക് വിവരങ്ങൾ നൽകരുത്.'
          ],
          caption: 'ഡാഷ്‌ബോർഡിൽ തുറന്ന Krishi AI ചാറ്റ്: പെട്ടെന്നുള്ള ചോദ്യങ്ങൾ, മൈക്ക്, Listen ബട്ടൺ.'
        },
        'agri-news': {
          title: 'കാർഷിക വാർത്തകൾ (Agri-News)',
          summary: 'ഇന്ത്യൻ കാർഷിക വാർത്തകളും കാലാവസ്ഥ-പദ്ധതി വിവരങ്ങളും നിങ്ങളുടെ ഭാഷയിൽ വായിക്കുക.',
          keywords: 'വാർത്തകൾ പദ്ധതികൾ കാലാവസ്ഥ സാങ്കേതികത saved',
          whatItDoes: 'രാജ്യത്തെ കാർഷിക വാർത്തകൾ 6 ഭാഷകളിലേക്ക് വിവർത്തനം ചെയ്ത്, തിരയൽ, വിഭാഗ ഫിൽട്ടറുകൾ, Saved ബുക്ക്മാർക്ക് എന്നിവയോടെ നൽകുന്നു.',
          whereToFind: 'മുകളിലെ മെനു, മൊബൈൽ ബാർ അല്ലെങ്കിൽ ഫുട്ടറിൽ "Agri-News" (news.html) തുറക്കുക.',
          steps: [
            '"Agri-News" (news.html) തുറക്കുക.',
            'സെർച്ച് ബോക്സിൽ മൺസൂൺ, MSP അല്ലെങ്കിൽ ജലസേചനം പോലുള്ള വാക്കുകൾ തിരയുക.',
            '"All News", "Crops & Market", "Weather", "Govt Schemes", "Agri-Tech", "Saved" വിഭാഗങ്ങൾ തിരഞ്ഞെടുക്കുക.',
            'മലയാളത്തിൽ വായിക്കാൻ മുകളിലെ ഭാഷാ മെനുവിൽ മലയാളം തിരഞ്ഞെടുക്കുക.',
            'പ്രധാന വാർത്തകൾ പിന്നീട് വായിക്കാൻ "Saved" ൽ ബുക്ക്മാർക്ക് ചെയ്യുക.'
          ],
          example: 'കർഷകൻ "Govt Schemes" തിരഞ്ഞെടുത്ത് സോളാർ പമ്പ് വാർത്ത മലയാളത്തിൽ വായിച്ച് Saved ൽ സൂക്ഷിക്കുന്നു.',
          importantNotes: [
            'കാർഷിക വാർത്തകൾ വായിക്കാൻ ലോഗിൻ ആവശ്യമില്ല.',
            'Saved വാർത്തകൾ നിലവിലെ ബ്രൗസറിൽ സൂക്ഷിക്കപ്പെടുന്നു.'
          ],
          caption: 'കാർഷിക വാർത്താ പേജ്: തിരയൽ, വിഭാഗ ഫിൽട്ടറുകൾ, സബ്സിഡി സ്വിച്ച് ബട്ടൺ.'
        },
        'government-subsidies': {
          title: 'സർക്കാർ സബ്സിഡികളും പദ്ധതികളും',
          summary: 'കേന്ദ്ര-സംസ്ഥാന പദ്ധതികൾ തിരയുക, യോഗ്യതയും ഔദ്യോഗിക പോർട്ടൽ ലിങ്കും നേടുക.',
          keywords: 'സബ്സിഡി പദ്ധതി pm-kisan ട്രാക്ടർ സോളാർ ജലസേചനം യോഗ്യത രേഖകൾ',
          whatItDoes: '18+ കേന്ദ്ര-സംസ്ഥാന കാർഷിക പദ്ധതികൾ, ഔദ്യോഗിക പോർട്ടൽ നില, ഫിൽട്ടറുകൾ, Subsidies & Schemes Assistant എന്നിവ നൽകുന്നു.',
          whereToFind: '"Agri-News" തുറന്ന് മുകളിലെ "Subsidies for Farmers" അമർത്തുക അല്ലെങ്കിൽ നേരിട്ട് subsidies.html തുറക്കുക.',
          steps: [
            '"Subsidies for Farmers" (subsidies.html) തുറക്കുക.',
            'PM-KISAN, സോളാർ പോലുള്ള വാക്കുകൾ തിരയുക അല്ലെങ്കിൽ തലം, സംസ്ഥാനം, നില, വിഭാഗം വഴി ഫിൽട്ടർ ചെയ്യുക.',
            'ഓരോ കാർഡിലുമുള്ള ഔദ്യോഗിക സർക്കാർ പോർട്ടൽ ലിങ്ക് വഴി നേരിട്ട് അപേക്ഷിക്കുക.',
            '"Subsidies & Schemes Assistant" ൽ "Am I eligible?", "Benefits & Subsidy", "Documents Needed" എന്നിവ ചോദിക്കുക.'
          ],
          example: 'കർഷകൻ സംസ്ഥാനം തിരഞ്ഞെടുത്ത് "Irrigation Subsidies" അമർത്തി ആവശ്യമായ രേഖകൾ അസിസ്റ്റന്റിനോട് ചോദിക്കുന്നു.',
          importantNotes: [
            'കൃഷി വാണി ഫീസൊന്നും വാങ്ങുന്നില്ല; ഔദ്യോഗിക സർക്കാർ പോർട്ടൽ വഴി മാത്രം അപേക്ഷിക്കുക.',
            'പദ്ധതികൾ കാണാൻ ലോഗിൻ വേണ്ട; അലേർട്ടുകൾക്ക് ലോഗിൻ ആവശ്യമാണ്.'
          ],
          caption: 'കർഷക സബ്സിഡി പേജ്: ഫിൽട്ടറുകൾ, പോർട്ടൽ നില, സ്കീം അസിസ്റ്റന്റ്.'
        },
        'marketplace': {
          title: 'മാർക്കറ്റ്പ്ലേസ് (വാങ്ങലും വിൽക്കലും)',
          summary: 'കർഷക വിൽപ്പന പരസ്യങ്ങളും വാങ്ങുന്നവരുടെ ആവശ്യങ്ങളും കാണുക അല്ലെങ്കിൽ നിങ്ങളുടെ വിള പോസ്റ്റ് ചെയ്യുക.',
          keywords: 'മാർക്കറ്റ്പ്ലേസ് വിൽപ്പന വാങ്ങൽ പോസ്റ്റ് ലിസ്റ്റിംഗ് വിള',
          whatItDoes: 'കർഷകരെ വാങ്ങുന്നവരുമായും FPO കളുമായും നേരിട്ട് ബന്ധിപ്പിക്കുന്നു; വിൽപ്പന പരസ്യങ്ങൾ, ആവശ്യങ്ങൾ, സ്വന്തം ലിസ്റ്റിംഗുകൾ എന്നിവ നൽകുന്നു.',
          whereToFind: 'മുകളിലെ മെനു, മൊബൈൽ ബാർ അല്ലെങ്കിൽ ഫുട്ടറിലെ "Marketplace" (marketplace.html).',
          steps: [
            'marketplace.html ൽ "Farmer Sell Offers" അല്ലെങ്കിൽ "Buyer Requirements" ടാബ് തിരഞ്ഞെടുക്കുക.',
            'സംസ്ഥാനം, ജില്ല, വിള, വില അല്ലെങ്കിൽ അളവ് ഫിൽട്ടറുകളോടെ "Apply" അമർത്തുക.',
            'വിശദാംശങ്ങൾ കാണാൻ ഏതെങ്കിലും കാർഡിൽ ക്ലിക്ക് ചെയ്യുക.',
            'നിങ്ങളുടെ വിള വിൽക്കാൻ ലോഗിൻ ചെയ്ത് "+ Post Listing" അമർത്തി വിവരങ്ങൾ നൽകുക.',
            'നിങ്ങളുടെ പരസ്യങ്ങൾ തിരുത്താനോ നീക്കം ചെയ്യാനോ "My Listings" ഉപയോഗിക്കുക.'
          ],
          example: '25 ക്വിന്റൽ ഉള്ളി വിളവെടുത്ത കർഷകൻ ലോഗിൻ ചെയ്ത് "+ Post Listing" ൽ ₹1,850/ക്വിന്റൽ വിലയ്ക്ക് പോസ്റ്റ് ചെയ്യുന്നു.',
          importantNotes: [
            'പരസ്യങ്ങൾ കാണാൻ ലോഗിൻ വേണ്ട; "+ Post Listing", "My Listings" എന്നിവയ്ക്ക് ലോഗിൻ ആവശ്യമാണ്.',
            'ഇടപാടിന് മുമ്പ് വാങ്ങുന്നയാളുടെ/വിൽക്കുന്നയാളുടെ വിവരങ്ങൾ സ്വയം ഉറപ്പുവരുത്തുക.'
          ],
          caption: 'Marketplace പേജ്: Farmer Sell Offers, Buyer Requirements, സമീപ വിപണികൾ.'
        },
        'farm-accounts': {
          title: 'ഫാം അക്കൗണ്ട്സ് കണക്കുപുസ്തകം',
          summary: 'വിളവെടുപ്പ്, ബാക്കി സ്റ്റോക്ക്, വിൽപ്പന, കിട്ടാനുള്ള പണം, ചെലവ്, പണമിരിപ്പ് എന്നിവ രേഖപ്പെടുത്തുക.',
          keywords: 'ഫാം അക്കൗണ്ട്സ് കണക്ക് വിളവെടുപ്പ് സ്റ്റോക്ക് വിൽപ്പന ചെലവ് പണം',
          whatItDoes: '6 ലൈവ് സംഗ്രഹ കാർഡുകളും (Harvested, Stock Left, Sales Amount, Money Pending, Paid Expenses, Cash Balance) 7 എളുപ്പ ടാബുകളുമുള്ള ഡിജിറ്റൽ ലെഡ്ജർ നൽകുന്നു.',
          whereToFind: 'ലോഗിൻ ചെയ്ത് മുകളിലെ ബാറിൽ "Farm Accounts" അല്ലെങ്കിൽ ഡാഷ്‌ബോർഡിൽ "Open Farm Accounts" (farm-accounts.html) അമർത്തുക.',
          steps: [
            'ലോഗിൻ ചെയ്ത ശേഷം "Farm Accounts" (farm-accounts.html) തുറക്കുക.',
            '"Add Harvest" ൽ വിള, സീസൺ (Kharif/Rabi/Summer/Zaid), തീയതി, അളവ് (kg/quintal/tonne) നൽകുക.',
            'വിള വിൽക്കുമ്പോൾ "Add Sale" രേഖപ്പെടുത്തുക—Stock Left സ്വയം കുറയും.',
            'പണം ലഭിക്കുമ്പോൾ "Add Payment" നൽകിയാൽ Cash Balance ഉം Money Pending ഉം ശരിയാകും.',
            'വിത്ത്, വളം, കൂലി എന്നിവയ്ക്ക് "Add Expense", വീട്ടാവശ്യം/നഷ്ടത്തിന് "Own Use / Loss", മുഴുവൻ കണക്കിന് "Summary" / "Records" എന്നിവ കാണുക.'
          ],
          example: 'സുരേഷ് 10 ക്വിന്റൽ (1,000 kg) നെല്ല് ചേർത്ത്, 6 ക്വിന്റൽ ₹14,400 ന് വിറ്റ്, ₹10,000 ലഭിച്ചതും ₹2,500 വളച്ചെലവും ചേർത്താൽ Cash Balance ₹7,500 ഉം Stock Left 400 kg ഉം കാണിക്കും.',
          importantNotes: [
            'ലോഗിൻ ആവശ്യമാണ്; ഓരോ കർഷകന്റെയും കണക്കുകൾ അവരുടെ അക്കൗണ്ടിൽ മാത്രം സ്വകാര്യമായിരിക്കും.',
            'വിൽക്കാത്ത വിളയും ശമ്പളമില്ലാത്ത കുടുംബാദ്ധ്വാനവും പണമിരിപ്പിൽ ഉൾപ്പെടുത്തില്ല.'
          ],
          caption: 'Farm Accounts കണക്കുപുസ്തകം: 6 സംഗ്രഹ കാർഡുകളും 7 രേഖപ്പെടുത്തൽ ടാബുകളും.'
        },
        'profile-language': {
          title: 'പ്രൊഫൈലും ഭാഷാ ക്രമീകരണങ്ങളും',
          summary: 'പേര്, ഫോട്ടോ, ഫോൺ നമ്പർ, പാസ്‌വേഡ്, ഡാർക്ക്/ലൈറ്റ് തീം, ഭാഷ എന്നിവ മാറ്റുക.',
          keywords: 'പ്രൊഫൈൽ ഭാഷ ക്രമീകരണം തീം പാസ്‌വേഡ് ഫോട്ടോ ലോഗൗട്ട്',
          whatItDoes: '6 ഭാഷകളിലേക്ക് മാറാനും, Dark/Light/System തീം തിരഞ്ഞെടുക്കാനും, പ്രൊഫൈൽ/ഫോട്ടോ പുതുക്കാനും, പാസ്‌വേഡ് മാറ്റാനും സഹായിക്കുന്നു.',
          whereToFind: 'കർഷക പേജുകളുടെ മുകളിൽ വലതുവശത്ത്: ഭാഷാ മെനു (#langSelect), പ്രൊഫൈൽ ബട്ടൺ (#profileDropdownBtn).',
          steps: [
            'മുകളിൽ വലതുവശത്തെ ഭാഷാ പട്ടികയിൽ നിന്ന് എപ്പോൾ വേണമെങ്കിലും മലയാളം, English, हिन्दी, ಕನ್ನಡ, తెలుగు അല്ലെങ്കിൽ தமிழ் തിരഞ്ഞെടുക്കുക.',
            'അക്കൗണ്ട് മാറ്റങ്ങൾക്കായി (ലോഗിൻ ആവശ്യം) മുകളിൽ വലതുവശത്തുള്ള നിങ്ങളുടെ പേര് അമർത്തുക.',
            'പേര്, മൊബൈൽ നമ്പർ അല്ലെങ്കിൽ ഫോട്ടോ ("Change Photo") മാറ്റാൻ "My Profile" തുറക്കുക.',
            '"Appearance" ന് അരികിൽ Dark, Light അല്ലെങ്കിൽ System ഐക്കൺ അമർത്തുക.',
            '"Settings" / "Change Password" വഴി പാസ്‌വേഡ് മാറ്റുകയോ പൊതു ഫോണുകളിൽ "Logout" ചെയ്യുകയോ ചെയ്യുക.'
          ],
          example: 'ലോഗിൻ ചെയ്ത ശേഷം മലയാളം തിരഞ്ഞെടുത്താൽ ഉടൻ മെനു മലയാളത്തിലാകുകയും തുടർന്നുള്ള അലേർട്ടുകൾ മലയാളത്തിൽ സേവ് ആകുകയും ചെയ്യും.',
          importantNotes: [
            'പ്രൊഫൈൽ തിരുത്തൽ, ഫോട്ടോ, പാസ്‌വേഡ് മാറ്റം എന്നിവയ്ക്ക് ലോഗിൻ ആവശ്യമാണ്.',
            'പാസ്‌വേഡ് മാറ്റുകയോ Logout ചെയ്യുകയോ ചെയ്താൽ പഴയ സെഷനുകൾ സുരക്ഷിതമായി അവസാനിക്കും.'
          ],
          caption: 'ഡാഷ്‌ബോർഡ് ഹെഡർ: ഭാഷാ തിരഞ്ഞെടുപ്പും പ്രൊഫൈൽ മെനുവും.'
        },
        'pwa-install': {
          title: 'മൊബൈൽ ആപ്പായി (PWA) ഇൻസ്റ്റാൾ ചെയ്യുക',
          summary: 'വേഗത്തിലുള്ള ഉപയോഗത്തിനും ഓഫ്‌ലൈൻ സഹായത്തിനുമായി ഫോൺ ഹോം സ്ക്രീനിലേക്ക് ചേർക്കുക.',
          keywords: 'ഇൻസ്റ്റാൾ ആപ്പ് മൊബൈൽ pwa ഹോം സ്ക്രീൻ ഓഫ്‌ലൈൻ',
          whatItDoes: 'വലിയ ആപ്പ് സ്റ്റോർ ഡൗൺലോഡ് ഇല്ലാതെ ബ്രൗസറിൽ നിന്നുതന്നെ കൃഷി വാണി ഹോം സ്ക്രീൻ ആപ്പായി ഇൻസ്റ്റാൾ ചെയ്യുകയും സന്ദർശിച്ച പൊതു പേജുകൾ ഓഫ്‌ലൈനിൽ സൂക്ഷിക്കുകയും ചെയ്യുന്നു.',
          whereToFind: 'ഹെഡർ, പ്രൊഫൈൽ മെനു, മൊബൈൽ ഡ്രോയർ അല്ലെങ്കിൽ ഫുട്ടറിലുള്ള "Install App" ബട്ടൺ.',
          steps: [
            'Android Chrome/Edge അല്ലെങ്കിൽ iPhone Safari ൽ കൃഷി വാണി തുറക്കുക.',
            'മുകൾ ബാർ, മൊബൈൽ മെനു അല്ലെങ്കിൽ ഫുട്ടറിലെ "Install App" അമർത്തുക.',
            'Android Chrome ൽ "Install" പോപ്പ്അപ്പ് സ്ഥിരീകരിക്കുക (അല്ലെങ്കിൽ ⋮ → "Install app").',
            'iPhone Safari ൽ Share ബട്ടൺ അമർത്തി "Add to Home Screen" തിരഞ്ഞെടുക്കുക.',
            'ഹോം സ്ക്രീനിലെ കൃഷി വാണി ഐക്കണിലൂടെ തുറക്കുക—സിഗ്നൽ കുറവുള്ളപ്പോൾ പോലും മുൻപ് കണ്ട വിപണി/വാർത്ത/സഹായ പേജുകൾ ലഭ്യമാകും.'
          ],
          example: 'മൊബൈൽ മെനുവിൽ "Install App" അമർത്തുമ്പോൾ കർഷകന്റെ ഫോൺ ഹോം സ്ക്രീനിൽ കൃഷി വാണി ഐക്കൺ എത്തുന്നു.',
          importantNotes: [
            'സ്വകാര്യ പേജുകൾക്ക് ഒരു തവണയെങ്കിലും ലോഗിൻ ചെയ്യണം; Logout ചെയ്ത ശേഷം ഓഫ്‌ലൈൻ കാഷ് സ്വകാര്യ വിവരങ്ങൾ നീക്കം ചെയ്യും.',
            'ഇന്റർനെറ്റ് നിലയ്ക്കുമ്പോൾ സുരക്ഷിത ഓഫ്‌ലൈൻ സ്ക്രീൻ തെളിയുകയും നെറ്റ് തിരികെ വരുമ്പോൾ പുതുക്കപ്പെടുകയും ചെയ്യും.'
          ],
          caption: 'മൊബൈൽ ഡ്രോയർ: Install App, My Profile, Notifications, മെനു ലിങ്കുകൾ.'
        }
      }
    }
  };

  window.KRISHI_HELP_DATA = {
    TOPICS_META,
    PACKS
  };
})(window);
