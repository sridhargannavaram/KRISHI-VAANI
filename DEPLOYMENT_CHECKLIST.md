# KRISHI VAANI - Vercel Deployment Checklist

This document details the exact environment variables, secret designations, formatting requirements, deployment steps, and post-deployment validation checks for deploying **KRISHI VAANI** to Vercel.

---

## 1. Environment Variables for Vercel (Production & Preview)

Configure these variables in the **Vercel Project Dashboard** under **Settings > Environment Variables**.

| Variable Name | Environments | Secret? | Description / Required Value |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Production, Preview | No | `production` |
| `FRONTEND_URL` | Production, Preview | No | `https://krishi-vaanii.vercel.app` |
| `ALLOWED_ORIGINS` | Production, Preview | No | `https://krishi-vaanii.vercel.app` |
| `DATABASE_URL` | Production, Preview | **YES** | Supabase Transaction Pooler URL (`port 6543`), e.g., `postgresql://postgres.xxx:XXXX@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres` |
| `JWT_SECRET` | Production, Preview | **YES** | Cryptographically random string (min 32 characters) |
| `CRON_SECRET` | Production, Preview | **YES** | Random 32+ character string (used by Vercel Cron `Authorization: Bearer <CRON_SECRET>`) |
| `OPENWEATHER_API_KEY` | Production, Preview | **YES** | OpenWeatherMap API key |
| `MAPTILER_API_KEY` | Production, Preview | **YES (Secret-ish)** | MapTiler Cloud API key for street & satellite vector/raster map tiles (must be restricted to the production domain `krishi-vaanii.vercel.app` in MapTiler account settings) |
| `NEWS_API_KEY` | Production, Preview | **YES** | NewsAPI key |
| `OPENROUTER_API_KEY` | Production, Preview | **YES** | OpenRouter AI Advisory API key |
| `DATA_GOV_API_KEY` | Production, Preview | **YES** | Government of India data.gov.in API key |
| `TWILIO_ACCOUNT_SID` | Production, Preview | **YES** | Twilio Account SID (`AC...`) |
| `TWILIO_AUTH_TOKEN` | Production, Preview | **YES** | Twilio Auth Token |
| `TWILIO_VERIFY_SERVICE_SID` | Production, Preview | **YES** | Twilio Verify Service SID (`VA...`) |
| `TWILIO_PHONE_NUMBER` | Production, Preview | **YES** | Twilio sender phone number in E.164 format |
| `ADMIN_EMAIL` | Production, Preview | **YES** | Administrator email for backend management |
| `ADMIN_MOBILE` | Production, Preview | **YES** | Administrator mobile number |
| `FIREBASE_API_KEY` | Production, Preview | No | Public Firebase Web API Key |
| `FIREBASE_AUTH_DOMAIN` | Production, Preview | No | Firebase Auth Domain |
| `FIREBASE_PROJECT_ID` | Production, Preview | No | Firebase Project ID |
| `FIREBASE_STORAGE_BUCKET`| Production, Preview | No | Firebase Storage Bucket |
| `FIREBASE_MESSAGING_SENDER_ID` | Production, Preview | No | Firebase Messaging Sender ID |
| `FIREBASE_APP_ID` | Production, Preview | No | Firebase App ID |
| `FIREBASE_VAPID_KEY` | Production, Preview | No | Firebase Public Web Push VAPID Key |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Production, Preview | **YES** | Single-line JSON or Base64 string of service account JSON (details below) |
| `RUN_DB_INIT` | Production, Preview | No | Set to `false` (run `scripts/init-db.js` manually or only during migrations) |

### Variables to OMIT from Vercel (Leave Unset)
The following variables must **NOT** be added in Vercel (leave them unset in both Production and Preview environments):
- **`ENABLE_DEV_LOGIN`**: **DO NOT ADD** to Vercel (leave unset). Leaving it unset ensures bypass and mock logins are strictly disabled in production.
- **`ALERTGUARD_DRY_RUN`**: **DO NOT ADD** to Vercel (leave unset). Leaving it unset ensures live cron jobs operate normally without simulation mode.
- **`ADMIN_PASSWORD`**: **DO NOT ADD** to Vercel (leave unset). Admin accounts must only be initialized via local/CLI seed scripts, never exposed in cloud environment variables.

---

