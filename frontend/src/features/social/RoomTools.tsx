import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useAudio } from '../audio/AudioProvider';
import { useProductivity } from '../productivity/ProductivityProvider';
import { isValidPomodoro, MAX_COUNT, MAX_MINUTES, MIN_COUNT, MIN_MINUTES, type PomodoroSettings } from '../productivity/timerState';
import type { ConnState, RoomEvent } from './liveRoom';
import {
  applyChatEvent, applyTaskEvent, CHAT_MAX, clockOffset, completeRoomTask, createRoomTask, deleteMessage, deleteRoomTask, describeChange, explainTools, formatClock, isPhaseChange,
  getMessages, getRoomTasks, getSharedTimer, NO_ONE, PHASE_TEXT, pauseSharedTimer, PRIORITIES, remainingMs, resetSharedTimer, resumeSharedTimer, ROOM_TASK_TITLE_MAX,
  sendMessage, startSharedTimer, STATUS_TEXT, updateRoomTask, type ChatMessage, type Priority, type RoomTask, type SharedTimer, type TaskStatus,
} from './roomToolsLogic';
import { getRoom, type Room } from './socialApi';

export type EventBus = { current: Set<(e: RoomEvent) => void> };

const FIELDS: { key: keyof PomodoroSettings; label: string; min: number; max: number }[] = [
  { key: 'focusMin', label: 'Focus (min)', min: MIN_MINUTES, max: MAX_MINUTES }, { key: 'shortMin', label: 'Short break (min)', min: MIN_MINUTES, max: MAX_MINUTES },
  { key: 'longMin', label: 'Long break (min)', min: MIN_MINUTES, max: MAX_MINUTES }, { key: 'sessions', label: 'Focus sessions', min: MIN_COUNT, max: MAX_COUNT },
  { key: 'shortEvery', label: 'Short break every', min: MIN_COUNT, max: MAX_COUNT }, { key: 'longEvery', label: 'Long break every', min: MIN_COUNT, max: MAX_COUNT },
];

