import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/AuthContext';
import { getLook, saveLook } from './characterApi';
import type { Look } from './look';

type Status = 'loading' | 'ready' | 'error';
interface Ctx {
  status: Status;
  /** Your character; null while it has not been created yet. */
  look: Look | null;
  save: (look: Look) => Promise<void>;
  retry: () => void;
}
const CharacterCtx = createContext<Ctx | null>(null);

export function CharacterProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.id ?? null;
  const [look, setLook] = useState<Look | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    setStatus('loading');
    getLook().then((l) => { if (alive) { setLook(l); setStatus('ready'); } }).catch(() => { if (alive) setStatus('error'); });
    return () => { alive = false; };
  }, [uid, attempt]);
  const save = useCallback(async (l: Look) => { setLook(await saveLook(l)); }, []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const value = useMemo(() => ({ status, look, save, retry }), [status, look, save, retry]);
  return <CharacterCtx.Provider value={value}>{children}</CharacterCtx.Provider>;
}

export function useCharacter(): Ctx {
  const v = useContext(CharacterCtx);
  if (!v) throw new Error('useCharacter must be used inside CharacterProvider');
  return v;
}
