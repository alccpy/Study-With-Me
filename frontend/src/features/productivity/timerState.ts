/**
 * Timer state machine (TRD §7): IDLE, RUNNING, PAUSED, COMPLETED.
 * Remaining time is always derived from timestamps, never from counting interval ticks, so a throttled or
 * sleeping browser tab still shows the right time when it wakes (App Flow: "Timer interruption").
 * Pure: every function takes `now` (epoch ms) and returns a new state.
 */
export type Mode = 'pomodoro' | 'countdown' | 'stopwatch';
export type Status = 'IDLE' | 'RUNNING' | 'PAUSED' | 'COMPLETED';
export type Phase = 'focus' | 'short' | 'long';
export type SessionType = 'focus' | 'short_break' | 'long_break' | 'countdown' | 'stopwatch';

/** Everything the user chooses for a Pomodoro run. */
export interface PomodoroSettings {
  focusMin: number; shortMin: number; longMin: number;   // minutes
  sessions: number;                                      // focus sessions in the whole run
  shortEvery: number;                                    // a short break after every N focus sessions
  longEvery: number;                                     // a long break after every N focus sessions (wins when both apply)
}
export const DEFAULT_POMODORO: PomodoroSettings = { focusMin: 25, shortMin: 5, longMin: 15, sessions: 8, shortEvery: 1, longEvery: 4 };
export const MIN_COUNT = 1;
export const MAX_COUNT = 99;
export const MIN_MINUTES = 1;
export const MAX_MINUTES = 600;
export const DEFAULT_COUNTDOWN_MIN = 10;

export interface SessionRecord {
  id: string; type: SessionType; startedAt: number; endedAt: number; durationSeconds: number; completed: boolean;
}
export interface TimerState {
  mode: Mode; status: Status;
  durationMs: number;               // length of the current countdown / pomodoro phase; 0 for the stopwatch
  elapsedBefore: number;            // ms accumulated before the current run segment
  runStartedAt: number | null;      // epoch ms when the current run segment began
  sessionStartedAt: number | null;  // epoch ms of the first start of this session (for history)
  phase: Phase; focusDone: number;  // focus sessions finished so far in this run
  pomodoro: PomodoroSettings; countdownMin: number;
}
export interface TickEvent { record: SessionRecord; next: Phase | null }

const MIN = 60_000;
export const isValidMinutes = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= MIN_MINUTES && n <= MAX_MINUTES;
export const isValidCount = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= MIN_COUNT && n <= MAX_COUNT;
export const isValidPomodoro = (p: Partial<PomodoroSettings>): p is PomodoroSettings =>
  isValidMinutes(p.focusMin) && isValidMinutes(p.shortMin) && isValidMinutes(p.longMin) && isValidCount(p.sessions) && isValidCount(p.shortEvery) && isValidCount(p.longEvery);

/** What follows a finished focus session: a long break, a short break, straight into the next session, or the end of the run. */
export function afterFocus(done: number, p: PomodoroSettings): Phase | 'end' {
  if (done >= p.sessions) return 'end';
  if (done % p.longEvery === 0) return 'long';
  if (done % p.shortEvery === 0) return 'short';
  return 'focus';
}
export const phaseMs = (p: PomodoroSettings, phase: Phase) => (phase === 'focus' ? p.focusMin : phase === 'short' ? p.shortMin : p.longMin) * MIN;
const phaseType: Record<Phase, SessionType> = { focus: 'focus', short: 'short_break', long: 'long_break' };

export function initialTimer(mode: Mode = 'pomodoro', pomodoro: PomodoroSettings = DEFAULT_POMODORO, countdownMin = DEFAULT_COUNTDOWN_MIN): TimerState {
  const durationMs = mode === 'pomodoro' ? phaseMs(pomodoro, 'focus') : mode === 'countdown' ? countdownMin * MIN : 0;
  return { mode, status: 'IDLE', durationMs, elapsedBefore: 0, runStartedAt: null, sessionStartedAt: null, phase: 'focus', focusDone: 0, pomodoro, countdownMin };
}

export const elapsedMs = (t: TimerState, now: number) =>
  Math.max(0, t.elapsedBefore + (t.status === 'RUNNING' && t.runStartedAt != null ? now - t.runStartedAt : 0));
