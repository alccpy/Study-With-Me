import { isBlocked, moveWithCollision, type Box, type Point } from '../room/spatial';
import { findPath } from './navigation';

export type CatState =
  | 'IDLE' | 'WALKING' | 'SITTING' | 'SLEEPING' | 'EATING' | 'DRINKING' | 'GROOMING'
  | 'STRETCHING' | 'SCRATCHING' | 'PLAYING' | 'SEEKING_ATTENTION' | 'BEING_PETTED';

/** All needs run 0–100 where 100 is fully satisfied (matches the 0–100 constraint in the backend schema). */
export interface Needs { hunger: number; thirst: number; energy: number; happiness: number; playfulness: number }
export interface Bowl { x: number; z: number; amount: number; approach: Point }
export interface Spot {
  id: string;
  kind: 'rest' | 'scratch';
  approach: Point;                       // floor point to walk to
  perch?: { x: number; y: number; z: number }; // elevated resting place reached with a hop
  face: number;                          // heading when using the spot
}
/** A toy lying on the floor (Phase 10d). strength = playfulness gained per second while playing with it. */
export interface Toy { x: number; z: number; strength: number }
export interface CatWorld { colliders: Box[]; bounds: Box; food: Bowl; water: Bowl; spots: Spot[]; toy?: Toy | null }
export interface CatContext { player: Point; wand: { active: boolean; x: number; z: number } }
export interface CatSnapshot {
  needs: Needs; x: number; z: number; y: number; heading: number; perchId: string | null;
  foodAmount: number; waterAmount: number; savedAt: number;
}

export const REFILL_BONUS_BELOW = 50;
export const TOY_PLAY_SECONDS = 8;
export const THRESHOLD = 35;              // a need below this makes the cat act on it
const RATE = { hunger: 0.05, thirst: 0.065, energy: 0.03, playfulness: 0.045 }; // points per second
const WALK = 1.4, RUN = 3.2, RADIUS = 0.22;
const OFFLINE_FACTOR = 0.25, OFFLINE_FLOOR = 45, OFFLINE_MAX_S = 8 * 3600;

const clamp = (v: number) => Math.max(0, Math.min(100, v));
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

interface Intent { then: CatState; spot?: Spot; face?: number; duration?: number; toy?: boolean }
interface Hop { t: number; dur: number; from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; done: () => void }

export class CatSim {
  needs: Needs = { hunger: 80, thirst: 80, energy: 90, happiness: 70, playfulness: 60 };
  pos = { x: 2.5, y: 0, z: 1.5 };
  heading = 0;
  state: CatState = 'IDLE';
  speed = 0;          // current ground speed, read by the animation layer
  pounce = 0;         // 0..1 while pouncing on the wand
  hopping = false;
  perchId: string | null = null;
  private timer = 2;
  private path: Point[] = [];
  private intent: Intent | null = null;
  private hop: Hop | null = null;
  private attentionCooldown = 0;
  private replanT = 0;
  private stuckT = 0;
  private pounceT = 0;
  private toyMode = false;     // playing with the toy on the floor rather than the wand

  constructor(public world: CatWorld, private rng: () => number = Math.random) {}

  /* ---------- player actions ---------- */
  pet() {
    if (this.hop) return;
    this.path = []; this.intent = null; this.speed = 0;
    this.state = 'BEING_PETTED'; this.toyMode = false;
    this.timer = 3;
  }
  /** Refills the bowl. A better food or water also cheers the cat up, but only when the bowl was really running low (so it cannot be farmed). */
  feed(bonus = 0) { if (this.world.food.amount < REFILL_BONUS_BELOW) this.needs.happiness = clamp(this.needs.happiness + bonus); this.world.food.amount = 100; }
  water(bonus = 0) { if (this.world.water.amount < REFILL_BONUS_BELOW) this.needs.happiness = clamp(this.needs.happiness + bonus); this.world.water.amount = 100; }

