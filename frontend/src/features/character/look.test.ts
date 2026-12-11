import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, LIMITS, LOOK_KEYS, lookFromId, sameLook, toLook } from './look';

describe('look', () => {
  it('the default look is valid', () => { expect(toLook(DEFAULT_LOOK)).toEqual(DEFAULT_LOOK); });
  it('rejects anything that is not a whole look inside the ranges', () => {
    expect(toLook(null)).toBeNull();
    expect(toLook('x')).toBeNull();
    expect(toLook({ ...DEFAULT_LOOK, skin: 8 })).toBeNull();
    expect(toLook({ ...DEFAULT_LOOK, hatStyle: -1 })).toBeNull();
    expect(toLook({ ...DEFAULT_LOOK, hairStyle: 1.5 })).toBeNull();
    const { body: _b, ...missing } = DEFAULT_LOOK; void _b;
    expect(toLook(missing)).toBeNull();
  });
  it('the ranges match the server (Look.java)', () => {
    expect(LIMITS).toEqual({ body: 1, skin: 7, hairStyle: 7, hairColor: 9, topStyle: 4, topColor: 11, bottomStyle: 3, bottomColor: 11, shoeStyle: 2, shoeColor: 9, hatStyle: 8, hatColor: 9 });
  });
  it('a look made from an id is valid, the same every time, and differs between people', () => {
    const a = lookFromId('user-1');
    expect(toLook(a)).toEqual(a);
    expect(lookFromId('user-1')).toEqual(a);
    const many = new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify(lookFromId('u' + i))));
    expect(many.size).toBeGreaterThan(30);
    expect(LOOK_KEYS.length).toBe(12);
  });
  it('compares looks', () => {
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK })).toBe(true);
    expect(sameLook(DEFAULT_LOOK, { ...DEFAULT_LOOK, skin: 0 })).toBe(false);
    expect(sameLook(null, DEFAULT_LOOK)).toBe(false);
  });
});
