import { DEFAULT_VARIANT_ID } from './variants';
import type { CatSnapshot } from './catSim';

const KEY = 'sh-cat-v1';
export interface StoredCat { variantId: number; snapshot?: CatSnapshot }

// Stored locally for now; Phase 8 moves this to the backend (cats table: variant_id, needs, position_data, last_simulated_at).
export function loadCat(): StoredCat {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && typeof v.variantId === 'number') return v;
  } catch { /* ignore corrupt data */ }
  return { variantId: DEFAULT_VARIANT_ID };
}
export function saveCat(c: StoredCat) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* storage unavailable */ }
}
