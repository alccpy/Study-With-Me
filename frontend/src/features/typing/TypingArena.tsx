import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card } from '../../components/ui';
import { LANGUAGES, LANGUAGE_LABEL, LEVELS, LEVEL_LABEL, type Difficulty, type Language } from './passages';
import { buildText, isModeAvailable, MODES, MODE_HELP, MODE_LABEL, type TypingMode } from './typingText';
import { blur, charState, computeStats, createState, elapsedMs, focus, input, tick, type TypingState } from './typingEngine';
import { addAttempt, compareToBest, makeAttempt, personalBest, type Attempt, type Category } from './typingHistory';
import { ROWS, keyFor } from './keyboard';
import { useAuth } from '../../app/AuthContext';
import { fetchAttempts } from '../../services/dataApi';
import { newUuid } from '../../services/uuid';
import { enqueue, flushAttempts, loadHistory, saveHistory, unsent } from './typingSync';

const newId = newUuid;
const fmt = (n: number) => n.toFixed(1);
const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

interface Run { id: string; state: TypingState }
function newRun(cat: Category): Run {
  const t = buildText(cat);
  return { id: newId(), state: createState(t.text, t.limitMs) };
}

function Keyboard({ next }: { next: string | undefined }) {
  const target = keyFor(next);
  return (
    <div className="kbd" aria-hidden="true" data-testid="keyboard">
      {ROWS.map((row, r) => (
        <div className="kbd-row" key={r}>
          {row.map((k) => {
            const hot = target && (target.key === k || (target.shift && k === 'Shift'));
            return <span key={k} className={`key ${k.length > 1 ? 'key-wide' : ''} ${k === 'Space' ? 'key-space' : ''} ${hot ? 'key-hot' : ''}`}>{k === 'Space' ? '' : k}</span>;
          })}
        </div>
      ))}
    </div>
  );
}

