# KRISHI VAANI — RELEASE CANDIDATE VERIFICATION REPORT

**Release Candidate Branch:** `fix/prod-stabilization-phase1`  
**Base Commit (`origin/main`):** `662737f7c9f13913740607b7204ba5446c466b71`  
**Target Environment Verified Locally:** `TEST_DATABASE_URL` (disposable PostgreSQL test project; ZERO production DB or live deployment mutations)  
**Production Hosting Status:** Ready for user-approved merge & deploy (NO push/deploy/prod-DB changes executed)

---

## 1. Corrections Applied Since Pre-Merge Audit
1. **Agri-News Cache Protection (`backend/routes/news.js`, `frontend/sw.js`):**
   - Set explicit `Cache-Control: no-store, no-cache, must-revalidate`, `Pragma: no-cache`, and `X-KV-No-Cache: 1` on unavailable news responses (`200` `translationUnavailable: true` and `partial` states).
   - Updated `frontend/sw.js` to refuse caching `no-store` / `X-KV-No-Cache: 1` responses and `/api/news` JSON responses with `unavailable` / `translationUnavailable` flags so prior valid cached regional news is never overwritten.
2. **Crop Alerts Per-Farmer Rate Limiting (`backend/routes/cropAlerts.js`):**
   - Reordered `/analyze` and `/check-instant` middleware so `optionalFarmerAuth` executes **before** `analyzeLimiter`, ensuring `req.farmerId` isolates per-farmer buckets cleanly.
3. **Mandi Test Alert — Option B (`backend/routes/notifications.js`, `frontend/assets/js/mandiWorkspace.js`):**
   - Reverted the `403` production block on `POST /api/notifications/test-mandi-alert` so authenticated farmers can trigger Mandi price alert checks in production while retaining `requireFarmerAuth`, `farmerActionLimiter`, notification preferences, deduplication, and cooldown protections.
4. **Chatbot Image-Upload Removal (`frontend/assets/js/chatbotAssistant.js`, `frontend/assets/css/styles.css`):**
   - Removed `ENABLE_PHOTO_DIAGNOSIS`, `handleChatPhotoFile`, `#chatPhotoBtn`, `#chatPhotoInput`, photo localization strings, and `.chat-photo-btn` / `.chat-photo-preview` CSS while preserving text chat, voice input/playback, multi-language support (`en`, `te`, `kn`, `hi`, `ta`, `ml`, `mr`), AI vs Cached vs Offline attribution, Retry, KVK safety guard, and YouTube recommendations.

---

## 2. Complete Application Verification Matrix (`14 / 14` Suites Passed Post-Edit)

