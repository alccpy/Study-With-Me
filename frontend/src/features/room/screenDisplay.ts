import * as THREE from 'three';

/**
 * What the computer screens show while somebody sits at them: an endless loop that alternates between scrolling code with a
 * blinking cursor and a study clock over soft lo-fi waves. It is drawn into one small canvas that every occupied screen shares.
 * Nothing here is real data: the code is a fixed made-up snippet and the clock shows the time of day.
 */
export const SCREEN_W = 320, SCREEN_H = 200;
const SCENE_SECONDS = 14;

const CODE = [
  '// today\'s study plan',
  'const topics = ["maths", "history", "code"];',
  'let minutes = 0;',
  '',
  'function focus(topic) {',
  '  while (minutes < 25) {',
  '    read(topic);',
  '    takeNotes(topic);',
  '    minutes += 1;',
  '  }',
  '  return "done: " + topic;',
  '}',
  '',
  'for (const t of topics) {',
  '  console.log(focus(t));',
  '  stretch(); // 5 min break',
  '}',
  '',
  'if (coffee.isEmpty()) {',
  '  coffee.refill();',
  '}',
  '',
  'const streak = days.filter(d => d.studied);',
  'cat.pet(); // good luck!',
  '',
];
const KEYWORDS = new Set(['const', 'let', 'function', 'while', 'return', 'for', 'of', 'if']);

function drawLine(g: CanvasRenderingContext2D, text: string, x: number, y: number) {
  if (text.trimStart().startsWith('//')) { g.fillStyle = '#6c7a89'; g.fillText(text, x, y); return; }
  let cx = x;
  for (const tok of text.split(/(\s+|[()[\]{};,.+<>=!]+|"[^"]*")/).filter((s) => s !== '')) {
    g.fillStyle = KEYWORDS.has(tok) ? '#c792ea' : tok.startsWith('"') ? '#a5d6a7' : /^\d+$/.test(tok) ? '#f6a56b' : /^[()[\]{};,.+<>=!]+$/.test(tok) ? '#8fa3b8' : '#dfe6ee';
    g.fillText(tok, cx, y);
    cx += g.measureText(tok).width;
  }
}

export function drawCode(g: CanvasRenderingContext2D, t: number, animate: boolean) {
  g.fillStyle = '#12161e'; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
  g.fillStyle = '#1d2330'; g.fillRect(0, 0, SCREEN_W, 18);
  ['#ff6b6b', '#ffd166', '#6bd68a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(12 + i * 14, 9, 4, 0, Math.PI * 2); g.fill(); });
  g.font = '11px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'top';
  const lh = 14, visible = Math.floor((SCREEN_H - 24) / lh), scroll = animate ? t * 1.6 : 6;   // lines per scene time
  const first = Math.floor(scroll), frac = scroll - first;
  g.save(); g.beginPath(); g.rect(0, 20, SCREEN_W, SCREEN_H - 20); g.clip();
  for (let i = 0; i <= visible; i++) {
    const n = first + i, y = 22 + i * lh - frac * lh;
    g.fillStyle = '#4a5568'; g.fillText(String(n % 99 + 1).padStart(2, ' '), 6, y);
    drawLine(g, CODE[n % CODE.length], 30, y);
  }
  g.restore();
  // the cursor sits at the end of the last line and blinks
  const blinkOn = !animate || Math.floor(t * 2) % 2 === 0;
  if (blinkOn) { g.fillStyle = '#f2f5f9'; g.fillRect(30 + (CODE[(first + visible) % CODE.length].length % 24) * 6.6 + 4, 22 + visible * lh - frac * lh, 6, 12); }
}

export function drawFocus(g: CanvasRenderingContext2D, t: number, animate: boolean, now: Date) {
  const bg = g.createLinearGradient(0, 0, 0, SCREEN_H);
  bg.addColorStop(0, '#2a2146'); bg.addColorStop(1, '#4a3563');
  g.fillStyle = bg; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
  // soft lo-fi waves, three layers drifting at different speeds
  const phase = animate ? t : 0;
  [{ y: 138, a: 10, f: 0.035, s: 0.9, c: 'rgba(255,170,200,0.35)' }, { y: 154, a: 12, f: 0.027, s: -0.6, c: 'rgba(160,190,255,0.35)' }, { y: 172, a: 9, f: 0.045, s: 1.3, c: 'rgba(190,150,255,0.4)' }].forEach((w) => {
    g.fillStyle = w.c; g.beginPath(); g.moveTo(0, SCREEN_H);
    for (let x = 0; x <= SCREEN_W; x += 4) g.lineTo(x, w.y + Math.sin(x * w.f + phase * w.s) * w.a);
    g.lineTo(SCREEN_W, SCREEN_H); g.closePath(); g.fill();
  });
  // equalizer bars
  for (let i = 0; i < 14; i++) {
    const h = 6 + (animate ? (Math.sin(t * 3 + i * 0.9) * 0.5 + 0.5) * 22 : 12);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(20 + i * 8, 120 - h, 5, h);
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffffff'; g.font = '700 46px system-ui, sans-serif';
  const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0');
  const colon = !animate || Math.floor(t) % 2 === 0 ? ':' : ' ';
  g.fillText(`${hh}${colon}${mm}`, SCREEN_W / 2, 56);
  g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = '600 13px system-ui, sans-serif';
  g.fillText('study time · lo-fi beats', SCREEN_W / 2, 92);
  g.textAlign = 'start';
}

export class ScreenDisplay {
  readonly texture: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private last = -1;
  constructor() {
    const c = document.createElement('canvas'); c.width = SCREEN_W; c.height = SCREEN_H;
    this.g = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.draw(0, false);
  }
  /** Redraws at about 15 frames a second. With reduced motion it draws one still picture and never changes. */
  update(t: number, reduced: boolean) {
    if (reduced) { if (this.last !== -2) { this.last = -2; this.draw(0, false); } return; }
    if (t - this.last < 1 / 15) return;
    this.last = t; this.draw(t, true);
  }
  private draw(t: number, animate: boolean) {
    const scene = animate ? Math.floor(t / SCENE_SECONDS) % 2 : 0, local = animate ? t % SCENE_SECONDS : 0;
    if (scene === 0) drawCode(this.g, local, animate); else drawFocus(this.g, local, animate, new Date());
    if (animate) {   // a short dip to black between the two pictures
      const edge = Math.min(local, SCENE_SECONDS - local);
      if (edge < 0.4) { this.g.fillStyle = `rgba(0,0,0,${1 - edge / 0.4})`; this.g.fillRect(0, 0, SCREEN_W, SCREEN_H); }
    }
    this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); }
}
