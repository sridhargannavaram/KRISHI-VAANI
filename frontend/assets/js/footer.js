/**
 * KRISHI VAANI — Reusable Professional Shared Footer Component (Task 33)
 * Defined once, injected cleanly into every page.
 * Uses exact application design tokens, zero hardcoded colours, and compact bottom-bar language control.
 */

(function () {
    'use strict';

    const ICONS = {
        globe: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg>',
        dashboard: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z"/></svg>',
        market: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 6h-2c0-2.76-2.24-5-5-5S7 3.24 7 6H5c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-7-3c1.66 0 3 1.34 3 3H9c0-1.66 1.34-3 3-3zm7 17H5V8h14v12z"/></svg>',
        news: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V6h16v12zM6 10h12v2H6zm0-3h12v2H6zm0 6h8v2H6z"/></svg>',
        cropAlerts: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>',
        alertGuard: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/></svg>',
        assistant: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z"/></svg>',
        install: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z"/></svg>',
        login: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>',
        phone: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>',
        whatsapp: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M16.75 13.96c.25.13.41.2.46.3.06.11.04.61-.21 1.18-.25.56-.93 1.11-1.63 1.13-.5.02-1.07-.15-2.58-.78-2.23-.93-3.7-3.17-3.82-3.32-.1-.14-.91-1.22-.91-2.33 0-1.11.58-1.65.78-1.88.2-.23.44-.29.58-.29.14 0 .29 0 .42.01.13.01.32-.05.5.39.19.44.64 1.58.7 1.7.06.12.1.26.02.42-.07.16-.11.26-.23.4-.11.14-.24.31-.34.42-.11.11-.23.23-.1.45.13.22.58.96 1.25 1.56.86.77 1.59 1.01 1.81 1.12.22.11.35.1.48-.05.13-.15.56-.65.71-.88.15-.22.3-.19.5-.11l1.58.78zM12 2a9.96 9.96 0 0 0-8.52 15.17L2 22l4.98-1.42A9.98 9.98 0 1 0 12 2z"/></svg>',
        email: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>',
        address: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>',
        info: '<svg class="kv-footer-info-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>',
        feedback: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 9h-2V5h2v6zm0 4h-2v-2h2v2z"/></svg>',
        help: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z"/></svg>'
    };

    const FOOTER_I18N = {
        en: {
            langSectionLabel: "Language",
            tagline: "Weather, mandi prices and crop advisory for farmers.",
            exploreHeading: "Explore",
            exploreNavAria: "Explore Krishi Vaani",
            supportHeading: "Support",
            supportNavAria: "Support and Services",
            linkDashboard: "Dashboard",
            linkMarket: "Mandi Prices",
            linkNews: "Agri News",
            linkCropAlerts: "Crop Alerts",
            linkAlertGuard: "Alert Guard",
            askAssistant: "Ask Krishi Assistant",
            installApp: "Install App",
            helpCentre: "Help Centre / How to Use",
            farmerLogin: "Farmer Sign In",
            pilotFeedback: "Farmer Pilot Feedback",
            linkPrivacy: "Privacy Policy",
            linkTerms: "Terms of Service",
            supportPhoneLabel: "Phone",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "Email",
            supportAddressLabel: "Office",
            dataSourcesLabel: "Data sources:",
            disclaimerText: "Advisory for informational purposes only. Consult local agriculture department officers for critical farming decisions.",
            versionLabel: "KRISHI VAANI v1.11"
        },
        hi: {
            langSectionLabel: "भाषा",
            tagline: "किसानों के लिए मौसम, मंडी भाव और फसल सलाह।",
            exploreHeading: "एक्सप्लोर",
            exploreNavAria: "कृषि वाणी एक्सप्लोर करें",
            supportHeading: "सहायता",
            supportNavAria: "सहायता एवं सेवाएं",
            linkDashboard: "डैशबोर्ड",
            linkMarket: "मंडी भाव",
            linkNews: "कृषि समाचार",
            linkCropAlerts: "फसल अलर्ट",
            linkAlertGuard: "अलर्ट गार्ड",
            askAssistant: "कृषि सहायक से पूछें",
            installApp: "ऐप इंस्टॉल करें",
            helpCentre: "सहायता केंद्र (उपयोग गाइड)",
            farmerLogin: "किसान लॉगिन",
            pilotFeedback: "किसान पायलट फ़ीडबैक",
            linkPrivacy: "गोपनीयता नीति",
            linkTerms: "सेवा की शर्तें",
            supportPhoneLabel: "फ़ोन",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ईमेल",
            supportAddressLabel: "कार्यालय",
            dataSourcesLabel: "डेटा स्रोत:",
            disclaimerText: "कृषि सलाह केवल सूचनात्मक उद्देश्यों के लिए है। महत्वपूर्ण निर्णयों से पूर्व स्थानीय कृषि अधिकारी से परामर्श लें।",
            versionLabel: "KRISHI VAANI v1.11"
        },
        kn: {
            langSectionLabel: "ಭಾಷೆ",
            tagline: "ರೈತರಿಗಾಗಿ ಹವಾಮಾನ, ಮಾರುಕಟ್ಟೆ ಧಾರಣೆ ಮತ್ತು ಬೆಳೆ ಸಲಹೆಗಳು.",
            exploreHeading: "ಅನ್ವೇಷಿಸಿ",
            exploreNavAria: "ಕೃಷಿ ವಾಣಿ ಅನ್ವೇಷಿಸಿ",
            supportHeading: "ಬೆಂಬಲ",
            supportNavAria: "ಬೆಂಬಲ ಮತ್ತು ಸೇವೆಗಳು",
            linkDashboard: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
            linkMarket: "ಮಾರುಕಟ್ಟೆ ಬೆಲೆಗಳು",
            linkNews: "ಕೃಷಿ ಸುದ್ದಿ",
            linkCropAlerts: "ಬೆಳೆ ಎಚ್ಚರಿಕೆಗಳು",
            linkAlertGuard: "ಅಲರ್ಟ್ ಗಾರ್ಡ್",
            askAssistant: "ಕೃಷಿ ಸಹಾಯಕನನ್ನು ಕೇಳಿ",
            installApp: "ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ",
            helpCentre: "ಸಹಾಯ ಕೇಂದ್ರ (ಬಳಕೆ ಮಾರ್ಗದರ್ಶಿ)",
            farmerLogin: "ರೈತರ ಲಾಗಿನ್",
            pilotFeedback: "ರೈತರ ಪೈಲಟ್ ಪ್ರತಿಕ್ರಿಯೆ",
            linkPrivacy: "ಗೌಪ್ಯತಾ ನೀತಿ",
            linkTerms: "ನಿಯಮಗಳು",
            supportPhoneLabel: "ದೂರವಾಣಿ",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ಇಮೇಲ್",
            supportAddressLabel: "ಕಚೇರಿ",
            dataSourcesLabel: "ಡೇಟಾ ಮೂಲಗಳು:",
            disclaimerText: "ಕೃಷಿ ಸಲಹೆಗಳು ಮಾಹಿತಿ ಉದ್ದೇಶಗಳಿಗಾಗಿ ಮಾತ್ರ. ನಿರ್ಣಾಯಕ ನಿರ್ಧಾರಗಳಿಗೂ ಮುನ್ನ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.",
            versionLabel: "KRISHI VAANI v1.11"
        },
        te: {
            langSectionLabel: "భాష",
            tagline: "రైతుల కోసం వాతావరణం, మార్కెట్ ధరలు మరియు పంట సలహాలు.",
            exploreHeading: "అన్వేషించండి",
            exploreNavAria: "కృషి వాణి అన్వేషించండి",
            supportHeading: "మద్దతు",
            supportNavAria: "మద్దతు మరియు సేవలు",
            linkDashboard: "డాష్‌బోర్డ్",
            linkMarket: "మార్కెట్ ధరలు",
            linkNews: "వ్యవసాయ వార్తలు",
            linkCropAlerts: "పంట హెచ్చరికలు",
            linkAlertGuard: "అలర్ట్ గార్డ్",
            askAssistant: "కృషి సహాయకుడిని అడగండి",
            installApp: "యాప్ ఇన్‌స్టాల్ చేయండి",
            helpCentre: "సహాయ కేంద్రం (వినియోగ గైడ్)",
            farmerLogin: "రైతు లాగిన్",
            pilotFeedback: "రైతు పైలట్ అభిప్రాయం",
            linkPrivacy: "గోప్యత",
            linkTerms: "నిబంధనలు",
            supportPhoneLabel: "ఫోన్",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ఇమెయిల్",
            supportAddressLabel: "కార్యాలయం",
            dataSourcesLabel: "డేటా మూలాలు:",
            disclaimerText: "వ్యవసాయ సలహాలు సమాచార ప్రయోజనాల కొరకు మాత్రమే. కీలక నిర్ణయాలకు ముందు స్థానిక వ్యవసాయ అధికారిని సంప్రదించండి.",
            versionLabel: "KRISHI VAANI v1.11"
        },
        ta: {
            langSectionLabel: "மொழி",
            tagline: "விவசாயிகளுக்கு வானிலை, மண்டி விலைகள் மற்றும் பயிர் ஆலோசனைகள்.",
            exploreHeading: "ஆராயுங்கள்",
            exploreNavAria: "கிருஷி வாணி இணைப்புகள்",
            supportHeading: "ஆதரவு",
            supportNavAria: "ஆதரவு மற்றும் சேவைகள்",
            linkDashboard: "டாஷ்போர்டு",
            linkMarket: "சந்தை விலைகள்",
            linkNews: "வேளாண் செய்திகள்",
            linkCropAlerts: "பயிர் எச்சரிக்கைகள்",
            linkAlertGuard: "அலர்ட் கார்டு",
            askAssistant: "கிருஷி உதவியாளரிடம் கேளுங்கள்",
            installApp: "செயலியை நிறுவுங்கள்",
            helpCentre: "உதவி மையம் (பயன்பாட்டு வழிகாட்டி)",
            farmerLogin: "விவசாயி உள்நுழைவு",
            pilotFeedback: "விவசாயி கருத்து படிவம்",
            linkPrivacy: "தனியுரிமை",
            linkTerms: "விதிமுறைகள்",
            supportPhoneLabel: "தொலைபேசி",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "மின்னஞ்சல்",
            supportAddressLabel: "அலுவலகம்",
            dataSourcesLabel: "தரவு மூலங்கள்:",
            disclaimerText: "வேளாண் ஆலோசனைகள் தகவலுக்காக மட்டுமே. முக்கிய முடிவுகளுக்கு முன் உள்ளூர் வேளாண் அலுவலரிடம் சரிபார்க்கவும்.",
            versionLabel: "KRISHI VAANI v1.11"
        },
        ml: {
            langSectionLabel: "ഭാഷ",
            tagline: "കാലാവസ്ഥയും മണ്ഡി നിരക്കുകളും വിള ഉപദേശങ്ങളും കർഷകരിലേക്ക്.",
            exploreHeading: "പര്യവേക്ഷണം",
            exploreNavAria: "ലിങ്കുകൾ",
            supportHeading: "പിന്തുണ",
            supportNavAria: "പിന്തുണയും സേവനങ്ങളും",
            linkDashboard: "ഡാഷ്‌ബോർഡ്",
            linkMarket: "വിപണി വിലകൾ",
            linkNews: "കാർഷിക വാർത്തകൾ",
            linkCropAlerts: "വിള മുന്നറിയിപ്പുകൾ",
            linkAlertGuard: "അലേർട്ട് ഗാർഡ്",
            askAssistant: "കൃഷി സഹായിയോട് ചോദിക്കുക",
            installApp: "ആപ്പ് ഇൻസ്റ്റാൾ ചെയ്യുക",
            helpCentre: "സഹായ കേന്ദ്രം (ഉപയോഗ ഗൈഡ്)",
            farmerLogin: "കർഷക ലോഗിൻ",
            pilotFeedback: "കർഷക ഫീഡ്‌ബാക്ക്",
            linkPrivacy: "സ്വകാര്യത",
            linkTerms: "വ്യവസ്ഥകൾ",
            supportPhoneLabel: "ഫോൺ",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ഇമെയിൽ",
            supportAddressLabel: "ഓഫീസ്",
            dataSourcesLabel: "ഡാറ്റാ ഉറവിടങ്ങൾ:",
            disclaimerText: "കാർഷിക ഉപദേശങ്ങൾ വിവരങ്ങൾക്കായി മാത്രം. പ്രധാന തീരുമാനങ്ങൾക്ക് മുമ്പ് പ്രാദേശിക കൃഷി ഉദ്യോഗസ്ഥരുമായി ബന്ധപ്പെടുക.",
            versionLabel: "KRISHI VAANI v1.11"
        }
    };

    const LANG_ITEMS = [
        { code: 'en', native: 'English', english: 'English' },
        { code: 'hi', native: 'हिंदी', english: 'Hindi' },
        { code: 'kn', native: 'ಕನ್ನಡ', english: 'Kannada' },
        { code: 'te', native: 'తెలుగు', english: 'Telugu' },
        { code: 'ta', native: 'தமிழ்', english: 'Tamil' },
        { code: 'ml', native: 'മലയാളം', english: 'Malayalam' }
    ];

    let deferredPrompt = null;
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        window.deferredPWAInstallPrompt = e;
    });

    function getCurrentLang() {
        if (typeof window.getAppLanguage === 'function') {
            return window.getAppLanguage();
        }
        return localStorage.getItem('krishiLang') || 'en';
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function buildFooterHtml() {
        const lang = getCurrentLang();
        const t = FOOTER_I18N[lang] || FOOTER_I18N.en;
        const config = (window.FOOTER_CONFIG && typeof window.FOOTER_CONFIG === 'object') ? window.FOOTER_CONFIG : {};
        const currentYear = new Date().getFullYear();
        const orgDisplayName = config.orgName && config.orgName.trim() ? escapeHtml(config.orgName.trim()) : 'Krishi Vaani';

        // 1. Language Options for Compact Dropdown
        let langOptionsHtml = '';
        LANG_ITEMS.forEach(item => {
            const isSelected = (item.code === lang) ? 'selected' : '';
            langOptionsHtml += `<option value="${item.code}" ${isSelected}>${item.native}</option>`;
        });

        // 2. Explore Links (5 Real Nav Items)
        const exploreLinksHtml = `
            <li class="kv-footer-item"><a href="dashboard.html" class="kv-footer-link" data-footer-key="linkDashboard">${ICONS.dashboard}<span>${t.linkDashboard}</span></a></li>
            <li class="kv-footer-item"><a href="marketplace.html" class="kv-footer-link" data-footer-key="linkMarket">${ICONS.market}<span>${t.linkMarket}</span></a></li>
            <li class="kv-footer-item"><a href="news.html" class="kv-footer-link" data-footer-key="linkNews">${ICONS.news}<span>${t.linkNews}</span></a></li>
            <li class="kv-footer-item"><a href="crop-alerts.html" class="kv-footer-link" data-footer-key="linkCropAlerts">${ICONS.cropAlerts}<span>${t.linkCropAlerts}</span></a></li>
            <li class="kv-footer-item"><a href="alert-guard.html" class="kv-footer-link" data-footer-key="linkAlertGuard">${ICONS.alertGuard}<span>${t.linkAlertGuard}</span></a></li>
        `;

        // 3. Support Links (Real Existing Features: Assistant, App Install, Farmer Login + Config items)
        let supportItemsHtml = `
            <li class="kv-footer-item">
                <button type="button" class="kv-footer-link" id="kvFooterAssistantLink">
                    ${ICONS.assistant}<span data-footer-key="askAssistant">${t.askAssistant}</span>
                </button>
            </li>
            <li class="kv-footer-item">
                <button type="button" class="kv-footer-link" id="kvInstallAppBtn">
                    ${ICONS.install}<span data-footer-key="installApp">${t.installApp}</span>
                </button>
            </li>
            <li class="kv-footer-item">
                <a href="help.html" class="kv-footer-link" id="kvFooterHelpLink" data-footer-key="helpCentre">
                    ${ICONS.help}<span>${t.helpCentre}</span>
                </a>
            </li>
            <li class="kv-footer-item">
                <a href="login.html" class="kv-footer-link" data-footer-key="farmerLogin">
                    ${ICONS.login}<span>${t.farmerLogin}</span>
                </a>
            </li>
            <li class="kv-footer-item">
                <a href="feedback.html" class="kv-footer-link" id="kvFooterFeedbackLink" data-footer-key="pilotFeedback">
                    ${ICONS.feedback}<span>${t.pilotFeedback}</span>
                </a>
            </li>
        `;

        // Append configured contact points only if non-empty
        if (config.supportPhone && config.supportPhone.trim()) {
            const phone = config.supportPhone.trim();
            supportItemsHtml += `<li class="kv-footer-item"><a href="tel:${encodeURIComponent(phone)}" class="kv-footer-link">${ICONS.phone}<span data-footer-key="supportPhoneLabel">${t.supportPhoneLabel}</span>: ${escapeHtml(phone)}</a></li>`;
        }
        if (config.whatsappNumber && config.whatsappNumber.trim()) {
            const wa = config.whatsappNumber.replace(/[^0-9]/g, '');
            supportItemsHtml += `<li class="kv-footer-item"><a href="https://wa.me/${wa}" class="kv-footer-link" target="_blank" rel="noopener noreferrer">${ICONS.whatsapp}<span data-footer-key="supportWhatsAppLabel">${t.supportWhatsAppLabel}</span>: ${escapeHtml(config.whatsappNumber.trim())}</a></li>`;
        }
        if (config.supportEmail && config.supportEmail.trim()) {
            const email = config.supportEmail.trim();
            supportItemsHtml += `<li class="kv-footer-item"><a href="mailto:${encodeURIComponent(email)}" class="kv-footer-link">${ICONS.email}<span data-footer-key="supportEmailLabel">${t.supportEmailLabel}</span>: ${escapeHtml(email)}</a></li>`;
        }
        if (config.officeAddress && config.officeAddress.trim()) {
            supportItemsHtml += `<li class="kv-footer-item kv-footer-item-text">${ICONS.address}<span>${escapeHtml(config.officeAddress.trim())}</span></li>`;
        }

        // 4. Optional Legal Links
        let legalLinksHtml = '';
        const hasPrivacy = config.privacyUrl && config.privacyUrl.trim();
        const hasTerms = config.termsUrl && config.termsUrl.trim();
        if (hasPrivacy || hasTerms) {
            legalLinksHtml = '<div class="kv-footer-legal-links">';
            if (hasPrivacy) {
                legalLinksHtml += `<a href="${escapeHtml(config.privacyUrl.trim())}" class="kv-footer-legal-link" data-footer-key="linkPrivacy">${t.linkPrivacy}</a>`;
            }
            if (hasPrivacy && hasTerms) {
                legalLinksHtml += '<span aria-hidden="true" style="color:var(--text-light);">&middot;</span>';
            }
            if (hasTerms) {
                legalLinksHtml += `<a href="${escapeHtml(config.termsUrl.trim())}" class="kv-footer-legal-link" data-footer-key="linkTerms">${t.linkTerms}</a>`;
            }
            legalLinksHtml += '</div>';
        }

        return `
            <!-- Subtle Agricultural Background Field Waves -->
            <div class="kv-footer-bg-waves" aria-hidden="true">
                <div class="kv-footer-waves-track">
                    <svg class="kv-footer-wave-svg" viewBox="0 0 2880 140" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <!-- Gentle Rolling Field Wave Layers (Seamless 2-Cycle Flow) -->
                        <path d="M0,50 C240,90 480,20 720,55 C960,90 1200,25 1440,50 C1680,90 1920,20 2160,55 C2400,90 2640,25 2880,50 L2880,140 L0,140 Z" fill="var(--kv-wave-color-1)"/>
                        <path d="M0,72 C300,35 600,95 900,52 C1200,82 1350,42 1440,72 C1740,35 2040,95 2340,52 C2640,82 2790,42 2880,72 L2880,140 L0,140 Z" fill="var(--kv-wave-color-2)"/>
                        <path d="M0,92 C220,68 500,108 760,82 C1060,52 1300,98 1440,92 C1660,68 1940,108 2200,82 C2500,52 2740,98 2880,92 L2880,140 L0,140 Z" fill="var(--kv-wave-color-3)"/>
                    </svg>
                </div>
            </div>

            <div class="kv-footer-container">
                <!-- 3-COLUMN TOP SECTION: Brand (Left), Explore (Middle), Support (Right) -->
                <div class="kv-footer-top">
                    <!-- Left column: Brand -->
                    <div class="kv-footer-col kv-footer-brand-col">
                        <a href="index.html" class="kv-footer-brand-row" aria-label="Krishi Vaani Home">
                            <span class="kv-footer-logo-badge">
                                <img src="/assets/images/logo.png" alt="" width="20" height="20" class="kv-footer-logo" onerror="this.style.display='none'">
                            </span>
                            <span class="kv-footer-brand-name">KRISHI <span>VAANI</span></span>
                        </a>
                        <p class="kv-footer-tagline" data-footer-key="tagline">${t.tagline}</p>
                        <div class="kv-footer-lang-wrap">
                            <label for="kvFooterLangSelect" class="kv-footer-lang-label" id="kvFooterLangLabel">
                                ${ICONS.globe}
                                <span data-footer-key="langSectionLabel">${t.langSectionLabel}</span>
                            </label>
                            <select id="kvFooterLangSelect" class="kv-footer-lang-select" aria-labelledby="kvFooterLangLabel">
                                ${langOptionsHtml}
                            </select>
                        </div>
                    </div>

                    <!-- Middle column: Explore -->
                    <div class="kv-footer-col kv-footer-explore-col">
                        <h3 class="kv-footer-title" data-footer-key="exploreHeading">${t.exploreHeading}</h3>
                        <nav aria-label="${t.exploreNavAria}">
                            <ul class="kv-footer-links">
                                ${exploreLinksHtml}
                            </ul>
                        </nav>
                    </div>

                    <!-- Right column: Support -->
                    <div class="kv-footer-col kv-footer-support-col" id="kvFooterSupportCol">
                        <h3 class="kv-footer-title" data-footer-key="supportHeading">${t.supportHeading}</h3>
                        <nav aria-label="${t.supportNavAria}">
                            <ul class="kv-footer-links">
                                ${supportItemsHtml}
                            </ul>
                        </nav>
                    </div>
                </div>

                <!-- Bottom Bar: Copyright & Version -->
                <div class="kv-footer-bottom-bar">
                    <div class="kv-footer-copy-left">
                        <span>&copy; ${currentYear} ${orgDisplayName}</span>
                        <span class="kv-footer-divider" aria-hidden="true">&middot;</span>
                        <span class="kv-footer-version-pill" data-footer-key="versionLabel">${t.versionLabel}</span>
                        ${legalLinksHtml}
                    </div>
                </div>
            </div>
        `;
    }

    function wireFooterEvents() {
        const footerEl = document.getElementById('krishiFooter');
        if (!footerEl) return;

        // Wire Compact Language Dropdown (Calls existing language switcher, 0 extra API calls)
        const langSelect = footerEl.querySelector('#kvFooterLangSelect');
        if (langSelect) {
            langSelect.addEventListener('change', (e) => {
                const targetLang = e.target.value;
                if (!targetLang) return;

                if (typeof window.setAppLanguage === 'function') {
                    window.setAppLanguage(targetLang);
                } else {
                    localStorage.setItem('krishiLang', targetLang);
                    document.documentElement.setAttribute('lang', targetLang);
                    window.dispatchEvent(new CustomEvent('krishi:languageChanged', { detail: { language: targetLang } }));
                }
            });
        }

        // Wire Assistant click
        const assistantBtn = document.getElementById('kvFooterAssistantLink');
        if (assistantBtn) {
            assistantBtn.addEventListener('click', (e) => {
                e.preventDefault();
                if (typeof window.toggleChat === 'function') {
                    window.toggleChat();
                } else {
                    const fab = document.getElementById('chatFab') || document.getElementById('chatbotToggle') || document.querySelector('.fab');
                    if (fab) fab.click();
                    else window.location.href = 'dashboard.html';
                }
            });
        }

        // Wire Install button
        const installBtn = document.getElementById('kvInstallAppBtn');
        if (installBtn) {
            installBtn.addEventListener('click', async () => {
                const promptEvent = deferredPrompt || window.deferredPWAInstallPrompt;
                if (promptEvent && typeof promptEvent.prompt === 'function') {
                    promptEvent.prompt();
                    const choice = await promptEvent.userChoice;
                    if (choice && choice.outcome === 'accepted') {
                        installBtn.style.display = 'none';
                    }
                    deferredPrompt = null;
                    window.deferredPWAInstallPrompt = null;
                } else {
                    alert('To install Krishi Vaani, use the browser menu (or share icon) and select "Add to Home Screen" or "Install App".');
                }
            });
        }
    }

    function renderFooter() {
        const path = (window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
        if (path.endsWith('login.html') || path.endsWith('register.html') || path.endsWith('signup.html')) {
            const existing = document.getElementById('krishiFooter');
            if (existing) existing.remove();
            return;
        }

        let footerEl = document.getElementById('krishiFooter');
        if (!footerEl) {
            footerEl = document.createElement('footer');
            footerEl.id = 'krishiFooter';
            footerEl.className = 'kv-footer';
            footerEl.setAttribute('role', 'contentinfo');
            document.body.appendChild(footerEl);
        }
        footerEl.innerHTML = buildFooterHtml();
        wireFooterEvents();
        ensureChatbotModuleLoaded();
    }

    // Option A multi-page chatbot loader: loads voice + chatbot modules cleanly on all app pages
    // without modifying protected news.html or sw.js.
    function ensureChatbotModuleLoaded() {
        const path = (window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
        if (/\/(login|register|signup|index|feedback|help|admin-login|admin-dashboard)\.html$/.test(path) || path === '/') {
            return;
        }
        if (window.__kvChatbotLoaderRequested) return;
        window.__kvChatbotLoaderRequested = true;

        const loadScriptOnce = (srcMatch, fullSrc, cb) => {
            if (document.querySelector(`script[src*="${srcMatch}"]`)) {
                if (typeof cb === 'function') cb();
                return;
            }
            const s = document.createElement('script');
            s.src = fullSrc;
            s.async = false;
            if (typeof cb === 'function') s.onload = cb;
            document.body.appendChild(s);
        };

        const bootChatbot = () => {
            if (window.KrishiChatbotAssistant) {
                if (typeof window.KrishiChatbotAssistant.init === 'function') {
                    window.KrishiChatbotAssistant.init();
                }
                return;
            }
            loadScriptOnce('chatbotAssistant.js', 'assets/js/chatbotAssistant.js?v=20261229-chat3');
        };

        if (window.KrishiVoice) {
            bootChatbot();
        } else {
            loadScriptOnce('krishiVoice.js', 'assets/js/krishiVoice.js?v=20261214-voice2', bootChatbot);
        }
    }

    function updateFooterLanguage(newLang) {
        const footerEl = document.getElementById('krishiFooter');
        if (!footerEl) return;
        const t = FOOTER_I18N[newLang] || FOOTER_I18N.en;

        // Sync dropdown value
        const langSelect = footerEl.querySelector('#kvFooterLangSelect');
        if (langSelect && langSelect.value !== newLang) {
            langSelect.value = newLang;
        }

        // Update text labels
        footerEl.querySelectorAll('[data-footer-key]').forEach(el => {
            const key = el.getAttribute('data-footer-key');
            if (t[key]) {
                const span = el.querySelector('span');
                if (span) {
                    span.textContent = t[key];
                } else {
                    el.textContent = t[key];
                }
            }
        });

        // Update nav aria-labels
        const eNav = footerEl.querySelector('.kv-footer-col nav[aria-label]');
        if (eNav && t.exploreNavAria) eNav.setAttribute('aria-label', t.exploreNavAria);
        const sNav = footerEl.querySelector('#kvFooterSupportCol nav[aria-label]');
        if (sNav && t.supportNavAria) sNav.setAttribute('aria-label', t.supportNavAria);
    }

    window.renderKrishiFooter = renderFooter;
    window.updateKrishiFooterLanguage = updateFooterLanguage;

    // React to language switch events (0 network requests)
    window.addEventListener('krishi:languageChanged', function (event) {
        const lang = (event && event.detail && event.detail.language) ? event.detail.language : getCurrentLang();
        updateFooterLanguage(lang);
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', renderFooter);
    } else {
        renderFooter();
    }
})();
