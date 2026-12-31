# BriefReady — Render Deployment Guide

This guide covers deploying **BriefReady** as a single full-stack Web Service on Render, backed by Render Managed PostgreSQL and Firebase Authentication.

---

## 1. Architecture Overview

- **Single Render Web Service** (`NODE_ENV=production`):
  - Express serves the Vite-built React frontend from `dist/`
  - Express serves all REST APIs under `/api/*`
  - `ws` WebSocket server attaches to the same HTTP server at `/ws` (`wss://` in production)
- **Database**: Render Managed PostgreSQL (`DATABASE_URL` with TLS)
- **Authentication**: Firebase Authentication (client) + Firebase Admin SDK (server)

---

## 2. Render Service Configuration

Create a new **Web Service** in the Render Dashboard connected to your repository:

| Setting | Value |
| --- | --- |
| **Root Directory** | `pro` (or repository root if `package.json` is at root) |
| **Environment** | `Node` |
| **Build Command** | `npm ci && npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/api/health` |

> **Note:** `server.ts` binds to `0.0.0.0` and listens on `process.env.PORT` (injected automatically by Render). When `NODE_ENV=production`, Express serves `dist/` directly and never boots the Vite dev server.

---

## 3. PostgreSQL Setup

1. In the Render Dashboard, create a **PostgreSQL** database.
2. Copy the **Internal Database URL** (for services in the same Render region).
3. Set `DATABASE_URL` in your Web Service's **Environment** tab to that Internal Database URL.
4. Set `DB_SSL="require"` and `DB_SSL_REJECT_UNAUTHORIZED="true"` (default for Render managed Postgres).

### Running Database Migrations

Run Drizzle migrations against your Render PostgreSQL database before (or right after) the first deploy:

```bash
npm run db:migrate
```

You can run this from your local machine using the **External Database URL** or from the Render **Shell** tab using the configured `DATABASE_URL`. Never run destructive resets in production.

---

## 4. Environment Variables

Configure the following in the Render Dashboard (**Environment** tab). See `.env.example` for full descriptions.

### Required
- `NODE_ENV`: `production`
- `DATABASE_URL`: Render PostgreSQL Internal Database URL
- `APP_URL`: Your public Render URL (e.g. `https://briefready.onrender.com`)
- `LOCAL_AUTH_SECRET`: Random 48-byte hex string (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
- `FIREBASE_PROJECT_ID`: Your Firebase project ID
- `FIREBASE_SERVICE_ACCOUNT`: Full JSON string of your Firebase service account key
- `VITE_FIREBASE_API_KEY`: Firebase client API key
- `VITE_FIREBASE_AUTH_DOMAIN`: `<project-id>.firebaseapp.com`
- `VITE_FIREBASE_PROJECT_ID`: Your Firebase project ID
- `VITE_FIREBASE_STORAGE_BUCKET`: `<project-id>.appspot.com`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`: Firebase sender ID
- `VITE_FIREBASE_APP_ID`: Firebase app ID

### Optional / AI & Admin
- `GEMINI_API_KEY`: Google GenAI API key
- `GROQ_API_KEY`: Groq API key (used by Webora AI/RAG and fallback)
- `WEBORA_LLM_MODEL`: Optional Groq model override
- `ADMIN_EMAILS`: Comma-separated list of admin email addresses
- `DB_SSL`: `require`
- `DB_SSL_REJECT_UNAUTHORIZED`: `true`
- `PG_POOL_MAX`: `10`

> **Important:** `VITE_*` variables are baked into the client bundle at build time (`npm run build`), so changing them requires a rebuild/redeploy.

---

## 5. Firebase Authorized Domain & Google OAuth Setup

1. Open the **Firebase Console** → **Authentication** → **Settings** → **Authorized domains**.
2. Click **Add domain** and add your Render domain (e.g. `briefready.onrender.com`).
3. Under **Sign-in method**, ensure **Email/Password** and **Google** are enabled.
4. In **Google Cloud Console** → **APIs & Services** → **Credentials**, verify your OAuth 2.0 Client ID's **Authorized JavaScript origins** and **Authorized redirect URIs** include `https://<your-app>.onrender.com` and `https://<project-id>.firebaseapp.com/__/auth/handler`.

---

## 6. Health & WebSocket Verification

### Health Endpoints
- `GET /api/health` — Returns `{ ok: true, uptime, postgres, environment }`.
- `GET /api/health/db` — Executes `SELECT 1` against PostgreSQL and returns `200` if reachable, or `503` if not.

### WebSocket Testing (`/ws`)
The frontend connects same-origin to `wss://<your-app>.onrender.com/ws` and sends `{ type: 'auth', token: '<firebase-id-token>' }`.
You can verify the endpoint is reachable with `wscat`:

```bash
npx wscat -c wss://<your-app>.onrender.com/ws
```

---

## 7. Common Deployment Errors & Fixes

| Error | Cause | Fix |
| --- | --- | --- |
| `Production build not found at dist/index.html` | `npm run build` did not run before `npm start` | Set Build Command to `npm ci && npm run build` |
| `WebSocket connection failed: 404` | Frontend connecting to wrong host/port or `/ws` not attached | Ensure single-service deployment; `AuthContext.tsx` connects same-origin to `/ws` |
| `Role assignment failed` | Missing DB tables or Firebase Admin credentials | Run `npm run db:migrate` and verify `FIREBASE_SERVICE_ACCOUNT` |
| `auth/unauthorized-domain` on Google Sign-In | Render domain not added to Firebase | Add `*.onrender.com` domain in Firebase Console → Authorized domains |
| `503` on `/api/health/db` | `DATABASE_URL` missing or SSL mismatch | Set `DATABASE_URL` to Render Internal URL and `DB_SSL=require` |
