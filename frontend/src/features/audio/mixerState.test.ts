import { describe, expect, it } from 'vitest';
import {
  addPreset, applyPreset, defaultMixer, deletePreset, isAudible, normalizeMixer, normalizePresets, presetFromMixer, RAIN_LEVELS,
  setRainLevel, shuffleMix, silenced, SOURCE_IDS, validatePresetName, volumeToGain, MAX_PRESETS, type Preset,
} from './mixerState';
import { embedSrc, parseEmbed } from './embeds';
import { barSeconds, scheduleBar, trackSeconds, TRACKS } from './lofi';

describe('mixer state', () => {
  it('offers at least five sound types, including the ones named in the PRD', () => {
    expect(SOURCE_IDS.length).toBeGreaterThanOrEqual(5);
    for (const id of ['rain', 'snow', 'wind', 'thunderstorm', 'purring', 'boiling', 'fireplace', 'ocean']) expect(SOURCE_IDS).toContain(id);
  });
  it('rain has named levels from Off to Downpour', () => {
    expect(RAIN_LEVELS[0]).toBe('Off'); expect(RAIN_LEVELS[1]).toBe('Drizzle'); expect(RAIN_LEVELS[RAIN_LEVELS.length - 1]).toBe('Downpour');
  });
  it('choosing a rain level enables rain, and Off disables it', () => {
    let s = setRainLevel(defaultMixer(), 3);
    expect(isAudible(s, 'rain')).toBe(true);
    s = setRainLevel(s, 0);
    expect(isAudible(s, 'rain')).toBe(false);
    expect(setRainLevel(s, 99).rainLevel).toBe(5);
  });
  it('rain with its toggle on but level Off is not audible', () => {
    const s = defaultMixer(); s.sources.rain.enabled = true;
    expect(isAudible(s, 'rain')).toBe(false);
  });
  it('volume curve is monotonic, bounded, and gentle at the low end', () => {
    expect(volumeToGain(0)).toBe(0); expect(volumeToGain(1)).toBe(1);
    expect(volumeToGain(0.5)).toBeLessThan(0.5);
    expect(volumeToGain(5)).toBe(1); expect(volumeToGain(NaN)).toBe(0);
  });
  it('repairs corrupt stored data instead of throwing', () => {
    for (const bad of [null, 'x', 5, [], { master: 'loud', sources: 3, rainLevel: 2.5 }, { master: 9, sources: { rain: { enabled: 'yes', volume: -3 } } }]) {
      const s = normalizeMixer(bad);
      expect(s.master).toBeGreaterThanOrEqual(0); expect(s.master).toBeLessThanOrEqual(1);
      for (const id of SOURCE_IDS) { expect(typeof s.sources[id].enabled).toBe('boolean'); expect(s.sources[id].volume).toBeGreaterThanOrEqual(0); }
      expect(Number.isInteger(s.rainLevel)).toBe(true);
    }
  });
});

