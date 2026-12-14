# STAGES 4–6 — YOUTUBE, MAP & FULL REGRESSION REPORT

**Branch:** `fix/prod-stabilization-phase1`  
**Base Commit (`origin/main`):** `662737f`  
**Mode:** Verified locally on `TEST_DATABASE_URL` + read-only probes on `https://krishi-vaanii.vercel.app` (zero live DB writes, zero push/deploy applied)

---

## Stage 4 — YouTube Recommendations
- **Diagnosis & Root Cause:**
  - `YOUTUBE_API_KEY` exists in local root `.env` (`backend/.env` did not define it), AND `YOUTUBE_API_KEY` is missing from **Vercel Production Environment Variables**, causing production `POST /api/ai-advisory/youtube-recommendations` to return `{ available: false, reason: "not_configured", videos: [] }`.
  - Stage 3's `dotenv` order fix in `backend/server.js` loads `backend/.env` first and fills missing variables like `YOUTUBE_API_KEY` from root `.env`.
- **Verification (Live YouTube Data API v3 call via `searchAgriculturalVideos`):**
  - `available: true`, `videoCount: 5`, `firstTitle: "టమాట లో ఆకు ముడత నివారణ | Tomato leaf curl virus | tomato fa"`.
- **Action Required for Production:** Add `YOUTUBE_API_KEY` to Vercel Production Environment Variables.

---

## Stage 5 — Map Verification
- **Live Production Verification (`https://krishi-vaanii.vercel.app`, SHA `662737f`):**
  - `GET /api/config/map` → `HTTP 200`, `provider: "maptiler"`, `hasTileUrl: true`.
  - Live MapTiler tile fetch (`5/22/14`) → `HTTP 200`.
  - `GET /api/farmer/location/search?q=Mysuru` → `HTTP 200`, `count: 5`, `sample: "Mysuru, Mysuru taluk, Karnataka, India"`.
- **Stabilized Branch Headless Chrome Verification (`TEST_DATABASE_URL`):**
  - Scrolling `#dashMapContainer` into view lazy-loads Leaflet cleanly (`leafletLoaded: true`), renders **10 live MapTiler tiles (`HTTP 200`, `.leaflet-tile-loaded === 10`)**, and displays marker (`markerCount: 1`).

---

## Stage 6 — Full Cross-App Regression Suite (`13 / 13` Passed, Exit `0`)

All 13 suites ran sequentially against **`TEST_DATABASE_URL`** after all Stage 1–3 code fixes cleanly without modifying test assertions:

| # | Suite | Exit | Key Observed Outcome |
|---|---|---:|---|
| 1 | `backend/tests/chatbotStabilization.test.js` | `0` | OpenRouter daily-429 short-circuits (`1` attempt), Gemini & Groq failovers work across `te/kn/hi/en`, Live AI vs Offline pills persist on reload |
| 2 | `tests/chatbotPhase2Regression.test.js` | `0` | Multi-turn intent classification & degraded fallback banner pass |
| 3 | `backend/tests/chatbotComplete.test.js` | `0` | 4 languages, Mic, Listen, YouTube, Server-off/429/Timeout Retry, Chemical Guard, desktop & mobile `390x844` + `news.html` |
| 4 | `backend/tests/stage2SecurityFixes.test.js` | `0` | Prod `403` on `/test-mandi-alert`, `?secret=` rejected `401`, `/analyze` & `/check-instant` rate-limited, single `#cropDetailsModal`, `alert-guard.html` crash fixed, admin mobile tables visible, `register.html` sends `state` |
| 5 | `backend/tests/stage3AgriNewsTranslation.test.js` | `0` | English news `200`; translation outage returns `translationUnavailable: true` + Telugu notice with `0` English articles |
| 6 | `scripts/verify-news-translations.js` | `0` | Provider registry isolation, Azure/Google/LibreTranslate adapters, Kannada hallucination filter pass |
| 7 | `backend/tests/existingFeaturesRegression.test.js` | `0` | `7/7 PASSED` (Login, Dashboard, Marketplace/Mandi, Crop Alerts, Notifications/AlertGuard, Agri-News, `0` leaked 4000 / `5xx` / page errors) |
| 8 | `backend/tests/perfStep1.test.js` | `0` | `TEST 1, 2, 2B, 3, 4, 5 PASS` (5-min market cache, Voice 3s cutoff, lazy Leaflet/Chart.js, 2-stage seasonal advice) |
| 9 | `backend/tests/publicRlsLockdown.test.js` | `0` | `31/31` owned tables RLS-enforced, `anon`/`authenticated` blocked, backend CRUD smoke passed |
| 10 | `backend/tests/farmAccounts.db.test.js` | `0` | `11/11` immutable FIFO ledger, concurrency, trigger & unit checks pass |
| 11 | `backend/tests/farmAccounts.api.test.js` | `0` | `8/8` JWT/IDOR, validation, concurrency & cancel flow checks pass |
| 12 | `backend/tests/farmAccounts.ui.e2e.test.js` | `0` | `9/9` Chrome desktop & mobile UI ledger checks pass |
| 13 | `backend/tests/farmAccounts.rollbackFreeze.test.js` | `0` | `6/6` rollback write-freeze & unfreeze checks pass |

---

## Remaining Production Prerequisites (External Keys / Quota)
1. **Live Genuine AI Responses (Chatbot & Seasonal AI & News Translation):**
   Add **one** sustainable option in Vercel Production Environment Variables (and `.env` locally):
   - Add **`$10` credits** to existing `OPENROUTER_API_KEY` (raises daily free pool `50 → 1,000/day` and enables paid micro-models), **OR**
   - Add **`GEMINI_API_KEY`** (Google AI Studio — now natively supported for both Chatbot & Agri-News translation), **OR**
   - Add **`GROQ_API_KEY`** (for Chatbot failover) and/or `AZURE_TRANSLATOR_KEY` / `GOOGLE_TRANSLATE_API_KEY` (for Agri-News translation).
2. **YouTube Recommendations in Production:**
   Add existing **`YOUTUBE_API_KEY`** to Vercel Production Environment Variables.
3. **Agri-News Upstream Feed in Production:**
   Ensure Vercel Production holds the valid **`NEWS_API_KEY`** (or valid `NEWSDATA_API_KEY` + `USE_NEWSDATA_API=true`).
