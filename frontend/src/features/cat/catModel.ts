import * as THREE from 'three';
import { lookFor, type Look } from './appearance';
import type { CatSim, CatState } from './catSim';
import { findVariant } from './variants';

interface Pose {
  rigY: number; pitch: number; headPitch: number; headYaw: number; headRoll: number;
  fl: number; fr: number; hl: number; hr: number; tailUp: number; tailWag: number; eyes: number; squash: number;
}
const REST: Pose = { rigY: 0, pitch: 0, headPitch: 0, headYaw: 0, headRoll: 0, fl: 0, fr: 0, hl: 0, hr: 0, tailUp: 0.35, tailWag: 0.15, eyes: 1, squash: 1 };

// Deterministic placement for marks so a variant always looks the same.
function lcg(seed: number) { let s = seed; return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; }

/** Procedural stylised cat built from primitives, recoloured per variant, animated per behaviour state. Faces +Z. */
export function createCatModel(variantId: number) {
  const variant = findVariant(variantId);
  const look: Look = lookFor(variant);
  const group = new THREE.Group();
  group.scale.setScalar(CAT_SCALE); // slightly oversized so animations stay readable at room-overview distance
  const rig = new THREE.Group();
  group.add(rig);

  const mats = new Map<number, THREE.MeshStandardMaterial>();
  const M = (c: number) => { let m = mats.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }); mats.set(c, m); } return m; };
  const S = look.size, W = look.width, F = look.fluff;
  const legH = 0.2 * S * look.legLen;
  const r = 0.12 * S * Math.sqrt(F) ;           // body radius
  const half = 0.17 * S;                         // half length of the body's straight section
  const bodyY = legH + r * 0.9;
  const mesh = (g: THREE.BufferGeometry, c: number, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(g, M(c)); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  };

  // body: capsule along Z
  const body = new THREE.Group(); body.position.y = bodyY; rig.add(body);
  const torso = mesh(new THREE.CapsuleGeometry(r, half * 2, 6, 12), look.body, body);
  torso.rotation.x = Math.PI / 2; torso.scale.set(W, 1, 1);          // capsule axis -> Z; X squash after rotation maps to width
  const chestP = mesh(new THREE.SphereGeometry(r * 0.8, 10, 8), look.chest, body, 0, -r * 0.35, half + r * 0.45);
  chestP.scale.set(W, 0.9, 0.9);
  if (look.chest !== look.body) mesh(new THREE.CapsuleGeometry(r * 0.75, half * 1.2, 4, 8), look.chest, body, 0, -r * 0.55, 0.02).rotation.x = Math.PI / 2;

  // marks on the body
  const rnd = lcg(variantId * 7919 + 13);
  const onBody = (theta: number, z: number, out = 1.0) => new THREE.Vector3(Math.sin(theta) * r * W * out, Math.cos(theta) * r * out, z);
  const blob = (c: number, theta: number, z: number, sx: number, sy: number, sz: number) => {
    const p = onBody(theta, z, 0.97);
    const m = mesh(new THREE.SphereGeometry(1, 8, 6), c, body, p.x, p.y, p.z);
    m.scale.set(sx, sy, sz);
    m.rotation.z = -theta; // flatten against the body surface
    return m;
  };
  const zs = (i: number, n: number) => -half * 1.2 + (i / (n - 1)) * (half * 2.4);
  switch (look.pattern) {
    case 'tabby': case 'marbled': {
      const n = look.pattern === 'tabby' ? 6 : 4, thick = look.pattern === 'tabby' ? 0.03 : 0.055;
      for (let i = 0; i < n; i++) {
        const z = zs(i, n);
        for (const side of [-1, 0, 1]) {
          const th = side * 0.95 + (look.pattern === 'marbled' ? (rnd() - 0.5) * 0.4 : 0);
          blob(look.mark, th, z, r * W * (side ? 0.22 : 0.5), 0.012 + thick * 0.2, thick * S * 1.6);
        }
      }
      break;
    }
    case 'spotted':
      for (let i = 0; i < 12; i++) blob(look.mark, (rnd() - 0.5) * 2.3, zs(i % 6, 6) + (rnd() - 0.5) * 0.05, 0.03 * S, 0.012, 0.03 * S);
      break;
    case 'calico':
      blob(0xd9792f, 0.5, zs(1, 5), r * 0.6, 0.02, 0.1 * S); blob(BLACKISH, -0.6, zs(2, 5), r * 0.55, 0.02, 0.09 * S);
      blob(0xd9792f, -0.9, zs(4, 5), r * 0.4, 0.02, 0.08 * S); blob(BLACKISH, 0.2, zs(0, 5), r * 0.45, 0.02, 0.07 * S);
      break;
    case 'tortie':
      for (let i = 0; i < 9; i++) blob(look.mark, (rnd() - 0.5) * 2.6, zs(i % 5, 5) + (rnd() - 0.5) * 0.08, (0.04 + rnd() * 0.04) * S, 0.02, (0.04 + rnd() * 0.05) * S);
      break;
    case 'bicolor': case 'points': case 'tuxedo': case 'solid': default: break;
  }

  // legs
  const legs: THREE.Group[] = [];
  const legAt = (x: number, z: number) => {
    const p = new THREE.Group(); p.position.set(x, -r * 0.2, z); body.add(p);
    const len = bodyY - r * 0.2;
    mesh(new THREE.BoxGeometry(0.06 * S * Math.sqrt(F), len * 0.8, 0.06 * S * Math.sqrt(F)), look.body, p, 0, -len * 0.4, 0);
    mesh(new THREE.BoxGeometry(0.07 * S, len * 0.26, 0.085 * S), look.paws, p, 0, -len * 0.87, 0.01);
    legs.push(p); return p;
  };
  const fl = legAt(-0.075 * S * W, half * 0.85), fr = legAt(0.075 * S * W, half * 0.85);
  const hl = legAt(-0.08 * S * W, -half * 0.85), hr = legAt(0.08 * S * W, -half * 0.85);

  // head
  const head = new THREE.Group(); head.position.set(0, bodyY + r * 0.35, half + r * 0.9); rig.add(head);
  const hr0 = 0.105 * S * Math.sqrt(F);
  const skull = mesh(new THREE.SphereGeometry(hr0, 14, 12), look.head, head);
  skull.scale.set(1.1, 0.95, look.snub ? 0.85 : 1);
  const muz = mesh(new THREE.SphereGeometry(hr0 * 0.5, 10, 8), look.muzzle, head, 0, -hr0 * 0.28, hr0 * (look.snub ? 0.72 : 0.85));
  muz.scale.set(1, 0.75, 0.8);
  mesh(new THREE.SphereGeometry(hr0 * 0.12, 6, 6), look.nose, head, 0, -hr0 * 0.1, hr0 * (look.snub ? 1.08 : 1.2));
  const eyeMeshes: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(hr0 * 0.17, 8, 8), look.eyes, head, sx * hr0 * 0.4, hr0 * 0.16, hr0 * (look.snub ? 0.78 : 0.88));
    e.scale.z = 0.5; eyeMeshes.push(e);
    mesh(new THREE.SphereGeometry(hr0 * 0.07, 6, 6), 0x151515, head, sx * hr0 * 0.4, hr0 * 0.16, hr0 * (look.snub ? 0.88 : 0.97)).scale.z = 0.4;
  }
  const earScale = look.earType === 'big' ? 1.45 : 1;
  for (const sx of [-1, 1]) {
    const e = mesh(new THREE.ConeGeometry(hr0 * 0.42 * earScale, hr0 * 0.8 * earScale, 4), look.ears, head, sx * hr0 * 0.62, hr0 * 0.82, -hr0 * 0.05);
    e.rotation.z = -sx * 0.25;
    if (look.earType === 'fold') { e.scale.set(1, 0.55, 1); e.rotation.x = 0.9; e.position.set(sx * hr0 * 0.7, hr0 * 0.72, hr0 * 0.12); }
  }
  // forehead marks
  if (look.pattern === 'tabby' || look.pattern === 'marbled') for (const dx of [-0.35, 0, 0.35]) mesh(new THREE.BoxGeometry(hr0 * 0.12, hr0 * 0.05, hr0 * 0.5), look.mark, head, dx * hr0, hr0 * 0.88, hr0 * 0.1);
  if (look.pattern === 'bicolor') mesh(new THREE.BoxGeometry(hr0 * 0.3, hr0 * 0.1, hr0 * 0.9), WHITE, head, 0, hr0 * 0.85, hr0 * 0.35); // white blaze
  if (look.pattern === 'calico' || look.pattern === 'tortie') { const p = mesh(new THREE.SphereGeometry(hr0 * 0.45, 8, 6), look.pattern === 'calico' ? 0xd9792f : look.mark, head, hr0 * 0.4, hr0 * 0.55, hr0 * 0.3); p.scale.set(1, 0.5, 1); }

  // tail: four nested segments so it can curl
  const tail = new THREE.Group(); tail.position.set(0, r * 0.1, -half - r * 0.8); body.add(tail);
  const tailSegs: THREE.Group[] = [];
  let parent: THREE.Object3D = tail;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group(); if (i) seg.position.z = -0.09 * S; parent.add(seg);
    const col = (look.pattern === 'tabby' || look.pattern === 'marbled') && i % 2 === 1 ? look.mark : look.tail;
    const rad = 0.032 * S * Math.sqrt(F) * (1 - i * 0.1) * (look.fluff > 1.2 ? 1.25 : 1);
    mesh(new THREE.CapsuleGeometry(rad, 0.07 * S, 4, 8), col, seg, 0, 0, -0.045 * S).rotation.x = Math.PI / 2;
    tailSegs.push(seg); parent = seg;
  }

  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });

  const cur: Pose = { ...REST };
  let phase = 0;

  function target(state: CatState, sim: CatSim, t: number): Pose {
    const p: Pose = { ...REST };
    const walkAmt = Math.min(1, sim.speed / 1.4);
    const run = sim.speed > 2;
    switch (state) {
      case 'WALKING': case 'SEEKING_ATTENTION': case 'PLAYING': case 'IDLE': {
        if (sim.hopping) { p.fl = p.fr = -0.55; p.hl = p.hr = 1.15; p.pitch = -0.35; p.tailUp = 0.2; break; }
        const sw = Math.sin(phase) * (run ? 1.0 : 0.6) * walkAmt;
        p.fl = sw; p.hr = sw; p.fr = -sw; p.hl = -sw;
        p.rigY = Math.abs(Math.sin(phase)) * (run ? 0.04 : 0.012) * walkAmt;
        p.tailUp = 0.5; p.tailWag = 0.2;
        if (state === 'SEEKING_ATTENTION' && sim.speed < 0.1) { sitPose(p); p.tailUp = 0.9; p.tailWag = 0.5; p.headPitch = -0.2; }
        if (state === 'PLAYING') {
          p.headPitch = 0.1; p.tailUp = 0.9;
          if (sim.pounce > 0) { const u = sim.pounce; p.pitch = 0.35 * u; p.rigY = 0.12 * u; p.fl = p.fr = -1.55 * u; p.hl = p.hr = 0.5 * u; }
        }
        break;
      }
      case 'SITTING': sitPose(p); p.headYaw = Math.sin(t * 0.6) * 0.35; break;
      case 'GROOMING': sitPose(p); p.headPitch = 0.6; p.headRoll = Math.sin(t * 7) * 0.12; p.fl = -0.9 + Math.sin(t * 7) * 0.12; p.tailWag = 0.05; break;
      case 'SLEEPING': {
        p.rigY = -legH * 0.6; p.squash = 0.8; p.fl = p.fr = 1.3; p.hl = p.hr = -1.3;
        p.headPitch = 0.55; p.headRoll = 0.35; p.eyes = 0; p.tailUp = -0.2; p.tailWag = 0.02;
        p.pitch = Math.sin(t * 1.6) * 0.02; break;
      }
      case 'EATING': case 'DRINKING':
        p.pitch = 0.2; p.headPitch = 0.9; p.fl = p.fr = 0.2; p.rigY = -0.01 + Math.sin(t * 9) * 0.004; p.tailUp = 0.3; break;
      case 'STRETCHING': p.pitch = 0.5; p.fl = p.fr = -1.7; p.hl = p.hr = -0.5; p.headPitch = -0.2; p.tailUp = 1.1; p.rigY = -0.04; break;
      case 'SCRATCHING': {
        p.pitch = -1.0; p.rigY = 0.0; p.hl = p.hr = 1.0; p.fl = -0.8 + Math.sin(t * 9) * 0.5; p.fr = -0.8 - Math.sin(t * 9) * 0.5; p.headPitch = 0; break;
      }
      case 'BEING_PETTED': sitPose(p); p.eyes = 0; p.headPitch = -0.15 + Math.sin(t * 3) * 0.08; p.headRoll = 0.3; p.tailUp = 1.0; p.tailWag = 0.35; p.rigY += Math.sin(t * 22) * 0.002; break;
    }
    return p;
  }
  function sitPose(p: Pose) { p.pitch = -0.75; p.rigY = -legH * 0.5; p.fl = p.fr = 0.75; p.hl = p.hr = -0.8; p.tailUp = 0.05; p.tailWag = 0.1; p.headPitch = 0.05; p.headYaw = 0; }

  function update(sim: CatSim, t: number, dt: number, reduced: boolean) {
    phase += dt * (6 + sim.speed * 2.2);
    const tg = target(sim.state, sim, reduced ? 0 : t);
    const k = Math.min(1, dt * 10);
    (Object.keys(cur) as (keyof Pose)[]).forEach((key) => { cur[key] += (tg[key] - cur[key]) * k; });
    group.position.set(sim.pos.x, sim.pos.y, sim.pos.z);
    group.rotation.y = sim.heading;
    rig.position.y = cur.rigY;
    body.rotation.x = cur.pitch; body.scale.y = cur.squash;
    const y0 = r * 0.35, z0 = half + r * 0.9, cs = Math.cos(cur.pitch), sn = Math.sin(cur.pitch);
    head.position.set(0, bodyY + y0 * cs - z0 * sn, z0 * cs + y0 * sn);
    head.rotation.set(cur.headPitch, cur.headYaw, cur.headRoll);
    fl.rotation.x = cur.fl; fr.rotation.x = cur.fr; hl.rotation.x = cur.hl; hr.rotation.x = cur.hr;
    const wag = reduced ? 0 : Math.sin(t * 3.2) * cur.tailWag;
    tail.rotation.x = -cur.tailUp * 0.9;
    tailSegs.forEach((s, i) => { s.rotation.y = wag * (0.6 + i * 0.4); s.rotation.x = -cur.tailUp * 0.25 * (i ? 1 : 0); });
    eyeMeshes.forEach((e) => { e.scale.y = 0.15 + 0.85 * cur.eyes; });
  }
  function dispose() {
    group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
    mats.forEach((m) => m.dispose());
  }
  return { group, update, dispose, variantId };
}

const BLACKISH = 0x2b2b2e, WHITE = 0xf4f1ea, CAT_SCALE = 1.35;
