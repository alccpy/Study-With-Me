import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AudioEngine } from './audioEngine';
import { LofiPlayer } from './lofiPlayer';
import {
  addPreset, deletePreset, normalizeMixer, normalizePresets, presetFromMixer, setDefaultPreset, validatePresetName,
  type NameError, type Preset,
} from './mixerState';

const KEY = 'sh-audio-v1';

function load(): { mixer: unknown; presets: Preset[] } {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw === 'object') return { mixer: (raw as { mixer?: unknown }).mixer, presets: normalizePresets((raw as { presets?: unknown }).presets) };
  } catch { /* corrupt storage: start fresh */ }
  return { mixer: null, presets: [] };
}

interface Ctx {
  engine: AudioEngine; lofi: LofiPlayer; presets: Preset[];
  savePreset: (name: string) => NameError; removePreset: (name: string) => void; makeDefault: (name: string | null) => void;
}
const AudioCtx = createContext<Ctx | null>(null);

export function AudioProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(load);
  const engine = useMemo(() => {
    const e = new AudioEngine(initial.mixer);
    // Startup mix: when the user marked a preset as default and nothing was saved yet, it is the starting mix.
    const def = initial.presets.find((p) => p.isDefault);
    if (def && initial.mixer == null) e.applyPresetSilently(def);
    return e;
  }, [initial]);
  const lofi = useMemo(() => new LofiPlayer(engine), [engine]);
  const [presets, setPresets] = useState<Preset[]>(initial.presets);
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ mixer: normalizeMixer(snap.mixer), presets })); } catch { /* storage full or blocked */ } }, [snap.mixer, presets]);

  // Browsers only allow audio after a user gesture: unlock on the first one.
  useEffect(() => {
    const go = () => { void engine.unlock(); };
    window.addEventListener('pointerdown', go, { once: true }); window.addEventListener('keydown', go, { once: true });
    return () => { window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); };
  }, [engine]);

  useEffect(() => { if (import.meta.env.DEV) (window as unknown as { __audio: unknown }).__audio = { engine, lofi }; }, [engine, lofi]);

  const savePreset = useCallback((name: string) => {
    const err = validatePresetName(name, presets);
    if (err) return err;
    setPresets((l) => addPreset(l, presetFromMixer(name, engine.getSnapshot().mixer)));
    return null;
  }, [presets, engine]);
  const removePreset = useCallback((name: string) => setPresets((l) => deletePreset(l, name)), []);
  const makeDefault = useCallback((name: string | null) => setPresets((l) => setDefaultPreset(l, name)), []);

  const value = useMemo(() => ({ engine, lofi, presets, savePreset, removePreset, makeDefault }), [engine, lofi, presets, savePreset, removePreset, makeDefault]);
  return <AudioCtx.Provider value={value}>{children}</AudioCtx.Provider>;
}

export function useAudio() {
  const c = useContext(AudioCtx);
  if (!c) throw new Error('useAudio must be used inside AudioProvider');
  const snap = useSyncExternalStore(c.engine.subscribe, c.engine.getSnapshot);
  return { ...c, snap };
}
export function useLofi() {
  const c = useContext(AudioCtx);
  if (!c) throw new Error('useLofi must be used inside AudioProvider');
  return { lofi: c.lofi, snap: useSyncExternalStore(c.lofi.subscribe, c.lofi.getSnapshot) };
}
