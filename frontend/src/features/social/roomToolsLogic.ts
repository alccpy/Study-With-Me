import { api } from '../../services/http';
import type { PomodoroSettings } from '../productivity/timerState';
import type { RoomEvent } from './liveRoom';
import type { Person } from './socialApi';

export type Phase = 'focus' | 'short' | 'long';
export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';
export interface SharedTimer {
  config: PomodoroSettings; phase: Phase; status: TimerStatus; focusDone: number;
  durationMs: number; elapsedBeforeMs: number; runStartedAt: string | null; serverNow: string; controlledBy: Person | null;
}
export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export interface RoomTask { id: string; roomId: string; title: string; description: string | null; priority: Priority; status: TaskStatus; createdBy: Person | null; assignedTo: Person | null; createdAt: string; completedAt: string | null }
export interface ChatMessage { id: string; roomId: string; sender: Person | null; message: string; createdAt: string }

export const CHAT_MAX = 500, ROOM_TASK_TITLE_MAX = 120, CHAT_KEEP = 200;
export const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'urgent'];
export const STATUS_TEXT: Record<TaskStatus, string> = { todo: 'To do', in_progress: 'In progress', done: 'Done' };
export const PHASE_TEXT: Record<Phase, string> = { focus: 'Focus', short: 'Short break', long: 'Long break' };

const base = (id: string) => `/rooms/${id}`;
export const getSharedTimer = (id: string) => api<SharedTimer>(`${base(id)}/timer`);
export const startSharedTimer = (id: string, c: PomodoroSettings) => api<SharedTimer>(`${base(id)}/timer/start`, { method: 'POST', body: c });
export const pauseSharedTimer = (id: string) => api<SharedTimer>(`${base(id)}/timer/pause`, { method: 'POST' });
export const resumeSharedTimer = (id: string) => api<SharedTimer>(`${base(id)}/timer/resume`, { method: 'POST' });
export const resetSharedTimer = (id: string) => api<SharedTimer>(`${base(id)}/timer/reset`, { method: 'POST' });

export const getRoomTasks = (id: string) => api<RoomTask[]>(`${base(id)}/tasks`);
export const createRoomTask = (id: string, b: { title: string; priority?: Priority; assignedTo?: string }) => api<RoomTask>(`${base(id)}/tasks`, { method: 'POST', body: b });
export const updateRoomTask = (id: string, taskId: string, b: { title?: string; priority?: Priority; status?: TaskStatus; assignedTo?: string }) => api<RoomTask>(`${base(id)}/tasks/${taskId}`, { method: 'PATCH', body: b });
export const completeRoomTask = (id: string, taskId: string) => api<RoomTask>(`${base(id)}/tasks/${taskId}/complete`, { method: 'POST' });
export const deleteRoomTask = (id: string, taskId: string) => api(`${base(id)}/tasks/${taskId}`, { method: 'DELETE' });

export const getMessages = (id: string) => api<ChatMessage[]>(`${base(id)}/messages`);
export const sendMessage = (id: string, message: string) => api<ChatMessage>(`${base(id)}/messages`, { method: 'POST', body: { message } });
export const deleteMessage = (id: string, messageId: string) => api(`${base(id)}/messages/${messageId}`, { method: 'DELETE' });

/** The nil id tells the server to clear an assignment. */
export const NO_ONE = '00000000-0000-0000-0000-000000000000';

/** Server time minus this device's time: the timer is counted on the server's clock, so a wrong device clock changes nothing. */
export const clockOffset = (t: Pick<SharedTimer, 'serverNow'>, localNow: number) => Date.parse(t.serverNow) - localNow;

/** Milliseconds left in the current phase. */
export function remainingMs(t: SharedTimer, offset: number, localNow: number): number {
  let elapsed = t.elapsedBeforeMs;
  if (t.status === 'running' && t.runStartedAt) elapsed += Math.max(0, localNow + offset - Date.parse(t.runStartedAt));
  if (t.status === 'completed') return 0;
  return Math.max(0, t.durationMs - elapsed);
}

export function formatClock(ms: number): string {
  const s = Math.ceil(ms / 1000), m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/** A short line saying what just changed, or null when nothing a person would notice did. */
export function describeChange(prev: SharedTimer | null, next: SharedTimer): string | null {
  if (!prev || (prev.status === next.status && prev.phase === next.phase && prev.focusDone === next.focusDone)) return null;
  const who = next.controlledBy?.displayName ?? 'Someone';
  if (next.status === 'completed') return 'The timer finished. Well done, everyone.';
  if (next.status === 'idle') return `${who} reset the timer.`;
  if (next.status === 'paused') return `${who} paused the timer.`;
  if (prev.status === 'paused' && next.status === 'running') return `${who} resumed the timer.`;
  if (prev.status !== 'running' && next.status === 'running') return `${who} started the timer: ${PHASE_TEXT[next.phase].toLowerCase()}.`;
  return `${PHASE_TEXT[next.phase]} time.`;
}

/** True when a running timer moved on by itself to the next phase or finished: the moment for a chime (not for pause, resume, start or reset). */
export const isPhaseChange = (prev: SharedTimer | null, next: SharedTimer) =>
  !!prev && prev.status === 'running' && ((next.status === 'running' && (next.phase !== prev.phase || next.focusDone !== prev.focusDone)) || next.status === 'completed');

/** Applies one event to the room's task list. Pure. */
export function applyTaskEvent(list: readonly RoomTask[], e: RoomEvent): RoomTask[] {
  if (e.type !== 'task.updated') return [...list];
  const action = e.payload.action, t = e.payload.task as RoomTask | undefined;
  if (!t || typeof t.id !== 'string') return [...list];
  const without = list.filter((x) => x.id !== t.id);
  if (action === 'deleted') return without;
  if (action === 'created' || action === 'updated') {
    const i = list.findIndex((x) => x.id === t.id);
    if (i >= 0) { const copy = [...list]; copy[i] = t; return copy; }
    return [...list, t];
  }
  return [...list];
}

/** Applies one event to the chat, keeping the newest 200 like the server does. Pure. */
export function applyChatEvent(list: readonly ChatMessage[], e: RoomEvent): ChatMessage[] {
  if (e.type !== 'chat.message') return [...list];
  if (e.payload.action === 'deleted') return list.filter((m) => m.id !== e.payload.id);
  const m = e.payload.message as ChatMessage | undefined;
  if (e.payload.action !== 'created' || !m || typeof m.id !== 'string' || list.some((x) => x.id === m.id)) return [...list];
  return [...list, m].slice(-CHAT_KEEP);
}

export function explainTools(e: unknown): string {
  const x = e as { status?: number; code?: string; message?: string };
  switch (x.code) {
    case 'TIMER_ACTIVE': return 'The timer is already running. Reset it first to start a new one.';
    case 'NOT_RUNNING': return 'The timer is not running.';
    case 'NOT_PAUSED': return 'The timer is not paused.';
    case 'TASK_LIMIT': return x.message ?? 'This room has reached its task limit.';
  }
  if (x.status === 429) return 'You are sending messages too fast. Wait a moment.';
  if (x.status === 403) return x.message ?? 'You are not allowed to do that.';
  if (x.status === 404) return 'That is no longer in the room.';
  if (x.status === 400) return x.message ?? 'Please check what you entered.';
  return 'Something went wrong. Check your connection and try again.';
}
