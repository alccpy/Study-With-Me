import { useState } from 'react';
import { useAudio, useLofi } from './AudioProvider';
import { embedSrc, parseEmbed, type Embed } from './embeds';

type Tab = 'lofi' | 'youtube' | 'spotify';
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Floating music player. Only the built-in Lofi player can truly minimise: YouTube's terms forbid hiding an embedded player. */
export default function MusicPlayer() {
  const { engine, snap } = useAudio();
  const { lofi, snap: l } = useLofi();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('lofi');
  const [url, setUrl] = useState('');
  const [embed, setEmbed] = useState<Embed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const playing = l.state === 'playing';

  if (!open) {
    return (
      <div className="music-pill">
        <button type="button" className="btn btn-secondary" aria-label={playing ? 'Pause Lofi' : 'Play Lofi'} onClick={() => void lofi.toggle()}>{playing ? '⏸' : '▶'}</button>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>🎵 {playing ? l.track.title : 'Music'}</button>
      </div>
    );
  }

  const submit = (kind: 'youtube' | 'spotify') => {
    const e = parseEmbed(url);
    if (!e) return setError('That is not a valid link.');
    if (e.kind !== kind) return setError(`Please paste a ${kind === 'youtube' ? 'YouTube' : 'Spotify'} link.`);
    setError(null); setEmbed(e);
    if (playing) lofi.pause(); // one source of music at a time
  };

  return (
    <section className="music-panel" aria-label="Music player">
      <div className="music-head">
        <div role="tablist" aria-label="Music source">
          {(['lofi', 'youtube', 'spotify'] as Tab[]).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} className="btn btn-secondary" onClick={() => { setTab(t); setError(null); }}>{t === 'lofi' ? 'Lofi' : t === 'youtube' ? 'YouTube' : 'Spotify'}</button>
          ))}
        </div>
        {tab === 'lofi' && <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Minimize</button>}
      </div>

      {tab === 'lofi' && (
        <div>
          <p className="track"><strong>{l.track.title}</strong> <span className="muted">{fmt(l.elapsed)} / {fmt(l.duration)}</span></p>
          <div className="music-controls">
            <button type="button" className="btn btn-secondary" aria-label="Previous track" onClick={() => lofi.prev()}>⏮</button>
            <button type="button" className="btn btn-primary" aria-label={playing ? 'Pause' : 'Play'} onClick={() => void lofi.toggle()}>{playing ? '⏸ Pause' : '▶ Play'}</button>
            <button type="button" className="btn btn-secondary" aria-label="Next track" onClick={() => lofi.next()}>⏭</button>
          </div>
          <label className="slider-row">Music volume
            <input type="range" min={0} max={1} step={0.01} value={snap.mixer.musicVolume} aria-label="Music volume" onChange={(e) => engine.setMusicVolume(+e.target.value)} />
          </label>
          <p className="muted small">Original tracks generated in the app. Not a licensed recording library.</p>
        </div>
      )}

      {tab !== 'lofi' && (
        <div>
          <form className="preset-form" onSubmit={(e) => { e.preventDefault(); submit(tab); }}>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={tab === 'youtube' ? 'Paste a YouTube link' : 'Paste a Spotify link'} aria-label={`${tab} link`} />
            <button type="submit" className="btn btn-primary">Load</button>
          </form>
          {error && <p className="error" role="alert">{error}</p>}
          {embed && embed.kind === tab && (
            <>
              <iframe
                key={embedSrc(embed)} title={`${tab} player`} src={embedSrc(embed)}
                width={300} height={tab === 'youtube' ? 220 : 152}
                allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" loading="lazy"
              />
              <div><button type="button" className="btn btn-secondary" onClick={() => setEmbed(null)}>Close player</button></div>
            </>
          )}
          <p className="muted small">The video player must stay visible while playing, so it cannot be minimised.</p>
        </div>
      )}
    </section>
  );
}
