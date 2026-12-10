import { describe, expect, it } from 'vitest';
import { isUuid, newUuid, toUuid } from './uuid';

describe('uuid helpers', () => {
  it('creates valid v4 uuids', () => { const a = newUuid(), b = newUuid(); expect(isUuid(a)).toBe(true); expect(a).not.toBe(b); });
  it('keeps an existing uuid (lower-cased)', async () => { const u = newUuid(); expect(await toUuid(u.toUpperCase())).toBe(u); });
  it('maps an old id to the same uuid every time', async () => {
    const a = await toUuid('a1700000000-xyz'), b = await toUuid('a1700000000-xyz'), c = await toUuid('other');
    expect(a).toBe(b); expect(a).not.toBe(c); expect(isUuid(a)).toBe(true);
    expect(a[14]).toBe('4');   // version nibble
  });
});
