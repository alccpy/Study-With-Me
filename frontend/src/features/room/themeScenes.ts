import * as THREE from 'three';
import type { Mood } from './moods';
import type { ThemeId } from './themes';
import { SEATS, type Seat } from './layout';

export interface MeshOpts { shadow?: boolean; rough?: number; emissive?: number; emissiveIntensity?: number; map?: THREE.Texture; metal?: number }
/** What a scene builder can use to make things. Everything it makes goes in one group that the engine empties when the look changes. */
export interface Kit {
  w: number; d: number; h: number;
  box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, o?: MeshOpts): THREE.Mesh;
  cyl(rTop: number, rBottom: number, h: number, color: number, x: number, y: number, z: number, o?: MeshOpts & { seg?: number }): THREE.Mesh;
  ball(r: number, color: number, x: number, y: number, z: number, o?: MeshOpts): THREE.Mesh;
  tex(width: number, height: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat?: [number, number]): THREE.CanvasTexture;
  add(o: THREE.Object3D): void;
}
export interface ThemeParts {
  lampBulb: THREE.Mesh; lampAt: [number, number, number];
  /** extra lights that switch on and off with the lamp (string lights, pendant lamps) */
  glow: THREE.Mesh[];
  /** One screen per desk seat, in the order of the desk seats in layout.ts (desk-1 .. desk-4) */
  screens: THREE.Mesh[];
  curtains: THREE.Mesh[];
  foodFill: THREE.Mesh; waterFill: THREE.Mesh;
  /** called when the lighting mood changes (the rooftop shows stars at night) */
  onMood?: (m: Mood) => void;
}

/* ---------- pieces every look shares ---------- */
function catCorner(k: Kit) {
  // cat tree
  k.box(1.0, 0.1, 1.0, 0xc9a67a, 4.3, 0.05, 1.2);
  k.box(0.2, 1.6, 0.2, 0xb08a5e, 4.3, 0.85, 1.2);
  k.box(0.9, 0.1, 0.9, 0xc9a67a, 4.3, 1.1, 1.2);
  k.box(0.7, 0.1, 0.7, 0xc9a67a, 4.3, 1.7, 1.2);
  // food and water bowls
  k.box(0.4, 0.1, 0.4, 0xe9b9a4, 1.2, 0.05, 3.6);
  k.box(0.4, 0.1, 0.4, 0x9eafbe, 1.9, 0.05, 3.6);
  const foodFill = k.box(0.3, 0.06, 0.3, 0x8a5a3c, 1.2, 0.12, 3.6, { shadow: false });
  const waterFill = k.box(0.3, 0.06, 0.3, 0x5aa0d8, 1.9, 0.12, 3.6, { shadow: false });
  return { foodFill, waterFill };
}
function floorOf(k: Kit, map: THREE.Texture, rough = 0.7) {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(k.w, k.d), new THREE.MeshStandardMaterial({ map, roughness: rough }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; k.add(floor);
}
/** Colourful book spines in rows, drawn into one texture so a whole shelf is a single cheap box. */
function spines(k: Kit, w: number, _h: number, palette: number[], seed = 1): THREE.CanvasTexture {
  return k.tex(256, 64, (g, tw, th) => {
    let s = seed, x = 0;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.fillStyle = '#2a1d14'; g.fillRect(0, 0, tw, th);
    while (x < tw) {
      const bw = 6 + Math.floor(rnd() * 9), bh = th - 6 - Math.floor(rnd() * 14);
      const c = palette[Math.floor(rnd() * palette.length)];
      g.fillStyle = '#' + c.toString(16).padStart(6, '0'); g.fillRect(x, th - bh, bw - 1, bh);
      g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x + 1, th - bh + 4, bw - 3, 2);
      x += bw;
    }
  }, [Math.max(1, Math.round(w / 1.2)), 1]);
}
/** A chair at a seat. The back is behind whoever sits, so it depends on which way the seat faces. */
function seatChair(k: Kit, seat: Seat, color: number, round: boolean) {
  const fx = Math.sin(seat.facing), fz = Math.cos(seat.facing);
  if (round) {
    k.cyl(0.3, 0.3, 0.08, color, seat.x, 0.55, seat.z);
    k.cyl(0.04, 0.04, 0.5, 0x333333, seat.x, 0.28, seat.z);
    k.cyl(0.25, 0.25, 0.04, 0x333333, seat.x, 0.03, seat.z);
    const back = k.box(0.5, 0.5, 0.07, color, seat.x - fx * 0.3, 0.9, seat.z - fz * 0.3);
    back.rotation.y = seat.facing;
  } else {
    k.box(0.55, 0.08, 0.55, color, seat.x, 0.48, seat.z).rotation.y = seat.facing;
    const back = k.box(0.55, 0.6, 0.08, color, seat.x - fx * 0.3, 0.8, seat.z - fz * 0.3);
    back.rotation.y = seat.facing;
    k.box(0.08, 0.45, 0.08, 0x333333, seat.x, 0.22, seat.z);
  }
}
/**
 * Two desks with two seats each, the footprints the same in every look: the original desk against the back wall (-2.5, -3.3)
 * and a second one along the left wall (-4.45, -0.3). Returns the four screens, in the order of the desk seats.
 */
