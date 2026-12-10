import * as THREE from 'three';
import { BOUNDS, COLLIDERS, INTERACTABLES, PLAYER_RADIUS, PLAYER_START, ROOM, SEAT, type InteractionId, type RoomInteractable } from './layout';
import { MOODS, type Mood } from './moods';
import { createPlayer, type PlayerState } from './player';
import { CatSim, type CatState, type Needs } from '../cat/catSim';
import { createCatModel } from '../cat/catModel';
import { createCatWorld } from '../cat/world';
import { saveCat, type StoredCat } from '../cat/storage';
import { CAT_START } from './layout';
import { moveWithCollision, nearestInteractable, type Box } from './spatial';
import { buildFurniture, disposeGroup } from '../furniture/furnitureModels';
import { nearestFree, solidBoxes, type PlacedLike } from '../furniture/furnitureLayout';
import type { CatItems, PlacedItem } from '../furniture/furnitureApi';
import { TOY_SPOT } from './layout';

export interface CatInfo { state: CatState; needs: Needs; food: number; water: number; nearCat: boolean; wandOn: boolean; variantId: number; name: string; /** name of another person's cat close enough to pet */ nearOther: string | null }
export interface RoomCallbacks {
  onNearby: (i: RoomInteractable | null) => void;
  onMessage: (m: string) => void;
  onCat: (c: CatInfo) => void;
  /** Called about 8 times a second while you move, and once when you stop. Used to show you to the others in a shared room. */
  onLocalMove?: (x: number, z: number, heading: number, moving: boolean) => void;
  /** About 5 times a second while your cat changes, and at least once a second: shows your cat to the others. */
  onLocalCat?: (c: { variantId: number; name: string; x: number; z: number; heading: number; state: string }) => void;
  /** You petted another person's cat. */
  onPetOther?: (ownerId: string) => void;
}
export interface RemoteCatView { variantId: number; name: string; x: number; z: number; heading: number; state: string }

/** What the engine needs to draw another person in the room. */
export interface RemotePlayerView { id: string; name: string; x: number; z: number; heading: number; moving: boolean; status: string; cat: RemoteCatView | null }
interface RemoteCat { model: ReturnType<typeof createCatModel>; fake: CatSim; label: THREE.Sprite; name: string; variantId: number; tx: number; tz: number; th: number }
interface Remote { player: ReturnType<typeof createPlayer>; label: THREE.Sprite; tx: number; tz: number; th: number; moving: boolean; name: string; status: string; cat: RemoteCat | null }
const SHIRTS = [0x4f7ea8, 0xa85f6f, 0x6f9a62, 0x9a7ab8, 0xc4953f, 0x4f9a98, 0xb86e3c, 0x7d7f8e];
const shirtFor = (id: string) => SHIRTS[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % SHIRTS.length];
const STATUS_TEXT: Record<string, string> = { focus: ' · focusing', break: ' · on a break' };
export type CameraMode = 'overview' | 'follow';

