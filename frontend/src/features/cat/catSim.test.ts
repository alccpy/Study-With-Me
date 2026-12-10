import { describe, expect, it } from 'vitest';
import sql from '../../../../database/migrations/V1__create_cat_variants.sql?raw';
import { CatSim, type CatContext, type CatState } from './catSim';
import { findPath, segmentClear } from './navigation';
import { boxAt, isBlocked } from '../room/spatial';
import { BOUNDS, COLLIDERS } from '../room/layout';
import { CAT_VARIANTS } from './variants';
import { lookFor } from './appearance';
import { createCatWorld } from './world';

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ctx = (over: Partial<CatContext> = {}): CatContext => ({ player: { x: 0, z: 2 }, wand: { active: false, x: 0, z: 0 }, ...over });
const mk = (seed = 1) => { const s = new CatSim(createCatWorld(), rng(seed)); s.needs = { hunger: 100, thirst: 100, energy: 100, happiness: 80, playfulness: 100 }; return s; };
function run(s: CatSim, secs: number, c: CatContext = ctx(), dt = 0.1) {
  const seen = new Set<CatState>();
  for (let t = 0; t < secs; t += dt) { s.update(dt, c); seen.add(s.state); }
  return seen;
}

describe('cat needs and behaviour', () => {
  it('needs decay over time and stay within 0–100', () => {
    const s = mk(); run(s, 120);
    expect(s.needs.hunger).toBeLessThan(100);
    for (const v of Object.values(s.needs)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(100); }
  });
  it('a hungry cat walks to the bowl and eats, emptying the bowl a little', () => {
    const s = mk(); s.needs.hunger = 20;
    const seen = run(s, 90);
    expect(seen.has('EATING')).toBe(true);
    expect(s.needs.hunger).toBeGreaterThan(80);
    expect(s.world.food.amount).toBeLessThan(100);
  });
  it('a thirsty cat drinks', () => {
    const s = mk(); s.needs.thirst = 20;
    expect(run(s, 90).has('DRINKING')).toBe(true);
    expect(s.needs.thirst).toBeGreaterThan(80);
  });
  it('a hungry cat with an empty bowl does not eat and asks the player for attention', () => {
    const s = mk(); s.needs.hunger = 20; s.world.food.amount = 0;
    const seen = run(s, 60);
    expect(seen.has('EATING')).toBe(false);
    expect(seen.has('SEEKING_ATTENTION')).toBe(true);
  });
  it('feeding refills the bowl and the cat then eats', () => {
    const s = mk(); s.needs.hunger = 20; s.world.food.amount = 0;
    run(s, 10); s.feed();
    expect(run(s, 90).has('EATING')).toBe(true);
  });
  it('a tired cat goes to a resting place and sleeps until rested', () => {
    const s = mk(5); s.needs.energy = 10;
    const seen = run(s, 150);
    expect(seen.has('SLEEPING')).toBe(true);
    expect(s.needs.energy).toBeGreaterThan(80);
  });
  it('low playfulness makes the cat seek the player', () => {
    const s = mk(); s.needs.playfulness = 10;
    expect(run(s, 30).has('SEEKING_ATTENTION')).toBe(true);
  });
  it('petting interrupts, raises happiness, then returns to autonomous behaviour', () => {
    const s = mk(); s.needs.happiness = 40; run(s, 2);
    s.pet();
    expect(s.state).toBe('BEING_PETTED');
    run(s, 2);
    expect(s.needs.happiness).toBeGreaterThan(50);
    run(s, 5);
    expect(s.state).not.toBe('BEING_PETTED');
  });
  it('wand: the cat chases and pounces, playfulness rises, and it stops when the wand is put away', () => {
    const s = mk(); s.needs.playfulness = 30; s.pos = { x: 2, y: 0, z: 0 };
    const wand = { active: true, x: -1, z: 0 };
    const seen = run(s, 8, ctx({ wand }));
    expect(seen.has('PLAYING')).toBe(true);
    expect(Math.hypot(s.pos.x - wand.x, s.pos.z - wand.z)).toBeLessThan(1);
    expect(s.needs.playfulness).toBeGreaterThan(60);
    run(s, 2, ctx({ wand: { ...wand, active: false } }));
    expect(s.state).not.toBe('PLAYING');
  });
  it('urgent hunger outweighs the wand', () => {
    const s = mk(); s.needs.hunger = 10;
    run(s, 3, ctx({ wand: { active: true, x: 1, z: 1 } }));
    expect(s.state).not.toBe('PLAYING');
  });
  it('climbs the cat tree to rest, and comes back down to the floor before eating', () => {
    let perched = false, ate = false;
    for (let seed = 1; seed < 40 && !perched; seed++) {
      const c = mk(seed); c.needs.energy = 5;
      for (let t = 0; t < 40 && !perched; t += 0.1) {
        c.update(0.1, ctx());
        if (c.perchId && !c.hopping) {
          perched = true; expect(c.pos.y).toBeGreaterThan(1); c.needs.hunger = 10;
          for (let u = 0; u < 120; u += 0.1) { c.update(0.1, ctx()); if (c.state === 'EATING') { ate = true; expect(c.pos.y).toBe(0); break; } }
        }
      }
    }
    expect(perched).toBe(true);
    expect(ate).toBe(true);
  });
  it('never ends up inside furniture or outside the room during a long random run', () => {
    for (const seed of [1, 2, 3]) {
      const s = mk(seed); s.needs = { hunger: 40, thirst: 40, energy: 40, happiness: 50, playfulness: 40 };
      for (let t = 0; t < 600; t += 0.1) {
        s.update(0.1, ctx({ player: { x: Math.sin(t / 20) * 3, z: Math.cos(t / 20) * 2 } }));
        if (s.pos.y === 0 && !s.hopping) expect(isBlocked(s.pos.x, s.pos.z, 0.18, COLLIDERS, BOUNDS)).toBe(false);
        for (const v of Object.values(s.needs)) expect(v).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('persistence', () => {
  it('round-trips a snapshot', () => {
    const s = mk(); run(s, 20); const snap = s.snapshot(1000);
    const r = mk(); r.restore(snap, 1000);
    expect(r.needs).toEqual(snap.needs);
    expect(r.pos.x).toBeCloseTo(snap.x); expect(r.world.food.amount).toBe(snap.foodAmount);
  });
  it('is never punished for time away: hunger/thirst stop at a floor and the cat rests', () => {
    const s = mk(); s.needs = { hunger: 90, thirst: 90, energy: 20, happiness: 70, playfulness: 90 };
    const snap = s.snapshot(0);
    const r = mk(); r.restore(snap, 8 * 3600 * 1000);
    expect(r.needs.hunger).toBeGreaterThanOrEqual(45);
    expect(r.needs.thirst).toBeGreaterThanOrEqual(45);
    expect(r.needs.energy).toBeGreaterThan(80);
    expect(r.needs.happiness).toBe(70);
    expect(r.world.food.amount).toBe(100);
  });
  it('away time is capped at 8 hours', () => {
    const s = mk(); const snap = s.snapshot(0);
    const a = mk(); a.restore(snap, 8 * 3600 * 1000);
    const b = mk(); b.restore(snap, 30 * 24 * 3600 * 1000);
    expect(b.needs).toEqual(a.needs);
  });
});

describe('navigation', () => {
  const bounds = boxAt(0, 0, 10, 8);
  const wall = [boxAt(0, 0, 0.4, 5)];
  it('finds a detour around a wall', () => {
    const p = findPath({ x: -3, z: 0 }, { x: 3, z: 0 }, wall, bounds, 0.2)!;
    expect(p).not.toBeNull();
    let prev = { x: -3, z: 0 };
    for (const w of p) { expect(segmentClear(prev, w, 0.2, wall, bounds)).toBe(true); prev = w; }
    expect(Math.hypot(prev.x - 3, prev.z)).toBeLessThan(0.2);
    expect(p.length).toBeGreaterThan(1);
  });
  it('goes straight when nothing is in the way', () => {
    expect(findPath({ x: -3, z: -3 }, { x: 3, z: 3 }, [], bounds, 0.2)).toHaveLength(1);
  });
  it('snaps a goal inside furniture to the nearest free spot', () => {
    const p = findPath({ x: -3, z: 3 }, { x: 0, z: 0 }, wall, bounds, 0.2)!;
    const end = p[p.length - 1];
    expect(isBlocked(end.x, end.z, 0.2, wall, bounds)).toBe(false);
  });
});

describe('variants', () => {
  it('has the 90 approved variants and matches the database seed exactly', () => {
    expect(CAT_VARIANTS).toHaveLength(90);
    const rows = [...sql.matchAll(/\((\d+), '([^']+)', '([^']+)', '([^']+)', '[^']+'\)/g)].map((m) => ({ id: +m[1], code: m[2], breed: m[3], color: m[4] }));
    expect(rows).toEqual(CAT_VARIANTS);
  });
  it('every variant has a valid look, and the 15 breeds are all shaped differently', () => {
    for (const v of CAT_VARIANTS) { const l = lookFor(v); expect(Object.values(l).every((x) => x !== undefined && !Number.isNaN(x as number))).toBe(true); }
    const shapes = new Set(CAT_VARIANTS.map((v) => { const l = lookFor(v); return JSON.stringify([l.size, l.width, l.legLen, l.fluff, l.earType, l.snub]); }));
    expect(shapes.size).toBe(15);
  });
  it('colour recipes differ within every breed (6 distinct looks each)', () => {
    const byBreed = new Map<string, Set<string>>();
    for (const v of CAT_VARIANTS) { const l = lookFor(v); const k = JSON.stringify([l.body, l.head, l.paws, l.tail, l.chest, l.pattern]); (byBreed.get(v.breed) ?? byBreed.set(v.breed, new Set()).get(v.breed)!).add(k); }
    for (const [, set] of byBreed) expect(set.size).toBe(6);
  });
});

describe('cat items (Phase 10d)', () => {
  it('a better food or water cheers the cat up, but only when the bowl was really low', () => {
    const s = mk(); s.needs.happiness = 50;
    s.world.food.amount = 20; s.feed(10);
    expect(s.needs.happiness).toBe(60); expect(s.world.food.amount).toBe(100);
    s.feed(10);                                   // the bowl was full: no bonus
    expect(s.needs.happiness).toBe(60);
    s.world.water.amount = 0; s.water(6);
    expect(s.needs.happiness).toBe(66);
  });
  it('plain food gives no bonus', () => {
    const s = mk(); s.needs.happiness = 50; s.world.food.amount = 0; s.feed();
    expect(s.needs.happiness).toBe(50);
  });
  it('a bored cat goes to its toy and plays, gaining playfulness', () => {
    const s = mk(5); s.world.toy = { x: -1.2, z: 2.4, strength: 8 }; s.needs.playfulness = 20;
    const seen = run(s, 120);
    expect(seen.has('PLAYING')).toBe(true);
    expect(s.needs.playfulness).toBeGreaterThan(40);
  });
  it('with no toy it never plays by itself', () => {
    const s = mk(5); s.needs.playfulness = 20;
    expect(run(s, 120).has('PLAYING')).toBe(false);
  });
  it('petting interrupts toy play', () => {
    const s = mk(5); s.world.toy = { x: -1.2, z: 2.4, strength: 8 }; s.needs.playfulness = 20;
    for (let t = 0; t < 120 && s.state !== 'PLAYING'; t += 0.1) s.update(0.1, ctx());
    expect(s.state).toBe('PLAYING');
    s.pet();
    expect(s.state).toBe('BEING_PETTED');
    s.update(0.1, ctx());
    expect(s.state).toBe('BEING_PETTED');
  });
});
