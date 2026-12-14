# STAGE 1 — AI CHATBOT STABILIZATION REPORT

**Branch:** `fix/prod-stabilization-phase1`  
**Base Commit (`origin/main`):** `662737f7c9f13913740607b7204ba5446c466b71`  
**Mode:** Isolated stabilization branch on `TEST_DATABASE_URL` (zero live DB / `.env` / production mutations)

---

## 1. Stage 1 Baseline
- Existing test baseline on `origin/main` (`662737f`): `chatbotPhase2Regression.test.js` (exit `0`) and `chatbotComplete.test.js` (exit `0`).
- Live OpenRouter key probe (`GET https://openrouter.ai/api/v1/auth/key` + `:free` probe):
  - `is_free_tier: true`, `X-RateLimit-Limit: 50`, `X-RateLimit-Remaining: 0`, `X-RateLimit-Reset: 1797292800000` (`2026-12-15T00:00:00Z`), `limit_source: openrouter_free_tier_daily`.
  - Baseline code in `backend/routes/ai.js` sent up to 3 consecutive rejected HTTP requests per chat turn when OpenRouter `:free` quota hit `429`, had single-provider lock-in (OpenRouter only), did not return attribution on `POST /api/ai-advisory`, and did not persist `degraded` fallback status across page reloads in `chatbotAssistant.js`.

---

## 2. Root Cause Identified
1. **Quota Exhaustion & Cascade Waste:** The configured free-tier OpenRouter key shares a strict **50 requests/day** `:free` pool across `/chat`, `/seasonal`, and `/`. When exhausted, `ai.js` kept attempting all `:free` fallback models (`gemma-4-31b-it:free` → `gemma-4-26b-a4b-it:free` → `openrouter/free`) on every turn, and only had a 20s cooldown.
2. **Single-Provider Lock-In:** No support existed for Google Gemini (`GEMINI_API_KEY`), Groq (`GROQ_API_KEY`), or OpenAI-compatible fallback endpoints.
3. **Reload Attribution Loss:** `chatbotAssistant.js` persisted `source` in `chatHistory`, but `restoreSavedChatBubbles()` dropped `.chat-fallback-note` and Retry on reload, and lacked an explicit `Live AI` vs `AI (Cached)` indicator.

---

## 3. Smallest Safe Corrections Implemented
1. **[`backend/services/llmProviderService.js`](../../backend/services/llmProviderService.js):** Added sustainable multi-provider orchestration with `openrouter_free_tier_daily` short-circuiting (stops `:free` retries on the first `429` daily exhaustion and stores bounded reset cooldown), paid-model pass-through, and optional failover to **Google Gemini Developer API** (`GEMINI_API_KEY` / `GOOGLE_AI_API_KEY`), **Groq** (`GROQ_API_KEY`), and custom `LLM_API_URL`.
2. **[`backend/routes/ai.js`](../../backend/routes/ai.js):** Refactored `/chat`, `/`, and `/seasonal` to share `callWithProviders()`, preserving `[seasonal-ai-failure]` safe logging, `stripReasoningText()`, `isCleanRegionalOutput()`, and `applyChemicalSafetyGuard()`, while returning `source`, `degraded`, `provider`, `model`, and `fallbackReason`.
3. **[`frontend/assets/js/chatbotAssistant.js`](../../frontend/assets/js/chatbotAssistant.js) & [`frontend/assets/css/styles.css`](../../frontend/assets/css/styles.css):** Added 7-language `Live AI` (`.chat-source-pill.is-ai`) and `AI (Cached)` (`.chat-source-pill.is-cached`) pills alongside `.chat-fallback-note`, and persisted `degraded` + `fallbackReason` so badges and Retry buttons survive page reload.
4. **[`.env.example`](../../.env.example), [`backend/.env.example`](../../backend/.env.example), & [`backend/tests/chatbotStabilization.test.js`](../../backend/tests/chatbotStabilization.test.js):** Documented optional variable names (no values) and added end-to-end Stage 1 verification tests.

---

## 4. Verification Results (`TEST_DATABASE_URL`)
- `node backend/tests/chatbotStabilization.test.js`: **PASS (exit `0`)** — confirmed `openrouterCalls === 1` short-circuit on `openrouter_free_tier_daily`, Gemini failover across `te/kn/hi/en`, Groq failover, multi-turn crop persistence (`tomato`), fallback attribution on `/` and `/chat`, and reload persistence of Live AI vs Fallback UI pills in headless Chrome.
- `node tests/chatbotPhase2Regression.test.js`: **PASS (exit `0`)**
- `node backend/tests/chatbotComplete.test.js`: **PASS (exit `0`)**
- `node backend/tests/existingFeaturesRegression.test.js`: **PASS (`7/7`, exit `0`)**
- `node backend/tests/perfStep1.test.js`: **PASS (exit `0`)**

---

## 5. Remaining Limitation / External Requirement
- **Live `200` LLM inference is still quota-blocked in `.env` and Vercel Production** until `2026-12-15T00:00:00Z` OR until you add **one** of:
  - **`$10` credits to the existing OpenRouter account** (raises `:free` pool from `50/day` to `1,000/day` and enables `$0.024–$0.05/1M` paid models), OR
  - **`GEMINI_API_KEY`** (Google AI Studio free/low-cost tier for `gemini-2.5-flash-lite` / `gemini-2.5-flash`), OR
  - **`GROQ_API_KEY`** (Groq `llama-3.3-70b-versatile`).