function workstation(k: Kit, o: { top: number; leg: number; seat: number; screenGlow: number; chairRound?: boolean }) {
  const screens: THREE.Mesh[] = [];
  // desk 1: against the back wall
  k.box(2.2, 0.08, 0.9, o.top, -2.5, 0.75, -3.3);
  for (const [x, z] of [[-3.5, -3.65], [-1.5, -3.65], [-3.5, -2.95], [-1.5, -2.95]]) k.box(0.08, 0.75, 0.08, o.leg, x, 0.375, z);
  for (const x of [-3.0, -2.0]) {
    screens.push(k.box(0.8, 0.5, 0.05, 0x1a1a1a, x, 1.2, -3.55, { emissive: o.screenGlow }));
    k.box(0.12, 0.25, 0.1, 0x333333, x, 0.92, -3.55);
    k.box(0.5, 0.05, 0.18, 0xdddddd, x, 0.8, -3.1);
  }
  // desk 2: along the left wall, people sit on its right and look at it
  k.box(0.9, 0.08, 2.2, o.top, -4.45, 0.75, -0.3);
  for (const [x, z] of [[-4.85, -1.35], [-4.05, -1.35], [-4.85, 0.75], [-4.05, 0.75]]) k.box(0.08, 0.75, 0.08, o.leg, x, 0.375, z);
  for (const z of [-0.85, 0.25]) {
    screens.push(k.box(0.05, 0.5, 0.8, 0x1a1a1a, -4.7, 1.2, z, { emissive: o.screenGlow }));
    k.box(0.1, 0.25, 0.12, 0x333333, -4.7, 0.92, z);
    k.box(0.18, 0.05, 0.5, 0xdddddd, -4.25, 0.8, z);
  }
  for (const s of SEATS) if (s.kind === 'desk') seatChair(k, s, o.seat, !!o.chairRound);
  return screens;
}
/** A two-seat sofa against the right wall (-> footprint 4.4, -1.4), facing the room. */
function sofa(k: Kit, color: number) {
  const dark = (c: number) => ((c >> 1) & 0x7f7f7f);
  k.box(0.9, 0.3, 1.8, dark(color), 4.4, 0.25, -1.4);                 // base
  k.box(0.7, 0.16, 0.82, color, 4.3, 0.46, -1.8);                      // seat cushions
  k.box(0.7, 0.16, 0.82, color, 4.3, 0.46, -1.0);
  k.box(0.18, 0.62, 1.8, color, 4.8, 0.78, -1.4);                      // back
  k.box(0.9, 0.3, 0.16, dark(color), 4.4, 0.55, -2.32);                // arms
  k.box(0.9, 0.3, 0.16, dark(color), 4.4, 0.55, -0.48);
  for (const z of [-2.3, -0.5]) for (const x of [4.0, 4.8]) k.box(0.06, 0.1, 0.06, 0x333333, x, 0.05, z);
}
function window3(k: Kit, o: { glass: number; glow: number; frame: number }) {
  const { d } = k;
  k.box(2.4, 1.6, 0.06, o.glass, 0, 1.9, -d / 2 + 0.03, { shadow: false, emissive: o.glow });
  k.box(2.6, 0.08, 0.1, o.frame, 0, 2.74, -d / 2 + 0.05, { shadow: false });
  k.box(2.6, 0.08, 0.1, o.frame, 0, 1.06, -d / 2 + 0.05, { shadow: false });
  k.box(0.08, 1.7, 0.1, o.frame, 0, 1.9, -d / 2 + 0.05, { shadow: false });
}
function curtainPair(k: Kit, color: number) {
  const out: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const cu = k.box(0.7, 1.9, 0.08, color, s * 1.55, 1.85, -k.d / 2 + 0.12, { shadow: false });
    cu.userData.side = s; out.push(cu);
  }
  return out;
}
function planks(k: Kit, a: string, b: string, line = 'rgba(40,28,20,.3)') {
  return k.tex(256, 256, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(0, i * 32, 256, 32); g.fillStyle = line; g.fillRect(0, i * 32, 256, 2); } }, [5, 4]);
}
function gameFloorLamp(k: Kit, o: { pole: number; shade: number; glow: number; tall?: number }) {
  k.box(0.3, 0.05, 0.3, o.pole, -4.4, 0.03, -3.4);
  k.box(0.06, 1.5, 0.06, o.pole, -4.4, 0.78, -3.4);
  return k.box(0.45, 0.35, 0.45, o.shade, -4.4, 1.65, -3.4, { shadow: false, emissive: o.glow });
}

