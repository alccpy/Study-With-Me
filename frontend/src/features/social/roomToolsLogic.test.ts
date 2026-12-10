import { describe, expect, it } from 'vitest';
import type { RoomEvent } from './liveRoom';
import { applyChatEvent, isPhaseChange, applyTaskEvent, clockOffset, describeChange, formatClock, remainingMs, type ChatMessage, type RoomTask, type SharedTimer } from './roomToolsLogic';
import { DEFAULT_POMODORO } from '../productivity/timerState';

const person = { id: 'u1', username: 'ann', displayName: 'Ann', avatarId: null, level: 1, studyStreak: 0 };
const timer = (o: Partial<SharedTimer> = {}): SharedTimer => ({ config: DEFAULT_POMODORO, phase: 'focus', status: 'idle', focusDone: 0, durationMs: 1_500_000, elapsedBeforeMs: 0, runStartedAt: null, serverNow: '2026-12-10T09:00:00Z', controlledBy: null, ...o });
const ev = (type: string, payload: Record<string, unknown>): RoomEvent => ({ id: 'e', type, roomId: 'r', senderId: 'u1', timestamp: '', payload });
const task = (id: string, title = 't'): RoomTask => ({ id, roomId: 'r', title, description: null, priority: 'medium', status: 'todo', createdBy: person, assignedTo: null, createdAt: '', completedAt: null });
const msg = (id: string, message = 'hi'): ChatMessage => ({ id, roomId: 'r', sender: person, message, createdAt: '' });

describe('shared timer maths', () => {
  const start = Date.parse('2026-12-10T09:00:00Z');
  it('counts on the server clock, whatever this device thinks', () => {
    const t = timer({ status: 'running', runStartedAt: '2026-12-10T09:00:00Z', serverNow: '2026-12-10T09:05:00Z' });
    const offset = clockOffset(t, 1_000);            // this device is hours off; only the offset matters
    expect(remainingMs(t, offset, 1_000)).toBe(1_500_000 - 300_000);
    expect(remainingMs(t, offset, 61_000)).toBe(1_500_000 - 360_000);
  });
  it('holds still while paused, idle or finished', () => {
    expect(remainingMs(timer({ status: 'paused', elapsedBeforeMs: 600_000 }), 0, start + 1e9)).toBe(900_000);
    expect(remainingMs(timer(), 0, start)).toBe(1_500_000);
    expect(remainingMs(timer({ status: 'completed' }), 0, start)).toBe(0);
  });
  it('never goes below zero', () => expect(remainingMs(timer({ status: 'running', runStartedAt: '2026-12-10T08:00:00Z' }), 0, start)).toBe(0));
  it('formats minutes and seconds, rounding up', () => { expect(formatClock(1_500_000)).toBe('25:00'); expect(formatClock(59_001)).toBe('1:00'); expect(formatClock(0)).toBe('0:00'); });
});

describe('describeChange', () => {
  it('stays quiet when nothing changed', () => expect(describeChange(timer(), timer())).toBeNull());
  it('stays quiet on the first load', () => expect(describeChange(null, timer({ status: 'running' }))).toBeNull());
  it('says what happened', () => {
    const by = { controlledBy: person };
    expect(describeChange(timer(), timer({ status: 'running', ...by }))).toBe('Ann started the timer: focus.');
    expect(describeChange(timer({ status: 'running' }), timer({ status: 'paused', ...by }))).toBe('Ann paused the timer.');
    expect(describeChange(timer({ status: 'paused' }), timer({ status: 'running', ...by }))).toBe('Ann resumed the timer.');
    expect(describeChange(timer({ status: 'running' }), timer({ status: 'idle', ...by }))).toBe('Ann reset the timer.');
    expect(describeChange(timer({ status: 'running' }), timer({ status: 'running', phase: 'short', focusDone: 1 }))).toBe('Short break time.');
    expect(describeChange(timer({ status: 'running' }), timer({ status: 'completed' }))).toMatch(/finished/);
  });
});

describe('task events', () => {
  it('adds, replaces and removes', () => {
    let l = applyTaskEvent([], ev('task.updated', { action: 'created', task: task('a') }));
    l = applyTaskEvent(l, ev('task.updated', { action: 'created', task: task('b') }));
    l = applyTaskEvent(l, ev('task.updated', { action: 'updated', task: task('a', 'renamed') }));
    expect(l.map((t) => t.title)).toEqual(['renamed', 't']);
    l = applyTaskEvent(l, ev('task.updated', { action: 'deleted', task: task('a') }));
    expect(l.map((t) => t.id)).toEqual(['b']);
  });
  it('does not duplicate when the event arrives after the REST reply', () => {
    const l = applyTaskEvent([task('a')], ev('task.updated', { action: 'created', task: task('a') }));
    expect(l).toHaveLength(1);
  });
  it('ignores other and malformed events', () => {
    expect(applyTaskEvent([task('a')], ev('chat.message', {}))).toHaveLength(1);
    expect(applyTaskEvent([task('a')], ev('task.updated', { action: 'created' }))).toHaveLength(1);
  });
});

describe('chat events', () => {
  it('appends in order, once', () => {
    let l = applyChatEvent([], ev('chat.message', { action: 'created', message: msg('1') }));
    l = applyChatEvent(l, ev('chat.message', { action: 'created', message: msg('2') }));
    l = applyChatEvent(l, ev('chat.message', { action: 'created', message: msg('2') }));
    expect(l.map((m) => m.id)).toEqual(['1', '2']);
  });
  it('removes deleted messages', () => expect(applyChatEvent([msg('1'), msg('2')], ev('chat.message', { action: 'deleted', id: '1' })).map((m) => m.id)).toEqual(['2']));
  it('keeps the newest 200', () => {
    const l = Array.from({ length: 200 }, (_, i) => msg(String(i)));
    const n = applyChatEvent(l, ev('chat.message', { action: 'created', message: msg('new') }));
    expect(n).toHaveLength(200); expect(n[0].id).toBe('1'); expect(n[199].id).toBe('new');
  });
});

describe('isPhaseChange (chime)', () => {
  it('chimes when a phase ends or the run finishes', () => {
    expect(isPhaseChange(timer({ status: 'running' }), timer({ status: 'running', phase: 'short', focusDone: 1 }))).toBe(true);
    expect(isPhaseChange(timer({ status: 'running' }), timer({ status: 'completed' }))).toBe(true);
  });
  it('stays silent for start, pause, resume, reset and the first load', () => {
    expect(isPhaseChange(timer(), timer({ status: 'running' }))).toBe(false);
    expect(isPhaseChange(timer({ status: 'running' }), timer({ status: 'paused' }))).toBe(false);
    expect(isPhaseChange(timer({ status: 'paused' }), timer({ status: 'running' }))).toBe(false);
    expect(isPhaseChange(timer({ status: 'running' }), timer({ status: 'idle' }))).toBe(false);
    expect(isPhaseChange(null, timer({ status: 'running' }))).toBe(false);
  });
});