  /* ---------- persistence ---------- */
  snapshot(now = Date.now()): CatSnapshot {
    return {
      needs: { ...this.needs }, x: this.pos.x, z: this.pos.z, y: this.pos.y, heading: this.heading,
      perchId: this.perchId, foodAmount: this.world.food.amount, waterAmount: this.world.water.amount, savedAt: now,
    };
  }
  /** Restores saved state. Time away never punishes the user: decay is slowed and floored, and the cat rests. */
  restore(s: CatSnapshot, now = Date.now()) {
    const away = Math.max(0, Math.min((now - s.savedAt) / 1000, OFFLINE_MAX_S));
    const soft = (cur: number, rate: number) => Math.max(Math.min(cur, OFFLINE_FLOOR), cur - rate * away * OFFLINE_FACTOR);
    this.needs = {
      hunger: soft(s.needs.hunger, RATE.hunger), thirst: soft(s.needs.thirst, RATE.thirst),
      playfulness: soft(s.needs.playfulness, RATE.playfulness), happiness: s.needs.happiness,
      energy: away > 600 ? Math.min(100, s.needs.energy + away * 0.05) : s.needs.energy,
    };
    for (const k of Object.keys(this.needs) as (keyof Needs)[]) this.needs[k] = clamp(this.needs[k]);
    this.world.food.amount = s.foodAmount; this.world.water.amount = s.waterAmount;
    const spot = s.perchId ? this.world.spots.find((p) => p.id === s.perchId && p.perch) : undefined;
    if (spot?.perch) { this.pos = { ...spot.perch }; this.perchId = spot.id; } else { this.pos = { x: s.x, y: 0, z: s.z }; this.perchId = null; }
    if (isBlocked(this.pos.x, this.pos.z, RADIUS, this.world.colliders, this.world.bounds) && !this.perchId) {
      const p = findPath(this.pos, this.pos, this.world.colliders, this.world.bounds, RADIUS);
      if (p && p.length) this.pos = { x: p[p.length - 1].x, y: 0, z: p[p.length - 1].z };
    }
    this.heading = s.heading; this.state = 'SITTING'; this.timer = 2; this.path = []; this.intent = null; this.hop = null; this.hopping = false;
  }

  /* ---------- simulation ---------- */
  update(dt: number, ctx: CatContext) {
    this.decay(dt);
    this.attentionCooldown = Math.max(0, this.attentionCooldown - dt);
    this.speed = 0;
    if (this.hop) { this.advanceHop(dt); return; }
    if (this.state !== 'PLAYING') { this.pounce = 0; this.toyMode = false; }
    if (this.shouldPlay(ctx)) this.beginPlay();

    switch (this.state) {
      case 'WALKING': this.walk(dt); break;
      case 'EATING': this.consume('hunger', this.world.food, 5, 0.6, dt); break;
      case 'DRINKING': this.consume('thirst', this.world.water, 6, 0.5, dt); break;
      case 'SLEEPING':
        this.needs.energy = clamp(this.needs.energy + 2.5 * dt);
        this.timer -= dt;
        if (this.needs.energy >= 95 || this.timer <= 0) { this.state = 'STRETCHING'; this.timer = 2.5; }
        break;
      case 'BEING_PETTED':
        this.needs.happiness = clamp(this.needs.happiness + 8 * dt);
        this.faceToward(ctx.player, dt);
        this.timer -= dt;
        if (this.timer <= 0) this.think();
        break;
      case 'PLAYING': if (this.toyMode) this.playToy(dt); else this.play(dt, ctx); break;
      case 'SEEKING_ATTENTION': this.seek(dt, ctx); break;
      default:
        this.timer -= dt;
        if (this.state === 'SCRATCHING') this.needs.happiness = clamp(this.needs.happiness + 0.5 * dt);
        if (this.timer <= 0) this.think();
    }
  }

