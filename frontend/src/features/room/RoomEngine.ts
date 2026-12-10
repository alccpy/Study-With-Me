import * as THREE from 'three';
import { BOUNDS, COLLIDERS, INTERACTABLES, PLAYER_RADIUS, PLAYER_START, ROOM, SEAT, type InteractionId, type RoomInteractable } from './layout';
import { MOODS, type Mood } from './moods';
import { createPlayer, type PlayerState } from './player';
import { moveWithCollision, nearestInteractable } from './spatial';

export interface RoomCallbacks {
  onNearby: (i: RoomInteractable | null) => void;
  onMessage: (m: string) => void;
}
export type CameraMode = 'overview' | 'follow';

export class RoomEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  private clock = new THREE.Clock();
  private raf = 0;
  private keys = new Set<string>();
  private player = createPlayer();
  private pos = { ...PLAYER_START };
  private facing = Math.PI;
  private state: PlayerState = 'idle';
  private actionUntil = 0;
  private nearby: RoomInteractable | null = null;
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  private lampLight = new THREE.PointLight(0xffc27a, 6, 9, 2);
  private lampOn = true;
  private lampBulb!: THREE.Mesh;
  private screen!: THREE.Mesh;
  private curtains: THREE.Mesh[] = [];
  private curtainsOpen = true;
  private curtainT = 1;
  private mode: CameraMode = 'overview';
  private reduced = false;
  private camPos = new THREE.Vector3();
  private disposables: { dispose(): void }[] = [];

  constructor(private canvas: HTMLCanvasElement, private cb: RoomCallbacks) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.buildRoom();
    this.scene.add(this.hemi, this.sun, this.sun.target, this.lampLight, this.player.group);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    this.setMood('afternoon');
    this.player.group.position.set(this.pos.x, 0, this.pos.z);
    this.camPos.set(0, 9, 9);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  /* ---------- public API ---------- */
  setMood(m: Mood) {
    const p = MOODS[m];
    this.scene.background = new THREE.Color(p.sky);
    this.hemi.color.set(p.hemi.sky); this.hemi.groundColor.set(p.hemi.ground); this.hemi.intensity = p.hemi.intensity;
    this.sun.color.set(p.sun.color); this.sun.intensity = p.sun.intensity; this.sun.position.set(...p.sun.pos);
    this.lampBase = p.lamp;
    this.applyLamp();
  }
  setCameraMode(m: CameraMode) { this.mode = m; }
  setReducedMotion(v: boolean) { this.reduced = v; }
  interact() { if (this.nearby) this.perform(this.nearby.id); }
  resize() {
    const p = this.canvas.parentElement;
    if (!p || !p.clientWidth || !p.clientHeight) return;
    this.renderer.setSize(p.clientWidth, p.clientHeight, false);
    this.camera.aspect = p.clientWidth / p.clientHeight;
    this.camera.updateProjectionMatrix();
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => x.dispose());
    });
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
  }

  /* ---------- input ---------- */
  private onKeyDown = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.matches?.('input,textarea,select')) return;
    const k = e.key.toLowerCase();
    if (k === 'e' && !e.repeat) { this.interact(); return; }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { this.keys.add(k); e.preventDefault(); }
  };
  private onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()); };
  private onBlur = () => this.keys.clear();

  /* ---------- interactions ---------- */
  private lampBase = 6;
  private applyLamp() {
    this.lampLight.intensity = this.lampOn ? this.lampBase : 0;
    (this.lampBulb.material as THREE.MeshStandardMaterial).emissiveIntensity = this.lampOn ? 1.5 : 0;
    (this.screen.material as THREE.MeshStandardMaterial).emissiveIntensity = this.state === 'sitting' ? 1.2 : 0.35;
  }
  private perform(id: InteractionId) {
    if (this.state === 'sitting') {
      if (id === 'chair') { this.state = 'idle'; this.pos = { x: SEAT.x, z: SEAT.z + 0.9 }; this.cb.onMessage('Stood up'); this.applyLamp(); }
      else if (id === 'computer') this.cb.onMessage('The Productivity tools are coming in Phase 6.');
      return;
    }
    switch (id) {
      case 'chair': this.state = 'sitting'; this.pos = { ...SEAT }; this.facing = Math.PI; this.cb.onMessage('Sitting at the desk'); this.applyLamp(); break;
      case 'lamp': this.lampOn = !this.lampOn; this.applyLamp(); this.cb.onMessage(this.lampOn ? 'Lamp on' : 'Lamp off'); this.pulse(); break;
      case 'curtains': this.curtainsOpen = !this.curtainsOpen; this.cb.onMessage(this.curtainsOpen ? 'Curtains opened' : 'Curtains closed'); this.pulse(); break;
      case 'computer': this.cb.onMessage('Sit at the desk first to use the computer.'); break;
      case 'bookshelf': this.cb.onMessage('Lots of books. Nothing to read yet.'); this.pulse(); break;
    }
  }
  private pulse() { this.state = 'interacting'; this.actionUntil = performance.now() + 700; }

  /* ---------- scene ---------- */
  private box(w: number, h: number, d: number, color: number, x: number, y: number, z: number, opts: { shadow?: boolean; rough?: number; emissive?: number } = {}) {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.85, emissive: opts.emissive ?? 0x000000 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = opts.shadow !== false;
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }
  private buildRoom() {
    const { w, d, h } = ROOM;
    // Wooden floor: plank stripes baked into a small canvas texture
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#b98a5b' : '#c4966a'; g.fillRect(0, i * 32, 256, 32); g.fillStyle = 'rgba(57,43,37,.25)'; g.fillRect(0, i * 32, 256, 2); }
    const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(5, 4); tex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(tex);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor);
    // Walls (front wall omitted so the overview camera can see in)
    this.box(w, h, 0.2, 0xf5efe6, 0, h / 2, -d / 2 - 0.1, { shadow: false });
    this.box(0.2, h, d, 0xeadfce, -w / 2 - 0.1, h / 2, 0, { shadow: false });
    this.box(0.2, h, d, 0xeadfce, w / 2 + 0.1, h / 2, 0, { shadow: false });
    // Window on the back wall + glow
    this.box(2.4, 1.6, 0.06, 0xbfe3ff, 0, 1.9, -d / 2 + 0.03, { shadow: false, emissive: 0x6fa8d6 });
    this.box(2.6, 0.08, 0.1, 0x72543e, 0, 2.74, -d / 2 + 0.05, { shadow: false });
    this.box(2.6, 0.08, 0.1, 0x72543e, 0, 1.06, -d / 2 + 0.05, { shadow: false });
    this.box(0.08, 1.7, 0.1, 0x72543e, 0, 1.9, -d / 2 + 0.05, { shadow: false });
    // Curtains (scale in X to open/close)
    for (const s of [-1, 1]) {
      const cu = this.box(0.7, 1.9, 0.08, 0xe9b9a4, s * 1.55, 1.85, -d / 2 + 0.12, { shadow: false });
      cu.userData.side = s; this.curtains.push(cu);
    }
    // Desk, chair, monitor, computer
    this.box(2.2, 0.08, 0.9, 0x72543e, -2.5, 0.75, -3.3);
    for (const [x, z] of [[-3.5, -3.65], [-1.5, -3.65], [-3.5, -2.95], [-1.5, -2.95]]) this.box(0.08, 0.75, 0.08, 0x5a4130, x, 0.375, z);
    this.screen = this.box(0.9, 0.55, 0.05, 0x1a1a1a, -2.5, 1.2, -3.55, { emissive: 0x9eafbe });
    this.box(0.12, 0.25, 0.1, 0x333333, -2.5, 0.92, -3.55);
    this.box(0.35, 0.3, 0.45, 0x2b2b2b, -1.6, 0.94, -3.4);
    this.box(0.5, 0.05, 0.18, 0xdddddd, -2.5, 0.8, -3.1);
    this.box(0.55, 0.08, 0.55, 0x9eafbe, -2.5, 0.48, -2.5);
    this.box(0.55, 0.6, 0.08, 0x9eafbe, -2.5, 0.8, -2.2);
    this.box(0.08, 0.45, 0.08, 0x333333, -2.5, 0.22, -2.5);
    // Bookshelf with books
    this.box(1.8, 2.6, 0.6, 0x8a6446, 3.6, 1.3, -3.6);
    const book = [0xe9b9a4, 0x9eafbe, 0xa9b9a0, 0xc7a889, 0x72543e];
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) this.box(0.2, 0.4, 0.4, book[(r + i) % book.length], 2.95 + i * 0.26, 0.55 + r * 0.6, -3.3);
    // Floor lamp
    this.box(0.3, 0.05, 0.3, 0x333333, -4.4, 0.03, -3.4);
    this.box(0.06, 1.5, 0.06, 0x333333, -4.4, 0.78, -3.4);
    this.lampBulb = this.box(0.45, 0.35, 0.45, 0xf3d28a, -4.4, 1.65, -3.4, { shadow: false, emissive: 0xffc27a });
    this.lampLight.position.set(-4.4, 1.7, -3.1);
    // Plants
    this.box(0.5, 0.45, 0.5, 0xc9a67a, -4.4, 0.225, 2.6);
    this.box(0.4, 0.7, 0.4, 0x5f8a5a, -4.4, 0.8, 2.6);
    this.box(0.3, 0.5, 0.3, 0x6f9a68, -4.4, 1.3, 2.6);
    this.box(0.4, 0.4, 0.4, 0xc9a67a, 4.5, 0.2, -2.6);
    this.box(0.3, 0.5, 0.3, 0x5f8a5a, 4.5, 0.65, -2.6);
    // Cat tree (static furniture only)
    this.box(1.0, 0.1, 1.0, 0xc9a67a, 4.3, 0.05, 1.2);
    this.box(0.2, 1.6, 0.2, 0xb08a5e, 4.3, 0.85, 1.2);
    this.box(0.9, 0.1, 0.9, 0xc9a67a, 4.3, 1.1, 1.2);
    this.box(0.7, 0.1, 0.7, 0xc9a67a, 4.3, 1.7, 1.2);
    // Food and water bowls
    this.box(0.4, 0.1, 0.4, 0xe9b9a4, 1.2, 0.05, 3.6);
    this.box(0.4, 0.1, 0.4, 0x9eafbe, 1.9, 0.05, 3.6);
    // Rug
    this.box(3, 0.02, 2, 0xa9b9a0, 0, 0.012, 0.5, { shadow: false });
  }

  /* ---------- loop ---------- */
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1), t = this.clock.elapsedTime;
    if (this.state === 'interacting' && performance.now() > this.actionUntil) this.state = 'idle';
    let moving = false;
    if (this.state !== 'sitting') {
      const k = this.keys;
      const dx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      const dz = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
      if (dx || dz) {
        const l = Math.hypot(dx, dz), sp = 3.2 * dt;
        this.pos = moveWithCollision(this.pos, (dx / l) * sp, (dz / l) * sp, PLAYER_RADIUS, COLLIDERS, BOUNDS);
        this.facing = Math.atan2(dx, dz);
        moving = true;
        if (this.state !== 'interacting') this.state = 'walking';
      } else if (this.state === 'walking') this.state = 'idle';
    }
    void moving;
    this.player.group.position.set(this.pos.x, 0, this.pos.z);
    let dr = this.facing - this.player.group.rotation.y;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    this.player.group.rotation.y += dr * Math.min(1, dt * 12);
    this.player.setPose(this.state, this.reduced ? 0 : t, dt);

    // Curtains
    const target = this.curtainsOpen ? 1 : 0;
    this.curtainT += (target - this.curtainT) * (this.reduced ? 1 : Math.min(1, dt * 4));
    const sway = this.reduced ? 0 : Math.sin(t * 0.8) * 0.01;
    for (const cu of this.curtains) {
      const sc = 0.35 + (1 - this.curtainT) * 1.55; // open = narrow bunched; closed = wide
      cu.scale.x = sc;
      cu.position.x = (cu.userData.side as number) * (this.curtainsOpen ? 1.55 : 0.45 + (1 - sc * 0.3) * 0.5) + sway;
    }

    // Nearby interactable (while sitting only the chair/computer remain relevant)
    const list = this.state === 'sitting' ? INTERACTABLES.filter((i) => i.id === 'chair' || i.id === 'computer') : INTERACTABLES;
    const near = nearestInteractable(list, this.pos) as RoomInteractable | null;
    const label = near && this.state === 'sitting' && near.id === 'chair' ? { ...near, label: 'Stand up' } : near;
    if ((label?.id ?? null) !== (this.nearby?.id ?? null) || label?.label !== this.nearby?.label) { this.nearby = label; this.cb.onNearby(label); }

    // Camera
    const ov = new THREE.Vector3(0, 8.5, 9.5), look = new THREE.Vector3(0, 0.8, -0.5);
    if (this.mode === 'follow') {
      ov.set(this.pos.x, 4.2, this.pos.z + 5.2);
      look.set(this.pos.x, 1, this.pos.z);
    }
    this.camPos.lerp(ov, this.reduced ? 1 : Math.min(1, dt * 4));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(look);
    this.renderer.render(this.scene, this.camera);
  };
}
