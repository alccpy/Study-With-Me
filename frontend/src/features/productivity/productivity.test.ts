import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POMODORO, afterFocus, displayMs, elapsedMs, end, formatClock, initialTimer, normalizeTimer, pause, progress, remainingMs, reset, resetRecording, sessionLabel, setCountdown, setMode, setPomodoro, start, tick,
} from './timerState';
import { completeTask, createTask, deleteTask, isOverdue, isValidDate, normalizeTasks, reopenTask, taskProgress, updateTask, validateTask } from './tasksState';

const MIN = 60_000, T0 = 1_700_000_000_000;

describe('timer state machine', () => {
  it('starts IDLE with the default 25/5/15 pomodoro', () => {
    const t = initialTimer();
    expect(t.status).toBe('IDLE'); expect(t.pomodoro).toEqual(DEFAULT_POMODORO); expect(remainingMs(t, T0)).toBe(25 * MIN);
    expect(DEFAULT_POMODORO).toMatchObject({ sessions: 8, shortEvery: 1, longEvery: 4 });
  });
  it('derives remaining time from timestamps, not ticks', () => {
    const t = start(initialTimer('countdown'), T0);
    expect(remainingMs(t, T0 + 3 * MIN)).toBe(7 * MIN);        // no ticks happened in between
    expect(formatClock(remainingMs(t, T0 + 3 * MIN + 400))).toBe('07:00'); // 6:59.6 is shown rounded up
  });
  it('pause freezes time and resume continues from it', () => {
    let t = start(initialTimer('countdown'), T0);
    t = pause(t, T0 + 2 * MIN);
    expect(t.status).toBe('PAUSED'); expect(remainingMs(t, T0 + 50 * MIN)).toBe(8 * MIN);
    t = start(t, T0 + 60 * MIN);
    expect(t.status).toBe('RUNNING'); expect(remainingMs(t, T0 + 61 * MIN)).toBe(7 * MIN);
  });
  it('countdown completes once and records it', () => {
    const t = start(initialTimer('countdown'), T0);
    expect(tick(t, T0 + 9 * MIN).events).toHaveLength(0);
    const r = tick(t, T0 + 10 * MIN + 5);
    expect(r.state.status).toBe('COMPLETED'); expect(r.events).toHaveLength(1);
    expect(r.events[0].record).toMatchObject({ type: 'countdown', durationSeconds: 600, completed: true, startedAt: T0, endedAt: T0 + 10 * MIN });
    expect(tick(r.state, T0 + 99 * MIN).events).toHaveLength(0);       // no duplicate record
    expect(start(r.state, T0 + 99 * MIN).status).toBe('COMPLETED');    // must reset first
  });
  it('pomodoro auto-transitions focus → short break → focus', () => {
    let t = start(initialTimer(), T0);
    let r = tick(t, T0 + 25 * MIN);
    expect(r.events[0].record.type).toBe('focus'); expect(r.events[0].next).toBe('short');
    expect(r.state).toMatchObject({ status: 'RUNNING', phase: 'short', focusDone: 1 });
    expect(remainingMs(r.state, T0 + 25 * MIN)).toBe(5 * MIN);
    r = tick(r.state, T0 + 30 * MIN);
    expect(r.events[0].record.type).toBe('short_break'); expect(r.state.phase).toBe('focus');
  });
  it('takes a long break after four focus sessions, then restarts the cycle', () => {
    let s = start(initialTimer(), T0), now = T0; const types: string[] = [];
    for (let i = 0; i < 8; i++) { now += (s.phase === 'focus' ? 25 : s.phase === 'short' ? 5 : 15) * MIN; const r = tick(s, now); types.push(...r.events.map((e) => e.record.type)); s = r.state; }
    expect(types).toEqual(['focus', 'short_break', 'focus', 'short_break', 'focus', 'short_break', 'focus', 'long_break']);
    expect(s.phase).toBe('focus'); expect(s.focusDone).toBe(4);   // four focus sessions finished so far
  });
  it('catches up on several phases after a long inactive tab', () => {
    const r = tick(start(initialTimer(), T0), T0 + 62 * MIN);          // 25+5+25+5 = 60, then 2 min into focus
    expect(r.events.map((e) => e.record.type)).toEqual(['focus', 'short_break', 'focus', 'short_break']);
    expect(r.state.phase).toBe('focus'); expect(remainingMs(r.state, T0 + 62 * MIN)).toBe(23 * MIN);
    expect(new Set(r.events.map((e) => e.record.id)).size).toBe(4);
  });
  it('honours custom durations', () => {
    const t = setPomodoro(initialTimer(), { ...DEFAULT_POMODORO, focusMin: 50, shortMin: 10, longMin: 30 });
    expect(remainingMs(t, T0)).toBe(50 * MIN);
    expect(tick(start(t, T0), T0 + 50 * MIN).state.durationMs).toBe(10 * MIN);
  });
  it('rejects invalid durations and changes while running', () => {
    const t = initialTimer();
    const P = DEFAULT_POMODORO;
    expect(setPomodoro(t, { ...P, focusMin: 0 })).toBe(t);
    expect(setPomodoro(t, { ...P, focusMin: 1.5 })).toBe(t);
    expect(setPomodoro(t, { ...P, focusMin: 601 })).toBe(t);
    for (const bad of [{ sessions: 0 }, { sessions: 100 }, { shortEvery: 0 }, { longEvery: 2.5 }, { longEvery: -1 }]) expect(setPomodoro(t, { ...P, ...bad })).toBe(t);
    expect(setCountdown(initialTimer('countdown'), -3).countdownMin).toBe(10);
    const running = start(t, T0);
    expect(setPomodoro(running, { ...P, focusMin: 30 })).toBe(running);
    expect(setMode(running, 'stopwatch')).toBe(running);
  });
  it('stopwatch: start, pause, resume; End records a completed session', () => {
    let t = start(initialTimer('stopwatch'), T0);
    expect(displayMs(t, T0 + 90_000)).toBe(90_000); expect(progress(t, T0 + 90_000)).toBe(0);
    expect(tick(t, T0 + 99 * MIN).events).toHaveLength(0);       // a stopwatch never finishes by itself
    t = pause(t, T0 + 2 * MIN);
    expect(displayMs(t, T0 + 50 * MIN)).toBe(2 * MIN);
    const r = end(t, T0 + 5 * MIN);
    expect(r.state.status).toBe('COMPLETED'); expect(displayMs(r.state, T0 + 99 * MIN)).toBe(2 * MIN);
    expect(r.record).toMatchObject({ type: 'stopwatch', durationSeconds: 120, completed: true });
    expect(start(r.state, T0 + 6 * MIN).status).toBe('COMPLETED');   // reset before running again
    expect(reset(r.state).status).toBe('IDLE');
  });
  it('ending while running counts the time up to the moment of End', () => {
    const r = end(start(initialTimer('stopwatch'), T0), T0 + 65_000);
    expect(r.record).toMatchObject({ durationSeconds: 65, startedAt: T0, endedAt: T0 + 65_000 });
  });
  it('stopwatch Reset discards: nothing is recorded', () => {
    const t = pause(start(initialTimer('stopwatch'), T0), T0 + 5 * MIN);
    const s = reset(t);
    expect(s).toMatchObject({ status: 'IDLE', mode: 'stopwatch' }); expect(elapsedMs(s, T0 + 9 * MIN)).toBe(0);
  });
  it('End is only for a stopwatch that has started, and ignores runs under a second', () => {
    expect(end(initialTimer('stopwatch'), T0).record).toBeNull();
    expect(end(start(initialTimer('countdown'), T0), T0 + 5000).record).toBeNull();
    const quick = end(start(initialTimer('stopwatch'), T0), T0 + 400);
    expect(quick.record).toBeNull(); expect(quick.state.status).toBe('IDLE');
  });
  it('reset of an unfinished pomodoro returns to the first session', () => {
    const s = reset(start(initialTimer(), T0));
    expect(s).toMatchObject({ status: 'IDLE', phase: 'focus', focusDone: 0 });
  });
  it('decides breaks from the user\'s own session counts', () => {
    const p = { ...DEFAULT_POMODORO, sessions: 6, shortEvery: 2, longEvery: 3 };
    expect([1, 2, 3, 4, 5, 6].map((n) => afterFocus(n, p))).toEqual(['focus', 'short', 'long', 'short', 'focus', 'end']);
    expect(afterFocus(4, { ...DEFAULT_POMODORO, sessions: 4 })).toBe('end');          // no break after the last session
    expect(afterFocus(3, { ...DEFAULT_POMODORO, shortEvery: 1, longEvery: 3 })).toBe('long');   // long wins
  });
  it('runs a custom pomodoro to the end and then completes', () => {
    const t0 = setPomodoro(initialTimer(), { focusMin: 10, shortMin: 2, longMin: 6, sessions: 3, shortEvery: 2, longEvery: 5 });
    expect(sessionLabel(t0)).toBe('Focus (1 of 3)');
    let r = tick(start(t0, T0), T0 + 10 * MIN);                       // focus 1 -> straight into focus 2
    expect(r.state).toMatchObject({ phase: 'focus', focusDone: 1, status: 'RUNNING' }); expect(r.events[0].next).toBe('focus');
    r = tick(r.state, T0 + 20 * MIN);                                 // focus 2 -> short break (every 2)
    expect(r.state.phase).toBe('short'); expect(remainingMs(r.state, T0 + 20 * MIN)).toBe(2 * MIN);
    r = tick(r.state, T0 + 22 * MIN);                                 // break over -> focus 3
    expect(sessionLabel(r.state)).toBe('Focus (3 of 3)');
    r = tick(r.state, T0 + 32 * MIN);                                 // focus 3 is the last one
    expect(r.state.status).toBe('COMPLETED'); expect(r.events).toHaveLength(1); expect(r.events[0].next).toBeNull();
    expect(sessionLabel(r.state)).toBe('Pomodoro (3 sessions)');
    expect(tick(r.state, T0 + 99 * MIN).events).toHaveLength(0);
    expect(r.events[0].record).toMatchObject({ type: 'focus', durationSeconds: 600 });
  });
  it('catching up after a long sleep stops at the end of the run', () => {
    const t0 = setPomodoro(initialTimer(), { ...DEFAULT_POMODORO, sessions: 2 });
    const r = tick(start(t0, T0), T0 + 600 * MIN);
    expect(r.state.status).toBe('COMPLETED'); expect(r.events.map((e) => e.record.type)).toEqual(['focus', 'short_break', 'focus']);
  });
  it('progress runs 0 → 1', () => {
    const t = start(initialTimer('countdown'), T0);
    expect(progress(t, T0 + 5 * MIN)).toBeCloseTo(0.5); expect(progress(t, T0 + 20 * MIN)).toBe(1);
  });
  it('formats clocks', () => {
    expect(formatClock(25 * MIN)).toBe('25:00'); expect(formatClock(1)).toBe('00:01'); expect(formatClock(3_725_000)).toBe('1:02:05'); expect(formatClock(-5)).toBe('00:00');
  });
  it('restores a persisted running timer and survives corrupt data', () => {
    const t = start(initialTimer(), T0);
    const restored = normalizeTimer(JSON.parse(JSON.stringify(t)));
    expect(remainingMs(restored, T0 + 5 * MIN)).toBe(20 * MIN);
    for (const bad of [null, 'x', 5, {}, { status: 'RUNNING' }, { mode: 'pomodoro', status: 'RUNNING', sessionStartedAt: 'a' }, { pomodoro: { focusMin: -1 } }, { pomodoro: { ...DEFAULT_POMODORO, sessions: 0 } }]) {
      expect(['IDLE']).toContain(normalizeTimer(bad).status);
    }
    expect(normalizeTimer({ ...t, elapsedBefore: 9e12, status: 'PAUSED', runStartedAt: null }).elapsedBefore).toBe(25 * MIN);
  });
});

