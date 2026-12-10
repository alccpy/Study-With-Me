import { describe, expect, it } from 'vitest';
import { boxAt, isBlocked, moveWithCollision, nearestInteractable } from './spatial';

const bounds = boxAt(0, 0, 10, 8);
const crate = boxAt(0, 0, 1, 1);

describe('spatial helpers', () => {
  it('builds boxes from centre and size', () => {
    expect(boxAt(2, 3, 4, 2)).toEqual({ minX: 0, maxX: 4, minZ: 2, maxZ: 4 });
  });
  it('blocks the player (with radius) inside a collider and outside the room', () => {
    expect(isBlocked(-0.7, 0, 0.3, [crate], bounds)).toBe(true);
    expect(isBlocked(-1.2, 0, 0.3, [crate], bounds)).toBe(false);
    expect(isBlocked(4.8, 0, 0.3, [], bounds)).toBe(true);
  });
  it('slides along a collider instead of stopping', () => {
    expect(moveWithCollision({ x: -1.2, z: 0 }, 0.5, 0.3, 0.3, [crate], bounds)).toEqual({ x: -1.2, z: 0.3 });
  });
  it('does not leave the room', () => {
    expect(moveWithCollision({ x: 4.6, z: 0 }, 0.5, 0, 0.3, [], bounds)).toEqual({ x: 4.6, z: 0 });
  });
  it('finds the nearest interactable within its radius', () => {
    const list = [{ id: 'a', x: 0, z: 0, radius: 1 }, { id: 'b', x: 2, z: 0, radius: 3 }];
    expect(nearestInteractable(list, { x: 0.4, z: 0 })?.id).toBe('a');
    expect(nearestInteractable(list, { x: 1.9, z: 0 })?.id).toBe('b');
    expect(nearestInteractable(list, { x: 9, z: 9 })).toBeNull();
  });
});
