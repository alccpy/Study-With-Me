import type { AudioEngine } from './audioEngine';
import { barSeconds, midiToHz, scheduleBar, trackSeconds, TRACKS, type LofiTrack, type NoteEvent } from './lofi';

export type PlayState = 'stopped' | 'playing' | 'paused';
export interface LofiSnapshot { state: PlayState; track: LofiTrack; elapsed: number; duration: number; shuffle: boolean }

/** Plays the generated Lofi playlist through the engine's music bus. Notes are scheduled a little ahead of time. */
export class LofiPlayer {
  private state: PlayState = 'stopped';
  private index = 0;
  private bar = 0;
  private nextBarTime = 0;
  private timer = 0;
  private out: GainNode | null = null;
  private crackle: { stop(): void } | null = null;
  private snap: LofiSnapshot;
  private listeners = new Set<() => void>();
  private reverb: ConvolverNode | null = null;
  private tick = 0;
  private shuffleOn = false;
  private played: number[] = [];   // tracks played before the current one (for Previous while shuffling)

  constructor(private engine: AudioEngine) { this.snap = this.makeSnap(); }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getSnapshot = () => this.snap;
  private makeSnap(): LofiSnapshot {
    const track = TRACKS[this.index], ctx = this.engine.ctx;
    const elapsed = this.state === 'stopped' || !ctx ? 0 : Math.max(0, Math.min(trackSeconds(track), this.bar * barSeconds(track) + Math.max(0, ctx.currentTime - (this.nextBarTime - barSeconds(track))) ));
    return { state: this.state, track, elapsed, duration: trackSeconds(track), shuffle: this.shuffleOn };
  }
  private emit() { this.snap = this.makeSnap(); this.listeners.forEach((l) => l()); }

