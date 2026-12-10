import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAudio } from '../audio/AudioProvider';
import { useAuth } from '../../app/AuthContext';
import { ApiError } from '../../services/http';
import {
  completeTaskRemote, createTaskRemote, deleteTaskRemote, fetchSessions, fetchSettings, fetchTasks, patchSettings, patchTaskRemote, pomodoroFromSettings, postSession, settingsFromPomodoro,
} from '../../services/dataApi';
import { LEGACY, scoped } from '../../services/legacyImport';
import { newUuid } from '../../services/uuid';
import {
  end, normalizeTimer, pause, resetRecording, setCountdown, setMode, setPomodoro, start, tick,
  type Mode, type PomodoroSettings, type SessionRecord, type TickEvent, type TimerState,
} from './timerState';
import {
  completeTask, createTask, deleteTask, normalizeTasks, setStatus, updateTask, type Task, type TaskErrors, type TaskInput, type TaskStatus,
} from './tasksState';

const PENDING_KEY = 'sh-pending-sessions-v1';   // finished sessions not yet saved to the server
const HISTORY_MAX = 500;

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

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

/** Everything is kept per account. Remounting on a user change gives each account its own timer, tasks and history. */
export function ProductivityProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return <Inner key={session?.id ?? 'anon'} uid={session?.id ?? 'anon'} signedIn={!!session}>{children}</Inner>;
}

const isPermanent = (e: unknown) => e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429;

