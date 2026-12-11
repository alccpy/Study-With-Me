import * as THREE from 'three';
import { BOUNDS, COLLIDERS, FOOD_BOWL, INTERACTABLES, PLAYER_RADIUS, PLAYER_START, ROOM, SEATS, WATER_BOWL, seatAt, type InteractionId, type RoomInteractable, type Seat } from './layout';
import { ScreenDisplay } from './screenDisplay';
import { SHELF_LABEL, SHELF_MESSAGE, WINDOW_LABEL, type ThemeId } from './themes';
import { buildTheme, type Kit, type MeshOpts, type ThemeParts } from './themeScenes';
import { MOODS, type Mood } from './moods';
import { createPlayer, type PlayerState } from './player';
import { DEFAULT_LOOK, lookFromId, sameLook, type Look } from '../character/look';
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
export interface RemotePlayerView { id: string; name: string; x: number; z: number; heading: number; moving: boolean; status: string; look: Look | null; cat: RemoteCatView | null }
interface RemoteCat { model: ReturnType<typeof createCatModel>; fake: CatSim; label: THREE.Sprite; name: string; variantId: number; tx: number; tz: number; th: number }
interface Remote { player: ReturnType<typeof createPlayer>; label: THREE.Sprite; tx: number; tz: number; th: number; moving: boolean; name: string; status: string; look: Look; cat: RemoteCat | null }
const STATUS_TEXT: Record<string, string> = { focus: ' · focusing', break: ' · on a break' };
export type CameraMode = 'overview' | 'follow';
type CatAction = 'pet' | 'feed' | 'water';