/** The shared timer, shared tasks and chat of one room. It listens to the room's live events and reloads everything when the connection comes back. */
export default function RoomTools({ roomId, me, conn, bus }: { roomId: string; me: string; conn: ConnState; bus: EventBus }) {
  const { timer: personal } = useProductivity();
  const { engine } = useAudio();
  const [room, setRoom] = useState<Room | null>(null);
  const [timer, setTimer] = useState<SharedTimer | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [tasks, setTasks] = useState<RoomTask[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [cfg, setCfg] = useState<Record<keyof PomodoroSettings, string>>(() => toText(personal.pomodoro));
  const prev = useRef<SharedTimer | null>(null);

  const takeTimer = useCallback((t: SharedTimer, announce: boolean) => {
    setOffset(clockOffset(t, Date.now()));
    if (announce) {
      const m = describeChange(prev.current, t); if (m) setNote(m);
      if (isPhaseChange(prev.current, t)) engine.playChime();
    }
    prev.current = t; setTimer(t);
  }, [engine]);

  const load = useCallback(() => {
    void getRoom(roomId).then(setRoom).catch(() => {});
    void getSharedTimer(roomId).then((t) => takeTimer(t, false)).catch(() => {});
    void getRoomTasks(roomId).then(setTasks).catch(() => {});
    void getMessages(roomId).then(setChat).catch(() => {});
  }, [roomId, takeTimer]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (conn === 'live') load(); }, [conn, load]);

  useEffect(() => {
    const on = (e: RoomEvent) => {
      if (e.type === 'timer.state.updated') takeTimer(e.payload as unknown as SharedTimer, true);
      else if (e.type === 'task.updated') setTasks((l) => applyTaskEvent(l, e));
      else if (e.type === 'chat.message') setChat((l) => applyChatEvent(l, e));
      else if (e.type === 'room.member.joined' || e.type === 'room.member.left') void getRoom(roomId).then(setRoom).catch(() => {});
    };
    const set = bus.current; set.add(on);
    return () => { set.delete(on); };
  }, [bus, roomId, takeTimer]);

  const running = timer?.status === 'running';
  useEffect(() => { if (!running) return; const i = window.setInterval(() => setNow(Date.now()), 250); return () => window.clearInterval(i); }, [running]);

  const act = async (f: () => Promise<SharedTimer>) => { setErr(''); try { takeTimer(await f(), true); } catch (e) { setErr(explainTools(e)); } };
  const parsed: Partial<PomodoroSettings> = Object.fromEntries(FIELDS.map((f) => [f.key, Number(cfg[f.key])]));
  const cfgOk = isValidPomodoro(parsed);
  const members = room?.members ?? [];
  const host = !!room?.host;

  return (
    <section className="room-tools" aria-label="Room tools">
      <div className="rt-card" aria-label="Shared timer">
        <h3>Shared timer</h3>
        {timer && (
          <>
            <p className="rt-clock" role="timer" aria-live="off">{timer.status === 'completed' ? 'Done' : formatClock(remainingMs(timer, offset, now))}</p>
            <p className="muted small">
              {timer.status === 'idle' ? 'Not started' : timer.status === 'completed' ? 'All sessions finished' : `${PHASE_TEXT[timer.phase]} · ${timer.status === 'paused' ? 'paused' : 'running'} · ${timer.focusDone}/${timer.config.sessions} focus sessions done`}
              {timer.controlledBy && timer.status !== 'idle' ? ` · last changed by ${timer.controlledBy.displayName}` : ''}
            </p>
            {(timer.status === 'idle' || timer.status === 'completed') && (
              <>
                <div className="rt-grid">
                  {FIELDS.map((f) => (
                    <label key={f.key}>{f.label}
                      <input type="number" inputMode="numeric" min={f.min} max={f.max} value={cfg[f.key]} onChange={(e) => setCfg({ ...cfg, [f.key]: e.target.value })} />
                    </label>
                  ))}
                </div>
                <button className="btn btn-primary" disabled={!cfgOk} onClick={() => void act(() => startSharedTimer(roomId, parsed as PomodoroSettings))}>Start for everyone</button>
                {!cfgOk && <p className="muted small" role="alert">Minutes must be 1 to {MAX_MINUTES} and counts 1 to {MAX_COUNT}.</p>}
              </>
            )}
            {timer.status === 'running' && <button className="btn btn-secondary" onClick={() => void act(() => pauseSharedTimer(roomId))}>Pause</button>}
            {timer.status === 'paused' && <button className="btn btn-primary" onClick={() => void act(() => resumeSharedTimer(roomId))}>Resume</button>}
            {(timer.status === 'running' || timer.status === 'paused') && <button className="btn btn-secondary" onClick={() => void act(() => resetSharedTimer(roomId))}>Reset</button>}
            <p className="muted small">Any member can control this timer. Focus time while you are in the room is saved to your study history.</p>
          </>
        )}
        <p className="rt-note" role="status">{note}</p>
        {err && <p role="alert" className="rt-err">{err}</p>}
      </div>

      <TaskPanel roomId={roomId} me={me} host={host} members={members.map((m) => m.person)} tasks={tasks} setTasks={setTasks} />
      <ChatPanel roomId={roomId} me={me} host={host} chat={chat} setChat={setChat} />
    </section>
  );
}

const toText = (p: PomodoroSettings) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, String(v)])) as Record<keyof PomodoroSettings, string>;

type Person = NonNullable<RoomTask['createdBy']>;

