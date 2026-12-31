// =============================================================
// KRISHI VAANI — Multi-Language In-App Notification Center & FCM Client
// Redesigned with unified accessible component, group deduplication,
// multi-language support (en, hi, kn, te, ta, ml), and strict sanitization.
// =============================================================

// -------------------------------------------------------------
// 1. Translations Dictionary (6 Languages)
// -------------------------------------------------------------
const NOTIF_I18N = {
    en: {
        title: 'Alerts & Notifications',
        markAllRead: 'Mark all read',
        alertsOn: 'Alerts on',
        turnOnAlerts: 'Turn on alerts',
        pushOffText: 'Turn on live alerts for instant weather warnings.',
        pushBlockedText: 'Alerts are blocked in browser.',
        pushBlockedHint: 'Enable in browser settings',
        all: 'All',
        weather: 'Weather',
        crops: 'Crops',
        market: 'Market',
        schemes: 'Schemes',
        critical: 'Critical',
        warning: 'Warning',
        advisory: 'Advisory',
        info: 'Info',
        noAlerts: 'No notifications yet',
        noAlertsSub: 'You are all caught up!',
        emptyTitle: 'No notifications yet',
        emptySub: 'You are all caught up!',
        loadMore: 'Load more',
        retry: 'Retry',
        errorLoading: 'Failed to load notifications.',
        timesLatest: '{count} times, latest {time}',
        justNow: 'just now',
        mAgo: '{min}m ago',
        hAgo: '{hours}h ago',
        viewAlerts: 'View Alerts',
        openMandi: 'Open Mandi',
        readNews: 'Read News',
        open: 'Open',
        alertsEnabledToast: '✅ Live alerts enabled!',
        defaultAlertTitle: '🌾 Krishi Vaani Alert',
        pushNotSupported: 'Push notifications not supported',
        signInRequired: 'Please sign in to view your alert history.',
        closeLabel: 'Close',
        unreadLabel: 'Unread',
        alertFallbackTitle: 'Alert'
    },
    kn: {
        title: 'ಅಲರ್ಟ್‌ಗಳು ಮತ್ತು ಸೂಚನೆಗಳು',
        markAllRead: 'ಎಲ್ಲವನ್ನೂ ಓದಿದಂತೆ ಗುರುತಿಸಿ',
        alertsOn: 'ಅಲರ್ಟ್‌ಗಳು ಆನ್ ಆಗಿವೆ',
        turnOnAlerts: 'ಅಲರ್ಟ್‌ಗಳನ್ನು ಆನ್ ಮಾಡಿ',
        pushOffText: 'ಹವಾಮಾನ ಮತ್ತು ಮಾರುಕಟ್ಟೆ ಎಚ್ಚರಿಕೆಗಳಿಗೆ ಲೈವ್ ಅಲರ್ಟ್‌ಗಳನ್ನು ಆನ್ ಮಾಡಿ.',
        pushBlockedText: 'ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಅಲರ್ಟ್‌ಗಳನ್ನು ನಿರ್ಬಂಧಿಸಲಾಗಿದೆ.',
        pushBlockedHint: 'ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್ಸ್‌ನಲ್ಲಿ ಸಕ್ರಿಯಗೊಳಿಸಿ',
        all: 'ಎಲ್ಲವೂ',
        weather: 'ಹವಾಮಾನ',
        crops: 'ಬೆಳೆಗಳು',
        market: 'ಮಾರುಕಟ್ಟೆ',
        schemes: 'ಯೋಜನೆಗಳು',
        critical: 'ತುರ್ತು',
        warning: 'ಎಚ್ಚರಿಕೆ',
        advisory: 'ಸಲಹೆ',
        info: 'ಮಾಹಿತಿ',
        noAlerts: 'ಇನ್ನೂ ಯಾವುದೇ ಸೂಚನೆಗಳಿಲ್ಲ',
        noAlertsSub: 'ಎಲ್ಲಾ ಸೂಚನೆಗಳು ಪರಿಶೀಲಿಸಲಾಗಿದೆ!',
        emptyTitle: 'ಇನ್ನೂ ಯಾವುದೇ ಸೂಚನೆಗಳಿಲ್ಲ',
        emptySub: 'ಎಲ್ಲಾ ಸೂಚನೆಗಳು ಪರಿಶೀಲಿಸಲಾಗಿದೆ!',
        loadMore: 'ಇನ್ನಷ್ಟು ಲೋಡ್ ಮಾಡಿ',
        retry: 'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
        errorLoading: 'ಸೂಚನೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ವಿಫಲವಾಗಿದೆ.',
        timesLatest: '{count} ಬಾರಿ, ಇತ್ತೀಚಿನದು {time}',
        justNow: 'ಈಗಷ್ಟೇ',
        mAgo: '{min} ನಿಮಿಷದ ಹಿಂದೆ',
        hAgo: '{hours} ಗಂಟೆಯ ಹಿಂದೆ',
        viewAlerts: 'ಎಚ್ಚರಿಕೆಗಳನ್ನು ನೋಡಿ',
        openMandi: 'ಮಂಡಿ ತೆರೆಯಿರಿ',
        readNews: 'ಸುದ್ದಿ ಓದಿ',
        open: 'ತೆರೆಯಿರಿ',
        alertsEnabledToast: '✅ ಲೈವ್ ಅಲರ್ಟ್‌ಗಳು ಸಕ್ರಿಯಗೊಂಡಿವೆ!',
        defaultAlertTitle: '🌾 ಕೃಷಿ ವಾಣಿ ಅಲರ್ಟ್',
        pushNotSupported: 'ಪುಶ್ ಅಧಿಸೂಚನೆಗಳಿಗೆ ಬೆಂಬಲವಿಲ್ಲ',
        signInRequired: 'ನಿಮ್ಮ ಅಲರ್ಟ್ ಇತಿಹಾಸವನ್ನು ನೋಡಲು ದಯವಿಟ್ಟು ಸೈನ್ ಇನ್ ಮಾಡಿ.',
        closeLabel: 'ಮುಚ್ಚಿ',
        unreadLabel: 'ಓದದಿರುವುದು',
        alertFallbackTitle: 'ಅಲರ್ಟ್'
    },
    hi: {
        title: 'अलर्ट और सूचनाएं',
        markAllRead: 'सभी पढ़े गए मार्क करें',
        alertsOn: 'अलर्ट चालू हैं',
        turnOnAlerts: 'अलर्ट चालू करें',
        pushOffText: 'मौसम और मंडी की चेतावनी के लिए लाइव अलर्ट चालू करें।',
        pushBlockedText: 'ब्राउज़र में अलर्ट ब्लॉक हैं।',
        pushBlockedHint: 'ब्राउज़र सेटिंग्स में चालू करें',
        all: 'सभी',
        weather: 'मौसम',
        crops: 'फसलें',
        market: 'मंडी',
        schemes: 'योजनाएं',
        critical: 'गंभीर',
        warning: 'चेतावनी',
        advisory: 'सलाह',
        info: 'सूचना',
        noAlerts: 'अभी कोई सूचना नहीं है',
        noAlertsSub: 'आप सभी अपडेट देख चुके हैं!',
        emptyTitle: 'अभी कोई सूचना नहीं है',
        emptySub: 'आप सभी अपडेट देख चुके हैं!',
        loadMore: 'और लोड करें',
        retry: 'पुनः प्रयास करें',
        errorLoading: 'सूचनाएं लोड करने में विफल।',
        timesLatest: '{count} बार, अंतिम {time}',
        justNow: 'अभी',
        mAgo: '{min} मिनट पहले',
        hAgo: '{hours} घंटे पहले',
        viewAlerts: 'अलर्ट देखें',
        openMandi: 'मंडी खोलें',
        readNews: 'समाचार पढ़ें',
        open: 'खोलें',
        alertsEnabledToast: '✅ लाइव अलर्ट चालू हो गए हैं!',
        defaultAlertTitle: '🌾 कृषि वाणी अलर्ट',
        pushNotSupported: 'पुश सूचनाएं समर्थित नहीं हैं',
        signInRequired: 'अपना अलर्ट इतिहास देखने के लिए कृपया साइन इन करें।',
        closeLabel: 'बंद करें',
        unreadLabel: 'अपठित',
        alertFallbackTitle: 'अलर्ट'
    },
    te: {
        title: 'హెచ్చరికలు మరియు నోటిఫికేషన్‌లు',
        markAllRead: 'అన్నీ చదివినట్లు గుర్తించు',
        alertsOn: 'హెచ్చరికలు ఆన్‌లో ఉన్నాయి',
        turnOnAlerts: 'హెచ్చరికలు ఆన్ చేయండి',
        pushOffText: 'వాతావరణ మరియు మార్కెట్ హెచ్చరికల కోసం లైవ్ అలర్ట్‌లను ఆన్ చేయండి.',
        pushBlockedText: 'బ్రౌజర్‌లో హెచ్చరికలు బ్లాక్ చేయబడ్డాయి.',
        pushBlockedHint: 'బ్రౌజర్ సెట్టింగ్స్‌లో ప్రారంభించండి',
        all: 'అన్నీ',
        weather: 'వాతావరణం',
        crops: 'పంటలు',
        market: 'మార్కెట్',
        schemes: 'పథకాలు',
        critical: 'క్లిష్టమైన',
        warning: 'హెచ్చరిక',
        advisory: 'సలహా',
        info: 'సమాచారం',
        noAlerts: 'ఇంకా నోటిఫికేషన్‌లు లేవు',
        noAlertsSub: 'మీరు అన్నీ చూశారు!',
        emptyTitle: 'ఇంకా నోటిఫికేషన్‌లు లేవు',
        emptySub: 'మీరు అన్నీ చూశారు!',
        loadMore: 'మరిన్ని లోడ్ చేయండి',
        retry: 'మళ్ళీ ప్రయత్నించండి',
        errorLoading: 'నోటిఫికేషన్‌లు లోడ్ చేయడం విఫలమైంది.',
        timesLatest: '{count} సార్లు, తాజా {time}',
        justNow: 'ఇప్పుడే',
        mAgo: '{min}ని. క్రితం',
        hAgo: '{hours}గం. క్రితం',
        viewAlerts: 'హెచ్చరికలు చూడండి',
        openMandi: 'మండీ తెరవండి',
        readNews: 'వార్తలు చదవండి',
        open: 'తెరవండి',
        alertsEnabledToast: '✅ లైవ్ అలర్ట్‌లు ప్రారంభమయ్యాయి!',
        defaultAlertTitle: '🌾 కృషి వాణి అలర్ట్',
        pushNotSupported: 'పుష్ నోటిఫికేషన్‌లకు మద్దతు లేదు',
        signInRequired: 'మీ అలర్ట్ చరిత్రను చూడటానికి దయచేసి సైన్ ఇన్ చేయండి.',
        closeLabel: 'మూసివేయి',
        unreadLabel: 'చదవనివి',
        alertFallbackTitle: 'హెచ్చరిక'
    },
    ta: {
        title: 'எச்சரிக்கைகள் மற்றும் அறிவிப்புகள்',
        markAllRead: 'அனைத்தையும் படித்ததாக குறி',
        alertsOn: 'அலர்ட்கள் இயக்கத்தில் உள்ளன',
        turnOnAlerts: 'அலர்ட்களை இயக்கு',
        pushOffText: 'வானிலை மற்றும் சந்தை எச்சரிக்கைகளுக்கு லைவ் அலர்ட்களை இயக்கவும்.',
        pushBlockedText: 'உலாவியில் அறிவிப்புகள் தடுக்கப்பட்டுள்ளன.',
        pushBlockedHint: 'உலாவி அமைப்புகளில் இயக்கவும்',
        all: 'அனைத்தும்',
        weather: 'வானிலை',
        crops: 'பயிர்கள்',
        market: 'சந்தை',
        schemes: 'திட்டங்கள்',
        critical: 'அவசரம்',
        warning: 'எச்சரிக்கை',
        advisory: 'ஆலோசனை',
        info: 'தகவல்',
        noAlerts: 'இன்னும் அறிவிப்புகள் எதுவும் இல்லை',
        noAlertsSub: 'அனைத்து எச்சரிக்கைகளும் பார்க்கப்பட்டன!',
        emptyTitle: 'இன்னும் அறிவிப்புகள் எதுவும் இல்லை',
        emptySub: 'அனைத்து எச்சரிக்கைகளும் பார்க்கப்பட்டன!',
        loadMore: 'மேலும் ஏற்றுக',
        retry: 'மீண்டும் முயற்சிக்கவும்',
        errorLoading: 'அறிவிப்புகளை ஏற்றுவதில் தோல்வி.',
        timesLatest: '{count} முறை, அண்மைய {time}',
        justNow: 'சற்று முன்',
        mAgo: '{min} நிமி. முன்பு',
        hAgo: '{hours} மணி முன்பு',
        viewAlerts: 'எச்சரிக்கைகள் பார்க்க',
        openMandi: 'சந்தையைத் திறக்கவும்',
        readNews: 'செய்திகள் படிக்கவும்',
        open: 'திறக்கவும்',
        alertsEnabledToast: '✅ நேரலை எச்சரிக்கைகள் இயக்கப்பட்டுள்ளன!',
        defaultAlertTitle: '🌾 கிருஷி வாணி எச்சரிக்கை',
        pushNotSupported: 'புஷ் அறிவிப்புகள் ஆதரிக்கப்படவில்லை',
        signInRequired: 'உங்கள் எச்சரிக்கை வரலாற்றைப் பார்க்க உள்நுழையவும்.',
        closeLabel: 'மூடு',
        unreadLabel: 'படிக்காதவை',
        alertFallbackTitle: 'எச்சரிக்கை'
    },
    ml: {
        title: 'അലേർട്ടുകളും അറിയിപ്പുകളും',
        markAllRead: 'എല്ലാം വായിച്ചതായി അടയാളപ്പെടുത്തുക',
        alertsOn: 'അലേർട്ടുകൾ ഓണാണ്',
        turnOnAlerts: 'അലേർട്ടുകൾ ഓണാക്കുക',
        pushOffText: 'കാലാവസ്ഥ, വിപണി മുന്നറിയിപ്പുകൾക്കായി ലൈവ് അലേർട്ടുകൾ ഓണാക്കുക.',
        pushBlockedText: 'ബ്രൗസറിൽ അലേർട്ടുകൾ തടഞ്ഞിരിക്കുന്നു.',
        pushBlockedHint: 'ബ്രൗസർ ക്രമീകരണങ്ങളിൽ പ്രവർത്തനക്ഷമമാക്കുക',
        all: 'എല്ലാം',
        weather: 'കാലാവസ്ഥ',
        crops: 'വിളകൾ',
        market: 'വിപണി',
        schemes: 'പദ്ധതികൾ',
        critical: 'അതീവ ജാഗ്രത',
        warning: 'മുന്നറിയിപ്പ്',
        advisory: 'നിർദ്ദേശം',
        info: 'വിവരം',
        noAlerts: 'ഇതുവരെ അറിയിപ്പുകൾ ഒന്നുമില്ല',
        noAlertsSub: 'എല്ലാ അലേർട്ടുകളും കണ്ടുകഴിഞ്ഞു!',
        emptyTitle: 'ഇതുവരെ അറിയിപ്പുകൾ ഒന്നുമില്ല',
        emptySub: 'എല്ലാ അലേർട്ടുകളും കണ്ടുകഴിഞ്ഞു!',
        loadMore: 'കൂടുതൽ കാണിക്കുക',
        retry: 'വീണ്ടും ശ്രമിക്കുക',
        errorLoading: 'അറിയിപ്പുകൾ ലോഡ് ചെയ്യുന്നതിൽ പരാജയപ്പെട്ടു.',
        timesLatest: '{count} തവണ, ഏറ്റവും പുതിയത് {time}',
        justNow: 'ഇപ്പോൾ',
        mAgo: '{min} മിനിറ്റ് മുൻപ്',
        hAgo: '{hours} മണിക്കൂർ മുൻപ്',
        viewAlerts: 'അലേർട്ടുകൾ കാണുക',
        openMandi: 'വിപണി തുറക്കുക',
        readNews: 'വാർത്തകൾ വായിക്കുക',
        open: 'തുറക്കുക',
        alertsEnabledToast: '✅ ലൈവ് അലേർട്ടുകൾ സജീവമായി!',
        defaultAlertTitle: '🌾 കൃഷി വാണി അലേർട്ട്',
        pushNotSupported: 'പുഷ് അറിയിപ്പുകൾ പിന്തുണയ്ക്കുന്നില്ല',
        signInRequired: 'നിങ്ങളുടെ അലേർട്ട് ചരിത്രം കാണാൻ ദയവായി സൈൻ ഇൻ ചെയ്യുക.',
        closeLabel: 'അടയ്ക്കുക',
        unreadLabel: 'വായിക്കാത്തത്',
        alertFallbackTitle: 'അലേർട്ട്'
    }
};