export class RoomEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  private clock = new THREE.Clock();
  private raf = 0;
  private keys = new Set<string>();
  private player = createPlayer(DEFAULT_LOOK);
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
  private glow: THREE.Mesh[] = [];
  private screens: THREE.Mesh[] = [];                      // one per desk seat
  private screenBase: { color: number; intensity: number }[] = [];
  private screenOn: boolean[] = [];
  private display = new ScreenDisplay();
  private seat: Seat | null = null;                          // the seat you are sitting in
  private task: { kind: CatAction; x: number; z: number; stop: number; face: { x: number; z: number }; stuck: number; until: number } | null = null;   // walking to the cat or a bowl
  private action: { kind: CatAction; fireAt: number; until: number; fired: boolean } | null = null;                                                 // bending or squatting
  private theme: ThemeId = 'study';
  private themeGroup = new THREE.Group();
  private themeTextures: THREE.Texture[] = [];
  private themeParts: ThemeParts | null = null;
  private mood: Mood = 'afternoon';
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
    this.scene.add(this.themeGroup);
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
  /** Changes how the room looks (library, cafe, rooftop, study). The cat corner, desk spot and shelf spot stay where they are. */
  setTheme(t: ThemeId) {
    if (t === this.theme && this.themeParts) return;
    this.theme = t;
    this.buildRoom();
    this.setMood(this.mood);
  }
  setMood(m: Mood) {
    this.mood = m;
    this.themeParts?.onMood?.(m);
    const p = MOODS[m];
    this.scene.background = new THREE.Color(p.sky);
    this.hemi.color.set(p.hemi.sky); this.hemi.groundColor.set(p.hemi.ground); this.hemi.intensity = p.hemi.intensity;
    this.sun.color.set(p.sun.color); this.sun.intensity = p.sun.intensity; this.sun.position.set(...p.sun.pos);
    this.lampBase = p.lamp;
    this.applyLamp();
  }
  setCameraMode(m: CameraMode) { this.mode = m; }
  /** Changes what your own character looks like. */
  setLook(look: Look) { this.player.setLook(look); }
  /** Petting: walk up to your cat if it is not right beside you, then squat down and stroke it. Another person's cat is petted where you stand. */
  petCat() {
    if (this.catNear()) { this.startCatAction('pet', this.sim.pos, 0.9, this.sim.pos); return; }
    const o = this.nearestOtherCat();
    if (o) this.startCatAction('pet', null, 0, o.cat.fake.pos, o);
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
  /** Feeding and watering: walk to the bowl, bend over and fill it. */
  feedCat() { if (this.catNear()) this.startCatAction('feed', FOOD_BOWL.approach, 0.25, FOOD_BOWL); }
  waterCat() { if (this.catNear()) this.startCatAction('water', WATER_BOWL.approach, 0.25, WATER_BOWL); }
  private startCatAction(kind: CatAction, walkTo: { x: number; z: number } | null, stop: number, face: { x: number; z: number }, other?: { id: string; cat: RemoteCat }) {
    if (this.state === 'sitting') { this.finishCatAction(kind, other); return; }   // from the chair there is nothing to walk to: it simply happens
    this.action = null; this.task = null;
    if (walkTo && Math.hypot(walkTo.x - this.pos.x, walkTo.z - this.pos.z) > stop) {
      this.task = { kind, x: walkTo.x, z: walkTo.z, stop, face: { x: face.x, z: face.z }, stuck: 0, until: performance.now() + 6000 };
      return;
    }
    this.beginAction(kind, face, other);
  }
  private stepTask(dt: number) {
    const k = this.task!;
    if (k.kind === 'pet') { k.x = this.sim.pos.x; k.z = this.sim.pos.z; k.face = { x: k.x, z: k.z }; }   // the cat moves about
    const dx = k.x - this.pos.x, dz = k.z - this.pos.z, d = Math.hypot(dx, dz);
    if (d <= k.stop) { this.task = null; this.beginAction(k.kind, k.face); return; }
    if (performance.now() > k.until) { this.task = null; this.state = 'idle'; this.cb.onMessage('Could not get there'); return; }
    const sp = Math.min(3.2 * dt, d);
    const np = moveWithCollision(this.pos, (dx / d) * sp, (dz / d) * sp, PLAYER_RADIUS, this.colliders, BOUNDS);
    k.stuck = Math.hypot(np.x - this.pos.x, np.z - this.pos.z) < sp * 0.2 ? k.stuck + dt : 0;
    if (k.stuck > 0.8) { this.task = null; this.state = 'idle'; this.cb.onMessage('Could not get there'); return; }
    this.pos = np; this.facing = Math.atan2(dx, dz); this.state = 'walking';
  }
  private beginAction(kind: CatAction, face: { x: number; z: number }, other?: { id: string; cat: RemoteCat }) {
    const dx = face.x - this.pos.x, dz = face.z - this.pos.z;
    if (Math.hypot(dx, dz) > 0.05) this.facing = Math.atan2(dx, dz);
    this.state = kind === 'pet' ? 'crouching' : 'bending';
    const now = performance.now(), fast = this.reduced ? 0.4 : 1;
    this.action = { kind, fireAt: now + 600 * fast, until: now + 1400 * fast, fired: false };
    this.actionOther = other ?? null;
  }
  private actionOther: { id: string; cat: RemoteCat } | null = null;
  /** The bowl is filled or the cat stroked at the lowest point of the bend, and then the character straightens up. */
  private stepAction() {
    const a = this.action; if (!a) return;
    const now = performance.now();
    if (!a.fired && now >= a.fireAt) { a.fired = true; this.finishCatAction(a.kind, this.actionOther ?? undefined); }
    if (now >= a.until) { this.action = null; this.actionOther = null; if (this.state === 'crouching' || this.state === 'bending') this.state = 'idle'; }
  }
  private finishCatAction(kind: CatAction, other?: { id: string; cat: RemoteCat }) {
    if (kind === 'pet') {
      if (other) { this.cb.onPetOther?.(other.id); this.cb.onMessage(`You pet ${other.cat.name}`); }
      else { this.sim.pet(); this.cb.onMessage('You pet the cat'); this.emitCat(true); }
    } else if (kind === 'feed') { this.sim.feed(this.foodBonus); this.cb.onMessage('Food bowl filled'); this.emitCat(true); }
    else { this.sim.water(this.waterBonus); this.cb.onMessage('Water bowl filled'); this.emitCat(true); }
  }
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
        const look = p.look ?? lookFromId(p.id); const player = createPlayer(look); const label = this.makeLabel(text);
        player.group.add(label); player.group.position.set(p.x, 0, p.z); player.group.rotation.y = p.heading;
        this.scene.add(player.group);
        r = { player, label, tx: p.x, tz: p.z, th: p.heading, moving: p.moving, name: p.name, status: p.status, look, cat: null };
        this.remotes.set(p.id, r);
      }
      const wanted = p.look ?? lookFromId(p.id);
      if (!sameLook(r.look, wanted)) { r.look = wanted; r.player.setLook(wanted); }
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
    r.player.dispose();
  }
  private updateRemotes(dt: number, t: number) {
    const k = Math.min(1, dt * 10);
    for (const r of this.remotes.values()) {
      const g = r.player.group;
      g.position.x += (r.tx - g.position.x) * k; g.position.z += (r.tz - g.position.z) * k;
      let d = r.th - g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); g.rotation.y += d * Math.min(1, dt * 12);
      r.player.setPose(r.moving ? 'walking' : seatAt(r.tx, r.tz) ? 'sitting' : 'idle', this.reduced ? 0 : t, dt);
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
  interact() { if (this.nearby) this.perform(this.nearby.id, this.nearby.seat); }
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
    this.display.dispose();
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
    for (const gm of this.glow) (gm.material as THREE.MeshStandardMaterial).emissiveIntensity = this.lampOn ? 1.5 : 0;
  }
  private occupiedByOther(id: string): boolean {
    for (const r of this.remotes.values()) if (!r.moving && seatAt(r.tx, r.tz)?.id === id) return true;
    return false;
  }
  private perform(id: InteractionId, seatId?: string) {
    if (this.state === 'sitting') {
      if (id === 'chair' && this.seat) { const out = this.seat.out; this.state = 'idle'; this.pos = { x: out.x, z: out.z }; this.facing = this.seat.facing; this.seat = null; this.cb.onMessage('Stood up'); }
      else if (id === 'computer') this.cb.onMessage('The Productivity tools are coming in Phase 6.');
      return;
    }
    switch (id) {
      case 'chair': {
        const seat = SEATS.find((x) => x.id === seatId);
        if (!seat) break;
        if (this.occupiedByOther(seat.id)) { this.cb.onMessage('Someone is already sitting here'); break; }
        this.task = null; this.action = null;
        this.state = 'sitting'; this.seat = seat; this.pos = { x: seat.x, z: seat.z }; this.facing = seat.facing;
        this.cb.onMessage(seat.kind === 'sofa' ? 'Sitting on the sofa' : 'Sitting at the desk');
        break;
      }
      case 'lamp': this.lampOn = !this.lampOn; this.applyLamp(); this.cb.onMessage(this.lampOn ? 'Lamp on' : 'Lamp off'); this.pulse(); break;
      case 'curtains': this.curtainsOpen = !this.curtainsOpen; this.cb.onMessage(this.curtainsOpen ? 'Curtains opened' : 'Curtains closed'); this.pulse(); break;
      case 'computer': this.cb.onMessage('Sit at the desk first to use the computer.'); break;
      case 'bookshelf': this.cb.onMessage(SHELF_MESSAGE[this.theme]); this.pulse(); break;
    }
  }
  /** What can be used here: the shelf and window labels depend on the look, the rooftop has no curtains, and a seat someone else is in is not offered. */
  private interactables(): RoomInteractable[] {
    if (this.state === 'sitting') return INTERACTABLES.filter((i) => i.seat === this.seat?.id);
    return INTERACTABLES
      .filter((i) => (i.id !== 'curtains' || this.curtains.length > 0) && !(i.seat && i.id === 'chair' && this.occupiedByOther(i.seat)))
      .map((i) => i.id === 'bookshelf' ? { ...i, label: SHELF_LABEL[this.theme] } : i.id === 'curtains' ? { ...i, label: WINDOW_LABEL[this.theme] } : i);
  }
  /** Lights a desk screen with the endless animation while someone sits at it (you or another person), and dims it when the seat is empty. */
  private refreshScreens(t: number) {
    const deskSeats = SEATS.filter((s) => s.kind === 'desk');
    let any = false;
    deskSeats.forEach((seat, i) => {
      const m = this.screens[i]; if (!m) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const used = this.seat?.id === seat.id || this.occupiedByOther(seat.id);
      if (used !== this.screenOn[i]) {
        this.screenOn[i] = used;
        mat.map = used ? this.display.texture : null; mat.emissiveMap = used ? this.display.texture : null;
        mat.emissive.setHex(used ? 0xffffff : this.screenBase[i].color); mat.needsUpdate = true;
      }
      mat.emissiveIntensity = used ? 1.0 : this.screenBase[i].intensity;
      if (used) any = true;
    });
    if (any) this.display.update(t, this.reduced);
  }
  private pulse() { this.state = 'interacting'; this.actionUntil = performance.now() + 700; }

  /* ---------- scene ---------- */
  /** The tools a look uses to make its meshes. They all land in themeGroup. */
  private kit(): Kit {
    const g = this.themeGroup;
    const mat = (color: number, o: MeshOpts) => new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.85, metalness: o.metal ?? 0, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.emissiveIntensity ?? 1, map: o.map ?? null, emissiveMap: o.emissive && o.map ? o.map : null });
    const place = (m: THREE.Mesh, x: number, y: number, z: number, o: MeshOpts) => { m.position.set(x, y, z); m.castShadow = o.shadow !== false; m.receiveShadow = true; g.add(m); return m; };
    return {
      w: ROOM.w, d: ROOM.d, h: ROOM.h,
      box: (w, h, d, color, x, y, z, o = {}) => place(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, o)), x, y, z, o),
      cyl: (rt, rb, h, color, x, y, z, o = {}) => place(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 16), mat(color, o)), x, y, z, o),
      ball: (r, color, x, y, z, o = {}) => place(new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat(color, o)), x, y, z, o),
      tex: (width, height, draw, repeat) => {
        const c = document.createElement('canvas'); c.width = width; c.height = height;
        draw(c.getContext('2d')!, width, height);
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
        if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
        this.themeTextures.push(t);
        return t;
      },
      add: (o) => { g.add(o); },
    };
  }
  /** (Re)builds the room's look. The old look is taken apart and its memory freed. */
  private buildRoom() {
    for (const c of [...this.themeGroup.children]) { this.themeGroup.remove(c); disposeGroup(c); }
    this.themeTextures.forEach((t) => t.dispose()); this.themeTextures = [];
    this.curtains = [];
    const parts = buildTheme(this.theme, this.kit());
    this.themeParts = parts;
    this.lampBulb = parts.lampBulb; this.glow = parts.glow; this.screens = parts.screens; this.screenOn = parts.screens.map(() => false); this.screenBase = parts.screens.map((m) => { const mm = m.material as THREE.MeshStandardMaterial; return { color: mm.emissive.getHex(), intensity: 0.35 }; }); parts.screens.forEach((m) => { (m.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.35; }); this.curtains = parts.curtains;
    this.foodFill = parts.foodFill; this.waterFill = parts.waterFill;
    this.lampLight.position.set(...parts.lampAt);
    this.lampLight.castShadow = false;
    this.applyLamp();
  }

  /* ---------- loop ---------- */
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1), t = this.clock.elapsedTime;
    if (this.state === 'interacting' && performance.now() > this.actionUntil) this.state = 'idle';
    this.stepAction();
    let moving = false;
    if (this.state !== 'sitting') {
      const k = this.keys;
      const dx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      const dz = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
      if (dx || dz) {
        this.task = null; this.action = null;   // taking over the controls cancels walking to the cat or a bowl
        const l = Math.hypot(dx, dz), sp = 3.2 * dt;
        this.pos = moveWithCollision(this.pos, (dx / l) * sp, (dz / l) * sp, PLAYER_RADIUS, this.colliders, BOUNDS);
        this.facing = Math.atan2(dx, dz);
        moving = true;
        if (this.state !== 'interacting') this.state = 'walking';
      } else if (this.task) this.stepTask(dt);
      else if (this.state === 'walking') this.state = 'idle';
    }
    void moving;
    this.player.group.position.set(this.pos.x, 0, this.pos.z);
    let dr = this.facing - this.player.group.rotation.y;
    dr = Math.atan2(Math.sin(dr), Math.cos(dr));
    this.player.group.rotation.y += dr * Math.min(1, dt * 12);
    this.player.setPose(this.state, this.reduced ? 0 : t, dt);
    this.updateRemotes(dt, t);
    this.refreshScreens(t);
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

    // Nearby interactable (while sitting only your own seat and its computer remain relevant)
    const list = this.interactables();
    const near = nearestInteractable(list, this.pos) as RoomInteractable | null;
    const label = near && this.state === 'sitting' && near.id === 'chair' ? { ...near, label: 'Stand up' } : near;
    if ((label?.id ?? null) !== (this.nearby?.id ?? null) || label?.seat !== this.nearby?.seat || label?.label !== this.nearby?.label) { this.nearby = label; this.cb.onNearby(label); }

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
