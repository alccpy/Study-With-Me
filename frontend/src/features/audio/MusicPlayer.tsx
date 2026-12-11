import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { clampPos, loadPos, savePos, type Pos } from './dragPosition';
import { useLofi } from './AudioProvider';
import { useAudio } from './AudioProvider';

/** Lets the player be dragged (or moved with the arrow keys) to anywhere in the window. The spot is remembered. */
function useDraggable(deps: unknown[]) {
  const ref = useRef<HTMLDivElement & HTMLElement>(null);
  const [pos, setPos] = useState<Pos | null>(() => loadPos());
  const drag = useRef<{ dx: number; dy: number } | null>(null);

  const fit = useCallback((p: Pos): Pos => {
    const el = ref.current;
    if (!el) return p;
    return clampPos(p, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
  }, []);

  useEffect(() => {
    const keepInside = () => setPos((p) => (p ? fit(p) : p));
    keepInside();
    window.addEventListener('resize', keepInside);
    return () => window.removeEventListener('resize', keepInside);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, ...deps]);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || e.button !== 0) return;
    const r = el.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    setPos(fit({ left: e.clientX - d.dx, top: e.clientY - d.dy }));
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    setPos((p) => { savePos(p); return p; });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const step = e.shiftKey ? 80 : 20;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = move[e.key];
    if (!m || !ref.current) return;
    e.preventDefault();
    const r = ref.current.getBoundingClientRect();
    const next = fit({ left: r.left + m[0], top: r.top + m[1] });
    setPos(next);
    savePos(next);
  };
  const reset = () => { setPos(null); savePos(null); };

  const style: CSSProperties | undefined = pos ? { left: pos.left, top: pos.top, bottom: 'auto' } : undefined;
  return { ref, style, moved: pos !== null, reset, handle: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onKeyDown } };
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Floating player for the built-in Lofi playlist. It can minimise to a pill and keep playing.
 * YouTube and Spotify are not here: they open in their own browser window from the Study Room (see mediaWindows).
 */
export default function MusicPlayer() {
  const { engine, snap } = useAudio();
  const { lofi, snap: l } = useLofi();
  const [open, setOpen] = useState(false);
  const playing = l.state === 'playing';
  const move = useDraggable([open]);
  const grip = (
    <button type="button" className="music-grip" aria-label="Move the music player. Drag it, or use the arrow keys." title="Drag to move" {...move.handle} onDoubleClick={move.reset}>⠿</button>
  );

  if (!open) {
    return (
      <div className="music-pill" ref={move.ref} style={move.style}>
        {grip}
        <button type="button" className="btn btn-secondary" aria-label={playing ? 'Pause Lofi' : 'Play Lofi'} onClick={() => void lofi.toggle()}>{playing ? '⏸' : '▶'}</button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>🎵 {playing ? l.track.title : 'Lofi'}</button>
      </div>
    );
  }
  return (
    <section className="music-panel" aria-label="Lofi player" ref={move.ref} style={move.style}>
      <div className="music-head">
        {grip}
        <strong>Lofi</strong>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Minimize</button>
      </div>
      <p className="track"><strong>{l.track.title}</strong> <span className="muted">{fmt(l.elapsed)} / {fmt(l.duration)}</span></p>
      <div className="music-controls">
        <button type="button" className="btn btn-secondary" aria-label="Previous track" onClick={() => lofi.prev()}>⏮</button>
        <button type="button" className="btn btn-primary" aria-label={playing ? 'Pause' : 'Play'} onClick={() => void lofi.toggle()}>{playing ? '⏸ Pause' : '▶ Play'}</button>
        <button type="button" className="btn btn-secondary" aria-label="Next track" onClick={() => lofi.next()}>⏭</button>
        <button type="button" className="btn btn-secondary" aria-pressed={l.shuffle} onClick={() => lofi.setShuffle(!l.shuffle)}>🔀 Shuffle</button>
      </div>
      <label className="slider-row">Music volume
        <input type="range" min={0} max={1} step={0.01} value={snap.mixer.musicVolume} aria-label="Music volume" onChange={(e) => engine.setMusicVolume(+e.target.value)} />
      </label>
      <p className="muted small">Original tracks generated in the app. They need no licence.</p>
    </section>
  );
}
