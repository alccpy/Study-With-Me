import { SOURCE_IDS, clamp01, normalizePresets, type Preset, type SourceId } from './mixerState';
import type { PresetDto } from '../../services/dataApi';

export const presetsKey = (uid: string) => `sh-presets-v1:${uid}`;
export const presetsImportedKey = (uid: string) => `sh-presets-imported-v1:${uid}`;

export function fromDto(d: PresetDto): Preset {
  return {
    id: d.id, name: d.name,
    items: d.items.filter((i) => SOURCE_IDS.includes(i.soundType as SourceId)).map((i) => ({
      soundType: i.soundType as SourceId, volume: clamp01(i.volume, 0.6), enabled: i.enabled === true, intensity: Math.min(5, Math.max(0, Math.round(i.intensity) || 0)),
    })),
  };
}
export const toBody = (p: Preset & { id: string }) => ({ id: p.id, name: p.name, items: p.items });

/**
 * The account's presets are the truth. A preset made while the server could not be reached stays (marked pending) and is uploaded;
 * one whose name the account already has is dropped.
 */
export function mergeServer(server: Preset[], local: Preset[]): { merged: Preset[]; toUpload: (Preset & { id: string })[] } {
  const ids = new Set(server.map((p) => p.id));
  const names = new Set(server.map((p) => p.name.toLowerCase()));
  const toUpload: (Preset & { id: string })[] = [];
  for (const p of local) {
    if (!p.pending || !p.id || ids.has(p.id) || names.has(p.name.toLowerCase())) continue;
    toUpload.push(p as Preset & { id: string });
    names.add(p.name.toLowerCase());
  }
  return { merged: [...server, ...toUpload], toUpload };
}

export function loadCachedPresets(uid: string): Preset[] {
  try {
    const raw = JSON.parse(localStorage.getItem(presetsKey(uid)) ?? 'null');
    return normalizePresets(raw);
  } catch { return []; }
}
export function cachePresets(uid: string, list: Preset[]) { try { localStorage.setItem(presetsKey(uid), JSON.stringify(list)); } catch { /* storage blocked */ } }
