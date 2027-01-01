# Luxury Wedding Server

Node.js + Express + TypeScript API with **Neon PostgreSQL** (`@neondatabase/serverless`).

## Setup

```bash
cd server
npm install
# Ensure .env has DATABASE_URL (copy from .env.example if needed)
```

## Run

```bash
npm run dev          # http://localhost:4000 (tsx watch)
npm run db:ping      # quick Neon connectivity check
npm run build && npm start
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | API info |
| GET | `/health` | Process health |
| GET | `/health/db` | Neon `SELECT NOW()` + version |

## Env

| Variable | Description |
|----------|-------------|
| `PORT` | Default `4000` (local only) |
| `DATABASE_URL` | Neon connection string (`sslmode=require`) |
| `NODE_ENV` | `development` / `production` |
| `JWT_SECRET` | Signing secret for auth tokens |
| `CLOUDINARY_*` | Signed image uploads (name, key, secret) |
| `CORS_ORIGINS` | Comma-separated website + admin origins (Vercel) |

## Deploy (Vercel)

See root [`DEPLOY.md`](../DEPLOY.md). Root Directory = `server`.

**If you see `FUNCTION_INVOCATION_FAILED`:** open Vercel → Project → **Settings → Environment Variables** and add at least:

- `DATABASE_URL` (Neon)
- `JWT_SECRET`

Then **Redeploy**. Check `/health` — it reports which env vars are present (`hasDatabaseUrl`, etc.).



## Database helper

```ts
import { sql, query } from "./db/pool";

// Tagged template (preferred)
const rows = await sql`SELECT * FROM users WHERE id = ${id}`;

// Parameterized text query
const { rows } = await query("SELECT * FROM users WHERE id = $1", [id]);
```

**Security:** `.env` is gitignored. If this connection string was shared publicly, rotate the Neon password in the console.
