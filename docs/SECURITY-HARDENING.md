# Security Hardening (2026-12)

## Already applied on this branch

1. **AUTH_SECRET fail-fast** (`src/server/crypto.ts`) — production refuses to start without `AUTH_SECRET`.
2. **PostgreSQL TLS** (`src/db/index.ts`) — `rejectUnauthorized: true` in production unless `SQL_SSL_INSECURE=true`. Optional `SQL_SSL_CA`.
3. **RBAC on all domain CRUD** (`src/routes/api.ts`) — customers, contracts, properties, etc. require `authenticateUser` + permission. Users list uses `getAllUsersSafe` only (no `passwordHash`).
4. **Safe API errors** — clients get `خطای داخلی سرور`; details go to server logs only.
5. **CSP + HSTS** (`src/server/security.ts`).
6. **securityBootstrap helper** (`src/server/securityBootstrap.ts`).

## Required one-time wire-up in `server.ts` (3 places)

```ts
// 1) imports
import cookieParser from 'cookie-parser';
import apiRouter from './src/routes/api.ts';
import { authenticateUser, requireRole, requirePermission, csrfProtection, type AuthenticatedRequest } from './src/server/rbac.ts';
import { securityHeaders } from './src/server/security.ts';

// 2) after cors(...)
app.use(cookieParser());
app.use(securityHeaders);

// 3) after finance router
app.use('/api', csrfProtection, apiRouter);
```

Without (2), `req.cookies` is always undefined and HttpOnly auth / CSRF cookies cannot be read.

## Client token storage (recommended)

In `src/services/auth.ts`:

- Set `axios.defaults.withCredentials = true`
- Store token only in `sessionStorage` (not `localStorage`)
- Prefer the server HttpOnly cookie as the source of truth

## Env checklist for production

```
AUTH_SECRET=<openssl rand -hex 32>
DATA_ENCRYPTION_KEY=<optional separate key>
SQL_SSL=true
# SQL_SSL_CA=...   preferred
# SQL_SSL_INSECURE=true  only for self-signed labs
ALLOWED_ORIGIN=https://your-domain.example
NODE_ENV=production
```
