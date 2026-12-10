import { describe, expect, it } from 'vitest';
import { blur, charState, computeStats, createState, elapsedMs, focus, input, tick, type TypingState } from './typingEngine';
import { buildText, isModeAvailable, takeWords, wordCount, TIME_LIMIT_MS } from './typingText';
import { LANGUAGES, LEVELS, SENTENCES, SNIPPETS } from './passages';
import { addAttempt, compareToBest, makeAttempt, normalizeHistory, personalBest } from './typingHistory';

const T0 = 1_000_000;
/** Types `text` one character at a time, `ms` apart, starting at T0. */
function typeAll(s: TypingState, text: string, ms = 200): { s: TypingState; now: number } {
  let now = T0, v = s.typed;
  for (const ch of text) { now += ms; v += ch; s = input(s, v, now); }
  return { s, now };
}

describe('typing engine', () => {
  it('starts on the first input, not before', () => {
    const s = createState('hello world', null);
    expect(s.status).toBe('idle'); expect(elapsedMs(s, T0 + 5000)).toBe(0);
    const r = input(s, 'h', T0 + 5000);
    expect(r.status).toBe('running'); expect(elapsedMs(r, T0 + 7000)).toBe(2000);
  });
  it('perfect typing: 100% accuracy and the standard WPM', () => {
    const text = 'a'.repeat(50);                          // 50 chars = 10 words
    const { s, now } = typeAll(createState(text, null), text, 1200);   // 60 s total
    expect(s.status).toBe('finished'); expect(s.finishReason).toBe('completed');
    const st = computeStats(s, now);
    expect(st.accuracy).toBe(100); expect(st.errors).toBe(0);
    // the clock starts at the first keystroke, so 49 gaps of 1.2 s = 58.8 s
    expect(st.elapsedMs).toBe(58_800);
    expect(st.rawWpm).toBeCloseTo(10 / 0.98, 1); expect(st.netWpm).toBeCloseTo(10 / 0.98, 1); expect(st.cpm).toBeCloseTo(50 / 0.98, 1);
    expect(st.correctChars).toBe(50); expect(st.incorrectChars).toBe(0);
  });
  it('counts uncorrected errors against net WPM but not raw WPM', () => {
    const s0 = createState('abcde fghij', null);
    const { s, now } = typeAll(s0, 'abcxe fghij', 5400);  // 11 chars, 10 gaps of 5.4 s = 54 s, 1 wrong
    const st = computeStats(s, now);
    expect(st.incorrectChars).toBe(1); expect(st.correctChars).toBe(10);
    expect(st.rawWpm).toBeGreaterThan(st.netWpm);
    expect(st.netWpm).toBeCloseTo((11 / 5 - 1) / (54000 / 60000), 1);
    expect(st.accuracy).toBeCloseTo((10 / 11) * 100, 1);
  });
  it('a corrected mistake still lowers accuracy but leaves no incorrect characters', () => {
    let s = createState('cat sat', null);
    s = input(s, 'c', T0 + 100); s = input(s, 'cx', T0 + 200); s = input(s, 'c', T0 + 300);   // backspace
    s = input(s, 'ca', T0 + 400);
    const st = computeStats(s, T0 + 500);
    expect(st.errors).toBe(1); expect(st.incorrectChars).toBe(0);
    expect(st.accuracy).toBeCloseTo((2 / 3) * 100, 1);   // 3 keystrokes, 1 wrong
    expect(s.typed).toBe('ca');
  });
  it('accuracy never exceeds 100 or drops below 0', () => {
    let s = createState('abc', null);
    expect(computeStats(s, T0).accuracy).toBe(100);
    s = input(s, 'x', T0 + 100); s = input(s, 'xy', T0 + 200);
    const a = computeStats(s, T0 + 300).accuracy; expect(a).toBe(0);
  });
  it('highlights correct, incorrect, current and pending characters', () => {
    const s = input(createState('abcd', null), 'axc', T0);
    expect([0, 1, 2, 3].map((i) => charState(s, i))).toEqual(['correct', 'incorrect', 'correct', 'current']);
    const done = input(s, 'axcd', T0 + 10);
    expect(charState(done, 3)).toBe('correct');
  });
  it('finishes when the text is complete, even with errors, and ignores later input', () => {
    let s = createState('abc', null);
    s = input(s, 'abx', T0 + 1000);
    expect(s.status).toBe('finished'); expect(s.finishReason).toBe('completed');
    expect(input(s, 'abc', T0 + 2000)).toBe(s);
  });
  it('ignores pasted text beyond the target length', () => {
    const s = input(createState('abc', null), 'abcdefgh', T0);
    expect(s.typed).toBe('abc');
  });
  it('time mode ends when time expires', () => {
    let s = input(createState('x'.repeat(500), TIME_LIMIT_MS), 'x', T0);
    expect(tick(s, T0 + 29_999).status).toBe('running');
    s = tick(s, T0 + 30_001);
    expect(s.status).toBe('finished'); expect(s.finishReason).toBe('time'); expect(elapsedMs(s, T0 + 99_999)).toBe(30_000);
    expect(input(s, 'xx', T0 + 40_000).typed).toBe('x');   // input after the end is ignored
  });
  it('input arriving after expiry is not counted', () => {
    const s = input(createState('x'.repeat(500), 30_000), 'x', T0);
    const late = input(s, 'xx', T0 + 31_000);
    expect(late.status).toBe('finished'); expect(late.typed).toBe('x');
  });
  it('losing focus pauses the clock; regaining it resumes', () => {
    let s = input(createState('x'.repeat(500), 30_000), 'x', T0);
    s = blur(s, T0 + 10_000); expect(s.status).toBe('paused');
    expect(elapsedMs(s, T0 + 100_000)).toBe(10_000);
    expect(tick(s, T0 + 100_000).status).toBe('paused');    // no expiry while paused
    s = focus(s, T0 + 100_000);
    expect(elapsedMs(s, T0 + 105_000)).toBe(15_000);
    expect(blur(createState('abc', null), T0).status).toBe('idle');   // nothing to pause before starting
  });
  it('typing while paused resumes the challenge', () => {
    let s = input(createState('abcdef', null), 'a', T0);
    s = blur(s, T0 + 1000); s = input(s, 'ab', T0 + 5000);
    expect(s.status).toBe('running'); expect(elapsedMs(s, T0 + 6000)).toBe(2000);
  });
  it('consistency is 100 for perfectly even typing, lower for bursts, null for short runs', () => {
    const text = 'a'.repeat(100);
    const even = typeAll(createState(text, null), text, 100);      // 10 s, 10 chars/s
    expect(computeStats(even.s, even.now).consistency).toBe(100);
    let s = createState(text, null), now = T0;
    for (let i = 1; i <= 100; i++) { now += i <= 50 ? 20 : 180; s = input(s, text.slice(0, i), now); }   // fast then slow
    const c = computeStats(s, now).consistency!;
    expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThan(80);
    expect(computeStats(typeAll(createState('abcdefghij', null), 'abcdefghij', 100).s, T0 + 1000).consistency).toBeNull();
  });
  it('live stats stay finite and zero before typing', () => {
    const st = computeStats(createState('abc', null), T0);
    expect(st).toMatchObject({ rawWpm: 0, netWpm: 0, cpm: 0, accuracy: 100, errors: 0, progress: 0 });
  });
  it('tracks progress through the text', () => {
    const s = input(createState('abcd', null), 'ab', T0);
    expect(computeStats(s, T0 + 100).progress).toBe(0.5);
  });
});