// -------------------------------------------------------------
// 2. Helper Functions
// -------------------------------------------------------------
function safeEscape(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/**
 * Strips duplicate leading emojis or pictographic symbols from alert titles.
 * Examples:
 *   "🌧️ Heavy Rain Alert" => "Heavy Rain Alert"
 *   "🚨 Torrential Rain Alert" => "Torrential Rain Alert"
 *   "📈 Tomato Price Up" => "Tomato Price Up"
 */
function stripLeadingEmoji(str) {
    if (!str || typeof str !== 'string') return '';
    return str.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim();
}

function getNotifLocale(lang = 'en') {
    const map = { en: 'en-GB', hi: 'hi-IN', kn: 'kn-IN', te: 'te-IN', ta: 'ta-IN', ml: 'ml-IN' };
    return map[String(lang || 'en').trim().toLowerCase()] || 'en-GB';
}

/**
 * Localized Relative Time: "2 h ago", then "7 Oct, 12:02 PM" after 24h.
 */
function formatLocalizedTime(dateInput, lang = 'en') {
    if (!dateInput) return '';
    const date = new Date(dateInput);
    if (isNaN(date.getTime())) return '';
    const now = new Date();
    const diffMs = now - date;
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    const i18n = NOTIF_I18N[lang] || NOTIF_I18N.en;

    // After 24h: format e.g. "7 Oct, 12:02 PM"
    if (diffDays >= 1) {
        const locale = getNotifLocale(lang);
        const datePart = date.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
        const timePart = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true });
        return `${datePart}, ${timePart}`;
    }

    if (diffMin < 1) {
        return i18n.justNow;
    }
    if (diffHours < 1) {
        return i18n.mAgo.replace('{min}', diffMin);
    }
    return i18n.hAgo.replace('{hours}', diffHours);
}

