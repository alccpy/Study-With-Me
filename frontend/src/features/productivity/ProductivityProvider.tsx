import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAudio } from '../audio/AudioProvider';
import {
  end, normalizeTimer, pause, reset, setCountdown, setMode, setPomodoro, start, tick,
  type Mode, type PomodoroSettings, type SessionRecord, type TickEvent, type TimerState,
} from './timerState';
import {
  completeTask, createTask, deleteTask, normalizeTasks, setStatus, updateTask, type Task, type TaskErrors, type TaskInput, type TaskStatus,
} from './tasksState';

const TIMER_KEY = 'sh-timer-v1', HISTORY_KEY = 'sh-history-v1', TASKS_KEY = 'sh-tasks-v1';
const HISTORY_MAX = 500;

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `t${Date.now()}${Math.random().toString(36).slice(2)}`);

function normalizeHistory(raw: unknown): SessionRecord[] {
  if (!Array.isArray(raw)) return [];
  const types = ['focus', 'short_break', 'long_break', 'countdown', 'stopwatch'];
  return raw.filter((r): r is SessionRecord => !!r && typeof r === 'object' && typeof r.id === 'string' && types.includes(r.type)
    && Number.isFinite(r.startedAt) && Number.isFinite(r.endedAt) && Number.isFinite(r.durationSeconds)).slice(-HISTORY_MAX);
}

export function noticeFor(e: TickEvent): string {
  switch (e.record.type) {
    case 'focus': return e.next === null ? 'All focus sessions complete. Well done!' : e.next === 'focus' ? 'Focus session complete. Next session starts now.' : e.next === 'long' ? 'Focus session complete. Time for a long break.' : 'Focus session complete. Time for a short break.';
    case 'short_break': case 'long_break': return 'Break is over. Back to focus.';
    case 'countdown': return 'Countdown finished.';
    default: return 'Session recorded.';
  }
}

interface Value {
  timer: TimerState; now: number; history: SessionRecord[]; tasks: Task[]; notice: string | null;
  dismissNotice: () => void;
  start: () => void; pause: () => void; reset: () => void; end: () => void;
  setMode: (m: Mode) => void; setPomodoro: (p: PomodoroSettings) => void; setCountdown: (min: number) => void;
  addTask: (i: TaskInput) => TaskErrors; editTask: (id: string, i: TaskInput) => TaskErrors;
  removeTask: (id: string) => void; changeStatus: (id: string, s: TaskStatus) => void; finishTask: (id: string) => void;
}
const Ctx = createContext<Value | null>(null);

export function ProductivityProvider({ children }: { children: ReactNode }) {
  const { engine } = useAudio();
  const [timer, setTimer] = useState<TimerState>(() => normalizeTimer(read(TIMER_KEY)));
  const [history, setHistory] = useState<SessionRecord[]>(() => normalizeHistory(read(HISTORY_KEY)));
  const [tasks, setTasks] = useState<Task[]>(() => normalizeTasks(read(TASKS_KEY)));
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timerRef = useRef(timer), historyRef = useRef(history);

  const addRecords = useCallback((recs: SessionRecord[]) => {
    if (!recs.length) return;
    const have = new Set(historyRef.current.map((r) => r.id));
    const fresh = recs.filter((r) => !have.has(r.id));
    if (!fresh.length) return;
    historyRef.current = [...historyRef.current, ...fresh].slice(-HISTORY_MAX);
    setHistory(historyRef.current); write(HISTORY_KEY, historyRef.current);
  }, []);
  const commit = useCallback((next: TimerState, events: TickEvent[] = [], extra: SessionRecord[] = []) => {
    timerRef.current = next; setTimer(next); write(TIMER_KEY, next);
    addRecords([...events.map((e) => e.record), ...extra]);
    if (events.length) { setNotice(noticeFor(events[events.length - 1])); engine.playChime(); }
  }, [addRecords, engine]);
  const advance = useCallback(() => {
    const t = Date.now(); setNow(t);
    const r = tick(timerRef.current, t);
    if (r.state !== timerRef.current) commit(r.state, r.events);
  }, [commit]);

  // Catch up once on load (the tab may have been closed mid-session), then keep ticking while running.
  useEffect(() => { advance(); }, [advance]);
  useEffect(() => {
    if (timer.status !== 'RUNNING') return;
    const id = window.setInterval(advance, 250);
    const onVisible = () => { if (document.visibilityState === 'visible') advance(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [timer.status, advance]);

  const saveTasks = useCallback((l: Task[]) => { setTasks(l); write(TASKS_KEY, l); }, []);
  const tasksRef = useRef(tasks); tasksRef.current = tasks;

  const value = useMemo<Value>(() => ({
    timer, now, history, tasks, notice,
    dismissNotice: () => setNotice(null),
    start: () => { void engine.unlock(); const t = Date.now(); setNow(t); commit(start(timerRef.current, t)); },
    pause: () => { const t = Date.now(); setNow(t); commit(pause(timerRef.current, t)); },
    reset: () => { setNow(Date.now()); commit(reset(timerRef.current)); },
    end: () => { const t = Date.now(); setNow(t); const r = end(timerRef.current, t); commit(r.state, [], r.record ? [r.record] : []); },
    setMode: (m) => commit(setMode(timerRef.current, m)),
    setPomodoro: (p) => commit(setPomodoro(timerRef.current, p)),
    setCountdown: (min) => commit(setCountdown(timerRef.current, min)),
    addTask: (i) => { const r = createTask(tasksRef.current, i, Date.now(), newId()); if (!Object.keys(r.errors).length) saveTasks(r.list); return r.errors; },
    editTask: (id, i) => { const r = updateTask(tasksRef.current, id, i); if (!Object.keys(r.errors).length) saveTasks(r.list); return r.errors; },
    removeTask: (id) => saveTasks(deleteTask(tasksRef.current, id)),
    changeStatus: (id, s) => saveTasks(setStatus(tasksRef.current, id, s, Date.now())),
    finishTask: (id) => saveTasks(completeTask(tasksRef.current, id, Date.now())),
  }), [timer, now, history, tasks, notice, commit, engine, saveTasks]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProductivity() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useProductivity must be used inside ProductivityProvider');
  return c;
}
