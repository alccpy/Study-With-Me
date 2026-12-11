/**
 * A character's look is a list of choices, each one the position in a fixed list below. The server stores the numbers and only checks
 * their ranges (backend/.../character/Look.java must match LIMITS here), so adding an option later means extending both.
 */
export interface Look {
  body: number;          // 0 female, 1 male
  skin: number;
  hairStyle: number; hairColor: number;
  topStyle: number; topColor: number;
  bottomStyle: number; bottomColor: number;
  shoeStyle: number; shoeColor: number;
  hatStyle: number; hatColor: number;
}

export const BODIES = ['Female', 'Male'] as const;
export const SKIN_TONES = ['#ffe0d0', '#f6d2b5', '#eab98f', '#d99d6c', '#c68642', '#a86a3d', '#8d5524', '#5c3a21'];
export const HAIR_STYLES = ['Short crop', 'Spiky', 'Side part', 'Long', 'Ponytail', 'Bun', 'Curly', 'Bald'];
export const HAIR_COLORS = ['#2b2118', '#4a3020', '#7a4b2a', '#a0452a', '#c8692f', '#e3c068', '#eee0b5', '#9a9a9a', '#e58fb3', '#5a8fd8'];
export const TOP_STYLES = ['T-shirt', 'Tank top', 'Hoodie', 'Sweater', 'Dress'];
export const BOTTOM_STYLES = ['Jeans', 'Shorts', 'Skirt', 'Trousers'];
export const SHOE_STYLES = ['Sneakers', 'Boots', 'Sandals'];
export const HAT_STYLES = ['None', 'Beanie', 'Cap', 'Bucket hat', 'Bow', 'Headband', 'Cat ears', 'Flower crown', 'Party hat'];
/** Clothes, shoes and hats share one palette; hair has its own. */
export const CLOTH_COLORS = ['#f2f2f2', '#2a2a2e', '#8a8f98', '#d8504a', '#e8893a', '#f0cf4c', '#5e9e63', '#3fa7a0', '#4f7ea8', '#2e3f6b', '#8a63c9', '#e58fb3'];
export const ACCESSORY_COLORS = CLOTH_COLORS.slice(0, 10);

/** Highest allowed value of each choice (inclusive). */
export const LIMITS: Record<keyof Look, number> = {
  body: BODIES.length - 1, skin: SKIN_TONES.length - 1,
  hairStyle: HAIR_STYLES.length - 1, hairColor: HAIR_COLORS.length - 1,
  topStyle: TOP_STYLES.length - 1, topColor: CLOTH_COLORS.length - 1,
  bottomStyle: BOTTOM_STYLES.length - 1, bottomColor: CLOTH_COLORS.length - 1,
  shoeStyle: SHOE_STYLES.length - 1, shoeColor: ACCESSORY_COLORS.length - 1,
  hatStyle: HAT_STYLES.length - 1, hatColor: ACCESSORY_COLORS.length - 1,
};
export const LOOK_KEYS = Object.keys(LIMITS) as (keyof Look)[];

/** What the editor starts with. */
export const DEFAULT_LOOK: Look = { body: 0, skin: 2, hairStyle: 2, hairColor: 1, topStyle: 0, topColor: 8, bottomStyle: 0, bottomColor: 9, shoeStyle: 0, shoeColor: 0, hatStyle: 0, hatColor: 3 };

/** Returns a valid look from anything the server (or a stored value) hands over, or null if it is not a look. */
export function toLook(v: unknown): Look | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>, out = {} as Look;
  for (const k of LOOK_KEYS) {
    const n = o[k];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > LIMITS[k]) return null;
    out[k] = n;
  }
  return out;
}

/** A stable, varied look for someone whose own look is not known (an older client, or a look not loaded yet). */
export function lookFromId(id: string): Look {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pick = (k: keyof Look, salt: number) => { h = (Math.imul(h ^ salt, 2654435761) >>> 0); return h % (LIMITS[k] + 1); };
  return { body: pick('body', 1), skin: pick('skin', 2), hairStyle: pick('hairStyle', 3), hairColor: pick('hairColor', 4), topStyle: pick('topStyle', 5), topColor: pick('topColor', 6), bottomStyle: pick('bottomStyle', 7), bottomColor: pick('bottomColor', 8), shoeStyle: pick('shoeStyle', 9), shoeColor: pick('shoeColor', 10), hatStyle: 0, hatColor: pick('hatColor', 12) };
}

export const sameLook = (a: Look | null, b: Look | null): boolean => !!a && !!b && LOOK_KEYS.every((k) => a[k] === b[k]);
