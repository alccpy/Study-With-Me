import { describe, expect, it } from 'vitest';
import { explain, normalizeCode } from './socialApi';

describe('social helpers', () => {
  it('normalizes typed codes', () => { expect(normalizeCode('  ab3k 7mnp ')).toBe('AB3K7MNP'); expect(normalizeCode('   ')).toBe(''); });
  it('explains errors in plain words', () => {
    expect(explain({ status: 409, code: 'ROOM_FULL' })).toBe('This room is full.');
    expect(explain({ status: 404, code: 'INVALID_CODE' })).toMatch(/not valid/);
    expect(explain({ status: 404, code: 'NOT_FOUND', message: 'No user with that username.' })).toBe('No user with that username.');
    expect(explain({ status: 0, code: 'NETWORK' })).toMatch(/connection/);
  });
});
