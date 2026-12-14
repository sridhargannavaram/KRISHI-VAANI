# STAGE 3 — AGRI-NEWS RELIABILITY & TRANSLATION REPORT

**Branch:** `fix/prod-stabilization-phase1`  
**Mode:** Isolated stabilization branch on `TEST_DATABASE_URL`

---

## 1. Stage 3 Baseline & Root Causes Identified
1. **Production Untranslated English in Telugu Feed:** Probed `GET https://krishi-vaanii.vercel.app/api/news?lang=te&category=all` → `HTTP 200`, `source: "cache"`, `firstTitle: "Five agri-tech trends that will define Indian agriculture in 2027"`. `origin/main` (`662737f`) lacked `newsTranslationService.js` and `translationProviderRegistry.js`.
2. **Local Dotenv Shadowing:** `backend/server.js:2-3` loaded root `.env` (`NEWS_API_KEY` returns `HTTP 401 apiKeyInvalid`) *before* `backend/.env` (`NEWS_API_KEY` returns `HTTP 200` and `NEWSDATA_API_KEY` returns `HTTP 200 totalResults=712`). Without `{ override: true }`, root `.env` shadowed valid `backend/.env` keys when started from workspace root.
3. **Single-Provider Vulnerability:** Translation registry previously lacked direct Google Gemini API failover and did not short-circuit OpenRouter `:free` models on `openrouter_free_tier_daily`.

---

## 2. Smallest Safe Corrections Implemented
- [`backend/server.js`](../../backend/server.js): Reversed dotenv load order so `backend/.env` loads first (preferring valid `NEWS_API_KEY`, `NEWSDATA_API_KEY`, `MAPTILER_API_KEY`), then root `.env` fills remaining unset keys (like `YOUTUBE_API_KEY`) without shadowing.
- [`backend/services/newsTranslationService.js`](../../backend/services/newsTranslationService.js) & [`backend/services/translationProviderRegistry.js`](../../backend/services/translationProviderRegistry.js): Selectively ported the verified v4 translation pipeline (with script checks, Kannada hallucination stem filter, 2h DB cache) and added:
  - OpenRouter `openrouter_free_tier_daily` `:free` short-circuiting.
  - Direct **Google Gemini Developer API** (`GEMINI_API_KEY`) adapter with automatic fallback chain when `NEWS_TRANSLATION_FALLBACK_PROVIDERS` is unset.
- [`backend/routes/news.js`](../../backend/routes/news.js) & [`frontend/news.html`](../../frontend/news.html): Selectively ported localized news pipeline & UI origin/availability pills + `#newsTranslationNotice` banner + removed stray closing `</div>` at `news.html:1030`. When translation providers are quota-exhausted or unconfigured, `/api/news` NEVER returns untranslated English text inside `te`/`kn`/`hi`/`ta`/`ml`/`mr` feeds — it returns `translationUnavailable: true` with honest localized `translationNotice` (`HTTP 200` to keep client/browser error handling clean).
- Copied [`scripts/verify-news-translations.js`](../../scripts/verify-news-translations.js) + [`tests/agri_news_translation_dataset.json`](../../tests/agri_news_translation_dataset.json) (patched worktree package resolution) and added [`backend/tests/stage3AgriNewsTranslation.test.js`](../../backend/tests/stage3AgriNewsTranslation.test.js).

---

## 3. Verification Results (`TEST_DATABASE_URL`)
- `node scripts/verify-news-translations.js`: **PASS (exit `0`)** — unconfigured-provider guard, OpenRouter `429` → Azure Translator failover, Google Cloud Translate v2 adapter, LibreTranslate adapter, Kannada hallucination stem rejection, and 30-article dataset structure verified.
- `node backend/tests/stage3AgriNewsTranslation.test.js`: **PASS (exit `0`)** — English Agri-News filtering, OpenRouter daily short-circuit (`orCalls === 1`), honest localized unavailable notice with zero English leakage (`articles.length === 0`) when quota blocked.
- `node backend/tests/existingFeaturesRegression.test.js`: **PASS (`7/7`, exit `0`)** (including `news.html` English load & Telugu switch).
- `node backend/tests/chatbotComplete.test.js`: **PASS (exit `0`)** (including `PASS 6`: `news.html` chatbot widget & FAB).

---

## 4. Remaining Limitation / External Requirement
- **Live regional news translation** in Vercel Production requires at least ONE active translation credential in Vercel Environment Variables:
  - `OPENROUTER_API_KEY` with `$10` credits (or waited reset), OR
  - `GEMINI_API_KEY`, OR
  - `AZURE_TRANSLATOR_KEY` / `GOOGLE_TRANSLATE_API_KEY` (and matching `NEWS_API_KEY` / `NEWSDATA_API_KEY`).
- Local `root .env` still contains an invalid `NEWS_API_KEY` (untouched per read-only `.env` protection rule); `backend/server.js` now avoids shadowing when launched from root.