function Inner({ children, uid, signedIn }: { children: ReactNode; uid: string; signedIn: boolean }) {
  const { engine } = useAudio();
  const TIMER_KEY = scoped(LEGACY.timer, uid), HISTORY_KEY = scoped(LEGACY.history, uid), TASKS_KEY = scoped(LEGACY.tasks, uid), QUEUE_KEY = scoped(PENDING_KEY, uid);
  const [timer, setTimer] = useState<TimerState>(() => normalizeTimer(read(TIMER_KEY)));
  const [history, setHistory] = useState<SessionRecord[]>(() => normalizeHistory(read(HISTORY_KEY)));
  const [tasks, setTasks] = useState<Task[]>(() => normalizeTasks(read(TASKS_KEY)));
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timerRef = useRef(timer), historyRef = useRef(history);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const addRecords = useCallback((recs: SessionRecord[]) => {
    if (!recs.length) return;
    const have = new Set(historyRef.current.map((r) => r.id));
    const fresh = recs.filter((r) => !have.has(r.id));
    if (!fresh.length) return;
    historyRef.current = [...historyRef.current, ...fresh].slice(-HISTORY_MAX);
    setHistory(historyRef.current); write(HISTORY_KEY, historyRef.current);
    if (signedIn) { write(QUEUE_KEY, [...normalizeHistory(read(QUEUE_KEY)), ...fresh]); void flushRef.current(); }
  }, [HISTORY_KEY, QUEUE_KEY, signedIn]);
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

  const saveTasks = useCallback((l: Task[]) => { setTasks(l); write(TASKS_KEY, l); }, [TASKS_KEY]);
  const tasksRef = useRef(tasks); tasksRef.current = tasks;

  // ---- saving to the server ----
  // Finished sessions are queued in the browser and uploaded one by one; the server ignores a repeat, so retrying is always safe.
  const flushing = useRef(false), retryTimer = useRef<number | null>(null);
  const flush = useCallback(async () => {
    if (!signedIn || flushing.current) return;
    flushing.current = true;
    try {
      for (;;) {
        const queue = normalizeHistory(read(QUEUE_KEY));
        if (!queue.length) break;
        try { await postSession(queue[0]); }
        catch (e) {
          if (!isPermanent(e)) { if (retryTimer.current == null) retryTimer.current = window.setTimeout(() => { retryTimer.current = null; void flushRef.current(); }, 30000); return; }
          // The server will never accept this record (for example an impossible duration), so it is dropped rather than blocking the queue.
        }
        write(QUEUE_KEY, normalizeHistory(read(QUEUE_KEY)).filter((r) => r.id !== queue[0].id));
      }
    } finally { flushing.current = false; }
  }, [QUEUE_KEY, signedIn]);
  flushRef.current = flush;

  // Task changes run one after another so a create always reaches the server before the edits that follow it.
  const chain = useRef<Promise<void>>(Promise.resolve());
  const resync = useCallback(async () => {
    try { const list = await fetchTasks(); saveTasks(list); } catch { /* offline: keep what is shown */ }
  }, [saveTasks]);
  const remote = useCallback((fn: () => Promise<unknown>) => {
    if (!signedIn) return;
    chain.current = chain.current.then(fn).then(() => undefined, (e) => {
      if (e instanceof ApiError && e.status === 404) return resync();      // already gone on the server
      setNotice(e instanceof ApiError && e.isNetwork ? 'You seem to be offline, so that change was not saved.' : 'That change could not be saved to your account.');
      return resync();
    });
  }, [signedIn, resync]);

  // Load the account's data. The browser copy shows instantly; the server copy replaces it as soon as it arrives.
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    void flush();
    Promise.all([fetchTasks(), fetchSessions(), fetchSettings()]).then(([srvTasks, srvSessions, srvSettings]) => {
      if (cancelled) return;
      saveTasks(srvTasks);
      const have = new Set(srvSessions.map((r) => r.id));
      const unsent = normalizeHistory(read(QUEUE_KEY)).filter((r) => !have.has(r.id));
      historyRef.current = [...srvSessions, ...unsent].sort((a, b) => a.endedAt - b.endedAt).slice(-HISTORY_MAX);
      setHistory(historyRef.current); write(HISTORY_KEY, historyRef.current);
      const next = setPomodoro(timerRef.current, pomodoroFromSettings(srvSettings));   // ignored while a session is in progress
      if (next !== timerRef.current) commit(next);
    }).catch(() => { /* offline: keep the browser copy */ });
    const online = () => { void flushRef.current(); };
    window.addEventListener('online', online);
    return () => { cancelled = true; window.removeEventListener('online', online); if (retryTimer.current != null) { window.clearTimeout(retryTimer.current); retryTimer.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  const value = useMemo<Value>(() => ({
    timer, now, history, tasks, notice,
    dismissNotice: () => setNotice(null),
    start: () => { void engine.unlock(); const t = Date.now(); setNow(t); commit(start(timerRef.current, t)); },
    pause: () => { const t = Date.now(); setNow(t); commit(pause(timerRef.current, t)); },
    reset: () => { const t = Date.now(); setNow(t); const r = resetRecording(timerRef.current, t); commit(r.state, [], r.record ? [r.record] : []); },
    end: () => { const t = Date.now(); setNow(t); const r = end(timerRef.current, t); commit(r.state, [], r.record ? [r.record] : []); },
    setMode: (m) => commit(setMode(timerRef.current, m)),
    setPomodoro: (p) => {
      const prev = timerRef.current, next = setPomodoro(prev, p);
      commit(next);
      if (next !== prev) remote(() => patchSettings(settingsFromPomodoro(p)));
    },
    setCountdown: (min) => commit(setCountdown(timerRef.current, min)),
    addTask: (i) => {
      const id = newUuid(), r = createTask(tasksRef.current, i, Date.now(), id);
      if (!Object.keys(r.errors).length) {
        saveTasks(r.list);
        remote(() => createTaskRemote({ id, title: i.title.trim(), description: (i.description ?? '').trim(), priority: i.priority, dueDate: i.dueDate || null, dueTime: i.dueDate && i.dueTime ? i.dueTime : null }));
      }
      return r.errors;
    },
    editTask: (id, i) => {
      const r = updateTask(tasksRef.current, id, i);
      if (!Object.keys(r.errors).length) {
        saveTasks(r.list);
        remote(() => patchTaskRemote(id, { title: i.title.trim(), description: (i.description ?? '').trim(), priority: i.priority, dueDate: i.dueDate || null, dueTime: i.dueDate && i.dueTime ? i.dueTime : null }));
      }
      return r.errors;
    },
    removeTask: (id) => { saveTasks(deleteTask(tasksRef.current, id)); remote(() => deleteTaskRemote(id)); },
    changeStatus: (id, st) => { saveTasks(setStatus(tasksRef.current, id, st, Date.now())); remote(() => patchTaskRemote(id, { status: st })); },
    finishTask: (id) => { saveTasks(completeTask(tasksRef.current, id, Date.now())); remote(() => completeTaskRemote(id)); },
  }), [timer, now, history, tasks, notice, commit, engine, saveTasks, remote]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProductivity() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useProductivity must be used inside ProductivityProvider');
  return c;
}