// -------------------------------------------------------------
// 3. KrishiNotificationClient Class
// -------------------------------------------------------------
class KrishiNotificationClient {
    constructor() {
        this.messaging = null;
        this.firebaseApp = null;
        this.config = null;
        this.swRegistration = null;
        this.isInitialized = false;
        this.currentFCMToken = null;

        // UI State
        this.notifications = [];
        this.activeFilter = 'ALL';
        this.currentPage = 1;
        this.pageSize = 20;
        this.isLoading = false;
        this.lastError = null;
        this.previousFocusedElement = null;
        this.currentFarmerId = null;
        this._tokenInFlightPromise = null;
        this._tokenInFlightFarmerId = null;
    }

    getFarmerId() {
        try {
            const storedFarmer = localStorage.getItem('farmer');
            if (storedFarmer) {
                const parsed = JSON.parse(storedFarmer);
                if (parsed && (parsed.id || parsed._id)) {
                    return String(parsed.id || parsed._id);
                }
            }
            const token = localStorage.getItem('token');
            if (token) {
                const parts = token.split('.');
                if (parts.length === 3) {
                    const payload = JSON.parse(atob(parts[1]));
                    if (payload && (payload.id || payload.farmerId)) {
                        return String(payload.id || payload.farmerId);
                    }
                }
            }
        } catch (e) {}
        return 'anonymous';
    }

    getStoredOrActiveFCMToken() {
        if (this.currentFCMToken && typeof this.currentFCMToken === 'string') {
            return this.currentFCMToken.trim();
        }
        try {
            const fid = this.getFarmerId();
            if (fid && fid !== 'anonymous') {
                const stored = localStorage.getItem(`krishi_notif_${fid}_last_fcm_token`);
                if (stored && stored.trim()) return stored.trim();
            }
        } catch (_) {}
        return null;
    }

