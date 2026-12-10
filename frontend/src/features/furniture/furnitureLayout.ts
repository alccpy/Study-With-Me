import { BOUNDS, COLLIDERS, PLAYER_RADIUS, ROOM } from '../room/layout';
import { boxAt, isBlocked, type Box, type Point } from '../room/spatial';

/** What the layout rules need to know about an item. */
export interface Footprint { width: number; depth: number; walkable: boolean }
export interface Spot { x: number; z: number; rotationY: number }
export interface PlacedLike extends Footprint, Spot { inventoryId: string }

export const GRID = 0.25;
export const QUARTER = Math.PI / 2;
const EPS = 1e-6;

export const snap = (v: number, step = GRID) => Math.round(v / step) * step;
/** Quarter turns only, kept in 0 .. 3π/2. */
export const turn = (rot: number, by = 1) => ((((Math.round(rot / QUARTER) + by) % 4) + 4) % 4) * QUARTER;
export const isSideways = (rot: number) => Math.round(rot / QUARTER) % 2 !== 0;
/** The floor footprint after turning: width and depth swap on an odd number of quarter turns. */
export const sizeAt = (f: Footprint, rot: number) => (isSideways(rot) ? { w: f.depth, d: f.width } : { w: f.width, d: f.depth });
export const boxOf = (f: Footprint, s: Spot): Box => { const z = sizeAt(f, s.rotationY); return boxAt(s.x, s.z, z.w, z.d); };

const overlap = (a: Box, b: Box) => a.minX < b.maxX - EPS && a.maxX > b.minX + EPS && a.minZ < b.maxZ - EPS && a.maxZ > b.minZ + EPS;

export type Problem = 'outside' | 'furniture' | 'fixed';

/**
 * Why an item cannot go here, or null if it can. Walkable items (rugs, the cat bed) may go anywhere inside the room.
 * The server checks 'outside' and 'furniture' too; 'fixed' (the desk, shelf and so on) is only known here.
 */
export function problemWith(item: Footprint, spot: Spot, others: PlacedLike[], ignoreId?: string): Problem | null {
  const b = boxOf(item, spot);
  if (b.minX < BOUNDS.minX - EPS || b.maxX > BOUNDS.maxX + EPS || b.minZ < BOUNDS.minZ - EPS || b.maxZ > BOUNDS.maxZ + EPS) return 'outside';
  if (item.walkable) return null;
  if (COLLIDERS.some((c) => overlap(b, c))) return 'fixed';
  if (others.some((o) => !o.walkable && o.inventoryId !== ignoreId && overlap(b, boxOf(o, o)))) return 'furniture';
  return null;
}

/** Boxes that block walking and the cat. */
export const solidBoxes = (list: PlacedLike[]): Box[] => list.filter((p) => !p.walkable).map((p) => boxOf(p, p));

/** The nearest spot around p that is not blocked, found by searching outward in rings. Returns p if it is already free. */
export function nearestFree(p: Point, colliders: Box[], r = PLAYER_RADIUS): Point {
  if (!isBlocked(p.x, p.z, r, colliders, BOUNDS)) return p;
  for (let ring = 1; ring <= 40; ring++) {
    const d = ring * 0.15;
    for (let k = 0; k < 16 * ring; k++) {
      const a = (k / (16 * ring)) * Math.PI * 2, q = { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d };
      if (!isBlocked(q.x, q.z, r, colliders, BOUNDS)) return q;
    }
  }
  return { x: 0, z: ROOM.d / 2 - 1 };
}

/** A starting spot for a newly placed item: the first free grid cell near the middle of the room. */
export function firstFreeSpot(item: Footprint, others: PlacedLike[]): Spot | null {
  for (let ring = 0; ring < 20; ring++) {
    for (let ix = -ring; ix <= ring; ix++) for (let iz = -ring; iz <= ring; iz++) {
      if (Math.max(Math.abs(ix), Math.abs(iz)) !== ring) continue;
      const s = { x: snap(ix * 0.5), z: snap(iz * 0.5), rotationY: 0 };
      if (!problemWith(item, s, others)) return s;
    }
  }
  return null;
}

export const PROBLEM_TEXT: Record<Problem, string> = {
  outside: 'That does not fit inside the room.',
  furniture: 'Another item is in the way.',
  fixed: 'The room’s own furniture is in the way.',
};
