import type { SessionRecord } from '../features/productivity/timerState';
import type { Priority, Task, TaskStatus } from '../features/productivity/tasksState';
import type { Attempt } from '../features/typing/typingHistory';
import type { Language } from '../features/typing/passages';
import type { TypingMode } from '../features/typing/typingText';
import type { Difficulty } from '../features/typing/passages';
import type { PomodoroSettings } from '../features/productivity/timerState';
import { api } from './http';
import { notifyProgress } from '../features/rewards/rewardsApi';

/** Runs a save and, once it succeeds, tells the rewards display that something may have been earned. */
const saved = async <T,>(p: Promise<T>): Promise<T> => { const r = await p; notifyProgress(); return r; };

// ---- tasks ----
interface TaskDto { id: string; title: string; description: string; priority: Priority; status: TaskStatus; dueDate: string | null; dueTime: string | null; createdAt: string; completedAt: string | null }
export const taskFromDto = (d: TaskDto): Task => ({
  id: d.id, title: d.title, description: d.description, priority: d.priority, status: d.status, dueDate: d.dueDate, dueTime: d.dueTime,
  createdAt: Date.parse(d.createdAt), completedAt: d.completedAt ? Date.parse(d.completedAt) : null,
});
export interface TaskWrite { id?: string; title?: string; description?: string; priority?: Priority; status?: TaskStatus; dueDate?: string | null; dueTime?: string | null }
const body = (t: TaskWrite) => ({ ...t, dueDate: t.dueDate === undefined ? undefined : t.dueDate ?? '', dueTime: t.dueTime === undefined ? undefined : t.dueTime ?? '' });

export const fetchTasks = async (): Promise<Task[]> => (await api<TaskDto[]>('/tasks')).map(taskFromDto).sort((a, b) => a.createdAt - b.createdAt);
export const createTaskRemote = (t: TaskWrite & { id: string; title: string }) => api('/tasks', { method: 'POST', body: body(t) });
export const patchTaskRemote = (id: string, t: TaskWrite) => saved(api(`/tasks/${id}`, { method: 'PATCH', body: body(t) }));
export const completeTaskRemote = (id: string) => saved(api(`/tasks/${id}/complete`, { method: 'POST' }));
export const deleteTaskRemote = (id: string) => api(`/tasks/${id}`, { method: 'DELETE' });

// ---- study sessions ----
interface SessionDto { sessionType: SessionRecord['type']; startedAt: string; endedAt: string; durationSeconds: number; completed: boolean }
export const sessionId = (type: string, startedAt: number, endedAt: number) => `${type}-${startedAt}-${endedAt}`;
export const postSession = (r: SessionRecord) => saved(api('/study-sessions', { method: 'POST', body: {
  sessionType: r.type, startedAt: new Date(r.startedAt).toISOString(), endedAt: new Date(r.endedAt).toISOString(), durationSeconds: r.durationSeconds, completed: r.completed } }));
export async function fetchSessions(): Promise<SessionRecord[]> {
  const list = await api<SessionDto[]>('/study-sessions/history?limit=500');
  return list.map((d) => { const s = Date.parse(d.startedAt), e = Date.parse(d.endedAt);
    return { id: sessionId(d.sessionType, s, e), type: d.sessionType, startedAt: s, endedAt: e, durationSeconds: d.durationSeconds, completed: d.completed }; }).reverse();
}

// ---- typing ----
interface AttemptDto { clientAttemptId: string; mode: TypingMode; difficulty: Difficulty; language: Language | null; durationSeconds: number; rawWpm: number; netWpm: number;
  accuracy: number; cpm: number; correctCharacters: number; incorrectCharacters: number; errors: number; consistency: number | null; completedAt: string }
export const postAttempt = (a: Attempt, clientAttemptId: string) => saved(api('/typing/attempts', { method: 'POST', body: {
  clientAttemptId, mode: a.mode, difficulty: a.difficulty, language: a.language, durationSeconds: Math.max(1, a.durationSeconds), rawWpm: a.rawWpm, netWpm: a.netWpm, accuracy: a.accuracy,
  cpm: a.cpm, correctCharacters: a.correctCharacters, incorrectCharacters: a.incorrectCharacters, errors: a.errors, consistency: a.consistency, completedAt: new Date(a.completedAt).toISOString() } }));
export async function fetchAttempts(): Promise<Attempt[]> {
  const list = await api<AttemptDto[]>('/typing/history?limit=200');
  return list.map((d) => ({ id: d.clientAttemptId, completedAt: Date.parse(d.completedAt), mode: d.mode, difficulty: d.difficulty, language: d.language, durationSeconds: d.durationSeconds,
    rawWpm: d.rawWpm, netWpm: d.netWpm, accuracy: d.accuracy, cpm: d.cpm, correctCharacters: d.correctCharacters, incorrectCharacters: d.incorrectCharacters, errors: d.errors,
    consistency: d.consistency })).reverse();
}

// ---- settings ----
export interface ServerSettings { theme: 'system' | 'light' | 'dark'; reducedMotion: boolean; timezone?: string; timerFocusMin: number; timerShortMin: number; timerLongMin: number; timerSessions: number; timerShortEvery: number; timerLongEvery: number }
export const fetchSettings = () => api<ServerSettings>('/settings');
export const patchSettings = (p: Partial<ServerSettings>) => api<ServerSettings>('/settings', { method: 'PATCH', body: p });
export const pomodoroFromSettings = (s: ServerSettings): PomodoroSettings => ({ focusMin: s.timerFocusMin, shortMin: s.timerShortMin, longMin: s.timerLongMin, sessions: s.timerSessions, shortEvery: s.timerShortEvery, longEvery: s.timerLongEvery });
export const settingsFromPomodoro = (p: PomodoroSettings): Partial<ServerSettings> => ({ timerFocusMin: p.focusMin, timerShortMin: p.shortMin, timerLongMin: p.longMin, timerSessions: p.sessions, timerShortEvery: p.shortEvery, timerLongEvery: p.longEvery });

// ---- sound presets ----
export interface PresetDto { id: string; name: string; items: { soundType: string; volume: number; enabled: boolean; intensity: number }[]; createdAt: string }
export const fetchPresets = () => api<PresetDto[]>('/sound-presets');
export const createPresetRemote = (p: { id: string; name: string; items: PresetDto['items'] }) => api<PresetDto>('/sound-presets', { method: 'POST', body: p });
export const deletePresetRemote = (id: string) => api(`/sound-presets/${id}`, { method: 'DELETE' });
