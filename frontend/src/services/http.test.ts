import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, getAccessToken, onSessionExpired, refreshSession, setAccessToken } from './http';

const json = (status: number, body?: unknown, headers: Record<string, string> = {}) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
const session = (token: string) => ({ accessToken: token, tokenType: 'Bearer', expiresIn: 900, user: { id: 'u1', email: 'a@b.co', username: 'a', emailVerified: false } });

describe('api client', () => {
  beforeEach(() => { setAccessToken(null); onSessionExpired(null); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('sends the access token and parses JSON', async () => {
    const f = vi.fn().mockResolvedValue(json(200, [{ id: 1 }]));
    vi.stubGlobal('fetch', f);
    setAccessToken('tok');
    expect(await api('/tasks')).toEqual([{ id: 1 }]);
    expect((f.mock.calls[0][1].headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(f.mock.calls[0][1].credentials).toBe('include');
  });

  it('turns an error body into an ApiError with field messages', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(400, { status: 400, code: 'VALIDATION_FAILED', message: 'Not valid', fields: [{ field: 'title', message: 'Too long' }] })));
    setAccessToken('tok');
    const e = await api('/tasks', { method: 'POST', body: {} }).catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(400);
    expect(e.fieldMessage('title')).toBe('Too long');
  });

  it('reports a lost connection as a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('failed')));
    const e = await api('/tasks').catch((x) => x);
    expect(e.isNetwork).toBe(true);
  });

  it('reads Retry-After from a 429', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(429, { code: 'RATE_LIMITED', message: 'slow down' }, { 'Retry-After': '120' })));
    const e = await api('/tasks', { auth: false }).catch((x) => x);
    expect(e.retryAfter).toBe(120);
  });

  it('on 401 refreshes once and retries with the new token', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(json(401, { code: 'UNAUTHORIZED', message: 'x' }))
      .mockResolvedValueOnce(json(200, session('fresh')))
      .mockResolvedValueOnce(json(200, { ok: true }));
    vi.stubGlobal('fetch', f);
    setAccessToken('old');
    expect(await api('/tasks')).toEqual({ ok: true });
    expect(f.mock.calls[1][0]).toContain('/auth/refresh');
    expect((f.mock.calls[1][1].headers as Record<string, string>)['X-Requested-With']).toBeTruthy();   // required by the server for cookie endpoints
    expect((f.mock.calls[2][1].headers as Record<string, string>).Authorization).toBe('Bearer fresh');
    expect(getAccessToken()).toBe('fresh');
  });

  it('several requests failing together share one refresh', async () => {
    let refreshes = 0;
    const f = vi.fn(async (url: string, init: RequestInit) => {
      if (url.includes('/auth/refresh')) { refreshes++; await new Promise((r) => setTimeout(r, 20)); return json(200, session('fresh')); }
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer fresh' ? json(200, { ok: true }) : json(401, { code: 'UNAUTHORIZED', message: 'x' });
    });
    vi.stubGlobal('fetch', f);
    setAccessToken('old');
    const results = await Promise.all([api('/a'), api('/b'), api('/c')]);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refreshes).toBe(1);
  });

  it('signals session expiry when the refresh is refused', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, { code: 'UNAUTHORIZED', message: 'x' })));
    const expired = vi.fn(); onSessionExpired(expired);
    setAccessToken('old');
    const p = api('/tasks').catch((x) => x);
    await vi.advanceTimersByTimeAsync(1000);   // the one retry after a short wait
    const e = await p;
    vi.useRealTimers();
    expect(e.status).toBe(401);
    expect(expired).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
  });

  it('a refresh that fails because of the server is not treated as a logout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(503, { code: 'ERROR', message: 'down' })));
    await expect(refreshSession()).rejects.toMatchObject({ status: 503 });
  });

  it('does not attach a token or refresh for public calls', async () => {
    const f = vi.fn().mockResolvedValue(json(401, { code: 'UNAUTHORIZED', message: 'Incorrect' }));
    vi.stubGlobal('fetch', f);
    setAccessToken('tok');
    await api('/auth/reset-password', { method: 'POST', body: {}, auth: false }).catch(() => {});
    expect(f).toHaveBeenCalledTimes(1);
    expect((f.mock.calls[0][1].headers as Record<string, string>).Authorization).toBeUndefined();
  });
});