  private decay(dt: number) {
    const n = this.needs;
    n.hunger = clamp(n.hunger - RATE.hunger * dt);
    n.thirst = clamp(n.thirst - RATE.thirst * dt);
    n.playfulness = clamp(n.playfulness - RATE.playfulness * dt);
    if (this.state !== 'SLEEPING') n.energy = clamp(n.energy - RATE.energy * dt);
    const low = n.hunger < 30 || n.thirst < 30 || n.energy < 20;
    n.happiness = clamp(n.happiness - (low ? 0.04 : 0.008) * dt);
  }

  /* ---------- behaviour selection ---------- */
  private think() {
    const n = this.needs, w = this.world, r = this.rng;
    this.path = []; this.intent = null;
    const toBowl = (b: Bowl, then: CatState) => this.goTo(b.approach, { then, face: Math.atan2(b.x - b.approach.x, b.z - b.approach.z) });
    if (n.hunger < THRESHOLD && w.food.amount > 0) return toBowl(w.food, 'EATING');
    if (n.thirst < THRESHOLD && w.water.amount > 0) return toBowl(w.water, 'DRINKING');
    if (n.energy < 25) {
      const rest = w.spots.filter((s) => s.kind === 'rest');
      const s = rest[Math.floor(r() * rest.length)];
      if (s) return this.goTo(s.approach, { then: 'SLEEPING', spot: s, face: s.face, duration: 40 });
    }
    const unmet = (n.hunger < THRESHOLD && w.food.amount <= 0) || (n.thirst < THRESHOLD && w.water.amount <= 0);
    if ((n.playfulness < 30 || unmet) && this.attentionCooldown <= 0) {
      this.state = 'SEEKING_ATTENTION'; this.timer = 15; this.replanT = 0; return;
    }
    const toy = w.toy;
    if (toy && n.playfulness < 55 && n.energy > 25 && n.hunger > 20 && n.thirst > 20 && r() < 0.5) {
      const approach = { x: toy.x, z: toy.z + 0.5 };
      if (!isBlocked(approach.x, approach.z, RADIUS, w.colliders, w.bounds)) return this.goTo(approach, { then: 'PLAYING', face: Math.PI, duration: TOY_PLAY_SECONDS, toy: true });
    }
    const roll = r() * 100;
    if (roll < 30) return this.wander();
    if (roll < 55) return this.stay('SITTING', 4 + r() * 4);
    if (roll < 70) return this.stay('GROOMING', 4 + r() * 2);
    if (roll < 78) return this.stay('STRETCHING', 2.5);
    if (roll < 85) { const s = w.spots.find((p) => p.kind === 'scratch'); if (s) return this.goTo(s.approach, { then: 'SCRATCHING', spot: s, face: s.face, duration: 5 }); }
    if (roll < 95 && n.energy < 85) {
      const rest = w.spots.filter((s) => s.kind === 'rest');
      const s = rest[Math.floor(r() * rest.length)];
      if (s) return this.goTo(s.approach, { then: n.energy < 55 ? 'SLEEPING' : 'SITTING', spot: s, face: s.face, duration: n.energy < 55 ? 30 : 10 });
    }
    return this.stay('IDLE', 3);
  }
  private stay(s: CatState, d: number) { this.state = s; this.timer = d; }
  private wander() {
    const b = this.world.bounds;
    for (let k = 0; k < 6; k++) {
      const p = { x: b.minX + 0.5 + this.rng() * (b.maxX - b.minX - 1), z: b.minZ + 0.5 + this.rng() * (b.maxZ - b.minZ - 1) };
      if (!isBlocked(p.x, p.z, RADIUS, this.world.colliders, b)) return this.goTo(p, { then: 'IDLE', duration: 1.5 });
    }
    this.stay('IDLE', 2);
  }
  private goTo(target: Point, intent: Intent) {
    if (this.perchId) {
      const here = this.world.spots.find((s) => s.id === this.perchId)!;
      return this.startHop({ x: here.approach.x, y: 0, z: here.approach.z }, () => { this.perchId = null; this.goTo(target, intent); });
    }
    const path = findPath(this.pos, target, this.world.colliders, this.world.bounds, RADIUS);
    if (!path) { this.stay('IDLE', 2); return; }
    this.path = path; this.intent = intent; this.state = 'WALKING'; this.stuckT = 0;
    if (!path.length) this.arrive();
  }

