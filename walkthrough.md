# Security Summary

This document summarizes the security remediations and architecture upgrades applied across the PostgreSQL persistence layer, authentication session management, API validation, and error handling.

## Remediated Vulnerabilities & Hardening

1. **Credential Exposure Eliminated (`src/routes/api.ts`)**
   - Replaced generic CRUD exposure on the `users` table with explicit, dedicated routes querying only safe columns (`id`, `uid`, `username`, `displayName`, `description`, `role`, `phone`, `email`, `createdAt`, `lastLoginAt`).
   - Database fields `passwordHash`, `salt`, `securityAnswer1Hash`, and `securityAnswer2Hash` are never selected or serialized in API responses.

2. **Database-Backed Credential & Secret Storage (`src/server/rbac.ts`, `src/server/settingsStore.ts`, `src/server/crypto.ts`)**
   - Removed JSON flat-file credential storage (`users-store.json`) and plain-text bot settings file storage (`bot-settings.json`).
   - Migrated all user accounts, security answers, AI API keys, and bot tokens strictly to PostgreSQL (Cloud SQL) with AES-256-GCM field-level encryption for PII/secrets and PBKDF2-SHA256 / scrypt credential hashing.

3. **Input Validation Across CRUD Routes (`src/routes/api.ts`, `src/routes/auth.ts`, `src/routes/matching.ts`, `src/routes/media.ts`)**
   - Enforced Zod `.strip()` schemas on all domain CRUD mutations (`POST`, `PUT`, `POST /bulk`) and route integer ID parameters (`positiveIntParam`), dropping unexpected fields and rejecting malformed payloads cleanly with HTTP `400`.

4. **HttpOnly Cookie Sessions & CSRF Protection (`src/server/rbac.ts`, `src/routes/auth.ts`, `src/services/auth.ts`, `server.ts`)**
   - Removed authentication token persistence from `localStorage` and `sessionStorage`.
   - Issued signed `HttpOnly; Secure; SameSite=None; Partitioned` authentication cookies paired with `amlak_csrf` double-submit cookies, server HMAC signature checks on `X-CSRF-Token`, and strict `Origin`/`Host` allowlist verification on mutating requests.

5. **Single Source of Truth in PostgreSQL (`src/db/db.ts`, `src/utils/BackupManager.ts`)**
   - Replaced browser Dexie/IndexedDB dual-write tables and offline backup stores with a reactive REST API client targeting PostgreSQL `/api/*` endpoints exclusively.

6. **RBAC on Property, Media & Matching Endpoints (`src/routes/api.ts`, `src/routes/media.ts`, `src/routes/matching.ts`)**
   - Protected `/properties`, `/areas`, `/propertyImages`, `/propertyMedia`, `/propertyRequests`, `/propertyShares`, `/api/media/*`, `/api/matching/*`, and `/api/bot/status` with `authenticateUser` + `requirePermission('properties')`.

7. **Validated SQL `date` Columns & Jalali Calendar Normalization (`src/db/schema.ts`, `src/utils/dateValidation.ts`)**
   - Converted domain date columns from unconstrained `text` to PostgreSQL `date` columns validated via `moment-jalaali` on write and formatted cleanly back to Jalali dates on read.

8. **Sanitized Error Responses (`src/routes/api.ts`, `src/routes/media.ts`, `src/routes/matching.ts`, `src/routes/devAi.ts`, `server.ts`)**
   - Replaced raw internal error message responses with safe Persian error messages while logging full exception details strictly on the server.

## PoC Verification

- **Credential Hash Protection:** `GET /api/users` and `GET /api/users/:id` project explicit column allowlists; responses never contain `passwordHash`, `salt`, or security answer hashes.
- **Unauthenticated & Role-Based Guard:** Direct `GET`/`POST`/`PUT`/`DELETE` requests to `/api/properties`, `/api/media/*`, `/api/matching/*`, or `/api/bot/status` without the `HttpOnly` auth cookie return HTTP `401 Unauthorized`; requests by unprivileged roles return HTTP `403 Forbidden`.
- **CSRF Enforcement:** Mutating `/api/*` requests missing a valid HMAC-signed `X-CSRF-Token` header or sent from a mismatched `Origin` return HTTP `403 CSRF_INVALID` / `CSRF_ORIGIN_MISMATCH`.
- **Schema & Date Rejection:** Sending invalid field types or invalid Jalali calendar dates (e.g., `1403/13/40`) to `/api/contracts` or `/api/cheques` returns HTTP `400 Bad Request` cleanly before reaching PostgreSQL.
- **Client Token Absence:** `localStorage` and `sessionStorage` contain zero bearer/session tokens after sign-in (`window.localStorage` legacy keys purged on module init).
