/**
 * Typing engine (TRD §8). Pure: every function takes `now` (epoch ms) and returns a new state.
 * Input is the full text typed so far, so backspace corrections work naturally. Time only counts while the
 * field has focus (focus-loss pauses the challenge).
 *
 * Definitions (standard "5 characters = 1 word"):
 *   raw WPM  = typed characters / 5 / minutes
 *   net WPM  = (typed characters / 5 - uncorrected errors) / minutes, never below 0
 *   CPM      = correct characters / minutes
 *   accuracy = correct keystrokes / all keystrokes, so a mistake you later fix still counts against you
 *   consistency = 100 - variation of per-second speed (100 = perfectly steady); null for runs under 3 s
 * Elapsed time under one second is treated as one second so early numbers do not spike.
 */
export type Status = 'idle' | 'running' | 'paused' | 'finished';
export type FinishReason = 'completed' | 'time';
export interface Sample { t: number; correct: number }   // active ms, cumulative correct keystrokes
export interface TypingState {
  target: string; typed: string; status: Status; limitMs: number | null;
  lastResumeAt: number | null; activeBefore: number;
  keystrokes: number; mistakes: number; samples: Sample[]; finishReason: FinishReason | null;
}
export interface Stats {
  elapsedMs: number; rawWpm: number; netWpm: number; cpm: number; accuracy: number;
  correctChars: number; incorrectChars: number; errors: number; consistency: number | null; progress: number;
}

export function createState(target: string, limitMs: number | null): TypingState {
  return { target, typed: '', status: 'idle', limitMs, lastResumeAt: null, activeBefore: 0, keystrokes: 0, mistakes: 0, samples: [], finishReason: null };
}

export function elapsedMs(s: TypingState, now: number): number {
  const e = s.activeBefore + (s.status === 'running' && s.lastResumeAt != null ? Math.max(0, now - s.lastResumeAt) : 0);
  return s.limitMs != null ? Math.min(e, s.limitMs) : e;
}

function finish(s: TypingState, now: number, reason: FinishReason): TypingState {
  const active = reason === 'time' && s.limitMs != null ? s.limitMs : elapsedMs(s, now);
  return { ...s, status: 'finished', activeBefore: active, lastResumeAt: null, finishReason: reason };
}

/** Ends a timed challenge when its time has run out. Call regularly while running. */
export function tick(s: TypingState, now: number): TypingState {
  if (s.status === 'running' && s.limitMs != null && elapsedMs(s, now) >= s.limitMs) return finish(s, now, 'time');
  return s;
}

/** The field lost focus: stop the clock until it returns. */
export function blur(s: TypingState, now: number): TypingState {
  if (s.status !== 'running') return s;
  return { ...s, status: 'paused', activeBefore: elapsedMs(s, now), lastResumeAt: null };
}
export function focus(s: TypingState, now: number): TypingState {
  return s.status === 'paused' ? { ...s, status: 'running', lastResumeAt: now } : s;
}

/** Applies the new full input value. The first input starts the challenge. */
export function input(prev: TypingState, value: string, now: number): TypingState {
  let s = tick(prev, now);
  if (s.status === 'finished') return s;
  if (s.status === 'idle') s = { ...s, status: 'running', lastResumeAt: now };
  else if (s.status === 'paused') s = { ...s, status: 'running', lastResumeAt: now };
  const next = value.slice(0, s.target.length);
  let p = 0;
  while (p < s.typed.length && p < next.length && s.typed[p] === next[p]) p++;
  let keystrokes = s.keystrokes, mistakes = s.mistakes;
  for (let i = p; i < next.length; i++) { keystrokes++; if (next[i] !== s.target[i]) mistakes++; }
  const t = elapsedMs(s, now);
  const samples = next === s.typed ? s.samples : [...s.samples, { t, correct: keystrokes - mistakes }];
  s = { ...s, typed: next, keystrokes, mistakes, samples };
  return next.length >= s.target.length ? finish(s, now, 'completed') : s;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function consistencyOf(samples: Sample[], elapsed: number): number | null {
  const seconds = Math.floor(elapsed / 1000);
  if (seconds < 3) return null;
  const at = (ms: number) => { let c = 0; for (const x of samples) { if (x.t <= ms) c = x.correct; else break; } return c; };
  const speeds: number[] = [];
  for (let k = 0; k < seconds; k++) speeds.push(((at((k + 1) * 1000) - at(k * 1000)) / 5) * 60);
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  if (mean <= 0) return 0;
  const sd = Math.sqrt(speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / speeds.length);
  return round2(Math.max(0, Math.min(100, 100 - (sd / mean) * 100)));
}

export function computeStats(s: TypingState, now: number): Stats {
  const elapsed = elapsedMs(s, now);
  const minutes = Math.max(elapsed, 1000) / 60000;
  let correctChars = 0;
  for (let i = 0; i < s.typed.length; i++) if (s.typed[i] === s.target[i]) correctChars++;
  const incorrectChars = s.typed.length - correctChars;
  const started = s.keystrokes > 0;
  const raw = started ? s.typed.length / 5 / minutes : 0;
  const net = started ? Math.max(0, (s.typed.length / 5 - incorrectChars) / minutes) : 0;
  return {
    elapsedMs: elapsed, rawWpm: round2(raw), netWpm: round2(net), cpm: round2(started ? correctChars / minutes : 0),
    accuracy: s.keystrokes === 0 ? 100 : round2(((s.keystrokes - s.mistakes) / s.keystrokes) * 100),
    correctChars, incorrectChars, errors: s.mistakes, consistency: consistencyOf(s.samples, elapsed),
    progress: s.target.length === 0 ? 0 : Math.min(1, s.typed.length / s.target.length),
  };
}

/** Per-character display class for highlighting. */
export type CharState = 'correct' | 'incorrect' | 'current' | 'pending';
export function charState(s: TypingState, i: number): CharState {
  if (i < s.typed.length) return s.typed[i] === s.target[i] ? 'correct' : 'incorrect';
  return i === s.typed.length && s.status !== 'finished' ? 'current' : 'pending';
}
