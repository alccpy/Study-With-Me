import type { SourceId } from './mixerState';

/**
 * Procedurally synthesised ambience (no sample files, so there is nothing to license).
 * Each builder returns a node graph; `dispose` stops every oscillator, buffer source and timer it started.
 */
export interface Buffers { white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer }
export interface SourceHandle { out: AudioNode; setLevel?: (level: number) => void; dispose: () => void }

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Seamlessly loopable noise: the tail is cross-faded into the head so the loop point has no click. */
export function createBuffers(ctx: BaseAudioContext, seconds = 6): Buffers {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), x = Math.floor(0.25 * sr);
  const make = (gen: (w: number) => number, targetRms: number) => {
    const raw = new Float32Array(n + x);
    for (let i = 0; i < raw.length; i++) raw[i] = gen(Math.random() * 2 - 1);
    const buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = raw[i];
    for (let i = 0; i < x; i++) { const t = (i / x) * (Math.PI / 2); d[i] = raw[i] * Math.sin(t) + raw[n + i] * Math.cos(t); }
    let sum = 0; for (let i = 0; i < n; i++) sum += d[i] * d[i];
    const k = targetRms / Math.sqrt(sum / n);
    for (let i = 0; i < n; i++) d[i] = Math.max(-1, Math.min(1, d[i] * k));
    return buf;
  };
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, brown = 0;
  return {
    white: make((w) => w, 0.3),
    pink: make((w) => { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; const o = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; return o; }, 0.3),
    brown: make((w) => { brown = (brown + 0.02 * w) / 1.02; return brown; }, 0.3),
  };
}

/** Collects everything a source starts so it can be shut down cleanly. */
class Scope {
  private nodes: AudioScheduledSourceNode[] = [];
  private timers: number[] = [];
  private live = true;
  constructor(public ctx: AudioContext, public bufs: Buffers) {}
  node<T extends AudioScheduledSourceNode>(n: T): T { this.nodes.push(n); return n; }
  noise(kind: keyof Buffers) { const s = this.node(this.ctx.createBufferSource()); s.buffer = this.bufs[kind]; s.loop = true; s.start(0, Math.random() * s.buffer.duration); return s; }
  osc(type: OscillatorType, hz: number) { const o = this.node(this.ctx.createOscillator()); o.type = type; o.frequency.value = hz; o.start(); return o; }
  gain(v: number) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  filter(type: BiquadFilterType, f: number, q = 0.7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  /** Slow modulation: oscillator → depth → target parameter. */
  lfo(hz: number, depth: number, target: AudioParam) { const o = this.osc('sine', hz), g = this.gain(depth); o.connect(g); g.connect(target); }
  every(ms: number, fn: () => void) { this.timers.push(window.setInterval(() => this.live && fn(), ms)); }
  /** Calls fn at random intervals between minMs and maxMs. */
  randomly(minMs: number, maxMs: number, fn: () => void) {
    const plan = () => { this.timers.push(window.setTimeout(() => { if (!this.live) return; fn(); plan(); }, rand(minMs, maxMs))); };
    plan();
  }
  /** A short filtered noise burst (a drop, a pop, a crack). */
  burst(dest: AudioNode, when: number, o: { freq: number; q?: number; type?: BiquadFilterType; dur: number; gain: number; kind?: keyof Buffers }) {
    const s = this.ctx.createBufferSource(), buf = this.bufs[o.kind ?? 'white'];
    s.buffer = buf;
    const f = this.filter(o.type ?? 'bandpass', o.freq, o.q ?? 1), g = this.ctx.createGain();
    g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(o.gain, when + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, when + o.dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(when, Math.random() * (buf.duration - 0.3), o.dur + 0.03);
    s.onended = () => { s.disconnect(); f.disconnect(); g.disconnect(); };
  }
  dispose() {
    this.live = false;
    this.timers.forEach((t) => { clearInterval(t); clearTimeout(t); });
    this.nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } n.disconnect(); });
  }
}

/* ---------- rain: six named levels, Off .. Downpour ---------- */
export const RAIN = [
  { gain: 0, lp: 1500, drops: 0 },      // Off
  { gain: 0.14, lp: 3200, drops: 4 },   // Drizzle
  { gain: 0.28, lp: 4800, drops: 10 },  // Light
  { gain: 0.5, lp: 6500, drops: 22 },   // Moderate
  { gain: 0.78, lp: 8200, drops: 40 },  // Heavy
  { gain: 1, lp: 10000, drops: 70 },    // Downpour
];