    async unregisterCurrentDevice({ authToken = null, fcmToken = null } = {}) {
        const cleanAuth = authToken || localStorage.getItem('token') || '';
        const cleanFcm = fcmToken || this.getStoredOrActiveFCMToken();
        if (!cleanAuth || !cleanFcm) {
            return { attempted: false, ok: true };
        }
        try {
            const res = await fetch('/api/notifications/unregister-device', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${cleanAuth}`
                },
                body: JSON.stringify({ fcmToken: cleanFcm }),
                keepalive: true
            });
            return { attempted: true, ok: res.ok, status: res.status };
        } catch (err) {
            return { attempted: true, ok: false, error: err.message };
        }
    }

    clearUserState() {
        this.notifications = [];
        this.currentFarmerId = null;
        this.currentFCMToken = null;
        this._tokenInFlightPromise = null;
        this._tokenInFlightFarmerId = null;
        this.lastError = null;
        this.isLoading = false;
        this.closeNotificationCenter();

        // Reset badges in DOM
        document.querySelectorAll('#notificationBadge, #mobileDrawerNotificationBadge, .notification-counter-badge, #notifUnreadBadge').forEach(badge => {
            badge.textContent = '0';
            badge.style.display = 'none';
        });

        // Clear all namespaced client-side notification caches and legacy flags
        try {
            const clearStore = (store) => {
                const keysToRemove = [];
                for (let i = 0; i < store.length; i++) {
                    const key = store.key(i);
                    if (key && (key.startsWith('krishi_notif_') || key === 'krishi_fcm_registered')) {
                        keysToRemove.push(key);
                    }
                }
                keysToRemove.forEach(k => store.removeItem(k));
            };
            clearStore(localStorage);
            clearStore(sessionStorage);
        } catch (e) {}
    }

    getLang() {
        if (typeof window.getAppLanguage === 'function') {
            return window.getAppLanguage() || 'en';
        }
        return localStorage.getItem('krishiLang') || localStorage.getItem('krishi_language') || localStorage.getItem('preferred_language') || 'en';
    }

    t(key) {
        const lang = this.getLang();
        const dict = NOTIF_I18N[lang] || NOTIF_I18N.en;
        return dict[key] || NOTIF_I18N.en[key] || key;
    }

    /**
     * Initialize FCM Client non-blockingly & Inject Notification Modal UI
     */
    async init() {
        if (this.isInitialized) return;

        // Inject modal CSS and markup if not present
        this.injectStyles();
        this.ensureModalContainer();

        // Listen for language change events
        window.addEventListener('krishi:languageChanged', () => {
            this.updateUIBellState(false);
            const modal = document.getElementById('notificationCenterModal');
            if (modal && modal.classList.contains('active')) {
                this.renderModalContent();
                this.fetchNotifications().catch(() => {});
            }
        });

        // Push capability checks
        if (!('Notification' in window) || !('serviceWorker' in navigator)) {
            console.log('ℹ️ Push notifications are not supported in this browser.');
            this.isInitialized = true;
            this.updateUIBellState();
            return;
        }

        try {
            const res = await fetch('/api/notifications/firebase-config');
            if (res.ok) {
                this.config = await res.json();
                const swParams = new URLSearchParams({
                    apiKey: this.config.apiKey || '',
                    projectId: this.config.projectId || '',
                    messagingSenderId: this.config.messagingSenderId || '',
                    appId: this.config.appId || '',
                    authDomain: this.config.authDomain || '',
                    storageBucket: this.config.storageBucket || ''
                });
                const swUrl = `/firebase-messaging-sw.js?${swParams.toString()}`;
                this.swRegistration = await navigator.serviceWorker.register(swUrl, { scope: '/' });
                await navigator.serviceWorker.ready;

                if (!window.firebase) {
                    await this.loadFirebaseScripts();
                }

                if (window.firebase && this.config.apiKey && this.config.apiKey !== 'PLACEHOLDER_FIREBASE_API_KEY') {
                    if (!firebase.apps.length) {
                        this.firebaseApp = firebase.initializeApp(this.config);
                    } else {
                        this.firebaseApp = firebase.app();
                    }
                    this.messaging = firebase.messaging();
                    this.messaging.onMessage((payload) => this.handleForegroundMessage(payload));

                    if (Notification.permission === 'granted' && localStorage.getItem('token')) {
                        this.syncTokenSilently();
                    }

                    if (typeof this.messaging.onTokenRefresh === 'function') {
                        this.messaging.onTokenRefresh(() => {
                            if (localStorage.getItem('token')) {
                                const fid = this.getFarmerId();
                                sessionStorage.removeItem(`krishi_notif_${fid}_fcm_registered`);
                                this.obtainAndRegisterToken().catch(() => {});
                            }
                        });
                    }
                }
            }
        } catch (error) {
            console.warn('ℹ️ FCM Client Init Notice:', error.message);
        }

        this.isInitialized = true;
        this.updateUIBellState();
    }

    loadFirebaseScripts() {
        return new Promise((resolve) => {
            const script1 = document.createElement('script');
            script1.src = 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js';
            script1.async = true;
            script1.onload = () => {
                const script2 = document.createElement('script');
                script2.src = 'https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js';
                script2.async = true;
                script2.onload = () => resolve();
                document.head.appendChild(script2);
            };
            document.head.appendChild(script1);
        });
    }

    async requestPermissionAndRegister() {
        if (!('Notification' in window)) return { success: false, reason: 'unsupported' };
        if (Notification.permission === 'denied') {
            this.updateUIBellState();
            this.renderModalContent();
            return { success: false, reason: 'denied' };
        }

        try {
            const permission = await Notification.requestPermission();
            this.updateUIBellState();
            this.renderModalContent();

            if (permission === 'granted') {
                this._wantEnableToast = true;
                const tokenResult = await this.obtainAndRegisterToken();
                return tokenResult;
            }
            return { success: false, reason: permission };
        } catch (error) {
            console.error('Permission Request Error:', error);
            return { success: false, error: error.message };
        }
    }

    async requestPushPermission() {
        return await this.requestPermissionAndRegister();
    }

    async obtainAndRegisterToken() {
        if (!this.messaging || !this.config?.vapidKey || this.config.vapidKey === 'PLACEHOLDER_PUBLIC_VAPID_KEY') {
            return { success: false, reason: 'Firebase credentials placeholder mode' };
        }
        const authToken = localStorage.getItem('token');
        if (!authToken || window.__redirectingToLogin) return { success: false, reason: 'unauthenticated' };

        const fid = this.getFarmerId();
        if (this.currentFarmerId && this.currentFarmerId !== fid) {
            this.clearUserState();
        }
        this.currentFarmerId = fid;

        if (this._tokenInFlightPromise && this._tokenInFlightFarmerId === fid) {
            return await this._tokenInFlightPromise;
        }

        const storageTokKey = `krishi_notif_${fid}_last_fcm_token`;
        this._tokenInFlightFarmerId = fid;
        this._tokenInFlightPromise = (async () => {
            try {
                const activeSw = this.swRegistration || (await navigator.serviceWorker.ready);
                const token = await this.messaging.getToken({
                    vapidKey: this.config.vapidKey,
                    serviceWorkerRegistration: activeSw
                });
                if (!token) return { success: false, reason: 'No token returned' };

                let previousToken = this.currentFCMToken || null;
                try {
                    const storedPrev = localStorage.getItem(storageTokKey);
                    if (storedPrev && storedPrev !== token) {
                        previousToken = storedPrev;
                    }
                } catch (_) {}

                this.currentFCMToken = token;
                const fetchFn = (typeof apiFetch === 'function') ? apiFetch : fetch;
                const response = await fetchFn('/api/notifications/register-device', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fcmToken: token,
                        previousToken: (previousToken && previousToken !== token) ? previousToken : undefined,
                        deviceType: 'web',
                        browserInfo: navigator.userAgent
                    })
                });

                if (response.ok) {
                    sessionStorage.setItem(`krishi_notif_${fid}_fcm_registered`, 'true');
                    try { localStorage.setItem(storageTokKey, token); } catch (_) {}
                    if (this._wantEnableToast) {
                        this._wantEnableToast = false;
                        const enabledMsg = this.t('alertsEnabledToast');
                        if (typeof showNotification === 'function') {
                            showNotification(enabledMsg, 'success');
                        } else {
                            this.showInAppToast({ title: 'Krishi Vaani', body: enabledMsg, priority: 'LOW', toastType: 'success' });
                        }
                    }
                    return { success: true, token };
                }
                return { success: false, reason: 'Backend registration failed' };
            } catch (error) {
                return { success: false, error: error.message };
            } finally {
                if (this._tokenInFlightFarmerId === fid) {
                    this._tokenInFlightPromise = null;
                }
            }
        })();

        return await this._tokenInFlightPromise;
    }

    async syncTokenSilently() {
        const fid = this.getFarmerId();
        if (sessionStorage.getItem(`krishi_notif_${fid}_fcm_registered`)) return;
        await this.obtainAndRegisterToken();
    }

    showInAppToast({ title = null, body = '', priority = 'MEDIUM', toastType = 'info', actionUrl = null, notificationId = null } = {}) {
        try {
            const resolvedTitle = title || this.t('defaultAlertTitle');
            this.injectStyles();
            let container = document.getElementById('krishiFgToastContainer');
            if (!container) {
                container = document.createElement('div');
                container.id = 'krishiFgToastContainer';
                container.className = 'krishi-fg-toast-container';
                container.setAttribute('aria-live', 'polite');
                document.body.appendChild(container);
            }

            const pUpper = String(priority || 'MEDIUM').toUpperCase();
            const toneClass = toastType === 'success'
                ? 'is-success'
                : (toastType === 'warning' ? 'is-warning' : (pUpper === 'CRITICAL' || pUpper === 'HIGH' ? 'is-urgent' : 'is-info'));

            const toast = document.createElement('div');
            toast.className = `krishi-fg-toast ${toneClass}`;
            toast.setAttribute('role', 'status');

            const bodyRow = document.createElement('div');
            bodyRow.className = 'krishi-fg-toast-main';
            const titleEl = document.createElement('div');
            titleEl.className = 'krishi-fg-toast-title';
            titleEl.textContent = resolvedTitle;
            const msgEl = document.createElement('div');
            msgEl.className = 'krishi-fg-toast-body';
            msgEl.textContent = body || '';
            bodyRow.appendChild(titleEl);
            if (body) bodyRow.appendChild(msgEl);

            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.className = 'krishi-fg-toast-close';
            closeBtn.setAttribute('aria-label', 'Dismiss notification');
            closeBtn.innerHTML = '&times;';

            const removeToast = () => {
                toast.classList.remove('is-visible');
                setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 200);
            };
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                removeToast();
            });

            if (actionUrl && actionUrl !== '#' && actionUrl !== 'javascript:void(0)') {
                toast.classList.add('is-clickable');
                toast.addEventListener('click', async () => {
                    if (notificationId) {
                        try {
                            const fetchFn = (typeof apiFetch === 'function') ? apiFetch : fetch;
                            await fetchFn(`/api/notifications/${notificationId}/read`, { method: 'PATCH' });
                            this.fetchUnreadCount();
                        } catch (_) {}
                    }
                    const target = this.resolveActionUrlForCurrentOrigin(actionUrl);
                    removeToast();
                    window.location.href = target;
                });
            }

            toast.appendChild(bodyRow);
            toast.appendChild(closeBtn);
            container.appendChild(toast);
            void toast.offsetWidth;
            toast.classList.add('is-visible');

            const autoHideMs = pUpper === 'CRITICAL' ? 12000 : 7500;
            setTimeout(removeToast, autoHideMs);
            return toast;
        } catch (err) {
            console.warn('Toast render notice:', err.message);
            return null;
        }
    }

    handleForegroundMessage(payload) {
        const title = payload.notification?.title || payload.data?.title || this.t('defaultAlertTitle');
        const body = payload.notification?.body || payload.data?.body || payload.data?.message || '';
        const priority = payload.data?.priority || 'MEDIUM';
        const actionUrl = payload.data?.actionUrl || '/dashboard.html';
        const notificationId = payload.data?.notificationId || null;

        if (typeof showNotification === 'function') {
            const toastType = (priority === 'CRITICAL' || priority === 'HIGH') ? 'error' : 'info';
            showNotification(`🔔 ${title}: ${body}`, toastType);
        } else {
            this.showInAppToast({ title, body, priority, actionUrl, notificationId });
        }

        this.fetchUnreadCount();
        const modal = document.getElementById('notificationCenterModal');
        if (modal && modal.classList.contains('active')) {
            this.fetchNotifications();
        }
    }

    updateUIBellState(refetch = true) {
        const bellIcon = document.getElementById('notificationBellBtn');
        if (!bellIcon) return;

        if (!('Notification' in window)) {
            bellIcon.style.opacity = '0.5';
            bellIcon.title = this.t('pushNotSupported');
            return;
        }

        if (Notification.permission === 'granted') {
            bellIcon.classList.add('notifications-enabled');
            bellIcon.classList.remove('notifications-blocked');
        } else if (Notification.permission === 'denied') {
            bellIcon.classList.add('notifications-blocked');
            bellIcon.classList.remove('notifications-enabled');
        } else {
            bellIcon.classList.remove('notifications-enabled', 'notifications-blocked');
        }

        if (refetch) {
            this.fetchUnreadCount();
        }
    }

    async fetchUnreadCount() {
        if (window.__redirectingToLogin) return;
        const authToken = localStorage.getItem('token');
        if (!authToken) return;

        const currentFid = this.getFarmerId();
        if (this.currentFarmerId && this.currentFarmerId !== currentFid) {
            this.clearUserState();
        }
        this.currentFarmerId = currentFid;

        try {
            const fetchFn = (typeof apiFetch === 'function') ? apiFetch : fetch;
            const res = await fetchFn('/api/notifications/history?limit=10&unreadOnly=true');
            if (res.status === 401) {
                this.clearUserState();
                return;
            }
            if (!res.ok) return;
            const data = await res.json();
            const unread = data.unreadCount != null ? data.unreadCount : (data.notifications ? data.notifications.length : 0);

            document.querySelectorAll('#notificationBadge, #mobileDrawerNotificationBadge, .notification-counter-badge, #notifUnreadBadge').forEach(badge => {
                if (unread > 0) {
                    badge.textContent = unread > 99 ? '99+' : unread;
                    badge.style.display = 'inline-flex';
                } else {
                    badge.textContent = '0';
                    badge.style.display = 'none';
                }
            });
        } catch (e) {}
    }

    // -------------------------------------------------------------
    // 4. Modal DOM Injection & Styling (Light & Dark Themes, Mobile Sheet)
    // -------------------------------------------------------------
    injectStyles() {
        if (document.getElementById('krishi-notif-center-styles')) return;
        const style = document.createElement('style');
        style.id = 'krishi-notif-center-styles';
        style.textContent = `
            :root {
                --notif-bg-overlay: rgba(15, 23, 42, 0.65);
                --notif-panel-bg: #ffffff;
                --notif-border: #e2e8f0;
                --notif-text: #0f172a;
                --notif-subtext: #64748b;
                --notif-card-bg: #f8fafc;
                --notif-card-hover: #f1f5f9;
                --notif-card-read: #ffffff;
                --notif-primary: #16a34a;
                --notif-primary-hover: #15803d;
                --notif-critical: #ef4444;
                --notif-warning: #f97316;
                --notif-advisory: #3b82f6;
                --notif-info: #64748b;
                --notif-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1);
            }
            [data-theme="dark"], body.dark-mode {
                --notif-bg-overlay: rgba(0, 0, 0, 0.78);
                --notif-panel-bg: #131d24;
                --notif-border: #22343c;
                --notif-text: #f1f5f9;
                --notif-subtext: #94a3b8;
                --notif-card-bg: #1a2730;
                --notif-card-hover: #22343f;
                --notif-card-read: #152028;
                --notif-shadow: 0 20px 25px -5px rgba(0,0,0,0.4), 0 8px 10px -6px rgba(0,0,0,0.4);
            }
            @media (prefers-color-scheme: dark) {
                :root:not([data-theme="light"]) {
                    --notif-bg-overlay: rgba(0, 0, 0, 0.78);
                    --notif-panel-bg: #131d24;
                    --notif-border: #22343c;
                    --notif-text: #f1f5f9;
                    --notif-subtext: #94a3b8;
                    --notif-card-bg: #1a2730;
                    --notif-card-hover: #22343f;
                    --notif-card-read: #152028;
                }
            }

            /* Backdrop & Dialog */
            .notif-modal-backdrop {
                position: fixed;
                top: 0; left: 0; right: 0; bottom: 0;
                background: var(--notif-bg-overlay);
                backdrop-filter: blur(4px);
                -webkit-backdrop-filter: blur(4px);
                z-index: 99999;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 1rem;
                opacity: 0;
                visibility: hidden;
                transition: opacity 0.2s ease, visibility 0.2s ease;
            }
            .notif-modal-backdrop.active {
                opacity: 1;
                visibility: visible;
            }
            .notif-modal-box {
                background: var(--notif-panel-bg);
                color: var(--notif-text);
                border: 1px solid var(--notif-border);
                border-radius: 18px;
                box-shadow: var(--notif-shadow);
                width: 100%;
                max-width: 520px;
                max-height: 88vh;
                display: flex;
                flex-direction: column;
                overflow: hidden;
                transform: scale(0.96) translateY(10px);
                transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
            }
            .notif-modal-backdrop.active .notif-modal-box {
                transform: scale(1) translateY(0);
            }

            /* Focus visible accessibility rules: only keyboard gets ring, mouse click has no white box */
            .notif-modal-box *:focus:not(:focus-visible) {
                outline: none !important;
                box-shadow: none !important;
            }
            .notif-modal-box *:focus-visible {
                outline: 2px solid var(--notif-primary) !important;
                outline-offset: 2px !important;
            }

            /* Header */
            .notif-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                padding: 0.95rem 1.25rem;
                border-bottom: 1px solid var(--notif-border);
                gap: 0.6rem 0.75rem;
                background: var(--notif-panel-bg);
                flex-shrink: 0;
            }
            .notif-header-left {
                display: flex;
                align-items: center;
                flex-wrap: wrap;
                gap: 0.5rem 0.6rem;
                min-width: 0;
                flex: 1 1 200px;
            }
            .notif-title {
                margin: 0;
                font-size: 1.05rem;
                font-weight: 700;
                color: var(--notif-text);
                white-space: normal;
                line-height: 1.25;
                overflow-wrap: break-word;
                overflow: visible;
                text-overflow: clip;
            }
            .notif-unread-count {
                background: var(--notif-primary);
                color: #ffffff;
                font-size: 0.72rem;
                font-weight: 700;
                border-radius: 9999px;
                padding: 0.15rem 0.55rem;
                line-height: 1.2;
                flex-shrink: 0;
            }
            .notif-push-on-label {
                display: inline-flex;
                align-items: center;
                gap: 0.3rem;
                background: rgba(22, 163, 74, 0.12);
                color: var(--notif-primary);
                font-size: 0.72rem;
                font-weight: 600;
                padding: 0.2rem 0.55rem;
                border-radius: 9999px;
                border: 1px solid rgba(22, 163, 74, 0.25);
                flex-shrink: 0;
            }
            .notif-header-right {
                display: flex;
                align-items: center;
                flex-wrap: wrap;
                justify-content: flex-end;
                gap: 0.5rem;
                flex: 0 1 auto;
                max-width: 100%;
            }
            .notif-btn-ghost {
                background: transparent;
                border: 1px solid var(--notif-border);
                color: var(--notif-subtext);
                font-size: 0.78rem;
                font-weight: 600;
                padding: 0.45rem 0.75rem;
                border-radius: 8px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 0.4rem;
                min-height: 44px;
                min-width: 44px;
                max-width: 100%;
                white-space: normal;
                text-align: center;
                line-height: 1.25;
                box-sizing: border-box;
                transition: background 0.15s, color 0.15s;
            }
            .notif-btn-ghost:hover {
                background: var(--notif-card-bg);
                color: var(--notif-text);
            }
            .notif-btn-close {
                background: transparent;
                border: none;
                color: var(--notif-subtext);
                font-size: 1.15rem;
                width: 44px;
                height: 44px;
                min-width: 44px;
                min-height: 44px;
                border-radius: 8px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: background 0.15s, color 0.15s;
            }
            .notif-btn-close:hover {
                background: var(--notif-card-bg);
                color: var(--notif-text);
            }

            /* Push Status Banner */
            .notif-push-banner {
                padding: 0.75rem 1.25rem;
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 0.65rem 0.85rem;
                border-bottom: 1px solid var(--notif-border);
                font-size: 0.8rem;
                flex-shrink: 0;
            }
            .notif-push-banner-off {
                background: rgba(59, 130, 246, 0.08);
                color: #2563eb;
                border-bottom-color: rgba(59, 130, 246, 0.2);
            }
            [data-theme="dark"] .notif-push-banner-off {
                background: rgba(59, 130, 246, 0.12);
                color: #60a5fa;
            }
            .notif-push-banner-blocked {
                background: rgba(239, 68, 68, 0.08);
                color: #dc2626;
                border-bottom-color: rgba(239, 68, 68, 0.2);
            }
            [data-theme="dark"] .notif-push-banner-blocked {
                background: rgba(239, 68, 68, 0.14);
                color: #f87171;
            }
            .notif-push-banner-text {
                display: flex;
                align-items: center;
                gap: 0.6rem;
                flex: 1 1 210px;
                min-width: 0;
                line-height: 1.38;
                font-weight: 500;
                overflow-wrap: break-word;
            }
            .notif-push-banner-text > i {
                flex-shrink: 0;
            }
            .notif-push-hint {
                font-size: 0.72rem;
                opacity: 0.85;
                margin-top: 0.15rem;
            }
            .notif-btn-primary {
                background: var(--notif-primary);
                color: #ffffff;
                border: none;
                border-radius: 8px;
                padding: 0.55rem 1rem;
                font-size: 0.8rem;
                font-weight: 600;
                cursor: pointer;
                flex-shrink: 0;
                max-width: 100%;
                white-space: normal;
                text-align: center;
                line-height: 1.25;
                min-height: 44px;
                min-width: 44px;
                display: inline-flex;
                box-sizing: border-box;
                align-items: center;
                justify-content: center;
                transition: background 0.15s, transform 0.1s;
            }
            .notif-btn-primary:hover {
                background: var(--notif-primary-hover);
            }

            /* Filter Chips */
            .notif-filter-chips {
                display: flex;
                align-items: center;
                gap: 0.45rem;
                padding: 0.65rem 1.25rem;
                border-bottom: 1px solid var(--notif-border);
                overflow-x: auto;
                scrollbar-width: none;
                -ms-overflow-style: none;
                background: var(--notif-panel-bg);
                flex-shrink: 0;
            }
            .notif-filter-chips::-webkit-scrollbar { display: none; }
            .notif-chip {
                background: var(--notif-card-bg);
                border: 1px solid var(--notif-border);
                color: var(--notif-subtext);
                padding: 0.5rem 0.95rem;
                border-radius: 9999px;
                font-size: 0.78rem;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
                flex-shrink: 0;
                min-height: 44px;
                min-width: 44px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: all 0.15s;
            }
            .notif-chip:hover {
                color: var(--notif-text);
                border-color: var(--notif-subtext);
            }
            .notif-chip.active {
                background: var(--notif-primary);
                color: #ffffff;
                border-color: var(--notif-primary);
            }

            /* Notifications Body List */
            .notif-body-list {
                padding: 0.85rem 1.25rem;
                overflow-y: auto;
                flex: 1 1 auto;
                min-height: 0;
                display: flex;
                flex-direction: column;
                gap: 0.75rem;
            }

            /* Notification Card */
            .notif-card {
                position: relative;
                display: flex;
                align-items: flex-start;
                gap: 0.85rem;
                padding: 0.9rem 1rem;
                background: var(--notif-card-bg);
                border: 1px solid var(--notif-border);
                border-radius: 12px;
                cursor: pointer;
                transition: background 0.15s, transform 0.15s, box-shadow 0.15s;
                flex-shrink: 0;
                width: 100%;
                box-sizing: border-box;
            }
            .notif-card:hover {
                background: var(--notif-card-hover);
                transform: translateY(-1px);
                box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
            }
            .notif-card.is-read {
                background: var(--notif-card-read);
                opacity: 0.88;
            }
            /* Severity Color Bar on Card Left */
            .notif-card.sev-critical { border-left: 4px solid var(--notif-critical); }
            .notif-card.sev-warning  { border-left: 4px solid var(--notif-warning); }
            .notif-card.sev-advisory { border-left: 4px solid var(--notif-advisory); }
            .notif-card.sev-info     { border-left: 4px solid var(--notif-info); }

            /* Category Icon */
            .notif-cat-icon {
                width: 36px;
                height: 36px;
                border-radius: 10px;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 1rem;
                flex-shrink: 0;
            }
            .sev-critical .notif-cat-icon { background: rgba(239, 68, 68, 0.14); color: var(--notif-critical); }
            .sev-warning  .notif-cat-icon { background: rgba(249, 115, 22, 0.14); color: var(--notif-warning); }
            .sev-advisory .notif-cat-icon { background: rgba(59, 130, 246, 0.14); color: var(--notif-advisory); }
            .sev-info     .notif-cat-icon { background: rgba(100, 116, 139, 0.14); color: var(--notif-info); }

            /* Content */
            .notif-content {
                flex: 1;
                min-width: 0;
                display: flex;
                flex-direction: column;
                gap: 0.35rem;
            }
            .notif-card-header {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 0.5rem;
                margin: 0;
            }
            .notif-card-title {
                font-size: 0.9rem;
                font-weight: 700;
                color: var(--notif-text);
                line-height: 1.35;
                word-break: break-word;
            }
            .notif-group-badge {
                display: inline-block;
                font-size: 0.72rem;
                font-weight: 600;
                color: var(--notif-subtext);
                margin-left: 0.35rem;
            }
            .notif-card-body {
                font-size: 0.82rem;
                color: var(--notif-subtext);
                line-height: 1.45;
                margin: 0;
                word-break: break-word;
            }
            .notif-card-footer {
                display: flex;
                align-items: center;
                gap: 0.6rem;
                font-size: 0.72rem;
                color: var(--notif-subtext);
                margin-top: 0.15rem;
            }
            .notif-pill {
                padding: 0.15rem 0.5rem;
                border-radius: 6px;
                font-weight: 700;
                text-transform: uppercase;
                font-size: 0.68rem;
                letter-spacing: 0.3px;
            }
            .pill-critical { background: rgba(239, 68, 68, 0.15); color: var(--notif-critical); }
            .pill-warning  { background: rgba(249, 115, 22, 0.15); color: var(--notif-warning); }
            .pill-advisory { background: rgba(59, 130, 246, 0.15); color: var(--notif-advisory); }
            .pill-info     { background: rgba(100, 116, 139, 0.15); color: var(--notif-info); }

            .notif-unread-dot {
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: var(--notif-primary);
                display: inline-block;
                flex-shrink: 0;
            }

            /* Empty & Error State */
            .notif-empty-state {
                padding: 3rem 1.5rem;
                text-align: center;
                color: var(--notif-subtext);
            }
            .notif-empty-icon {
                font-size: 2.4rem;
                opacity: 0.4;
                margin-bottom: 0.75rem;
            }
            .notif-empty-title {
                font-size: 0.95rem;
                font-weight: 600;
                color: var(--notif-text);
                margin-bottom: 0.25rem;
            }
            .notif-empty-sub {
                font-size: 0.8rem;
            }

            /* Skeleton Loader */
            .notif-skeleton-card {
                padding: 0.9rem 1rem;
                border-radius: 12px;
                background: var(--notif-card-bg);
                border: 1px solid var(--notif-border);
                display: flex;
                gap: 0.8rem;
                flex-shrink: 0;
                width: 100%;
                box-sizing: border-box;
            }
            .notif-skeleton-avatar {
                width: 36px;
                height: 36px;
                border-radius: 10px;
                background: var(--notif-border);
                animation: notifShimmer 1.4s infinite ease-in-out;
            }
            .notif-skeleton-lines {
                flex: 1;
                display: flex;
                flex-direction: column;
                gap: 0.45rem;
            }
            .notif-skeleton-line {
                height: 12px;
                border-radius: 4px;
                background: var(--notif-border);
                animation: notifShimmer 1.4s infinite ease-in-out;
            }
            @keyframes notifShimmer {
                0%, 100% { opacity: 0.4; }
                50% { opacity: 0.8; }
            }

            /* Load More Button */
            .notif-load-more-btn {
                background: var(--notif-card-bg);
                border: 1px solid var(--notif-border);
                color: var(--notif-text);
                padding: 0.65rem 1rem;
                border-radius: 10px;
                font-size: 0.82rem;
                font-weight: 600;
                cursor: pointer;
                width: 100%;
                text-align: center;
                min-height: 44px;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: background 0.15s;
                flex-shrink: 0;
                box-sizing: border-box;
            }
            .notif-load-more-btn:hover {
                background: var(--notif-card-hover);
            }

            /* Mobile Sheet Mode (<= 640px) */
            @media (max-width: 640px) {
                .notif-modal-backdrop {
                    padding: 0;
                    align-items: flex-end;
                }
                .notif-modal-box {
                    max-width: 100%;
                    max-height: 94vh;
                    border-radius: 20px 20px 0 0;
                    transform: translateY(100%);
                }
                .notif-modal-backdrop.active .notif-modal-box {
                    transform: translateY(0);
                }
                .notif-btn-ghost, .notif-btn-close, .notif-chip, .notif-btn-primary {
                    min-height: 44px;
                    min-width: 44px;
                }
                .notif-header {
                    padding: 0.85rem 1rem;
                }
                .notif-header-right {
                    width: 100%;
                    flex-wrap: nowrap;
                    justify-content: space-between;
                    gap: 0.45rem;
                }
                .notif-btn-ghost {
                    flex: 1 1 0;
                    min-width: 0;
                }
                .notif-push-banner {
                    padding: 0.75rem 1rem;
                    flex-direction: column;
                    align-items: stretch;
                }
                .notif-push-banner-text {
                    flex: 0 0 auto;
                }
                .notif-push-banner .notif-btn-primary {
                    width: 100%;
                }
                .notif-card {
                    padding: 0.95rem;
                }
            }

            /* Foreground Push Toast Banner */
            .krishi-fg-toast-container {
                position: fixed;
                top: 76px;
                right: 16px;
                z-index: 100001;
                display: flex;
                flex-direction: column;
                gap: 10px;
                max-width: min(390px, calc(100vw - 32px));
                pointer-events: none;
            }
            .krishi-fg-toast {
                pointer-events: auto;
                display: flex;
                align-items: flex-start;
                gap: 10px;
                background: var(--notif-panel-bg);
                color: var(--notif-text);
                border: 1px solid var(--notif-border);
                border-left: 4px solid var(--notif-primary);
                border-radius: 12px;
                padding: 12px 14px;
                box-shadow: var(--notif-shadow);
                opacity: 0;
                transform: translateY(-10px);
                transition: opacity 0.2s ease, transform 0.2s ease;
            }
            .krishi-fg-toast.is-visible {
                opacity: 1;
                transform: translateY(0);
            }
            .krishi-fg-toast.is-urgent { border-left-color: var(--notif-critical); }
            .krishi-fg-toast.is-warning { border-left-color: var(--notif-warning); }
            .krishi-fg-toast.is-info { border-left-color: var(--notif-advisory); }
            .krishi-fg-toast.is-clickable { cursor: pointer; }
            .krishi-fg-toast-main { flex: 1; min-width: 0; }
            .krishi-fg-toast-title { font-size: 0.9rem; font-weight: 700; margin-bottom: 3px; word-break: break-word; }
            .krishi-fg-toast-body { font-size: 0.82rem; color: var(--notif-subtext); line-height: 1.38; word-break: break-word; }
            .krishi-fg-toast-close {
                background: transparent;
                border: none;
                color: var(--notif-subtext);
                font-size: 1.15rem;
                line-height: 1;
                cursor: pointer;
                padding: 2px 4px;
            }
            @media (max-width: 640px) {
                .krishi-fg-toast-container {
                    right: 12px;
                    left: 12px;
                    max-width: none;
                }
            }
        `;
        document.head.appendChild(style);
    }

    ensureModalContainer() {
        let modal = document.getElementById('notificationCenterModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'notificationCenterModal';
            modal.className = 'notif-modal-backdrop';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-labelledby', 'notifCenterTitle');
            document.body.appendChild(modal);
        }

        // Close on backdrop click
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                this.closeNotificationCenter();
            }
        });

        // Keyboard navigation trap & Esc key
        document.addEventListener('keydown', (e) => {
            if (!modal.classList.contains('active')) return;

            if (e.key === 'Escape') {
                e.preventDefault();
                this.closeNotificationCenter();
                return;
            }

            if (e.key === 'Tab') {
                this.handleFocusTrap(e, modal);
            }
        });
    }

    handleFocusTrap(e, modal) {
        const focusableSelectors = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
        const focusables = Array.from(modal.querySelectorAll(focusableSelectors)).filter(
            el => !el.disabled && el.offsetParent !== null
        );
        if (focusables.length === 0) return;

        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];

        if (!modal.contains(document.activeElement)) {
            firstEl.focus();
            e.preventDefault();
            return;
        }

        if (e.shiftKey) {
            if (document.activeElement === firstEl) {
                lastEl.focus();
                e.preventDefault();
            }
        } else {
            if (document.activeElement === lastEl) {
                firstEl.focus();
                e.preventDefault();
            }
        }
    }

    // -------------------------------------------------------------
    // 5. Open & Close Modal Controller
    // -------------------------------------------------------------
    async openNotificationCenter() {
        if (window.__redirectingToLogin) return;
        const authToken = localStorage.getItem('token');
        if (!authToken) {
            const signInMsg = this.t('signInRequired');
            if (typeof showNotification === 'function') {
                showNotification(signInMsg, 'warning');
            } else {
                this.showInAppToast({ title: 'Krishi Vaani', body: signInMsg, toastType: 'warning' });
            }
            return;
        }

        this.previousFocusedElement = document.activeElement;
        this.ensureModalContainer();

        const modal = document.getElementById('notificationCenterModal');
        modal.style.display = 'flex';
        // force reflow for smooth transition
        void modal.offsetWidth;
        modal.classList.add('active');
        document.body.style.overflow = 'hidden';

        this.currentPage = 1;
        this.renderModalContent(true); // render skeleton initially
        await this.fetchNotifications();

        // Focus close button initially for accessibility
        setTimeout(() => {
            const closeBtn = document.getElementById('notifCloseBtn');
            if (closeBtn) closeBtn.focus();
        }, 100);
    }

    closeNotificationCenter() {
        const modal = document.getElementById('notificationCenterModal');
        if (modal) {
            modal.classList.remove('active');
            setTimeout(() => {
                if (!modal.classList.contains('active')) {
                    modal.style.display = 'none';
                    document.body.style.overflow = '';
                }
            }, 220);
        }
        if (this.previousFocusedElement && typeof this.previousFocusedElement.focus === 'function') {
            this.previousFocusedElement.focus();
        }
    }

    // -------------------------------------------------------------
    // 6. Fetching & Grouping Alerts
    // -------------------------------------------------------------
    async fetchNotifications(append = false) {
        const currentFid = this.getFarmerId();
        if (this.currentFarmerId && this.currentFarmerId !== currentFid) {
            this.clearUserState();
        }
        this.currentFarmerId = currentFid;

        this.isLoading = true;
        this.lastError = null;
        const offset = append ? this.notifications.length : 0;

        try {
            const fetchFn = (typeof apiFetch === 'function') ? apiFetch : fetch;
            const activeLang = this.getLang();
            const res = await fetchFn(`/api/notifications/history?limit=100&offset=${offset}&lang=${encodeURIComponent(activeLang)}`);
            if (res.status === 401) {
                this.clearUserState();
                return;
            }
            if (!res.ok) throw new Error('Failed to load alert history');
            const data = await res.json();
            const fetched = Array.isArray(data.notifications) ? data.notifications : [];
            if (append) {
                const seen = new Set(this.notifications.map(n => n.id));
                fetched.forEach(n => { if (!seen.has(n.id)) this.notifications.push(n); });
            } else {
                this.notifications = fetched;
            }
            this.serverHasMore = Boolean(data.hasMore);
            this.serverTotalCount = data.totalCount != null ? Number(data.totalCount) : this.notifications.length;
            this.serverUnreadCount = data.unreadCount != null ? Number(data.unreadCount) : this.notifications.filter(n => !n.isRead).length;
            this.isLoading = false;
            this.renderModalContent();
            this.fetchUnreadCount();
        } catch (err) {
            this.isLoading = false;
            this.lastError = err.message || 'Error';
            this.renderModalContent();
        }
    }

    async markAllRead() {
        try {
            const fetchFn = (typeof apiFetch === 'function') ? apiFetch : fetch;
            await fetchFn('/api/notifications/read-all', { method: 'PATCH' });
            this.notifications.forEach(n => { n.isRead = true; });
            this.fetchUnreadCount();
            this.renderModalContent();
        } catch (e) {
            console.error('Failed to mark all read:', e);
        }
    }

    resolveActionUrlForCurrentOrigin(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return '/dashboard.html';
        const trimmed = rawUrl.trim();
        if (trimmed.startsWith('/')) return trimmed;
        try {
            const parsed = new URL(trimmed);
            if (parsed.origin !== window.location.origin) {
                return parsed.pathname + parsed.search + parsed.hash;
            }
            return parsed.href;
        } catch (_) {
            return '/' + trimmed.replace(/^\/+/, '');
        }
    }

    async handleGroupCardClick(group) {
        if (!group || !group.items || group.items.length === 0) return;
        const unreadItems = group.items.filter(i => !i.isRead);

        if (unreadItems.length > 0) {
            const fetchFn = (typeof apiFetch === 'function') ? apiFetch : fetch;
            await Promise.all(unreadItems.map(async (item) => {
                try {
                    await fetchFn(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
                    item.isRead = true;
                } catch (_) {}
            }));
            this.fetchUnreadCount();
        }

        const rawAction = group.latest.actionUrl;
        if (rawAction && rawAction !== '#' && rawAction !== 'javascript:void(0)') {
            const safeTarget = this.resolveActionUrlForCurrentOrigin(rawAction);
            this.closeNotificationCenter();
            window.location.href = safeTarget;
        } else {
            this.renderModalContent();
        }
    }

    /**
     * Group repeated alerts of the same event:
     * e.g. "Heavy rain alert · 3 times, latest 12:02"
     */
    groupNotifications(list) {
        const groupsMap = new Map();

        for (const item of list) {
            const cleanTitle = stripLeadingEmoji(item.title || '');
            const dist = (item.metadata?.district || '').trim().toLowerCase();
            const groupKey = `${item.type || 'GENERAL'}::${item.priority || 'MEDIUM'}::${dist}::${cleanTitle.toLowerCase()}`;

            if (!groupsMap.has(groupKey)) {
                groupsMap.set(groupKey, {
                    key: groupKey,
                    type: item.type || 'GENERAL',
                    priority: item.priority || 'MEDIUM',
                    title: cleanTitle,
                    message: item.message || '',
                    items: [item],
                    latest: item,
                    hasUnread: !item.isRead
                });
            } else {
                const group = groupsMap.get(groupKey);
                group.items.push(item);
                if (!item.isRead) group.hasUnread = true;
                if (new Date(item.createdAt) > new Date(group.latest.createdAt)) {
                    group.latest = item;
                    group.message = item.message;
                }
            }
        }

        return Array.from(groupsMap.values()).sort(
            (a, b) => new Date(b.latest.createdAt) - new Date(a.latest.createdAt)
        );
    }

    // -------------------------------------------------------------
    // 7. Render Modal Component
    // -------------------------------------------------------------
    renderModalContent(isSkeleton = false) {
        const modal = document.getElementById('notificationCenterModal');
        if (!modal) return;

        const lang = this.getLang();
        const unreadCount = (this.serverUnreadCount !== undefined && this.activeFilter === 'ALL')
            ? Math.max(this.serverUnreadCount, this.notifications.filter(n => !n.isRead).length)
            : this.notifications.filter(n => !n.isRead).length;

        // Determine Push Status
        const pushSupported = 'Notification' in window;
        const pushGranted = pushSupported && Notification.permission === 'granted';
        const pushBlocked = pushSupported && Notification.permission === 'denied';
        const pushDefault = pushSupported && Notification.permission === 'default';

        // Filter list
        const filtered = this.notifications.filter(item => {
            if (this.activeFilter === 'ALL') return true;
            const t = (item.type || '').toUpperCase();
            if (this.activeFilter === 'WEATHER') return t.startsWith('WEATHER');
            if (this.activeFilter === 'CROP') return t.startsWith('CROP');
            if (this.activeFilter === 'MARKET') return t.startsWith('MANDI') || t.startsWith('PRICE') || t.startsWith('MARKET');
            if (this.activeFilter === 'SCHEME') return t.startsWith('SCHEME') || t.startsWith('GOV') || t === 'GENERAL';
            return true;
        });

        const grouped = this.groupNotifications(filtered);
        const paginated = grouped.slice(0, this.currentPage * this.pageSize);
        const hasMore = grouped.length > paginated.length || Boolean(this.serverHasMore && this.activeFilter === 'ALL');

        // 1. Header HTML
        const headerHtml = `
            <div class="notif-header">
                <div class="notif-header-left">
                    <h2 id="notifCenterTitle" class="notif-title">${safeEscape(this.t('title'))}</h2>
                    ${unreadCount > 0 ? `<span id="notifUnreadBadge" class="notif-unread-count">${unreadCount > 99 ? '99+' : unreadCount}</span>` : ''}
                    ${pushGranted ? `
                        <span class="notif-push-on-label" title="${safeEscape(this.t('alertsOn'))}">
                            <i class="fas fa-check-circle"></i> ${safeEscape(this.t('alertsOn'))}
                        </span>
                    ` : ''}
                </div>
                <div class="notif-header-right">
                    ${unreadCount > 0 ? `
                        <button type="button" id="notifMarkAllReadBtn" class="notif-btn-ghost" onclick="krishiFCM.markAllRead()" title="${safeEscape(this.t('markAllRead'))}">
                            <i class="fas fa-check-double"></i> <span>${safeEscape(this.t('markAllRead'))}</span>
                        </button>
                    ` : ''}
                    <button type="button" id="notifCloseBtn" class="notif-btn-close" onclick="krishiFCM.closeNotificationCenter()" aria-label="${safeEscape(this.t('closeLabel'))}" title="${safeEscape(this.t('closeLabel'))} (Esc)">
                        <i class="fas fa-xmark"></i>
                    </button>
                </div>
            </div>
        `;

        // 2. Push Status Banner (Shown ONLY when push is off or blocked)
        let pushBannerHtml = '';
        if (pushDefault) {
            pushBannerHtml = `
                <div class="notif-push-banner notif-push-banner-off">
                    <div class="notif-push-banner-text">
                        <i class="fas fa-bell"></i>
                        <span>${safeEscape(this.t('pushOffText'))}</span>
                    </div>
                    <button type="button" class="notif-btn-primary" onclick="krishiFCM.requestPermissionAndRegister()">${safeEscape(this.t('turnOnAlerts'))}</button>
                </div>
            `;
        } else if (pushBlocked) {
            pushBannerHtml = `
                <div class="notif-push-banner notif-push-banner-blocked">
                    <div class="notif-push-banner-text">
                        <i class="fas fa-bell-slash"></i>
                        <div>
                            <div>${safeEscape(this.t('pushBlockedText'))}</div>
                            <div class="notif-push-hint">${safeEscape(this.t('pushBlockedHint'))}</div>
                        </div>
                    </div>
                </div>
            `;
        }

        // 3. Filter Chips
        const filterChips = [
            { id: 'ALL', label: this.t('all') },
            { id: 'WEATHER', label: this.t('weather') },
            { id: 'CROP', label: this.t('crops') },
            { id: 'MARKET', label: this.t('market') },
            { id: 'SCHEME', label: this.t('schemes') }
        ];
        const chipsHtml = `
            <div class="notif-filter-chips" role="tablist" aria-label="Filter alerts">
                ${filterChips.map(c => `
                    <button type="button" class="notif-chip ${this.activeFilter === c.id ? 'active' : ''}" 
                        role="tab" aria-selected="${this.activeFilter === c.id}" 
                        data-filter="${c.id}" 
                        onclick="krishiFCM.setFilter('${c.id}')">
                        ${safeEscape(c.label)}
                    </button>
                `).join('')}
            </div>
        `;

        // 4. Content / Body List
        let bodyHtml = '';
        if (isSkeleton || this.isLoading) {
            bodyHtml = `
                <div class="notif-body-list" aria-busy="true">
                    ${[1, 2, 3].map(() => `
                        <div class="notif-skeleton-card">
                            <div class="notif-skeleton-avatar"></div>
                            <div class="notif-skeleton-lines">
                                <div class="notif-skeleton-line" style="width: 50%;"></div>
                                <div class="notif-skeleton-line" style="width: 85%;"></div>
                                <div class="notif-skeleton-line" style="width: 30%;"></div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        } else if (this.lastError) {
            bodyHtml = `
                <div class="notif-body-list">
                    <div class="notif-empty-state">
                        <i class="fas fa-triangle-exclamation notif-empty-icon" style="color: var(--notif-warning);"></i>
                        <div class="notif-empty-title">${safeEscape(this.t('errorLoading'))}</div>
                        <div class="notif-empty-sub" style="margin-bottom: 1rem;">${safeEscape(this.lastError)}</div>
                        <button type="button" class="notif-btn-primary" onclick="krishiFCM.fetchNotifications()">${safeEscape(this.t('retry'))}</button>
                    </div>
                </div>
            `;
        } else if (paginated.length === 0) {
            const filterHint = (this.activeFilter !== 'ALL' && this.notifications.length > 0)
                ? `<button type="button" class="notif-btn-primary" style="margin-top:0.75rem;" onclick="krishiFCM.setFilter('ALL')">${safeEscape(this.t('all'))}</button>`
                : '';
            bodyHtml = `
                <div class="notif-body-list">
                    <div class="notif-empty-state">
                        <i class="fas fa-bell-slash notif-empty-icon"></i>
                        <div class="notif-empty-title" id="notifEmptyStateTitle">${safeEscape(this.t('emptyTitle') || this.t('noAlerts'))}</div>
                        <div class="notif-empty-sub" id="notifEmptyStateSub">${safeEscape(this.t('emptySub') || this.t('noAlertsSub'))}</div>
                        ${filterHint}
                    </div>
                </div>
            `;
        } else {
            const cardsHtml = paginated.map(group => {
                const item = group.latest;
                const priority = (group.priority || 'MEDIUM').toUpperCase();
                const sevClass = priority === 'CRITICAL' ? 'sev-critical' : (priority === 'HIGH' ? 'sev-warning' : (priority === 'MEDIUM' ? 'sev-advisory' : 'sev-info'));
                const pillClass = priority === 'CRITICAL' ? 'pill-critical' : (priority === 'HIGH' ? 'pill-warning' : (priority === 'MEDIUM' ? 'pill-advisory' : 'pill-info'));
                const sevLabel = priority === 'CRITICAL' ? this.t('critical') : (priority === 'HIGH' ? this.t('warning') : (priority === 'MEDIUM' ? this.t('advisory') : this.t('info')));

                // Category Icon
                let iconClass = 'fa-bell';
                if (group.type === 'WEATHER') iconClass = 'fa-cloud-rain';
                else if (group.type === 'CROP') iconClass = 'fa-seedling';
                else if (group.type === 'MANDI' || group.type === 'MARKET') iconClass = 'fa-store';
                else if (group.type === 'SCHEME') iconClass = 'fa-landmark';

                // Clean title without duplicate leading emoji
                const cleanTitle = stripLeadingEmoji(group.title || item.title || this.t('alertFallbackTitle'));

                // Group repetition count
                let groupSubtitle = '';
                if (group.items.length > 1) {
                    const latestTimeStr = new Date(item.createdAt).toLocaleTimeString(getNotifLocale(lang), { hour: '2-digit', minute: '2-digit' });
                    groupSubtitle = ` · ` + this.t('timesLatest').replace('{count}', group.items.length).replace('{time}', latestTimeStr);
                }

                const relativeTime = formatLocalizedTime(item.createdAt, lang);
                const resolvedActionUrl = item.actionUrl || (
                    (group.type === 'WEATHER' || group.type === 'CROP') ? '/crop-alerts.html' :
                    (group.type === 'MANDI' || group.type === 'MARKET' || group.type === 'PRICE') ? '/marketplace.html' :
                    (group.type === 'SCHEME' || group.type === 'GOV') ? '/news.html' : '/dashboard.html'
                );
                const actionLabel = resolvedActionUrl.includes('crop-alerts')
                    ? this.t('viewAlerts')
                    : (resolvedActionUrl.includes('marketplace')
                        ? this.t('openMandi')
                        : (resolvedActionUrl.includes('news') ? this.t('readNews') : this.t('open')));

                return `
                    <div class="notif-card ${sevClass} ${group.hasUnread ? '' : 'is-read'}" 
                        onclick="krishiFCM.handleGroupCardClick(krishiFCM.currentGroups['${group.key}'])">
                        <div class="notif-cat-icon">
                            <i class="fas ${iconClass}"></i>
                        </div>
                        <div class="notif-content">
                            <div class="notif-card-header">
                                <div class="notif-card-title">
                                    <span>${safeEscape(cleanTitle)}</span>${groupSubtitle ? `<span class="notif-group-badge">${safeEscape(groupSubtitle)}</span>` : ''}
                                </div>
                                ${group.hasUnread ? `<span class="notif-unread-dot" aria-label="${safeEscape(this.t('unreadLabel'))}"></span>` : ''}
                            </div>
                            <div class="notif-card-body">${safeEscape(group.message)}</div>
                            <div class="notif-card-footer">
                                <span class="notif-pill ${pillClass}">${safeEscape(sevLabel)}</span>
                                <span>${safeEscape(relativeTime)}</span>
                                <button type="button" class="notif-pill" style="margin-left:auto; background:rgba(22,163,74,0.14); color:#15803d; border:1px solid rgba(22,163,74,0.3); cursor:pointer; font-weight:700;" onclick="event.stopPropagation(); krishiFCM.handleGroupCardClick(krishiFCM.currentGroups['${group.key}'])">${safeEscape(actionLabel)} <i class="fas fa-arrow-right"></i></button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            // Save groups lookup for card click handlers
            this.currentGroups = {};
            paginated.forEach(g => { this.currentGroups[g.key] = g; });

            bodyHtml = `
                <div class="notif-body-list">
                    ${cardsHtml}
                    ${hasMore ? `
                        <button type="button" class="notif-load-more-btn" onclick="krishiFCM.loadMore()">
                            ${safeEscape(this.t('loadMore'))}
                        </button>
                    ` : ''}
                </div>
            `;
        }

        modal.innerHTML = `
            <div class="notif-modal-box">
                ${headerHtml}
                ${pushBannerHtml}
                ${chipsHtml}
                ${bodyHtml}
            </div>
        `;
    }

    setFilter(filterId) {
        this.activeFilter = filterId;
        this.currentPage = 1;
        this.renderModalContent();
    }

    async loadMore() {
        const grouped = this.groupNotifications(this.notifications);
        if (this.serverHasMore && this.currentPage * this.pageSize >= grouped.length && this.activeFilter === 'ALL') {
            await this.fetchNotifications(true);
        }
        this.currentPage++;
        this.renderModalContent();
    }
}

// Global Singleton
const krishiFCM = new KrishiNotificationClient();
window.krishiFCM = krishiFCM;

// Auto-init on page load without blocking rendering
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(() => krishiFCM.init(), 400));
} else {
    setTimeout(() => krishiFCM.init(), 400);
}