  /* ---------- movement ---------- */
  private walk(dt: number) {
    if (this.follow(dt, WALK)) this.arrive();
    else if ((this.stuckT += dt) > 12) this.think();
  }
  /** Moves along this.path; returns true once the path is finished. */
  private follow(dt: number, speed: number): boolean {
    const wp = this.path[0];
    if (!wp) return true;
    const dx = wp.x - this.pos.x, dz = wp.z - this.pos.z, d = Math.hypot(dx, dz), step = speed * dt;
    if (d <= step) { this.pos.x = wp.x; this.pos.z = wp.z; this.path.shift(); return this.path.length === 0; }
    this.pos.x += (dx / d) * step; this.pos.z += (dz / d) * step;
    this.turn(Math.atan2(dx, dz), dt); this.speed = speed;
    return false;
  }
  private turn(target: number, dt: number) {
    const d = angDiff(target, this.heading);
    this.heading += Math.max(-8 * dt, Math.min(8 * dt, d));
  }
  private faceToward(p: Point, dt: number) { this.turn(Math.atan2(p.x - this.pos.x, p.z - this.pos.z), dt); }

  private arrive() {
    const it = this.intent;
    this.path = []; this.intent = null;
    if (!it) return this.think();
    if (it.face !== undefined) this.heading = it.face;
    if ((it.then === 'EATING' && this.world.food.amount <= 0) || (it.then === 'DRINKING' && this.world.water.amount <= 0)) return this.think();
    const begin = () => { this.toyMode = !!it.toy && !!this.world.toy; this.state = it.then; this.timer = it.duration ?? (it.then === 'EATING' || it.then === 'DRINKING' ? 15 : 3); };
    if (it.spot?.perch && it.spot.kind === 'rest') {
      const sp = it.spot;
      return this.startHop({ ...sp.perch! }, () => { this.perchId = sp.id; if (it.face !== undefined) this.heading = it.face; begin(); });
    }
    begin();
  }
  private startHop(to: { x: number; y: number; z: number }, done: () => void) {
    this.hop = { t: 0, dur: 0.6, from: { ...this.pos }, to, done };
    this.hopping = true; this.state = 'WALKING';
    this.turn(Math.atan2(to.x - this.pos.x, to.z - this.pos.z), 1);
  }
  private advanceHop(dt: number) {
    const h = this.hop!;
    h.t += dt;
    const u = Math.min(1, h.t / h.dur);
    this.pos.x = h.from.x + (h.to.x - h.from.x) * u;
    this.pos.z = h.from.z + (h.to.z - h.from.z) * u;
    this.pos.y = h.from.y + (h.to.y - h.from.y) * u + Math.sin(Math.PI * u) * 0.35;
    if (u >= 1) { this.pos.y = h.to.y; this.hop = null; this.hopping = false; h.done(); }
  }

  /* ---------- needs ---------- */
  private consume(need: 'hunger' | 'thirst', bowl: Bowl, gainRate: number, useRatio: number, dt: number) {
    this.timer -= dt;
    if (bowl.amount <= 0) return this.think();
    const gain = Math.min(gainRate * dt, 100 - this.needs[need]);
    this.needs[need] = clamp(this.needs[need] + gain);
    bowl.amount = Math.max(0, bowl.amount - gain * useRatio);
    if (this.needs[need] >= 95 || this.timer <= 0) { this.state = 'GROOMING'; this.timer = 3; }
  }

