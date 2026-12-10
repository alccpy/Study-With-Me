// Pure 2D (floor-plane) helpers for collision and interaction. No Three.js dependency, so they are unit-testable.
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number }
export interface Point { x: number; z: number }
export interface Interactable extends Point { id: string; radius: number }

export const boxAt = (x: number, z: number, w: number, d: number): Box => ({
  minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2,
});

export function isBlocked(x: number, z: number, r: number, colliders: Box[], bounds: Box): boolean {
  if (x < bounds.minX + r || x > bounds.maxX - r || z < bounds.minZ + r || z > bounds.maxZ - r) return true;
  return colliders.some((b) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r);
}

/** Moves along each axis separately so the player slides along walls and furniture. */
export function moveWithCollision(p: Point, dx: number, dz: number, r: number, colliders: Box[], bounds: Box): Point {
  let { x, z } = p;
  if (!isBlocked(x + dx, z, r, colliders, bounds)) x += dx;
  if (!isBlocked(x, z + dz, r, colliders, bounds)) z += dz;
  return { x, z };
}

export function nearestInteractable<T extends Interactable>(list: T[], p: Point): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const i of list) {
    const d = Math.hypot(i.x - p.x, i.z - p.z);
    if (d <= i.radius && d < bestD) { best = i; bestD = d; }
  }
  return best;
}