/* ---------- 1. study room: the original ---------- */
function study(k: Kit): ThemeParts {
  const { w, d, h } = k;
  floorOf(k, planks(k, '#b98a5b', '#c4966a'));
  k.box(w, h, 0.2, 0xf5efe6, 0, h / 2, -d / 2 - 0.1, { shadow: false });
  k.box(0.2, h, d, 0xeadfce, -w / 2 - 0.1, h / 2, 0, { shadow: false });
  k.box(0.2, h, d, 0xeadfce, w / 2 + 0.1, h / 2, 0, { shadow: false });
  window3(k, { glass: 0xbfe3ff, glow: 0x6fa8d6, frame: 0x72543e });
  const curtains = curtainPair(k, 0xe9b9a4);
  const screens = workstation(k, { top: 0x72543e, leg: 0x5a4130, seat: 0x9eafbe, screenGlow: 0x9eafbe });
  sofa(k, 0xa9b9a0);
  // bookshelf with books
  k.box(1.8, 2.6, 0.6, 0x8a6446, 3.6, 1.3, -3.6);
  const book = [0xe9b9a4, 0x9eafbe, 0xa9b9a0, 0xc7a889, 0x72543e];
  for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) k.box(0.2, 0.4, 0.4, book[(r + i) % book.length], 2.95 + i * 0.26, 0.55 + r * 0.6, -3.3);
  const lampBulb = gameFloorLamp(k, { pole: 0x333333, shade: 0xf3d28a, glow: 0xffc27a });
  // plants
  k.box(0.5, 0.45, 0.5, 0xc9a67a, -4.4, 0.225, 2.6);
  k.box(0.4, 0.7, 0.4, 0x5f8a5a, -4.4, 0.8, 2.6);
  k.box(0.3, 0.5, 0.3, 0x6f9a68, -4.4, 1.3, 2.6);
  k.box(0.4, 0.4, 0.4, 0xc9a67a, 4.5, 0.2, -2.6);
  k.box(0.3, 0.5, 0.3, 0x5f8a5a, 4.5, 0.65, -2.6);
  const fills = catCorner(k);
  k.box(3, 0.02, 2, 0xa9b9a0, 0, 0.012, 0.5, { shadow: false });
  return { lampBulb, lampAt: [-4.4, 1.7, -3.1], glow: [], screens, curtains, ...fills };
}

