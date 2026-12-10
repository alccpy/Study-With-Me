import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Theme = 'system' | 'light' | 'dark';
interface Settings { theme: Theme; reducedMotion: boolean }
interface SettingsValue extends Settings { update: (p: Partial<Settings>) => void }

const KEY = 'sh-settings';
const Ctx = createContext<SettingsValue | null>(null);

// Stored locally for now; Phase 8 persists these through /api/v1/settings (user_settings table).
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings>(() => {
    try { return { theme: 'system', reducedMotion: false, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; }
    catch { return { theme: 'system', reducedMotion: false }; }
  });
  useEffect(() => {
    const r = document.documentElement;
    if (s.theme === 'system') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', s.theme);
    r.toggleAttribute('data-reduced-motion', s.reducedMotion);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
  }, [s]);
  const value = useMemo(() => ({ ...s, update: (p: Partial<Settings>) => setS((o) => ({ ...o, ...p })) }), [s]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSettings(): SettingsValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSettings must be used inside SettingsProvider');
  return v;
}
