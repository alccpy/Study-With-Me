import { useCharacter } from '../character/CharacterProvider';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import { useSettings } from '../../app/SettingsContext';
import { useAudio } from '../audio/AudioProvider';
import { MEDIA_SITES, type MediaKind } from '../audio/mediaWindows';
import { BREEDS, CAT_VARIANTS, colorsFor, findVariant } from '../cat/variants';
import type { Needs } from '../cat/catSim';
import { useProductivity } from '../productivity/ProductivityProvider';
import { activityStatus, applyEvent, LiveRoom, type ConnState, type LivePlayer, type RoomEvent } from '../social/liveRoom';
import RoomTools from '../social/RoomTools';
import { getCatItems, getLayout, getRoomTheme } from '../furniture/furnitureApi';
import { getRoom } from '../social/socialApi';
import { isThemeId } from './themes';
import { flushCat, loadCat, MAX_CAT_NAME, validateCatName } from '../cat/storage';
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

const CONN_TEXT: Record<ConnState, string> = { connecting: 'Connecting…', live: 'Live', reconnecting: 'Reconnecting…', closed: 'Not connected' };
const STATUS_LABEL: Record<string, string> = { idle: 'here', focus: 'focusing', break: 'on a break' };

/** roomId is a shared room to join live; without it this is your personal room. */
export default function RoomView({ roomId = null, onRemoved }: { roomId?: string | null; onRemoved?: () => void }) {
  const { openMediaWindow, mediaOpen } = useAudio();
  const [mediaBlocked, setMediaBlocked] = useState<MediaKind | null>(null);
  const openMedia = (k: MediaKind) => setMediaBlocked(openMediaWindow(k) ? null : k);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<RoomEngine | null>(null);
  const { reducedMotion } = useSettings();
  const [nearby, setNearby] = useState<RoomInteractable | null>(null);
  const [msg, setMsg] = useState('');
  const [mood, setMood] = useState<Mood>('afternoon');
  const [cam, setCam] = useState<CameraMode>('overview');
  const [cat, setCat] = useState<CatInfo | null>(null);
  const [ok] = useState(webglAvailable);
  const { session } = useAuth();
  const uid = session?.id ?? '';
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const live = useRef<LiveRoom | null>(null);
  const bus = useRef(new Set<(e: RoomEvent) => void>());   // lets the room's tools hear the live events
  const [engineUp, setEngineUp] = useState(false);
  const [players, setPlayers] = useState<ReadonlyMap<string, LivePlayer>>(new Map());
  const [conn, setConn] = useState<ConnState>('closed');
  const playersRef = useRef<ReadonlyMap<string, LivePlayer>>(players);
  playersRef.current = players;
  const { timer } = useProductivity();
  const myStatus = activityStatus(timer);

  useEffect(() => {
    if (!ok || !canvas.current || !uid) return;
    let timer: number, alive = true, e: RoomEngine | null = null, ro: ResizeObserver | null = null;
    // The cat belongs to the account: load it first, so the room never flashes a different cat.
    void loadCat(uid).then((stored) => {
      if (!alive || !canvas.current) return;
      e = new RoomEngine(canvas.current, {
        onNearby: setNearby,
        onMessage: (m) => { setMsg(m); window.clearTimeout(timer); timer = window.setTimeout(() => setMsg(''), 2500); },
        onCat: setCat,
        onLocalMove: (x, z, h, m) => live.current?.sendMove(x, z, h, m),
        onLocalCat: (c) => live.current?.sendCat(c),
        onPetOther: (id) => live.current?.sendPet(id),
      }, stored, uid);
      engine.current = e;
      if (import.meta.env.DEV) (window as unknown as { __room?: RoomEngine }).__room = e;
      ro = new ResizeObserver(() => e?.resize());
      ro.observe(canvas.current.parentElement!);
      e.setReducedMotion(reducedMotion);
      setEngineUp(true);
    });
    return () => { alive = false; setEngineUp(false); ro?.disconnect(); window.clearTimeout(timer); e?.dispose(); engine.current = null; void flushCat(); };
    // reducedMotion is applied by the effect below; it must not rebuild the room
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, uid]);

  // Join the shared room's live channel; leave it when the room changes or this page closes.
  useEffect(() => {
    if (!roomId || !ok || !uid) return;
    const l = new LiveRoom(roomId, { onEvent: (e) => {
        setPlayers((p) => applyEvent(p, e, uid)); bus.current.forEach((f) => f(e));
        if (e.type === 'cat.interaction.started' && e.payload.ownerId === uid && e.payload.kind === 'pet') {
          const who = playersRef.current.get(e.senderId)?.displayName ?? 'Someone';
          engine.current?.petByOther(who);
        }
      }, onConn: setConn, onRemoved: () => onRemoved?.() });
    live.current = l; l.connect();
    return () => { l.close(); live.current = null; setPlayers(new Map()); };
    // onRemoved is read when it fires; a new function each render must not reconnect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, ok, uid]);
  useEffect(() => { if (conn === 'live') { live.current?.sendStatus(myStatus); engine.current?.announcePosition(); } }, [conn, myStatus, engineUp]);
  useEffect(() => {
    engine.current?.setRemotePlayers([...players.values()].map((p) => ({ id: p.id, name: p.displayName, x: p.x, z: p.z, heading: p.heading, moving: p.moving, status: p.status, look: p.look, cat: p.cat })));
  }, [players, engineUp]);

  useEffect(() => { engine.current?.setReducedMotion(reducedMotion); }, [reducedMotion, ok]);
  const { look: myLook } = useCharacter();
  useEffect(() => { if (myLook) engine.current?.setLook(myLook); }, [myLook, engineUp]);

  // What is equipped on your cat (food, water, toy). Your own cat only; the toy shows in your own view.
  useEffect(() => {
    if (!engineUp || !uid) return;
    let alive = true;
    void getCatItems().then((i) => { if (alive) engine.current?.setCatItems(i); }).catch(() => undefined);   // no cat saved yet: plain food and water
    return () => { alive = false; };
  }, [engineUp, uid]);

  // How the room looks: your own choice, or the look the host gave the shared room.
  useEffect(() => {
    if (!engineUp || !uid) return;
    let alive = true;
    const pick = roomId ? getRoom(roomId).then((r) => r.theme) : getRoomTheme().then((t) => t.theme);
    void pick.then((t) => { if (alive && isThemeId(t)) engine.current?.setTheme(t); }).catch(() => undefined);   // the study room is the fallback
    return () => { alive = false; };
  }, [engineUp, roomId, uid]);

  // Furniture: your own room's layout, or the shared room's (the host's). Loaded once the room is up, and again whenever the host changes it.
  useEffect(() => {
    if (!engineUp || !uid) return;
    let alive = true;
    const load = () => { void getLayout(roomId ? { kind: 'room', roomId } : { kind: 'personal' }).then((l) => { if (alive) engine.current?.setFurniture(l); }).catch(() => { /* the room still works without furniture */ }); };
    load();
    const hear = (e: RoomEvent) => { if (e.type === 'furniture.updated') load(); };
    bus.current.add(hear);
    return () => { alive = false; bus.current.delete(hear); };
  }, [engineUp, roomId, uid]);

  // Full screen: the room fills the screen and the music player, timer and notices stay on top of it. Esc or the button brings the page back.
  const [full, setFull] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const setFullScreen = useCallback((on: boolean) => {
    setFull(on); setToolsOpen(false);
    if (on) void document.documentElement.requestFullscreen?.().catch(() => undefined);   // if the browser refuses, the room still fills the window
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!full) return;
    document.documentElement.setAttribute('data-room-full', '');
    const onChange = () => { if (!document.fullscreenElement) setFull(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false); };
    document.addEventListener('fullscreenchange', onChange); window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('keydown', onKey);
      document.documentElement.removeAttribute('data-room-full');
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [full]);

  if (!ok) return <div className="stage" role="alert">3D graphics (WebGL) are not available in this browser.</div>;

  const variant = findVariant(cat?.variantId ?? 1);
  const near = !!cat?.nearCat;

  return (
    <div className="room-wrap">
    <div className="room">
      <canvas ref={canvas} className="room-canvas" aria-label="3D study room. Move with W A S D or the arrow keys, interact with E." />
      <div className="room-panel">
        {full && roomId && <button type="button" className="btn btn-secondary" aria-pressed={toolsOpen} onClick={() => setToolsOpen(!toolsOpen)}>{toolsOpen ? 'Hide room tools' : 'Room tools'}</button>}
        <button type="button" className="btn btn-secondary" aria-pressed={full} onClick={() => setFullScreen(!full)}>{full ? 'Exit full screen (Esc)' : '⛶ Full screen'}</button>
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
            <form className="cat-name" onSubmit={(ev) => { ev.preventDefault(); if (nameDraft !== null && !validateCatName(nameDraft)) { engine.current?.setCatName(nameDraft); setNameDraft(null); } }}>
              <label>Cat name
                <input value={nameDraft ?? cat.name} maxLength={MAX_CAT_NAME} onChange={(ev) => setNameDraft(ev.target.value)} />
              </label>
              <button className="btn btn-secondary" type="submit" disabled={nameDraft === null || !!validateCatName(nameDraft)}>Save name</button>
            </form>
          )}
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
        <span className="cat-state">{cat ? `${cat.name}: ${STATE_LABEL[cat.state]}` : 'Cat'}</span>
        <button className="btn btn-secondary" disabled={!near && !cat?.nearOther} onClick={() => engine.current?.petCat()}>{!near && cat?.nearOther ? `Pet ${cat.nearOther} (1)` : 'Pet (1)'}</button>
        <button className="btn btn-secondary" disabled={!near} onClick={() => engine.current?.feedCat()}>Feed (2)</button>
        <button className="btn btn-secondary" disabled={!near} onClick={() => engine.current?.waterCat()}>Water (3)</button>
        <button className="btn btn-secondary" aria-pressed={!!cat?.wandOn} onClick={() => engine.current?.toggleWand()}>{cat?.wandOn ? 'Put wand away (4)' : 'Cat wand (4)'}</button>
        {!near && !cat?.nearOther && <span className="muted small">Walk close to the cat to pet, feed or water it</span>}
      </div>
      <p className="room-help">Move: W A S D or arrows · Interact: E</p>
      <div className="media-bar" role="group" aria-label="Music services">
        {(['youtube', 'spotify'] as MediaKind[]).map((k) => (
          <button key={k} type="button" className="btn btn-secondary" aria-pressed={mediaOpen.includes(k)} aria-label={`Open ${MEDIA_SITES[k].name} in a new window`} onClick={() => openMedia(k)}>
            {k === 'youtube' ? '📺' : '🎧'} {MEDIA_SITES[k].name}{mediaOpen.includes(k) ? ' (open)' : ''}
          </button>
        ))}
        {mediaOpen.length > 0 && <span className="muted small">Game sound is paused until you close the window.</span>}
        {mediaBlocked && <span className="error small" role="alert">Your browser blocked the {MEDIA_SITES[mediaBlocked].name} window. Allow pop-ups for this site and try again.</span>}
      </div>
      {nearby && <button className="btn btn-primary room-prompt" onClick={() => engine.current?.interact()}>[E] {nearby.label}</button>}
      <p className="room-msg" role="status">{msg}</p>
    </div>
    {roomId && (
      // Under the room in the page (so the page scrolls to it); in full screen it becomes a drawer over the room, opened with the "Room tools" button.
      <div className={`room-extras${full ? ' in-full' : ''}${toolsOpen ? ' open' : ''}`}>
        {full && <button type="button" className="btn btn-secondary room-extras-close" onClick={() => setToolsOpen(false)}>Close</button>}
        {roomId && (
          <section className="live-panel" aria-label="People in this room">
            <b>{CONN_TEXT[conn]}</b>
            <ul>
              <li>You · {STATUS_LABEL[myStatus]}</li>
              {[...players.values()].map((p) => <li key={p.id}>{p.displayName} · {STATUS_LABEL[p.status]}</li>)}
            </ul>
          </section>
        )}
        {roomId && <RoomTools roomId={roomId} me={uid} conn={conn} bus={bus} />}
      </div>
    )}
    </div>
  );
}
