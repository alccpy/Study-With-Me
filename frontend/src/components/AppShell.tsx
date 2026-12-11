import { Link, NavLink, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../app/AuthContext';
import MusicPlayer from '../features/audio/MusicPlayer';
import TimerDock from '../features/productivity/TimerDock';
import { ProductivityProvider } from '../features/productivity/ProductivityProvider';
import { RewardsProvider, useRewards } from '../features/rewards/RewardsProvider';
import { CharacterProvider, useCharacter } from '../features/character/CharacterProvider';
import { CharacterSetup } from '../features/character/CharacterPanels';
import { Button } from './ui';

export const NAV = [
  { to: '/', label: 'Home', end: true },
  { to: '/room', label: 'Study Room' },
  { to: '/productivity', label: 'Productivity' },
  { to: '/typing', label: 'Typing Arena' },
  { to: '/sound', label: 'Sound Studio' },
  { to: '/friends', label: 'Friends' },
  { to: '/rewards', label: 'Rewards' },
  { to: '/customization', label: 'Customization' },
  { to: '/profile', label: 'Profile' },
];

export function RequireAuth() {
  const { status, session } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <main className="auth"><p role="status">Loading…</p></main>;
  // The provider lives inside the logged-in area only, so public pages (reset password, verify email) never remount when the session resolves.
  return session ? <ProductivityProvider><RewardsProvider><CharacterProvider><CharacterGate /></CharacterProvider></RewardsProvider></ProductivityProvider> : <Navigate to="/login" replace state={{ from: loc.pathname }} />;
}

/** Nobody gets into the game without a character: the first login after this update (or after registering) goes through the setup screen. */
function CharacterGate() {
  const { status, look, retry } = useCharacter();
  const { logout } = useAuth();
  if (status === 'loading') return <main className="auth"><p role="status">Loading…</p></main>;
  if (status === 'error') return <main className="auth"><p role="alert">Could not load your character.</p><Button onClick={retry}>Try again</Button> <Button variant="secondary" onClick={() => void logout()}>Log out</Button></main>;
  if (!look) return <CharacterSetup />;
  return <AppShell />;
}

function AppShell() {
  const { session, logout, importSummary, dismissImportSummary } = useAuth();
  const { summary } = useRewards();
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <Link to="/" className="brand">Study Haven</Link>
        <ul>
          {NAV.map((n) => (
            <li key={n.to}><NavLink to={n.to} end={n.end}>{n.label}</NavLink></li>
          ))}
        </ul>
      </nav>
      <header className="topbar">
        <span className="who">{session?.username ?? session?.email}</span>
        {summary && (
          <>
            <Link to="/rewards" className="badge xp-badge" aria-label={`Level ${summary.level}, ${summary.xp} XP`}>Level {summary.level} · {summary.xp} XP</Link>
            <Link to="/rewards" className="badge coin-badge" aria-label={`${summary.coins} coins`}>{summary.coins} coins</Link>
          </>
        )}
        <Link to="/profile">Profile</Link>
        <Link to="/friends">Friends</Link>
        <Link to="/profile#settings">Settings</Link>
        <Button variant="secondary" onClick={() => void logout()}>Log out</Button>
      </header>
      <main className="content">
        {importSummary && (
          <p className="banner" role="status">
            Your earlier data from this browser was added to your account ({importSummary.tasks} tasks, {importSummary.sessions} timer sessions, {importSummary.attempts} typing results
            {importSummary.skipped ? `; ${importSummary.skipped} could not be imported` : ''}).{' '}
            <button type="button" className="link" onClick={dismissImportSummary}>Dismiss</button>
          </p>
        )}
        <Outlet />
      </main>
      <MusicPlayer />
      <TimerDock />
    </div>
  );
}
