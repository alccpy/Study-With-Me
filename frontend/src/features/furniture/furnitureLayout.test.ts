import { describe, expect, it } from 'vitest';
import { BOUNDS } from '../room/layout';
import { isBlocked } from '../room/spatial';
import { firstFreeSpot, nearestFree, problemWith, QUARTER, sizeAt, snap, solidBoxes, turn, type Footprint, type PlacedLike } from './furnitureLayout';
import { hasModel, MODEL_KEYS } from './furnitureModels';

const chair: Footprint = { width: 1, depth: 1, walkable: false };
const shelf: Footprint = { width: 1.4, depth: 0.5, walkable: false };
const rug: Footprint = { width: 2, depth: 2, walkable: true };
const at = (id: string, f: Footprint, x: number, z: number, rotationY = 0): PlacedLike => ({ inventoryId: id, ...f, x, z, rotationY });

describe('turning and snapping', () => {
  it('snaps to the quarter-metre grid', () => { expect(snap(0.12)).toBe(0); expect(snap(0.13)).toBe(0.25); expect(snap(-1.1)).toBe(-1); });
  it('turns in quarter turns and wraps', () => {
    expect(turn(0)).toBe(QUARTER); expect(turn(QUARTER)).toBe(Math.PI); expect(turn(3 * QUARTER)).toBe(0); expect(turn(0, -1)).toBe(3 * QUARTER);
  });
  it('swaps width and depth on an odd turn', () => {
    expect(sizeAt(shelf, 0)).toEqual({ w: 1.4, d: 0.5 });
    expect(sizeAt(shelf, QUARTER)).toEqual({ w: 0.5, d: 1.4 });
    expect(sizeAt(shelf, Math.PI)).toEqual({ w: 1.4, d: 0.5 });
  });
});

describe('where an item may go', () => {
  it('must stay inside the room, using the turned footprint', () => {
    expect(problemWith(shelf, { x: 4.3, z: 0, rotationY: 0 }, [])).toBeNull();          // against the right wall
    expect(problemWith(shelf, { x: 4.4, z: 0, rotationY: 0 }, [])).toBe('outside');
    expect(problemWith(shelf, { x: 4.7, z: 3.2, rotationY: QUARTER }, [])).toBeNull();
    expect(problemWith(shelf, { x: 0, z: 3.4, rotationY: QUARTER }, [])).toBe('outside');
  });
  it('cannot sit on the room’s own furniture, but a rug can', () => {
    expect(problemWith(chair, { x: -2.5, z: -3.3, rotationY: 0 }, [])).toBe('fixed');      // the desk
    expect(problemWith(rug, { x: -2.5, z: -3, rotationY: 0 }, [])).toBeNull();
  });
  it('solid items cannot overlap; touching edges is fine; walkable items are ignored', () => {
    const others = [at('a', chair, 0, 0)];
    expect(problemWith(chair, { x: 0.5, z: 0, rotationY: 0 }, others)).toBe('furniture');
    expect(problemWith(chair, { x: 1, z: 0, rotationY: 0 }, others)).toBeNull();
    expect(problemWith(chair, { x: 0, z: 0, rotationY: 0 }, [at('r', rug, 0, 0)])).toBeNull();
    expect(problemWith(rug, { x: 0, z: 0, rotationY: 0 }, others)).toBeNull();
  });
  it('can be moved over its own old spot', () => {
    expect(problemWith(chair, { x: 0.2, z: 0, rotationY: 0 }, [at('a', chair, 0, 0)], 'a')).toBeNull();
  });
});

describe('placed furniture and the people walking around it', () => {
  it('only solid items block', () => {
    expect(solidBoxes([at('a', chair, 0, 0), at('r', rug, 3, 0)])).toHaveLength(1);
  });
  it('moves a point that is inside a block out of it', () => {
    const boxes = solidBoxes([at('a', chair, 0, 0)]);
    const p = nearestFree({ x: 0, z: 0 }, boxes);
    expect(isBlocked(p.x, p.z, 0.3, boxes, BOUNDS)).toBe(false);
    expect(nearestFree({ x: 3, z: 2 }, boxes)).toEqual({ x: 3, z: 2 });
  });
  it('finds a free starting spot and returns null only when there is none', () => {
    const s = firstFreeSpot(chair, []);
    expect(s).not.toBeNull();
    expect(problemWith(chair, s!, [])).toBeNull();
  });
});

describe('models', () => {
  it('has a model for each of the twelve furniture items and seven cat items', () => {
    for (const k of ['armchair', 'beanbag', 'cushion', 'side-table', 'bookshelf', 'floor-lamp', 'fern', 'tall-plant', 'round-rug', 'striped-rug', 'cat-bed', 'crate', 'food-pate', 'food-salmon', 'water-spring', 'water-mineral', 'toy-yarn', 'toy-mouse', 'toy-bell']) expect(hasModel(k)).toBe(true);
    expect(MODEL_KEYS).toHaveLength(19);
  });
});
