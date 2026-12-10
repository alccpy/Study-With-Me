import { useEffect, useRef, useState } from 'react';
import { embedSrc, parseEmbed, type Embed } from './embeds';

export type MediaKind = 'youtube' | 'spotify';
const NAME: Record<MediaKind, string> = { youtube: 'YouTube', spotify: 'Spotify' };

/**
 * Pop-up for an official YouTube or Spotify embed. The caller stops ambient sound and Lofi before opening it
 * and brings them back when it closes. The player is always fully visible (YouTube's terms forbid hiding or covering it),
 * and closing the pop-up removes the player, which stops it.
 */
export default function MediaDialog({ kind, onClose }: { kind: MediaKind; onClose: () => void }) {
  const [url, setUrl] = useState('');
  const [embed, setEmbed] = useState<Embed | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => opener?.focus?.();
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !box.current) return;
    const items = Array.from(box.current.querySelectorAll<HTMLElement>('input, button, iframe, a[href]')).filter((n) => !n.hasAttribute('disabled'));
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  const load = () => {
    const parsed = parseEmbed(url);
    if (!parsed) return setError('That is not a valid link.');
    if (parsed.kind !== kind) return setError(`Please paste a ${NAME[kind]} link.`);
    setError(null); setEmbed(parsed);
  };

  return (
    <div className="modal-backdrop">
      <div ref={box} className="modal" role="dialog" aria-modal="true" aria-labelledby="media-title" onKeyDown={onKey}>
        <div className="modal-head">
          <h2 id="media-title">{NAME[kind]}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
        <p className="muted small">Ambient sound and Lofi are paused while this window is open. They continue when you close it.</p>
        <form className="preset-form" onSubmit={(e) => { e.preventDefault(); load(); }}>
          <input ref={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder={`Paste a ${NAME[kind]} link`} aria-label={`${NAME[kind]} link`} />
          <button type="submit" className="btn btn-primary">Load</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {embed && (
          <iframe
            key={embedSrc(embed)} title={`${NAME[kind]} player`} src={embedSrc(embed)} className="media-frame"
            height={embed.kind === 'youtube' ? 270 : embed.type === 'track' || embed.type === 'episode' ? 152 : 352}
            allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups" loading="lazy"
          />
        )}
      </div>
    </div>
  );
}
