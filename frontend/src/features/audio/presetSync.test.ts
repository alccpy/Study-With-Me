import { describe, expect, it } from 'vitest';
import { fromDto, mergeServer } from './presetSync';
import type { Preset } from './mixerState';

const items = [{ soundType: 'rain' as const, volume: 0.5, enabled: true, intensity: 3 }];
const p = (id: string, name: string, pending = false): Preset => ({ id, name, items, ...(pending ? { pending: true } : {}) });

describe('preset sync', () => {
  it('reads server presets and drops unknown sounds', () => {
    const r = fromDto({ id: 'a', name: 'Rainy', createdAt: '', items: [{ soundType: 'rain', volume: 0.5, enabled: true, intensity: 3 }, { soundType: 'drums', volume: 1, enabled: true, intensity: 0 }] });
    expect(r.id).toBe('a'); expect(r.items).toHaveLength(1);
  });
  it('the account list wins', () => {
    const { merged, toUpload } = mergeServer([p('a', 'A')], [p('b', 'B')]);   // B is not pending: it was deleted elsewhere
    expect(merged.map((x) => x.name)).toEqual(['A']); expect(toUpload).toEqual([]);
  });
  it('uploads a preset that was saved offline', () => {
    const { merged, toUpload } = mergeServer([p('a', 'A')], [p('b', 'B', true)]);
    expect(merged.map((x) => x.name)).toEqual(['A', 'B']); expect(toUpload.map((x) => x.id)).toEqual(['b']);
  });
  it('does not upload an offline preset whose name the account already has', () => {
    expect(mergeServer([p('a', 'Focus')], [p('b', 'FOCUS', true)]).toUpload).toEqual([]);
  });
  it('does not upload one the server already has', () => {
    expect(mergeServer([p('a', 'A')], [p('a', 'A', true)]).toUpload).toEqual([]);
  });
});