describe('presets', () => {
  const mix = () => { let s = setRainLevel(defaultMixer(), 4); s.sources.fireplace = { enabled: true, volume: 0.3 }; s.master = 0.4; return s; };
  it('saves and restores a mix exactly (sources and rain level), leaving master/music volume alone', () => {
    const p = presetFromMixer('  Rainy night ', mix());
    expect(p.name).toBe('Rainy night');
    const other = defaultMixer(); other.master = 0.9; other.sources.ocean.enabled = true;
    const r = applyPreset(other, p);
    expect(r.rainLevel).toBe(4); expect(isAudible(r, 'rain')).toBe(true);
    expect(r.sources.fireplace).toEqual({ enabled: true, volume: 0.3 });
    expect(r.sources.ocean.enabled).toBe(false);
    expect(r.master).toBe(0.9);
  });
  it('maps to the backend sound_preset_items shape', () => {
    const p = presetFromMixer('x', mix());
    expect(p.items).toHaveLength(SOURCE_IDS.length);
    expect(p.items.find((i) => i.soundType === 'rain')).toEqual({ soundType: 'rain', volume: 0.6, enabled: true, intensity: 4 });
  });
  it('validates names: empty, too long, duplicate (case-insensitive), limit', () => {
    const list: Preset[] = [presetFromMixer('Focus', mix())];
    expect(validatePresetName('  ', list)).toBe('empty');
    expect(validatePresetName('x'.repeat(41), list)).toBe('too-long');
    expect(validatePresetName('focus', list)).toBe('duplicate');
    expect(validatePresetName('focus', list, 'Focus')).toBeNull();
    expect(validatePresetName('Calm', list)).toBeNull();
    const many = Array.from({ length: MAX_PRESETS }, (_, i) => presetFromMixer('p' + i, mix()));
    expect(validatePresetName('new', many)).toBe('limit');
  });
  it('a new visit starts silent but keeps the volumes', () => {
    let m = setRainLevel(defaultMixer(), 4); m.sources.fireplace = { enabled: true, volume: 0.3 }; m.master = 0.4;
    const s = silenced(JSON.parse(JSON.stringify(m)));
    expect(SOURCE_IDS.some((id) => isAudible(s, id))).toBe(false);
    expect(s.rainLevel).toBe(0); expect(s.master).toBe(0.4); expect(s.sources.fireplace.volume).toBe(0.3);
  });
  it('has no default preset; delete removes', () => {
    const l = addPreset(addPreset([], presetFromMixer('A', mix())), presetFromMixer('B', mix()));
    expect(l.some((p) => 'isDefault' in p)).toBe(false);
    expect(deletePreset(l, 'B').map((p) => p.name)).toEqual(['A']);
  });
  it('drops the old default flag from stored presets', () => {
    const old = [{ name: 'A', isDefault: true, items: [] }];
    const out = normalizePresets(old);
    expect(out).toHaveLength(1); expect('isDefault' in out[0]).toBe(false);
  });
  it('shuffle picks two or three sounds, leaves master/music alone, and is repeatable with a seed', () => {
    const seeded = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };   // mulberry32
    const base = { ...defaultMixer(), master: 0.4, musicVolume: 0.9 };
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const m = shuffleMix(base, seeded(seed));
      const on = SOURCE_IDS.filter((id) => isAudible(m, id));
      expect(on.length).toBeGreaterThanOrEqual(2); expect(on.length).toBeLessThanOrEqual(3);
      expect(m.master).toBe(0.4); expect(m.musicVolume).toBe(0.9);
      for (const id of on) { expect(m.sources[id].volume).toBeGreaterThanOrEqual(0.35); expect(m.sources[id].volume).toBeLessThanOrEqual(0.75); seen.add(id); }
      if (on.includes('rain')) expect(m.rainLevel).toBeGreaterThanOrEqual(2); else expect(m.rainLevel).toBe(0);
      expect(JSON.stringify(shuffleMix(base, seeded(seed)))).toBe(JSON.stringify(m));
    }
    expect(seen.size).toBe(SOURCE_IDS.length);   // every sound can come up
  });
  it('ignores malformed stored presets', () => {
    const out = normalizePresets([{ name: 'ok', items: [{ soundType: 'rain', volume: 2, enabled: true, intensity: 9 }, { soundType: 'nope' }] }, { name: '', items: [] }, { items: [] }, 7, { name: 'ok', items: [] }]);
    expect(out).toHaveLength(1);
    expect(out[0].items).toEqual([{ soundType: 'rain', volume: 1, enabled: true, intensity: 5 }]);
  });
});

