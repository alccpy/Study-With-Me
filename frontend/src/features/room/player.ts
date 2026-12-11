import * as THREE from 'three';

export type PlayerState = 'idle' | 'walking' | 'sitting' | 'interacting' | 'crouching' | 'bending';
type Pose = { legL: number; legR: number; armL: number; armR: number; y: number; lean: number };

/** Stylized primitive character with procedural idle, walk, sit, interaction, squat (to pet) and bend-over (to fill a bowl) animation. Faces +Z. */
export function createPlayer(shirtColor = 0x72543e) {
  const group = new THREE.Group();
  const rig = new THREE.Group();
  group.add(rig);
  const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
  const skin = mat(0xe9b9a4), shirt = mat(shirtColor), pants = mat(0x392b25), dark = mat(0x222222);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  // The upper body hangs from the hips, so leaning bends the character at the waist and not around the feet.
  const body = new THREE.Group(); body.position.set(0, 0.85, 0); rig.add(body);
  const torso = add(new THREE.BoxGeometry(0.5, 0.6, 0.28), shirt, 0, 0.3, 0, body);
  add(new THREE.SphereGeometry(0.2, 16, 12), skin, 0, 0.85, 0, body);
  add(new THREE.SphereGeometry(0.03, 8, 8), dark, -0.07, 0.88, 0.18, body);
  add(new THREE.SphereGeometry(0.03, 8, 8), dark, 0.07, 0.88, 0.18, body);
  const pivot = (x: number, y: number, parent: THREE.Object3D = rig) => { const p = new THREE.Group(); p.position.set(x, y, 0); parent.add(p); return p; };
  const legL = pivot(-0.12, 0.85), legR = pivot(0.12, 0.85), armL = pivot(-0.32, 0.55, body), armR = pivot(0.32, 0.55, body);
  add(new THREE.BoxGeometry(0.18, 0.85, 0.2), pants, 0, -0.42, 0, legL);
  add(new THREE.BoxGeometry(0.18, 0.85, 0.2), pants, 0, -0.42, 0, legR);
  add(new THREE.BoxGeometry(0.12, 0.55, 0.14), shirt, 0, -0.27, 0, armL);
  add(new THREE.BoxGeometry(0.12, 0.55, 0.14), shirt, 0, -0.27, 0, armR);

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
    torso.scale.y = 1 + Math.sin(t * 2) * 0.01;
  }
  return { group, setPose };
}
