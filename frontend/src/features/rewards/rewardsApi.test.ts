import { describe, expect, it, vi } from 'vitest';
import { explainReward, levelPercent, notifyProgress, onProgress, progressText, questPercent, timeUntil } from './rewardsApi';

describe('rewards helpers', () => {
  it('level percent is clamped and safe', () => {
    expect(levelPercent({ xpIntoLevel: 50, xpForNextLevel: 200 })).toBe(25);
    expect(levelPercent({ xpIntoLevel: 500, xpForNextLevel: 200 })).toBe(100);
    expect(levelPercent({ xpIntoLevel: -5, xpForNextLevel: 200 })).toBe(0);
    expect(levelPercent({ xpIntoLevel: 5, xpForNextLevel: 0 })).toBe(0);
  });
  it('quest percent', () => { expect(questPercent({ progress: 1, target: 3 })).toBe(33); expect(questPercent({ progress: 9, target: 3 })).toBe(100); expect(questPercent({ progress: 0, target: 0 })).toBe(0); });
  it('progress text uses minutes for time quests', () => {
    expect(progressText({ questType: 'focus_minutes', progress: 10, target: 25 })).toBe('10 / 25 min');
    expect(progressText({ questType: 'room_study', progress: 0, target: 15 })).toBe('0 / 15 min');
    expect(progressText({ questType: 'tasks', progress: 1, target: 3 })).toBe('1 / 3');
  });
  it('time until reset', () => {
    const now = Date.parse('2026-12-10T10:00:00Z');
    expect(timeUntil('2026-12-10T15:12:30Z', now)).toBe('5 h 12 min');
    expect(timeUntil('2026-12-10T10:42:00Z', now)).toBe('42 min');
    expect(timeUntil('2026-12-10T10:00:30Z', now)).toBe('less than a minute');
    expect(timeUntil('2026-12-10T09:00:00Z', now)).toBe('less than a minute');
  });
  it('explains claim errors in plain words', () => {
    expect(explainReward({ code: 'ALREADY_CLAIMED' })).toMatch(/already/);
    expect(explainReward({ code: 'NOT_COMPLETED' })).toMatch(/Finish/);
    expect(explainReward({ code: 'QUEST_EXPIRED' })).toMatch(/earlier day/);
    expect(explainReward({ status: 404 })).toMatch(/not found/);
    expect(explainReward(new Error('x'))).toMatch(/Something went wrong/);
  });
  it('progress listeners are called and can be removed', () => {
    const f = vi.fn(); const off = onProgress(f);
    notifyProgress(); expect(f).toHaveBeenCalledTimes(1);
    off(); notifyProgress(); expect(f).toHaveBeenCalledTimes(1);
  });
});

import { achievementPercent, achievementProgressText, newlyUnlocked, type Achievement } from './rewardsApi';
const badge = (id: string, unlocked: boolean, o: Partial<Achievement> = {}): Achievement => ({ id, name: id, description: '', type: 'study_hours', category: 'study', requirement: 5, progress: 0, unlocked, unlockedAt: null, xpReward: 1, coinReward: 1, ...o });

describe('achievements helpers', () => {
  it('announces only badges unlocked since the last load, never on the first load', () => {
    expect(newlyUnlocked(null, [badge('a', true)])).toEqual([]);
    expect(newlyUnlocked([badge('a', true), badge('b', false)], [badge('a', true), badge('b', true), badge('c', false)])).toEqual(['b']);
    expect(newlyUnlocked([badge('a', false)], [badge('a', false)])).toEqual([]);
  });
  it('percent: full when unlocked, clamped and floored otherwise', () => {
    expect(achievementPercent(badge('a', true, { progress: 0 }))).toBe(100);
    expect(achievementPercent(badge('a', false, { progress: 2.5, requirement: 5 }))).toBe(50);
    expect(achievementPercent(badge('a', false, { progress: 4.9, requirement: 5 }))).toBe(98);
    expect(achievementPercent(badge('a', false, { progress: 9, requirement: 5 }))).toBe(100);
  });
  it('progress text has units and one decimal only when needed', () => {
    expect(achievementProgressText(badge('a', false, { progress: 3.5, requirement: 5 }))).toBe('3.5 / 5 h');
    expect(achievementProgressText(badge('a', false, { type: 'typing_attempts', progress: 20, requirement: 50 }))).toBe('20 / 50');
    expect(achievementProgressText(badge('a', false, { type: 'typing_wpm', progress: 60, requirement: 80 }))).toBe('60 / 80 WPM');
    expect(achievementProgressText(badge('a', false, { type: 'longest_session_minutes', progress: 40, requirement: 60 }))).toBe('40 / 60 min');
  });
});
