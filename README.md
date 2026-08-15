# LMB Server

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
| `PORT` | Default `4000` |
| `DATABASE_URL` | Neon connection string (`sslmode=require`) |
| `NODE_ENV` | `development` / `production` |

## Database helper

```ts
import { sql, query } from "./db/pool";

// Tagged template (preferred)
const rows = await sql`SELECT * FROM users WHERE id = ${id}`;

// Parameterized text query
const { rows } = await query("SELECT * FROM users WHERE id = $1", [id]);
```

**Security:** `.env` is gitignored. If this connection string was shared publicly, rotate the Neon password in the console.
