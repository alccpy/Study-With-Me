/** Personal task model (PRD 2.6). Pure functions; shared room tasks and assignment arrive with multiplayer (Phase 9). */
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const STATUSES = ['todo', 'in_progress', 'done'] as const;
export type Priority = (typeof PRIORITIES)[number];
export type TaskStatus = (typeof STATUSES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
export const STATUS_LABEL: Record<TaskStatus, string> = { todo: 'To do', in_progress: 'In progress', done: 'Done' };
export const TITLE_MAX = 120;
export const DESCRIPTION_MAX = 1000;

export interface Task {
  id: string; title: string; description: string; priority: Priority; status: TaskStatus;
  dueDate: string | null;            // YYYY-MM-DD, local calendar date
  dueTime: string | null;            // HH:MM, local time on the due date (needs a dueDate)
  createdAt: number; completedAt: number | null;
}
export interface TaskInput { title: string; description?: string; priority?: Priority; dueDate?: string | null; dueTime?: string | null }
export type TaskErrors = Partial<Record<'title' | 'description' | 'priority' | 'dueDate' | 'dueTime', string>>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export function isValidDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isValidTime = (s: string) => TIME_RE.test(s);
export function validateTask(i: TaskInput): TaskErrors {
  const e: TaskErrors = {};
  const title = (i.title ?? '').trim();
  if (!title) e.title = 'Enter a title.'; else if (title.length > TITLE_MAX) e.title = `Titles can be at most ${TITLE_MAX} characters.`;
  if ((i.description ?? '').length > DESCRIPTION_MAX) e.description = `Descriptions can be at most ${DESCRIPTION_MAX} characters.`;
  if (i.priority !== undefined && !PRIORITIES.includes(i.priority)) e.priority = 'Choose a priority.';
  if (i.dueDate && !isValidDate(i.dueDate)) e.dueDate = 'Enter a valid date.';
  if (i.dueTime) { if (!isValidTime(i.dueTime)) e.dueTime = 'Enter a valid time.'; else if (!i.dueDate) e.dueTime = 'Choose a due date before setting a time.'; }
  return e;
}
export const hasErrors = (e: TaskErrors) => Object.keys(e).length > 0;

export function createTask(list: Task[], i: TaskInput, now: number, id: string): { list: Task[]; errors: TaskErrors } {
  const errors = validateTask(i);
  if (hasErrors(errors)) return { list, errors };
  const t: Task = { id, title: i.title.trim(), description: (i.description ?? '').trim(), priority: i.priority ?? 'medium', status: 'todo', dueDate: i.dueDate || null, dueTime: i.dueDate && i.dueTime ? i.dueTime : null, createdAt: now, completedAt: null };
  return { list: [...list, t], errors: {} };
}
export function updateTask(list: Task[], id: string, i: TaskInput): { list: Task[]; errors: TaskErrors } {
  const errors = validateTask(i);
  if (hasErrors(errors) || !list.some((t) => t.id === id)) return { list, errors };
  return { list: list.map((t) => (t.id === id ? { ...t, title: i.title.trim(), description: (i.description ?? '').trim(), priority: i.priority ?? t.priority, dueDate: i.dueDate || null, dueTime: i.dueDate && i.dueTime ? i.dueTime : null } : t)), errors: {} };
}
export const deleteTask = (list: Task[], id: string) => list.filter((t) => t.id !== id);
export function setStatus(list: Task[], id: string, status: TaskStatus, now: number): Task[] {
  if (!STATUSES.includes(status)) return list;
  return list.map((t) => (t.id !== id ? t : { ...t, status, completedAt: status === 'done' ? (t.completedAt ?? now) : null }));
}
export const completeTask = (list: Task[], id: string, now: number) => setStatus(list, id, 'done', now);
export const reopenTask = (list: Task[], id: string, now: number) => setStatus(list, id, 'todo', now);

export function taskProgress(list: Task[]): { done: number; total: number; percent: number } {
  const done = list.filter((t) => t.status === 'done').length;
  return { done, total: list.length, percent: list.length === 0 ? 0 : Math.round((done / list.length) * 100) };
}
/** `time` (HH:MM, local) only matters for a task due today that has a due time. */
export const isOverdue = (t: Task, today: string, time = '00:00') =>
  t.status !== 'done' && t.dueDate != null && (t.dueDate < today || (t.dueDate === today && t.dueTime != null && t.dueTime < time));
export function localTime(now: number): string { const d = new Date(now); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
export function localDate(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Accepts untrusted/corrupt stored data and drops anything invalid. */
export function normalizeTasks(raw: unknown): Task[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: Task[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id) || typeof o.title !== 'string') continue;
    const title = o.title.trim();
    if (!title || title.length > TITLE_MAX) continue;
    const status = STATUSES.includes(o.status as TaskStatus) ? (o.status as TaskStatus) : 'todo';
    seen.add(o.id);
    out.push({
      id: o.id, title, description: typeof o.description === 'string' ? o.description.slice(0, DESCRIPTION_MAX) : '',
      priority: PRIORITIES.includes(o.priority as Priority) ? (o.priority as Priority) : 'medium', status,
      dueDate: typeof o.dueDate === 'string' && isValidDate(o.dueDate) ? o.dueDate : null,
      dueTime: typeof o.dueDate === 'string' && isValidDate(o.dueDate) && typeof o.dueTime === 'string' && isValidTime(o.dueTime) ? o.dueTime : null,
      createdAt: typeof o.createdAt === 'number' && Number.isFinite(o.createdAt) ? o.createdAt : 0,
      completedAt: status === 'done' ? (typeof o.completedAt === 'number' && Number.isFinite(o.completedAt) ? o.completedAt : 0) : null,
    });
  }
  return out;
}