describe('tasks', () => {
  const mk = () => createTask([], { title: ' Read ch. 3 ', description: 'notes', priority: 'high', dueDate: '2026-12-20' }, T0, 'a').list;
  it('creates with trimmed title and defaults', () => {
    const t = mk()[0];
    expect(t).toMatchObject({ title: 'Read ch. 3', priority: 'high', status: 'todo', dueDate: '2026-12-20', completedAt: null });
    expect(createTask([], { title: 'x' }, T0, 'b').list[0]).toMatchObject({ priority: 'medium', dueDate: null, description: '' });
  });
  it('validates input', () => {
    expect(validateTask({ title: '   ' }).title).toBeTruthy();
    expect(validateTask({ title: 'a'.repeat(121) }).title).toBeTruthy();
    expect(validateTask({ title: 'ok', dueDate: '2026-02-30' }).dueDate).toBeTruthy();
    expect(validateTask({ title: 'ok', priority: 'x' as never }).priority).toBeTruthy();
    expect(isValidDate('2028-02-29')).toBe(true); expect(isValidDate('2027-02-29')).toBe(false);
    const bad = createTask([], { title: '' }, T0, 'z'); expect(bad.list).toEqual([]); expect(bad.errors.title).toBeTruthy();
  });
  it('edits, completes, reopens and deletes', () => {
    let l = mk();
    l = updateTask(l, 'a', { title: 'Read ch. 4', priority: 'urgent', dueDate: null }).list;
    expect(l[0]).toMatchObject({ title: 'Read ch. 4', priority: 'urgent', dueDate: null, status: 'todo' });
    expect(updateTask(l, 'a', { title: '' }).list).toBe(l);
    l = completeTask(l, 'a', T0 + 5); expect(l[0]).toMatchObject({ status: 'done', completedAt: T0 + 5 });
    expect(completeTask(l, 'a', T0 + 99)[0].completedAt).toBe(T0 + 5);
    l = reopenTask(l, 'a', T0); expect(l[0]).toMatchObject({ status: 'todo', completedAt: null });
    expect(deleteTask(l, 'a')).toEqual([]); expect(deleteTask(l, 'nope')).toHaveLength(1);
  });
  it('reports progress and overdue', () => {
    let l = createTask(mk(), { title: 'b' }, T0, 'b').list;
    expect(taskProgress(l)).toEqual({ done: 0, total: 2, percent: 0 });
    l = completeTask(l, 'a', T0); expect(taskProgress(l)).toEqual({ done: 1, total: 2, percent: 50 });
    expect(taskProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
    const t = { ...mk()[0] }; expect(isOverdue(t, '2026-12-21')).toBe(true); expect(isOverdue(t, '2026-12-20')).toBe(false);
    expect(isOverdue({ ...t, status: 'done' }, '2027-01-01')).toBe(false);
  });
  it('drops corrupt stored tasks', () => {
    const good = mk()[0];
    expect(normalizeTasks([good, good, null, 5, { id: 'q' }, { id: 'r', title: '' }, { ...good, id: 'c', priority: 'zzz', dueDate: 'bad', status: 'weird' }]).map((t) => t.id)).toEqual(['a', 'c']);
    expect(normalizeTasks('nope')).toEqual([]);
    expect(normalizeTasks([{ ...good, id: 'c', priority: 'zzz', dueDate: 'bad', status: 'weird' }])[0]).toMatchObject({ priority: 'medium', dueDate: null, status: 'todo' });
  });
});

describe('stopping a focus session early', () => {
  it('Reset during a Pomodoro focus session records the time studied as an unfinished focus session', () => {
    const run = start(initialTimer(), T0);
    const r = resetRecording(run, T0 + 20 * MIN);
    expect(r.state.status).toBe('IDLE');
    expect(r.record).toMatchObject({ type: 'focus', completed: false, durationSeconds: 20 * 60, startedAt: T0, endedAt: T0 + 20 * MIN });
  });
  it('time spent paused is not counted', () => {
    const paused = pause(start(initialTimer(), T0), T0 + 10 * MIN);
    const r = resetRecording(paused, T0 + 40 * MIN);
    expect(r.record?.durationSeconds).toBe(10 * 60);
  });
  it('never records more than the session length', () => {
    const run = start(initialTimer(), T0);
    expect(resetRecording(run, T0 + 25 * MIN - 1).record!.durationSeconds).toBeLessThanOrEqual(25 * 60);
  });
  it('discards an idle timer, under one second, a break, a countdown and the stopwatch', () => {
    expect(resetRecording(initialTimer(), T0).record).toBeNull();
    expect(resetRecording(start(initialTimer(), T0), T0 + 500).record).toBeNull();
    const brk = { ...start(initialTimer(), T0), phase: 'short' as const };
    expect(resetRecording(brk, T0 + 2 * MIN).record).toBeNull();
    expect(resetRecording(start(initialTimer('countdown'), T0), T0 + 2 * MIN).record).toBeNull();
    expect(resetRecording(start(initialTimer('stopwatch'), T0), T0 + 2 * MIN).record).toBeNull();
  });
});

describe('task due time', () => {
  const base = { title: 'Submit form', dueDate: '2026-12-20' };
  it('needs a date and a valid HH:MM time', () => {
    expect(validateTask({ ...base, dueTime: '09:30' })).toEqual({});
    expect(validateTask({ title: 'x', dueTime: '09:30' }).dueTime).toMatch(/date/);
    for (const bad of ['24:00', '9:30', '12:60', 'noon']) expect(validateTask({ ...base, dueTime: bad }).dueTime).toBeDefined();
  });
  it('is stored with the task and dropped when the date is cleared', () => {
    const { list } = createTask([], { ...base, dueTime: '09:30' }, T0, 'a');
    expect(list[0].dueTime).toBe('09:30');
    expect(updateTask(list, 'a', { title: 'Submit form', dueDate: null, dueTime: '09:30' }).errors.dueTime).toBeDefined();
    expect(updateTask(list, 'a', { title: 'Submit form', dueDate: '2026-12-21', dueTime: null }).list[0].dueTime).toBeNull();
  });
  it('is overdue after the time on the due day, not before', () => {
    const t = { ...createTask([], { ...base, dueTime: '09:30' }, T0, 'a').list[0] };
    expect(isOverdue(t, '2026-12-20', '09:29')).toBe(false);
    expect(isOverdue(t, '2026-12-20', '09:31')).toBe(true);
    expect(isOverdue(t, '2026-12-21', '00:00')).toBe(true);
    expect(isOverdue({ ...t, dueTime: null }, '2026-12-20', '23:59')).toBe(false);   // date only: due until the day ends
  });
  it('is read back from storage only when valid and attached to a date', () => {
    const ok = { id: '1', title: 't', status: 'todo', dueDate: '2026-12-20', dueTime: '08:15' };
    expect(normalizeTasks([ok])[0].dueTime).toBe('08:15');
    expect(normalizeTasks([{ ...ok, dueTime: '25:00' }])[0].dueTime).toBeNull();
    expect(normalizeTasks([{ ...ok, id: '2', dueDate: null }])[0].dueTime).toBeNull();
  });
});
