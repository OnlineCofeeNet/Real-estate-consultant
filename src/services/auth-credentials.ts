import axios from 'axios';

/** Side-effect module: enable credentialed requests (HttpOnly cookies + CSRF). */
axios.defaults.withCredentials = true;

export function storeAuthToken(tokenKey: string, token: string): void {
  try {
    sessionStorage.setItem(tokenKey, token);
    try { localStorage.removeItem(tokenKey); } catch {}
  } catch {}
}

export function readAuthToken(tokenKey: string): string | null {
  try {
    return sessionStorage.getItem(tokenKey) || null;
  } catch {
    return null;
  }
}

export function clearAuthTokenStorage(tokenKey: string): void {
  try {
    sessionStorage.removeItem(tokenKey);
    localStorage.removeItem(tokenKey);
  } catch {}
}
