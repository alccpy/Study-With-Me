import { MODES, type TypingMode } from './typingText';
import { LANGUAGES, LEVELS, type Difficulty, type Language } from './passages';
import type { Stats } from './typingEngine';

export const HISTORY_MAX = 200;
export interface Attempt {
  id: string; completedAt: number; mode: TypingMode; difficulty: Difficulty; language: Language | null; durationSeconds: number;
  rawWpm: number; netWpm: number; accuracy: number; cpm: number; correctCharacters: number; incorrectCharacters: number; errors: number; consistency: number | null;
}
export interface Category { mode: TypingMode; difficulty: Difficulty; language: Language | null }

export const makeAttempt = (id: string, now: number, c: Category, st: Stats): Attempt => ({
  id, completedAt: now, ...c, durationSeconds: Math.round(st.elapsedMs / 1000), rawWpm: st.rawWpm, netWpm: st.netWpm, accuracy: st.accuracy, cpm: st.cpm,
  correctCharacters: st.correctChars, incorrectCharacters: st.incorrectChars, errors: st.errors, consistency: st.consistency,
});

const sameCategory = (a: Category, b: Category) => a.mode === b.mode && a.difficulty === b.difficulty && a.language === b.language;
/** Accuracy mode is ranked by accuracy (net WPM breaks ties); every other mode by net WPM. */
export const isBetter = (mode: TypingMode, a: Attempt, b: Attempt) =>
  mode === 'accuracy' ? a.accuracy > b.accuracy || (a.accuracy === b.accuracy && a.netWpm > b.netWpm) : a.netWpm > b.netWpm;

export function personalBest(list: Attempt[], c: Category): Attempt | null {
  let best: Attempt | null = null;
  for (const a of list) if (sameCategory(a, c) && (!best || isBetter(c.mode, a, best))) best = a;
  return best;
}
/** Compares a new attempt with the best result recorded before it. */
export function compareToBest(list: Attempt[], a: Attempt): { previous: Attempt | null; isNewBest: boolean } {
  const previous = personalBest(list, a);
  return { previous, isNewBest: previous == null || isBetter(a.mode, a, previous) };
}
export function addAttempt(list: Attempt[], a: Attempt): Attempt[] {
  if (list.some((x) => x.id === a.id)) return list;   // a duplicate submission is ignored
  return [...list, a].slice(-HISTORY_MAX);
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
export function normalizeHistory(raw: unknown): Attempt[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: Attempt[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== 'string' || seen.has(o.id) || !MODES.includes(o.mode as TypingMode) || !LEVELS.includes(o.difficulty as Difficulty)) continue;
    if (![o.completedAt, o.durationSeconds, o.rawWpm, o.netWpm, o.accuracy, o.cpm, o.correctCharacters, o.incorrectCharacters, o.errors].every(num)) continue;
    if ((o.accuracy as number) > 100) continue;
    seen.add(o.id);
    out.push({
      id: o.id, completedAt: o.completedAt as number, mode: o.mode as TypingMode, difficulty: o.difficulty as Difficulty,
      language: LANGUAGES.includes(o.language as Language) ? (o.language as Language) : null, durationSeconds: o.durationSeconds as number,
      rawWpm: o.rawWpm as number, netWpm: o.netWpm as number, accuracy: o.accuracy as number, cpm: o.cpm as number,
      correctCharacters: o.correctCharacters as number, incorrectCharacters: o.incorrectCharacters as number, errors: o.errors as number,
      consistency: num(o.consistency) ? (o.consistency as number) : null,
    });
  }
  return out.slice(-HISTORY_MAX);
}