export const remainingMs = (t: TimerState, now: number) => (t.mode === 'stopwatch' ? 0 : Math.max(0, t.durationMs - elapsedMs(t, now)));
/** 0..1 fill of the progress bar. The stopwatch has no end, so it shows no progress. */
export const progress = (t: TimerState, now: number) => (t.mode === 'stopwatch' || t.durationMs <= 0 ? 0 : Math.min(1, elapsedMs(t, now) / t.durationMs));
/** The number shown on screen: remaining time rounded up for timers, elapsed time for the stopwatch. */
export const displayMs = (t: TimerState, now: number) => (t.mode === 'stopwatch' ? elapsedMs(t, now) : remainingMs(t, now));

export function formatClock(ms: number, round: 'floor' | 'ceil' = 'ceil'): string {
  const s = Math.max(0, round === 'ceil' ? Math.ceil(ms / 1000) : Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function start(t: TimerState, now: number): TimerState {
  if (t.status === 'IDLE') return { ...t, status: 'RUNNING', runStartedAt: now, sessionStartedAt: now, elapsedBefore: 0 };
  if (t.status === 'PAUSED') return { ...t, status: 'RUNNING', runStartedAt: now };
  return t; // already running, or finished (must be reset first)
}
export function pause(t: TimerState, now: number): TimerState {
  if (t.status !== 'RUNNING') return t;
  return { ...t, status: 'PAUSED', elapsedBefore: elapsedMs(t, now), runStartedAt: null };
}

const recordId = (type: SessionType, startedAt: number, endedAt: number) => `${type}-${startedAt}-${endedAt}`;

/** Reset discards the session and returns to IDLE. Nothing is recorded. */
export function reset(t: TimerState): TimerState { return initialTimer(t.mode, t.pomodoro, t.countdownMin); }

/**
 * Reset in the middle of a Pomodoro focus session also saves the time already studied, as an unfinished focus session
 * (it counts toward total study time). Anything else, or under one second of focus, is simply discarded.
 */
export function resetRecording(t: TimerState, now: number): { state: TimerState; record: SessionRecord | null } {
  const state = reset(t);
  if (t.mode !== 'pomodoro' || t.phase !== 'focus' || (t.status !== 'RUNNING' && t.status !== 'PAUSED') || t.sessionStartedAt == null) return { state, record: null };
  const el = Math.min(elapsedMs(t, now), t.durationMs);
  if (el < 1000) return { state, record: null };
  return { state, record: { id: recordId('focus', t.sessionStartedAt, now), type: 'focus', startedAt: t.sessionStartedAt, endedAt: now, durationSeconds: Math.floor(el / 1000), completed: false } };
}

/**
 * End is the stopwatch's way to finish: it freezes the time and records a completed session.
 * (A run shorter than one second is just discarded.) Only ending records a stopwatch.
 */
export function end(t: TimerState, now: number): { state: TimerState; record: SessionRecord | null } {
  if (t.mode !== 'stopwatch' || (t.status !== 'RUNNING' && t.status !== 'PAUSED') || t.sessionStartedAt == null) return { state: t, record: null };
  const el = elapsedMs(t, now);
  if (el < 1000) return { state: reset(t), record: null };
  return {
    state: { ...t, status: 'COMPLETED', elapsedBefore: el, runStartedAt: null },
    record: { id: recordId('stopwatch', t.sessionStartedAt, now), type: 'stopwatch', startedAt: t.sessionStartedAt, endedAt: now, durationSeconds: Math.round(el / 1000), completed: true },
  };
}

/** Switching tool or changing settings is only allowed while nothing is in progress. */
export const canConfigure = (t: TimerState) => t.status === 'IDLE' || t.status === 'COMPLETED';
export function setMode(t: TimerState, mode: Mode): TimerState { return canConfigure(t) ? initialTimer(mode, t.pomodoro, t.countdownMin) : t; }
export function setPomodoro(t: TimerState, p: PomodoroSettings): TimerState {
  if (!canConfigure(t) || !isValidPomodoro(p)) return t;
  return t.mode === 'pomodoro' ? initialTimer('pomodoro', p, t.countdownMin) : { ...t, pomodoro: p };
}
export function setCountdown(t: TimerState, min: number): TimerState {
  if (!canConfigure(t) || !isValidMinutes(min)) return t;
  return t.mode === 'countdown' ? initialTimer('countdown', t.pomodoro, min) : { ...t, countdownMin: min };
}

/**
 * Advances the timer to `now`. Countdown: completes. Pomodoro: finishes the phase at its exact end time and
 * automatically starts the next one, repeating if several phases elapsed while the tab was asleep.
 */
export function tick(t: TimerState, now: number): { state: TimerState; events: TickEvent[] } {
  const events: TickEvent[] = [];
  let s = t;
  for (let guard = 0; guard < 500; guard++) {
    if (s.status !== 'RUNNING' || s.mode === 'stopwatch' || s.runStartedAt == null || s.sessionStartedAt == null) break;
    const endAt = s.runStartedAt + (s.durationMs - s.elapsedBefore);
    if (now < endAt) break;
    const secs = Math.round(s.durationMs / 1000);
    if (s.mode === 'countdown') {
      events.push({ record: { id: recordId('countdown', s.sessionStartedAt, endAt), type: 'countdown', startedAt: s.sessionStartedAt, endedAt: endAt, durationSeconds: secs, completed: true }, next: null });
      s = { ...s, status: 'COMPLETED', elapsedBefore: s.durationMs, runStartedAt: null };
      break;
    }
    const type = phaseType[s.phase];
    const record: SessionRecord = { id: recordId(type, s.sessionStartedAt, endAt), type, startedAt: s.sessionStartedAt, endedAt: endAt, durationSeconds: secs, completed: true };
    let next: Phase | 'end' = 'focus', focusDone = s.focusDone;
    if (s.phase === 'focus') { focusDone += 1; next = afterFocus(focusDone, s.pomodoro); }
    if (next === 'end') {   // the last focus session just finished: the whole run is complete
      events.push({ record, next: null });
      s = { ...s, status: 'COMPLETED', focusDone, elapsedBefore: s.durationMs, runStartedAt: null };
      break;
    }
    events.push({ record, next });
    s = { ...s, phase: next, focusDone, durationMs: phaseMs(s.pomodoro, next), elapsedBefore: 0, runStartedAt: endAt, sessionStartedAt: endAt };
  }
  return { state: s, events };
}

/** Accepts untrusted/corrupt stored data and always returns a valid state. */
export function normalizeTimer(raw: unknown): TimerState {
  if (!raw || typeof raw !== 'object') return initialTimer();
  const r = raw as Record<string, unknown>;
  const pr = (r.pomodoro ?? {}) as Partial<PomodoroSettings>;
  const pomodoro: PomodoroSettings = isValidPomodoro(pr)
    ? { focusMin: pr.focusMin, shortMin: pr.shortMin, longMin: pr.longMin, sessions: pr.sessions, shortEvery: pr.shortEvery, longEvery: pr.longEvery } : DEFAULT_POMODORO;
  const countdownMin = isValidMinutes(r.countdownMin) ? r.countdownMin : DEFAULT_COUNTDOWN_MIN;
  const mode: Mode = r.mode === 'countdown' || r.mode === 'stopwatch' ? r.mode : 'pomodoro';
  const base = initialTimer(mode, pomodoro, countdownMin);
  const status = r.status === 'RUNNING' || r.status === 'PAUSED' || r.status === 'COMPLETED' ? r.status : 'IDLE';
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  const phase: Phase = r.phase === 'short' || r.phase === 'long' ? r.phase : 'focus';
  const focusDone = typeof r.focusDone === 'number' && Number.isInteger(r.focusDone) && r.focusDone >= 0 && r.focusDone <= pomodoro.sessions ? r.focusDone : 0;
  if (status === 'IDLE') return base;
  const sessionStartedAt = num(r.sessionStartedAt), elapsedBefore = num(r.elapsedBefore), runStartedAt = num(r.runStartedAt);
  if (sessionStartedAt == null || elapsedBefore == null || (status === 'RUNNING' && runStartedAt == null)) return base;
  const durationMs = mode === 'pomodoro' ? phaseMs(pomodoro, phase) : base.durationMs;
  return { ...base, status, phase: mode === 'pomodoro' ? phase : 'focus', focusDone: mode === 'pomodoro' ? focusDone : 0, durationMs, elapsedBefore: Math.min(elapsedBefore, mode === 'stopwatch' ? Infinity : durationMs), runStartedAt: status === 'RUNNING' ? runStartedAt : null, sessionStartedAt };
}

export const sessionLabel = (t: TimerState) =>
  t.mode === 'stopwatch' ? 'Stopwatch' : t.mode === 'countdown' ? 'Countdown'
  : t.status === 'COMPLETED' ? `Pomodoro (${t.pomodoro.sessions} sessions)`
  : t.phase === 'focus' ? `Focus (${t.focusDone + 1} of ${t.pomodoro.sessions})` : t.phase === 'short' ? 'Short break' : 'Long break';