| Module / Requirement | Status | Concrete Evidence (`TEST_DATABASE_URL` & Probes) |
|---|---|---|
| **Chatbot Text, Voice, Multi-Turn, Fallback, Safety** | **PASS (Mocked AI)** | `chatbotStabilization.test.js` (`0`), `chatbotPhase2Regression.test.js` (`0`), `chatbotComplete.test.js` (`0`), `perfStep1.test.js` (`0`) — `#chatPhotoBtn` & `#chatPhotoInput` confirmed `null` in DOM; Edge TTS `/tts` bounded `200`; Live AI vs Fallback UI badges persist on reload |
| **Chatbot Live Upstream AI Inference** | **BLOCKED (Quota)** | Existing `OPENROUTER_API_KEY` returns `429` (`openrouter_free_tier_daily`, `0/50` remaining until `2026-12-15T00:00:00Z`); zero paid keys configured (`resolveCandidateTargets()` strictly `:free` under default env) |
| **Authentication & Farmer Registration + Profile** | **PASS** | `stage7AdminAuthMarketplaceAudit.test.js` (`0` — `register` w/ `state`, `login` `200`, bad password `401`, `/me` `200`, `/profile/:id` `200`, `PUT /farmer/location` `200`), `stage2SecurityFixes.test.js` (`register.html` `state` payload verified in Chrome) |
| **Dashboard & Seasonal Crops** | **PASS** | `existingFeaturesRegression.test.js` (`0`), `stage2SecurityFixes.test.js` (`#cropDetailsModal` unique count `=== 1`), `perfStep1.test.js` (`0` — lazy load + 2-stage seasonal UI) |
| **Farm Accounts Ledger & RLS** | **PASS** | `farmAccounts.db.test.js` (`11/11`, `0`), `farmAccounts.api.test.js` (`8/8`, `0`), `farmAccounts.ui.e2e.test.js` (`9/9`, `0`), `farmAccounts.rollbackFreeze.test.js` (`6/6`, `0`), `publicRlsLockdown.test.js` (`31/31` RLS tables, `0`) |
| **Marketplace & Mandi Market Prices** | **PASS** | `stage7AdminAuthMarketplaceAudit.test.js` (`0` — unauth `POST /listings` `401`, auth `201`, `/market-prices` `200`, `/summary` `200`), `existingFeaturesRegression.test.js` (`PASS 3`, `marketCalls=8`), `perfStep1.test.js` (`TEST 1` 5-min cache) |
| **Crop Alerts, AlertGuard & Notifications (Option B)** | **PASS** | `stage2SecurityFixes.test.js` (`0` — `/test-mandi-alert` enforces `401` unauth & returns `200` + `RateLimit-Limit` w/ preference evaluation in `NODE_ENV=production`; `/test-weather-alert` `403` prod; independent Farmer A/B `analyzeLimiter` buckets; `alert-guard.html` `let farmer` crash fixed; `weather.js` `?secret=` rejected `401`), `existingFeaturesRegression.test.js` (`PASS 4 & 5`) |
| **Agri-News & SW Cache Guard** | **PASS (Mocked Translation) / BLOCKED (Live Translation)** | `stage3AgriNewsTranslation.test.js` (`0` — `Cache-Control: no-store`, `X-KV-No-Cache: 1`, `sw.js` preserves cached valid regional news cleanly), `verify-news-translations.js` (`0`), `existingFeaturesRegression.test.js` (`PASS 6`). Live regional news translation requires reset/key quota |
| **Maps & Location Search** | **PASS** | Live `krishi-vaanii.vercel.app` `/api/config/map` (`200`), sample tile (`200`), `/api/farmer/location/search?q=Mysuru` (`200`, 5 results); Chrome local map test loaded `10` MapTiler `200` tiles & marker |
| **Administration Portal** | **PASS** | `stage7AdminAuthMarketplaceAudit.test.js` (`0` — `401` unauth, farmer JWT denied, `/api/auth/admin/login` `200`, all 6 `/api/admin/*` endpoints `200`, limit clamped `<=200`, Chrome `admin-login.html` → `admin-dashboard.html` `0` console/5xx), `stage2SecurityFixes.test.js` (non-farmer mobile tables visible at `390x844`) |
| **YouTube Recommendations (Local vs Prod)** | **PASS (Local Key) / BLOCKED (Vercel Prod)** | Live Telugu query returned `5` agricultural videos with local `.env` key; live Vercel remains blocked until `YOUTUBE_API_KEY` is added to Vercel Production Environment Variables |
| **Production Live Push / FCM Device Delivery & SMS** | **NOT TESTED** | Real physical device FCM notifications, live Twilio SMS delivery (`ALERTGUARD_DRY_RUN=true`), and post-merge Vercel deployment checks await user merge approval and deployment |
| **Static Preview (`:5500`) Live UI Smoke Check** | **NOT TESTED** | Verified via code review in `app.js`, `farmAccounts.js`, `admin-login.html`, `mandiWorkspace.js`; dedicated live `:5500` manual click-through not executed after final edit |

**Failures Observed:** `0` across all 14 automated suites run after the final edit.
