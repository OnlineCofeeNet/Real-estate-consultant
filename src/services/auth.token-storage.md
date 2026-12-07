# Client token storage (apply to src/services/auth.ts)

## 1. After axios import, add:

```ts
axios.defaults.withCredentials = true;
```

## 2. Replace getAuthToken:

```ts
export function getAuthToken(): string | null {
  try {
    // Prefer sessionStorage. Avoid localStorage for tokens (XSS).
    // Primary auth for API is the HttpOnly cookie set by the server.
    return sessionStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}
```

## 3. Replace setAuthToken:

```ts
export function setAuthToken(token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    try { localStorage.removeItem(TOKEN_KEY); } catch {}
  } catch {}
}
```

Full patched file is available in the PR branch artifacts / run against main auth.ts.