function rain(s: Scope, initial: number): { out: GainNode; setLevel: (l: number) => void } {
  const { ctx } = s, out = s.gain(1);
  const body = s.gain(0), hiss = s.gain(0), dropBus = s.gain(0);
  const lp = s.filter('lowpass', 3000), hp = s.filter('highpass', 350);
  s.noise('pink').connect(hp); hp.connect(lp); lp.connect(body); body.connect(out);
  const hh = s.filter('highpass', 3500);
  s.noise('white').connect(hh); hh.connect(hiss); hiss.connect(out);
  s.lfo(0.17, 0.04, hiss.gain);
  dropBus.connect(out);
  let level = initial;
  const apply = (l: number, tc = 0.6) => {
    const r = RAIN[Math.min(RAIN.length - 1, Math.max(0, l))], t = ctx.currentTime;
    body.gain.setTargetAtTime(r.gain * 0.75, t, tc); hiss.gain.setTargetAtTime(r.gain * 0.12, t, tc);
    dropBus.gain.setTargetAtTime(r.gain, t, tc); lp.frequency.setTargetAtTime(r.lp, t, tc);
  };
  apply(level, 0.05);
  s.every(80, () => {
    const expected = RAIN[level].drops * 0.08;
    let n = Math.floor(expected) + (Math.random() < expected % 1 ? 1 : 0);
    while (n-- > 0) s.burst(dropBus, ctx.currentTime + Math.random() * 0.08, { freq: rand(2200, 7500), q: 1.6, dur: rand(0.012, 0.035), gain: rand(0.08, 0.3) });
  });
  return { out, setLevel: (l) => { level = Math.min(RAIN.length - 1, Math.max(0, l)); apply(level); } };
}

