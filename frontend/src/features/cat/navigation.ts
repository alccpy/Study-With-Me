import { isBlocked, type Box, type Point } from '../room/spatial';

const CELL = 0.2;

interface Node { i: number; j: number; g: number; f: number }

class Heap {
  private a: Node[] = [];
  get size() { return this.a.length; }
  push(n: Node) {
    this.a.push(n);
    let c = this.a.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (this.a[p].f <= this.a[c].f) break;
      [this.a[p], this.a[c]] = [this.a[c], this.a[p]];
      c = p;
    }
  }
  pop(): Node {
    const top = this.a[0], last = this.a.pop()!;
    if (this.a.length) {
      this.a[0] = last;
      let p = 0;
      for (;;) {
        const l = p * 2 + 1, r = l + 1;
        let m = p;
        if (l < this.a.length && this.a[l].f < this.a[m].f) m = l;
        if (r < this.a.length && this.a[r].f < this.a[m].f) m = r;
        if (m === p) break;
        [this.a[p], this.a[m]] = [this.a[m], this.a[p]];
        p = m;
      }
    }
    return top;
  }
}

/** True if the straight segment a→b stays clear of colliders for an agent of radius r. */
export function segmentClear(a: Point, b: Point, r: number, colliders: Box[], bounds: Box): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(d / 0.1));
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    if (isBlocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, r, colliders, bounds)) return false;
  }
  return true;
}

/**
 * A* over a 0.2 m grid with 8-way movement, followed by line-of-sight smoothing.
 * Start and goal are snapped to the nearest free cell. Returns waypoints (excluding the start) or null.
 */
export function findPath(start: Point, goal: Point, colliders: Box[], bounds: Box, r: number): Point[] | null {
  const cols = Math.floor((bounds.maxX - bounds.minX) / CELL) + 1;
  const rows = Math.floor((bounds.maxZ - bounds.minZ) / CELL) + 1;
  const cx = (i: number) => bounds.minX + i * CELL;
  const cz = (j: number) => bounds.minZ + j * CELL;
  const free = (i: number, j: number) => i >= 0 && j >= 0 && i < cols && j < rows && !isBlocked(cx(i), cz(j), r, colliders, bounds);
  const cell = (p: Point) => ({ i: Math.round((p.x - bounds.minX) / CELL), j: Math.round((p.z - bounds.minZ) / CELL) });
  const snap = (p: Point) => {
    const c = cell(p);
    if (free(c.i, c.j)) return c;
    for (let k = 1; k <= 10; k++) {
      let best: { i: number; j: number } | null = null, bd = Infinity;
      for (let di = -k; di <= k; di++) for (let dj = -k; dj <= k; dj++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== k || !free(c.i + di, c.j + dj)) continue;
        const d = Math.hypot(cx(c.i + di) - p.x, cz(c.j + dj) - p.z);
        if (d < bd) { bd = d; best = { i: c.i + di, j: c.j + dj }; }
      }
      if (best) return best;
    }
    return null;
  };
  const s = snap(start), g = snap(goal);
  if (!s || !g) return null;
  const key = (i: number, j: number) => j * cols + i;
  const gs = new Map<number, number>(), from = new Map<number, number>();
  const closed = new Set<number>();
  const h = (i: number, j: number) => Math.hypot(i - g.i, j - g.j);
  const open = new Heap();
  gs.set(key(s.i, s.j), 0);
  open.push({ i: s.i, j: s.j, g: 0, f: h(s.i, s.j) });
  let found = false;
  while (open.size) {
    const n = open.pop(), k = key(n.i, n.j);
    if (closed.has(k)) continue;
    closed.add(k);
    if (n.i === g.i && n.j === g.j) { found = true; break; }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const ni = n.i + di, nj = n.j + dj;
      if (!free(ni, nj)) continue;
      if (di && dj && (!free(n.i + di, n.j) || !free(n.i, n.j + dj))) continue; // no corner cutting
      const nk = key(ni, nj);
      if (closed.has(nk)) continue;
      const ng = n.g + (di && dj ? Math.SQRT2 : 1);
      if (ng < (gs.get(nk) ?? Infinity)) {
        gs.set(nk, ng); from.set(nk, k);
        open.push({ i: ni, j: nj, g: ng, f: ng + h(ni, nj) });
      }
    }
  }
  if (!found) return null;
  const cells: Point[] = [];
  for (let k: number | undefined = key(g.i, g.j); k !== undefined; k = from.get(k)) {
    cells.push({ x: cx(k % cols), z: cz(Math.floor(k / cols)) });
  }
  cells.reverse();
  // line-of-sight smoothing
  const out: Point[] = [];
  let a = 0;
  while (a < cells.length - 1) {
    let b = cells.length - 1;
    while (b > a + 1 && !segmentClear(cells[a], cells[b], r, colliders, bounds)) b--;
    out.push(cells[b]);
    a = b;
  }
  return out;
}
