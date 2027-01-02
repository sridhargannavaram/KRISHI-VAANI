// =============================================================
// KRISHI VAANI — Firebase Cloud Messaging Service Worker (Background Push)
// =============================================================

// Cache Version bumped for Task 29: PWA Icons & Logo update
const SW_VERSION = 'krishi-vaani-sw-v2.2-icons-20261009';

// Synchronously import Firebase scripts
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

// Parse public config parameters dynamically supplied from backend /api/notifications/firebase-config
const urlParams = new URLSearchParams(self.location.search);
const firebaseConfig = {
    apiKey: urlParams.get('apiKey') || '',
    authDomain: urlParams.get('authDomain') || '',
    projectId: urlParams.get('projectId') || '',
    storageBucket: urlParams.get('storageBucket') || '',
    messagingSenderId: urlParams.get('messagingSenderId') || '',
    appId: urlParams.get('appId') || ''
};

// Synchronously initialize Firebase only if valid configuration was provided by client registration
let messaging = null;
if (firebaseConfig.apiKey && firebaseConfig.projectId) {
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
    messaging = firebase.messaging();
}

// Shared offline app-shell & safe GET API caching logic
try {
    importScripts('/sw.js');
} catch (e) {
    // Offline update fallback; install/activate continue below
}

// Immediate activation fallback
self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(clients.claim());
});

// ---------------------------------------------------------
// Notification Action Labels by Language
// ---------------------------------------------------------
const ACTION_LABELS = {
    en: { view: 'View Details', dismiss: 'Dismiss', defaultTitle: '🌾 Krishi Vaani Alert', defaultBody: 'New agricultural advisory update available.' },
    hi: { view: 'विवरण देखें', dismiss: 'खारिज', defaultTitle: '🌾 कृषि वाणी अलर्ट', defaultBody: 'नई कृषि सलाह उपलब्ध है।' },
    kn: { view: 'ವಿವರ ನೋಡಿ', dismiss: 'ವಜಾ', defaultTitle: '🌾 ಕೃಷಿ ವಾಣಿ ಅಲರ್ಟ್', defaultBody: 'ಹೊಸ ಕೃಷಿ ಸಲಹೆ ಲಭ್ಯವಿದೆ.' },
    te: { view: 'వివరాలు చూడండి', dismiss: 'తోసిపుచ్చు', defaultTitle: '🌾 కృషి వాణి అలర్ట్', defaultBody: 'కొత్త వ్యవసాయ సూచన అందుబాటులో ఉంది.' },
    ta: { view: 'விவரங்கள் பார்க்க', dismiss: 'நிராகரி', defaultTitle: '🌾 கிருஷி வாணி எச்சரிக்கை', defaultBody: 'புதிய விவசாய ஆலோசனை உள்ளது.' },
    ml: { view: 'വിശദാംശങ്ങൾ', dismiss: 'നിരസിക്കുക', defaultTitle: '🌾 കൃഷി വാണി അലേർട്ട്', defaultBody: 'പുതിയ കാർഷിക ഉപദേശം ലഭ്യമാണ്.' }
};

function normalizeSwLang(raw) {
    const clean = String(raw || 'en').trim().toLowerCase().split(/[-_]/)[0];
    return ACTION_LABELS[clean] ? clean : 'en';
}

/**
 * Build notification options with translated actions
 */
function buildNotificationOptions(data, priority) {
    const lang = normalizeSwLang(data?.lang);
    const labels = ACTION_LABELS[lang] || ACTION_LABELS.en;
    const actionUrl = data?.actionUrl || '/dashboard.html';

    return {
        body: data?.body || data?.message || labels.defaultBody,
        icon: '/assets/images/icon-192.png',
        badge: '/assets/images/badge-96.png',
        tag: data?.tag || data?.notificationId || 'krishi-vaani-' + Date.now(),
        data: {
            actionUrl: actionUrl,
            notificationId: data?.notificationId,
            tag: data?.tag,
            lang
        },
        actions: [
            { action: 'view', title: labels.view },
            { action: 'dismiss', title: labels.dismiss }
        ],
        requireInteraction: priority === 'CRITICAL' || priority === 'HIGH',
        vibrate: priority === 'CRITICAL' ? [300, 100, 300, 100, 300] : [200, 100, 200],
        renotify: priority === 'CRITICAL' || !!data?.tag
    };
}

// Background message handler (triggered when app / tab / PWA is closed or in background)
if (messaging) {
    messaging.onBackgroundMessage((payload) => {
        console.log('[SW] Background FCM message received:', payload);

        // If message is data-only (no top-level notification object), manually display the notification
        if (!payload.notification) {
            const lang = normalizeSwLang(payload.data?.lang);
            const labels = ACTION_LABELS[lang] || ACTION_LABELS.en;
            const title = payload.data?.title || labels.defaultTitle;
            const priority = payload.data?.priority || 'MEDIUM';
            const options = buildNotificationOptions({ ...(payload.data || {}), lang }, priority);
            return self.registration.showNotification(title, options);
        }
    });
}

// Fallback native push listener for non-FCM raw web push dispatches
self.addEventListener('push', (event) => {
    if (!event.data) return;

    try {
        const rawText = event.data.text();
        let data = {};
        try {
            data = JSON.parse(rawText);
        } catch (e) {
            data = { body: rawText };
        }

        // Avoid double notification if Firebase SDK already handled it
        if (data.from && (data['google.c.a.c_id'] || data['google.c.sender.id'] || data.notification)) {
            return;
        }

        const notification = data.notification || {};
        const customData = data.data || data;

        const swLang = normalizeSwLang(customData.lang);
        const swLabels = ACTION_LABELS[swLang] || ACTION_LABELS.en;
        const title = notification.title || customData.title || swLabels.defaultTitle;
        const priority = customData.priority || 'MEDIUM';

        // Merge notification + customData for buildNotificationOptions
        const mergedData = {
            body: notification.body || customData.body || customData.message,
            actionUrl: customData.actionUrl || data.fcmOptions?.link || '/dashboard.html',
            notificationId: customData.notificationId,
            lang: swLang
        };

        const options = buildNotificationOptions(mergedData, priority);
        event.waitUntil(self.registration.showNotification(title, options));
    } catch (err) {
        console.error('[SW] Fallback push error:', err);
    }
});

// Notification Click Handler: Navigate to relevant section / URL
self.addEventListener('notificationclick', (event) => {
    event.notification.close();

    // Handle action buttons
    if (event.action === 'dismiss') {
        return; // just close
    }

    const notificationData = event.notification.data || {};
    let targetUrl = notificationData.actionUrl || 
                    notificationData.click_action || 
                    event.notification.click_action || 
                    '/dashboard.html';
    try {
        const parsed = new URL(targetUrl, self.location.origin);
        targetUrl = (parsed.origin !== self.location.origin)
            ? (parsed.pathname + parsed.search + parsed.hash)
            : parsed.href;
    } catch (_) {
        targetUrl = '/dashboard.html';
    }

    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
            // If already open, focus it and navigate
            for (let client of windowClients) {
                if ('focus' in client) {
                    if (client.url && client.url.includes(self.location.origin)) {
                        client.navigate(targetUrl);
                        return client.focus();
                    }
                }
            }
            // Otherwise open a new window (covers closed app, closed browser tab, closed PWA)
            if (clients.openWindow) {
                return clients.openWindow(targetUrl);
            }
        })
    );
});