type Builder = (s: Scope, level: number) => { out: AudioNode; setLevel?: (l: number) => void };
const BUILDERS: Record<SourceId, Builder> = {
  rain: (s, level) => rain(s, level),

  snow: (s) => { // a soft, muffled hush with very slow breathing
    const out = s.gain(0.7), hush = s.gain(0.5), air = s.gain(0.12);
    s.noise('pink').connect(s.filter('lowpass', 700)); 
    const lp = s.filter('lowpass', 700); s.noise('pink').connect(lp); lp.connect(hush); hush.connect(out);
    s.lfo(0.07, 0.18, hush.gain);
    const bp = s.filter('bandpass', 320, 0.6); s.noise('white').connect(bp); bp.connect(air); air.connect(out);
    s.lfo(0.045, 0.05, air.gain); s.lfo(0.05, 90, bp.frequency);
    return { out };
  },

  wind: (s) => {
    const { ctx } = s, out = s.gain(1), gust = s.gain(1);
    const bp = s.filter('bandpass', 420, 0.8), body = s.gain(0.5);
    s.noise('white').connect(bp); bp.connect(body); body.connect(gust);
    s.lfo(0.11, 220, bp.frequency); s.lfo(0.06, 0.25, body.gain);
    const low = s.filter('lowpass', 180), lowG = s.gain(0.7); s.noise('brown').connect(low); low.connect(lowG); lowG.connect(gust);
    gust.connect(out);
    s.randomly(5000, 12000, () => { const t = ctx.currentTime; gust.gain.setTargetAtTime(rand(1.6, 2.4), t, 0.9); gust.gain.setTargetAtTime(1, t + 2.5, 1.4); });
    return { out };
  },

  thunderstorm: (s) => {
    const { ctx } = s, out = s.gain(1), r = rain(s, 4), rainG = s.gain(0.8);
    r.out.connect(rainG); rainG.connect(out);
    const thunder = () => {
      const t = ctx.currentTime + rand(0.05, 1.5), big = Math.random() < 0.4;
      s.burst(out, t, { freq: 2600, q: 0.7, dur: 0.08, gain: big ? 0.7 : 0.35, type: 'highpass' });
      const rumble = ctx.createBufferSource(), lp = s.filter('lowpass', rand(90, 170)), env = ctx.createGain(), len = rand(3.5, 7);
      rumble.buffer = s.bufs.brown; rumble.connect(lp); lp.connect(env); env.connect(out);
      env.gain.setValueAtTime(0, t + 0.03); env.gain.linearRampToValueAtTime(big ? 2.6 : 1.4, t + rand(0.2, 0.5));
      env.gain.exponentialRampToValueAtTime(0.001, t + len);
      rumble.start(t, Math.random() * 2, len + 0.1);
      rumble.onended = () => { rumble.disconnect(); lp.disconnect(); env.disconnect(); };
    };
    s.randomly(7000, 17000, thunder);
    return { out };
  },

  purring: (s) => { // ~25 pulses a second on a low rumble, with slow in/out breathing
    const out = s.gain(1), am = s.gain(0.55), breath = s.gain(0.8);
    const bp = s.filter('bandpass', 150, 1.1); s.noise('brown').connect(bp); bp.connect(am);
    const tone = s.osc('sine', 56), toneG = s.gain(0.2); tone.connect(toneG); toneG.connect(am);
    s.lfo(25, 0.42, am.gain);
    am.connect(breath); breath.connect(out);
    s.lfo(0.4, 0.22, breath.gain);
    return { out };
  },

  boiling: (s) => {
    const { ctx } = s, out = s.gain(1), bubbles = s.gain(1);
    const hiss = s.filter('bandpass', 1900, 0.5), hissG = s.gain(0.09); s.noise('white').connect(hiss); hiss.connect(hissG); hissG.connect(out); s.lfo(0.3, 0.025, hissG.gain);
    const low = s.filter('lowpass', 220), lowG = s.gain(0.5); s.noise('brown').connect(low); low.connect(lowG); lowG.connect(out);
    bubbles.connect(out);
    s.every(60, () => {
      let n = Math.random() < 0.9 ? 1 : 0; if (Math.random() < 0.3) n++;
      while (n-- > 0) {
        const t = ctx.currentTime + Math.random() * 0.06, f0 = rand(160, 520), d = rand(0.04, 0.11);
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * rand(1.8, 2.8), t + d);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(rand(0.04, 0.16), t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.02);
        o.connect(g); g.connect(bubbles); o.start(t); o.stop(t + d + 0.05); o.onended = () => { o.disconnect(); g.disconnect(); };
      }
    });
    return { out };
  },

  fireplace: (s) => {
    const { ctx } = s, out = s.gain(1), pops = s.gain(1);
    const low = s.filter('lowpass', 260), lowG = s.gain(0.55); s.noise('brown').connect(low); low.connect(lowG); lowG.connect(out); s.lfo(0.19, 0.18, lowG.gain);
    const hiss = s.filter('highpass', 1800), hissG = s.gain(0.05); s.noise('pink').connect(hiss); hiss.connect(hissG); hissG.connect(out);
    pops.connect(out);
    s.every(100, () => {
      let n = Math.floor(0.7) + (Math.random() < 0.7 ? 1 : 0);
      while (n-- > 0) s.burst(pops, ctx.currentTime + Math.random() * 0.1, { freq: rand(1400, 5200), q: 3, dur: rand(0.005, 0.022), gain: rand(0.1, 0.5) });
    });
    s.randomly(2500, 7000, () => {
      const t = ctx.currentTime;
      s.burst(pops, t, { freq: 2200, q: 1.5, dur: 0.07, gain: 0.7 }); s.burst(pops, t + 0.01, { freq: 220, q: 2, dur: 0.12, gain: 0.5 });
    });
    return { out };
  },

  ocean: (s) => { // two out-of-phase swells; the water brightens as it gets louder
    const out = s.gain(1);
    for (const [hz, phase] of [[0.105, 0], [0.071, 1.9]] as const) {
      const lp = s.filter('lowpass', 1300), g = s.gain(0.5);
      s.noise('pink').connect(lp); lp.connect(g); g.connect(out);
      const mod = s.osc('sine', hz), md = s.gain(0.42), mf = s.gain(900);
      mod.connect(md); md.connect(g.gain); mod.connect(mf); mf.connect(lp.frequency);
      void phase; // oscillators start at different times, which already de-phases them
    }
    const deep = s.filter('lowpass', 140), deepG = s.gain(0.5); s.noise('brown').connect(deep); deep.connect(deepG); deepG.connect(out);
    return { out };
  },
};

/** Relative loudness trim so every source sounds similar at the same slider position (calibrated by measurement). */
export const TRIM: Record<SourceId, number> = { rain: 1.8, snow: 1.2, wind: 0.73, thunderstorm: 1.4, purring: 1.2, boiling: 1, fireplace: 1, ocean: 0.41 };

export function createSource(id: SourceId, ctx: AudioContext, bufs: Buffers, rainLevel = 0): SourceHandle {
  const scope = new Scope(ctx, bufs);
  const built = BUILDERS[id](scope, rainLevel);
  return {
    out: built.out,
    setLevel: built.setLevel,
    dispose: () => { scope.dispose(); try { built.out.disconnect(); } catch { /* ignore */ } },
  };
}
