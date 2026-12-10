import { Link, useLocation } from 'react-router-dom';
import { useProductivity } from './ProductivityProvider';
import { displayMs, formatClock, sessionLabel } from './timerState';

/** Session-end banner (everywhere) and a small floating timer shown while a session is in progress. */
export default function TimerDock() {
  const { timer, now, notice, dismissNotice, pause, start } = useProductivity();
  const onProductivity = useLocation().pathname === '/productivity';
  const active = timer.status === 'RUNNING' || timer.status === 'PAUSED';
  return (
    <>
      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button type="button" className="btn btn-secondary" onClick={dismissNotice}>Dismiss</button>
        </div>
      )}
      {active && !onProductivity && (
        <div className="mini-timer" aria-label="Running timer">
          <span className="muted small">{sessionLabel(timer)}</span>
          <strong className="mini-clock">{formatClock(displayMs(timer, now), timer.mode === 'stopwatch' ? 'floor' : 'ceil')}</strong>
          <button type="button" className="btn btn-secondary" onClick={timer.status === 'RUNNING' ? pause : start}>{timer.status === 'RUNNING' ? 'Pause' : 'Resume'}</button>
          <Link className="btn btn-secondary" to="/productivity">Open</Link>
        </div>
      )}
    </>
  );
}
