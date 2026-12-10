import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

interface Session { email: string }
interface AuthValue {
  session: Session | null;
  login: (email: string) => void;
  logout: () => void;
}

const KEY = 'sh-session';
const Ctx = createContext<AuthValue | null>(null);

/**
 * PLACEHOLDER (Phase 2): there is no backend authentication yet, so signing in only stores the email locally
 * so the application shell can be navigated. Phase 8 replaces this with real calls to /api/v1/auth/*.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; }
  });
  const login = useCallback((email: string) => {
    const s = { email };
    sessionStorage.setItem(KEY, JSON.stringify(s));
    setSession(s);
  }, []);
  const logout = useCallback(() => {
    sessionStorage.removeItem(KEY);
    setSession(null);
  }, []);
  const value = useMemo(() => ({ session, login, logout }), [session, login, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
