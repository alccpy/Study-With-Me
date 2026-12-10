import { createBuffers, createSource, TRIM, type Buffers, type SourceHandle } from './sources';
import {
  applyPreset, isAudible, normalizeMixer, setRainLevel, shuffleMix, SOURCE_IDS, volumeToGain, type MixerState, type Preset, type SourceId,
} from './mixerState';

export interface EngineSnapshot { mixer: MixerState; running: boolean; needsGesture: boolean }

const FADE = 0.35;          // seconds-ish time constant for all volume changes (no abrupt jumps)
const MUSIC_TRIM = 0.5;

/**
 * Web Audio mixer: ambient sources and the music bus both feed one master gain and a limiter, so the output never clips.
 * The AudioContext is created lazily and resumed from a user gesture, as browsers require.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  musicBus: GainNode | null = null;
  private ambientBus!: GainNode;
  private master!: GainNode;
  private limiter!: DynamicsCompressorNode;
  private analyser!: AnalyserNode;
  private bufs!: Buffers;
  private active = new Map<SourceId, { handle: SourceHandle; gain: GainNode }>();
  private listeners = new Set<() => void>();
  private mixer: MixerState;
  private held = false;
  private snap: EngineSnapshot;
  private scratch = new Float32Array(2048);

  constructor(initial: unknown) {
    this.mixer = normalizeMixer(initial);
    this.snap = this.makeSnap();
  }

  /* ---------- store API (for React) ---------- */
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;
  private makeSnap(): EngineSnapshot {
    const running = this.ctx?.state === 'running';
    return { mixer: this.mixer, running, needsGesture: !running && SOURCE_IDS.some((id) => isAudible(this.mixer, id)) };
  }
  private emit() { this.snap = this.makeSnap(); this.listeners.forEach((l) => l()); }

  /* ---------- context ---------- */
  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext({ latencyHint: 'playback' });
    this.ctx = ctx;
    this.ambientBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.master = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -14; this.limiter.knee.value = 6; this.limiter.ratio.value = 20;
    this.limiter.attack.value = 0.003; this.limiter.release.value = 0.25;
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048;
    this.ambientBus.connect(this.master); this.musicBus.connect(this.master);
    this.master.connect(this.limiter); this.limiter.connect(ctx.destination); this.limiter.connect(this.analyser);
    this.master.gain.value = volumeToGain(this.mixer.master);
    this.musicBus.gain.value = volumeToGain(this.mixer.musicVolume) * MUSIC_TRIM;
    this.bufs = createBuffers(ctx);
    ctx.addEventListener('statechange', () => { this.syncSources(); this.emit(); });
    return ctx;
  }
  /** Call from a user gesture (click / key press). Safe to call repeatedly. */
  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* still blocked */ } }
    this.syncSources(); this.emit();
  }

  /* ---------- mixer actions ---------- */
  private commit(next: MixerState) { this.mixer = next; this.syncSources(); this.applyGains(); this.emit(); }
  setMaster(v: number) { this.commit({ ...this.mixer, master: v }); }
  setMusicVolume(v: number) { this.commit({ ...this.mixer, musicVolume: v }); }
  setVolume(id: SourceId, v: number) { this.commit({ ...this.mixer, sources: { ...this.mixer.sources, [id]: { ...this.mixer.sources[id], volume: v } } }); }
  setEnabled(id: SourceId, on: boolean) {
    void this.unlock();
    let next = { ...this.mixer, sources: { ...this.mixer.sources, [id]: { ...this.mixer.sources[id], enabled: on } } };
    if (id === 'rain') next = setRainLevel(next, on ? (this.mixer.rainLevel || 2) : 0); // turning rain on picks a sensible level
    this.commit(next);
  }
  /** A random two- or three-sound mix. */
  shuffle(rng?: () => number) { void this.unlock(); this.commit(shuffleMix(this.mixer, rng)); }
  /**
   * Silences all ambient sound while something else (a YouTube or Spotify pop-up) has the floor.
   * The user's mix is kept; release() brings the same sounds back.
   */
  hold() { this.held = true; this.syncSources(); }
  release() { this.held = false; this.syncSources(); }
  setRain(level: number) { void this.unlock(); this.commit(setRainLevel(this.mixer, level)); }
  applyPreset(p: Preset) { void this.unlock(); this.commit(applyPreset(this.mixer, p)); }

  /* ---------- internals ---------- */
  private targetGain(id: SourceId) { return volumeToGain(this.mixer.sources[id].volume) * TRIM[id]; }
  private applyGains() {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    this.master.gain.setTargetAtTime(volumeToGain(this.mixer.master), t, FADE);
    this.musicBus!.gain.setTargetAtTime(volumeToGain(this.mixer.musicVolume) * MUSIC_TRIM, t, FADE);
    for (const [id, a] of this.active) a.gain.gain.setTargetAtTime(this.targetGain(id), t, FADE);
    this.active.get('rain')?.handle.setLevel?.(this.mixer.rainLevel);
    this.active.get('thunderstorm'); // thunderstorm carries its own fixed heavy rain
  }
  private syncSources() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    for (const id of SOURCE_IDS) {
      const want = !this.held && isAudible(this.mixer, id), cur = this.active.get(id);
      if (want && !cur) {
        const handle = createSource(id, ctx, this.bufs, this.mixer.rainLevel);
        const gain = ctx.createGain(); gain.gain.value = 0;
        handle.out.connect(gain); gain.connect(this.ambientBus);
        gain.gain.setTargetAtTime(this.targetGain(id), ctx.currentTime, FADE);
        this.active.set(id, { handle, gain });
      } else if (!want && cur) {
        this.active.delete(id);
        cur.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE * 0.7);
        window.setTimeout(() => { cur.handle.dispose(); cur.gain.disconnect(); }, 2200); // after the fade-out
      }
    }
  }

  /** Short two-note chime for finished sessions. Silent (and harmless) if audio has not been unlocked by a click yet. */
  playChime() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, level = volumeToGain(this.mixer.master) > 0 ? 0.22 : 0;
    [[659.25, 0], [880, 0.22]].forEach(([hz, dt]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = hz;
      g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(level, t + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 1.1);
      o.connect(g); g.connect(this.master); o.start(t + dt); o.stop(t + dt + 1.2);
      o.onended = () => { o.disconnect(); g.disconnect(); };
    });
  }

  /** Level of the final output (after the limiter). Used by tests and calibration. */
  getOutputLevel(): { rms: number; peak: number } {
    if (!this.ctx) return { rms: 0, peak: 0 };
    this.analyser.getFloatTimeDomainData(this.scratch);
    let sum = 0, peak = 0;
    for (const v of this.scratch) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    return { rms: Math.sqrt(sum / this.scratch.length), peak };
  }
  /** Raw output tap for offline analysis in tests. */
  get tap(): AudioNode | null { return this.limiter ?? null; }
}
