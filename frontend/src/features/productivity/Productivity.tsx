import { useState } from 'react';
import { Button, Card } from '../../components/ui';
import { useProductivity } from './ProductivityProvider';
import { canConfigure, displayMs, formatClock, progress, sessionLabel, MAX_COUNT, MAX_MINUTES, MIN_COUNT, MIN_MINUTES, type Mode, type SessionType } from './timerState';
import {
  PRIORITIES, PRIORITY_LABEL, STATUSES, STATUS_LABEL, DESCRIPTION_MAX, TITLE_MAX, isOverdue, localDate, localTime, taskProgress, type Task, type TaskErrors, type TaskInput,
} from './tasksState';

const MODES: { id: Mode; label: string }[] = [{ id: 'pomodoro', label: 'Pomodoro' }, { id: 'countdown', label: 'Countdown' }, { id: 'stopwatch', label: 'Stopwatch' }];
const TYPE_LABEL: Record<SessionType, string> = { focus: 'Focus', short_break: 'Short break', long_break: 'Long break', countdown: 'Countdown', stopwatch: 'Stopwatch' };
const fmtDur = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);

function NumberField({ label, value, disabled, onCommit, min = MIN_MINUTES, max = MAX_MINUTES, unit = 'minutes' }:
  { label: string; value: number; disabled: boolean; onCommit: (n: number) => void; min?: number; max?: number; unit?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);
  const n = Number(shown), bad = draft !== null && !(shown.trim() !== '' && Number.isInteger(n) && n >= min && n <= max);
  return (
    <label className="num-field">{label}
      <input type="number" inputMode="numeric" min={min} max={max} step={1} value={shown} disabled={disabled} aria-invalid={bad}
        onChange={(e) => { setDraft(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isInteger(v) && v >= min && v <= max) onCommit(v); }}
        onBlur={() => setDraft(null)} />
      {bad && <span className="error" role="alert">Enter {min} to {max} {unit}.</span>}
    </label>
  );
}

