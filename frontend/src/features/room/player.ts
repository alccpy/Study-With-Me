import * as THREE from 'three';
import { ACCESSORY_COLORS, CLOTH_COLORS, HAIR_COLORS, SKIN_TONES, type Look } from '../character/look';

export type PlayerState = 'idle' | 'walking' | 'sitting' | 'interacting' | 'crouching' | 'bending';
type Pose = { legL: number; legR: number; armL: number; armR: number; y: number; lean: number };

const hex = (s: string) => new THREE.Color(s);
/** A darker (f < 1) or lighter shade of a colour. */
const shade = (c: string, f: number) => '#' + hex(c).multiplyScalar(f).getHexString();

/**
 * Stylized primitive character built from a Look (body, skin, hair, top, bottoms, shoes, hat), with procedural idle, walk, sit,
 * interaction, squat (to pet) and bend-over (to fill a bowl) animation. Faces +Z. `setLook` rebuilds the clothes and hair in place.
 */
export function createPlayer(initial: Look) {
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);
  // The upper body hangs from the hips, so leaning bends the character at the waist and not around the feet.
  const body = new THREE.Group(); body.position.set(0, 0.85, 0); rig.add(body);
  const head = new THREE.Group(); head.position.set(0, 0.85, 0); body.add(head);
  const pivot = (x: number, y: number, parent: THREE.Object3D = rig) => { const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); return p; };
  const legL = pivot(-0.12, 0.85), legR = pivot(0.12, 0.85), armL = pivot(-0.32, 0.55, body), armR = pivot(0.32, 0.55, body);

  let built: THREE.Mesh[] = [];
  let mats = new Map<string, THREE.MeshStandardMaterial>();
  let torso: THREE.Mesh | null = null;
  let look = initial;

  const mat = (color: string) => { let m = mats.get(color); if (!m) { m = new THREE.MeshStandardMaterial({ color: hex(color), roughness: 0.8 }); mats.set(color, m); } return m; };
  const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, parent: THREE.Object3D, rot?: [number, number, number]) => {
    const mesh = new THREE.Mesh(geo, mat(color));
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = true;
    parent.add(mesh); built.push(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D, rot?: [number, number, number]) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z, parent, rot);
  const ball = (r: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D) => add(new THREE.SphereGeometry(r, 12, 10), color, x, y, z, parent);
  const cone = (r: number, h: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D, rot?: [number, number, number]) => add(new THREE.ConeGeometry(r, h, 10), color, x, y, z, parent, rot);
  const cyl = (rt: number, rb: number, h: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D) => add(new THREE.CylinderGeometry(rt, rb, h, 16), color, x, y, z, parent);
  /** The top half of a sphere, tipped back so the forehead and eyes stay clear. */
  const cap = (r: number, color: string, y: number, tilt: number, parent: THREE.Object3D = head) => add(new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), color, 0, y, 0, parent, [tilt, 0, 0]);

  function clear() {
    for (const m of built) { m.parent?.remove(m); m.geometry.dispose(); }
    built = []; mats.forEach((m) => m.dispose()); mats = new Map(); torso = null;
  }

  function build(l: Look) {
    clear();
    const male = l.body === 1;
    const skin = SKIN_TONES[l.skin], top = CLOTH_COLORS[l.topColor], bottom = CLOTH_COLORS[l.bottomColor];
    const hair = HAIR_COLORS[l.hairColor], shoe = ACCESSORY_COLORS[l.shoeColor], hat = ACCESSORY_COLORS[l.hatColor];
    const dress = l.topStyle === 4;
    const tw = male ? 0.54 : 0.44, td = male ? 0.28 : 0.26;   // torso width and depth

    // --- head and face
    ball(0.2, skin, 0, 0, 0, head);
    ball(0.03, '#222222', -0.07, 0.03, 0.18, head); ball(0.03, '#222222', 0.07, 0.03, 0.18, head);
    box(0.07, 0.014, 0.01, '#8a4a3e', 0, -0.08, 0.195, head);
    if (!male) { ball(0.035, '#f0a0a0', -0.13, -0.03, 0.16, head).scale.set(1, 0.6, 0.3); ball(0.035, '#f0a0a0', 0.13, -0.03, 0.16, head).scale.set(1, 0.6, 0.3); }
    box(0.09, 0.08, 0.09, skin, 0, -0.2, 0, head);   // neck

    // --- torso
    torso = box(tw, 0.6, td, top, 0, 0.3, 0, body);
    if (l.topStyle === 1) { torso.material = mat(skin); box(tw - 0.1, 0.5, td + 0.01, top, 0, 0.27, 0, body); }                       // tank top over bare shoulders
    if (l.topStyle === 2) { box(0.38, 0.16, 0.14, top, 0, 0.62, -0.1, body); box(0.3, 0.12, 0.012, shade(top, 0.75), 0, 0.14, td / 2 + 0.002, body); }   // hood and pocket
    if (l.topStyle === 3) { box(tw + 0.02, 0.6, td + 0.03, top, 0, 0.3, 0, body); box(0.28, 0.05, td + 0.04, '#ffffff', 0, 0.6, 0, body); }   // thick knit and a pale collar
    if (!male) box(0.46, 0.18, 0.27, dress ? top : bottom, 0, -0.01, 0, body);   // hips

    // --- bottoms
    const legW = male ? 0.19 : 0.16;
    for (const leg of [legL, legR]) {
      if (dress || l.bottomStyle === 2) box(legW, 0.85, 0.18, skin, 0, -0.425, 0, leg);            // bare legs under a skirt
      else if (l.bottomStyle === 1) { box(legW + 0.03, 0.4, 0.21, bottom, 0, -0.2, 0, leg); box(legW, 0.45, 0.18, skin, 0, -0.625, 0, leg); }   // shorts
      else box(legW + (l.bottomStyle === 3 ? 0.04 : 0.02), 0.85, 0.2, bottom, 0, -0.425, 0, leg);   // jeans, trousers
    }
    if (dress) cyl(0.25, 0.4, 0.5, top, 0, -0.2, 0, body);
    else if (l.bottomStyle === 2) cyl(0.24, 0.34, 0.3, bottom, 0, -0.12, 0, body);
    else if (l.bottomStyle === 3) box(tw, 0.05, td + 0.01, '#222222', 0, 0.02, 0, body);   // belt

    // --- arms: sleeves by style, skin where there is none
    const armW = male ? 0.12 : 0.1;
    for (const arm of [armL, armR]) {
      if (l.topStyle === 1) box(armW, 0.55, 0.13, skin, 0, -0.275, 0, arm);
      else if (l.topStyle === 2 || l.topStyle === 3) { box(armW + 0.03, 0.46, 0.16, top, 0, -0.23, 0, arm); box(armW, 0.1, 0.12, skin, 0, -0.5, 0, arm); }
      else { box(armW + 0.03, 0.22, 0.16, top, 0, -0.11, 0, arm); box(armW, 0.34, 0.12, skin, 0, -0.38, 0, arm); }
    }

    // --- shoes
    for (const leg of [legL, legR]) {
      if (l.shoeStyle === 0) { box(0.2, 0.1, 0.34, shoe, 0, -0.79, 0.06, leg); box(0.21, 0.04, 0.35, '#f2f2f2', 0, -0.83, 0.06, leg); }
      else if (l.shoeStyle === 1) { box(0.21, 0.27, 0.3, shoe, 0, -0.71, 0.03, leg); box(0.22, 0.04, 0.34, '#2a2a2e', 0, -0.83, 0.05, leg); }
      else { box(0.16, 0.04, 0.3, skin, 0, -0.81, 0.06, leg); box(0.2, 0.025, 0.34, shoe, 0, -0.835, 0.06, leg); box(0.2, 0.03, 0.07, shoe, 0, -0.8, 0.1, leg); }
    }

    // --- hair
    const bun = l.hairStyle;
    if (bun !== 7) {
      if (bun === 0) cap(0.212, hair, 0, -0.6);
      else cap(0.22, hair, 0, -0.5);
      if (bun === 1) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cone(0.05, 0.15, hair, Math.sin(a) * 0.1, 0.2, Math.cos(a) * 0.08 - 0.03, head, [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4]); }
      if (bun === 2) { box(0.42, 0.3, 0.08, hair, 0, -0.04, -0.15, head); box(0.06, 0.25, 0.2, hair, -0.205, -0.02, -0.02, head); box(0.06, 0.25, 0.2, hair, 0.205, -0.02, -0.02, head); }
      if (bun === 3) { box(0.44, 0.62, 0.1, hair, 0, -0.26, -0.16, head); box(0.06, 0.45, 0.18, hair, -0.205, -0.15, -0.03, head); box(0.06, 0.45, 0.18, hair, 0.205, -0.15, -0.03, head); }
      if (bun === 4) { ball(0.04, hair, 0, 0.06, -0.21, head); box(0.07, 0.34, 0.07, hair, 0, -0.12, -0.26, head, [0.15, 0, 0]); }
      if (bun === 5) ball(0.09, hair, 0, 0.24, -0.04, head);
      if (bun === 6) for (const [x, y, z] of [[-0.14, 0.14, 0.02], [0.14, 0.14, 0.02], [0, 0.2, 0.02], [-0.1, 0.18, -0.1], [0.1, 0.18, -0.1], [0, 0.12, -0.19], [-0.19, 0.04, -0.08], [0.19, 0.04, -0.08]]) ball(0.08, hair, x, y, z, head);
    }

    // --- hat or head decoration
    switch (l.hatStyle) {
      case 1: cap(0.24, hat, 0.005, -0.25); add(new THREE.TorusGeometry(0.225, 0.03, 8, 24), hat, 0, 0.03, -0.01, head, [Math.PI / 2 - 0.25, 0, 0]); ball(0.06, '#f2f2f2', 0, 0.245, -0.03, head); break;
      case 2: cap(0.23, hat, 0.01, -0.3); box(0.26, 0.02, 0.17, hat, 0, 0.07, 0.24, head, [0.15, 0, 0]); break;
      case 3: cyl(0.2, 0.21, 0.15, hat, 0, 0.14, 0, head); cyl(0.31, 0.31, 0.02, hat, 0, 0.07, 0, head); break;
      case 4: cone(0.06, 0.13, hat, 0.03, 0.22, 0.08, head, [0, 0, -Math.PI / 2]); cone(0.06, 0.13, hat, 0.17, 0.22, 0.08, head, [0, 0, Math.PI / 2]); ball(0.035, hat, 0.1, 0.22, 0.08, head); break;
      case 5: add(new THREE.TorusGeometry(0.205, 0.02, 8, 24), hat, 0, 0.1, -0.01, head, [Math.PI / 2 - 0.2, 0, 0]); break;
      case 6: add(new THREE.TorusGeometry(0.205, 0.018, 8, 24), hat, 0, 0.1, -0.01, head, [Math.PI / 2 - 0.2, 0, 0]); cone(0.065, 0.15, hat, -0.1, 0.25, 0, head, [0, 0, 0.2]); cone(0.065, 0.15, hat, 0.1, 0.25, 0, head, [0, 0, -0.2]); break;
      case 7: for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; ball(0.04, i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? hat : '#f0cf4c', Math.sin(a) * 0.21, 0.1, Math.cos(a) * 0.2 - 0.01, head); } break;
      case 8: cone(0.11, 0.3, hat, 0, 0.33, -0.02, head, [-0.1, 0, 0]); ball(0.035, '#ffffff', 0, 0.49, -0.05, head); break;
      default: break;
    }
  }
  build(look);

  const cur: Pose = { legL: 0, legR: 0, armL: 0, armR: 0, y: 0, lean: 0 };
  function setPose(state: PlayerState, t: number, dt: number) {
    let tg: Pose = { legL: 0, legR: 0, armL: 0, armR: 0, y: 0, lean: 0 };
    if (state === 'walking') {
      const s = Math.sin(t * 9) * 0.7;
      tg = { legL: s, legR: -s, armL: -s * 0.8, armR: s * 0.8, y: Math.abs(Math.sin(t * 9)) * 0.04, lean: 0 };
    } else if (state === 'sitting') {
      tg = { legL: -1.5, legR: -1.5, armL: -0.9, armR: -0.9, y: -0.4, lean: 0 };
    } else if (state === 'interacting') {
      tg.armR = -2.5 + Math.sin(t * 10) * 0.2;
    } else if (state === 'crouching') {
      // squatting down beside the cat, one hand stroking
      tg = { legL: -1.15, legR: -1.15, armL: -0.7, armR: -1.35 + Math.sin(t * 9) * 0.3, y: -0.42, lean: 0.3 };
    } else if (state === 'bending') {
      // bending over to reach a bowl on the floor
      tg = { legL: -0.35, legR: -0.35, armL: -1.2, armR: -1.3 + Math.sin(t * 7) * 0.1, y: -0.12, lean: 1.05 };
    }
    const k = Math.min(1, dt * 14);
    (Object.keys(cur) as (keyof Pose)[]).forEach((key) => { cur[key] += (tg[key] - cur[key]) * k; });
    legL.rotation.x = cur.legL; legR.rotation.x = cur.legR;
    armL.rotation.x = cur.armL; armR.rotation.x = cur.armR;
    rig.position.y = cur.y;
    body.rotation.x = cur.lean;
    if (torso) torso.scale.y = 1 + Math.sin(t * 2) * 0.01;
  }
  return {
    group, setPose,
    /** Changes what the character wears and looks like, keeping its pose. */
    setLook(l: Look) { look = l; build(l); },
    get look() { return look; },
    dispose() { clear(); },
  };
}
