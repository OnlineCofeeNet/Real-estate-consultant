# Security Hardening (2026-12)

## Stage 1 — AUTH_SECRET (done in `src/server/crypto.ts`)

In production the server **throws** if `AUTH_SECRET` is missing.

```bash
# Generate and set:
openssl rand -hex 32
# .env / host env:
AUTH_SECRET=<that value>
NODE_ENV=production
```

Optional separate encryption key: `DATA_ENCRYPTION_KEY`.

## Stage 2 — server.ts middleware (done on this branch)

`server.ts` now includes:

```ts
import cookieParser from 'cookie-parser';
import apiRouter from './src/routes/api.ts';
import { ..., csrfProtection } from './src/server/rbac.ts';
import { securityHeaders } from './src/server/security.ts';

app.use(cookieParser());
app.use(securityHeaders);
app.use('/api', csrfProtection, apiRouter);
```

**Note:** The branch currently ships a **streamlined** `server.ts` with the secure middleware stack (auth, finance, domain CRUD + CSRF).  
If you need the full bot/Telegram surface from `main`, merge bot routes from `main`'s `server.ts` **on top of** these three middleware lines — do not remove cookie-parser / CSRF / apiRouter.

## Stage 3 — client token storage

In `src/services/auth.ts`:

1. `axios.defaults.withCredentials = true`
2. Store token only in `sessionStorage` (not `localStorage`)
3. Prefer HttpOnly cookie from the server as the source of truth

See `src/services/auth.token-storage.md` for exact snippets.

## Also on this branch

| Item | File |
|------|------|
| RBAC on all domain CRUD | `src/routes/api.ts` |
| No passwordHash via users list | `getAllUsersSafe` only |
| Safe API errors | `src/routes/api.ts` |
| TLS DB defaults | `src/db/index.ts` |
| CSP + HSTS | `src/server/security.ts` |

## Production env checklist

```
NODE_ENV=production
AUTH_SECRET=<openssl rand -hex 32>
SQL_SSL=true
# SQL_SSL_CA=...
ALLOWED_ORIGIN=https://your-domain.example
```
