import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../app/AuthContext';
import { claimQuest, explainReward, getAchievements, getDailyQuests, getSummary, newlyUnlocked, onProgress, type Achievement, type DailyQuests, type Summary } from './rewardsApi';

interface Value { summary: Summary | null; daily: DailyQuests | null; achievements: Achievement[] | null; notice: string; error: string; refresh: () => void; claim: (id: string) => Promise<void>; clearNotice: () => void }
const Ctx = createContext<Value | null>(null);

/** XP, coins, level, streak and today's quests. The server decides all of it; this only shows it and asks again when something may have changed. */
export function RewardsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const uid = session?.id ?? '';
  const [summary, setSummary] = useState<Summary | null>(null);
  const [daily, setDaily] = useState<DailyQuests | null>(null);
  const [achievements, setAchievements] = useState<Achievement[] | null>(null);
  const badges = useRef<Achievement[] | null>(null);
  const [notice, setNotice] = useState(''), [error, setError] = useState('');
  const level = useRef<number | null>(null);

  const load = useCallback(() => {
    if (!uid) return;
    void getSummary().then((s) => {
      if (level.current !== null && s.level > level.current) setNotice(`Level up! You are now level ${s.level}.`);
      level.current = s.level; setSummary(s);
    }).catch(() => undefined);
    void getDailyQuests().then(setDaily).catch(() => undefined);
    void getAchievements().then((list) => {
      const fresh = newlyUnlocked(badges.current, list);
      if (fresh.length) setNotice(`Achievement unlocked: ${fresh.join(', ')}`);
      badges.current = list; setAchievements(list);
    }).catch(() => undefined);
  }, [uid]);

  useEffect(() => { level.current = null; badges.current = null; setSummary(null); setDaily(null); setAchievements(null); load(); }, [load]);
  useEffect(() => {
    let t: number | undefined;
    const soon = () => { window.clearTimeout(t); t = window.setTimeout(load, 600); };   // several saves in a row ask once
    const off = onProgress(soon);
    const tick = window.setInterval(load, 60_000);
    window.addEventListener('focus', soon);
    return () => { off(); window.clearInterval(tick); window.clearTimeout(t); window.removeEventListener('focus', soon); };
  }, [load]);

  const claim = useCallback(async (id: string) => {
    setError('');
    try {
      const r = await claimQuest(id);
      const q = r.quest;
      level.current = r.summary.level; setSummary(r.summary);
      setDaily((d) => (d ? { ...d, quests: d.quests.map((x) => (x.id === id ? q : x)) } : d));
      setNotice(`${q.title} claimed: +${q.xpReward} XP, +${q.coinReward} coins.${r.leveledUp ? ` Level up! You are now level ${r.summary.level}.` : ''}`);
    } catch (e) { setError(explainReward(e)); load(); }
  }, [load]);

  const value = useMemo<Value>(() => ({ summary, daily, achievements, notice, error, refresh: load, claim, clearNotice: () => setNotice('') }), [summary, daily, achievements, notice, error, load, claim]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRewards(): Value {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRewards must be used inside RewardsProvider');
  return v;
}
