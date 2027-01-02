/**
 * KRISHI VAANI — Enterprise Shared Footer Component
 * Deep forest-green 5-section footer injected consistently across public & farmer pages.
 * Zero invented facts/URLs, 6-language localized, WCAG accessible, single-source-of-truth config.
 */

(function () {
    'use strict';

    const ICONS = {
        globe: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/></svg>',
        seedling: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M17 8C8 10 5.9 16.17 3.82 21.34L5.71 22l1-2.3A4.49 4.49 0 0 0 8 20C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8Z"/></svg>',
        dashboard: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z"/></svg>',
        weather: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.76 4.84 4.96 3.05 3.55 4.46l1.79 1.79 1.42-1.41zM4 10.5H1v2h3v-2zm9-9.95h-2V3.5h2V.55zm7.45 3.91-1.41-1.41-1.79 1.79 1.41 1.41 1.79-1.79zm-3.21 13.7 1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 10.5v2h3v-2h-3zm-8-5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm-1 16.95h2V19.5h-2v2.95zm-7.45-3.91 1.41 1.41 1.79-1.8-1.41-1.41-1.79 1.8z"/></svg>',
        market: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19 6h-2c0-2.76-2.24-5-5-5S7 3.24 7 6H5c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-7-3c1.66 0 3 1.34 3 3H9c0-1.66 1.34-3 3-3zm7 17H5V8h14v12z"/></svg>',
        news: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V6h16v12zM6 10h12v2H6zm0-3h12v2H6zm0 6h8v2H6z"/></svg>',
        subsidy: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z"/></svg>',
        store: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 4H4v2h16V4zm1 10v-2l-1-5H4l-1 5v2h1v6h10v-6h4v6h2v-6h1zm-9 4H6v-4h6v4z"/></svg>',
        ledger: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z"/></svg>',
        cropAlerts: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z"/></svg>',
        alertGuard: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16l-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z"/></svg>',
        assistant: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z"/></svg>',
        install: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM17 13l-5 5-5-5h3V9h4v4h3z"/></svg>',
        login: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>',
        phone: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z"/></svg>',
        whatsapp: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M16.75 13.96c.25.13.41.2.46.3.06.11.04.61-.21 1.18-.25.56-.93 1.11-1.63 1.13-.5.02-1.07-.15-2.58-.78-2.23-.93-3.7-3.17-3.82-3.32-.1-.14-.91-1.22-.91-2.33 0-1.11.58-1.65.78-1.88.2-.23.44-.29.58-.29.14 0 .29 0 .42.01.13.01.32-.05.5.39.19.44.64 1.58.7 1.7.06.12.1.26.02.42-.07.16-.11.26-.23.4-.11.14-.24.31-.34.42-.11.11-.23.23-.1.45.13.22.58.96 1.25 1.56.86.77 1.59 1.01 1.81 1.12.22.11.35.1.48-.05.13-.15.56-.65.71-.88.15-.22.3-.19.5-.11l1.58.78zM12 2a9.96 9.96 0 0 0-8.52 15.17L2 22l4.98-1.42A9.98 9.98 0 1 0 12 2z"/></svg>',
        email: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>',
        address: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/></svg>',
        info: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/></svg>',
        shield: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg>',
        doc: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"/></svg>',
        feedback: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 9h-2V5h2v6zm0 4h-2v-2h2v2z"/></svg>',
        help: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H8c0-2.21 1.79-4 4-4s4 1.79 4 4c0 .88-.36 1.68-.93 2.25z"/></svg>',
        chevronDown: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>',
        arrowUp: '<svg class="kv-footer-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m4 12 1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z"/></svg>'
    };

    const FOOTER_I18N = {
        en: {
            ctaEyebrow: "DIGITAL AGRICULTURE PLATFORM",
            ctaTitle: "Smarter Daily Decisions for Every Indian Farmer",
            ctaDesc: "Access hyper-local weather forecasts, live APMC mandi rates, crop risk alerts, and government schemes in your preferred language.",
            ctaExploreMandi: "Explore Mandi Prices",
            ctaOpenHelp: "Open Help Centre",
            langSectionLabel: "Language",
            tagline: "Weather intelligence, live APMC mandi rates, crop risk alerts, and digital farm records.",
            mission: "Built to empower Indian farmers with timely, accessible agricultural guidance in six regional languages.",
            exploreHeading: "Explore",
            exploreNavAria: "Explore KRISHI VAANI features",
            resourcesHeading: "Farmer Resources",
            resourcesNavAria: "Farmer Help and Guides",
            supportHeading: "Support",
            supportNavAria: "Support and Assistance",
            legalHeading: "Legal & Information",
            legalNavAria: "Legal and Platform Information",
            linkDashboard: "Dashboard",
            linkWeather: "Weather",
            linkMarket: "Mandi Prices",
            linkCropAlerts: "Crop Alerts",
            linkAlertGuard: "AlertGuard",
            linkChatbot: "AI Chatbot",
            linkNews: "Agri-News",
            linkSubsidies: "Government Subsidies",
            linkMarketplace: "Marketplace",
            linkFarmAccounts: "Farm Accounts",
            linkHelpCentre: "Help Centre",
            linkGettingStarted: "Getting Started",
            linkHowToUse: "How to Use KRISHI VAANI",
            linkUserGuides: "Farmer User Guides",
            linkFaq: "Frequently Asked Questions",
            linkInstallGuide: "Install Mobile App",
            askAssistant: "Ask Krishi Assistant",
            installApp: "Install App",
            farmerLogin: "Farmer Sign In",
            pilotFeedback: "Give Feedback",
            linkReportIssue: "Report a Problem",
            linkPrivacy: "Privacy Policy",
            linkTerms: "Terms & Conditions",
            linkDisclaimerLabel: "Disclaimer",
            linkAbout: "About KRISHI VAANI",
            supportPhoneLabel: "Phone",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "Email",
            supportAddressLabel: "Office",
            backToTop: "Back to Top",
            disclaimerText: "Advisory Disclaimer: Weather, crop alerts, and AI suggestions are informational tools only. Verify critical actions with local agricultural department officers.",
            versionLabel: "KRISHI VAANI v1.11",
            policyClose: "Close",
            privacyModalTitle: "KRISHI VAANI — Privacy & Data Practices",
            privacyModalBullets: [
                "KRISHI VAANI collects only the account details needed to deliver localized weather, crop alerts, mandi rates, and Farm Accounts.",
                "Never share passwords, Aadhaar numbers, OTPs, or bank credentials anywhere in feedback, chats, or listings.",
                "Browser location (GPS) is used solely with your permission to fetch village-level weather and nearby markets."
            ],
            termsModalTitle: "KRISHI VAANI — Terms & Usage Guidelines",
            termsModalBullets: [
                "Weather advisories, crop alerts, and AI guidance assist farming decisions and do not replace certified agronomist advice.",
                "Government scheme links point to official portals—always complete applications directly on official government websites.",
                "Marketplace users should independently verify produce quality, quantity, pricing, and payment terms."
            ],
            disclaimerModalTitle: "KRISHI VAANI — Agricultural Advisory Disclaimer"
        },
        hi: {
            ctaEyebrow: "डिजिटल कृषि मंच",
            ctaTitle: "हर भारतीय किसान के लिए रोज़ाना बेहतर खेती निर्णय",
            ctaDesc: "अपनी पसंदीदा भाषा में स्थानीय मौसम पूर्वानुमान, लाइव APMC मंडी भाव, फसल जोखिम अलर्ट और सरकारी योजनाओं की जानकारी पाएं।",
            ctaExploreMandi: "मंडी भाव देखें",
            ctaOpenHelp: "सहायता केंद्र खोलें",
            langSectionLabel: "भाषा",
            tagline: "मौसम जानकारी, लाइव APMC मंडी भाव, फसल जोखिम अलर्ट और डिजिटल फार्म बहीखाता।",
            mission: "छह भारतीय भाषाओं में समय पर और सरल कृषि मार्गदर्शन के साथ किसानों को सशक्त बनाने के लिए निर्मित।",
            exploreHeading: "एक्सप्लोर",
            exploreNavAria: "कृषि वाणी सुविधाएं देखें",
            resourcesHeading: "किसान संसाधन",
            resourcesNavAria: "किसान सहायता और गाइड",
            supportHeading: "सहायता",
            supportNavAria: "सहायता एवं सेवाएं",
            legalHeading: "कानूनी व जानकारी",
            legalNavAria: "कानूनी और प्लेटफ़ॉर्म जानकारी",
            linkDashboard: "डैशबोर्ड",
            linkWeather: "मौसम",
            linkMarket: "मंडी भाव",
            linkCropAlerts: "फसल अलर्ट",
            linkAlertGuard: "AlertGuard",
            linkChatbot: "AI चैटबॉट",
            linkNews: "कृषि समाचार",
            linkSubsidies: "सरकारी सब्सिडी",
            linkMarketplace: "किसान बाज़ार",
            linkFarmAccounts: "फार्म अकाउंट्स",
            linkHelpCentre: "सहायता केंद्र",
            linkGettingStarted: "शुरुआत कैसे करें",
            linkHowToUse: "कृषि वाणी कैसे उपयोग करें",
            linkUserGuides: "किसान उपयोगकर्ता गाइड",
            linkFaq: "अक्सर पूछे जाने वाले प्रश्न",
            linkInstallGuide: "मोबाइल ऐप इंस्टॉल करें",
            askAssistant: "कृषि सहायक से पूछें",
            installApp: "ऐप इंस्टॉल करें",
            farmerLogin: "किसान लॉगिन",
            pilotFeedback: "फ़ीडबैक दें",
            linkReportIssue: "समस्या रिपोर्ट करें",
            linkPrivacy: "गोपनीयता नीति",
            linkTerms: "नियम और शर्तें",
            linkDisclaimerLabel: "अस्वीकरण",
            linkAbout: "कृषि वाणी के बारे में",
            supportPhoneLabel: "फ़ोन",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ईमेल",
            supportAddressLabel: "कार्यालय",
            backToTop: "ऊपर जाएं",
            disclaimerText: "सलाह सूचना: मौसम, फसल अलर्ट और AI सुझाव केवल जानकारी के लिए हैं। महत्वपूर्ण निर्णय से पहले स्थानीय कृषि अधिकारी से परामर्श लें।",
            versionLabel: "KRISHI VAANI v1.11",
            policyClose: "बंद करें",
            privacyModalTitle: "कृषि वाणी — गोपनीयता और डेटा सुरक्षा",
            privacyModalBullets: [
                "कृषि वाणी केवल स्थानीय मौसम, फसल अलर्ट, मंडी भाव और फार्म अकाउंट्स देने के लिए आवश्यक खाता विवरण सहेजता है।",
                "चैट, लिस्टिंग या फ़ीडबैक में कभी भी पासवर्ड, आधार नंबर, OTP या बैंक विवरण न डालें।",
                "GPS लोकेशन का उपयोग केवल आपकी अनुमति से गाँव के मौसम व नज़दीकी मंडी दिखाने के लिए होता है।"
            ],
            termsModalTitle: "कृषि वाणी — नियम और उपयोग दिशानिर्देश",
            termsModalBullets: [
                "मौसम सलाह, फसल अलर्ट और AI मार्गदर्शन सहायता के लिए हैं—यह प्रमाणित कृषि वैज्ञानिक सलाह का विकल्प नहीं हैं।",
                "सरकारी योजना कार्ड आधिकारिक पोर्टल पर ले जाते हैं; आवेदन हमेशा आधिकारिक सरकारी वेबसाइट पर ही करें।",
                "किसान बाज़ार में भुगतान या परिवहन से पहले उपज व खरीदार की पुष्टि स्वयं करें।"
            ],
            disclaimerModalTitle: "कृषि वाणी — कृषि सलाह अस्वीकरण"
        },
        kn: {
            ctaEyebrow: "ಡಿಜಿಟಲ್ ಕೃಷಿ ವೇದಿಕೆ",
            ctaTitle: "ಪ್ರತಿ ಭಾರತೀಯ ರೈತನಿಗೂ ದಿನನಿತ್ಯದ ಸ್ಮಾರ್ಟ್ ಕೃಷಿ ನಿರ್ಧಾರಗಳು",
            ctaDesc: "ನಿಮ್ಮ ಆಯ್ದ ಭಾಷೆಯಲ್ಲಿ ಸ್ಥಳೀಯ ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ, ನೇರ APMC ಮಂಡಿ ಬೆಲೆಗಳು, ಬೆಳೆ ಅಪಾಯ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಸರ್ಕಾರಿ ಯೋಜನೆಗಳನ್ನು ಪಡೆಯಿರಿ.",
            ctaExploreMandi: "ಮಂಡಿ ಬೆಲೆ ನೋಡಿ",
            ctaOpenHelp: "ಸಹಾಯ ಕೇಂದ್ರ ತೆರೆಯಿರಿ",
            langSectionLabel: "ಭಾಷೆ",
            tagline: "ಹವಾಮಾನ ಮಾಹಿತಿ, ನೇರ APMC ಮಂಡಿ ದರಗಳು, ಬೆಳೆ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ಡಿಜಿಟಲ್ ಕೃಷಿ ಲೆಡ್ಜರ್.",
            mission: "ಆರು ಭಾರತೀಯ ಭಾಷೆಗಳಲ್ಲಿ ಸಮಯೋಚಿತ ಮತ್ತು ಸುಲಭ ಕೃಷಿ ಮಾರ್ಗದರ್ಶನದ ಮೂಲಕ ರೈತರನ್ನು ಸಶಕ್ತಗೊಳಿಸಲು ನಿರ್ಮಿಸಲಾಗಿದೆ.",
            exploreHeading: "ಅನ್ವೇಷಿಸಿ",
            exploreNavAria: "ಕೃಷಿ ವಾಣಿ ಸೌಲಭ್ಯಗಳು",
            resourcesHeading: "ರೈತ ಸಂಪನ್ಮೂಲಗಳು",
            resourcesNavAria: "ರೈತ ಸಹಾಯ ಮತ್ತು ಮಾರ್ಗದರ್ಶಿಗಳು",
            supportHeading: "ಬೆಂಬಲ",
            supportNavAria: "ಬೆಂಬಲ ಮತ್ತು ನೆರವು",
            legalHeading: "ಕಾನೂನು ಮತ್ತು ಮಾಹಿತಿ",
            legalNavAria: "ಕಾನೂನು ಮತ್ತು ವೇದಿಕೆ ಮಾಹಿತಿ",
            linkDashboard: "ಡ್ಯಾಶ್‌ಬೋರ್ಡ್",
            linkWeather: "ಹವಾಮಾನ",
            linkMarket: "ಮಂಡಿ ಬೆಲೆಗಳು",
            linkCropAlerts: "ಬೆಳೆ ಎಚ್ಚರಿಕೆಗಳು",
            linkAlertGuard: "AlertGuard",
            linkChatbot: "AI ಚಾಟ್‌ಬಾಟ್",
            linkNews: "ಕೃಷಿ ಸುದ್ದಿ",
            linkSubsidies: "ಸರ್ಕಾರಿ ಸಬ್ಸಿಡಿಗಳು",
            linkMarketplace: "ಮಾರುಕಟ್ಟೆ",
            linkFarmAccounts: "ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್",
            linkHelpCentre: "ಸಹಾಯ ಕೇಂದ್ರ",
            linkGettingStarted: "ಪ್ರಾರಂಭಿಸುವುದು ಹೇಗೆ",
            linkHowToUse: "ಕೃಷಿ ವಾಣಿ ಬಳಕೆ ವಿಧಾನ",
            linkUserGuides: "ರೈತ ಬಳಕೆದಾರ ಕೈಪಿಡಿ",
            linkFaq: "ಸಾಮಾನ್ಯ ಪ್ರಶ್ನೆಗಳು",
            linkInstallGuide: "ಮೊಬೈಲ್ ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ",
            askAssistant: "ಕೃಷಿ ಸಹಾಯಕನನ್ನು ಕೇಳಿ",
            installApp: "ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ",
            farmerLogin: "ರೈತರ ಲಾಗಿನ್",
            pilotFeedback: "ಪ್ರತಿಕ್ರಿಯೆ ನೀಡಿ",
            linkReportIssue: "ಸಮಸ್ಯೆ ವರದಿ ಮಾಡಿ",
            linkPrivacy: "ಗೌಪ್ಯತಾ ನೀತಿ",
            linkTerms: "ನಿಯಮಗಳು ಮತ್ತು ಷರತ್ತುಗಳು",
            linkDisclaimerLabel: "ಹಕ್ಕುತ್ಯಾಗ",
            linkAbout: "ಕೃಷಿ ವಾಣಿ ಬಗ್ಗೆ",
            supportPhoneLabel: "ದೂರವಾಣಿ",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ಇಮೇಲ್",
            supportAddressLabel: "ಕಚೇರಿ",
            backToTop: "ಮೇಲಕ್ಕೆ ಹೋಗಿ",
            disclaimerText: "ಕೃಷಿ ಸಲಹೆ ಸೂಚನೆ: ಹವಾಮಾನ, ಬೆಳೆ ಎಚ್ಚರಿಕೆ ಮತ್ತು AI ಸಲಹೆಗಳು ಮಾಹಿತಿಗಾಗಿ ಮಾತ್ರ. ಮುಖ್ಯ ನಿರ್ಧಾರಗಳಿಗೂ ಮುನ್ನ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.",
            versionLabel: "KRISHI VAANI v1.11",
            policyClose: "ಮುಚ್ಚಿ",
            privacyModalTitle: "ಕೃಷಿ ವಾಣಿ — ಗೌಪ್ಯತೆ ಮತ್ತು ಡೇಟಾ ಸುರಕ್ಷತೆ",
            privacyModalBullets: [
                "ಸ್ಥಳೀಯ ಹವಾಮಾನ, ಬೆಳೆ ಎಚ್ಚರಿಕೆ, ಮಂಡಿ ದರ ಮತ್ತು ಫಾರ್ಮ್ ಅಕೌಂಟ್ಸ್ ಸೇವೆಗೆ ಅಗತ್ಯವಿರುವ ಖಾತೆ ಮಾಹಿತಿಯನ್ನು ಮಾತ್ರ ಸಂಗ್ರಹಿಸಲಾಗುತ್ತದೆ.",
                "ಚಾಟ್, ಮಾರುಕಟ್ಟೆ ಪಟ್ಟಿ ಅಥವಾ ಪ್ರತಿಕ್ರಿಯೆಯಲ್ಲಿ ಪಾಸ್‌ವರ್ಡ್, ಆಧಾರ್, OTP ಅಥವಾ ಬ್ಯಾಂಕ್ ವಿವರಗಳನ್ನು ನಮೂದಿಸಬೇಡಿ.",
                "ನಿಮ್ಮ ಅನುಮತಿಯೊಂದಿಗೆ ಮಾತ್ರ GPS ಸ್ಥಳವನ್ನು ಗ್ರಾಮ ಹವಾಮಾನ ಮತ್ತು ಹತ್ತಿರದ ಮಂಡಿ ತೋರಿಸಲು ಬಳಸಲಾಗುತ್ತದೆ."
            ],
            termsModalTitle: "ಕೃಷಿ ವಾಣಿ — ಬಳಕೆಯ ನಿಯಮಗಳು",
            termsModalBullets: [
                "ಹವಾಮಾನ ಮುನ್ಸೂಚನೆ ಮತ್ತು AI ಸಲಹೆಗಳು ರೈತರಿಗೆ ನೆರವಾಗುವ ಮಾಹಿತಿಯಾಗಿದ್ದು, ತಜ್ಞ ಕೃಷಿ ಸಲಹೆಗೆ ಪರ್ಯಾಯವಲ್ಲ.",
                "ಸರ್ಕಾರಿ ಯೋಜನೆ ಲಿಂಕ್‌ಗಳು ಅಧಿಕೃತ ಸರ್ಕಾರಿ ಪೋರ್ಟಲ್‌ಗಳಿಗೆ ಕರೆದೊಯ್ಯುತ್ತವೆ—ಅಧಿಕೃತ ವೆಬ್‌ಸೈಟ್‌ನಲ್ಲೇ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.",
                "ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ಪಾವತಿ ಮತ್ತು ಸಾಗಾಟಕ್ಕೂ ಮುನ್ನ ಖರೀದಿದಾರ/ಮಾರಾಟಗಾರರ ವಿವರಗಳನ್ನು ಸ್ವತಃ ಪರಿಶೀಲಿಸಿ."
            ],
            disclaimerModalTitle: "ಕೃಷಿ ವಾಣಿ — ಕೃಷಿ ಸಲಹೆ ಹಕ್ಕುತ್ಯಾಗ"
        },
        te: {
            ctaEyebrow: "డిజిటల్ వ్యవసాయ వేదిక",
            ctaTitle: "ప్రతి భారతీయ రైతు కోసం స్మార్ట్ రోజువారీ నిర్ణయాలు",
            ctaDesc: "మీ ఇష్టమైన భాషలో స్థానిక వాతావరణ అంచనాలు, లైవ్ APMC మండి ధరలు, పంట హెచ్చరికలు మరియు ప్రభుత్వ పథకాలను పొందండి.",
            ctaExploreMandi: "మండి ధరలు చూడండి",
            ctaOpenHelp: "సహాయ కేంద్రం తెరవండి",
            langSectionLabel: "భాష",
            tagline: "వాతావరణ సమాచారం, లైవ్ APMC మండి ధరలు, పంట హెచ్చరికలు మరియు డిజిటల్ ఫామ్ అకౌంట్స్.",
            mission: "ఆరు భారతీయ భాషల్లో సమయానికి మరియు సులభమైన వ్యవసాయ మార్గదర్శకత్వంతో రైతులకు శక్తినిచ్చేలా రూపొందించబడింది.",
            exploreHeading: "అన్వేషించండి",
            exploreNavAria: "కృషి వాణి ఫీచర్లు",
            resourcesHeading: "రైతు వనరులు",
            resourcesNavAria: "రైతు సహాయం & మార్గదర్శకాలు",
            supportHeading: "మద్దతు",
            supportNavAria: "మద్దతు మరియు సహాయం",
            legalHeading: "చట్టపరమైన సమాచారం",
            legalNavAria: "చట్టపరమైన మరియు వేదిక సమాచారం",
            linkDashboard: "డ్యాష్‌బోర్డ్",
            linkWeather: "వాతావరణం",
            linkMarket: "మండి ధరలు",
            linkCropAlerts: "పంట హెచ్చరికలు",
            linkAlertGuard: "AlertGuard",
            linkChatbot: "AI చాట్‌బాట్",
            linkNews: "వ్యవసాయ వార్తలు",
            linkSubsidies: "ప్రభుత్వ సబ్సిడీలు",
            linkMarketplace: "మార్కెట్‌ప్లేస్",
            linkFarmAccounts: "ఫామ్ అకౌంట్స్",
            linkHelpCentre: "సహాయ కేంద్రం",
            linkGettingStarted: "ప్రారంభించడం ఎలా",
            linkHowToUse: "కృషి వాణి ఎలా ఉపయోగించాలి",
            linkUserGuides: "రైతు యూజర్ గైడ్‌లు",
            linkFaq: "తరచుగా అడిగే ప్రశ్నలు",
            linkInstallGuide: "మొబైల్ యాప్ ఇన్‌స్టాల్",
            askAssistant: "కృషి సహాయకుడిని అడగండి",
            installApp: "యాప్ ఇన్‌స్టాల్ చేయండి",
            farmerLogin: "రైతు లాగిన్",
            pilotFeedback: "అభిప్రాయం ఇవ్వండి",
            linkReportIssue: "సమస్యను నివేదించండి",
            linkPrivacy: "గోప్యతా విధానం",
            linkTerms: "నియమాలు & షరతులు",
            linkDisclaimerLabel: "నిరాకరణ (Disclaimer)",
            linkAbout: "కృషి వాణి గురించి",
            supportPhoneLabel: "ఫోన్",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ఇమెయిల్",
            supportAddressLabel: "కార్యాలయం",
            backToTop: "పైకి వెళ్ళండి",
            disclaimerText: "సలహా సూచన: వాతావరణం, పంట అలర్ట్‌లు మరియు AI సలహాలు సమాచారం కోసం మాత్రమే. కీలక నిర్ణయాలకు ముందు స్థానిక వ్యవసాయ అధికారిని సంప్రదించండి.",
            versionLabel: "KRISHI VAANI v1.11",
            policyClose: "మూసివేయండి",
            privacyModalTitle: "కృషి వాణి — గోప్యత & డేటా భద్రత",
            privacyModalBullets: [
                "స్థానిక వాతావరణం, పంట అలర్ట్‌లు, మండి ధరలు మరియు ఫామ్ అకౌంట్స్ కోసం అవసరమైన ఖాతా వివరాలను మాత్రమే కృషి వాణి సేకరిస్తుంది.",
                "చాట్, లిస్టింగ్ లేదా అభిప్రాయంలో పాస్‌వర్డ్‌లు, ఆధార్, OTP లేదా బ్యాంక్ వివరాలు ఎప్పుడూ ఇవ్వకండి.",
                "మీ అనుమతితో మాత్రమే గ్రామ వాతావరణం మరియు సమీప మండీలను చూపడానికి GPS లోకేషన్ ఉపయోగించబడుతుంది."
            ],
            termsModalTitle: "కృషి వాణి — వినియోగ నియమాలు",
            termsModalBullets: [
                "వాతావరణ అంచనాలు మరియు AI సూచనలు సమాచార సహాయం మాత్రమే—నిపుణుల సలహాకు ప్రత్యామ్నాయం కాదు.",
                "ప్రభుత్వ పథక లింకులు అధికారిక పోర్టళ్లకు వెళ్తాయి—ఎల్లప్పుడూ అధికారిక ప్రభుత్వ వెబ్‌సైట్‌లోనే దరఖాస్తు చేయండి.",
                "మార్కెట్‌ప్లేస్ లావాదేవీలకు ముందు పంట నాణ్యత, ధర మరియు చెల్లింపు వివరాలను స్వయంగా సరిచూసుకోండి."
            ],
            disclaimerModalTitle: "కృషి వాణి — వ్యవసాయ సలహా నిరాకరణ"
        },
        ta: {
            ctaEyebrow: "டிஜிட்டல் வேளாண் தளம்",
            ctaTitle: "ஒவ்வொரு இந்திய விவசாயிக்கும் சிறந்த தினசரி முடிவுகள்",
            ctaDesc: "உங்கள் விருப்ப மொழியில் உள்ளூர் வானிலை, நேரடி APMC மண்டி விலைகள், பயிர் எச்சரிக்கைகள் மற்றும் அரசுத் திட்டங்களைப் பெறுங்கள்.",
            ctaExploreMandi: "மண்டி விலைகள் பார்க்க",
            ctaOpenHelp: "உதவி மையத்தைத் திற",
            langSectionLabel: "மொழி",
            tagline: "வானிலை தகவல், நேரடி APMC மண்டி விலைகள், பயிர் எச்சரிக்கைகள் மற்றும் டிஜிட்டல் பண்ணைக் கணக்கு.",
            mission: "ஆறு இந்திய மொழிகளில் சரியான நேரத்தில் எளிய வேளாண் வழிகாட்டுதலுடன் விவசாயிகளை வலுப்படுத்த உருவாக்கப்பட்டது.",
            exploreHeading: "ஆராயுங்கள்",
            exploreNavAria: "கிருஷி வாணி வசதிகள்",
            resourcesHeading: "விவசாயி வளங்கள்",
            resourcesNavAria: "உதவி மற்றும் வழிகாட்டிகள்",
            supportHeading: "ஆதரவு",
            supportNavAria: "ஆதரவு மற்றும் சேவைகள்",
            legalHeading: "சட்டம் மற்றும் தகவல்",
            legalNavAria: "சட்ட மற்றும் தளம் தகவல்",
            linkDashboard: "டாஷ்போர்டு",
            linkWeather: "வானிலை",
            linkMarket: "மண்டி விலைகள்",
            linkCropAlerts: "பயிர் எச்சரிக்கைகள்",
            linkAlertGuard: "AlertGuard",
            linkChatbot: "AI உதவியாளர்",
            linkNews: "வேளாண் செய்திகள்",
            linkSubsidies: "அரசு மானியங்கள்",
            linkMarketplace: "சந்தை",
            linkFarmAccounts: "பண்ணைக் கணக்குகள்",
            linkHelpCentre: "உதவி மையம்",
            linkGettingStarted: "தொடங்குவது எப்படி",
            linkHowToUse: "கிருஷி வாணி பயன்பாடு",
            linkUserGuides: "விவசாயி வழிகாட்டிகள்",
            linkFaq: "அடிக்கடி கேட்கப்படும் கேள்விகள்",
            linkInstallGuide: "மொபைல் செயலி நிறுவுக",
            askAssistant: "கிருஷி உதவியாளரிடம் கேளுங்கள்",
            installApp: "செயலியை நிறுவுங்கள்",
            farmerLogin: "விவசாயி உள்நுழைவு",
            pilotFeedback: "கருத்து தெரிவிக்க",
            linkReportIssue: "சிக்கலைப் புகாரளிக்க",
            linkPrivacy: "தனியுரிமைக் கொள்கை",
            linkTerms: "விதிமுறைகள் & நிபந்தனைகள்",
            linkDisclaimerLabel: "பொறுப்புத் துறப்பு",
            linkAbout: "கிருஷி வாணி பற்றி",
            supportPhoneLabel: "தொலைபேசி",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "மின்னஞ்சல்",
            supportAddressLabel: "அலுவலகம்",
            backToTop: "மேலே செல்",
            disclaimerText: "வேளாண் தகவல் குறிப்பு: வானிலை, பயிர் எச்சரிக்கை மற்றும் AI ஆலோசனைகள் தகவலுக்காக மட்டுமே. முக்கிய முடிவுகளுக்கு முன் உள்ளூர் வேளாண் அலுவலரை அணுகவும்.",
            versionLabel: "KRISHI VAANI v1.11",
            policyClose: "மூடு",
            privacyModalTitle: "கிருஷி வாணி — தனியுரிமை & தரவு பாதுகாப்பு",
            privacyModalBullets: [
                "உள்ளூர் வானிலை, பயிர் எச்சரிக்கை, மண்டி விலை மற்றும் பண்ணைக் கணக்குகளுக்குத் தேவையான கணக்கு விவரங்களை மட்டுமே கிருஷி வாணி சேமிக்கிறது.",
                "உரையாடல், பதிவு அல்லது கருத்தில் கடவுச்சொல், ஆதார், OTP அல்லது வங்கி விவரங்களை எழுதாதீர்கள்.",
                "உங்கள் அனுமதியுடன் மட்டுமே கிராம வானிலை மற்றும் அருகிலுள்ள மண்டிகளைக் காட்ட GPS பயன்படுத்தப்படுகிறது."
            ],
            termsModalTitle: "கிருஷி வாணி — பயன்பாட்டு விதிமுறைகள்",
            termsModalBullets: [
                "வானிலை மற்றும் AI வழிகாட்டுதல்கள் தகவலுக்காக மட்டுமே—அவை சான்றளிக்கப்பட்ட வேளாண் நிபுணர் ஆலோசனைக்கு மாற்றல்ல.",
                "அரசுத் திட்ட இணைப்புகள் அதிகாரப்பூர்வ அரசு இணையதளங்களுக்குச் செல்கின்றன—அங்கே மட்டுமே விண்ணப்பிக்கவும்.",
                "சந்தை பரிவர்த்தனைகளுக்கு முன் விலை, அளவு மற்றும் விவரங்களை நீங்களே உறுதிப்படுத்தவும்."
            ],
            disclaimerModalTitle: "கிருஷி வாணி — வேளாண் ஆலோசனை பொறுப்புத் துறப்பு"
        },
        ml: {
            ctaEyebrow: "ഡിജിറ്റൽ കാർഷിക വേദി",
            ctaTitle: "ഓരോ ഇന്ത്യൻ കർഷകനും മികച്ച ദൈനംദിന തീരുമാനങ്ങൾ",
            ctaDesc: "നിങ്ങളുടെ ഇഷ്ട ഭാഷയിൽ പ്രാദേശിക കാലാവസ്ഥാ പ്രവചനം, തത്സമയ APMC മണ്ഡി വിലകൾ, വിള മുന്നറിയിപ്പുകൾ, സർക്കാർ പദ്ധതികൾ എന്നിവ നേടൂ.",
            ctaExploreMandi: "മണ്ഡി വിലകൾ കാണുക",
            ctaOpenHelp: "സഹായ കേന്ദ്രം തുറക്കുക",
            langSectionLabel: "ഭാഷ",
            tagline: "കാലാവസ്ഥാ വിവരം, തത്സമയ APMC മണ്ഡി നിരക്കുകൾ, വിള മുന്നറിയിപ്പുകൾ, ഡിജിറ്റൽ ഫാം അക്കൗണ്ട്സ്.",
            mission: "ആറ് ഇന്ത്യൻ ഭാഷകളിൽ കൃത്യസമയത്തും ലളിതവുമായ കാർഷിക നിർദ്ദേശങ്ങളിലൂടെ കർഷകരെ ശാക്തീകരിക്കാൻ നിർമ്മിച്ചത്.",
            exploreHeading: "പര്യവേക്ഷണം",
            exploreNavAria: "കൃഷി വാണി സൗകര്യങ്ങൾ",
            resourcesHeading: "കർഷക വിഭവങ്ങൾ",
            resourcesNavAria: "സഹായവും ഗൈഡുകളും",
            supportHeading: "പിന്തുണ",
            supportNavAria: "പിന്തുണയും സേവനങ്ങളും",
            legalHeading: "നിയമവും വിവരങ്ങളും",
            legalNavAria: "നിയമപരമായ വിവരങ്ങൾ",
            linkDashboard: "ഡാഷ്‌ബോർഡ്",
            linkWeather: "കാലാവസ്ഥ",
            linkMarket: "മണ്ഡി വിലകൾ",
            linkCropAlerts: "വിള മുന്നറിയിപ്പുകൾ",
            linkAlertGuard: "AlertGuard",
            linkChatbot: "AI ചാറ്റ്ബോട്ട്",
            linkNews: "കാർഷിക വാർത്തകൾ",
            linkSubsidies: "സർക്കാർ സബ്സിഡികൾ",
            linkMarketplace: "മാർക്കറ്റ്പ്ലേസ്",
            linkFarmAccounts: "ഫാം അക്കൗണ്ട്സ്",
            linkHelpCentre: "സഹായ കേന്ദ്രം",
            linkGettingStarted: "എങ്ങനെ തുടങ്ങാം",
            linkHowToUse: "കൃഷി വാണി ഉപയോഗ രീതി",
            linkUserGuides: "കർഷക യൂസർ ഗൈഡ്",
            linkFaq: "പതിവ് ചോദ്യങ്ങൾ",
            linkInstallGuide: "മൊബൈൽ ആപ്പ് ഇൻസ്റ്റാൾ",
            askAssistant: "കൃഷി സഹായിയോട് ചോദിക്കുക",
            installApp: "ആപ്പ് ഇൻസ്റ്റാൾ ചെയ്യുക",
            farmerLogin: "കർഷക ലോഗിൻ",
            pilotFeedback: "അഭിപ്രായം നൽകുക",
            linkReportIssue: "പ്രശ്നം അറിയിക്കുക",
            linkPrivacy: "സ്വകാര്യതാ നയം",
            linkTerms: "വ്യവസ്ഥകളും നിബന്ധനകളും",
            linkDisclaimerLabel: "നിരാകരണം",
            linkAbout: "കൃഷി വാണിയെക്കുറിച്ച്",
            supportPhoneLabel: "ഫോൺ",
            supportWhatsAppLabel: "WhatsApp",
            supportEmailLabel: "ഇമെയിൽ",
            supportAddressLabel: "ഓഫീസ്",
            backToTop: "മുകളിലേക്ക്",
            disclaimerText: "കാർഷിക ഉപദേശ അറിയിപ്പ്: കാലാവസ്ഥ, വിള മുന്നറിയിപ്പുകൾ, AI നിർദ്ദേശങ്ങൾ എന്നിവ വിവരങ്ങൾക്കായി മാത്രം. പ്രധാന തീരുമാനങ്ങൾക്ക് മുമ്പ് പ്രാദേശിക കൃഷി ഓഫീസറെ സമീപിക്കുക.",
            versionLabel: "KRISHI VAANI v1.11",
            policyClose: "അടയ്ക്കുക",
            privacyModalTitle: "കൃഷി വാണി — സ്വകാര്യതയും ഡാറ്റാ സുരക്ഷയും",
            privacyModalBullets: [
                "പ്രാദേശിക കാലാവസ്ഥ, വിള മുന്നറിയിപ്പ്, മണ്ഡി വില, ഫാം അക്കൗണ്ട്സ് എന്നിവ നൽകാൻ ആവശ്യമായ അക്കൗണ്ട് വിവരങ്ങൾ മാത്രമാണ് ശേഖരിക്കുന്നത്.",
                "ചാറ്റിലോ ലിസ്റ്റിംഗിലോ ഫീഡ്‌ബാക്കിലോ പാസ്‌വേഡ്, ആധാർ, OTP, ബാങ്ക് വിവരങ്ങൾ എന്നിവ ഒരിക്കലും നൽകരുത്.",
                "നിങ്ങളുടെ അനുമതിയോടെ മാത്രമേ ഗ്രാമ കാലാവസ്ഥയ്ക്കും സമീപ വിപണികൾക്കുമായി GPS ഉപയോഗിക്കുകയുള്ളൂ."
            ],
            termsModalTitle: "കൃഷി വാണി — ഉപയോഗ നിബന്ധനകൾ",
            termsModalBullets: [
                "കാലാവസ്ഥയും AI നിർദ്ദേശങ്ങളും വിവര സഹായം മാത്രമാണ്—കാർഷിക വിദഗ്ധന്റെ അഭിപ്രായത്തിന് പകരമല്ല.",
                "സർക്കാർ പദ്ധതി ലിങ്കുകൾ ഔദ്യോഗിക സർക്കാർ പോർട്ടലുകളിലേക്കാണ്—അപേക്ഷകൾ അവിടെത്തന്നെ നൽകുക.",
                "മാർക്കറ്റ്പ്ലേസ് ഇടപാടുകൾക്ക് മുമ്പ് ഉൽപ്പന്ന ഗുണനിലവാരവും വിലയും സ്വയം ഉറപ്പുവരുത്തുക."
            ],
            disclaimerModalTitle: "കൃഷി വാണി — കാർഷിക ഉപദേശ നിരാകരണം"
        }
    };

    const LANG_ITEMS = [
        { code: 'en', native: 'English' },
        { code: 'hi', native: 'हिंदी' },
        { code: 'kn', native: 'ಕನ್ನಡ' },
        { code: 'te', native: 'తెలుగు' },
        { code: 'ta', native: 'தமிழ்' },
        { code: 'ml', native: 'മലയാളം' }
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
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function isFeedbackLinkVisible(config) {
        if (config && typeof config.feedbackUrl === 'string' && config.feedbackUrl.trim()) {
            return true;
        }
        try {
            const host = String(window.location.hostname || '').toLowerCase();
            // Hide on live Production domain until Pilot Feedback feature + DB migration 009 are released there
            if (host === 'krishi-vaanii.vercel.app' || host === 'krishi-vaani-iota.vercel.app') {
                return false;
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    function buildFooterHtml() {
        const lang = getCurrentLang();
        const t = FOOTER_I18N[lang] || FOOTER_I18N.en;
        const config = (window.FOOTER_CONFIG && typeof window.FOOTER_CONFIG === 'object') ? window.FOOTER_CONFIG : {};
        const currentYear = new Date().getFullYear();
        const orgDisplayName = config.orgName && config.orgName.trim() ? escapeHtml(config.orgName.trim()) : 'Krishi Vaani';

        const langOptionsHtml = LANG_ITEMS.map((item) => {
            const isSelected = (item.code === lang) ? 'selected' : '';
            return `<option value="${item.code}" ${isSelected}>${item.native}</option>`;
        }).join('');

        // B. Explore (10 real features mapped cleanly to verified pages)
        const exploreLinksHtml = `
            <li class="kv-footer-item"><a href="dashboard.html" class="kv-footer-link" data-footer-key="linkDashboard">${ICONS.dashboard}<span>${t.linkDashboard}</span></a></li>
            <li class="kv-footer-item"><a href="dashboard.html" class="kv-footer-link" data-footer-key="linkWeather">${ICONS.weather}<span>${t.linkWeather}</span></a></li>
            <li class="kv-footer-item"><a href="marketplace.html" class="kv-footer-link" data-footer-key="linkMarket">${ICONS.market}<span>${t.linkMarket}</span></a></li>
            <li class="kv-footer-item"><a href="crop-alerts.html" class="kv-footer-link" data-footer-key="linkCropAlerts">${ICONS.cropAlerts}<span>${t.linkCropAlerts}</span></a></li>
            <li class="kv-footer-item"><a href="alert-guard.html" class="kv-footer-link" data-footer-key="linkAlertGuard">${ICONS.alertGuard}<span>${t.linkAlertGuard}</span></a></li>
            <li class="kv-footer-item"><button type="button" class="kv-footer-link" id="kvFooterExploreChatLink" data-footer-chat="1" data-footer-key="linkChatbot">${ICONS.assistant}<span>${t.linkChatbot}</span></button></li>
            <li class="kv-footer-item"><a href="news.html" class="kv-footer-link" data-footer-key="linkNews">${ICONS.news}<span>${t.linkNews}</span></a></li>
            <li class="kv-footer-item"><a href="subsidies.html" class="kv-footer-link" data-footer-key="linkSubsidies">${ICONS.subsidy}<span>${t.linkSubsidies}</span></a></li>
            <li class="kv-footer-item"><a href="marketplace.html" class="kv-footer-link" data-footer-key="linkMarketplace">${ICONS.store}<span>${t.linkMarketplace}</span></a></li>
            <li class="kv-footer-item"><a href="farm-accounts.html" class="kv-footer-link" data-footer-key="linkFarmAccounts">${ICONS.ledger}<span>${t.linkFarmAccounts}</span></a></li>
        `;

        // C. Farmer Resources (6 verified Help Centre entry points)
        const resourcesLinksHtml = `
            <li class="kv-footer-item"><a href="help.html" class="kv-footer-link" id="kvFooterHelpLink" data-footer-key="linkHelpCentre">${ICONS.help}<span>${t.linkHelpCentre}</span></a></li>
            <li class="kv-footer-item"><a href="help.html#getting-started" class="kv-footer-link" data-footer-key="linkGettingStarted">${ICONS.seedling}<span>${t.linkGettingStarted}</span></a></li>
            <li class="kv-footer-item"><a href="help.html#topic-farmer-dashboard" class="kv-footer-link" data-footer-key="linkHowToUse">${ICONS.doc}<span>${t.linkHowToUse}</span></a></li>
            <li class="kv-footer-item"><a href="help.html#topic-registration-login" class="kv-footer-link" data-footer-key="linkUserGuides">${ICONS.doc}<span>${t.linkUserGuides}</span></a></li>
            <li class="kv-footer-item"><a href="help.html#topic-mandi-prices" class="kv-footer-link" data-footer-key="linkFaq">${ICONS.info}<span>${t.linkFaq}</span></a></li>
            <li class="kv-footer-item"><a href="help.html#topic-pwa-install" class="kv-footer-link" data-footer-key="linkInstallGuide">${ICONS.install}<span>${t.linkInstallGuide}</span></a></li>
        `;

        // Conditional Feedback availability check reused for both Support column and mobile priority CTAs
        const showFeedback = isFeedbackLinkVisible(config);
        const feedbackHref = (config.feedbackUrl && config.feedbackUrl.trim()) ? config.feedbackUrl.trim() : 'feedback.html';

        // D. Support (Real assistant, install, login, conditional feedback & verified config details only)
        let supportItemsHtml = `
            <li class="kv-footer-item">
                <button type="button" class="kv-footer-link" id="kvFooterAssistantLink" data-footer-chat="1" data-footer-key="askAssistant">
                    ${ICONS.assistant}<span>${t.askAssistant}</span>
                </button>
            </li>
            <li class="kv-footer-item">
                <a href="login.html" class="kv-footer-link" data-footer-key="farmerLogin">
                    ${ICONS.login}<span>${t.farmerLogin}</span>
                </a>
            </li>
        `;

        if (showFeedback) {
            supportItemsHtml += `
                <li class="kv-footer-item">
                    <a href="${escapeHtml(feedbackHref)}" class="kv-footer-link" id="kvFooterFeedbackLink" data-footer-key="pilotFeedback">
                        ${ICONS.feedback}<span>${t.pilotFeedback}</span>
                    </a>
                </li>
            `;
        }

        if (config.reportIssueUrl && config.reportIssueUrl.trim()) {
            supportItemsHtml += `
                <li class="kv-footer-item">
                    <a href="${escapeHtml(config.reportIssueUrl.trim())}" class="kv-footer-link" data-footer-key="linkReportIssue">
                        ${ICONS.info}<span>${t.linkReportIssue}</span>
                    </a>
                </li>
            `;
        }

        if (config.supportPhone && config.supportPhone.trim()) {
            const phone = config.supportPhone.trim();
            const cleanTel = phone.replace(/[^+\d]/g, '');
            supportItemsHtml += `<li class="kv-footer-item"><a href="tel:${escapeHtml(cleanTel)}" class="kv-footer-link">${ICONS.phone}<span><span data-footer-key="supportPhoneLabel">${t.supportPhoneLabel}</span>: ${escapeHtml(phone)}</span></a></li>`;
        }
        if (config.whatsappNumber && config.whatsappNumber.trim()) {
            const wa = config.whatsappNumber.replace(/[^0-9]/g, '');
            supportItemsHtml += `<li class="kv-footer-item"><a href="https://wa.me/${wa}" class="kv-footer-link" target="_blank" rel="noopener noreferrer">${ICONS.whatsapp}<span><span data-footer-key="supportWhatsAppLabel">${t.supportWhatsAppLabel}</span>: ${escapeHtml(config.whatsappNumber.trim())}</span></a></li>`;
        }
        if (config.supportEmail && config.supportEmail.trim()) {
            const email = config.supportEmail.trim();
            supportItemsHtml += `<li class="kv-footer-item"><a href="mailto:${escapeHtml(email)}" class="kv-footer-link">${ICONS.email}<span><span data-footer-key="supportEmailLabel">${t.supportEmailLabel}</span>: ${escapeHtml(email)}</span></a></li>`;
        }
        if (config.officeAddress && config.officeAddress.trim()) {
            supportItemsHtml += `<li class="kv-footer-item kv-footer-item-text">${ICONS.address}<span>${escapeHtml(config.officeAddress.trim())}</span></li>`;
        }

        // E. Legal & Information (Verified URLs if configured, or factual accessible in-footer policy dialogs)
        const hasPrivacy = Boolean(config.privacyUrl && config.privacyUrl.trim());
        const hasTerms = Boolean(config.termsUrl && config.termsUrl.trim());

        const privacyControl = hasPrivacy
            ? `<a href="${escapeHtml(config.privacyUrl.trim())}" class="kv-footer-link" data-footer-key="linkPrivacy">${ICONS.shield}<span>${t.linkPrivacy}</span></a>`
            : `<button type="button" class="kv-footer-link" data-footer-policy="privacy" data-footer-key="linkPrivacy">${ICONS.shield}<span>${t.linkPrivacy}</span></button>`;

        const termsControl = hasTerms
            ? `<a href="${escapeHtml(config.termsUrl.trim())}" class="kv-footer-link" data-footer-key="linkTerms">${ICONS.doc}<span>${t.linkTerms}</span></a>`
            : `<button type="button" class="kv-footer-link" data-footer-policy="terms" data-footer-key="linkTerms">${ICONS.doc}<span>${t.linkTerms}</span></button>`;

        const legalLinksHtml = `
            <li class="kv-footer-item">${privacyControl}</li>
            <li class="kv-footer-item">${termsControl}</li>
            <li class="kv-footer-item"><button type="button" class="kv-footer-link" data-footer-policy="disclaimer" data-footer-key="linkDisclaimerLabel">${ICONS.info}<span>${t.linkDisclaimerLabel}</span></button></li>
            <li class="kv-footer-item"><a href="index.html#about" class="kv-footer-link" data-footer-key="linkAbout">${ICONS.seedling}<span>${t.linkAbout}</span></a></li>
        `;

        // Verified Social Media links ONLY when explicitly populated in FOOTER_CONFIG
        const socialEntries = [
            ['youtube', 'YT', 'YouTube'],
            ['facebook', 'FB', 'Facebook'],
            ['instagram', 'IG', 'Instagram'],
            ['x', 'X', 'X']
        ].filter(([k]) => config.socialLinks && typeof config.socialLinks[k] === 'string' && config.socialLinks[k].trim());

        const socialsHtml = socialEntries.length
            ? `<div class="kv-footer-socials" aria-label="Official Social Links">${socialEntries.map(([k, code, name]) =>
                `<a href="${escapeHtml(config.socialLinks[k].trim())}" class="kv-footer-social-link" target="_blank" rel="noopener noreferrer" aria-label="${name}">${code}</a>`
            ).join('')}</div>`
            : '';

        return `
            <div class="kv-footer-bg-waves" aria-hidden="true">
                <div class="kv-footer-waves-track">
                    <svg class="kv-footer-wave-svg" viewBox="0 0 2880 180" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M0,64 C240,115 480,26 720,72 C960,115 1200,32 1440,64 C1680,115 1920,26 2160,72 C2400,115 2640,32 2880,64 L2880,180 L0,180 Z" fill="var(--kv-ft-wave-1)"/>
                        <path d="M0,92 C300,45 600,122 900,66 C1200,105 1350,54 1440,92 C1740,45 2040,122 2340,66 C2640,105 2790,54 2880,92 L2880,180 L0,180 Z" fill="var(--kv-ft-wave-2)"/>
                        <path d="M0,118 C220,86 500,138 760,105 C1060,66 1300,126 1440,118 C1660,86 1940,138 2200,105 C2500,66 2740,126 2880,118 L2880,180 L0,180 Z" fill="var(--kv-ft-wave-3)"/>
                    </svg>
                </div>
            </div>

            <div class="kv-footer-container">
                <!-- Closing Empowerment CTA Band -->
                <div class="kv-footer-cta-band">
                    <div class="kv-footer-cta-copy">
                        <div class="kv-footer-cta-eyebrow">${ICONS.seedling}<span data-footer-key="ctaEyebrow">${t.ctaEyebrow}</span></div>
                        <h2 class="kv-footer-cta-title" data-footer-key="ctaTitle">${t.ctaTitle}</h2>
                        <p class="kv-footer-cta-desc" data-footer-key="ctaDesc">${t.ctaDesc}</p>
                    </div>
                    <div class="kv-footer-cta-actions">
                        <a href="marketplace.html" class="kv-footer-cta-btn kv-footer-cta-btn-primary">
                            ${ICONS.market}<span data-footer-key="ctaExploreMandi">${t.ctaExploreMandi}</span>
                        </a>
                        <a href="help.html" class="kv-footer-cta-btn kv-footer-cta-btn-secondary">
                            ${ICONS.help}<span data-footer-key="ctaOpenHelp">${t.ctaOpenHelp}</span>
                        </a>
                    </div>
                </div>

                <!-- 5-Section Enterprise Directory Grid -->
                <div class="kv-footer-grid">
                    <!-- A. Brand Section -->
                    <div class="kv-footer-col kv-footer-brand-col">
                        <a href="index.html" class="kv-footer-brand-row" aria-label="Krishi Vaani Home">
                            <span class="kv-footer-logo-badge">
                                <img src="/assets/images/logo.png" alt="Krishi Vaani logo" width="22" height="22" class="kv-footer-logo" onerror="this.style.display='none'">
                            </span>
                            <span class="kv-footer-brand-name">KRISHI <span>VAANI</span></span>
                        </a>
                        <p class="kv-footer-tagline" data-footer-key="tagline">${t.tagline}</p>
                        <p class="kv-footer-mission" data-footer-key="mission">${t.mission}</p>

                        <!-- Dedicated Mobile Priority CTAs (<600px): Help Centre, Ask Krishi Assistant, conditional Feedback -->
                        <div class="kv-footer-mobile-actions" role="group" aria-label="${t.resourcesNavAria}">
                            <a href="help.html" class="kv-footer-mobile-cta kv-footer-mobile-cta-primary" id="kvFooterMobileHelpBtn" data-footer-key="linkHelpCentre">
                                ${ICONS.help}<span>${t.linkHelpCentre}</span>
                            </a>
                            <div class="kv-footer-mobile-cta-row${showFeedback ? '' : ' kv-footer-mobile-cta-row-single'}">
                                <button type="button" class="kv-footer-mobile-cta kv-footer-mobile-cta-secondary" id="kvFooterMobileChatBtn" data-footer-chat="1" data-footer-key="askAssistant">
                                    ${ICONS.assistant}<span>${t.askAssistant}</span>
                                </button>
                                ${showFeedback ? `<a href="${escapeHtml(feedbackHref)}" class="kv-footer-mobile-cta kv-footer-mobile-cta-secondary" id="kvFooterMobileFeedbackLink" data-footer-key="pilotFeedback">${ICONS.feedback}<span>${t.pilotFeedback}</span></a>` : ''}
                            </div>
                        </div>

                        <div class="kv-footer-controls-stack">
                            <div class="kv-footer-lang-wrap">
                                <label for="kvFooterLangSelect" class="kv-footer-lang-label" id="kvFooterLangLabel">
                                    ${ICONS.globe}
                                    <span data-footer-key="langSectionLabel">${t.langSectionLabel}</span>
                                </label>
                                <select id="kvFooterLangSelect" class="kv-footer-lang-select" aria-labelledby="kvFooterLangLabel">
                                    ${langOptionsHtml}
                                </select>
                            </div>
                            <button type="button" class="kv-footer-install-pill" id="kvInstallAppBtn" data-footer-key="installApp">
                                ${ICONS.install}<span>${t.installApp}</span>
                            </button>
                        </div>
                    </div>

                    <!-- B. Explore Section (Desktop column / Mobile accessible accordion) -->
                    <div class="kv-footer-col kv-footer-acc-section" id="kvFooterColExplore">
                        <h3 class="kv-footer-title kv-footer-acc-heading">
                            <button type="button" class="kv-footer-acc-trigger" id="kvFooterAccBtnExplore" aria-expanded="false" aria-controls="kvFooterPanelExplore" data-footer-acc="explore">
                                <span data-footer-key="exploreHeading">${t.exploreHeading}</span>
                                <span class="kv-footer-acc-chevron" aria-hidden="true">${ICONS.chevronDown}</span>
                            </button>
                        </h3>
                        <div class="kv-footer-acc-panel" id="kvFooterPanelExplore" role="region" aria-labelledby="kvFooterAccBtnExplore">
                            <nav aria-label="${t.exploreNavAria}">
                                <ul class="kv-footer-links kv-footer-links-compact">
                                    ${exploreLinksHtml}
                                </ul>
                            </nav>
                        </div>
                    </div>

                    <!-- C. Farmer Resources Section (Desktop column / Mobile accessible accordion) -->
                    <div class="kv-footer-col kv-footer-acc-section" id="kvFooterColResources">
                        <h3 class="kv-footer-title kv-footer-acc-heading">
                            <button type="button" class="kv-footer-acc-trigger" id="kvFooterAccBtnResources" aria-expanded="false" aria-controls="kvFooterPanelResources" data-footer-acc="resources">
                                <span data-footer-key="resourcesHeading">${t.resourcesHeading}</span>
                                <span class="kv-footer-acc-chevron" aria-hidden="true">${ICONS.chevronDown}</span>
                            </button>
                        </h3>
                        <div class="kv-footer-acc-panel" id="kvFooterPanelResources" role="region" aria-labelledby="kvFooterAccBtnResources">
                            <nav aria-label="${t.resourcesNavAria}">
                                <ul class="kv-footer-links">
                                    ${resourcesLinksHtml}
                                </ul>
                            </nav>
                        </div>
                    </div>

                    <!-- D. Support Section (Desktop column / Mobile accessible accordion) -->
                    <div class="kv-footer-col kv-footer-acc-section" id="kvFooterSupportCol">
                        <h3 class="kv-footer-title kv-footer-acc-heading">
                            <button type="button" class="kv-footer-acc-trigger" id="kvFooterAccBtnSupport" aria-expanded="false" aria-controls="kvFooterPanelSupport" data-footer-acc="support">
                                <span data-footer-key="supportHeading">${t.supportHeading}</span>
                                <span class="kv-footer-acc-chevron" aria-hidden="true">${ICONS.chevronDown}</span>
                            </button>
                        </h3>
                        <div class="kv-footer-acc-panel" id="kvFooterPanelSupport" role="region" aria-labelledby="kvFooterAccBtnSupport">
                            <nav aria-label="${t.supportNavAria}">
                                <ul class="kv-footer-links">
                                    ${supportItemsHtml}
                                </ul>
                            </nav>
                        </div>
                    </div>

                    <!-- E. Legal & Information Section (Desktop column / Mobile accessible accordion) -->
                    <div class="kv-footer-col kv-footer-acc-section" id="kvFooterColLegal">
                        <h3 class="kv-footer-title kv-footer-acc-heading">
                            <button type="button" class="kv-footer-acc-trigger" id="kvFooterAccBtnLegal" aria-expanded="false" aria-controls="kvFooterPanelLegal" data-footer-acc="legal">
                                <span data-footer-key="legalHeading">${t.legalHeading}</span>
                                <span class="kv-footer-acc-chevron" aria-hidden="true">${ICONS.chevronDown}</span>
                            </button>
                        </h3>
                        <div class="kv-footer-acc-panel" id="kvFooterPanelLegal" role="region" aria-labelledby="kvFooterAccBtnLegal">
                            <nav aria-label="${t.legalNavAria}">
                                <ul class="kv-footer-links">
                                    ${legalLinksHtml}
                                </ul>
                            </nav>
                            <div class="kv-footer-disclaimer-box" id="kvFooterDisclaimer" data-footer-key="disclaimerText">${t.disclaimerText}</div>
                        </div>
                    </div>
                </div>

                <!-- Bottom Bar: Copyright, Version, Verified Socials & Back to Top -->
                <div class="kv-footer-bottom-bar">
                    <div class="kv-footer-copy-left">
                        <span>&copy; ${currentYear} ${orgDisplayName}</span>
                        <span class="kv-footer-divider" aria-hidden="true">&middot;</span>
                        <span class="kv-footer-version-pill" data-footer-key="versionLabel">${t.versionLabel}</span>
                    </div>
                    <div class="kv-footer-bottom-right">
                        ${socialsHtml}
                        <button type="button" class="kv-footer-back-top" id="kvFooterBackToTop" data-footer-key="backToTop">
                            ${ICONS.arrowUp}<span>${t.backToTop}</span>
                        </button>
                    </div>
                </div>
            </div>

            <!-- Accessible Legal / Privacy / Disclaimer Modal -->
            <div class="kv-footer-policy-backdrop" id="kvFooterPolicyModal" role="dialog" aria-modal="true" aria-labelledby="kvFooterPolicyTitle">
                <div class="kv-footer-policy-dialog">
                    <div class="kv-footer-policy-head">
                        <h4 id="kvFooterPolicyTitle"></h4>
                        <button type="button" class="kv-footer-policy-close" id="kvFooterPolicyCloseX" aria-label="${t.policyClose}">&times;</button>
                    </div>
                    <div class="kv-footer-policy-body" id="kvFooterPolicyBody"></div>
                    <button type="button" class="kv-footer-policy-ok" id="kvFooterPolicyOkBtn">${t.policyClose}</button>
                </div>
            </div>
        `;
    }

    function openPolicyModal(kind) {
        const modal = document.getElementById('kvFooterPolicyModal');
        const titleEl = document.getElementById('kvFooterPolicyTitle');
        const bodyEl = document.getElementById('kvFooterPolicyBody');
        if (!modal || !titleEl || !bodyEl) return;

        const t = FOOTER_I18N[getCurrentLang()] || FOOTER_I18N.en;
        if (kind === 'privacy') {
            titleEl.textContent = t.privacyModalTitle;
            bodyEl.innerHTML = `<ul>${(t.privacyModalBullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`;
        } else if (kind === 'terms') {
            titleEl.textContent = t.termsModalTitle;
            bodyEl.innerHTML = `<ul>${(t.termsModalBullets || []).map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`;
        } else {
            titleEl.textContent = t.disclaimerModalTitle;
            bodyEl.innerHTML = `<p style="margin:0;">${escapeHtml(t.disclaimerText)}</p>`;
        }
        modal.classList.add('is-open');
        const closeBtn = document.getElementById('kvFooterPolicyCloseX');
        if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus();
    }

    function closePolicyModal() {
        const modal = document.getElementById('kvFooterPolicyModal');
        if (modal) modal.classList.remove('is-open');
    }

    function wireFooterEvents() {
        const footerEl = document.getElementById('krishiFooter');
        if (!footerEl) return;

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

        footerEl.querySelectorAll('[data-footer-chat]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                if (typeof window.toggleChat === 'function') {
                    window.toggleChat();
                } else {
                    const fab = document.getElementById('chatFab') || document.getElementById('chatbotToggle') || document.querySelector('.fab');
                    if (fab) fab.click();
                    else window.location.href = 'dashboard.html';
                }
            });
        });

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
                    window.location.href = 'help.html#topic-pwa-install';
                }
            });
        }

        const backTopBtn = document.getElementById('kvFooterBackToTop');
        if (backTopBtn) {
            backTopBtn.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }

        footerEl.querySelectorAll('[data-footer-policy]').forEach((btn) => {
            btn.addEventListener('click', () => {
                openPolicyModal(btn.getAttribute('data-footer-policy'));
            });
        });

        const modal = document.getElementById('kvFooterPolicyModal');
        document.getElementById('kvFooterPolicyCloseX')?.addEventListener('click', closePolicyModal);
        document.getElementById('kvFooterPolicyOkBtn')?.addEventListener('click', closePolicyModal);
        modal?.addEventListener('click', (e) => {
            if (e.target === modal) closePolicyModal();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && modal && modal.classList.contains('is-open')) {
                closePolicyModal();
            }
        });

        // Accessible Mobile Accordions (< 600px) & Bottom Nav Clearance Detection
        const accState = { explore: false, resources: false, support: false, legal: false };
        const accTriggers = Array.from(footerEl.querySelectorAll('.kv-footer-acc-trigger'));
        const mobileMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 599px)') : null;

        function isMobileAccordionViewport() {
            if (mobileMq) return mobileMq.matches;
            return (window.innerWidth || 1024) < 600;
        }

        function syncAccordionState() {
            const mobileMode = isMobileAccordionViewport();
            accTriggers.forEach((btn) => {
                const key = btn.getAttribute('data-footer-acc');
                const panelId = btn.getAttribute('aria-controls');
                const panel = panelId ? document.getElementById(panelId) : null;
                if (mobileMode) {
                    const expanded = Boolean(accState[key]);
                    btn.removeAttribute('tabindex');
                    btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
                    if (panel) panel.hidden = !expanded;
                } else {
                    btn.setAttribute('tabindex', '-1');
                    btn.setAttribute('aria-expanded', 'true');
                    if (panel) panel.hidden = false;
                }
            });
        }

        function syncBottomNavClearance() {
            const hasBottomNav = Boolean(document.querySelector('.kv-mobile-bottom-nav, #kvMobileBottomNav'));
            if (footerEl.classList && typeof footerEl.classList.toggle === 'function') {
                footerEl.classList.toggle('kv-footer-has-bottom-nav', hasBottomNav);
            }
        }

        accTriggers.forEach((btn, idx) => {
            btn.addEventListener('click', () => {
                if (!isMobileAccordionViewport()) return;
                const key = btn.getAttribute('data-footer-acc');
                accState[key] = !accState[key];
                syncAccordionState();
            });

            btn.addEventListener('keydown', (e) => {
                if (!isMobileAccordionViewport()) return;
                let nextIdx = -1;
                if (e.key === 'ArrowDown') nextIdx = (idx + 1) % accTriggers.length;
                else if (e.key === 'ArrowUp') nextIdx = (idx - 1 + accTriggers.length) % accTriggers.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = accTriggers.length - 1;
                if (nextIdx >= 0) {
                    e.preventDefault();
                    accTriggers[nextIdx].focus();
                }
            });
        });

        if (mobileMq && typeof mobileMq.addEventListener === 'function') {
            mobileMq.addEventListener('change', syncAccordionState);
        } else {
            window.addEventListener('resize', syncAccordionState);
        }

        syncAccordionState();
        syncBottomNavClearance();
        setTimeout(syncBottomNavClearance, 250);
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

        const langSelect = footerEl.querySelector('#kvFooterLangSelect');
        if (langSelect && langSelect.value !== newLang) {
            langSelect.value = newLang;
        }

        footerEl.querySelectorAll('[data-footer-key]').forEach((el) => {
            const key = el.getAttribute('data-footer-key');
            if (!t[key]) return;
            const span = el.querySelector(':scope > span');
            if (span) {
                span.textContent = t[key];
            } else {
                el.textContent = t[key];
            }
        });

        const okBtn = document.getElementById('kvFooterPolicyOkBtn');
        if (okBtn && t.policyClose) okBtn.textContent = t.policyClose;
    }

    window.renderKrishiFooter = renderFooter;
    window.updateKrishiFooterLanguage = updateFooterLanguage;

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
