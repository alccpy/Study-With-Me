import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../../app/SettingsContext';
import { useAudio } from '../audio/AudioProvider';
import MediaDialog, { type MediaKind } from '../audio/MediaDialog';
import { BREEDS, CAT_VARIANTS, colorsFor, findVariant } from '../cat/variants';
import type { Needs } from '../cat/catSim';
import { MOODS, type Mood } from './moods';
import { RoomEngine, type CameraMode, type CatInfo } from './RoomEngine';
import type { RoomInteractable } from './layout';

function webglAvailable(): boolean {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

const STATE_LABEL: Record<string, string> = {
  IDLE: 'Relaxing', WALKING: 'Walking', SITTING: 'Sitting', SLEEPING: 'Sleeping', EATING: 'Eating', DRINKING: 'Drinking',
  GROOMING: 'Grooming', STRETCHING: 'Stretching', SCRATCHING: 'Scratching', PLAYING: 'Playing', SEEKING_ATTENTION: 'Wants attention', BEING_PETTED: 'Being petted',
};
const NEEDS: { key: keyof Needs; label: string }[] = [
  { key: 'hunger', label: 'Hunger' }, { key: 'thirst', label: 'Thirst' }, { key: 'energy', label: 'Energy' },
  { key: 'happiness', label: 'Happiness' }, { key: 'playfulness', label: 'Playfulness' },
];

export default function RoomView() {
  const { holdMedia, releaseMedia } = useAudio();
  const [media, setMedia] = useState<MediaKind | null>(null);
  const openMedia = (k: MediaKind) => { holdMedia(); setMedia(k); };
  const closeMedia = () => { setMedia(null); releaseMedia(); };
  useEffect(() => releaseMedia, [releaseMedia]);   // leaving the room with a pop-up open brings the sound back
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<RoomEngine | null>(null);
  const { reducedMotion } = useSettings();
  const [nearby, setNearby] = useState<RoomInteractable | null>(null);
  const [msg, setMsg] = useState('');
  const [mood, setMood] = useState<Mood>('afternoon');
  const [cam, setCam] = useState<CameraMode>('overview');
  const [cat, setCat] = useState<CatInfo | null>(null);
  const [ok] = useState(webglAvailable);

  useEffect(() => {
    if (!ok || !canvas.current) return;
    let timer: number;
    const e = new RoomEngine(canvas.current, {
      onNearby: setNearby,
      onMessage: (m) => { setMsg(m); window.clearTimeout(timer); timer = window.setTimeout(() => setMsg(''), 2500); },
      onCat: setCat,
    });
    engine.current = e;
    if (import.meta.env.DEV) (window as unknown as { __room?: RoomEngine }).__room = e;
    const ro = new ResizeObserver(() => e.resize());
    ro.observe(canvas.current.parentElement!);
    return () => { ro.disconnect(); window.clearTimeout(timer); e.dispose(); engine.current = null; };
  }, [ok]);

  useEffect(() => { engine.current?.setReducedMotion(reducedMotion); }, [reducedMotion, ok]);

  if (!ok) return <div className="stage" role="alert">3D graphics (WebGL) are not available in this browser.</div>;

  const variant = findVariant(cat?.variantId ?? 1);
  const near = !!cat?.nearCat;

  return (
    <div className="room">
      <canvas ref={canvas} className="room-canvas" aria-label="3D study room. Move with W A S D or the arrow keys, interact with E." />
      <div className="room-panel">
        <label>Lighting
          <select value={mood} onChange={(e) => { const m = e.target.value as Mood; setMood(m); engine.current?.setMood(m); }}>
            {(Object.keys(MOODS) as Mood[]).map((m) => <option key={m} value={m}>{MOODS[m].label}</option>)}
          </select>
        </label>
        <label>Camera
          <select value={cam} onChange={(e) => { const c = e.target.value as CameraMode; setCam(c); engine.current?.setCameraMode(c); }}>
            <option value="overview">Room overview</option><option value="follow">Follow player</option>
          </select>
        </label>
        <details className="cat-details">
          <summary>Cat appearance and needs</summary>
          <label>Breed
            <select value={variant.breed} onChange={(e) => engine.current?.setCatVariant(colorsFor(e.target.value)[0].id)}>
              {BREEDS.map((b) => <option key={b}>{b}</option>)}
            </select>
          </label>
          <label>Colour
            <select value={variant.id} onChange={(e) => engine.current?.setCatVariant(+e.target.value)}>
              {colorsFor(variant.breed).map((v) => <option key={v.id} value={v.id}>{v.color}</option>)}
            </select>
          </label>
          <p className="muted small">Variant {variant.id} of {CAT_VARIANTS.length}</p>
          {cat && (
            <ul className="needs" aria-label="Cat needs">
              {NEEDS.map((n) => (
                <li key={n.key}>
                  <span>{n.label}</span>
                  <meter min={0} max={100} low={35} optimum={100} value={cat.needs[n.key]} aria-label={n.label} />
                  <b>{Math.round(cat.needs[n.key])}</b>
                </li>
              ))}
              <li><span>Food bowl</span><meter min={0} max={100} value={cat.food} aria-label="Food bowl" /><b>{Math.round(cat.food)}</b></li>
              <li><span>Water bowl</span><meter min={0} max={100} value={cat.water} aria-label="Water bowl" /><b>{Math.round(cat.water)}</b></li>
            </ul>
          )}
        </details>
      </div>
      <div className="cat-bar" role="group" aria-label="Cat actions">
        <span className="cat-state">{cat ? `Cat: ${STATE_LABEL[cat.state]}` : 'Cat'}</span>
        <button className="btn btn-secondary" disabled={!near} onClick={() => engine.current?.petCat()}>Pet (1)</button>
        <button className="btn btn-secondary" disabled={!near} onClick={() => engine.current?.feedCat()}>Feed (2)</button>
        <button className="btn btn-secondary" disabled={!near} onClick={() => engine.current?.waterCat()}>Water (3)</button>
        <button className="btn btn-secondary" aria-pressed={!!cat?.wandOn} onClick={() => engine.current?.toggleWand()}>{cat?.wandOn ? 'Put wand away (4)' : 'Cat wand (4)'}</button>
        {!near && <span className="muted small">Walk close to the cat to pet, feed or water it</span>}
      </div>
      <p className="room-help">Move: W A S D or arrows · Interact: E</p>
      <div className="media-bar" role="group" aria-label="Music services">
        <button type="button" className="btn btn-secondary" aria-label="Open YouTube" onClick={() => openMedia('youtube')}>📺 YouTube</button>
        <button type="button" className="btn btn-secondary" aria-label="Open Spotify" onClick={() => openMedia('spotify')}>🎧 Spotify</button>
      </div>
      {media && <MediaDialog kind={media} onClose={closeMedia} />}
      {nearby && <button className="btn btn-primary room-prompt" onClick={() => engine.current?.interact()}>[E] {nearby.label}</button>}
      <p className="room-msg" role="status">{msg}</p>
    </div>
  );
}
