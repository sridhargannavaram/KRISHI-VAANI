// =============================================================
// KRISHI VAANI — Offline App-Shell & Safe Public GET Cache Service Worker
// Works standalone (/sw.js) AND imported cleanly inside firebase-messaging-sw.js
// =============================================================

const KV_CACHE_PREFIX = 'krishi-vaani-';
const KV_STATIC_CACHE = 'krishi-vaani-shell-v4';
const KV_API_CACHE = 'krishi-vaani-api-v4';

const APP_SHELL_URLS = [
    '/',
    '/index.html',
    '/offline.html',
    '/login.html',
    '/register.html',
    '/dashboard.html',
    '/marketplace.html',
    '/crop-alerts.html',
    '/alert-guard.html',
    '/farm-accounts.html',
    '/news.html',
    '/subsidies.html',
    '/help.html',
    '/feedback.html',
    '/assets/css/styles.css',
    '/assets/css/footer.css',
    '/assets/css/mandiWorkspace.css',
    '/assets/css/farm-accounts.css',
    '/assets/css/nav-modern.css',
    '/assets/js/app.js',
    '/assets/js/nav-modern.js',
    '/assets/js/footer.js',
    '/assets/js/footerConfig.js',
    '/assets/js/chatbotAssistant.js',
    '/assets/js/commodityImages.js',
    '/assets/js/mandiWorkspace.js',
    '/assets/js/cropAlertsHub.js',
    '/assets/js/farmAccounts.js',
    '/assets/js/helpCentreData.js',
    '/assets/js/helpCentre.js',
    '/assets/js/pilotFeedback.js',
    '/assets/js/krishiVoice.js',
    '/assets/js/fcm-client.js',
    '/assets/js/chart.umd.js',
    '/manifest.json',
    '/assets/images/logo.png',
    '/assets/images/icon-192.png',
    '/assets/images/icon-512.png',
    '/assets/images/icon-maskable-512.png',
    '/assets/images/badge-96.png',
    '/assets/images/apple-touch-icon.png',
    '/assets/images/favicon-32.png',
    '/assets/images/favicon.ico',
    '/assets/images/placeholder.webp'
];

// Strictly verified public, unauthenticated read-only endpoints.
// NEVER cache /api/auth/*, /api/farmer/*, /api/profile/*, /api/notifications/*,
// /api/farm-accounts/*, /api/ai-advisory/*, /api/admin/*, /api/market-prices/listings*,
// /api/subsidies/assistant-context, /api/weather/farmer/*, or /api/crop-alerts/analyze.
const CACHEABLE_PUBLIC_API_PATHS = new Set([
    '/api/weather/current',
    '/api/weather/forecast',
    '/api/market-prices/summary',
    '/api/market-prices/states',
    '/api/market-prices/districts',
    '/api/market-prices/markets',
    '/api/market-prices/commodities',
    '/api/market-prices/varieties',
    '/api/market-prices/filters/states',
    '/api/market-prices/filters/districts',
    '/api/market-prices/filters/markets',
    '/api/market-prices/filters/commodities',
    '/api/news',
    '/api/subsidies',
    '/api/crop-alerts/crops'
]);

function isCacheablePublicReadApi(pathname) {
    return CACHEABLE_PUBLIC_API_PATHS.has(pathname);
}

function hasAuthorizationHeader(req) {
    try {
        if (!req || !req.headers || typeof req.headers.has !== 'function') return false;
        return req.headers.has('authorization') || req.headers.has('Authorization');
    } catch (_) {
        return false;
    }
}

async function clearApiCaches() {
    if (typeof caches === 'undefined') return;
    const keys = await caches.keys();
    await Promise.all(
        keys
            .filter((k) => k.startsWith(`${KV_CACHE_PREFIX}api-`))
            .map((k) => caches.delete(k))
    );
}

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(KV_STATIC_CACHE).then((cache) => {
            return Promise.allSettled(
                APP_SHELL_URLS.map((url) => cache.add(url).catch(() => null))
            );
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys
                    .filter((key) => key.startsWith(KV_CACHE_PREFIX) && key !== KV_STATIC_CACHE && key !== KV_API_CACHE)
                    .map((oldKey) => caches.delete(oldKey))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'KV_CLEAR_USER_CACHES') {
        event.waitUntil(clearApiCaches().catch(() => {}));
    }
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (!req || req.method !== 'GET') return;

    let url;
    try {
        url = new URL(req.url);
    } catch (_) {
        return;
    }

    // Only manage same-origin requests so third-party CDNs/APIs behave naturally
    if (url.origin !== self.location.origin) return;

    // Never intercept or cache admin pages or service worker scripts themselves
    if (
        url.pathname.startsWith('/admin') ||
        url.pathname === '/sw.js' ||
        url.pathname === '/firebase-messaging-sw.js'
    ) {
        return;
    }

    // 1. API Requests: authenticated or private endpoints MUST NEVER be cached
    if (url.pathname.startsWith('/api/') || url.pathname === '/api-status') {
        if (hasAuthorizationHeader(req) || !isCacheablePublicReadApi(url.pathname)) {
            return;
        }
        // Network-first with stale cache fallback for verified public read-only APIs
        event.respondWith(
            fetch(req)
                .then(async (res) => {
                    if (res && res.ok) {
                        const cc = res.headers.get('Cache-Control') || '';
                        const vary = res.headers.get('Vary') || '';
                        const noCache =
                            res.headers.get('X-KV-No-Cache') === '1' ||
                            /no-store|private/i.test(cc) ||
                            /authorization/i.test(vary);
                        if (!noCache) {
                            let shouldCache = true;
                            if (url.pathname === '/api/news' || url.pathname === '/api/subsidies') {
                                try {
                                    const body = await res.clone().json();
                                    if (!body || body.unavailable || body.translationUnavailable || body.source === 'unavailable') {
                                        shouldCache = false;
                                    }
                                } catch (_) {}
                            }
                            if (shouldCache) {
                                const copy = res.clone();
                                caches.open(KV_API_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
                            }
                        }
                    }
                    return res;
                })
                .catch(async () => {
                    const cached = await caches.match(req);
                    if (cached) return cached;
                    return new Response(
                        JSON.stringify({ offline: true, unavailable: true, error: 'You appear to be offline.' }),
                        { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }
                    );
                })
        );
        return;
    }

    // 2. HTML Navigation: Network-first, fall back to cached page or safe offline.html
    if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/') {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(KV_STATIC_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
                    }
                    return res;
                })
                .catch(async () => {
                    const cached = (await caches.match(req)) || (await caches.match(req, { ignoreSearch: true }));
                    if (cached) return cached;
                    const offlinePage = await caches.match('/offline.html');
                    if (offlinePage) return offlinePage;
                    return (await caches.match('/index.html')) || Response.error();
                })
        );
        return;
    }

    // 3. Critical scripts & stylesheets: Network-first so UI/i18n updates apply immediately
    if (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
        event.respondWith(
            fetch(req)
                .then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(KV_STATIC_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
                    }
                    return res;
                })
                .catch(async () => {
                    const cached = (await caches.match(req)) || (await caches.match(req, { ignoreSearch: true }));
                    return cached || Response.error();
                })
        );
        return;
    }

    // 4. Images / icons / manifest: Stale-while-revalidate
    event.respondWith(
        caches.match(req).then(async (directHit) => {
            const cached = directHit || (await caches.match(req, { ignoreSearch: true }));
            const networkFetch = fetch(req)
                .then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(KV_STATIC_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
                    }
                    return res;
                })
                .catch(() => cached || Response.error());

            return cached || networkFetch;
        })
    );
});
