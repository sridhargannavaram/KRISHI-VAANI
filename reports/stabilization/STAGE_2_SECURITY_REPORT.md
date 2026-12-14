# STAGE 2 — SECURITY & CRITICAL/HIGH DEFECT FIXES REPORT

**Branch:** `fix/prod-stabilization-phase1`  
**Mode:** Isolated stabilization branch on `TEST_DATABASE_URL`

---

## 1. Stage 2 Baseline & Root Causes Verified
1. **`backend/routes/notifications.js:256`**: `POST /api/notifications/test-mandi-alert` lacked the `NODE_ENV === 'production'` `403` guard already enforced on `/test-alert` and `/test-weather-alert`.
2. **`backend/routes/weather.js:121-134`**: `GET /api/weather/check-alerts` accepted `?secret=` in the query string (exposing cron secrets in server logs/URLs) and compared with non-constant-time `!==`.
3. **`backend/routes/cropAlerts.js:124-127`**: `/analyze` and `/check-instant` (GET/POST) called external OpenWeather APIs with `optionalFarmerAuth` and no route-level rate limiter.
4. **`backend/routes/admin.js:400, 468, 513, 539`**: 4 GET admin endpoints passed unconstrained `req.query.limit` directly into SQL `LIMIT $1`.
5. **`frontend/dashboard.html:7741-7827`**: Contained a second legacy `#cropDetailsModal` block duplicating DOM IDs (`#cropDetailsModal`, `#cropModalTitle`, `#cropModalImg`, etc.).
6. **`frontend/admin-dashboard.html:1156`**: `@media (max-width: 820px)` hid `.data-table-wrap` globally across all panels even though `.user-cards-mobile` only exists on `#panel-farmers`.
7. **`frontend/alert-guard.html:500, 734`**: `const farmer` threw `TypeError: Assignment to constant variable` inside `handleAlertGuardLocationChange()`.
8. **`frontend/register.html:260`**: Ignored `#stateSelect` when building the `POST /api/auth/register` payload.
9. **`frontend/assets/js/app.js:32`, `farmAccounts.js:839`, `admin-login.html:309`**: Passed relative `/api/...` paths directly to `fetch()`, failing on static preview ports (`:5500`).

---

## 2. Smallest Safe Corrections Implemented
- [`backend/routes/notifications.js`](../../backend/routes/notifications.js): Added `NODE_ENV === 'production'` `403` guard to `/test-mandi-alert` + UI feedback handling in [`frontend/assets/js/mandiWorkspace.js`](../../frontend/assets/js/mandiWorkspace.js).
- [`backend/routes/weather.js`](../../backend/routes/weather.js): Removed `req.query.secret` acceptance and migrated to `crypto.timingSafeEqual` on header tokens only.
- [`backend/routes/cropAlerts.js`](../../backend/routes/cropAlerts.js): Added `analyzeLimiter` (45 req / 15 min per farmer/IP) on `/analyze` and `/check-instant`.
- [`backend/routes/admin.js`](../../backend/routes/admin.js): Clamped `limit` parameter (`[1, 200]`) across `/market-prices`, `/alerts`, `/seller-listings`, and `/buyer-requirements`.
- [`frontend/dashboard.html`](../../frontend/dashboard.html): Removed duplicate legacy `#cropDetailsModal` HTML block cleanly.
- [`frontend/admin-dashboard.html`](../../frontend/admin-dashboard.html): Scoped mobile `display: none` to `#panel-farmers .data-table-wrap` with horizontal scrolling on `.data-table-wrap`.
- [`frontend/alert-guard.html`](../../frontend/alert-guard.html): Changed `const farmer` to `let farmer`.
- [`frontend/register.html`](../../frontend/register.html): Included `state` from `#stateSelect` in registration payload.
- [`frontend/assets/js/app.js`](../../frontend/assets/js/app.js), [`frontend/assets/js/farmAccounts.js`](../../frontend/assets/js/farmAccounts.js), [`frontend/admin-login.html`](../../frontend/admin-login.html): Normalized `/api` paths via `window.API_BASE_URL` cleanly for both `:5500` previews and `:4000`/Vercel `/api`.
- Added [`backend/tests/stage2SecurityFixes.test.js`](../../backend/tests/stage2SecurityFixes.test.js).

---

## 3. Verification Results (`TEST_DATABASE_URL`)
- `node backend/tests/stage2SecurityFixes.test.js`: **PASS (exit `0`)** — `/test-mandi-alert` returns `403` in prod mode, `?secret=` returns `401`, `/analyze` & `/check-instant` emit rate-limit headers, single `#cropDetailsModal`, zero `alert-guard.html` `TypeError`, mobile non-farmer admin tables visible at `390x844`, and `register.html` submits `state`.
- `node backend/tests/publicRlsLockdown.test.js`: **PASS (exit `0`)** — `31/31` owned tables RLS-enforced, `anon`/`authenticated` blocked, backend CRUD works.
- `node backend/tests/existingFeaturesRegression.test.js`: **PASS (`7/7`, exit `0`)**.

---

## 4. Remaining Security & Medium Items (Non-Blocking for Stage 2)
- CSP `'unsafe-inline'`/`'unsafe-eval'` in `server.js` (deferred until Chart.js/inline scripts are refactored in a future frontend pass).
- `POST /api/crop-alerts/send-alert` does not send live Twilio SMS unless wired in a paid Twilio pass; continues clean `in_app_delivered` / `simulated_dry_run` reporting.
- `POST /api/ai-advisory/tts` remains public for unauthenticated UI voice playback (`ttsLimiter` active).