/* ---------- 2. library ---------- */
function library(k: Kit): ThemeParts {
  const { w, d, h } = k;
  floorOf(k, planks(k, '#5e3f29', '#6b4a32', 'rgba(20,12,8,.45)'), 0.55);
  const green = 0x2f4a3c, greenSide = 0x35523f, wood = 0x4a3426, gold = 0xc9a44c;
  k.box(w, h, 0.2, green, 0, h / 2, -d / 2 - 0.1, { shadow: false });
  k.box(0.2, h, d, greenSide, -w / 2 - 0.1, h / 2, 0, { shadow: false });
  k.box(0.2, h, d, greenSide, w / 2 + 0.1, h / 2, 0, { shadow: false });
  // wood panelling under a gold rail, on all three walls (flat against the wall)
  k.box(w, 0.95, 0.08, wood, 0, 0.475, -d / 2 + 0.04, { shadow: false });
  k.box(0.08, 0.95, d, wood, -w / 2 + 0.04, 0.475, 0, { shadow: false });
  k.box(0.08, 0.95, d, wood, w / 2 - 0.04, 0.475, 0, { shadow: false });
  k.box(w, 0.05, 0.12, gold, 0, 0.97, -d / 2 + 0.06, { shadow: false });
  k.box(0.12, 0.05, d, gold, -w / 2 + 0.06, 0.97, 0, { shadow: false });
  k.box(0.12, 0.05, d, gold, w / 2 - 0.06, 0.97, 0, { shadow: false });
  // tall built-in shelves on the side walls: a frame and a textured box of book spines per row
  const pal = [0x8c2f39, 0x2f5d8c, 0xc7a43b, 0x3f7a55, 0x6b3a8c, 0xb5652f, 0xd8d0bd, 0x44484f];
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.07);
    k.box(0.14, 2.7, 5.6, wood, x, 1.35 + 0.0, -0.1, { shadow: false });
    for (let r = 0; r < 5; r++) {
      const y = 1.2 + r * 0.45;
      k.box(0.1, 0.34, 5.3, 0xffffff, x - side * 0.02, y, -0.1, { shadow: false, map: spines(k, 5.3, 0.34, pal, 11 + r + (side > 0 ? 40 : 0)) });
      k.box(0.16, 0.04, 5.4, 0x2c1e14, x - side * 0.01, y - 0.2, -0.1, { shadow: false });
    }
  }
  // the window with heavy curtains
  window3(k, { glass: 0xbfe3ff, glow: 0x6fa8d6, frame: gold });
  const curtains = curtainPair(k, 0x7a2e3a);
  // framed pictures between the window and the side shelves
  for (const x of [-3.1, 3.1]) { k.box(0.9, 0.7, 0.05, gold, x, 2.1, -d / 2 + 0.04, { shadow: false }); k.box(0.78, 0.58, 0.06, 0x7d8f6a, x, 2.1, -d / 2 + 0.045, { shadow: false }); }
  // reading desk with a green banker's lamp
  const screens = workstation(k, { top: 0x3a2a1f, leg: 0x2c1e14, seat: 0x7a2e3a, screenGlow: 0x9eafbe });
  sofa(k, 0x2f5d50);
  k.box(0.18, 0.2, 0.14, 0x1f5c3f, -3.7, 0.9, -3.55, { emissive: 0x2f9a62, emissiveIntensity: 0.6 });
  k.box(0.3, 0.12, 0.22, 0x8c2f39, -1.75, 0.85, -3.55);
  k.box(0.3, 0.1, 0.22, 0x2f5d8c, -1.75, 0.96, -3.55);
  // tall cabinet with a globe and a ladder (the shelf spot)
  k.box(1.8, 2.6, 0.6, 0x3a2a1f, 3.6, 1.3, -3.6);
  for (let r = 0; r < 4; r++) k.box(1.6, 0.4, 0.1, 0xffffff, 3.6, 0.55 + r * 0.6, -3.32, { map: spines(k, 1.6, 0.4, pal, 90 + r) });
  k.box(0.08, 2.4, 0.04, 0x8a6446, 2.5, 1.3, -3.2); k.box(0.08, 2.4, 0.04, 0x8a6446, 2.75, 1.3, -3.2);
  for (let i = 0; i < 6; i++) k.box(0.3, 0.04, 0.04, 0x8a6446, 2.625, 0.3 + i * 0.4, -3.2);
  // brass reading lamp
  const lampBulb = gameFloorLamp(k, { pole: gold, shade: 0x2f8a5c, glow: 0xffd27a });
  // globe on a stand (the plant spot)
  k.cyl(0.28, 0.32, 0.08, 0x3a2a1f, -4.4, 0.04, 2.6);
  k.cyl(0.04, 0.04, 0.75, gold, -4.4, 0.45, 2.6);
  const globe = k.ball(0.3, 0x3f7aa8, -4.4, 1.02, 2.6, { rough: 0.4 });
  globe.rotation.z = 0.4;
  k.ball(0.302, 0x6aa86a, -4.38, 1.04, 2.62, { rough: 0.7 }).scale.set(0.9, 0.55, 0.6);
  // potted plant at the right wall
  k.cyl(0.22, 0.18, 0.4, 0xb5652f, 4.5, 0.2, -2.6);
  k.ball(0.3, 0x4f8a5a, 4.5, 0.75, -2.6);
  const fills = catCorner(k);
  // round deep-red rug
  const rug = k.cyl(1.5, 1.5, 0.02, 0x7a2e3a, 0, 0.011, 0.5, { shadow: false, seg: 40 });
  k.cyl(1.2, 1.2, 0.025, 0x9a4a3a, 0, 0.013, 0.5, { shadow: false, seg: 40 });
  void rug;
  return { lampBulb, lampAt: [-4.4, 1.7, -3.1], glow: [], screens, curtains, ...fills };
}