export default function TypingArena() {
  const [mode, setMode] = useState<TypingMode>('time');
  const [difficulty, setDifficulty] = useState<Difficulty>('beginner');
  const [language, setLanguage] = useState<Language>('python');
  const category: Category = useMemo(() => ({ mode, difficulty, language: difficulty === 'programming' ? language : null }), [mode, difficulty, language]);
  const { session } = useAuth();
  const uid = session?.id ?? 'anon';
  const [history, setHistory] = useState<Attempt[]>(() => loadHistory(uid));
  const [run, setRun] = useState<Run>(() => newRun({ mode: 'time', difficulty: 'beginner', language: null }));
  const [now, setNow] = useState(() => Date.now());
  const [result, setResult] = useState<{ attempt: Attempt; previous: Attempt | null; isNewBest: boolean } | null>(null);
  const passageRef = useRef<HTMLDivElement>(null), area = useRef<HTMLTextAreaElement>(null), recorded = useRef<string | null>(null), historyRef = useRef(history);
  historyRef.current = history;
  const s = run.state;

  const restart = useCallback((cat: Category = category) => {
    setRun(newRun(cat)); setResult(null); recorded.current = null; setNow(Date.now());
    window.setTimeout(() => area.current?.focus(), 0);
  }, [category]);
  const changeConfig = (m: TypingMode, d: Difficulty, l: Language) => {
    const mm = isModeAvailable(m, d) ? m : 'paragraph';
    setMode(mm); setDifficulty(d); setLanguage(l);
    restart({ mode: mm, difficulty: d, language: d === 'programming' ? l : null });
  };

  // Clock: keeps the displayed time moving and ends a timed challenge when it expires.
  useEffect(() => {
    if (s.status !== 'running') return;
    const id = window.setInterval(() => { const t = Date.now(); setNow(t); setRun((r) => { const n = tick(r.state, t); return n === r.state ? r : { ...r, state: n }; }); }, 100);
    return () => window.clearInterval(id);
  }, [s.status]);

  // Results are saved to the account. If the connection fails they stay queued and are retried.
  const retry = useRef<number | null>(null);
  const scheduleRetry = useCallback(() => {
    if (retry.current != null) return;
    retry.current = window.setTimeout(() => { retry.current = null; void flushAttempts(uid).then((ok) => { if (!ok) scheduleRetry(); }); }, 30000);
  }, [uid]);
  useEffect(() => {
    let cancelled = false;
    void flushAttempts(uid).then((ok) => { if (!ok) scheduleRetry(); });
    fetchAttempts().then((server) => {
      if (cancelled) return;
      const have = new Set(server.map((a) => a.id));
      const merged = [...server, ...unsent(uid).filter((a) => !have.has(a.id))].sort((x, y) => x.completedAt - y.completedAt).slice(-200);
      setHistory(merged); saveHistory(uid, merged);
    }).catch(() => { /* offline: keep the browser copy */ });
    return () => { cancelled = true; if (retry.current != null) { window.clearTimeout(retry.current); retry.current = null; } };
  }, [uid, scheduleRetry]);

  // Save the attempt exactly once when the challenge ends.
  useEffect(() => {
    if (s.status !== 'finished' || recorded.current === run.id || s.keystrokes === 0) return;
    recorded.current = run.id;
    const t = Date.now(), st = computeStats(s, t);
    const attempt = makeAttempt(run.id, t, category, st);
    const cmp = compareToBest(historyRef.current, attempt);
    const next = addAttempt(historyRef.current, attempt);
    setHistory(next); saveHistory(uid, next); setResult({ attempt, ...cmp });
    enqueue(uid, attempt); void flushAttempts(uid).then((ok) => { if (!ok) scheduleRetry(); });
  }, [s, run.id, category, uid, scheduleRetry]);

  const stats = computeStats(s, now);
  const best = personalBest(history, category);
  const finished = s.status === 'finished';
  const remaining = s.limitMs != null ? s.limitMs - elapsedMs(s, now) : null;
  const apply = (fn: (st: TypingState, t: number) => TypingState) => { const t = Date.now(); setNow(t); setRun((r) => ({ ...r, state: fn(r.state, t) })); };

  // keep the character being typed in view inside the scrolling passage
  useEffect(() => { passageRef.current?.querySelector('.ch-current')?.scrollIntoView({ block: 'nearest' }); }, [s.typed.length, run.id]);

  const chars = useMemo(() => Array.from(s.target), [s.target]);
  return (
    <>
      <h1>Typing Arena</h1>
      <div className="typing-layout">
        <Card title="Practice">
          <div role="tablist" aria-label="Mode" className="tabs">
            {MODES.map((m) => (
              <button key={m} role="tab" type="button" className="btn btn-secondary" aria-selected={mode === m} disabled={!isModeAvailable(m, difficulty)}
                title={!isModeAvailable(m, difficulty) ? 'Not available for Programming' : undefined} onClick={() => changeConfig(m, difficulty, language)}>{MODE_LABEL[m]}</button>
            ))}
          </div>
          <p className="muted small">{MODE_HELP[mode]} The timer starts with your first key.</p>
          <div className="settings-row">
            <label className="num-field">Difficulty
              <select value={difficulty} onChange={(e) => changeConfig(mode, e.target.value as Difficulty, language)}>
                {LEVELS.map((d) => <option key={d} value={d}>{LEVEL_LABEL[d]}</option>)}
              </select>
            </label>
            {difficulty === 'programming' && (
              <label className="num-field">Language
                <select value={language} onChange={(e) => changeConfig(mode, difficulty, e.target.value as Language)}>
                  {LANGUAGES.map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
                </select>
              </label>
            )}
            {mode === 'time' && <span className="num-field">Duration<strong>30 seconds</strong></span>}
          </div>
          {best && <p className="muted small" data-testid="best-line">Personal best here: {mode === 'accuracy' ? `${best.accuracy.toFixed(1)}% accuracy` : `${fmt(best.netWpm)} net WPM`}</p>}
        </Card>

        <Card title={finished ? 'Results' : 'Type here'}>
          <div className="live" aria-label="Live statistics" data-testid="live">
            <span><b data-testid="live-net">{fmt(stats.netWpm)}</b> net WPM</span>
            <span><b>{fmt(stats.rawWpm)}</b> raw WPM</span>
            <span><b>{Math.round(stats.cpm)}</b> CPM</span>
            <span><b data-testid="live-acc">{stats.accuracy.toFixed(1)}%</b> accuracy</span>
            <span><b data-testid="live-err">{stats.errors}</b> errors</span>
            <span><b data-testid="live-time">{remaining != null ? clock(remaining) : clock(stats.elapsedMs).replace(/^/, '')}</b> {remaining != null ? 'left' : 'elapsed'}</span>
          </div>
          <div className="bar" role="progressbar" aria-label="Progress through the text" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(stats.progress * 100)}><div style={{ width: `${Math.round(stats.progress * 100)}%` }} /></div>

          <div ref={passageRef} className={`passage ${s.status === 'paused' ? 'is-paused' : ''}`} onClick={() => area.current?.focus()} data-testid="passage">
            <p className="passage-text" aria-label="Text to type" lang={difficulty === 'programming' ? 'en' : undefined}>
              {chars.map((c, i) => <span key={i} className={`ch ch-${charState(s, i)}`}>{c === '\n' ? '↵\n' : c}</span>)}
            </p>
            <textarea ref={area} className="typing-input" value={s.typed} disabled={finished} aria-label="Typing input. Type the text shown above."
              autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} rows={1}
              onChange={(e) => apply((st, t) => input(st, e.target.value.replace(/\r\n?/g, '\n'), t))}
              onBlur={() => apply(blur)} onFocus={() => apply(focus)}
              onPaste={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()} onCut={(e) => e.preventDefault()} />
            {s.status === 'paused' && <div className="paused-note" role="status">Paused. Click here or press a key to continue.</div>}
            {s.status === 'idle' && <div className="idle-note muted small">Click the text and start typing.</div>}
          </div>

          <div className="timer-actions"><Button variant="secondary" onClick={() => restart()}>{finished ? 'New text' : 'Restart'}</Button></div>

          {finished && result && (
            <section className="results" aria-label="Results" data-testid="results">
              <p className="headline">{result.isNewBest ? (result.previous ? 'New personal best!' : 'First result recorded.') : 'Result recorded.'}</p>
              <dl>
                <div><dt>Net WPM</dt><dd data-testid="res-net">{fmt(result.attempt.netWpm)}</dd></div>
                <div><dt>Raw WPM</dt><dd>{fmt(result.attempt.rawWpm)}</dd></div>
                <div><dt>Accuracy</dt><dd data-testid="res-acc">{result.attempt.accuracy.toFixed(1)}%</dd></div>
                <div><dt>CPM</dt><dd>{Math.round(result.attempt.cpm)}</dd></div>
                <div><dt>Errors made</dt><dd>{result.attempt.errors}</dd></div>
                <div><dt>Correct characters</dt><dd>{result.attempt.correctCharacters}</dd></div>
                <div><dt>Incorrect characters</dt><dd>{result.attempt.incorrectCharacters}</dd></div>
                <div><dt>Consistency</dt><dd>{result.attempt.consistency == null ? 'Too short to measure' : `${result.attempt.consistency.toFixed(0)}%`}</dd></div>
              </dl>
              <p data-testid="pb-compare">
                {result.previous
                  ? `Previous best: ${mode === 'accuracy' ? `${result.previous.accuracy.toFixed(1)}% accuracy` : `${fmt(result.previous.netWpm)} net WPM`}.`
                  : 'No earlier result in this category to compare with.'}
              </p>
            </section>
          )}
          <Keyboard next={finished ? undefined : s.target[s.typed.length]} />
        </Card>

        <Card title="History">
          {history.length === 0 ? <p className="muted">No results yet.</p> : (
            <ul className="history" data-testid="history">
              {[...history].reverse().slice(0, 10).map((a) => (
                <li key={a.id}>
                  <span>{MODE_LABEL[a.mode]} · {LEVEL_LABEL[a.difficulty]}{a.language ? ` · ${LANGUAGE_LABEL[a.language]}` : ''}</span>
                  <span>{fmt(a.netWpm)} WPM · {a.accuracy.toFixed(1)}%</span>
                  <span className="muted">{new Date(a.completedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
