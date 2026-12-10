import { Link, NavLink, Outlet, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../app/AuthContext';
import MusicPlayer from '../features/audio/MusicPlayer';
import TimerDock from '../features/productivity/TimerDock';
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
  const { session } = useAuth();
  const loc = useLocation();
  return session ? <AppShell /> : <Navigate to="/login" replace state={{ from: loc.pathname }} />;
}

function AppShell() {
  const { session, logout } = useAuth();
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
        <span className="who">{session?.email}</span>
        <Link to="/profile">Profile</Link>
        <Link to="/friends">Friends</Link>
        <Link to="/profile#settings">Settings</Link>
        <Button variant="secondary" onClick={logout}>Log out</Button>
      </header>
      <main className="content"><Outlet /></main>
      <MusicPlayer />
      <TimerDock />
    </div>
  );
}
