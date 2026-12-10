import { useEffect, useState } from 'react';
import { Card } from '../../components/ui';
import { achievementPercent, achievementProgressText, levelPercent, progressText, questPercent, timeUntil, type Achievement, type Quest } from './rewardsApi';
import { useRewards } from './RewardsProvider';

export function QuestCard({ q, onClaim }: { q: Quest; onClaim?: (id: string) => void }) {
  return (
    <li className="quest">
      <div><b>{q.title}</b> <span className="muted small">{q.description}</span></div>
      <progress max={100} value={questPercent(q)} aria-label={`${q.title}: ${progressText(q)}`} />
      <span className="small">{progressText(q)}</span>
      <span className="small">Reward: {q.xpReward} XP, {q.coinReward} coins</span>
      {q.status === 'claimed' && <span className="quest-done">Claimed</span>}
      {q.status === 'completed' && (onClaim ? <button className="btn btn-primary" onClick={() => onClaim(q.id)}>Claim reward</button> : <span className="quest-done">Ready to claim</span>)}
    </li>
  );
}

const GLYPH: Record<string, string> = { study_hours: '📚', longest_session_minutes: '⏳', typing_attempts: '⌨️', typing_wpm: '⚡', typing_perfect: '🎯' };

export function Badge({ a }: { a: Achievement }) {
  return (
    <li className={`badge-card ${a.unlocked ? 'unlocked' : 'locked'}`}>
      <span className="badge-glyph" aria-hidden="true">{GLYPH[a.type] ?? '🏅'}</span>
      <b>{a.name}</b>
      <span className="small">{a.description}</span>
      {a.unlocked
        ? <span className="quest-done">Unlocked {a.unlockedAt ? new Date(a.unlockedAt).toLocaleDateString() : ''}</span>
        : <><progress max={100} value={achievementPercent(a)} aria-label={`${a.name}: ${achievementProgressText(a)}`} /><span className="small">{achievementProgressText(a)}</span></>}
      <span className="muted small">Reward: {a.xpReward} XP, {a.coinReward} coins</span>
    </li>
  );
}

export default function Rewards() {
  const { summary, daily, achievements, notice, error, claim, refresh } = useRewards();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { refresh(); const i = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(i); }, [refresh]);
  return (
    <>
      <h1>Rewards</h1>
      <p role="status" className="reward-notice">{notice}</p>
      {error && <p role="alert" className="rt-err">{error}</p>}
      <div className="grid">
        <Card title="Level and XP">
          {summary ? (
            <>
              <p className="reward-big">Level {summary.level}</p>
              <progress max={100} value={levelPercent(summary)} aria-label="Progress to the next level" />
              <p className="small">{summary.xp} XP in total · {summary.xpIntoLevel} / {summary.xpForNextLevel} towards level {summary.level + 1}</p>
            </>
          ) : <p className="muted">Loading…</p>}
        </Card>
        <Card title="Coins">{summary ? <p className="reward-big">{summary.coins} coins</p> : <p className="muted">Loading…</p>}<p className="muted small">Coins will buy furniture in a later update.</p></Card>
        <Card title="Study streak">
          {summary ? <p className="reward-big">{summary.studyStreak} {summary.studyStreak === 1 ? 'day' : 'days'}</p> : <p className="muted">Loading…</p>}
          <p className="muted small">Focus for at least 10 minutes a day to keep it going.</p>
        </Card>
      </div>
      <Card title="Daily quests">
        {daily ? (
          <>
            <ul className="plain-list quests">{daily.quests.map((q) => <QuestCard key={q.id} q={q} onClaim={(id) => void claim(id)} />)}</ul>
            <p className="muted small">New quests in {timeUntil(daily.resetsAt, now)} (midnight, {daily.timezone}). Claim a finished quest before then.</p>
          </>
        ) : <p className="muted">Loading…</p>}
      </Card>
      <Card title={`Achievements${achievements ? ` (${achievements.filter((a) => a.unlocked).length} of ${achievements.length})` : ''}`}>
        {achievements ? (['study', 'typing'] as const).map((c) => (
          <section key={c} aria-label={c === 'study' ? 'Study time badges' : 'Typing badges'}>
            <h3>{c === 'study' ? 'Study time' : 'Typing'}</h3>
            <ul className="plain-list badges">{achievements.filter((a) => a.category === c).map((a) => <Badge key={a.id} a={a} />)}</ul>
          </section>
        )) : <p className="muted">Loading…</p>}
      </Card>
      <Card title="How rewards work">
        <ul className="plain-list small">
          <li>Focus time: 1 XP per minute and 1 coin per 5 minutes, plus 10 XP and 5 coins when you finish the session. Up to 8 hours a day count.</li>
          <li>Completing one of your own tasks: 5 XP and 2 coins, up to 10 a day.</li>
          <li>A typing test of 20 seconds or more at 80% accuracy or better: 5 XP and 1 coin, plus up to 10 XP for speed. Up to 10 a day.</li>
          <li>Time studied together in a shared room counts as focus time. Shared room tasks do not earn rewards.</li>
          <li>Each achievement pays its XP and coins once, when it unlocks.</li>
        </ul>
      </Card>
    </>
  );
}
