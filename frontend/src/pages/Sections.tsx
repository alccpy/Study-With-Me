import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { getRooms, type Room } from '../features/social/socialApi';
import { Link } from 'react-router-dom';
import { ApiError, useAuth } from '../app/AuthContext';
import { useSettings, type Theme } from '../app/SettingsContext';
import { Card } from '../components/ui';
import { useStartupChecks } from '../hooks/useStartupChecks';
import { QuestCard } from '../features/rewards/Rewards';
import { useRewards } from '../features/rewards/RewardsProvider';
const RoomView = lazy(() => import('../features/room/RoomView'));

export function Home() {
  const { daily, claim } = useRewards();
  return (
    <>
      <h1>Home</h1>
      <div className="grid">
        <Card title="Quick entry"><p>Step into your personal study room.</p><Link className="btn btn-primary" to="/room">Open Study Room</Link></Card>
        <Card title="Daily quests">
          {daily ? <ul className="plain-list quests">{daily.quests.map((q) => <QuestCard key={q.id} q={q} onClaim={(id) => void claim(id)} />)}</ul> : <p className="muted">Loading…</p>}
          <Link to="/rewards">All rewards</Link>
        </Card>
        <Card title="Recent activity"><p className="muted">No activity yet.</p></Card>
      </div>
    </>
  );
}

/** Your personal room, or one of the rooms you are in. Choosing a shared room connects you live to the other people in it. */
export function StudyRoom() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomId, setRoomId] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => { getRooms().then((r) => setRooms(r.filter((x) => x.member))).catch(() => undefined); }, []);
  return (
    <>
      <h1>Study Room</h1>
      <label className="room-picker">Where do you want to study?
        <select value={roomId} onChange={(e) => { setRoomId(e.target.value); setNotice(''); }}>
          <option value="">My personal room</option>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.memberCount} of {r.maximumMembers})</option>)}
        </select>
      </label>
      {notice && <p role="status" className="social-note">{notice}</p>}
      <Suspense fallback={<p className="muted">Loading room…</p>}>
        <RoomView roomId={roomId || null} onRemoved={() => { setRoomId(''); setNotice('You are no longer in that room.'); setRooms((l) => l.filter((r) => r.id !== roomId)); }} />
      </Suspense>
    </>
  );
}

export { default as Productivity } from '../features/productivity/Productivity';
export { default as TypingArena } from '../features/typing/TypingArena';
export { default as SoundStudio } from '../features/audio/SoundStudio';
export { default as Friends } from '../features/social/Friends';
export { default as Rewards } from '../features/rewards/Rewards';
export { default as Customization } from '../features/furniture/Customization';

function RecoveryCodeCard() {
  const { newRecoveryCode } = useAuth();
  const [password, setPassword] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const make = async (e: FormEvent) => {
    e.preventDefault(); setProblem(null); setBusy(true);
    try { setCode(await newRecoveryCode(password)); setPassword(''); }
    catch (x) { setProblem(x instanceof ApiError ? (x.fields[0]?.message ?? x.message) : 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };
  return (
    <Card title="Recovery code">
      <p className="muted">If you forget your password, your username and this code let you set a new one. Making a new code replaces the old one.</p>
      {code ? (
        <>
          <p className="recovery-code" aria-label="Your new recovery code">{code}</p>
          <p className="muted small">Save it now. It is not shown again.</p>
          <button type="button" className="btn btn-secondary" onClick={() => setCode(null)}>I have saved it</button>
        </>
      ) : (
        <form onSubmit={make}>
          <div className="field">
            <label htmlFor="rc-password">Current password</label>
            <input id="rc-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {problem && <p className="field-error" role="alert">{problem}</p>}
          <button type="submit" className="btn btn-secondary" disabled={busy || !password}>{busy ? 'Making…' : 'Make a new recovery code'}</button>
        </form>
      )}
    </Card>
  );
}

export function Profile() {
  const { session } = useAuth();
  const s = useSettings();
  return (
    <>
      <h1>Profile</h1>
      <Card title="Account"><p>{session?.email}</p></Card>
      <RecoveryCodeCard />
      <Card title="Study statistics and typing records"><p className="muted">Available after backend integration (Phase 8).</p></Card>
      <section id="settings" className="card">
        <h2>Settings</h2>
        <div className="field">
          <label htmlFor="theme">Theme</label>
          <select id="theme" value={s.theme} onChange={(e) => s.update({ theme: e.target.value as Theme })}>
            <option value="system">Match system</option><option value="light">Light</option><option value="dark">Dark</option>
          </select>
        </div>
        <label className="check"><input type="checkbox" checked={s.reducedMotion} onChange={(e) => s.update({ reducedMotion: e.target.checked })} /> Reduce motion</label>
      </section>
    </>
  );
}

export function Status() {
  const c = useStartupChecks();
  return (
    <>
      <h1>System status</h1>
      <Card><p>Backend: <b>{c.backend}</b></p><p>Database: <b>{c.database}</b></p><p>C++ / WebAssembly engine: <b>{c.engine}</b></p></Card>
    </>
  );
}
