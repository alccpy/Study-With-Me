import { useState } from 'react';
import { Button, Card } from '../../components/ui';
import { useAudio } from './AudioProvider';
import { RAIN_LEVELS, SOURCES, type NameError } from './mixerState';

const ERR: Record<Exclude<NameError, null>, string> = {
  empty: 'Enter a name for the preset.', 'too-long': 'Preset names can be at most 40 characters.',
  duplicate: 'A preset with this name already exists.', limit: 'You can save at most 20 presets.',
};

export default function SoundStudio() {
  const { engine, snap, presets, savePreset, removePreset } = useAudio();
  const m = snap.mixer;
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);

  return (
    <>
      <h1>Sound Studio</h1>
      {snap.needsGesture && <p className="banner" role="status">Sound is waiting for your first click or key press (browsers block audio until then).</p>}
      <div className="grid">
        <Card title="Mixer">
          <div className="shuffle-row">
            <Button variant="secondary" onClick={() => engine.shuffle()}>🔀 Shuffle mix</Button>
            <span className="muted small">Not sure what to listen to? Shuffle picks a random mix of two or three sounds. Nothing plays until you choose.</span>
          </div>
          <label className="slider-row">Master volume
            <input type="range" min={0} max={1} step={0.01} value={m.master} aria-label="Master volume" onChange={(e) => engine.setMaster(+e.target.value)} />
            <span className="muted">{Math.round(m.master * 100)}%</span>
          </label>
          <div className="rain-levels" role="group" aria-label="Rain level">
            {RAIN_LEVELS.map((l, i) => (
              <button key={l} type="button" className="btn btn-secondary" aria-pressed={m.rainLevel === i} onClick={() => engine.setRain(i)}>{l}</button>
            ))}
          </div>
          <ul className="sources">
            {SOURCES.map((s) => {
              const st = m.sources[s.id];
              const on = s.id === 'rain' ? st.enabled && m.rainLevel > 0 : st.enabled;
              return (
                <li key={s.id}>
                  <span aria-hidden="true" className="src-icon">{s.icon}</span>
                  <span className="src-name">{s.label}</span>
                  <button type="button" className="btn btn-secondary" aria-pressed={on} aria-label={`${s.label} ${on ? 'on' : 'off'}`} onClick={() => engine.setEnabled(s.id, !on)}>{on ? 'On' : 'Off'}</button>
                  <input type="range" min={0} max={1} step={0.01} value={st.volume} aria-label={`${s.label} volume`} onChange={(e) => engine.setVolume(s.id, +e.target.value)} />
                </li>
              );
            })}
          </ul>
        </Card>
        <Card title="Presets">
          <form className="preset-form" onSubmit={(e) => { e.preventDefault(); const r = savePreset(name); setErr(r ? ERR[r] : null); if (!r) setName(''); }}>
            <input value={name} maxLength={60} placeholder="Preset name" aria-label="Preset name" onChange={(e) => setName(e.target.value)} />
            <Button type="submit">Save current mix</Button>
          </form>
          {err && <p className="error" role="alert">{err}</p>}
          {presets.length === 0 ? <p className="muted">No presets yet.</p> : (
            <ul className="presets">
              {presets.map((p) => (
                <li key={p.name}>
                  <span className="src-name">{p.name}</span>
                  <Button variant="secondary" onClick={() => engine.applyPreset(p)}>Apply</Button>
                  <Button variant="secondary" aria-label={`Delete ${p.name}`} onClick={() => removePreset(p.name)}>Delete</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