describe('text generation', () => {
  const seeded = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  it('has enough original text for every level', () => {
    for (const lv of ['beginner', 'intermediate', 'advanced', 'expert'] as const) {
      const words = SENTENCES[lv].join(' ');
      expect(wordCount(words)).toBeGreaterThanOrEqual(400);
      expect(new Set(SENTENCES[lv]).size).toBe(SENTENCES[lv].length);
      for (const s of SENTENCES[lv]) { expect(s.length).toBeGreaterThan(10); expect(s).toMatch(/[.!?"]$/); }
    }
  });
  it('word mode is exactly 400 words for every English level', () => {
    for (const d of ['beginner', 'intermediate', 'advanced', 'expert'] as const) {
      const t = buildText({ mode: 'word', difficulty: d, language: null }, seeded(7));
      expect(wordCount(t.text)).toBe(400); expect(t.text).toMatch(/[.!?"]$/); expect(t.limitMs).toBeNull();
    }
  });
  it('takeWords cuts cleanly', () => {
    expect(takeWords(['One two three, four five.'], 4)).toBe('One two three, four.');
    expect(takeWords(['A b c.'], 3)).toBe('A b c.');
  });
  it('time mode is 30 s with plenty of text', () => {
    for (const d of ['beginner', 'expert'] as const) {
      const t = buildText({ mode: 'time', difficulty: d, language: null }, seeded(3));
      expect(t.limitMs).toBe(30_000); expect(wordCount(t.text)).toBeGreaterThan(300);
    }
  });
  it('sentence mode is one sentence; paragraph and accuracy are 5 consecutive sentences', () => {
    const rng = seeded(11);
    const one = buildText({ mode: 'sentence', difficulty: 'beginner', language: null }, rng).text;
    expect(SENTENCES.beginner).toContain(one);
    for (const mode of ['paragraph', 'accuracy'] as const) {
      const t = buildText({ mode, difficulty: 'advanced', language: null }, seeded(5)).text;
      const pool = SENTENCES.advanced, i = pool.findIndex((s) => t.startsWith(s));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(t).toBe([0, 1, 2, 3, 4].map((k) => pool[(i + k) % pool.length]).join(' '));
    }
  });
  it('wraps around the end of the pool', () => {
    const pool = SENTENCES.beginner;
    const t = buildText({ mode: 'paragraph', difficulty: 'beginner', language: null }, () => 0.999).text;
    expect(t.startsWith(pool[pool.length - 1])).toBe(true); expect(t).toContain(pool[0]);
  });
  it('programming covers all six languages and every available mode', () => {
    expect(LANGUAGES).toHaveLength(6);
    for (const l of LANGUAGES) {
      expect(SNIPPETS[l].length).toBeGreaterThanOrEqual(3);
      for (const mode of ['time', 'sentence', 'paragraph', 'accuracy'] as const) {
        const t = buildText({ mode, difficulty: 'programming', language: l }, seeded(2));
        expect(t.text.length).toBeGreaterThan(5); expect(t.text).toBe(t.text.trim());
      }
    }
    expect(isModeAvailable('word', 'programming')).toBe(false);
    expect(() => buildText({ mode: 'word', difficulty: 'programming', language: 'python' })).toThrow();
    expect(() => buildText({ mode: 'paragraph', difficulty: 'programming', language: null })).toThrow();
    expect(LEVELS).toEqual(['beginner', 'intermediate', 'advanced', 'expert', 'programming']);
  });
  it('programming sentence mode is a single line', () => {
    for (const l of LANGUAGES) expect(buildText({ mode: 'sentence', difficulty: 'programming', language: l }, seeded(9)).text).not.toContain('\n');
  });
});

describe('history and personal bests', () => {
  const cat = { mode: 'paragraph' as const, difficulty: 'beginner' as const, language: null };
  const mk = (id: string, net: number, acc = 95) => ({ ...makeAttempt(id, 1000, cat, { elapsedMs: 30_000, rawWpm: net + 2, netWpm: net, cpm: net * 5, accuracy: acc, correctChars: 100, incorrectChars: 2, errors: 3, consistency: 80, progress: 1 }) });
  it('finds and compares personal bests per category', () => {
    let list = addAttempt([], mk('a', 40));
    expect(compareToBest([], mk('x', 10)).isNewBest).toBe(true);
    expect(compareToBest(list, mk('b', 35))).toMatchObject({ isNewBest: false, previous: { id: 'a' } });
    expect(compareToBest(list, mk('c', 45)).isNewBest).toBe(true);
    list = addAttempt(list, mk('c', 45));
    expect(personalBest(list, cat)?.id).toBe('c');
    expect(personalBest(list, { ...cat, difficulty: 'expert' })).toBeNull();
    expect(personalBest(list, { ...cat, mode: 'time' })).toBeNull();
  });
  it('accuracy mode ranks by accuracy', () => {
    const c = { ...cat, mode: 'accuracy' as const };
    const a = { ...mk('a', 60, 90), mode: 'accuracy' as const }, b = { ...mk('b', 30, 98), mode: 'accuracy' as const };
    expect(personalBest([a, b], c)?.id).toBe('b');
  });
  it('ignores duplicate submissions and caps the list', () => {
    const a = mk('a', 40);
    expect(addAttempt(addAttempt([], a), a)).toHaveLength(1);
    let l: ReturnType<typeof mk>[] = [];
    for (let i = 0; i < 230; i++) l = addAttempt(l, mk(`id${i}`, i));
    expect(l).toHaveLength(200); expect(l[0].id).toBe('id30');
  });
  it('drops corrupt stored history', () => {
    const good = mk('a', 40);
    const out = normalizeHistory([good, good, null, 7, { ...good, id: 'b', accuracy: 150 }, { ...good, id: 'c', mode: 'nope' }, { ...good, id: 'd', netWpm: NaN }, { ...good, id: 'e', language: 'cobol' }]);
    expect(out.map((x) => x.id)).toEqual(['a', 'e']); expect(out[1].language).toBeNull();
    expect(normalizeHistory('x')).toEqual([]);
  });
});

import { keyFor } from './keyboard';
describe('keyboard highlight', () => {
  it('maps characters to keys', () => {
    expect(keyFor('a')).toEqual({ key: 'a', shift: false }); expect(keyFor('A')).toEqual({ key: 'a', shift: true });
    expect(keyFor(' ')).toEqual({ key: 'Space', shift: false }); expect(keyFor('\n')).toEqual({ key: 'Enter', shift: false });
    expect(keyFor('(')).toEqual({ key: '9', shift: true }); expect(keyFor('?')).toEqual({ key: '/', shift: true });
    expect(keyFor('é')).toBeNull(); expect(keyFor(undefined)).toBeNull();
  });
});
