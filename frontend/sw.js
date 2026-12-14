// =============================================================
// KRISHI VAANI — Offline App-Shell & Safe GET Cache Service Worker
// Works standalone (/sw.js) AND imported cleanly inside firebase-messaging-sw.js
// =============================================================

const KV_STATIC_CACHE = 'krishi-vaani-shell-v2';
const KV_API_CACHE = 'krishi-vaani-api-v2';

const APP_SHELL_URLS = [
    '/',
    '/index.html',
    '/login.html',
    '/register.html',
    '/dashboard.html',
    '/marketplace.html',
    '/crop-alerts.html',
    '/news.html',
    '/assets/css/styles.css',
    '/assets/js/app.js',
    '/assets/js/krishiVoice.js',
    '/assets/js/nav-modern.js',
    '/assets/images/logo.png',
    '/assets/images/icon-192.png',
    '/manifest.json'
];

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
                    .filter((key) => key.startsWith('krishi-vaani-') && key !== KV_STATIC_CACHE && key !== KV_API_CACHE)
                    .map((oldKey) => caches.delete(oldKey))
            );
        }).then(() => self.clients.claim())
    );
});

function isCacheablePublicReadApi(pathname) {
    return (
        pathname.startsWith('/api/weather') ||
        pathname.startsWith('/api/market-prices/summary') ||
        pathname.startsWith('/api/market-prices/filters') ||
        pathname.startsWith('/api/news') ||
        pathname.startsWith('/api/crop-alerts/crops')
    );
}

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    let url;
    try {
        url = new URL(req.url);
    } catch (e) {
        return;
    }

    // Only manage same-origin requests so third-party CDNs/APIs behave naturally
    if (url.origin !== self.location.origin) return;

    // 1. Authenticated/sensitive endpoints MUST NEVER be cached
    if (url.pathname.startsWith('/api/')) {
        if (!isCacheablePublicReadApi(url.pathname)) {
            return;
        }
        // Network-first with stale cache fallback for read-only weather/news/summary
        event.respondWith(
            fetch(req)
                .then(async (res) => {
                    if (res && res.ok) {
                        const cc = res.headers.get('Cache-Control') || '';
                        const noCache = res.headers.get('X-KV-No-Cache') === '1' || /no-store/i.test(cc);
                        if (!noCache) {
                            let shouldCache = true;
                            if (url.pathname.startsWith('/api/news')) {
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
                        JSON.stringify({ offline: true, error: 'You appear to be offline.' }),
                        { status: 503, headers: { 'Content-Type': 'application/json' } }
                    );
                })
        );
        return;
    }

    // 2. HTML Navigation: Network-first, fall back to cached page or dashboard/index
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
                    const cached = await caches.match(req);
                    if (cached) return cached;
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
                    const cached = await caches.match(req);
                    return cached || Response.error();
                })
        );
        return;
    }

    // 4. Images / icons / manifest: Stale-while-revalidate
    event.respondWith(
        caches.match(req).then((cached) => {
            const networkFetch = fetch(req)
                .then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(KV_STATIC_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
                    }
                    return res;
                })
                .catch(() => cached);

            return cached || networkFetch;
        })
    );
});