function TimerCard() {
  const p = useProductivity(), t = p.timer, idle = canConfigure(t);
  const pct = Math.round(progress(t, p.now) * 100);
  return (
    <Card title="Timer">
      <div role="tablist" aria-label="Timer tool" className="tabs">
        {MODES.map((m) => <button key={m.id} role="tab" type="button" className="btn btn-secondary" aria-selected={t.mode === m.id} disabled={!idle} onClick={() => p.setMode(m.id)}>{m.label}</button>)}
      </div>
      <p className="session-type">{sessionLabel(t)}{t.status === 'PAUSED' ? ' (paused)' : t.status === 'COMPLETED' ? ' (finished)' : ''}</p>
      <p className="clock" role="timer" aria-label="Time" data-testid="clock">{formatClock(displayMs(t, p.now), t.mode === 'stopwatch' ? 'floor' : 'ceil')}</p>
      {t.mode !== 'stopwatch' && <div className="bar" role="progressbar" aria-label="Session progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><div style={{ width: `${pct}%` }} /></div>}
      <div className="timer-actions">
        {t.status === 'RUNNING'
          ? <Button onClick={p.pause}>Pause</Button>
          : <Button onClick={p.start} disabled={t.status === 'COMPLETED'}>{t.status === 'PAUSED' ? 'Resume' : 'Start'}</Button>}
        {t.mode === 'stopwatch' && <Button variant="secondary" onClick={p.end} disabled={t.status !== 'RUNNING' && t.status !== 'PAUSED'}>End</Button>}
        <Button variant="secondary" onClick={p.reset} disabled={t.status === 'IDLE'}>Reset</Button>
      </div>
      {t.mode === 'pomodoro' && (
        <div className="settings-row">
          <NumberField label="Focus (min)" value={t.pomodoro.focusMin} disabled={!idle} onCommit={(n) => p.setPomodoro({ ...t.pomodoro, focusMin: n })} />
          <NumberField label="Short break (min)" value={t.pomodoro.shortMin} disabled={!idle} onCommit={(n) => p.setPomodoro({ ...t.pomodoro, shortMin: n })} />
          <NumberField label="Long break (min)" value={t.pomodoro.longMin} disabled={!idle} onCommit={(n) => p.setPomodoro({ ...t.pomodoro, longMin: n })} />
          <NumberField label="Sessions in total" value={t.pomodoro.sessions} disabled={!idle} min={MIN_COUNT} max={MAX_COUNT} unit="sessions" onCommit={(n) => p.setPomodoro({ ...t.pomodoro, sessions: n })} />
          <NumberField label="Short break after every (sessions)" value={t.pomodoro.shortEvery} disabled={!idle} min={MIN_COUNT} max={MAX_COUNT} unit="sessions" onCommit={(n) => p.setPomodoro({ ...t.pomodoro, shortEvery: n })} />
          <NumberField label="Long break after every (sessions)" value={t.pomodoro.longEvery} disabled={!idle} min={MIN_COUNT} max={MAX_COUNT} unit="sessions" onCommit={(n) => p.setPomodoro({ ...t.pomodoro, longEvery: n })} />
        </div>
      )}
      {t.mode === 'countdown' && <div className="settings-row"><NumberField label="Duration (min)" value={t.countdownMin} disabled={!idle} onCommit={p.setCountdown} /></div>}
      {!idle && t.mode !== 'stopwatch' && <p className="muted small">Reset to change the durations.</p>}
      {t.mode === 'pomodoro' && <p className="muted small">Phases switch automatically. When a short and a long break both apply, the long break is taken. The timer finishes after the last session.</p>}
      {t.mode === 'pomodoro' && t.phase === 'focus' && (t.status === 'RUNNING' || t.status === 'PAUSED') && <p className="muted small">Reset during a focus session saves the time you studied.</p>}
      {t.mode === 'stopwatch' && <p className="muted small">End records the time as a completed session. Reset discards it.</p>}
    </Card>
  );
}

function TaskForm({ initial, submitLabel, onSubmit, onCancel }: { initial?: Task; submitLabel: string; onSubmit: (i: TaskInput) => TaskErrors; onCancel?: () => void }) {
  const [v, setV] = useState({ title: initial?.title ?? '', description: initial?.description ?? '', priority: initial?.priority ?? 'medium', dueDate: initial?.dueDate ?? '', dueTime: initial?.dueTime ?? '' });
  const [errors, setErrors] = useState<TaskErrors>({});
  return (
    <form className="task-form" noValidate onSubmit={(e) => {
      e.preventDefault();
      const errs = onSubmit({ title: v.title, description: v.description, priority: v.priority, dueDate: v.dueDate || null, dueTime: v.dueDate && v.dueTime ? v.dueTime : null });
      setErrors(errs);
      if (!Object.keys(errs).length && !initial) setV({ title: '', description: '', priority: 'medium', dueDate: '', dueTime: '' });
    }}>
      <label>Title<input value={v.title} maxLength={TITLE_MAX + 20} aria-invalid={!!errors.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
      {errors.title && <span className="error" role="alert">{errors.title}</span>}
      <label>Description (optional)<textarea rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} maxLength={DESCRIPTION_MAX + 50} /></label>
      {errors.description && <span className="error" role="alert">{errors.description}</span>}
      <div className="settings-row">
        <label>Priority
          <select value={v.priority} onChange={(e) => setV({ ...v, priority: e.target.value as typeof v.priority })}>
            {PRIORITIES.map((x) => <option key={x} value={x}>{PRIORITY_LABEL[x]}</option>)}
          </select>
        </label>
        <label>Due date (optional)<input type="date" value={v.dueDate} onChange={(e) => setV({ ...v, dueDate: e.target.value, dueTime: e.target.value ? v.dueTime : '' })} /></label>
        <label>Due time (optional)<input type="time" value={v.dueTime} disabled={!v.dueDate} onChange={(e) => setV({ ...v, dueTime: e.target.value })} /></label>
      </div>
      {errors.dueDate && <span className="error" role="alert">{errors.dueDate}</span>}
      {errors.dueTime && <span className="error" role="alert">{errors.dueTime}</span>}
      <div className="timer-actions"><Button type="submit">{submitLabel}</Button>{onCancel && <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}

function TasksCard() {
  const p = useProductivity();
  const [editing, setEditing] = useState<string | null>(null);
  const prog = taskProgress(p.tasks), today = localDate(p.now), nowTime = localTime(p.now);
  return (
    <Card title="Tasks">
      <div className="bar" role="progressbar" aria-label="Task progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={prog.percent}><div style={{ width: `${prog.percent}%` }} /></div>
      <p className="muted" data-testid="task-progress">{prog.done} of {prog.total} done</p>
      <TaskForm submitLabel="Add task" onSubmit={p.addTask} />
      {p.tasks.length === 0 ? <p className="muted">No tasks yet.</p> : (
        <ul className="tasks">
          {p.tasks.map((t) => (
            <li key={t.id} className={`task prio-${t.priority} ${t.status === 'done' ? 'is-done' : ''}`}>
              {editing === t.id ? (
                <TaskForm initial={t} submitLabel="Save" onCancel={() => setEditing(null)} onSubmit={(i) => { const e = p.editTask(t.id, i); if (!Object.keys(e).length) setEditing(null); return e; }} />
              ) : (
                <>
                  <div className="task-main">
                    <input type="checkbox" checked={t.status === 'done'} aria-label={`Mark "${t.title}" ${t.status === 'done' ? 'not done' : 'done'}`}
                      onChange={() => (t.status === 'done' ? p.changeStatus(t.id, 'todo') : p.finishTask(t.id))} />
                    <div>
                      <strong className="task-title">{t.title}</strong>
                      {t.description && <p className="muted small task-desc">{t.description}</p>}
                      <p className="small">
                        <span className="chip">{PRIORITY_LABEL[t.priority]}</span>
                        {t.dueDate && <span className={`chip ${isOverdue(t, today, nowTime) ? 'chip-over' : ''}`}>{isOverdue(t, today, nowTime) ? 'Overdue: ' : 'Due '}{t.dueDate}{t.dueTime ? ` ${t.dueTime}` : ''}</span>}
                      </p>
                    </div>
                  </div>
                  <div className="task-actions">
                    <select aria-label={`Status of "${t.title}"`} value={t.status} onChange={(e) => p.changeStatus(t.id, e.target.value as Task['status'])}>
                      {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                    </select>
                    <Button variant="secondary" onClick={() => setEditing(t.id)} aria-label={`Edit "${t.title}"`}>Edit</Button>
                    <Button variant="secondary" onClick={() => p.removeTask(t.id)} aria-label={`Delete "${t.title}"`}>Delete</Button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function HistoryCard() {
  const { history, now } = useProductivity();
  const today = localDate(now);
  const focusToday = history.filter((r) => r.type === 'focus' && r.completed && localDate(r.endedAt) === today).length;
  const recent = [...history].reverse().slice(0, 12);
  return (
    <Card title="Study history">
      <p data-testid="focus-today">{focusToday} focus {focusToday === 1 ? 'session' : 'sessions'} completed today</p>
      {recent.length === 0 ? <p className="muted">No completed sessions yet.</p> : (
        <ul className="history">
          {recent.map((r) => <li key={r.id}><span>{TYPE_LABEL[r.type]}</span><span>{fmtDur(r.durationSeconds)}</span><span className="muted">{new Date(r.endedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span></li>)}
        </ul>
      )}
    </Card>
  );
}

export default function Productivity() {
  return (
    <>
      <h1>Productivity</h1>
      <div className="grid"><TimerCard /><TasksCard /><HistoryCard /></div>
    </>
  );
}
