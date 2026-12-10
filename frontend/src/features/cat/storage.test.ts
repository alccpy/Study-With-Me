import { describe, expect, it } from 'vitest';
import { DEFAULT_CAT_NAME, fromServerCat, normalizeCat, toServerBody, validateCatName } from './storage';

const snap = { needs: { hunger: 50, thirst: 60, energy: 70, happiness: 80, playfulness: 90 }, x: 1, y: 0, z: -2, heading: 0.5, perchId: null, foodAmount: 40, waterAmount: 30, savedAt: 1_700_000_000_000 };

describe('cat storage mapping', () => {
  it('sends the variant, name and state in the server shape', () => {
    const b = toServerBody({ variantId: 7, name: 'Miso', snapshot: snap });
    expect(b.variantId).toBe(7); expect(b.name).toBe('Miso');
    expect(b.state).toEqual({ needs: snap.needs, savedAt: snap.savedAt, position: { x: 1, y: 0, z: -2, heading: 0.5, perchId: null, foodAmount: 40, waterAmount: 30 } });
  });
  it('sends no state when there is no snapshot yet', () => { expect(toServerBody({ variantId: 1, name: 'A' }).state).toBeUndefined(); });
  it('reads the server cat back into a snapshot', () => {
    const c = fromServerCat({ id: 'x', variantId: 9, name: 'Miso', needs: snap.needs, currentState: 'idle', lastSimulatedAt: new Date(snap.savedAt).toISOString(), position: { x: 1, y: 0, z: -2, heading: 0.5, perchId: 'sofa', foodAmount: 40, waterAmount: 30 } });
    expect(c.variantId).toBe(9); expect(c.snapshot?.perchId).toBe('sofa'); expect(c.snapshot?.savedAt).toBe(snap.savedAt);
  });
  it('has no snapshot when the server has no saved state', () => {
    expect(fromServerCat({ id: 'x', variantId: 2, name: 'N', needs: snap.needs, currentState: null, lastSimulatedAt: null, position: null }).snapshot).toBeUndefined();
  });
});

describe('normalizeCat', () => {
  it('falls back for corrupt data', () => {
    expect(normalizeCat(null)).toMatchObject({ name: DEFAULT_CAT_NAME });
    expect(normalizeCat({ variantId: 999, name: 5 })).toMatchObject({ variantId: 1, name: DEFAULT_CAT_NAME });
  });
  it('keeps a valid cat and trims the name', () => { expect(normalizeCat({ variantId: 12, name: '  Miso ' })).toMatchObject({ variantId: 12, name: 'Miso' }); });
  it('validates names', () => {
    expect(validateCatName('  ')).toBe('empty'); expect(validateCatName('x'.repeat(41))).toBe('too-long'); expect(validateCatName('Miso')).toBeNull();
  });
});