function TaskPanel({ roomId, me, host, members, tasks, setTasks }: { roomId: string; me: string; host: boolean; members: Person[]; tasks: RoomTask[]; setTasks: (f: (l: RoomTask[]) => RoomTask[]) => void }) {
  const [title, setTitle] = useState(''), [priority, setPriority] = useState<Priority>('medium'), [who, setWho] = useState(''), [err, setErr] = useState('');
  const put = (t: RoomTask) => setTasks((l) => (l.some((x) => x.id === t.id) ? l.map((x) => (x.id === t.id ? t : x)) : [...l, t]));
  const run = async (f: () => Promise<void>) => { setErr(''); try { await f(); } catch (e) { setErr(explainTools(e)); } };
  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim(); if (!t) return;
    void run(async () => { put(await createRoomTask(roomId, { title: t, priority, ...(who ? { assignedTo: who } : {}) })); setTitle(''); });
  };
  return (
    <div className="rt-card" aria-label="Room tasks">
      <h3>Room tasks</h3>
      <form className="inline-form" onSubmit={add}>
        <label>New task <input value={title} maxLength={ROOM_TASK_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>Priority <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>{PRIORITIES.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</select></label>
        <label>Assign to <select value={who} onChange={(e) => setWho(e.target.value)}><option value="">No one</option>{members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}</select></label>
        <button className="btn btn-primary" type="submit" disabled={!title.trim()}>Add task</button>
      </form>
      {tasks.length === 0 ? <p className="muted small">No tasks yet.</p> : (
        <ul className="plain-list">
          {tasks.map((t) => (
            <li key={t.id} className={t.status === 'done' ? 'rt-done' : ''}>
              <span><b>{t.title}</b> · {t.priority} · {t.createdBy ? `by ${t.createdBy.displayName}` : ''}</span>
              <label>Status <select aria-label={`Status of ${t.title}`} value={t.status} onChange={(e) => void run(async () => put(await updateRoomTask(roomId, t.id, { status: e.target.value as TaskStatus })))}>
                {(Object.keys(STATUS_TEXT) as TaskStatus[]).map((s) => <option key={s} value={s}>{STATUS_TEXT[s]}</option>)}</select></label>
              <label>Assigned <select aria-label={`Assignee of ${t.title}`} value={t.assignedTo?.id ?? ''} onChange={(e) => void run(async () => put(await updateRoomTask(roomId, t.id, { assignedTo: e.target.value || NO_ONE })))}>
                <option value="">No one</option>{members.map((m) => <option key={m.id} value={m.id}>{m.displayName}</option>)}</select></label>
              {t.status !== 'done' && <button className="btn btn-secondary" onClick={() => void run(async () => put(await completeRoomTask(roomId, t.id)))}>Complete</button>}
              {(host || t.createdBy?.id === me) && <button className="btn btn-secondary" onClick={() => void run(async () => { await deleteRoomTask(roomId, t.id); setTasks((l) => l.filter((x) => x.id !== t.id)); })}>Delete</button>}
            </li>
          ))}
        </ul>
      )}
      {err && <p role="alert" className="rt-err">{err}</p>}
    </div>
  );
}

function ChatPanel({ roomId, me, host, chat, setChat }: { roomId: string; me: string; host: boolean; chat: ChatMessage[]; setChat: (f: (l: ChatMessage[]) => ChatMessage[]) => void }) {
  const [text, setText] = useState(''), [err, setErr] = useState('');
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }); }, [chat.length]);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    const m = text.trim(); if (!m) return;
    setErr('');
    try { const saved = await sendMessage(roomId, m); setChat((l) => (l.some((x) => x.id === saved.id) ? l : [...l, saved])); setText(''); } catch (x) { setErr(explainTools(x)); }
  };
  const remove = async (id: string) => { setErr(''); try { await deleteMessage(roomId, id); setChat((l) => l.filter((m) => m.id !== id)); } catch (x) { setErr(explainTools(x)); } };
  return (
    <div className="rt-card" aria-label="Room chat">
      <h3>Chat</h3>
      <ul className="rt-chat" aria-live="polite">
        {chat.map((m) => (
          <li key={m.id}>
            <b>{m.sender?.displayName ?? 'Someone who left'}</b> <span className="muted small">{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            <span className="rt-msg">{m.message}</span>
            {(host || m.sender?.id === me) && <button className="btn btn-secondary" aria-label={`Delete message: ${m.message.slice(0, 30)}`} onClick={() => void remove(m.id)}>Delete</button>}
          </li>
        ))}
        <li ref={end} aria-hidden="true" />
      </ul>
      <form className="inline-form" onSubmit={(e) => void send(e)}>
        <label>Message <input value={text} maxLength={CHAT_MAX} onChange={(e) => setText(e.target.value)} /></label>
        <button className="btn btn-primary" type="submit" disabled={!text.trim()}>Send</button>
      </form>
      {err && <p role="alert" className="rt-err">{err}</p>}
    </div>
  );
}
