import { api } from '../../services/http';

export interface Summary { level: number; xp: number; xpIntoLevel: number; xpForNextLevel: number; coins: number; studyStreak: number }
export type QuestStatus = 'active' | 'completed' | 'claimed';
export interface Quest { id: string; title: string; description: string; questType: string; target: number; progress: number; xpReward: number; coinReward: number; status: QuestStatus; completedAt: string | null }
export interface DailyQuests { date: string; timezone: string; resetsAt: string; quests: Quest[] }
export interface ClaimResult { quest: Quest; summary: Summary; leveledUp: boolean }

export const getSummary = () => api<Summary>('/rewards/summary');
export const getDailyQuests = () => api<DailyQuests>('/quests/daily');
export const claimQuest = (id: string) => api<ClaimResult>(`/quests/${id}/claim`, { method: 'POST' });

/** Saving a session, a task or a typing result may have earned something: whoever shows rewards listens for this and asks the server. */
const listeners = new Set<() => void>();
export const notifyProgress = () => listeners.forEach((f) => f());
export const onProgress = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** Percent of the way to the next level, 0 to 100. */
export const levelPercent = (s: Pick<Summary, 'xpIntoLevel' | 'xpForNextLevel'>) => (s.xpForNextLevel > 0 ? Math.max(0, Math.min(100, Math.round((s.xpIntoLevel / s.xpForNextLevel) * 100))) : 0);
export const questPercent = (q: Pick<Quest, 'progress' | 'target'>) => (q.target > 0 ? Math.max(0, Math.min(100, Math.round((q.progress / q.target) * 100))) : 0);

/** How a quest's progress reads: minutes for time quests, a plain count otherwise. */
export function progressText(q: Pick<Quest, 'questType' | 'progress' | 'target'>): string {
  const unit = q.questType === 'focus_minutes' || q.questType === 'room_study' ? ' min' : '';
  return `${q.progress} / ${q.target}${unit}`;
}

/** "5 h 12 min", "42 min" or "less than a minute" until the quests change. */
export function timeUntil(iso: string, now: number): string {
  const ms = Date.parse(iso) - now;
  if (!(ms > 60_000)) return 'less than a minute';
  const m = Math.floor(ms / 60_000), h = Math.floor(m / 60);
  return h ? `${h} h ${m % 60} min` : `${m} min`;
}

export function explainReward(e: unknown): string {
  const x = e as { status?: number; code?: string; message?: string };
  switch (x.code) {
    case 'ALREADY_CLAIMED': return 'You already claimed this reward.';
    case 'NOT_COMPLETED': return 'Finish the quest first.';
    case 'QUEST_EXPIRED': return 'That quest was for an earlier day and can no longer be claimed.';
  }
  if (x.status === 404) return 'That quest was not found.';
  return 'Something went wrong. Check your connection and try again.';
}