export class RoomEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  private clock = new THREE.Clock();
  private raf = 0;
  private keys = new Set<string>();
  private player = createPlayer();
  private remotes = new Map<string, Remote>();
  private lastCatSent = { x: NaN, z: NaN, h: NaN, state: '', at: -99, key: '' };
  private lastSent = { x: NaN, z: NaN, h: NaN, moving: false, at: 0 };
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
  readonly sim: CatSim;
  private catModel: ReturnType<typeof createCatModel>;
  private variantId: number;
  private catName: string;
  private wandOn = false;
  private wandPointer = { x: 0, z: 0, at: -99 };
  private wandBall!: THREE.Mesh;
  private wandLine!: THREE.Line;
  private foodFill!: THREE.Mesh;
  private waterFill!: THREE.Mesh;
  private ray = new THREE.Raycaster();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private nextCatInfo = 0;
  private nextSave = 0;
  private colliders: Box[] = COLLIDERS;                       // the room's own furniture plus whatever has been placed
  private furnitureGroup = new THREE.Group();
  private foodBonus = 0;
  private waterBonus = 0;
  private toyModel: THREE.Group | null = null;
  private toyKey: string | null = null;
  private toyStrength = 0;
  private debugCam: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;

  constructor(private canvas: HTMLCanvasElement, private cb: RoomCallbacks, stored: StoredCat, private uid: string) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.buildRoom();
    this.scene.add(this.furnitureGroup);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.lampLight, this.player.group);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    this.setMood('afternoon');
    // --- cat ---
    this.variantId = stored.variantId;
    this.catName = stored.name;
    this.sim = new CatSim(createCatWorld());
    this.sim.pos = { x: CAT_START.x, y: 0, z: CAT_START.z };
    if (stored.snapshot) this.sim.restore(stored.snapshot);
    this.catModel = createCatModel(this.variantId);
    this.scene.add(this.catModel.group);
    this.wandBall = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe9b9a4, emissive: 0xe9b9a4, emissiveIntensity: 0.4 }));
    this.wandBall.visible = false;
    this.wandLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x392b25 }));
    this.wandLine.visible = false; this.wandLine.frustumCulled = false;
    this.scene.add(this.wandBall, this.wandLine);
    canvas.addEventListener('pointermove', this.onPointer);
    this.player.group.position.set(this.pos.x, 0, this.pos.z);
    this.camPos.set(0, 9, 9);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  /* ---------- public API ---------- */
  /** What is equipped on your cat (Phase 10d): food and water kinds give a bonus when refilled; a toy lies on the floor and the cat plays with it. */
  setCatItems(items: CatItems | null) {
    this.foodBonus = items?.food?.effect ?? 0;
    this.waterBonus = items?.water?.effect ?? 0;
    this.toyKey = items?.toy?.assetPath ?? null; this.toyStrength = items?.toy?.effect ?? 0;
    this.placeToy();
  }
  private placeToy() {
    if (this.toyModel) { this.scene.remove(this.toyModel); disposeGroup(this.toyModel); this.toyModel = null; }
    if (!this.toyKey) { this.sim.world.toy = null; return; }
    // the usual spot, or the nearest free one if a placed item is there
    const p = nearestFree(TOY_SPOT, this.colliders, 0.45);
    this.toyModel = buildFurniture(this.toyKey); this.toyModel.position.set(p.x, 0, p.z); this.scene.add(this.toyModel);
    this.sim.world.toy = { x: p.x, z: p.z, strength: this.toyStrength };
  }
  /** Shows these placed items (replacing any shown before). Solid ones block you and the cat; rugs and the cat bed do not. */
  setFurniture(list: PlacedItem[]) {
    for (const c of [...this.furnitureGroup.children]) { this.furnitureGroup.remove(c); disposeGroup(c); }
    for (const it of list) {
      const m = buildFurniture(it.assetPath, it);
      m.position.set(it.x, 0, it.z); m.rotation.y = it.rotationY;
      this.furnitureGroup.add(m);
    }
    const placed = solidBoxes(list as PlacedLike[]);
    this.colliders = [...COLLIDERS, ...placed];
    this.sim.world.colliders = this.colliders;
    if (this.toyKey) this.placeToy();
    // if a placed item now stands where you or the cat are, step out of it (only placed items are checked: you may be sitting at the desk, the cat on its tree)
    this.pos = nearestFree(this.pos, placed, PLAYER_RADIUS);
    this.player.group.position.set(this.pos.x, 0, this.pos.z);
    const c = nearestFree({ x: this.sim.pos.x, z: this.sim.pos.z }, placed, 0.2);
    if (c.x !== this.sim.pos.x || c.z !== this.sim.pos.z) { this.sim.pos = { x: c.x, y: this.sim.pos.y, z: c.z }; }
  }
  setMood(m: Mood) {
    const p = MOODS[m];
    this.scene.background = new THREE.Color(p.sky);
    this.hemi.color.set(p.hemi.sky); this.hemi.groundColor.set(p.hemi.ground); this.hemi.intensity = p.hemi.intensity;
    this.sun.color.set(p.sun.color); this.sun.intensity = p.sun.intensity; this.sun.position.set(...p.sun.pos);
    this.lampBase = p.lamp;
    this.applyLamp();
  }
  setCameraMode(m: CameraMode) { this.mode = m; }
  petCat() {
    if (this.catNear()) { this.sim.pet(); this.cb.onMessage('You pet the cat'); this.emitCat(true); return; }
    const o = this.nearestOtherCat();
    if (o) { this.cb.onPetOther?.(o.id); this.cb.onMessage(`You pet ${o.cat.name}`); }
  }
  /** Another person pets your cat (the server only passes this on when they are really beside it). */
  petByOther(who: string) { this.sim.pet(); this.cb.onMessage(`${who} pets your cat`); this.emitCat(true); }
  private nearestOtherCat(): { id: string; cat: RemoteCat } | null {
    let best: { id: string; cat: RemoteCat } | null = null, bd = 2.6;
    for (const [id, r] of this.remotes) {
      if (!r.cat) continue;
      const d = Math.hypot(this.pos.x - r.cat.fake.pos.x, this.pos.z - r.cat.fake.pos.z);
      if (d < bd) { bd = d; best = { id, cat: r.cat }; }
    }
    return best;
  }
  feedCat() { if (this.catNear()) { this.sim.feed(this.foodBonus); this.cb.onMessage('Food bowl filled'); this.emitCat(true); } }
  waterCat() { if (this.catNear()) { this.sim.water(this.waterBonus); this.cb.onMessage('Water bowl filled'); this.emitCat(true); } }
  toggleWand() { this.wandOn = !this.wandOn; this.wandBall.visible = this.wandLine.visible = this.wandOn; this.cb.onMessage(this.wandOn ? 'Wand ready: move the pointer over the room' : 'Wand put away'); this.emitCat(true); }
  setCatVariant(id: number) {
    if (id === this.variantId) return;
    this.scene.remove(this.catModel.group); this.catModel.dispose();
    this.variantId = id; this.catModel = createCatModel(id); this.scene.add(this.catModel.group);
    this.persist(true); this.emitCat(true);
  }
  setCatName(name: string) { this.catName = name.trim(); this.persist(true); this.emitCat(true); }
  /** Dev-only hook used by browser tests. */
  debugSetCamera(pos: [number, number, number] | null, look?: [number, number, number]) { this.debugCam = pos ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...(look ?? [0, 0.5, 0])) } : null; }
  private catNear() { return Math.hypot(this.pos.x - this.sim.pos.x, this.pos.z - this.sim.pos.z) < 2.6; }
  private persist(immediate = false) { saveCat(this.uid, { variantId: this.variantId, name: this.catName, snapshot: this.sim.snapshot() }, immediate); }
  private onPointer = (e: PointerEvent) => {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const hit = new THREE.Vector3();
    if (this.ray.ray.intersectPlane(this.floorPlane, hit)) {
      this.wandPointer = { x: Math.max(-4.4, Math.min(4.4, hit.x)), z: Math.max(-3.4, Math.min(3.6, hit.z)), at: this.clock.elapsedTime };
    }
  };
  private emitCat(force = false) {
    const t = this.clock.elapsedTime;
    if (!force && t < this.nextCatInfo) return;
    this.nextCatInfo = t + 0.25;
    const w = this.sim.world;
    this.cb.onCat({ state: this.sim.state, needs: { ...this.sim.needs }, food: w.food.amount, water: w.water.amount, nearCat: this.catNear(), wandOn: this.wandOn, variantId: this.variantId, name: this.catName, nearOther: this.nearestOtherCat()?.cat.name ?? null });
  }
  setReducedMotion(v: boolean) { this.reduced = v; }

  /* ---------- other people in a shared room ---------- */
  private makeLabel(text: string): THREE.Sprite {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d')!;
    g.font = '600 40px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(500, g.measureText(text).width + 36);
    g.fillStyle = 'rgba(30,24,20,0.72)'; g.beginPath(); g.roundRect((512 - w) / 2, 14, w, 68, 24); g.fill();
    g.fillStyle = '#fff'; g.fillText(text, 256, 49, 470);
    const tex = new THREE.CanvasTexture(c); this.disposables.push(tex);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(1.6, 0.3, 1); sp.position.y = 2.2; sp.renderOrder = 10;
    return sp;
  }
  /** Makes the avatars match the list: adds new people, moves existing ones, removes people who left. */
  setRemotePlayers(list: RemotePlayerView[]) {
    const ids = new Set(list.map((p) => p.id));
    for (const [id, r] of this.remotes) if (!ids.has(id)) this.dropRemote(id, r);
    for (const p of list) {
      let r = this.remotes.get(p.id);
      const text = p.name + (STATUS_TEXT[p.status] ?? '');
      if (r && (r.name !== p.name || r.status !== p.status)) { r.player.group.remove(r.label); this.disposeLabel(r.label); r.label = this.makeLabel(text); r.player.group.add(r.label); r.name = p.name; r.status = p.status; }
      if (!r) {
        const player = createPlayer(shirtFor(p.id)); const label = this.makeLabel(text);
        player.group.add(label); player.group.position.set(p.x, 0, p.z); player.group.rotation.y = p.heading;
        this.scene.add(player.group);
        r = { player, label, tx: p.x, tz: p.z, th: p.heading, moving: p.moving, name: p.name, status: p.status, cat: null };
        this.remotes.set(p.id, r);
      }
      r.tx = p.x; r.tz = p.z; r.th = p.heading; r.moving = p.moving;
      this.syncRemoteCat(r, p.cat);
    }
  }
  /** Draws, moves or removes another person's cat to match what they told the room. */
  private syncRemoteCat(r: Remote, c: RemoteCatView | null) {
    if (!c) { if (r.cat) this.dropCat(r.cat); r.cat = null; return; }
    if (r.cat && r.cat.variantId !== c.variantId) { this.dropCat(r.cat); r.cat = null; }
    if (!r.cat) {
      const fake = { pos: { x: c.x, y: 0, z: c.z }, heading: c.heading, state: c.state, speed: 0, pounce: 0, hopping: false, perchId: null } as unknown as CatSim;
      const model = createCatModel(c.variantId); this.scene.add(model.group);
      const label = this.makeLabel(c.name); label.scale.set(1.2, 0.22, 1); this.scene.add(label);
      r.cat = { model, fake, label, name: c.name, variantId: c.variantId, tx: c.x, tz: c.z, th: c.heading };
    } else if (r.cat.name !== c.name) {
      this.scene.remove(r.cat.label); this.disposeLabel(r.cat.label);
      r.cat.label = this.makeLabel(c.name); r.cat.label.scale.set(1.2, 0.22, 1); this.scene.add(r.cat.label); r.cat.name = c.name;
    }
    r.cat.tx = c.x; r.cat.tz = c.z; r.cat.th = c.heading; r.cat.fake.state = c.state as CatState;
  }
  private dropCat(c: RemoteCat) { this.scene.remove(c.model.group, c.label); c.model.dispose(); this.disposeLabel(c.label); }
  private disposeLabel(l: THREE.Sprite) { (l.material as THREE.SpriteMaterial).map?.dispose(); l.material.dispose(); }
  private dropRemote(id: string, r: Remote) {
    this.scene.remove(r.player.group); this.remotes.delete(id); this.disposeLabel(r.label);
    if (r.cat) this.dropCat(r.cat);
    r.player.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
  }
  private updateRemotes(dt: number, t: number) {
    const k = Math.min(1, dt * 10);
    for (const r of this.remotes.values()) {
      const g = r.player.group;
      g.position.x += (r.tx - g.position.x) * k; g.position.z += (r.tz - g.position.z) * k;
      let d = r.th - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * Math.min(1, dt * 12);
      r.player.setPose(r.moving ? 'walking' : 'idle', this.reduced ? 0 : t, dt);
      const c = r.cat;
      if (c) {
        const f = c.fake, px = f.pos.x, pz = f.pos.z;
        f.pos.x += (c.tx - px) * k; f.pos.z += (c.tz - pz) * k;
        let h = c.th - f.heading; h = Math.atan2(Math.sin(h), Math.cos(h)); f.heading += h * Math.min(1, dt * 12);
        f.speed = dt > 0 ? Math.min(3, Math.hypot(f.pos.x - px, f.pos.z - pz) / dt) : 0;
        c.model.update(f, t, dt, this.reduced);
        c.label.position.set(f.pos.x, 1.0, f.pos.z);
      }
    }
  }
  /** Tells the room about your cat: when it changes, and every second so a newcomer always learns about it. */
  private sendLocalCat(now: number) {
    if (!this.cb.onLocalCat) return;
    const l = this.lastCatSent, s = this.sim, key = `${this.variantId}|${this.catName}|${s.state}`;
    const changed = key !== l.key || Math.abs(s.pos.x - l.x) > 0.03 || Math.abs(s.pos.z - l.z) > 0.03 || Math.abs(s.heading - l.h) > 0.1;
    if ((changed && now - l.at >= 200) || now - l.at >= 1000) {
      this.lastCatSent = { x: s.pos.x, z: s.pos.z, h: s.heading, state: s.state, at: now, key };
      this.cb.onLocalCat({ variantId: this.variantId, name: this.catName, x: s.pos.x, z: s.pos.z, heading: s.heading, state: s.state });
    }
  }
  private sendLocalMove(now: number) {
    if (!this.cb.onLocalMove) return;
    const l = this.lastSent, moving = this.state === 'walking';
    // written so that the NaN left by announcePosition() counts as changed
    const changed = !(Math.abs(this.pos.x - l.x) <= 0.01) || !(Math.abs(this.pos.z - l.z) <= 0.01) || !(Math.abs(this.facing - l.h) <= 0.05) || moving !== l.moving;
    if (changed && now - l.at >= 120) { this.lastSent = { x: this.pos.x, z: this.pos.z, h: this.facing, moving, at: now }; this.cb.onLocalMove(this.pos.x, this.pos.z, this.facing, moving); }
  }
  /** Sends your position now (used when you enter a shared room). */
  announcePosition() { this.lastSent = { x: NaN, z: NaN, h: NaN, moving: false, at: 0 }; this.sendLocalMove(performance.now()); this.lastCatSent.at = -99; this.sendLocalCat(performance.now()); }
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
    this.canvas.removeEventListener('pointermove', this.onPointer);
    this.persist();
    this.catModel.dispose();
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
    if (!e.repeat && k === '1') { this.petCat(); return; }
    if (!e.repeat && k === '2') { this.feedCat(); return; }
    if (!e.repeat && k === '3') { this.waterCat(); return; }
    if (!e.repeat && k === '4') { this.toggleWand(); return; }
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
    this.foodFill = this.box(0.3, 0.06, 0.3, 0x8a5a3c, 1.2, 0.12, 3.6, { shadow: false });
    this.waterFill = this.box(0.3, 0.06, 0.3, 0x5aa0d8, 1.9, 0.12, 3.6, { shadow: false });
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
        this.pos = moveWithCollision(this.pos, (dx / l) * sp, (dz / l) * sp, PLAYER_RADIUS, this.colliders, BOUNDS);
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
    this.updateRemotes(dt, t);
    this.sendLocalMove(performance.now());

    // Cat
    const t0 = this.clock.elapsedTime;
    const ahead = { x: this.pos.x + Math.sin(this.facing) * 1.3, z: this.pos.z + Math.cos(this.facing) * 1.3 };
    const useP = t0 - this.wandPointer.at < 2.5;
    const wand = { active: this.wandOn, x: useP ? this.wandPointer.x : ahead.x, z: useP ? this.wandPointer.z : ahead.z };
    this.sim.update(dt, { player: { x: this.pos.x, z: this.pos.z }, wand });
    this.catModel.update(this.sim, t, dt, this.reduced);
    this.sendLocalCat(performance.now());
    if (this.wandOn) {
      const bob = this.reduced ? 0 : Math.sin(t * 6) * 0.04;
      this.wandBall.position.set(wand.x, 0.15 + bob, wand.z);
      const hand = new THREE.Vector3(this.pos.x, 1.1, this.pos.z);
      this.wandLine.geometry.setFromPoints([hand, this.wandBall.position]);
    }
    this.foodFill.scale.y = Math.max(0.001, this.sim.world.food.amount / 100); this.foodFill.visible = this.sim.world.food.amount > 0;
    this.waterFill.scale.y = Math.max(0.001, this.sim.world.water.amount / 100); this.waterFill.visible = this.sim.world.water.amount > 0;
    this.emitCat();
    if (t0 > this.nextSave) { this.nextSave = t0 + 3; this.persist(); }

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
    this.camera.position.copy(this.debugCam ? this.debugCam.pos : this.camPos);
    this.camera.lookAt(this.debugCam ? this.debugCam.look : look);
    this.renderer.render(this.scene, this.camera);
  };
}
