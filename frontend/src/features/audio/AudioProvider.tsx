import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useAuth } from '../../app/AuthContext';
import { ApiError } from '../../services/http';
import { createPresetRemote, deletePresetRemote, fetchPresets } from '../../services/dataApi';
import { newUuid } from '../../services/uuid';
import { cachePresets, fromDto, loadCachedPresets, mergeServer, presetsImportedKey, toBody } from './presetSync';
import { AudioEngine } from './audioEngine';
import { LofiPlayer } from './lofiPlayer';
import { MediaWindows, type MediaKind } from './mediaWindows';
import {
  addPreset, deletePreset, normalizeMixer, normalizePresets, presetFromMixer, silenced, validatePresetName,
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
  savePreset: (name: string) => NameError; removePreset: (name: string) => void;
  /** Opens the real YouTube / Spotify site in its own window. Ambient sound and Lofi pause while any such window is open. False if the browser blocked the pop-up. */
  openMediaWindow: (kind: MediaKind) => boolean;
  /** Which of the two windows are open right now. */
  mediaOpen: MediaKind[];
}
const AudioCtx = createContext<Ctx | null>(null);

export function AudioProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(load);
  // every visit starts silent: volumes are remembered, but no sound is switched on
  const engine = useMemo(() => new AudioEngine(silenced(normalizeMixer(initial.mixer))), [initial]);
  const lofi = useMemo(() => new LofiPlayer(engine), [engine]);
  const { session } = useAuth();
  const uid = session?.id ?? null;
  const [presets, setPresets] = useState<Preset[]>([]);
  const removed = useRef(new Set<string>());   // removed while still uploading: deleted from the account once the upload lands
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot);

  useEffect(() => {
    // Presets from before accounts stay in this key until they are imported into an account (see the effect below).
    try { const legacy = load().presets; localStorage.setItem(KEY, JSON.stringify({ mixer: normalizeMixer(snap.mixer), ...(legacy.length ? { presets: legacy } : {}) })); } catch { /* storage full or blocked */ }
  }, [snap.mixer]);

  // Presets belong to the account. Show the local copy at once, then take the account's list.
  useEffect(() => {
    setPresets([]);
    if (!uid) return;
    let alive = true;
    const cached = loadCachedPresets(uid);
    setPresets(cached);
    void (async () => {
      try {
        // Presets saved in this browser before accounts existed are uploaded once, to the first account that signs in.
        const legacy = load().presets;   // read now, not at start-up: a second account on this browser must not get the first one's presets
        if (!localStorage.getItem(presetsImportedKey(uid)) && legacy.length) {
          for (const p of legacy) {
            try { await createPresetRemote(toBody({ ...p, id: newUuid() })); }
            catch (e) { if (!(e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429)) throw e; }
          }
        }
        if (!localStorage.getItem(presetsImportedKey(uid))) {
          localStorage.setItem(presetsImportedKey(uid), '1');
          const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
          if (raw && typeof raw === 'object' && 'presets' in raw) { delete (raw as { presets?: unknown }).presets; localStorage.setItem(KEY, JSON.stringify(raw)); }
        }
        const { merged, toUpload } = mergeServer((await fetchPresets()).map(fromDto), cached);
        for (const p of toUpload) { try { await createPresetRemote(toBody(p)); } catch { /* 409: the account already has it */ } }
        const final = merged.map((p) => ({ ...p, pending: undefined }));
        if (alive) { setPresets(final); cachePresets(uid, final); }
      } catch { /* offline or signed out: the cached list stays */ }
    })();
    return () => { alive = false; };
  }, [uid]);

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
    if (!uid) return null;
    const p = { ...presetFromMixer(name, engine.getSnapshot().mixer), id: newUuid() };
    const update = (fn: (l: Preset[]) => Preset[]) => setPresets((l) => { const n = fn(l); cachePresets(uid, n); return n; });
    update((l) => addPreset(l, { ...p, pending: true }));
    createPresetRemote(toBody(p)).then(
      () => { if (removed.current.delete(p.id)) void deletePresetRemote(p.id).catch(() => undefined); else update((l) => l.map((x) => (x.id === p.id ? { ...x, pending: undefined } : x))); },
      (e) => { if (e instanceof ApiError && (e.status === 409 || e.status === 400)) update((l) => l.filter((x) => x.id !== p.id)); /* otherwise it stays pending and is uploaded at the next load */ },
    );
    return null;
  }, [presets, engine, uid]);
  const removePreset = useCallback((name: string) => {
    if (!uid) return;
    const gone = presets.find((p) => p.name === name);
    setPresets((l) => { const n = deletePreset(l, name); cachePresets(uid, n); return n; });
    if (gone?.id && gone.pending) removed.current.add(gone.id);
    if (gone?.id && !gone.pending) void deletePresetRemote(gone.id).catch(() => { /* it comes back at the next load if the server could not be reached */ });
  }, [presets, uid]);
  const holding = useRef(false), lofiWasPlaying = useRef(false);
  const [mediaOpen, setMediaOpen] = useState<MediaKind[]>([]);
  const hold = useCallback(() => {
    if (holding.current) return;
    holding.current = true; lofiWasPlaying.current = lofi.getSnapshot().state === 'playing';
    lofi.pause(); engine.hold();
  }, [engine, lofi]);
  const release = useCallback(() => {
    if (!holding.current) return;
    holding.current = false; engine.release();
    if (lofiWasPlaying.current) void lofi.play();
    lofiWasPlaying.current = false;
  }, [engine, lofi]);
  // The windows belong to YouTube / Spotify, so they live on until the user closes them, wherever they are in the game.
  const windows = useMemo(() => new MediaWindows((u, n, f) => window.open(u, n, f), (open) => {
    setMediaOpen(open);
    if (open.length) hold(); else release();
  }), [hold, release]);
  useEffect(() => {
    const t = window.setInterval(() => windows.poll(), 1000);
    return () => { window.clearInterval(t); release(); };
  }, [windows, release]);
  const openMediaWindow = useCallback((kind: MediaKind) => windows.launch(kind), [windows]);

  const value = useMemo(() => ({ engine, lofi, presets, savePreset, removePreset, openMediaWindow, mediaOpen }), [engine, lofi, presets, savePreset, removePreset, openMediaWindow, mediaOpen]);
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