## 2. How to Format FIREBASE_SERVICE_ACCOUNT_KEY

In serverless environments like Vercel, multi-line JSON or private key strings with raw line breaks can cause syntax or environment parsing errors.

### Recommended Format (Single-Line JSON):
Minify the downloaded Google service account key JSON file into a single line without literal newlines:
```json
{"type":"service_account","project_id":"your-project","private_key_id":"xxx","private_key":"-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC...\n-----END PRIVATE KEY-----\n","client_email":"firebase-adminsdk-xxx@your-project.iam.gserviceaccount.com","client_id":"xxx","auth_uri":"https://accounts.google.com/o/oauth2/auth","token_uri":"https://oauth2.googleapis.com/token","auth_provider_x509_cert_url":"https://www.googleapis.com/oauth2/v1/certs","client_x509_cert_url":"https://www.googleapis.com/robot/v1/metadata/x509/..."}
```

### Alternative Format (Base64 Encoded):
Alternatively, encode the entire `serviceAccountKey.json` into a single base64 string:
```bash
# In PowerShell:
[Convert]::ToBase64String([IO.File]::ReadAllBytes('backend/serviceAccountKey.json'))
```
Paste the resulting single-line base64 string directly as the value of `FIREBASE_SERVICE_ACCOUNT_KEY`. The backend `notificationService.js` automatically detects and decodes both base64 and standard JSON strings.

---

## 3. Deployment Steps

1. **Pre-Deployment Database Initialization**:
   - Ensure the Supabase schema and market coordinates are initialized:
     ```bash
     node scripts/init-db.js
     ```
2. **Commit and Push**:
   - Commit all deployment configurations:
     ```bash
     git add vercel.json package.json backend/ .env.example DEPLOYMENT_CHECKLIST.md scripts/
     git commit -m "Configure production deployment for Vercel"
     git push origin main
     ```
3. **Configure Environment Variables in Vercel**:
   - Open Vercel Dashboard > Your Project > Settings > Environment Variables.
   - Add all variables listed in Section 1 above for both **Production** and **Preview**.
4. **Trigger Deployment**:
   - Either trigger deployment via Git push to the connected repository branch:
     ```bash
     git push origin main
     ```
   - Or deploy via Vercel CLI:
     ```bash
     npx vercel --prod
     ```

---

## 4. Post-Deployment Checklist

After the deployment completes, verify the following endpoints and features:

- [ ] **Health Check**: `GET https://krishi-vaanii.vercel.app/api-status` returns `200 OK` with `status: "online"`.
- [ ] **Frontend Routing**:
  - [ ] `https://krishi-vaanii.vercel.app/` loads `index.html`.
  - [ ] `https://krishi-vaanii.vercel.app/dashboard.html` loads successfully.
  - [ ] `https://krishi-vaanii.vercel.app/marketplace.html` loads successfully.
  - [ ] `https://krishi-vaanii.vercel.app/news.html` loads successfully.
- [ ] **PWA & Push Notifications**:
  - [ ] `https://krishi-vaanii.vercel.app/manifest.json` returns `200 OK`.
  - [ ] `https://krishi-vaanii.vercel.app/firebase-messaging-sw.js` returns `200 OK` and includes header `Service-Worker-Allowed: /`.
- [ ] **Static Assets**:
  - [ ] `https://krishi-vaanii.vercel.app/assets/css/styles.css` returns `200 OK`.
- [ ] **Live API Integration**:
  - [ ] `GET https://krishi-vaanii.vercel.app/api/weather/current?lat=12.97&lon=77.59` returns live weather data with `200 OK`.
  - [ ] `GET https://krishi-vaanii.vercel.app/api/market-prices/commodities` returns commodity lists with `200 OK`.
- [ ] **Vercel Cron Jobs**:
  - [ ] Check Vercel Dashboard > **Cron Jobs** tab to confirm `/api/cron/alerts` and `/api/market-prices/sync-cron` are active.
  - [ ] Verify that manual invocation without `CRON_SECRET` returns `401 Unauthorized`.
  - [ ] Verify that invocation with `Authorization: Bearer <CRON_SECRET>` executes successfully.
- [ ] **Farmer Avatar Uploads**:
  - [ ] Log in as farmer, upload a profile photo (< 200 KB).
  - [ ] Refresh the page and confirm the avatar renders from `/api/profile/avatar/:id`.
