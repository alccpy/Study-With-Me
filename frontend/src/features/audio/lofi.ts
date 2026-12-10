// Pure, deterministic note generator for the built-in Lofi tracks (no Web Audio here, so it is testable).
export interface LofiTrack { id: string; title: string; bpm: number; swing: number; bars: number; chords: number[][]; bass: number[]; seed: number; scale: number[] }
export type DrumKind = 'kick' | 'snare' | 'hat';
export type NoteEvent =
  | { kind: 'chord'; time: number; dur: number; notes: number[]; vel: number }
  | { kind: 'bass'; time: number; dur: number; notes: number[]; vel: number }
  | { kind: 'lead'; time: number; dur: number; notes: number[]; vel: number }
  | { kind: DrumKind; time: number; dur: number; vel: number };

export const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

// Original progressions written for this project (jazzy 7th/9th chords, as midi note numbers).
export const TRACKS: LofiTrack[] = [
  { id: 'rainy-window', title: 'Rainy Window', bpm: 72, swing: 0.16, bars: 32, seed: 11,
    chords: [[50, 57, 60, 64, 65], [55, 59, 62, 65, 69], [48, 55, 59, 62, 64], [53, 57, 60, 64, 67]], bass: [38, 43, 36, 41], scale: [62, 65, 67, 69, 72, 74, 77] },
  { id: 'warm-desk-lamp', title: 'Warm Desk Lamp', bpm: 78, swing: 0.2, bars: 32, seed: 23,
    chords: [[53, 57, 60, 64, 67], [52, 55, 59, 62, 66], [50, 57, 60, 64, 65], [48, 52, 55, 59, 62]], bass: [41, 40, 38, 36], scale: [60, 64, 65, 67, 71, 72, 76] },
  { id: 'midnight-notes', title: 'Midnight Notes', bpm: 68, swing: 0.14, bars: 32, seed: 37,
    chords: [[57, 60, 64, 67, 71], [50, 54, 57, 60, 64], [55, 59, 62, 66, 69], [48, 52, 55, 59, 64]], bass: [45, 38, 43, 36], scale: [64, 67, 69, 71, 74, 76, 79] },
  { id: 'cozy-corner', title: 'Cozy Corner', bpm: 75, swing: 0.18, bars: 32, seed: 41,
    chords: [[52, 59, 62, 66, 67], [57, 61, 64, 68, 71], [50, 57, 60, 64, 67], [55, 59, 62, 65, 69]], bass: [40, 45, 38, 43], scale: [64, 66, 67, 71, 73, 76, 78] },
];

function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
export const barSeconds = (t: LofiTrack) => (60 / t.bpm) * 4;
export const trackSeconds = (t: LofiTrack) => barSeconds(t) * t.bars;

/** Events for one bar, with times in seconds relative to the start of that bar. Same input, same output. */
export function scheduleBar(track: LofiTrack, bar: number): NoteEvent[] {
  const r = rng(track.seed * 1000 + bar);
  const beat = 60 / track.bpm, eighth = beat / 2;
  const ci = bar % track.chords.length;
  const ev: NoteEvent[] = [];
  const human = () => (r() - 0.5) * 0.02;
  // chords: slightly strummed, held for most of the bar
  track.chords[ci].forEach((n, i) => ev.push({ kind: 'chord', time: Math.max(0, i * 0.018 + human()), dur: beat * 3.4, notes: [n], vel: 0.5 + r() * 0.12 }));
  // bass: on 1 and the "and" of 2 (and sometimes 4)
  ev.push({ kind: 'bass', time: 0, dur: beat * 1.4, notes: [track.bass[ci]], vel: 0.8 });
  ev.push({ kind: 'bass', time: beat * 1.5 + human(), dur: beat * 0.9, notes: [track.bass[ci] + (r() < 0.5 ? 7 : 12)], vel: 0.6 });
  if (r() < 0.4) ev.push({ kind: 'bass', time: beat * 3.5, dur: beat * 0.5, notes: [track.bass[ci]], vel: 0.5 });
  // drums: kick on 1 and the "and" of 2; snare on 2 and 4; swung eighth-note hats
  ev.push({ kind: 'kick', time: 0, dur: 0.2, vel: 0.9 });
  ev.push({ kind: 'kick', time: beat * 1.5 + human(), dur: 0.2, vel: 0.7 });
  if (r() < 0.3) ev.push({ kind: 'kick', time: beat * 3.25, dur: 0.2, vel: 0.5 });
  ev.push({ kind: 'snare', time: beat + human(), dur: 0.25, vel: 0.8 });
  ev.push({ kind: 'snare', time: beat * 3 + human(), dur: 0.25, vel: 0.85 });
  for (let i = 0; i < 8; i++) {
    const off = i % 2 === 1 ? track.swing * eighth : 0;
    if (r() < 0.12) continue;
    ev.push({ kind: 'hat', time: i * eighth + off + human() * 0.5, dur: 0.06, vel: (i % 2 ? 0.3 : 0.5) * (0.8 + r() * 0.4) });
  }
  // lead: a sparse, soft pentatonic-ish melody
  for (let b = 0; b < 4; b++) {
    if (r() < 0.38) ev.push({ kind: 'lead', time: b * beat + (r() < 0.5 ? 0 : eighth), dur: beat * (0.6 + r() * 0.9), notes: [track.scale[Math.floor(r() * track.scale.length)]], vel: 0.35 + r() * 0.2 });
  }
  // humanising jitter must never push an event outside its bar
  const end = barSeconds(track) - 0.001;
  return ev.map((e) => ({ ...e, time: Math.min(end, Math.max(0, e.time)) })).sort((a, b) => a.time - b.time);
}
