import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../app/AuthContext';
import { useSettings, type Theme } from '../app/SettingsContext';
import { Card } from '../components/ui';
import { useStartupChecks } from '../hooks/useStartupChecks';
const RoomView = lazy(() => import('../features/room/RoomView'));

function Planned({ title, phase, children }: { title: string; phase: string; children?: React.ReactNode }) {
  return (
    <>
      <h1>{title}</h1>
      <Card><p>Planned for {phase}.</p>{children}</Card>
    </>
  );
}

export function Home() {
  return (
    <>
      <h1>Home</h1>
      <div className="grid">
        <Card title="Quick entry"><p>Step into your personal study room.</p><Link className="btn btn-primary" to="/room">Open Study Room</Link></Card>
        <Card title="Daily quests"><p className="muted">No quests yet.</p></Card>
        <Card title="Recent activity"><p className="muted">No activity yet.</p></Card>
      </div>
    </>
  );
}

export function StudyRoom() {
  return (
    <>
      <h1>Study Room</h1>
      <Suspense fallback={<p className="muted">Loading room…</p>}><RoomView /></Suspense>
    </>
  );
}

export const Productivity = () => <Planned title="Productivity" phase="Phase 6: Pomodoro, countdown, stopwatch and tasks" />;
export const TypingArena = () => <Planned title="Typing Arena" phase="Phase 7" />;
export const SoundStudio = () => <Planned title="Sound Studio" phase="Phase 5" />;
export const Friends = () => <Planned title="Friends" phase="Phase 9" />;
export const Rewards = () => <Planned title="Rewards" phase="Phase 10" />;
export const Customization = () => <Planned title="Customization" phase="Phase 10" />;

export function Profile() {
  const { session } = useAuth();
  const s = useSettings();
  return (
    <>
      <h1>Profile</h1>
      <Card title="Account"><p>{session?.email}</p></Card>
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
