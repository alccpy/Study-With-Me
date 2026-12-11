import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError, api, authCall, hasSessionHint, logoutRequest, onSessionExpired, refreshSession, setAccessToken, setSessionHint, type ApiUser } from '../services/http';
import { importLegacyData, type ImportSummary } from '../services/legacyImport';

export interface Session { id: string; email: string; username: string; emailVerified: boolean }
type Status = 'loading' | 'anon' | 'authed';
interface AuthValue {
  status: Status;
  /** The signed-in user, or null. */
  session: Session | null;
  /** Shown once after the first login when old browser-only data was uploaded to the account. */
  importSummary: ImportSummary | null;
  dismissImportSummary: () => void;
  login: (email: string, password: string) => Promise<void>;
  /** Creates the account and returns its recovery code (shown once). The page then calls login(). */
  register: (email: string, username: string, password: string) => Promise<string>;
  /** Sets a new password from the username and recovery code; returns the replacement code. */
  recoverPassword: (username: string, code: string, password: string) => Promise<string>;
  /** Makes a new recovery code for the signed-in account (needs the current password). */
  newRecoveryCode: (password: string) => Promise<string>;
  logout: () => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (token: string, password: string) => Promise<void>;
}

const Ctx = createContext<AuthValue | null>(null);
const toSession = (u: ApiUser): Session => ({ id: u.id, email: u.email, username: u.username, emailVerified: u.emailVerified });

/** Real sign-in against /api/v1/auth. The access token is kept in memory; on reload it is recovered through the refresh cookie. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(() => (hasSessionHint() ? 'loading' : 'anon'));
  const [session, setSession] = useState<Session | null>(null);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const alive = useRef(true);

  const establish = useCallback(async (u: ApiUser) => {
    // Upload old browser-only data before the data providers load, so they see the account's full data.
    try { const s = await importLegacyData(u.id); if (s && alive.current) setImportSummary(s); }
    catch { /* offline: the import is retried at the next login */ }
    if (!alive.current) return;
    setSession(toSession(u)); setStatus('authed');
  }, []);

  const clear = useCallback(() => { setAccessToken(null); setSessionHint(false); setSession(null); setStatus('anon'); }, []);

  useEffect(() => {
    alive.current = true;
    onSessionExpired(clear);
    if (hasSessionHint()) {
      refreshSession().then((r) => { if (!alive.current) return; if (r) void establish(r.user); else clear(); })
        .catch(() => { if (alive.current) clear(); });
    }
    return () => { alive.current = false; onSessionExpired(null); };
  }, [establish, clear]);

  const value = useMemo<AuthValue>(() => ({
    status, session, importSummary,
    dismissImportSummary: () => setImportSummary(null),
    login: async (email, password) => { const r = await authCall('/auth/login', { email, password }); await establish(r.user); },
    register: async (email, username, password) => (await api<{ recoveryCode: string }>('/auth/register', { method: 'POST', body: { email, username, password }, auth: false })).recoveryCode,
    recoverPassword: async (username, code, password) => (await api<{ recoveryCode: string }>('/auth/recover', { method: 'POST', body: { username, code, password }, auth: false })).recoveryCode,
    newRecoveryCode: async (password) => (await api<{ recoveryCode: string }>('/auth/recovery-code', { method: 'POST', body: { password } })).recoveryCode,
    logout: async () => { await logoutRequest(); clear(); },
    forgotPassword: async (email) => { await api('/auth/forgot-password', { method: 'POST', body: { email }, auth: false }); },
    resetPassword: async (token, password) => { await api('/auth/reset-password', { method: 'POST', body: { token, password }, auth: false }); },
  }), [status, session, importSummary, establish, clear]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

export { ApiError };
