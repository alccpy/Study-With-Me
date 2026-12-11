import { describe, expect, it } from 'vitest';
import { BOUNDS, COLLIDERS, INTERACTABLES, PLAYER_RADIUS, SEATS, seatAt } from './layout';
import { isBlocked } from './spatial';

describe('seats', () => {
  it('has four desk seats and two sofa seats', () => {
    expect(SEATS.filter((s) => s.kind === 'desk')).toHaveLength(4);
    expect(SEATS.filter((s) => s.kind === 'sofa')).toHaveLength(2);
    expect(new Set(SEATS.map((s) => s.id)).size).toBe(SEATS.length);
  });
  it('lets you stand up somewhere free, inside the room', () => {
    for (const s of SEATS) expect(isBlocked(s.out.x, s.out.z, PLAYER_RADIUS, COLLIDERS, BOUNDS), s.id).toBe(false);
  });
  it('keeps every seat inside the room and a body-width apart', () => {
    for (const s of SEATS) { expect(Math.abs(s.x)).toBeLessThan(BOUNDS.maxX); expect(Math.abs(s.z)).toBeLessThan(BOUNDS.maxZ); }
    for (let i = 0; i < SEATS.length; i++) for (let j = i + 1; j < SEATS.length; j++) expect(Math.hypot(SEATS[i].x - SEATS[j].x, SEATS[i].z - SEATS[j].z), `${SEATS[i].id}/${SEATS[j].id}`).toBeGreaterThanOrEqual(0.7);
  });
  it('can be reached: the spot 0.8 m out from each seat is free and close enough to use it', () => {
    for (const s of SEATS) {
      const dx = s.out.x - s.x, dz = s.out.z - s.z, l = Math.hypot(dx, dz);
      const fx = s.x + (dx / l) * 0.8, fz = s.z + (dz / l) * 0.8;
      expect(isBlocked(fx, fz, PLAYER_RADIUS, COLLIDERS, BOUNDS), s.id).toBe(false);
      const near = INTERACTABLES.find((i) => i.seat === s.id && i.id === 'chair')!;
      expect(Math.hypot(near.x - fx, near.z - fz), s.id).toBeLessThanOrEqual(near.radius);
    }
  });
  it('offers every seat as something to interact with', () => {
    for (const s of SEATS) expect(INTERACTABLES.some((i) => i.id === 'chair' && i.seat === s.id)).toBe(true);
  });
  it('recognises someone standing in a seat, and nobody else', () => {
    for (const s of SEATS) expect(seatAt(s.x, s.z)?.id).toBe(s.id);
    expect(seatAt(0, 0)).toBeNull();
    expect(seatAt(SEATS[0].out.x, SEATS[0].out.z)).toBeNull();
  });
});
