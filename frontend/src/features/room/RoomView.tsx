import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../../app/SettingsContext';
import { MOODS, type Mood } from './moods';
import { RoomEngine, type CameraMode } from './RoomEngine';
import type { RoomInteractable } from './layout';

function webglAvailable(): boolean {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export default function RoomView() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<RoomEngine | null>(null);
  const { reducedMotion } = useSettings();
  const [nearby, setNearby] = useState<RoomInteractable | null>(null);
  const [msg, setMsg] = useState('');
  const [mood, setMood] = useState<Mood>('afternoon');
  const [cam, setCam] = useState<CameraMode>('overview');
  const [ok] = useState(webglAvailable);

  useEffect(() => {
    if (!ok || !canvas.current) return;
    let timer: number;
    const e = new RoomEngine(canvas.current, {
      onNearby: setNearby,
      onMessage: (m) => { setMsg(m); window.clearTimeout(timer); timer = window.setTimeout(() => setMsg(''), 2500); },
    });
    engine.current = e;
    const ro = new ResizeObserver(() => e.resize());
    ro.observe(canvas.current.parentElement!);
    return () => { ro.disconnect(); window.clearTimeout(timer); e.dispose(); engine.current = null; };
  }, [ok]);

  useEffect(() => { engine.current?.setReducedMotion(reducedMotion); }, [reducedMotion, ok]);

  if (!ok) return <div className="stage" role="alert">3D graphics (WebGL) are not available in this browser.</div>;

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
      </div>
      <p className="room-help">Move: W A S D or arrow keys · Interact: E or the button</p>
      {nearby && <button className="btn btn-primary room-prompt" onClick={() => engine.current?.interact()}>[E] {nearby.label}</button>}
      <p className="room-msg" role="status">{msg}</p>
    </div>
  );
}
