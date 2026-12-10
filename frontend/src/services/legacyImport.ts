import { normalizeTasks } from '../features/productivity/tasksState';
import { normalizeHistory as normalizeAttempts } from '../features/typing/typingHistory';
import { DEFAULT_POMODORO, normalizeTimer, type SessionRecord } from '../features/productivity/timerState';
import { ApiError } from './http';
import { createTaskRemote, patchSettings, postAttempt, postSession, settingsFromPomodoro } from './dataApi';
import { toUuid } from './uuid';
import { api } from './http';
import { normalizeCat, toServerBody } from '../features/cat/storage';

/** Browser-only data saved before accounts existed. It is uploaded once to the first account that logs in, then removed. */
export const LEGACY = { tasks: 'sh-tasks-v1', history: 'sh-history-v1', timer: 'sh-timer-v1', typing: 'sh-typing-v1', cat: 'sh-cat-v1' } as const;
export const importedFlag = (uid: string) => `sh-imported-v1:${uid}`;
export const scoped = (key: string, uid: string) => `${key}:${uid}`;

export interface ImportSummary { tasks: number; sessions: number; attempts: number; skipped: number }

const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const inFlight = new Map<string, Promise<ImportSummary | null>>();

/** Resolves null when there is nothing to import. Throws only for a network failure, so the import is retried at the next login. */
export function importLegacyData(uid: string): Promise<ImportSummary | null> {
  let p = inFlight.get(uid);
  if (!p) { p = run(uid).finally(() => inFlight.delete(uid)); inFlight.set(uid, p); }
  return p;
}

async function run(uid: string): Promise<ImportSummary | null> {
  if (localStorage.getItem(importedFlag(uid))) return null;
  const tasks = normalizeTasks(read(LEGACY.tasks));
  const sessions = (Array.isArray(read(LEGACY.history)) ? (read(LEGACY.history) as SessionRecord[]) : []).filter((r) => r && typeof r.startedAt === 'number');
  const attempts = normalizeAttempts(read(LEGACY.typing));
  const timer = read(LEGACY.timer);
  const sum: ImportSummary = { tasks: 0, sessions: 0, attempts: 0, skipped: 0 };

  // A 4xx means the server refuses that one record for good (skip it); anything else (network, 5xx) aborts so the whole import retries later.
  const attempt = async (fn: () => Promise<unknown>, count: 'tasks' | 'sessions' | 'attempts') => {
    try { await fn(); sum[count]++; }
    catch (e) { if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429) sum.skipped++; else throw e; }
  };
  for (const t of tasks) {
    await attempt(async () => {
      const id = await toUuid(t.id);
      await createTaskRemote({ id, title: t.title, description: t.description, priority: t.priority, status: t.status, dueDate: t.dueDate, dueTime: t.dueTime });
    }, 'tasks');
  }
  for (const r of sessions) await attempt(() => postSession(r), 'sessions');
  for (const a of attempts) await attempt(async () => postAttempt(a, await toUuid(a.id)), 'attempts');

  if (timer) {
    const t = normalizeTimer(timer);
    try { localStorage.setItem(scoped(LEGACY.timer, uid), JSON.stringify(t)); } catch { /* storage blocked */ }
    // Custom Pomodoro lengths were saved with the old timer; keep them by saving them to the account's settings.
    if (JSON.stringify(t.pomodoro) !== JSON.stringify(DEFAULT_POMODORO)) await patchSettings(settingsFromPomodoro(t.pomodoro));
  }
  // The cat chosen before accounts existed becomes the account's cat (the account keeps its own if it already has one).
  const cat = read(LEGACY.cat);
  if (cat && typeof cat === 'object' && typeof (cat as { variantId?: unknown }).variantId === 'number') {
    try {
      let has = true;
      try { await api('/cats/me'); } catch (e) { if (e instanceof ApiError && e.status === 404) has = false; else throw e; }
      if (!has) await api('/cats/me', { method: 'PUT', body: toServerBody(normalizeCat(cat)) });
    } catch (e) { if (!(e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429)) throw e; }
  }
  for (const k of Object.values(LEGACY)) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
  try { localStorage.setItem(importedFlag(uid), '1'); } catch { /* ignore */ }
  return sum.tasks + sum.sessions + sum.attempts + sum.skipped > 0 ? sum : null;
}
