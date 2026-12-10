import { api } from '../../services/http';

export interface Summary { level: number; xp: number; xpIntoLevel: number; xpForNextLevel: number; coins: number; studyStreak: number }
export type QuestStatus = 'active' | 'completed' | 'claimed';
export interface Quest { id: string; title: string; description: string; questType: string; target: number; progress: number; xpReward: number; coinReward: number; status: QuestStatus; completedAt: string | null }
export interface DailyQuests { date: string; timezone: string; resetsAt: string; quests: Quest[] }
export interface ClaimResult { quest: Quest; summary: Summary; leveledUp: boolean }

export interface Achievement { id: string; name: string; description: string; type: string; category: 'study' | 'typing'; requirement: number; progress: number; unlocked: boolean; unlockedAt: string | null; xpReward: number; coinReward: number }
export const getAchievements = () => api<Achievement[]>('/achievements');

/** Names of badges that are unlocked now but were not in the earlier list. Nothing is "new" the first time the list is loaded. */
export function newlyUnlocked(before: readonly Achievement[] | null, now: readonly Achievement[]): string[] {
  if (!before) return [];
  const had = new Set(before.filter((a) => a.unlocked).map((a) => a.id));
  return now.filter((a) => a.unlocked && !had.has(a.id)).map((a) => a.name);
}
export const achievementPercent = (a: Pick<Achievement, 'progress' | 'requirement' | 'unlocked'>) => (a.unlocked ? 100 : a.requirement > 0 ? Math.max(0, Math.min(100, Math.floor((a.progress / a.requirement) * 100))) : 0);
const UNIT: Record<string, string> = { study_hours: ' h', longest_session_minutes: ' min', typing_wpm: ' WPM' };
/** "3.5 / 5 h", "20 / 50", "60 / 80 WPM". */
export const achievementProgressText = (a: Pick<Achievement, 'type' | 'progress' | 'requirement'>) => `${Number.isInteger(a.progress) ? a.progress : a.progress.toFixed(1)} / ${a.requirement}${UNIT[a.type] ?? ''}`;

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
