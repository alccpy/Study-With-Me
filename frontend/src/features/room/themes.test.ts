import { describe, expect, it } from 'vitest';
import { isThemeId, THEMES, themeName } from './themes';

describe('room looks', () => {
  it('offers the study room, library, cafe and rooftop garden', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['study', 'library', 'cafe', 'rooftop']);
  });
  it('recognises only the known looks', () => {
    expect(isThemeId('cafe')).toBe(true);
    expect(isThemeId('castle')).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });
  it('falls back to the study room name', () => {
    expect(themeName('library')).toBe('Library');
    expect(themeName('nope')).toBe('Study room');
    expect(themeName(undefined)).toBe('Study room');
  });
});
