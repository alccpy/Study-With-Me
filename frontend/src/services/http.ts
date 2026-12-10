/**
 * Talks to /api/v1. The access token lives in memory only (never localStorage); the refresh token is an httpOnly cookie the
 * browser sends by itself. When a request gets 401 the client refreshes once (all callers share one refresh) and retries.
 */
const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const HINT_KEY = 'sh-had-session';   // only says "a refresh may succeed"; it is not a credential

export interface ApiUser { id: string; email: string; username: string; emailVerified: boolean }
export interface AuthResponse { accessToken: string; tokenType: string; expiresIn: number; user: ApiUser }

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public fields: { field: string; message: string }[] = [], public retryAfter?: number) { super(message); }
  get isNetwork() { return this.status === 0; }
  fieldMessage(field: string): string | null { return this.fields.find((f) => f.field === field)?.message ?? null; }
}

let accessToken: string | null = null;
let refreshing: Promise<AuthResponse | null> | null = null;
let onExpired: (() => void) | null = null;

export const setAccessToken = (t: string | null) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const onSessionExpired = (fn: (() => void) | null) => { onExpired = fn; };
export const hasSessionHint = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } };
export const setSessionHint = (on: boolean) => { try { if (on) localStorage.setItem(HINT_KEY, '1'); else localStorage.removeItem(HINT_KEY); } catch { /* storage blocked */ } };

async function parseError(res: Response): Promise<ApiError> {
  let body: { code?: string; message?: string; fields?: { field: string; message: string }[] } = {};
  try { body = await res.json(); } catch { /* not JSON */ }
  const ra = Number(res.headers.get('Retry-After'));
  return new ApiError(res.status, body.code ?? 'ERROR', body.message ?? `Request failed (${res.status}).`, body.fields ?? [], Number.isFinite(ra) && ra > 0 ? ra : undefined);
}

async function raw(path: string, init: RequestInit): Promise<Response> {
  try { return await fetch(`${BASE}/api/v1${path}`, { credentials: 'include', ...init }); }
  catch { throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection and try again.'); }
}

const jsonInit = (method: string, body: unknown, extra: Record<string, string> = {}): RequestInit => ({
  method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra }, body: body !== undefined ? JSON.stringify(body) : undefined,
});

/** An access token that is good for at least another 30 seconds, refreshing it first when needed. Null when signed out. */
export async function freshAccessToken(): Promise<string | null> {
  const exp = (t: string) => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000; } catch { return 0; } };
  if (accessToken && exp(accessToken) - Date.now() > 30_000) return accessToken;
  const r = await refreshSession();
  return r ? r.accessToken : null;
}

/** Swaps the refresh cookie for a new access token. Concurrent callers share one request. Returns null when there is no valid session. */
export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshing) {
    refreshing = (async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await raw('/auth/refresh', jsonInit('POST', undefined, { 'X-Requested-With': 'fetch' }));
        if (res.ok) { const r = (await res.json()) as AuthResponse; accessToken = r.accessToken; setSessionHint(true); return r; }
        if (res.status !== 401) throw await parseError(res);
        // Another tab may have rotated the cookie a moment ago; one retry picks up the new one.
        if (attempt === 0) await new Promise((r) => setTimeout(r, 400));
      }
      accessToken = null; setSessionHint(false);
      return null;
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

export async function api<T = void>(path: string, opts: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const { method = 'GET', body, auth = true } = opts;
  const send = () => raw(path, { ...jsonInit(method, body), headers: { ...(jsonInit(method, body).headers as Record<string, string>), ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) } });
  let res = await send();
  if (res.status === 401 && auth) {
    const r = await refreshSession();
    if (!r) { onExpired?.(); throw await parseError(res); }
    res = await send();
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Auth calls that return a session. They set the access token. */
export async function authCall(path: string, body: unknown): Promise<AuthResponse> {
  const res = await raw(path, jsonInit('POST', body));
  if (!res.ok) throw await parseError(res);
  const r = (await res.json()) as AuthResponse;
  accessToken = r.accessToken; setSessionHint(true);
  return r;
}

export async function logoutRequest(): Promise<void> {
  try { await raw('/auth/logout', jsonInit('POST', undefined, { 'X-Requested-With': 'fetch' })); } catch { /* the cookie expires on its own */ }
  accessToken = null; setSessionHint(false);
}
