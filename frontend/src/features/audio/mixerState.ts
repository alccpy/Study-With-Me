// Pure mixer model: no Web Audio here, so it is fully unit-testable.
export const SOURCES = [
  { id: 'rain', label: 'Rain', icon: '🌧️' },
  { id: 'snow', label: 'Snow', icon: '❄️' },
  { id: 'wind', label: 'Wind', icon: '🌬️' },
  { id: 'thunderstorm', label: 'Thunderstorm', icon: '⛈️' },
  { id: 'purring', label: 'Cat purring', icon: '🐱' },
  { id: 'boiling', label: 'Boiling water', icon: '🫖' },
  { id: 'fireplace', label: 'Fireplace', icon: '🔥' },
  { id: 'ocean', label: 'Ocean', icon: '🌊' },
] as const;

export type SourceId = (typeof SOURCES)[number]['id'];
export const SOURCE_IDS: SourceId[] = SOURCES.map((s) => s.id);
export const RAIN_LEVELS = ['Off', 'Drizzle', 'Light', 'Moderate', 'Heavy', 'Downpour'] as const;

export interface SourceState { enabled: boolean; volume: number }
export interface MixerState {
  master: number;                         // 0..1
  musicVolume: number;                    // 0..1
  rainLevel: number;                      // 0 (off) .. 5 (downpour)
  sources: Record<SourceId, SourceState>;
}
/** Mirrors the sound_presets / sound_preset_items tables in the backend schema. */
export interface PresetItem { soundType: SourceId; volume: number; enabled: boolean; intensity: number }
/** id is the account's preset id; pending means it has not reached the server yet. */
export interface Preset { id?: string; name: string; items: PresetItem[]; pending?: boolean }

export const MAX_PRESETS = 20;
export const clamp01 = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);
/** Perceptual volume curve so the lower half of a slider is usable and changes never jump. */
export const volumeToGain = (v: number) => clamp01(v, 0) ** 2;

export function defaultMixer(): MixerState {
  const sources = {} as Record<SourceId, SourceState>;
  for (const id of SOURCE_IDS) sources[id] = { enabled: false, volume: 0.6 };
  return { master: 0.7, musicVolume: 0.6, rainLevel: 0, sources };
}

/** The mix a new visit starts with: volumes are remembered, but every sound is off, so nothing plays until the user chooses. */
export function silenced(s: MixerState): MixerState {
  const sources = {} as MixerState['sources'];
  for (const id of SOURCE_IDS) sources[id] = { ...s.sources[id], enabled: false };
  return { ...s, rainLevel: 0, sources };
}

/** Accepts untrusted/corrupt stored data and always returns a valid state. */
export function normalizeMixer(raw: unknown): MixerState {
  const d = defaultMixer();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<MixerState>;
  const out: MixerState = {
    master: clamp01(r.master, d.master),
    musicVolume: clamp01(r.musicVolume, d.musicVolume),
    rainLevel: Number.isInteger(r.rainLevel) ? Math.min(RAIN_LEVELS.length - 1, Math.max(0, r.rainLevel as number)) : 0,
    sources: d.sources,
  };
  for (const id of SOURCE_IDS) {
    const s = (r.sources as Record<string, Partial<SourceState>> | undefined)?.[id];
    out.sources[id] = { enabled: s?.enabled === true, volume: clamp01(s?.volume, d.sources[id].volume) };
  }
  return out;
}

/** A source is audible when enabled; rain additionally needs a level above Off. */
export const isAudible = (s: MixerState, id: SourceId) => s.sources[id].enabled && (id !== 'rain' || s.rainLevel > 0);

export function setRainLevel(s: MixerState, level: number): MixerState {
  const lv = Math.min(RAIN_LEVELS.length - 1, Math.max(0, Math.round(level)));
  return { ...s, rainLevel: lv, sources: { ...s.sources, rain: { ...s.sources.rain, enabled: lv > 0 } } };
}

/* ---------- presets ---------- */
export function presetFromMixer(name: string, s: MixerState): Preset {
  return {
    name: name.trim(),
    items: SOURCE_IDS.map((id) => ({ soundType: id, volume: s.sources[id].volume, enabled: isAudible(s, id), intensity: id === 'rain' ? s.rainLevel : 0 })),
  };
}
/** Applies a preset to the sound sources. Master and music volume are user settings and are left alone. */
export function applyPreset(s: MixerState, p: Preset): MixerState {
  const next = normalizeMixer({ ...s, sources: {}, rainLevel: 0 });
  next.master = s.master; next.musicVolume = s.musicVolume;
  for (const it of p.items) {
    if (!SOURCE_IDS.includes(it.soundType)) continue;
    next.sources[it.soundType] = { enabled: it.enabled === true, volume: clamp01(it.volume, 0.6) };
    if (it.soundType === 'rain') next.rainLevel = Number.isInteger(it.intensity) ? Math.min(5, Math.max(0, it.intensity)) : 0;
  }
  next.sources.rain.enabled = next.sources.rain.enabled && next.rainLevel > 0;
  return next;
}

export type NameError = 'empty' | 'too-long' | 'duplicate' | 'limit' | null;
export function validatePresetName(name: string, existing: Preset[], replacing?: string): NameError {
  const n = name.trim();
  if (!n) return 'empty';
  if (n.length > 40) return 'too-long';
  const same = existing.find((p) => p.name.toLowerCase() === n.toLowerCase());
  if (same && same.name !== replacing) return 'duplicate';
  if (!same && existing.length >= MAX_PRESETS) return 'limit';
  return null;
}
export function addPreset(list: Preset[], p: Preset): Preset[] { return [...list, p]; }
export function deletePreset(list: Preset[], name: string): Preset[] { return list.filter((p) => p.name !== name); }

/**
 * Shuffle play for the ambient mixer: a random mix of two or three sounds for someone who does not know what to pick.
 * Master and music volume are left alone; everything else is switched off.
 */
export function shuffleMix(s: MixerState, rng: () => number = Math.random): MixerState {
  const ids = [...SOURCE_IDS];
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  const chosen = new Set(ids.slice(0, 2 + Math.floor(rng() * 2)));
  const sources = {} as MixerState['sources'];
  for (const id of SOURCE_IDS) sources[id] = chosen.has(id) ? { enabled: true, volume: Math.round((0.35 + rng() * 0.4) * 100) / 100 } : { enabled: false, volume: s.sources[id].volume };
  return setRainLevel({ ...s, sources }, chosen.has('rain') ? 2 + Math.floor(rng() * 3) : 0);   // rain: Light to Heavy
}

export function normalizePresets(raw: unknown): Preset[] {
  if (!Array.isArray(raw)) return [];
  const out: Preset[] = [];
  for (const p of raw.slice(0, MAX_PRESETS)) {
    if (!p || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 40 || !Array.isArray(p.items)) continue;
    if (out.some((o) => o.name.toLowerCase() === p.name.trim().toLowerCase())) continue;
    const items: PresetItem[] = p.items
      .filter((i: PresetItem) => i && SOURCE_IDS.includes(i.soundType))
      .map((i: PresetItem) => ({ soundType: i.soundType, volume: clamp01(i.volume, 0.6), enabled: i.enabled === true, intensity: Number.isInteger(i.intensity) ? Math.min(5, Math.max(0, i.intensity)) : 0 }));
    out.push({ ...(typeof p.id === 'string' ? { id: p.id } : {}), name: p.name.trim(), items, ...(p.pending === true ? { pending: true } : {}) });
  }
  return out;
}