/* ---------- 3. cafe ---------- */
function cafe(k: Kit): ThemeParts {
  const { w, d, h } = k;
  floorOf(k, k.tex(256, 256, (g, tw, th) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#2b2522' : '#efe6d6'; g.fillRect(x * (tw / 8), y * (th / 8), tw / 8, th / 8); }
  }, [5, 4]), 0.4);
  const brick = k.tex(256, 128, (g, tw, th) => {
    g.fillStyle = '#d8c3a5'; g.fillRect(0, 0, tw, th);
    for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) {
      const off = r % 2 ? tw / 8 : 0, shade = 150 + ((r * 7 + c * 13) % 5) * 9;
      g.fillStyle = `rgb(${shade + 40},${shade - 30},${shade - 60})`; g.fillRect(c * (tw / 4) + off + 2, r * (th / 8) + 2, tw / 4 - 4, th / 8 - 4);
    }
  }, [4, 1.6]);
  k.box(w, h, 0.2, 0xffffff, 0, h / 2, -d / 2 - 0.1, { shadow: false, map: brick });
  k.box(0.2, h, d, 0xf0e2c8, -w / 2 - 0.1, h / 2, 0, { shadow: false });
  k.box(0.2, h, d, 0xf0e2c8, w / 2 + 0.1, h / 2, 0, { shadow: false });
  k.box(0.08, 0.9, d, 0x3d6b5a, -w / 2 + 0.04, 0.45, 0, { shadow: false });
  k.box(0.08, 0.9, d, 0x3d6b5a, w / 2 - 0.04, 0.45, 0, { shadow: false });
  // window with striped blinds
  window3(k, { glass: 0xffe9c7, glow: 0xd8a860, frame: 0x2b2522 });
  const curtains = curtainPair(k, 0xc8503c);
  // neon style sign above the window
  const sign = k.tex(768, 128, (g, tw, th) => {
    g.fillStyle = '#1b1612'; g.fillRect(0, 0, tw, th);
    g.font = '700 74px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff9a6a'; g.shadowBlur = 18; g.fillStyle = '#ffd2b0'; g.fillText('STUDY CAFE', tw / 2, th / 2 + 4);
  });
  k.box(2.4, 0.4, 0.06, 0xffffff, 0, 2.98, -d / 2 + 0.04, { shadow: false, emissive: 0xffffff, emissiveIntensity: 0.9, map: sign });
  // chalkboard menu
  const menu = k.tex(256, 192, (g, tw, th) => {
    g.fillStyle = '#26332e'; g.fillRect(0, 0, tw, th); g.fillStyle = '#e8e4d8'; g.font = '600 26px system-ui, sans-serif'; g.textAlign = 'left';
    g.fillText('MENU', 18, 38); g.font = '20px system-ui, sans-serif';
    ['Espresso', 'Latte', 'Matcha', 'Hot chocolate', 'Croissant'].forEach((t, i) => g.fillText(t, 18, 72 + i * 28));
  });
  k.box(1.3, 0.97, 0.05, 0x8a6446, 3.6, 2.0, -d / 2 + 0.04, { shadow: false });
  k.box(1.2, 0.87, 0.06, 0xffffff, 3.6, 2.0, -d / 2 + 0.045, { shadow: false, map: menu });
  // work bar with a stool
  const screens = workstation(k, { top: 0xb5835a, leg: 0x3b2a20, seat: 0xc8503c, screenGlow: 0xffe2b0, chairRound: true });
  sofa(k, 0xc8503c);
  k.box(2.3, 0.1, 0.95, 0x8a5a3c, -2.5, 0.8, -3.3);
  k.cyl(0.07, 0.07, 0.14, 0xffffff, -3.5, 0.92, -3.0); k.cyl(0.07, 0.07, 0.14, 0xe9b9a4, -1.5, 0.92, -3.1);
  // espresso counter (the shelf spot): cabinet, machine, cups on a rail, pastry display
  k.box(1.8, 1.0, 0.6, 0x3d6b5a, 3.6, 0.5, -3.6);
  k.box(1.9, 0.06, 0.66, 0xe8dcc4, 3.6, 1.03, -3.6);
  k.box(0.6, 0.4, 0.4, 0x9a9a9a, 3.0, 1.26, -3.6, { rough: 0.3, metal: 0.8 }); k.box(0.5, 0.1, 0.3, 0x2b2b2b, 3.0, 1.5, -3.6);
  k.box(0.7, 0.35, 0.4, 0xdff3f0, 4.2, 1.22, -3.55, { rough: 0.15 });
  for (let i = 0; i < 3; i++) k.cyl(0.07, 0.05, 0.1, [0xe9b9a4, 0xc8503c, 0xd9c28a][i], 3.5 + i * 0.16, 1.1, -3.6);
  for (const x of [-4.1, -3.6]) void x;
  // edison lamp (the lamp spot)
  k.box(0.3, 0.05, 0.3, 0x222222, -4.4, 0.03, -3.4); k.box(0.05, 1.6, 0.05, 0x222222, -4.4, 0.83, -3.4);
  const lampBulb = k.ball(0.17, 0xffd9a0, -4.4, 1.7, -3.4, { shadow: false, emissive: 0xffb860, emissiveIntensity: 1.5 });
  k.cyl(0.24, 0.24, 0.02, 0x222222, -4.4, 1.9, -3.4);
  // big plant (the plant spot)
  k.cyl(0.3, 0.22, 0.45, 0xd8b38a, -4.4, 0.225, 2.6);
  for (let i = 0; i < 5; i++) { const a = i * 1.26; k.ball(0.26, 0x3f7a4f, -4.4 + Math.cos(a) * 0.18, 0.85 + (i % 2) * 0.25, 2.6 + Math.sin(a) * 0.18); }
  k.cyl(0.18, 0.14, 0.4, 0xd8b38a, 4.5, 0.2, -2.6); k.ball(0.26, 0x5f8a5a, 4.5, 0.65, -2.6);
  // pendant lamps over the bar (they switch with the lamp)
  const glow: THREE.Mesh[] = [];
  for (const x of [-3.4, -2.5, -1.6]) {
    k.cyl(0.01, 0.01, 0.9, 0x222222, x, 2.65, -3.3);
    k.cyl(0.05, 0.22, 0.2, 0x2b2522, x, 2.15, -3.3);
    glow.push(k.ball(0.1, 0xffd9a0, x, 2.05, -3.3, { shadow: false, emissive: 0xffb860, emissiveIntensity: 1.4 }));
  }
  const fills = catCorner(k);
  k.box(3, 0.02, 2, 0x7a4a34, 0, 0.012, 0.5, { shadow: false });
  k.box(2.7, 0.025, 1.7, 0xd8b38a, 0, 0.014, 0.5, { shadow: false });
  return { lampBulb, lampAt: [-4.4, 1.7, -3.1], glow, screens, curtains, ...fills };
}

