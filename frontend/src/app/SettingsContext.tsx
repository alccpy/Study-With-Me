import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { fetchSettings, patchSettings } from '../services/dataApi';

export type Theme = 'system' | 'light' | 'dark';
interface Settings { theme: Theme; reducedMotion: boolean }
interface SettingsValue extends Settings { update: (p: Partial<Settings>) => void }

const KEY = 'sh-settings';
const Ctx = createContext<SettingsValue | null>(null);

/**
 * Theme and reduced motion. The browser keeps a copy so the login pages and the first paint use the last choice; once signed in,
 * the account's saved settings (GET/PATCH /api/v1/settings) take over and every change is saved to the server.
 */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.id ?? null;
  const [s, setS] = useState<Settings>(() => {
    try { return { theme: 'system', reducedMotion: false, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; }
    catch { return { theme: 'system', reducedMotion: false }; }
  });
  const uidRef = useRef(uid); uidRef.current = uid;

  useEffect(() => {
    const r = document.documentElement;
    if (s.theme === 'system') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', s.theme);
    r.toggleAttribute('data-reduced-motion', s.reducedMotion);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
  }, [s]);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    fetchSettings().then((srv) => {
      if (!cancelled) setS({ theme: srv.theme, reducedMotion: srv.reducedMotion });
      // the day's quests and streak follow the local day, so the server needs this device's time zone
      const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } })();
      if (tz && srv.timezone !== tz) patchSettings({ timezone: tz }).catch(() => undefined);
    }).catch(() => { /* keep the local copy */ });
    return () => { cancelled = true; };
  }, [uid]);

  const value = useMemo(() => ({
    ...s,
    update: (p: Partial<Settings>) => {
      setS((o) => ({ ...o, ...p }));
      if (uidRef.current) patchSettings(p).catch(() => { /* the local copy still applies; it is saved again on the next change */ });
    },
  }), [s]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSettings must be used inside SettingsProvider');
  return v;
}
