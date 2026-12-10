import { ApiError } from '../../services/http';
import { postAttempt } from '../../services/dataApi';
import { LEGACY, scoped } from '../../services/legacyImport';
import { normalizeHistory, type Attempt } from './typingHistory';

/** Results waiting to be saved to the account. Kept in the browser so a lost connection never loses a result. */
const QUEUE = 'sh-pending-attempts-v1';
export const historyKey = (uid: string) => scoped(LEGACY.typing, uid);
const queueKey = (uid: string) => scoped(QUEUE, uid);

const read = (k: string): Attempt[] => { try { return normalizeHistory(JSON.parse(localStorage.getItem(k) ?? 'null')); } catch { return []; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

export const loadHistory = (uid: string) => read(historyKey(uid));
export const saveHistory = (uid: string, l: Attempt[]) => write(historyKey(uid), l);
export const unsent = (uid: string) => read(queueKey(uid));
export const enqueue = (uid: string, a: Attempt) => write(queueKey(uid), [...unsent(uid).filter((x) => x.id !== a.id), a]);

let flushing: Promise<boolean> | null = null;
/** Uploads queued results in order. Resolves true when the queue is empty, false when it stopped for a connection or server problem (retry later). */
export function flushAttempts(uid: string): Promise<boolean> {
  if (!flushing) {
    flushing = (async () => {
      for (;;) {
        const q = unsent(uid);
        if (!q.length) return true;
        try { await postAttempt(q[0], q[0].id); }
        catch (e) {
          const permanent = e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401 && e.status !== 429;
          if (!permanent) return false;   // the server will never accept this one, so drop it instead of blocking the rest
        }
        write(queueKey(uid), unsent(uid).filter((x) => x.id !== q[0].id));
      }
    })().finally(() => { flushing = null; });
  }
  return flushing;
}
