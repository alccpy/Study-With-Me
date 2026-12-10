import * as THREE from 'three';

/** Simple shapes built in code, one builder per furniture key (furniture_items.asset_path). Origin is the floor centre of the footprint. */
const mat = (color: number, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough });
function part(g: THREE.Group, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rough?: number) {
  const m = new THREE.Mesh(geo, mat(color, rough)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 20) => new THREE.CylinderGeometry(rt, rb, h, seg);

type Builder = (g: THREE.Group) => void;
const BUILDERS: Record<string, Builder> = {
  armchair: (g) => {
    part(g, box(1.0, 0.4, 1.0), 0x9c6b52, 0, 0.2, 0);                       // seat base
    part(g, box(0.8, 0.14, 0.8), 0xc98f6d, 0, 0.47, 0.04);                  // cushion
    part(g, box(1.0, 0.7, 0.2), 0x9c6b52, 0, 0.75, -0.4);                   // back
    part(g, box(0.18, 0.3, 0.84), 0x8a5b45, -0.45, 0.55, 0.02);             // arms
    part(g, box(0.18, 0.3, 0.84), 0x8a5b45, 0.45, 0.55, 0.02);
  },
  beanbag: (g) => { const m = part(g, new THREE.SphereGeometry(0.45, 20, 14), 0x7e9ec4, 0, 0.28, 0); m.scale.set(1, 0.65, 1); },
  cushion: (g) => { part(g, cyl(0.3, 0.3, 0.12, 24), 0xd98a8a, 0, 0.06, 0); part(g, cyl(0.06, 0.06, 0.02, 12), 0xb86a6a, 0, 0.13, 0); },
  'side-table': (g) => {
    part(g, cyl(0.3, 0.3, 0.04, 24), 0xb08057, 0, 0.5, 0);
    for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) part(g, cyl(0.025, 0.025, 0.5, 8), 0x8a6240, x, 0.25, z);
  },
  bookshelf: (g) => {
    part(g, box(1.4, 0.9, 0.5), 0xa8794f, 0, 0.45, 0);
    const colors = [0xc0584a, 0x4f7ea8, 0xd9b44a, 0x6f9a62, 0x9a7ab8];
    for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) part(g, box(0.1, 0.28 + (i % 3) * 0.03, 0.34), colors[(i + row) % colors.length], -0.56 + i * 0.14, 0.3 + row * 0.4, 0.06);
  },
  'floor-lamp': (g) => {
    part(g, cyl(0.16, 0.18, 0.04, 20), 0x5b4636, 0, 0.02, 0);
    part(g, cyl(0.02, 0.02, 1.4, 8), 0x5b4636, 0, 0.72, 0);
    const shade = part(g, cyl(0.14, 0.2, 0.28, 20), 0xf3d9a4, 0, 1.5, 0); (shade.material as THREE.MeshStandardMaterial).emissive.setHex(0x7a5a20);
  },
  fern: (g) => {
    part(g, cyl(0.2, 0.15, 0.3, 16), 0xb5694a, 0, 0.15, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, leaf = part(g, new THREE.ConeGeometry(0.07, 0.5, 6), 0x4f8a4a, Math.cos(a) * 0.12, 0.52, Math.sin(a) * 0.12);
      leaf.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    }
  },
  'tall-plant': (g) => {
    part(g, cyl(0.24, 0.18, 0.4, 16), 0xe3d5be, 0, 0.2, 0);
    part(g, cyl(0.03, 0.03, 0.9, 8), 0x6b4f35, 0, 0.8, 0);
    for (let i = 0; i < 4; i++) { const m = part(g, new THREE.SphereGeometry(0.28 - i * 0.03, 12, 10), 0x5a9a52, Math.sin(i * 2) * 0.06, 1.0 + i * 0.28, Math.cos(i * 2) * 0.06); m.scale.y = 0.8; }
  },
  'round-rug': (g) => { part(g, cyl(1.0, 1.0, 0.02, 40), 0xc98f8f, 0, 0.01, 0); part(g, cyl(0.7, 0.7, 0.025, 40), 0xe8cfc0, 0, 0.012, 0); part(g, cyl(0.35, 0.35, 0.03, 40), 0xc98f8f, 0, 0.014, 0); },
  'striped-rug': (g) => {
    const colors = [0x6f8fa8, 0xe8dcc2, 0x6f8fa8, 0xe8dcc2, 0x6f8fa8, 0xe8dcc2];
    colors.forEach((c, i) => part(g, box(2.4, 0.02, 1.6 / colors.length), c, 0, 0.01, -0.8 + (i + 0.5) * (1.6 / colors.length)));
  },
  'cat-bed': (g) => {
    const ring = part(g, new THREE.TorusGeometry(0.28, 0.1, 10, 24), 0xb98a6a, 0, 0.1, 0); ring.rotation.x = Math.PI / 2;
    part(g, cyl(0.28, 0.28, 0.06, 24), 0xe9c9b0, 0, 0.05, 0);
  },
  crate: (g) => {
    part(g, box(0.6, 0.4, 0.6), 0xb58a5a, 0, 0.2, 0);
    for (const y of [0.08, 0.2, 0.32]) part(g, box(0.62, 0.03, 0.62), 0x8a6240, 0, y, 0);
  },
};

/** Builds the model, or a plain labelled block if the key is unknown (so a new server item never crashes a room). */
export function buildFurniture(key: string, size?: { width: number; depth: number }): THREE.Group {
  const g = new THREE.Group();
  const b = BUILDERS[key];
  if (b) b(g); else part(g, box(size?.width ?? 0.6, 0.5, size?.depth ?? 0.6), 0xaaaaaa, 0, 0.25, 0);
  return g;
}
export const hasModel = (key: string) => key in BUILDERS;
export const MODEL_KEYS = Object.keys(BUILDERS);

export function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mt = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mt) (Array.isArray(mt) ? mt : [mt]).forEach((x) => x.dispose());
  });
}