  async play() {
    await this.engine.unlock();
    const ctx = this.engine.ctx!;
    if (ctx.state !== 'running') return;
    if (!this.out) {
      this.out = ctx.createGain(); this.out.gain.value = 0;
      const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 7500; // dusty top end
      this.out.connect(tone); tone.connect(this.engine.musicBus!);
      this.reverb = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; }
      this.reverb.buffer = ir;
      const wet = ctx.createGain(); wet.gain.value = 0.28;
      this.reverb.connect(wet); wet.connect(this.out);
    }
    this.startCrackle(ctx);
    this.out.gain.cancelScheduledValues(ctx.currentTime);
    this.out.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
    if (this.state === 'stopped') { this.bar = 0; if (this.shuffleOn) this.index = this.randomOther(); }
    this.nextBarTime = ctx.currentTime + 0.12;
    this.state = 'playing';
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 40);
    this.schedule();
    this.emit();
  }
  pause() {
    const ctx = this.engine.ctx;
    if (!ctx || this.state !== 'playing') return;
    this.state = 'paused';
    window.clearInterval(this.timer);
    this.out?.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    this.crackle?.stop(); this.crackle = null;
    this.emit();
  }
  toggle() { return this.state === 'playing' ? (this.pause(), Promise.resolve()) : this.play(); }
  setShuffle(on: boolean) { this.shuffleOn = on; this.emit(); }
  private randomOther() { return (this.index + 1 + Math.floor(Math.random() * (TRACKS.length - 1))) % TRACKS.length; }
  private following() { return this.shuffleOn ? this.randomOther() : (this.index + 1) % TRACKS.length; }
  next() { this.jump(this.following()); }
  prev() {
    if (this.state === 'playing' && this.snap.elapsed > 3) this.jump(this.index, false);
    else if (this.shuffleOn && this.played.length) this.jump(this.played.pop()!, false);
    else this.jump((this.index - 1 + TRACKS.length) % TRACKS.length, false);
  }
  private jump(i: number, remember = true) {
    if (remember && i !== this.index) this.played = [...this.played, this.index].slice(-20);
    this.index = i; this.bar = 0;
    this.emit();
  }

  /* ---------- scheduling ---------- */
  private schedule() {
    const ctx = this.engine.ctx!;
    while (this.nextBarTime < ctx.currentTime + 0.4) {
      const track = TRACKS[this.index];
      for (const e of scheduleBar(track, this.bar)) this.play1(e, this.nextBarTime + e.time);
      this.nextBarTime += barSeconds(track);
      this.bar++;
      if (this.bar >= track.bars) {   // the track is over: move on to the next one (random while shuffling)
        this.played = [...this.played, this.index].slice(-20); this.index = this.following(); this.bar = 0;
      }
    }
    if (++this.tick % 12 === 0) this.emit(); // ~2x a second for the progress display
  }
  private play1(e: NoteEvent, t: number) {
    const ctx = this.engine.ctx!, out = this.out!;
    const env = (g: GainNode, peak: number, a: number, hold: number, rel: number) => {
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a);
      g.gain.setValueAtTime(peak * 0.7, t + Math.max(a, hold)); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, hold) + rel);
    };
    if (e.kind === 'chord' || e.kind === 'lead' || e.kind === 'bass') {
      const hz = midiToHz(e.notes[0]), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = e.kind === 'bass' ? 420 : e.kind === 'lead' ? 2600 : 1500;
      const oscs: OscillatorNode[] = [];
      const add = (type: OscillatorType, mult: number, detune: number, level: number) => {
        const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.value = hz * mult; o.detune.value = detune + Math.sin(t * 0.5) * 6; og.gain.value = level;
        o.connect(og); og.connect(lp); o.start(t); oscs.push(o);
      };
      if (e.kind === 'bass') { add('sine', 1, 0, 0.8); add('triangle', 1, 0, 0.25); }
      else { add('triangle', 1, -5, 0.5); add('sine', 1, 5, 0.45); add('sine', 2, 0, 0.12); }
      lp.connect(g); g.connect(out);
      if (e.kind !== 'bass') { const send = ctx.createGain(); send.gain.value = 0.5; g.connect(send); send.connect(this.reverb!); }
      const peak = e.vel * (e.kind === 'bass' ? 0.5 : e.kind === 'lead' ? 0.14 : 0.1);
      env(g, peak, e.kind === 'bass' ? 0.01 : 0.025, e.dur, e.kind === 'bass' ? 0.25 : 0.7);
      const end = t + e.dur + 1;
      oscs.forEach((o) => { o.stop(end); });
      oscs[0].onended = () => { g.disconnect(); lp.disconnect(); };
      return;
    }
    if (e.kind === 'kick') {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7 * e.vel, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25); o.onended = () => { g.disconnect(); };
      return;
    }
    // snare and hat: filtered noise
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuf(ctx); src.loop = true;
    if (e.kind === 'snare') { f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.8; } else { f.type = 'highpass'; f.frequency.value = 7000; }
    const dur = e.kind === 'snare' ? 0.17 : 0.045, peak = (e.kind === 'snare' ? 0.3 : 0.07) * e.vel;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.02);
    src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); };
    if (e.kind === 'snare') { // a short body under the snare
      const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = 185; og.gain.setValueAtTime(0.18 * e.vel, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.1); o.onended = () => og.disconnect();
    }
  }
  private noiseCache: AudioBuffer | null = null;
  private noiseBuf(ctx: AudioContext) {
    if (!this.noiseCache) { const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noiseCache = b; }
    return this.noiseCache;
  }
  /** Vinyl: a faint hiss plus sparse pops. */
  private startCrackle(ctx: AudioContext) {
    if (this.crackle) return;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf(ctx); src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500; const g = ctx.createGain(); g.gain.value = 0.006;
    src.connect(hp); hp.connect(g); g.connect(this.out!); src.start();
    const timer = window.setInterval(() => {
      if (Math.random() < 0.55) {
        const t = ctx.currentTime + Math.random() * 0.25, s = ctx.createBufferSource(), pg = ctx.createGain();
        s.buffer = this.noiseBuf(ctx); pg.gain.setValueAtTime(Math.random() * 0.05 + 0.01, t); pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
        s.connect(pg); pg.connect(this.out!); s.start(t, Math.random()); s.stop(t + 0.02); s.onended = () => { s.disconnect(); pg.disconnect(); };
      }
    }, 250);
    this.crackle = { stop: () => { window.clearInterval(timer); try { src.stop(); } catch { /* ignore */ } src.disconnect(); hp.disconnect(); g.disconnect(); } };
  }
}