/* ---------- 4. rooftop garden ---------- */
function rooftop(k: Kit): ThemeParts {
  const { w, d } = k;
  floorOf(k, k.tex(256, 256, (g) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#a89279' : '#b6a187'; g.fillRect(0, i * 32, 256, 32); g.fillStyle = 'rgba(60,45,30,.35)'; g.fillRect(0, i * 32, 256, 2); }
    for (let x = 0; x < 256; x += 64) { g.fillStyle = 'rgba(60,45,30,.18)'; g.fillRect(x, 0, 2, 256); }
  }, [5, 4]), 0.9);
  // low parapet walls on three sides, with a cap
  const wall = 0xcfc6b8, cap = 0x8e867a;
  k.box(w + 0.4, 1.0, 0.25, wall, 0, 0.5, -d / 2 - 0.12, { shadow: false }); k.box(w + 0.5, 0.08, 0.35, cap, 0, 1.04, -d / 2 - 0.12, { shadow: false });
  for (const s of [-1, 1]) { k.box(0.25, 1.0, d, wall, s * (w / 2 + 0.12), 0.5, 0, { shadow: false }); k.box(0.35, 0.08, d, cap, s * (w / 2 + 0.12), 1.04, 0, { shadow: false }); }
  // the skyline beyond: towers with lit windows, and a water tower
  const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  const windows = k.tex(64, 128, (g, tw, th) => {
    g.fillStyle = '#2a3140'; g.fillRect(0, 0, tw, th);
    for (let y = 6; y < th - 6; y += 12) for (let x = 6; x < tw - 6; x += 12) { g.fillStyle = rnd() > 0.45 ? '#ffd98a' : '#3a4356'; g.fillRect(x, y, 6, 7); }
  });
  const build = (x: number, z: number, bw: number, bh: number, bd: number) => k.box(bw, bh, bd, 0xffffff, x, bh / 2 - 0.5, z, { shadow: false, map: windows, emissive: 0x2a2316, emissiveIntensity: 0.7 });
  [[-7, -9, 2.4, 5.5, 2], [-4.2, -11, 2, 8, 2], [-1.2, -9.5, 2.6, 6.5, 2], [1.8, -12, 2.2, 9.5, 2], [4.6, -9, 2.4, 5.8, 2], [7.4, -11, 2.2, 7.4, 2], [-9.2, -4, 2, 4.4, 2.6], [9.4, -5, 2, 5.2, 2.6], [-9.5, 2, 2, 3.4, 2.4], [9.6, 1, 2, 4.0, 2.4]].forEach(([x, z, bw, bh, bd]) => build(x, z, bw, bh, bd));
  k.cyl(0.9, 0.9, 1.1, 0x8a6446, 7.4, 8.6, -11, { shadow: false }); k.cyl(0.05, 0.05, 1.8, 0x4a3b2f, 7.4, 7.6, -11, { shadow: false });
  // stars, shown at night
  const starGeo = new THREE.BufferGeometry();
  const pts: number[] = []; for (let i = 0; i < 140; i++) pts.push((rnd() - 0.5) * 40, 6 + rnd() * 10, -13 - rnd() * 6);
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, sizeAttenuation: true, transparent: true, opacity: 0 }));
  k.add(stars);
  // outdoor table and wicker chair (the desk spot)
  const screens = workstation(k, { top: 0xa9825a, leg: 0x6b4f35, seat: 0xcdb48a, screenGlow: 0xb8d8ff });
  sofa(k, 0x6f8a9a);
  // herb planter (the shelf spot)
  k.box(1.8, 0.6, 0.6, 0x8a6446, 3.6, 0.3, -3.6); k.box(1.7, 0.08, 0.5, 0x4a3426, 3.6, 0.62, -3.6);
  for (let i = 0; i < 6; i++) { const c = [0x5f9a5a, 0x7fb069, 0x4f8a5a][i % 3]; k.ball(0.17 + (i % 2) * 0.04, c, 2.95 + i * 0.26, 0.82 + (i % 3) * 0.05, -3.6); }
  for (let i = 0; i < 3; i++) k.ball(0.07, [0xe98fa0, 0xf2d14c, 0xffffff][i], 3.1 + i * 0.6, 1.0, -3.45);
  // lantern post (the lamp spot)
  k.cyl(0.14, 0.18, 0.08, 0x2b2b2b, -4.4, 0.04, -3.4); k.cyl(0.03, 0.03, 1.5, 0x2b2b2b, -4.4, 0.8, -3.4);
  const lampBulb = k.box(0.34, 0.45, 0.34, 0xffd9a0, -4.4, 1.75, -3.4, { shadow: false, emissive: 0xffb860, emissiveIntensity: 1.5 });
  k.box(0.42, 0.06, 0.42, 0x2b2b2b, -4.4, 2.0, -3.4);
  // potted trees (the plant spots)
  k.cyl(0.32, 0.25, 0.5, 0xb5652f, -4.4, 0.25, 2.6); k.cyl(0.04, 0.05, 0.6, 0x6b4f35, -4.4, 0.8, 2.6); k.ball(0.42, 0x4f8a5a, -4.4, 1.35, 2.6); k.ball(0.3, 0x5f9a5a, -4.25, 1.7, 2.7);
  k.cyl(0.24, 0.2, 0.4, 0xb5652f, 4.5, 0.2, -2.6); k.ball(0.32, 0x5f8a5a, 4.5, 0.7, -2.6);
  // string lights: posts at the parapet, bulbs along two swags
  const glow: THREE.Mesh[] = [];
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) k.cyl(0.03, 0.03, 1.8, 0x3a3a3a, x, 1.9, -d / 2 + 0.1);
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) k.cyl(0.03, 0.03, 1.8, 0x3a3a3a, x, 1.9, 1.5);
  const swag = (x0: number, z0: number, x1: number, z1: number, n: number) => {
    for (let i = 0; i <= n; i++) { const t = i / n, sag = Math.sin(t * Math.PI) * 0.35; glow.push(k.ball(0.06, 0xfff0c0, x0 + (x1 - x0) * t, 2.78 - sag, z0 + (z1 - z0) * t, { shadow: false, emissive: 0xffd27a, emissiveIntensity: 1.6 })); }
  };
  swag(-w / 2 + 0.1, -d / 2 + 0.1, w / 2 - 0.1, -d / 2 + 0.1, 16);
  swag(-w / 2 + 0.1, 1.5, w / 2 - 0.1, 1.5, 16);
  const fills = catCorner(k);
  // striped outdoor rug
  const rug = k.tex(128, 128, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#e9dcc0' : '#3d6b5a'; g.fillRect(i * 16, 0, 16, 128); } });
  k.box(3, 0.02, 2, 0xffffff, 0, 0.012, 0.5, { shadow: false, map: rug });
  return {
    lampBulb, lampAt: [-4.4, 1.9, -3.1], glow, screens, curtains: [], ...fills,
    onMood: (m) => { (stars.material as THREE.PointsMaterial).opacity = m === 'night' ? 1 : m === 'evening' ? 0.25 : 0; },
  };
}

const BUILDERS: Record<ThemeId, (k: Kit) => ThemeParts> = { study, library, cafe, rooftop };
export const buildTheme = (id: ThemeId, k: Kit): ThemeParts => BUILDERS[id](k);
