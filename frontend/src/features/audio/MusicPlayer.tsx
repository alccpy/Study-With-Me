import { useState } from 'react';
import { useLofi } from './AudioProvider';
import { useAudio } from './AudioProvider';

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * Floating player for the built-in Lofi playlist. It can minimise to a pill and keep playing.
 * YouTube and Spotify are not here: they open in a pop-up from the Study Room (see MediaDialog).
 */
export default function MusicPlayer() {
  const { engine, snap } = useAudio();
  const { lofi, snap: l } = useLofi();
  const [open, setOpen] = useState(false);
  const playing = l.state === 'playing';

  if (!open) {
    return (
      <div className="music-pill">
        <button type="button" className="btn btn-secondary" aria-label={playing ? 'Pause Lofi' : 'Play Lofi'} onClick={() => void lofi.toggle()}>{playing ? '⏸' : '▶'}</button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>🎵 {playing ? l.track.title : 'Lofi'}</button>
      </div>
    );
  }
  return (
    <section className="music-panel" aria-label="Lofi player">
      <div className="music-head">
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
