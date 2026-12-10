export type Mood = 'morning' | 'afternoon' | 'evening' | 'night' | 'rainy' | 'snowy';

export interface MoodPreset {
  label: string;
  sky: number;
  hemi: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number; pos: [number, number, number] };
  lamp: number;
}

// Lighting moods from the Design Brief (section 6). Rain/snow particle effects are not part of this phase.
export const MOODS: Record<Mood, MoodPreset> = {
  morning:   { label: 'Morning sunlight', sky: 0xcfe6f7, hemi: { sky: 0xfff3e0, ground: 0xb8a58c, intensity: 0.9 }, sun: { color: 0xffe2a8, intensity: 2.2, pos: [-2, 5, -7] }, lamp: 6 },
  afternoon: { label: 'Afternoon',        sky: 0xbfe3ff, hemi: { sky: 0xffffff, ground: 0xc8b8a0, intensity: 1.0 }, sun: { color: 0xffffff, intensity: 2.6, pos: [0, 9, -5] },  lamp: 6 },
  evening:   { label: 'Warm evening',     sky: 0xf2b48a, hemi: { sky: 0xffd2a6, ground: 0x8a6a55, intensity: 0.6 }, sun: { color: 0xff9a5a, intensity: 1.6, pos: [4, 2.5, -6] }, lamp: 10 },
  night:     { label: 'Night lamp',       sky: 0x151a2e, hemi: { sky: 0x4a5a8a, ground: 0x2a2630, intensity: 0.35 }, sun: { color: 0x6a7fc0, intensity: 0.25, pos: [0, 8, -5] }, lamp: 28 },
  rainy:     { label: 'Rainy day',        sky: 0x7d8b99, hemi: { sky: 0xcfd8e0, ground: 0x8a8078, intensity: 0.7 }, sun: { color: 0xaebccc, intensity: 0.8, pos: [0, 8, -5] },  lamp: 10 },
  snowy:     { label: 'Snowy day',        sky: 0xe3ecf2, hemi: { sky: 0xf0f6fb, ground: 0xbfb8b0, intensity: 0.9 }, sun: { color: 0xdfe9f5, intensity: 1.1, pos: [0, 8, -5] },  lamp: 8 },
};