describe('embed links', () => {
  const ID = 'dQw4w9WgXcQ', LIST = 'PLabcdefghijk123', SP = '37i9dQZF1DX8Uebhn9wzrS';
  it('accepts the common YouTube forms', () => {
    expect(parseEmbed(`https://www.youtube.com/watch?v=${ID}&t=5`)).toEqual({ kind: 'youtube', video: ID, list: undefined });
    expect(parseEmbed(`youtu.be/${ID}`)).toEqual({ kind: 'youtube', video: ID });
    expect(parseEmbed(`https://music.youtube.com/watch?v=${ID}&list=${LIST}`)).toEqual({ kind: 'youtube', video: ID, list: LIST });
    expect(parseEmbed(`https://www.youtube.com/playlist?list=${LIST}`)).toEqual({ kind: 'youtube', video: undefined, list: LIST });
    expect(parseEmbed(`https://www.youtube.com/embed/${ID}`)).toMatchObject({ video: ID });
  });
  it('accepts Spotify links and URIs', () => {
    expect(parseEmbed(`https://open.spotify.com/playlist/${SP}?si=abc`)).toEqual({ kind: 'spotify', type: 'playlist', id: SP });
    expect(parseEmbed(`https://open.spotify.com/intl-de/album/${SP}`)).toEqual({ kind: 'spotify', type: 'album', id: SP });
    expect(parseEmbed(`spotify:track:${SP}`)).toEqual({ kind: 'spotify', type: 'track', id: SP });
  });
  it('rejects look-alike hosts, credentials tricks, scripts and malformed IDs', () => {
    for (const bad of [
      `https://youtube.com.evil.com/watch?v=${ID}`, `https://www.youtube.com@evil.com/watch?v=${ID}`, `https://evil.com/watch?v=${ID}`,
      `javascript:alert(1)`, `data:text/html,<script>1</script>`, `https://www.youtube.com/watch?v=${ID}"onload="x`, 'https://www.youtube.com/watch?v=short',
      `https://open.spotify.com.evil.com/playlist/${SP}`, `https://open.spotify.com/playlist/${SP}x`, `https://open.spotify.com/user/${SP}`,
      'https://www.youtube.com/', '', 'x'.repeat(400), `spotify:playlist:bad`,
    ]) expect(parseEmbed(bad)).toBeNull();
  });
  it('rebuilds the iframe URL from the extracted ID only', () => {
    expect(embedSrc({ kind: 'youtube', video: ID })).toBe(`https://www.youtube-nocookie.com/embed/${ID}?rel=0&playsinline=1`);
    expect(embedSrc({ kind: 'youtube', list: LIST })).toBe(`https://www.youtube-nocookie.com/embed/videoseries?rel=0&playsinline=1&list=${LIST}`);
    expect(embedSrc({ kind: 'spotify', type: 'playlist', id: SP })).toBe(`https://open.spotify.com/embed/playlist/${SP}`);
  });
});

describe('lofi generator', () => {
  it('is deterministic and every event falls inside its bar', () => {
    for (const t of TRACKS) for (const bar of [0, 1, 7, 31]) {
      const a = scheduleBar(t, bar), b = scheduleBar(t, bar);
      expect(a).toEqual(b);
      for (const e of a) { expect(e.time).toBeGreaterThanOrEqual(0); expect(e.time).toBeLessThan(barSeconds(t)); expect(e.vel).toBeGreaterThan(0); expect(e.vel).toBeLessThanOrEqual(1); }
    }
  });
  it('has a backbeat: snare on beats 2 and 4, kick on beat 1', () => {
    const t = TRACKS[0], beat = 60 / t.bpm, ev = scheduleBar(t, 3);
    const snares = ev.filter((e) => e.kind === 'snare').map((e) => e.time / beat);
    expect(snares).toHaveLength(2);
    expect(snares[0]).toBeCloseTo(1, 1); expect(snares[1]).toBeCloseTo(3, 1);
    expect(ev.find((e) => e.kind === 'kick')!.time).toBe(0);
  });
  it('plays a full chord and a bass note each bar, at relaxed tempos and sensible lengths', () => {
    expect(TRACKS.length).toBeGreaterThanOrEqual(3);
    for (const t of TRACKS) {
      expect(t.bpm).toBeGreaterThanOrEqual(60); expect(t.bpm).toBeLessThanOrEqual(90);
      expect(trackSeconds(t)).toBeGreaterThan(90); expect(trackSeconds(t)).toBeLessThan(200);
      const ev = scheduleBar(t, 0);
      expect(ev.filter((e) => e.kind === 'chord')).toHaveLength(t.chords[0].length);
      expect(ev.some((e) => e.kind === 'bass')).toBe(true);
    }
  });
  it('uses different chords from bar to bar and varies between tracks', () => {
    const t = TRACKS[1];
    const notes = (bar: number) => scheduleBar(t, bar).filter((e) => e.kind === 'chord').map((e) => (e as { notes: number[] }).notes[0]).join();
    expect(notes(0)).not.toBe(notes(1));
    expect(new Set(TRACKS.map((x) => x.title)).size).toBe(TRACKS.length);
  });
});
