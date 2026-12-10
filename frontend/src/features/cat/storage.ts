import { DEFAULT_VARIANT_ID, CAT_VARIANTS } from './variants';
import type { CatSnapshot } from './catSim';
import { api } from '../../services/http';

export const LEGACY_CAT_KEY = 'sh-cat-v1';          // before accounts: one cat per browser
const cacheKey = (uid: string) => `sh-cat-v2:${uid}`;
export const DEFAULT_CAT_NAME = 'My cat';
export const MAX_CAT_NAME = 40;
export interface StoredCat { variantId: number; name: string; snapshot?: CatSnapshot }

/* ---------- server shape (PUT/GET /cats/me) ---------- */
interface CatDto {
  id: string; variantId: number; name: string;
  needs: CatSnapshot['needs']; currentState: string | null; lastSimulatedAt: string | null;
  position: { x: number; y: number; z: number; heading: number; perchId: string | null; foodAmount: number; waterAmount: number } | null;
}
export function toServerBody(c: StoredCat) {
  const s = c.snapshot;
  return {
    variantId: c.variantId, name: c.name,
    state: s ? {
      needs: s.needs, savedAt: s.savedAt,
      position: { x: s.x, y: s.y, z: s.z, heading: s.heading, perchId: s.perchId, foodAmount: s.foodAmount, waterAmount: s.waterAmount },
    } : undefined,
  };
}
export function fromServerCat(d: CatDto): StoredCat {
  const p = d.position;
  return {
    variantId: d.variantId, name: d.name,
    snapshot: p && d.lastSimulatedAt ? { needs: d.needs, x: p.x, y: p.y, z: p.z, heading: p.heading, perchId: p.perchId, foodAmount: p.foodAmount, waterAmount: p.waterAmount, savedAt: Date.parse(d.lastSimulatedAt) } : undefined,
  };
}

/** Accepts untrusted/corrupt stored data and always returns a usable cat. */
export function normalizeCat(raw: unknown): StoredCat {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<StoredCat>;
  const variantId = CAT_VARIANTS.some((v) => v.id === r.variantId) ? (r.variantId as number) : DEFAULT_VARIANT_ID;
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, MAX_CAT_NAME) : DEFAULT_CAT_NAME;
  return { variantId, name, snapshot: r.snapshot && typeof r.snapshot === 'object' ? r.snapshot : undefined };
}
export const validateCatName = (n: string): 'empty' | 'too-long' | null => (!n.trim() ? 'empty' : n.trim().length > MAX_CAT_NAME ? 'too-long' : null);

/* ---------- local cache (per user) ---------- */
export function loadCachedCat(uid: string): StoredCat {
  try { return normalizeCat(JSON.parse(localStorage.getItem(cacheKey(uid)) ?? 'null')); } catch { return normalizeCat(null); }
}
const writeCache = (uid: string, c: StoredCat) => { try { localStorage.setItem(cacheKey(uid), JSON.stringify(c)); } catch { /* storage unavailable */ } };

/** The account's cat. The server copy wins; with no network (or no cat saved yet) the local cache is used. */
export async function loadCat(uid: string): Promise<StoredCat> {
  try {
    const c = fromServerCat(await api<CatDto>('/cats/me'));
    const cached = loadCachedCat(uid);
    // keep the newer cat state if this browser saved one while the server could not be reached
    const merged: StoredCat = { ...c, snapshot: newer(c.snapshot, cached.snapshot) };
    writeCache(uid, merged);
    return merged;
  } catch {
    return loadCachedCat(uid);   // offline, or no cat on the server yet (a 404): the first save creates it
  }
}
const newer = (a?: CatSnapshot, b?: CatSnapshot) => (a && b ? (b.savedAt > a.savedAt ? b : a) : a ?? b);

/* ---------- saving: local right away, server at most every SAVE_EVERY_MS (and immediately for a variant/name change) ---------- */
export const SAVE_EVERY_MS = 15000;
let pending: { uid: string; cat: StoredCat } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let chain: Promise<unknown> = Promise.resolve();

function send(): Promise<unknown> {
  const p = pending; pending = null;
  if (timer) { clearTimeout(timer); timer = null; }
  if (!p) return chain;
  chain = chain.then(() => api('/cats/me', { method: 'PUT', body: toServerBody(p.cat) })).catch(() => { /* offline or signed out: the local copy is kept and the next save tries again */ });
  return chain;
}
export function saveCat(uid: string, cat: StoredCat, immediate = false) {
  writeCache(uid, cat);
  if (pending && pending.uid !== uid) void send();
  pending = { uid, cat };
  if (immediate) { void send(); return; }
  if (!timer) timer = setTimeout(() => { void send(); }, SAVE_EVERY_MS);
}
/** Sends anything not yet saved (called when the room is closed). */
export const flushCat = () => send();