  /* ---------- attention seeking ---------- */
  private seek(dt: number, ctx: CatContext) {
    this.timer -= dt;
    const d = Math.hypot(ctx.player.x - this.pos.x, ctx.player.z - this.pos.z);
    if (this.perchId) { this.attentionCooldown = 0; return this.goTo(ctx.player, { then: 'SEEKING_ATTENTION' }); }
    if (d > 1.5) {
      this.replanT -= dt;
      if (this.replanT <= 0 || !this.path.length) {
        this.replanT = 1;
        this.path = findPath(this.pos, ctx.player, this.world.colliders, this.world.bounds, RADIUS) ?? [];
        // stop ~1 m short of the player
        const last = this.path[this.path.length - 1];
        if (last && Math.hypot(last.x - ctx.player.x, last.z - ctx.player.z) < 1.2 && this.path.length > 1) this.path.pop();
      }
      this.follow(dt, 1.6);
    } else this.faceToward(ctx.player, dt);
    if (this.timer <= 0) { this.attentionCooldown = 25; this.think(); }
  }

  /* ---------- wand play ---------- */
  private shouldPlay(ctx: CatContext): boolean {
    const n = this.needs;
    if (!ctx.wand.active || this.state === 'PLAYING' || this.state === 'BEING_PETTED') return false;
    if (n.energy < 10 || n.hunger < 15 || n.thirst < 15) return false;
    return Math.hypot(ctx.wand.x - this.pos.x, ctx.wand.z - this.pos.z) < 6;
  }
  private beginPlay() {
    if (this.perchId) {
      const here = this.world.spots.find((s) => s.id === this.perchId)!;
      return this.startHop({ x: here.approach.x, y: 0, z: here.approach.z }, () => { this.perchId = null; });
    }
    this.path = []; this.intent = null; this.state = 'PLAYING'; this.toyMode = false; this.pounceT = 0;
  }
  private playToy(dt: number) {
    const n = this.needs, t = this.world.toy;
    if (!t) { this.toyMode = false; return this.think(); }
    n.energy = clamp(n.energy - 0.8 * dt);
    n.playfulness = clamp(n.playfulness + t.strength * dt);
    n.happiness = clamp(n.happiness + 3 * dt);
    this.pounceT += dt;
    const c = this.pounceT % 1.4;
    this.pounce = c < 0.5 ? Math.sin((c / 0.5) * Math.PI) : 0;
    this.turn(Math.atan2(t.x - this.pos.x, t.z - this.pos.z), dt);
    this.timer -= dt;
    if (this.timer <= 0 || n.energy < 8) { this.pounce = 0; this.toyMode = false; this.attentionCooldown = 0; this.think(); }
  }
  private play(dt: number, ctx: CatContext) {
    const n = this.needs, w = ctx.wand;
    n.energy = clamp(n.energy - 1.2 * dt);
    n.playfulness = clamp(n.playfulness + 6 * dt);
    n.happiness = clamp(n.happiness + 4 * dt);
    const d = Math.hypot(w.x - this.pos.x, w.z - this.pos.z);
    if (!w.active || d > 7 || n.energy < 8) { this.pounce = 0; return this.think(); }
    if (d > 0.7) {
      const step = Math.min(RUN * dt, d - 0.6);
      const next = moveWithCollision(this.pos, ((w.x - this.pos.x) / d) * step, ((w.z - this.pos.z) / d) * step, RADIUS, this.world.colliders, this.world.bounds);
      this.pos.x = next.x; this.pos.z = next.z; this.speed = RUN;
      this.turn(Math.atan2(w.x - this.pos.x, w.z - this.pos.z), dt);
      this.pounce = 0;
    } else {
      this.pounceT += dt;
      const c = this.pounceT % 1.4;
      this.pounce = c < 0.5 ? Math.sin((c / 0.5) * Math.PI) : 0; // a 0.5 s pounce every 1.4 s
      this.turn(Math.atan2(w.x - this.pos.x, w.z - this.pos.z), dt);
    }
  }
}
