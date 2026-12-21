import * as THREE from 'three';
import { World, QUALITY, Car, type Container, type Pickup, type ResNode, type Hit, type Collider, type Surface } from './world';
import { ITEMS, RECIPES, BUILD, BAG_BASE, HOTBAR, MAX_PIECES, type Stack, type Slot, type Recipe } from './items';
import { heightAt, WATER_Y, HALF, sites } from './terrain';
import { buildHeld, pieceGeo, containerGeo, CELL, WALL_H } from './models';
import { Particles, SkyDome, sfx, engineStart, engineStop, engineUpdate } from './fx';
import { clamp, lerp, smooth } from './util';

export type Mode = 'loading' | 'menu' | 'play' | 'paused' | 'inventory' | 'crafting' | 'container' | 'car' | 'dead';
export interface Toast { id: number; text: string; kind: 'info' | 'good' | 'bad'; t: number }
export interface Piece {
  type: string; key: string; x: number; y: number; z: number; ry: number; mesh: THREE.Object3D; cols: Collider[]; surf?: Surface; hit?: Hit;
  cont?: Container; fixed?: boolean; dep?: string; flame?: THREE.Group; light?: THREE.PointLight | null; phase: number;
}
interface Target { kind: string; ref: any; t: number; hit?: Hit; x: number; y: number; z: number }

const TAU = Math.PI * 2;
const ease = (t: number) => t * t * (3 - 2 * t);
export const CONT_NAMES: Record<string, string> = { cabinet: 'Cabinet', wardrobe: 'Wardrobe', fridge: 'Old Fridge', crate: 'Crate', toolbox: 'Toolbox', barrel: 'Barrel', shelf: 'Garage Shelf', chest: 'Storage Chest' };

class Game {
  version = 0;
  private listeners = new Set<() => void>();
  mode: Mode = 'loading';
  loadPct = 0;
  loadMsg = 'Starting…';
  quality = 'medium';
  ready = false;
  error = '';

  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(72, 1, 0.1, 1100);
  world = new World();
  particles = new Particles();
  skyDome!: SkyDome;
  sun!: THREE.DirectionalLight;
  moon!: THREE.DirectionalLight;
  hemi!: THREE.HemisphereLight;
  heldLight!: THREE.PointLight;
  carLight!: THREE.SpotLight;
  fireLights: THREE.PointLight[] = [];
  canvas!: HTMLCanvasElement;

  // player
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  onGround = true;
  swimming = false;
  hp = 100; hunger = 100; thirst = 100; stamina = 100;
  inv: (Stack | null)[] = [];
  equip: Record<Slot, Stack | null> = { head: null, body: null, feet: null, back: null };
  sel = 0;
  driving: Car | null = null;
  openContainer: Container | null = null;
  openCar: Car | null = null;
  craftStation: '' | 'workbench' | 'campfire' = '';
  toasts: Toast[] = [];
  prompt = '';
  promptSub = '';
  target: Target | null = null;
  targetPct = -1;
  hurt = 0;
  tod = 0.31;
  day = 1;
  flags: Record<string, boolean> = {};
  pieces: Piece[] = [];
  pieceKeys = new Map<string, Piece>();
  buildIdx = 0;
  buildRot = 0;
  placeOk = false;
  placeWhy = '';
  speedKmh = 0;
  inWaterDepth = 0;

  private keys = new Set<string>();
  private mouseDown = false;
  private swing = 0;
  private swingHit = false;
  private cooldown = 0;
  private useAnim = 0;
  private bobT = 0;
  private heldId = '';
  private heldRoot = new THREE.Group();
  private toolHolder = new THREE.Group();
  private heldObj: THREE.Group | null = null;
  private ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0x55ff99, transparent: true, opacity: 0.5, depthWrite: false }));
  private ghostType = '';
  private placement: { x: number; y: number; z: number; ry: number; key: string; dep?: string } | null = null;
  private tAcc = 0;
  private emitAcc = 0;
  private toastId = 1;
  private lastT = performance.now();
  private camShake = 0;
  private orbit = 0;
  private camPos = new THREE.Vector3();
  private t = 0;
  private lockWanted = false;
  private menuAng = 0;
  private groundY = 0;
  private dirty = false;

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => { this.listeners.delete(cb); };
  };
  getVersion = () => this.version;
  emit() {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  /* ---------------- init ---------------- */
  detectQuality() {
    try {
      const c = document.createElement('canvas');
      const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? String(gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      if (/swiftshader|software|llvmpipe/i.test(r)) return 'low';
    } catch { /* ignore */ }
    return 'medium';
  }

  async init(canvas: HTMLCanvasElement, quality: string) {
    this.canvas = canvas;
    this.quality = quality;
    const q = QUALITY[quality];
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    } catch (e) {
      this.error = 'WebGL is not available in this browser.';
      this.emit();
      return;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'low' ? 1 : quality === 'high' ? 2 : 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.75;
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = new THREE.Fog(0xb4d0e4, 40, q.fog);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.scene.add(this.camera);

    this.hemi = new THREE.HemisphereLight(0xcfe3ff, 0x7a6a45, 1.0);
    this.sun = new THREE.DirectionalLight(0xfff1d8, 2.6);
    this.sun.castShadow = q.shadows;
    this.sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
    const sc = this.sun.shadow.camera;
    sc.left = -62; sc.right = 62; sc.top = 62; sc.bottom = -62; sc.near = 1; sc.far = 320;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.45;
    this.moon = new THREE.DirectionalLight(0x8fa8ff, 0.0);
    this.heldLight = new THREE.PointLight(0xffb060, 0, 26, 1.6);
    this.heldLight.position.set(0.2, -0.1, -0.5);
    this.camera.add(this.heldLight);
    this.carLight = new THREE.SpotLight(0xfff2d0, 0, 60, 0.6, 0.5, 1.2);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff8a30, 0, 16, 1.6);
      this.fireLights.push(l);
      this.scene.add(l);
    }
    this.scene.add(this.hemi, this.sun, this.sun.target, this.moon, this.carLight, this.carLight.target);
    this.skyDome = new SkyDome(this.scene);
    this.scene.add(this.particles.mesh);
    this.scene.add(this.world.root);

    // held items
    this.heldRoot.position.set(0.34, -0.36, -0.58);
    this.heldRoot.add(this.toolHolder);
    this.camera.add(this.heldRoot);
    this.ghost.visible = false;
    this.ghost.renderOrder = 5;
    this.scene.add(this.ghost);

    this.world.onCollect = (p) => this.collectDrop(p);
    this.world.staticBench = (x, y, z, ry) => { this.makePiece('workbench', x, y, z, ry, `fixed${x.toFixed(1)}${z.toFixed(1)}`, undefined, true); };
    this.bindInput();
    this.resetPlayerInv();

    this.mode = 'loading';
    this.emit();
    this.loop();
    try {
      await this.world.build(quality, (p, m) => {
        this.loadPct = p;
        this.loadMsg = m;
        this.emit();
      });
    } catch (e) {
      console.error(e);
      this.error = 'Failed to generate the world: ' + (e as Error).message;
      this.emit();
      return;
    }
    this.pos.copy(this.world.spawn);
    this.yaw = Math.PI * 0.75;
    this.world.updateGrass(this.pos.x, this.pos.z, true);
    this.ready = true;
    this.mode = 'menu';
    this.emit();
  }

  resetPlayerInv() {
    this.inv = Array(BAG_BASE).fill(null);
    this.equip = { head: null, body: null, feet: null, back: null };
    this.addItem('stone_axe', 1);
    this.addItem('canned_beans', 2);
    this.addItem('water_bottle', 1);
    this.addItem('flashlight', 1);
    this.sel = 0;
    this.heldId = '';
  }

  start() {
    this.mode = 'play';
    this.pos.copy(this.world.spawn);
    this.vel.set(0, 0, 0);
    this.hp = 100; this.hunger = 90; this.thirst = 90; this.stamina = 100;
    this.toast('Welcome to PEAK STONE. The old world is silent… Find supplies.', 'info');
    this.lock();
    this.refreshHeld();
    this.emit();
  }
  resume() {
    this.mode = 'play';
    this.lock();
    this.emit();
  }
  respawn() {
    this.hp = 100; this.hunger = 60; this.thirst = 60; this.stamina = 100;
    this.pos.copy(this.world.spawn);
    this.vel.set(0, 0, 0);
    this.driving = null;
    this.mode = 'play';
    this.lock();
    this.toast('You wake up near the old road…', 'info');
    this.emit();
  }

  lock() {
    this.lockWanted = true;
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      r?.catch?.(() => {});
    } catch { /* ignore */ }
  }
  unlock() {
    this.lockWanted = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  setPanel(m: Mode) {
    if (this.mode === 'container' && this.openContainer) this.openContainer.want = 0;
    if (this.mode === 'car' && this.openCar) this.openCar.wantHood = !(this.openCar.parts.engine && this.openCar.parts.battery && this.openCar.parts.radiator);
    this.mode = m;
    this.keys.clear();
    this.mouseDown = false;
    if (m !== 'play') this.unlock();
    this.emit();
  }
  closePanel() {
    if (this.mode === 'container' && this.openContainer) { this.openContainer.want = 0; if (this.openContainer.items.length === 0 && !this.openContainer.player) this.openContainer.refillAt = this.world.time + 600; }
    if (this.mode === 'car' && this.openCar) this.openCar.wantHood = !(this.openCar.parts.engine && this.openCar.parts.battery && this.openCar.parts.radiator);
    this.mode = 'play';
    this.openContainer = null;
    this.openCar = null;
    this.lock();
    this.emit();
  }

  toast(text: string, kind: Toast['kind'] = 'info') {
    this.toasts.push({ id: this.toastId++, text, kind, t: 4.2 });
    if (this.toasts.length > 6) this.toasts.shift();
    this.dirty = true;
  }

  /* ---------------- input ---------------- */
  private bindInput() {
    window.addEventListener('resize', () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && this.mode === 'play' && this.lockWanted) {
        this.mode = 'paused';
        this.keys.clear();
        this.mouseDown = false;
        this.emit();
      }
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas || this.mode !== 'play') return;
      const s = 0.0022;
      if (this.driving) {
        this.orbit = clamp(this.orbit - e.movementX * s * 1.2, -2.2, 2.2);
        return;
      }
      this.yaw -= e.movementX * s;
      this.pitch = clamp(this.pitch - e.movementY * s, -1.5, 1.5);
    });
    document.addEventListener('mousedown', (e) => {
      if (this.mode === 'play' && document.pointerLockElement !== this.canvas && e.target === this.canvas) { this.lock(); return; }
      if (this.mode !== 'play' || document.pointerLockElement !== this.canvas) return;
      if (e.button === 0) { this.mouseDown = true; this.primary(); }
      if (e.button === 2) this.secondary();
    });
    document.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('wheel', (e) => {
      if (this.mode !== 'play') return;
      const dir = e.deltaY > 0 ? 1 : -1;
      if (this.isBuilding()) this.buildIdx = (this.buildIdx + dir + BUILD.length) % BUILD.length;
      else this.sel = (this.sel + dir + HOTBAR) % HOTBAR;
      this.refreshHeld();
      this.emit();
    });
    document.addEventListener('keydown', (e) => {
      if (e.repeat && e.code !== 'Space') return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      this.onKey(e.code);
    });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; });
  }

  private onKey(code: string) {
    const m = this.mode;
    if (m === 'play') {
      if (code.startsWith('Digit')) {
        const n = parseInt(code.slice(5)) - 1;
        if (n >= 0 && n < HOTBAR) { this.sel = n; this.refreshHeld(); this.emit(); }
      }
      switch (code) {
        case 'Tab': case 'KeyI': if (!this.driving) this.setPanel('inventory'); break;
        case 'KeyC': if (!this.driving) { this.craftStation = ''; this.setPanel('crafting'); } break;
        case 'KeyE': this.interact(); break;
        case 'KeyG': this.dropSlot(this.sel); break;
        case 'KeyR': this.buildRot = (this.buildRot + 1) % 8; break;
        case 'KeyZ': case 'KeyQ': if (this.isBuilding()) { this.buildIdx = (this.buildIdx + BUILD.length - 1) % BUILD.length; this.emit(); } break;
        case 'KeyX': if (this.isBuilding()) { this.buildIdx = (this.buildIdx + 1) % BUILD.length; this.emit(); } break;
      }
    } else if (m === 'inventory' || m === 'crafting' || m === 'container' || m === 'car') {
      if (code === 'Escape' || code === 'Tab' || (code === 'KeyI' && m === 'inventory') || (code === 'KeyC' && m === 'crafting') || code === 'KeyE') this.closePanel();
    }
  }

  /* ---------------- inventory ---------------- */
  capacity() {
    const b = this.equip.back;
    return BAG_BASE + (b ? ITEMS[b.id].bag ?? 0 : 0);
  }
  count(id: string) {
    let n = 0;
    for (const s of this.inv) if (s && s.id === id) n += s.n;
    return n;
  }
  hasAll(needs: Record<string, number>) {
    return Object.entries(needs).every(([id, n]) => this.count(id) >= n);
  }
  addItem(id: string, n: number, dur?: number): number {
    const def = ITEMS[id];
    let left = n;
    if (def.stack > 1)
      for (const s of this.inv) {
        if (left <= 0) break;
        if (s && s.id === id && s.n < def.stack) {
          const a = Math.min(def.stack - s.n, left);
          s.n += a; left -= a;
        }
      }
    for (let i = 0; i < this.inv.length && left > 0; i++) {
      if (!this.inv[i]) {
        const a = Math.min(def.stack, left);
        this.inv[i] = { id, n: a, dur: def.tool ? dur ?? def.tool.dur : undefined };
        left -= a;
      }
    }
    this.dirty = true;
    return left;
  }
  removeItem(id: string, n: number) {
    if (this.count(id) < n) return false;
    let left = n;
    for (let i = 0; i < this.inv.length && left > 0; i++) {
      const s = this.inv[i];
      if (s && s.id === id) {
        const a = Math.min(s.n, left);
        s.n -= a; left -= a;
        if (s.n <= 0) this.inv[i] = null;
      }
    }
    this.dirty = true;
    if (this.inv[this.sel]?.id !== this.heldId) this.refreshHeld();
    return true;
  }
  swapSlots(a: number, b: number) {
    if (a === b) return;
    const A = this.inv[a], B = this.inv[b];
    if (A && B && A.id === B.id && ITEMS[A.id].stack > 1) {
      const m = Math.min(ITEMS[A.id].stack - B.n, A.n);
      B.n += m; A.n -= m;
      if (A.n <= 0) this.inv[a] = null;
    } else { this.inv[a] = B; this.inv[b] = A; }
    this.refreshHeld();
    this.emit();
  }
  dropSlot(i: number) {
    const s = this.inv[i];
    if (!s) return;
    this.inv[i] = null;
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.world.spawnPickup(s, this.pos.x + f.x * 1.4, this.pos.z + f.z * 1.4, this.pos.y + 1.2, false, 2);
    sfx('pickup');
    this.toast(`Dropped ${ITEMS[s.id].name}`, 'info');
    this.refreshHeld();
    this.emit();
  }
  private bagCheck(newBag: string | null, excludeIdx = -1) {
    const cap = BAG_BASE + (newBag ? ITEMS[newBag].bag ?? 0 : 0);
    for (let i = cap; i < this.inv.length; i++) if (this.inv[i] && i !== excludeIdx) return false;
    return true;
  }
  useSlot(i: number) {
    const s = this.inv[i];
    if (!s) return;
    const def = ITEMS[s.id];
    if (def.slot) {
      const old = this.equip[def.slot];
      if (def.slot === 'back') {
        if (!this.bagCheck(s.id, i)) { this.toast('Empty your extra slots first.', 'bad'); return; }
      }
      this.equip[def.slot] = s;
      this.inv[i] = old;
      while (this.inv.length < this.capacity()) this.inv.push(null);
      if (this.inv.length > this.capacity()) this.inv.length = this.capacity();
      sfx('pickup');
      this.toast(`Equipped ${def.name}`, 'good');
    } else if (def.food || def.water || def.heal || def.energy) {
      this.consume(i);
      return;
    } else if (def.tool || def.light) {
      if (i >= HOTBAR) this.swapSlots(i, this.sel);
      else this.sel = i;
      this.refreshHeld();
    } else {
      this.toast(def.desc, 'info');
    }
    this.emit();
  }
  unequip(slot: Slot) {
    const s = this.equip[slot];
    if (!s) return;
    if (slot === 'back' && !this.bagCheck(null)) { this.toast('Empty your extra bag slots first.', 'bad'); return; }
    const idx = this.inv.findIndex((v, i) => !v && i < (slot === 'back' ? BAG_BASE : this.inv.length));
    if (idx < 0) { this.toast('Inventory full.', 'bad'); return; }
    this.equip[slot] = null;
    this.inv[idx] = s;
    this.inv.length = this.capacity();
    this.emit();
  }
  private consume(i: number) {
    const s = this.inv[i];
    if (!s) return;
    const d = ITEMS[s.id];
    if (d.heal && this.hp >= 100 && !d.food && !d.water) { this.toast('You are already at full health.', 'info'); return; }
    if (d.food) this.hunger = Math.min(100, this.hunger + d.food);
    if (d.water) this.thirst = Math.min(100, this.thirst + d.water);
    if (d.heal) this.hp = Math.min(100, this.hp + d.heal);
    if (d.energy) this.stamina = Math.min(100, this.stamina + d.energy);
    s.n--;
    if (s.n <= 0) this.inv[i] = null;
    if (d.returns) this.addItem(d.returns, 1);
    sfx('eat');
    this.useAnim = 1;
    this.toast(`Used ${d.name}`, 'good');
    this.refreshHeld();
    this.emit();
  }
  private collectDrop(p: Pickup) {
    const left = this.addItem(p.stack.id, p.stack.n, p.stack.dur);
    if (left === p.stack.n) return false;
    if (left > 0) { p.stack.n = left; return false; }
    sfx('pickup');
    this.toastCollect(p.stack.id, p.stack.n);
    return true;
  }
  private collectTimer = 0;
  private collectAcc: Record<string, number> = {};
  private toastCollect(id: string, n: number) {
    this.collectAcc[id] = (this.collectAcc[id] ?? 0) + n;
    this.collectTimer = 0.35;
  }
  private flushCollect() {
    for (const [id, n] of Object.entries(this.collectAcc)) this.toast(`+${n} ${ITEMS[id].name}`, 'good');
    this.collectAcc = {};
  }
  armor() {
    let a = 0;
    for (const k of ['head', 'body', 'feet'] as Slot[]) { const s = this.equip[k]; if (s) a += ITEMS[s.id].armor ?? 0; }
    return Math.min(0.6, a);
  }
  damage(n: number, ignoreArmor = false) {
    if (this.mode === 'dead') return;
    this.hp -= n * (ignoreArmor ? 1 : 1 - this.armor());
    this.hurt = 0.5;
    this.camShake = Math.max(this.camShake, Math.min(0.5, n * 0.03));
    sfx('hurt');
    if (this.hp <= 0) {
      this.hp = 0;
      this.mode = 'dead';
      this.driving = null;
      engineStop();
      this.heldRoot.visible = true;
      this.unlock();
      this.emit();
    }
  }

  /* container transfers */
  take(idx: number) {
    const c = this.openContainer;
    if (!c) return;
    const s = c.items[idx];
    if (!s) return;
    const left = this.addItem(s.id, s.n, s.dur);
    if (left === s.n) { this.toast('Inventory full.', 'bad'); return; }
    sfx('pickup');
    if (left <= 0) c.items.splice(idx, 1);
    else s.n = left;
    this.flags.looted = true;
    this.emit();
  }
  takeAll() {
    const c = this.openContainer;
    if (!c) return;
    for (let i = c.items.length - 1; i >= 0; i--) {
      const s = c.items[i];
      const left = this.addItem(s.id, s.n, s.dur);
      if (left <= 0) c.items.splice(i, 1);
      else { s.n = left; this.toast('Inventory full.', 'bad'); break; }
    }
    sfx('pickup');
    this.flags.looted = true;
    this.emit();
  }
  store(invIdx: number) {
    const c = this.openContainer;
    const s = this.inv[invIdx];
    if (!c || !c.player || !s) return;
    const def = ITEMS[s.id];
    const ex = def.stack > 1 ? c.items.find((o) => o.id === s.id && o.n < def.stack) : null;
    if (ex) {
      const m = Math.min(def.stack - ex.n, s.n);
      ex.n += m; s.n -= m;
      if (s.n <= 0) this.inv[invIdx] = null;
    } else if (c.items.length < c.cap) { c.items.push(s); this.inv[invIdx] = null; }
    else { this.toast('Chest is full.', 'bad'); return; }
    sfx('pickup');
    this.refreshHeld();
    this.emit();
  }

  /* crafting */
  nearStation(k: 'workbench' | 'campfire') {
    return this.pieces.some((p) => p.type === k && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 7);
  }
  canCraft(r: Recipe) {
    return this.hasAll(r.needs) && (!r.station || this.nearStation(r.station));
  }
  craft(r: Recipe) {
    if (r.station && !this.nearStation(r.station)) { this.toast(`You need a nearby ${r.station}.`, 'bad'); return; }
    if (!this.hasAll(r.needs)) { this.toast('Missing materials.', 'bad'); return; }
    // check room
    const def = ITEMS[r.id];
    for (const [id, n] of Object.entries(r.needs)) this.removeItem(id, n);
    const left = this.addItem(r.id, r.n);
    if (left > 0) this.world.spawnPickup({ id: r.id, n: left, dur: def.tool?.dur }, this.pos.x, this.pos.z, this.pos.y + 1, false, 2);
    sfx('craft');
    this.flags.crafted = true;
    this.toast(`Crafted ${def.name}`, 'good');
    this.refreshHeld();
    this.emit();
  }

  /* ---------------- vehicles ---------------- */
  private partItem(part: string) {
    return part.startsWith('wheel') ? 'wheel' : part;
  }
  carHasPart(car: Car, part: string) {
    return part.startsWith('wheel') ? car.parts.wheels[+part.slice(5)] : (car.parts as any)[part];
  }
  carInstall(car: Car, part: string) {
    if (this.count('wrench') < 1) { this.toast('You need a wrench in your bag.', 'bad'); return; }
    const id = this.partItem(part);
    if (!this.removeItem(id, 1)) { this.toast(`You don't have a ${ITEMS[id].name}.`, 'bad'); return; }
    if (part.startsWith('wheel')) car.parts.wheels[+part.slice(5)] = true;
    else (car.parts as any)[part] = true;
    car.applyParts();
    sfx('build');
    this.particles.burst(car.x, car.y + 1.2, car.z, 8, 0xcccccc, 2, 0.5, 0.08);
    this.toast(`Installed ${ITEMS[id].name}`, 'good');
    if (car.drivable() && car.fuel > 0) { this.flags.carRepaired = true; this.toast('The vehicle is ready to drive!', 'good'); }
    this.emit();
  }
  carRemove(car: Car, part: string) {
    if (this.count('wrench') < 1) { this.toast('You need a wrench in your bag.', 'bad'); return; }
    const id = this.partItem(part);
    if (this.addItem(id, 1) > 0) { this.toast('Inventory full.', 'bad'); return; }
    if (part.startsWith('wheel')) car.parts.wheels[+part.slice(5)] = false;
    else (car.parts as any)[part] = false;
    car.applyParts();
    sfx('build');
    this.emit();
  }
  carRepair(car: Car) {
    if (this.count('wrench') < 1) { this.toast('You need a wrench in your bag.', 'bad'); return; }
    if (car.health >= 100) { this.toast('Already in perfect shape.', 'info'); return; }
    if (this.removeItem('repair_kit', 1)) car.health = Math.min(100, car.health + 40);
    else if (this.removeItem('scrap_metal', 4)) car.health = Math.min(100, car.health + 15);
    else { this.toast('Need a Repair Kit or 4 Scrap Metal.', 'bad'); return; }
    sfx('craft');
    car.smoke = 0;
    this.toast('Vehicle repaired.', 'good');
    this.emit();
  }
  carRefuel(car: Car) {
    if (car.fuel >= car.maxFuel - 0.5) { this.toast('Tank is full.', 'info'); return; }
    if (!this.removeItem('gas_can', 1)) { this.toast('You need a Gasoline Can.', 'bad'); return; }
    car.fuel = Math.min(car.maxFuel, car.fuel + 20);
    sfx('pickup');
    this.toast('+20L gasoline', 'good');
    this.emit();
  }
  carDrive(car: Car) {
    if (!car.drivable()) { this.toast('This vehicle is not drivable yet.', 'bad'); return; }
    if (car.fuel <= 0) { this.toast('Out of gasoline!', 'bad'); return; }
    this.driving = car;
    car.wantHood = false;
    this.openCar = null;
    this.mode = 'play';
    this.orbit = 0;
    this.camPos.copy(this.camera.position);
    this.heldRoot.visible = false;
    engineStart();
    sfx('ignite');
    this.lock();
    this.toast('Drive: W/S throttle · A/D steer · Space brake · E exit', 'info');
    this.emit();
  }
  private exitCar() {
    const car = this.driving;
    if (!car) return;
    if (Math.abs(car.speed) > 9) { this.toast('Slow down first!', 'bad'); return; }
    const lx = Math.cos(car.heading), lz = -Math.sin(car.heading);
    let ok = false;
    for (const s of [2.5, -2.5, 4]) {
      const p = { x: car.x + lx * s, z: car.z + lz * s };
      if (heightAt(p.x, p.z) > -0.6 && !this.world.blocked(p.x, p.z, 0.4)) { this.pos.set(p.x, heightAt(p.x, p.z), p.z); ok = true; break; }
    }
    if (!ok) this.pos.set(car.x, car.y + 1, car.z);
    car.speed = 0;
    this.driving = null;
    this.heldRoot.visible = true;
    this.carLight.intensity = 0;
    engineStop();
    this.vel.set(0, 0, 0);
    this.yaw = car.heading + Math.PI;
    this.emit();
  }

  /* ---------------- targeting ---------------- */
  private pickTarget(reach: number, kinds?: string[]): Target | null {
    const o = this.camera.position;
    const d = _dir;
    this.camera.getWorldDirection(d);
    let best: Target | null = null;
    const consider = (kind: string, ref: any, t: number, hit: Hit | undefined, x: number, y: number, z: number) => {
      if (t < 0 || t > reach) return;
      if (kinds && !kinds.includes(kind)) return;
      if (!best || t < best.t) best = { kind, ref, t, hit, x, y, z };
    };
    const hits = this.world.nearHits(o.x, o.z, reach + 3);
    for (const h of hits) {
      if (!h.active) continue;
      if (h.h > 0) {
        // vertical cylinder
        const ox = o.x - h.x, oz = o.z - h.z;
        const a = d.x * d.x + d.z * d.z;
        if (a < 1e-6) continue;
        const b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - h.r * h.r;
        const disc = b * b - 4 * a * c;
        if (disc < 0) continue;
        let t = (-b - Math.sqrt(disc)) / (2 * a);
        if (t < 0) t = 0;
        const y = o.y + d.y * t;
        if (y >= h.y - 0.1 && y <= h.y + h.h) consider(h.kind, h.ref, t, h, h.x, y, h.z);
      } else {
        const cx = h.x - o.x, cy = h.y - o.y, cz = h.z - o.z;
        const tp = cx * d.x + cy * d.y + cz * d.z;
        if (tp < 0) continue;
        const d2 = cx * cx + cy * cy + cz * cz - tp * tp;
        const r = h.r;
        if (d2 < r * r) consider(h.kind, h.ref, Math.max(0, tp - Math.sqrt(r * r - d2)), h, h.x, h.y, h.z);
      }
    }
    for (const car of this.world.cars) {
      if (Math.abs(car.x - o.x) > reach + 4 || Math.abs(car.z - o.z) > reach + 4) continue;
      const cx = car.x - o.x, cy = car.y + 0.9 - o.y, cz = car.z - o.z;
      const tp = cx * d.x + cy * d.y + cz * d.z;
      if (tp < 0) continue;
      const d2 = cx * cx + cy * cy + cz * cz - tp * tp;
      if (d2 < 2.3 * 2.3) consider('car', car, Math.max(0, tp - 1.6), undefined, car.x, car.y, car.z);
    }
    if (!kinds || kinds.includes('water')) {
      const bt = (best as Target | null)?.t ?? reach;
      for (let t = 0.6; t < Math.min(bt, reach); t += 0.3) {
        const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
        if (y < WATER_Y + 0.05 && heightAt(x, z) < -0.25) { consider('water', null, t, undefined, x, WATER_Y, z); break; }
      }
    }
    return best;
  }

  private describe(t: Target | null) {
    this.prompt = ''; this.promptSub = ''; this.targetPct = -1;
    if (!t) return;
    const held = this.heldDef();
    const tt = held?.tool?.type;
    switch (t.kind) {
      case 'tree': {
        const n = t.ref as ResNode;
        this.prompt = `${n.kind === 'pine' ? 'Pine' : n.kind === 'birch' ? 'Birch' : 'Oak'} Tree`;
        this.promptSub = tt === 'axe' ? 'Hold LMB to chop' : 'Equip an axe to chop faster';
        this.targetPct = n.hp / n.maxHp;
        break;
      }
      case 'rock': {
        const n = t.ref as ResNode;
        this.prompt = n.kind === 'iron' ? 'Iron Ore Deposit' : 'Boulder';
        this.promptSub = tt === 'pickaxe' ? 'Hold LMB to mine' : 'Equip a pickaxe to mine';
        this.targetPct = n.hp / n.maxHp;
        break;
      }
      case 'container': {
        const c = t.ref as Container;
        this.prompt = CONT_NAMES[c.type] ?? 'Container';
        this.promptSub = `[E] Open${c.items.length ? '' : ' (empty)'}`;
        break;
      }
      case 'pickup': {
        const p = t.ref as Pickup;
        this.prompt = `${ITEMS[p.stack.id].name}${p.stack.n > 1 ? ' ×' + p.stack.n : ''}`;
        this.promptSub = '[E] Pick up';
        break;
      }
      case 'bush': this.prompt = 'Berry Bush'; this.promptSub = (t.ref as any).has ? '[E] Pick berries' : 'No berries right now'; break;
      case 'car': {
        const c = t.ref as Car;
        this.prompt = `Abandoned ${c.kind[0].toUpperCase() + c.kind.slice(1)}`;
        this.promptSub = c.drivable() ? '[E] Get in / inspect' : '[E] Inspect & repair';
        break;
      }
      case 'water': {
        this.prompt = 'Fresh Water';
        this.promptSub = this.count('empty_bottle') ? '[E] Drink / fill bottle' : '[E] Drink';
        break;
      }
      case 'piece': {
        const p = t.ref as Piece;
        this.prompt = p.type === 'workbench' ? 'Workbench' : p.type === 'campfire' ? 'Campfire' : 'Structure';
        this.promptSub = p.type === 'workbench' || p.type === 'campfire' ? '[E] Craft here' : this.isBuilding() ? 'RMB to demolish' : '';
        break;
      }
    }
    if (this.isBuilding() && (t.kind === 'piece' || (t.kind === 'container' && (t.ref as Container).player)) && this.promptSub.indexOf('demolish') < 0) this.promptSub += ' · RMB demolish';
  }

  heldDef() {
    const s = this.inv[this.sel];
    return s ? ITEMS[s.id] : null;
  }
  isBuilding() {
    return this.mode === 'play' && !this.driving && this.heldDef()?.tool?.type === 'hammer';
  }

  /* ---------------- interactions ---------------- */
  private interact() {
    if (this.driving) { this.exitCar(); return; }
    const t = this.pickTarget(4.3);
    if (!t) return;
    switch (t.kind) {
      case 'pickup': {
        const p = t.ref as Pickup;
        if (this.collectDrop(p)) { this.world.removePickup(p); this.flushCollectSoon(); }
        else this.toast('Inventory full.', 'bad');
        break;
      }
      case 'container': {
        const c = t.ref as Container;
        this.openContainer = c;
        c.want = 1;
        sfx('open');
        this.setPanel('container');
        break;
      }
      case 'bush': {
        const b = t.ref;
        if (!b.has) { this.toast('Nothing to pick yet.', 'info'); break; }
        const n = 2 + Math.floor(Math.random() * 3);
        this.addItem('berries', n);
        b.has = false;
        b.berries.visible = false;
        b.regrowAt = this.world.time + 240;
        sfx('pickup');
        this.toast(`+${n} Wild Berries`, 'good');
        this.addItem('fiber', 1);
        this.emit();
        break;
      }
      case 'car': {
        this.openCar = t.ref as Car;
        this.openCar.wantHood = true;
        sfx('open');
        this.setPanel('car');
        break;
      }
      case 'water': {
        if (this.removeItem('empty_bottle', 1)) { this.addItem('water_bottle', 1); this.toast('Filled a bottle.', 'good'); }
        else { this.thirst = Math.min(100, this.thirst + 22); this.toast('You drink from the river.', 'good'); }
        sfx('splash');
        this.particles.burst(t.x, WATER_Y + 0.1, t.z, 10, [0xbfe6ff, 0xffffff], 2, 0.5, 0.07);
        this.useAnim = 1;
        this.emit();
        break;
      }
      case 'piece': {
        const p = t.ref as Piece;
        if (p.type === 'workbench' || p.type === 'campfire') { this.craftStation = p.type; this.setPanel('crafting'); }
        break;
      }
    }
  }
  private flushCollectSoon() { this.collectTimer = 0.01; }

  private primary() {
    if (this.driving) return;
    const held = this.heldDef();
    if (held && (held.food || held.water || held.heal || held.energy)) {
      if (this.cooldown <= 0) { this.consume(this.sel); this.cooldown = 0.7; }
      return;
    }
    if (this.isBuilding()) { this.placePiece(); return; }
  }
  private secondary() {
    if (this.driving) return;
    if (this.isBuilding()) this.demolish();
  }

  private startSwing() {
    if (this.swing > 0 || this.cooldown > 0) return;
    this.swing = 0.0001;
    this.swingHit = false;
    this.cooldown = this.stamina < 8 ? 1.0 : 0.62;
    sfx('swing');
  }

  private applyHit() {
    const held = this.heldDef();
    const tool = held?.tool;
    const t = this.pickTarget(3.7, ['tree', 'rock']);
    this.stamina = Math.max(0, this.stamina - 5);
    if (!t) return;
    const n = t.ref as ResNode;
    let dmg = 4;
    let right = false;
    if (n.type === 'tree') { if (tool?.type === 'axe') { dmg = tool.power; right = true; } else if (tool?.type === 'pickaxe') dmg = 3; }
    else { if (tool?.type === 'pickaxe') { dmg = tool.power; right = true; } else if (tool?.type === 'axe') dmg = 3; else dmg = 2; }
    if (this.stamina < 8) dmg *= 0.6;
    n.hp -= dmg * (0.9 + Math.random() * 0.2);
    n.shake = 0.4;
    this.camShake = Math.max(this.camShake, 0.05);
    const hy = clamp(t.y, n.y + 0.4, n.y + 3);
    if (n.type === 'tree') {
      sfx('chop');
      this.particles.burst(t.x - _dir.x * 0.4, hy, t.z - _dir.z * 0.4, 9, [0xc9a56b, 0x8a5a30, 0x5b4330], 3.5, 0.8, 0.1);
      if (n.kind !== 'pine') this.particles.burst(n.x, n.y + 4.5 * n.s, n.z, 4, [0x4f9130, 0x3f7d2a], 2, 1.2, 0.12, 6);
    } else {
      sfx('mine');
      this.particles.burst(t.x - _dir.x * 0.3, hy, t.z - _dir.z * 0.3, 9, n.kind === 'iron' ? [0xb4622a, 0x9a9a9a] : [0x9a9a9a, 0x777777, 0xbbbbbb], 4, 0.6, 0.09);
    }
    if (right && tool) this.damageTool(this.sel, 1);
    if (n.hp <= 0) {
      if (n.type === 'tree') {
        n.regrowAt = this.world.time + 480;
        this.world.fellTree(n, this.pos.x, this.pos.z);
        sfx('fall');
        this.flags.chopped = true;
      } else {
        this.world.killNode(n);
        n.regrowAt = this.world.time + 600;
        sfx('bang');
        this.particles.burst(n.x, n.y + 0.6, n.z, 26, [0x9a9a9a, 0x777777, 0xbbbbbb], 5, 1.0, 0.14);
        const ns = 2 + Math.floor(n.s * 1.6);
        this.drop('stone', ns, n.x, n.z, n.y + 0.6);
        if (n.kind === 'iron') this.drop('iron_ore', 1 + Math.floor(Math.random() * 2 + n.s), n.x, n.z, n.y + 0.6);
        this.flags.mined = true;
      }
    }
  }
  private drop(id: string, n: number, x: number, z: number, y: number, spread = 1.2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = Math.random() * spread;
      this.world.spawnPickup({ id, n: 1, dur: ITEMS[id].tool?.dur }, x + Math.cos(a) * r, z + Math.sin(a) * r, y, true, 3 + Math.random() * 2);
    }
  }
  private onTreeLanded(n: ResNode, dx: number, dz: number) {
    sfx('bang');
    this.camShake = Math.max(this.camShake, Math.max(0, 0.3 - Math.hypot(n.x - this.pos.x, n.z - this.pos.z) * 0.01));
    const len = 5 * n.s;
    this.particles.burst(n.x + dx * len * 0.8, n.y + 0.5, n.z + dz * len * 0.8, 28, [0x4f9130, 0x3f7d2a, 0x2f6a28], 4, 1.4, 0.16, 5);
    this.particles.burst(n.x + dx * len * 0.4, n.y + 0.3, n.z + dz * len * 0.4, 14, [0x8a6a42, 0x6b5030], 3, 0.8, 0.1);
    const logs = 3 + Math.floor(n.s * 3) + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < logs; i++) {
      const d = 1.2 + (i / logs) * len * 1.4;
      const x = n.x + dx * d + (Math.random() - 0.5) * 0.6, z = n.z + dz * d + (Math.random() - 0.5) * 0.6;
      this.world.spawnPickup({ id: 'wood', n: 1 + (Math.random() < 0.3 ? 1 : 0) }, x, z, heightAt(x, z) + 1.2, true, 2);
    }
    this.drop('fiber', 1 + Math.floor(Math.random() * 3), n.x + dx * len * 0.9, n.z + dz * len * 0.9, heightAt(n.x, n.z) + 1.2, 1.5);
    if (n.apple) this.drop('apple', 1 + Math.floor(Math.random() * 2), n.x + dx * len, n.z + dz * len, heightAt(n.x, n.z) + 1.2, 1.5);
  }
  damageTool(slot: number, amt: number) {
    const s = this.inv[slot];
    if (!s || s.dur === undefined) return;
    s.dur -= amt;
    if (s.dur <= 0) {
      this.toast(`Your ${ITEMS[s.id].name} broke!`, 'bad');
      this.inv[slot] = null;
      this.refreshHeld();
    }
    this.dirty = true;
  }

  /* ---------------- building ---------------- */
  private updateBuild() {
    const show = this.isBuilding();
    if (!show) { this.ghost.visible = false; this.placement = null; return; }
    const def = BUILD[this.buildIdx];
    const type = def.id;
    if (this.ghostType !== type) {
      this.ghostType = type;
      this.ghost.geometry = type === 'chest' ? containerGeo('chest').body : pieceGeo(type).geo;
    }
    const o = this.camera.position;
    this.camera.getWorldDirection(_dir);
    let hx = 0, hy = 0, hz = 0, found = false;
    for (let t = 1; t < 10; t += 0.25) {
      const x = o.x + _dir.x * t, y = o.y + _dir.y * t, z = o.z + _dir.z * t;
      if (y <= this.world.groundAt(x, z, y) + 0.05) { hx = x; hy = y; hz = z; found = true; break; }
    }
    if (!found) { hx = o.x + _dir.x * 6; hz = o.z + _dir.z * 6; hy = heightAt(hx, hz); }
    let ok = found;
    let why = found ? '' : 'Aim at the ground';
    let x = hx, y = hy, z = hz, ry = 0, key = '', dep: string | undefined;
    const count = this.pieces.filter((p) => !p.fixed).length;
    if (count >= MAX_PIECES) { ok = false; why = `Build limit reached (${MAX_PIECES})`; }
    const fAt = (i: number, j: number) => this.pieceKeys.get(`f${i},${j}`);
    if (type === 'foundation') {
      const ci = Math.round(hx / CELL), cj = Math.round(hz / CELL);
      x = ci * CELL; z = cj * CELL; key = `f${ci},${cj}`;
      const adj = [fAt(ci + 1, cj), fAt(ci - 1, cj), fAt(ci, cj + 1), fAt(ci, cj - 1)].find(Boolean);
      let mx = -1e9, mn = 1e9;
      for (const [dx, dz] of [[0, 0], [2, 2], [-2, 2], [2, -2], [-2, -2]]) {
        const h = heightAt(x + dx, z + dz);
        mx = Math.max(mx, h); mn = Math.min(mn, h);
      }
      y = adj ? adj.y : mx + 0.3;
      if (this.pieceKeys.has(key)) { ok = false; why = 'Already built'; }
      else if (mn < 0.2) { ok = false; why = 'Too close to water'; }
      else if (mx - mn > 2.6) { ok = false; why = 'Ground too steep'; }
      else if (adj && mn < y - 3) { ok = false; why = 'Ground too low here'; }
      else if (!this.cellFree(x, z)) { ok = false; why = 'Something is in the way'; }
    } else if (type === 'wall' || type === 'doorway' || type === 'window') {
      const ci = Math.round(hx / CELL), cj = Math.round(hz / CELL);
      const cx = ci * CELL, cz = cj * CELL;
      const dxl = hx - cx, dzl = hz - cz;
      let f1: Piece | undefined, f2: Piece | undefined;
      if (Math.abs(dxl) > Math.abs(dzl)) {
        const s = Math.sign(dxl) || 1;
        x = cx + s * CELL / 2; z = cz; ry = Math.PI / 2;
        f1 = fAt(ci, cj); f2 = fAt(ci + s, cj);
      } else {
        const s = Math.sign(dzl) || 1;
        x = cx; z = cz + s * CELL / 2; ry = 0;
        f1 = fAt(ci, cj); f2 = fAt(ci, cj + s);
      }
      key = `w${x},${z}`;
      const f = f1 ?? f2;
      if (!f) { ok = false; why = 'Build walls on a foundation edge'; }
      else { y = f.y; dep = f.key; }
      if (this.pieceKeys.has(key)) { ok = false; why = 'Edge already has a wall'; }
    } else if (type === 'roof') {
      const ci = Math.round(hx / CELL), cj = Math.round(hz / CELL);
      x = ci * CELL; z = cj * CELL; key = `r${ci},${cj}`;
      const f = fAt(ci, cj);
      if (!f) { ok = false; why = 'Roofs need a foundation below'; }
      else { y = f.y + WALL_H; dep = f.key; }
      if (this.pieceKeys.has(key)) { ok = false; why = 'Already roofed'; }
    } else {
      ry = (this.buildRot * Math.PI) / 4 + this.yaw * 0;
      const g = this.world.groundAt(hx, hz, hy + 0.5);
      y = g;
      if (heightAt(hx, hz) < 0.3 && g === heightAt(hx, hz)) { ok = false; why = 'Too close to water'; }
      else if (this.world.blocked(x, z, 0.8)) { ok = false; why = 'Something is in the way'; }
      else if (this.pieces.some((p) => !p.fixed || true ? Math.hypot(p.x - x, p.z - z) < 1.1 && !['wall', 'doorway', 'window', 'roof', 'foundation'].includes(p.type) : false)) { ok = false; why = 'Too close to another item'; }
      for (const f of this.pieces) if (f.type === 'foundation' && Math.abs(f.x - x) < 2 && Math.abs(f.z - z) < 2) { dep = f.key; y = Math.max(y, f.y + 0.06); }
    }
    if (ok && !this.hasAll(def.cost)) { ok = false; why = 'Missing: ' + Object.entries(def.cost).filter(([id, n]) => this.count(id) < n).map(([id, n]) => `${n - this.count(id)} ${ITEMS[id].name}`).join(', '); }
    this.placeOk = ok;
    this.placeWhy = why;
    this.placement = { x, y, z, ry, key, dep };
    this.ghost.visible = true;
    this.ghost.position.set(x, y, z);
    this.ghost.rotation.y = ry;
    (this.ghost.material as THREE.MeshBasicMaterial).color.set(ok ? 0x55ff99 : 0xff5555);
  }
  private cellFree(x: number, z: number) {
    if (this.world.blocked(x, z, 1.3)) return false;
    for (const [dx, dz] of [[1.4, 1.4], [-1.4, 1.4], [1.4, -1.4], [-1.4, -1.4]]) if (this.world.blocked(x + dx, z + dz, 0.4)) return false;
    return true;
  }
  private placePiece() {
    const def = BUILD[this.buildIdx];
    const pl = this.placement;
    if (!pl) return;
    if (!this.placeOk) { this.toast(this.placeWhy || 'Cannot build here', 'bad'); return; }
    for (const [id, n] of Object.entries(def.cost)) this.removeItem(id, n);
    this.makePiece(def.id, pl.x, pl.y, pl.z, pl.ry, pl.key || `p${Math.random()}`, pl.dep);
    sfx('build');
    this.damageTool(this.sel, 0.5);
    this.flags.built = true;
    this.camShake = 0.05;
    this.particles.burst(pl.x, pl.y + 0.3, pl.z, 12, [0xc9a56b, 0xaaaaaa], 2.5, 0.6, 0.1);
    this.emit();
  }
  makePiece(type: string, x: number, y: number, z: number, ry: number, key: string, dep?: string, fixed = false) {
    const cols: Collider[] = [];
    const w = this.world;
    let mesh: THREE.Object3D;
    let surf: Surface | undefined, hit: Hit | undefined, cont: Container | undefined;
    const piece: Piece = { type, key, x, y, z, ry, mesh: null as any, cols, fixed, dep, phase: Math.random() * 10 };
    if (type === 'chest') {
      cont = w.spawnContainer('chest', x, y, z, ry, [], true);
      cont.piece = piece;
      mesh = cont.group;
      cols.push(w.addCircle(x, z, 0.65));
    } else {
      const { geo, boxes } = pieceGeo(type);
      const m = new THREE.Mesh(geo, w.houseMat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(x, y, z);
      m.rotation.y = ry;
      w.root.add(m);
      mesh = m;
      const c = Math.cos(ry), s = Math.sin(ry);
      for (const b of boxes) cols.push(w.addBox(x + b.x * c + b.z * s, z - b.x * s + b.z * c, b.hx, b.hz, ry));
      if (type === 'foundation') surf = w.addSurface(x, z, CELL / 2, CELL / 2, 0, y + 0.06);
      if (type === 'workbench') cols.push(w.addBox(x, z, 0.95, 0.45, ry));
      const r = type === 'foundation' ? 2.2 : type === 'roof' ? 2.4 : type === 'campfire' ? 0.8 : type === 'workbench' ? 1.3 : 1.5;
      const hy = type === 'foundation' ? y - 0.2 : type === 'roof' ? y + 0.8 : type === 'campfire' || type === 'workbench' ? y + 0.4 : y + 1.4;
      hit = w.addHit('piece', x, hy, z, r, 0, piece);
      if (type === 'campfire') {
        const fl = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ color: 0xff8a20 });
        const mat2 = new THREE.MeshBasicMaterial({ color: 0xffd060 });
        const a = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 7), mat);
        a.position.y = 0.4;
        const b = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 6), mat2);
        b.position.y = 0.3;
        fl.add(a, b);
        fl.position.set(0, 0.05, 0);
        m.add(fl);
        piece.flame = fl;
        sfx('ignite');
      }
    }
    piece.mesh = mesh; piece.surf = surf; piece.hit = hit; piece.cont = cont;
    this.pieces.push(piece);
    this.pieceKeys.set(key, piece);
    return piece;
  }
  private demolish() {
    const t = this.pickTarget(7, ['piece', 'container']);
    if (!t) return;
    let p: Piece | undefined;
    if (t.kind === 'piece') p = t.ref as Piece;
    else if ((t.ref as Container).piece) p = (t.ref as Container).piece;
    if (!p) { this.toast('You can only demolish things you built.', 'info'); return; }
    if (p.fixed) { this.toast("This belongs to the old world and can't be demolished.", 'info'); return; }
    this.removePiece(p, true);
    this.toast('Demolished (50% refunded)', 'info');
  }
  private removePiece(p: Piece, refund: boolean) {
    const idx = this.pieces.indexOf(p);
    if (idx < 0) return;
    this.pieces.splice(idx, 1);
    this.pieceKeys.delete(p.key);
    p.cols.forEach((c) => (c.active = false));
    if (p.surf) p.surf.active = false;
    if (p.hit) p.hit.active = false;
    if (p.cont) {
      p.cont.hit.active = false;
      p.cont.items.forEach((s) => this.world.spawnPickup(s, p.x, p.z, p.y + 0.8, false, 2));
      const ci = this.world.containers.indexOf(p.cont);
      if (ci >= 0) this.world.containers.splice(ci, 1);
    }
    this.world.root.remove(p.mesh);
    if (p.light) p.light.intensity = 0;
    this.particles.burst(p.x, p.y + 1, p.z, 14, [0xc9a56b, 0xaaaaaa, 0x8a6a42], 3, 0.7, 0.12);
    sfx('build');
    if (refund) {
      const def = BUILD.find((b) => b.id === p.type);
      if (def) for (const [id, n] of Object.entries(def.cost)) { const r = Math.floor(n / 2); if (r > 0) this.drop(id, r, p.x, p.z, p.y + 1, 1.5); }
    }
    if (p.type === 'foundation') for (const o of [...this.pieces]) if (o.dep === p.key) this.removePiece(o, refund);
  }

  /* ---------------- held item ---------------- */
  refreshHeld() {
    const s = this.inv[this.sel];
    const id = s?.id ?? '';
    if (id === this.heldId && this.heldObj) return;
    this.heldId = id;
    if (this.heldObj) this.toolHolder.remove(this.heldObj);
    this.toolHolder.clear();
    const skin = new THREE.MeshLambertMaterial({ color: 0xd9a574 });
    const sleeve = new THREE.MeshLambertMaterial({ color: 0x4a5a3a });
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), skin);
    hand.position.set(0, 0.02, 0.02);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.11), sleeve);
    arm.position.set(0.0, -0.3, 0.04);
    arm.rotation.x = 0.12;
    this.toolHolder.add(hand, arm);
    const obj = buildHeld(s ? ITEMS[s.id] : null);
    this.toolHolder.add(obj);
    this.heldObj = obj;
    this.toolHolder.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { (m.material as THREE.Material).depthTest = false; m.renderOrder = 999; m.frustumCulled = false; }
    });
    this.toolHolder.rotation.set(-0.4, 0.0, 0);
  }

  /* ---------------- main loop ---------------- */
  private loop = () => {
    requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.lastT) / 1000, 0.05);
    this.lastT = now;
    this.t += dt;
    if (!this.renderer) return;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number) {
    const m = this.mode;
    const playing = m === 'play' || m === 'inventory' || m === 'crafting' || m === 'container' || m === 'car';
    if (m === 'paused') return;
    // time of day
    this.tod += dt / (m === 'menu' || m === 'loading' ? 4000 : 900);
    if (this.tod >= 1) { this.tod -= 1; this.day++; }
    if (this.ready) {
      this.world.update(dt, this.pos.x, this.pos.z, (n, dx, dz) => this.onTreeLanded(n, dx, dz));
      this.world.updateGrass(this.pos.x, this.pos.z);
    }
    if (playing) this.updatePlayer(dt, m === 'play');
    else if (this.ready) this.updateMenuCamera(dt);
    this.updateSky(dt);
    this.updateEffects(dt);
    this.particles.update(dt);

    // hud emission
    this.tAcc += dt;
    this.emitAcc += dt;
    if (this.collectTimer > 0) { this.collectTimer -= dt; if (this.collectTimer <= 0) { this.flushCollect(); } }
    for (const t of this.toasts) t.t -= dt;
    if (this.toasts.length && this.toasts[0].t <= 0) { this.toasts = this.toasts.filter((t) => t.t > 0); this.dirty = true; }
    if (playing && this.emitAcc > 0.2) { this.emitAcc = 0; this.emit(); this.dirty = false; }
    else if (this.dirty && this.emitAcc > 0.05) { this.emitAcc = 0; this.emit(); this.dirty = false; }
  }

  private updateMenuCamera(dt: number) {
    this.menuAng += dt * 0.06;
    const c = this.world.spawn;
    const r = 52;
    const cx = c.x - 20, cz = c.z - 10;
    const x = cx + Math.cos(this.menuAng) * r, z = cz + Math.sin(this.menuAng) * r;
    const y = Math.max(heightAt(x, z) + 14, 18);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(cx, heightAt(cx, cz) + 6, cz);
    this.groundY = heightAt(x, z);
  }

  private updatePlayer(dt: number, active: boolean) {
    const k = this.keys;
    if (this.driving) { this.updateDriving(dt, active); return; }
    const w = this.world;
    // stats
    const moving = active && (k.has('KeyW') || k.has('KeyS') || k.has('KeyA') || k.has('KeyD'));
    const sprint = active && k.has('ShiftLeft') && this.stamina > 4 && moving && k.has('KeyW');
    const f = active ? (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) : 0;
    const r = active ? (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) : 0;
    let speed = sprint ? 7.6 : 4.5;
    if (this.swimming) speed *= 0.55;
    if (this.stamina < 6 && !sprint) speed *= 0.85;
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    let wx = -sinY * f + cosY * r, wz = -cosY * f - sinY * r;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }
    const acc = this.onGround || this.swimming ? 14 : 3;
    const kk = 1 - Math.exp(-acc * dt);
    this.vel.x += (wx * speed - this.vel.x) * kk;
    this.vel.z += (wz * speed - this.vel.z) * kk;
    // jump
    if (active && k.has('Space') && this.onGround && this.stamina > 3) { this.vel.y = 6.6; this.onGround = false; this.stamina -= 4; }
    if (this.swimming && active && k.has('Space')) this.vel.y = 2.4;
    this.vel.y -= (this.swimming ? 6 : 21) * dt;
    const np = { x: this.pos.x + this.vel.x * dt, z: this.pos.z + this.vel.z * dt };
    w.collide(np, 0.42);
    const rr = Math.hypot(np.x, np.z);
    if (rr > 306) { np.x *= 306 / rr; np.z *= 306 / rr; }
    this.pos.x = np.x; this.pos.z = np.z;
    this.pos.y += this.vel.y * dt;
    let g = w.groundAt(this.pos.x, this.pos.z, this.pos.y);
    const swimFloor = WATER_Y - 1.35;
    this.inWaterDepth = Math.max(0, WATER_Y - g);
    this.swimming = g < swimFloor && this.pos.y < swimFloor + 0.3;
    if (g < swimFloor) g = swimFloor;
    if (this.pos.y <= g) {
      if (!this.onGround && this.vel.y < -12 && !this.swimming && g > swimFloor + 0.01) {
        this.damage((-this.vel.y - 12) * 5.5 * (this.equip.feet ? 0.6 : 1), true);
        this.particles.burst(this.pos.x, g + 0.1, this.pos.z, 10, 0x8a7a5a, 3, 0.5, 0.1);
      } else if (!this.onGround && this.vel.y < -4 && g <= swimFloor + 0.01) { sfx('splash'); this.particles.burst(this.pos.x, WATER_Y, this.pos.z, 12, [0xbfe6ff, 0xffffff], 3, 0.6, 0.08); }
      this.pos.y = g;
      this.vel.y = 0;
      this.onGround = true;
    } else if (this.pos.y > g + 0.08) this.onGround = false;
    this.groundY = g;

    // survival
    if (active) {
      this.hunger = Math.max(0, this.hunger - dt * (sprint ? 0.1 : 0.05));
      this.thirst = Math.max(0, this.thirst - dt * (sprint ? 0.15 : 0.075));
      if (sprint) this.stamina = Math.max(0, this.stamina - dt * 15);
      else if (this.swimming && moving) this.stamina = Math.max(0, this.stamina - dt * 4);
      else this.stamina = Math.min(100, this.stamina + dt * (moving ? 9 : 16));
      if (this.hunger <= 0 || this.thirst <= 0) { this.starve += dt; if (this.starve > 1.5) { this.starve = 0; this.damage(2, true); } }
      else if (this.hunger > 55 && this.thirst > 55 && this.hp < 100) this.hp = Math.min(100, this.hp + dt * 0.7);
      if (this.stamina < 1 && sprint) this.stamina = 0;
    }
    this.hurt = Math.max(0, this.hurt - dt);
    this.camShake = Math.max(0, this.camShake - dt * 1.5);
    if (this.mode === 'dead') return;

    // action input
    this.cooldown = Math.max(0, this.cooldown - dt);
    const held = this.heldDef();
    const tt = held?.tool?.type;
    if (active && this.mouseDown && !this.isBuilding() && !(held && (held.food || held.water || held.heal || held.energy))) this.startSwing();
    if (this.swing > 0) {
      this.swing += dt / 0.42;
      if (!this.swingHit && this.swing > 0.5) { this.swingHit = true; this.applyHit(); }
      if (this.swing >= 1) this.swing = 0;
    }
    this.useAnim = Math.max(0, this.useAnim - dt * 2.5);

    // camera
    const moveSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.bobT += dt * moveSpeed * 1.9;
    const bob = this.onGround ? Math.sin(this.bobT) * 0.045 * Math.min(1, moveSpeed / 4) : 0;
    const eye = this.swimming ? 0.9 : 1.68;
    const shx = (Math.random() - 0.5) * this.camShake * 0.1, shy = (Math.random() - 0.5) * this.camShake * 0.1;
    this.camera.position.set(this.pos.x + shx, this.pos.y + eye + bob + shy, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.fov += ((sprint ? 78 : 72) - this.camera.fov) * Math.min(1, dt * 8);
    this.camera.updateProjectionMatrix();

    // viewmodel animation
    this.animateHeld(dt, moveSpeed, tt);

    // targets (throttled)
    if (active) {
      this.targetTimer -= dt;
      if (this.targetTimer <= 0) {
        this.targetTimer = 0.08;
        this.target = this.pickTarget(4.3);
        this.describe(this.target);
      }
      this.updateBuild();
      if (this.isBuilding()) { this.prompt = ''; this.promptSub = ''; }
    } else this.ghost.visible = false;
    // auto-fall off world bottom guard
    if (this.pos.y < -30) this.pos.copy(w.spawn);
  }
  private starve = 0;
  private targetTimer = 0;

  private animateHeld(dt: number, moveSpeed: number, tt?: string) {
    const h = this.heldRoot;
    const t = this.t;
    let rx = -0.4, ry = 0, rz = 0, px = 0, py = 0, pz = 0;
    if (this.swing > 0) {
      const k = this.swing;
      let a: number;
      if (k < 0.35) a = lerp(-0.4, 0.75, ease(k / 0.35));
      else if (k < 0.6) a = lerp(0.75, -1.55, ease((k - 0.35) / 0.25));
      else a = lerp(-1.55, -0.4, ease((k - 0.6) / 0.4));
      rx = a;
      ry = tt === 'pickaxe' ? 0.1 : -0.15 * Math.sin(k * Math.PI);
      pz = -0.12 * Math.sin(k * Math.PI);
      py = -0.05 * Math.sin(k * Math.PI);
    } else if (this.useAnim > 0) {
      const k = 1 - this.useAnim;
      rx = -0.4 - Math.sin(k * Math.PI) * 0.9;
      px = -0.15 * Math.sin(k * Math.PI);
      py = 0.15 * Math.sin(k * Math.PI);
    } else {
      py = Math.sin(t * 1.6) * 0.004 + Math.sin(this.bobT * 2) * 0.012 * Math.min(1, moveSpeed / 4);
      px = Math.cos(this.bobT) * 0.012 * Math.min(1, moveSpeed / 4);
    }
    this.toolHolder.rotation.set(rx, ry, rz);
    h.position.set(0.34 + px, -0.36 + py, -0.58 + pz);
    // lights
    const def = this.heldDef();
    const target = def?.light ? (def.id === 'torch' ? 9 + Math.sin(t * 20) * 1.5 + Math.sin(t * 7.3) : 7) : 0;
    this.heldLight.intensity += (target - this.heldLight.intensity) * Math.min(1, dt * 10);
    this.heldLight.color.set(def?.id === 'torch' ? 0xff9a40 : 0xfff2c0);
    const fl = this.toolHolder.getObjectByName('flame');
    if (fl) { fl.scale.set(1 + Math.sin(t * 25) * 0.15, 1 + Math.sin(t * 17) * 0.25, 1); }
  }

  /* ---------------- driving ---------------- */
  private updateDriving(dt: number, active: boolean) {
    const car = this.driving!;
    const k = this.keys;
    const w = this.world;
    const th = active ? (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) : 0;
    const st = active ? (k.has('KeyA') ? 1 : 0) - (k.has('KeyD') ? 1 : 0) : 0;
    const brake = active && k.has('Space');
    const ok = car.fuel > 0 && car.health > 0;
    const maxSp = 24 * (0.55 + 0.45 * car.health / 100);
    if (ok && th !== 0) {
      if (th > 0) car.speed += (car.speed < 0 ? 16 : 9.5) * dt * (1 - Math.max(0, car.speed) / (maxSp + 4));
      else car.speed -= (car.speed > 0 ? 16 : 7) * dt;
      car.speed = clamp(car.speed, -9, maxSp);
    } else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 3.4 * dt);
    if (brake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 20 * dt);
    car.speed *= 1 - 0.05 * dt;
    // slope
    car.speed -= Math.sin(car.pitch) * 4 * dt * Math.sign(car.speed || 1) * 0.5;
    const maxSteer = 0.62 / (1 + Math.abs(car.speed) * 0.07);
    car.steer += (st * maxSteer - car.steer) * Math.min(1, dt * 7);
    const L = 2.9;
    const px = car.x, pz = car.z, ph = car.heading;
    car.heading += (car.speed * Math.tan(car.steer)) / L * dt;
    car.x += Math.sin(car.heading) * car.speed * dt;
    car.z += Math.cos(car.heading) * car.speed * dt;
    // water & edges
    const hh = heightAt(car.x + Math.sin(car.heading) * 2, car.z + Math.cos(car.heading) * 2);
    if (hh < -0.9 || heightAt(car.x, car.z) < -0.9) {
      car.x = px; car.z = pz; car.heading = ph;
      if (Math.abs(car.speed) > 3) this.carImpact(car, Math.abs(car.speed) * 0.4);
      car.speed *= -0.25;
    }
    // collisions with 3 circles
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    let hit = false;
    const p = { x: car.x, z: car.z };
    for (const o of [-1.5, 0, 1.6]) {
      const q = { x: p.x + fx * o, z: p.z + fz * o };
      const bx = q.x, bz = q.z;
      if (w.collide(q, 1.05, car)) { p.x += q.x - bx; p.z += q.z - bz; hit = true; }
    }
    if (hit) {
      car.x = p.x; car.z = p.z;
      const imp = Math.abs(car.speed);
      if (imp > 3.5) this.carImpact(car, imp);
      car.speed *= -0.3;
    }
    const rr = Math.hypot(car.x, car.z);
    if (rr > 304) { car.x *= 304 / rr; car.z *= 304 / rr; car.speed *= 0.5; }
    // fuel
    if (ok) car.fuel = Math.max(0, car.fuel - (0.012 + Math.abs(th) * Math.abs(car.speed) * 0.0016) * dt);
    if (car.fuel <= 0 && !car.fuelWarned) { car.fuelWarned = true; this.toast('Out of gasoline!', 'bad'); }
    if (car.fuel > 0) car.fuelWarned = false;
    car.wheelRoll += (car.speed / 0.37) * dt;
    car.pose(dt);
    car.model.hood.rotation.x = 0;
    this.pos.set(car.x, car.y, car.z);
    this.speedKmh = Math.abs(car.speed) * 3.6;
    engineUpdate(car.speed, ok ? Math.abs(th) : 0);
    // exhaust & damage smoke
    if (ok && Math.random() < dt * 14) this.particles.emit(car.x - fx * 2.3, car.y + 0.4, car.z - fz * 2.3, (Math.random() - 0.5) * 0.4, 0.8, (Math.random() - 0.5) * 0.4, 0.8, 0.14, 0x888888, -0.5, 0.3, 0);
    if (car.health < 30 && Math.random() < dt * 20) this.particles.emit(car.x + fx * 2, car.y + 1.0, car.z + fz * 2, (Math.random() - 0.5) * 0.5, 1.6, (Math.random() - 0.5) * 0.5, 1.4, 0.25, car.health <= 0 ? 0x222222 : 0x555555, -1, 0.8, 0);
    // lights
    const night = 1 - this.skyDome.dayF;
    this.carLight.intensity = night > 0.3 ? 60 : 0;
    this.carLight.position.set(car.x + fx * 1.5, car.y + 1, car.z + fz * 1.5);
    this.carLight.target.position.set(car.x + fx * 20, car.y + 0.2, car.z + fz * 20);
    // camera
    this.orbit *= Math.pow(0.35, dt);
    const ang = car.heading + Math.PI + this.orbit;
    const dist = 7.4;
    const want = new THREE.Vector3(car.x + Math.sin(ang) * dist, car.y + 3.2 + Math.abs(this.orbit) * 0.8, car.z + Math.cos(ang) * dist);
    const gy = heightAt(want.x, want.z) + 1.0;
    if (want.y < gy) want.y = gy;
    this.camPos.lerp(want, 1 - Math.exp(-7 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.position.x += (Math.random() - 0.5) * this.camShake * 0.2;
    this.camera.lookAt(car.x + fx * 3, car.y + 1.2, car.z + fz * 3);
    this.camShake = Math.max(0, this.camShake - dt * 1.5);
    this.hurt = Math.max(0, this.hurt - dt);
    this.camera.fov += ((72 + Math.abs(car.speed) * 0.5) - this.camera.fov) * Math.min(1, dt * 4);
    this.camera.updateProjectionMatrix();
    this.groundY = car.y;
    this.prompt = '[E] Exit vehicle'; this.promptSub = ''; this.targetPct = -1;
    if (active && this.hunger > 0) { this.hunger = Math.max(0, this.hunger - dt * 0.04); this.thirst = Math.max(0, this.thirst - dt * 0.06); }
    this.ghost.visible = false;
    this.heldLight.intensity = 0;
  }
  private carImpact(car: Car, imp: number) {
    const dmg = imp * 1.6;
    car.health = Math.max(0, car.health - dmg);
    this.damage(imp * 0.55);
    this.camShake = Math.min(0.9, imp * 0.05);
    sfx('bang');
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    this.particles.burst(car.x + fx * 2, car.y + 0.8, car.z + fz * 2, 14, [0xffcc66, 0xaaaaaa], 5, 0.5, 0.08);
    if (car.health <= 0) { this.toast('The engine is wrecked! Repair the vehicle.', 'bad'); car.speed = 0; }
  }

  /* ---------------- sky & effects ---------------- */
  private updateSky(dt: number) {
    const sd = this.skyDome;
    const { elev, warm } = sd.update(this.tod, this.camera, dt, this.t, this.groundY);
    const dayF = sd.dayF;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(sd.fogCol);
    fog.near = lerp(14, 40, dayF);
    this.sun.color.set(0xff9a55).lerp(new THREE.Color(0xfff3dc), smooth(0.0, 0.5, elev));
    this.sun.intensity = 2.7 * dayF;
    const c = this.camera.position;
    this.sun.position.set(c.x + sd.sunDir.x * 130, c.y + sd.sunDir.y * 130 + 10, c.z + sd.sunDir.z * 130);
    this.sun.target.position.set(c.x, c.y - 4, c.z);
    this.sun.castShadow = this.world.q.shadows && elev > 0.04;
    this.moon.position.set(c.x - sd.sunDir.x * 100, c.y - sd.sunDir.y * 100 + 40, c.z - sd.sunDir.z * 100);
    this.moon.intensity = 0.55 * (1 - dayF);
    this.hemi.intensity = lerp(0.2, 1.05, dayF);
    this.hemi.color.set(0x4a5a8a).lerp(new THREE.Color(0xcfe3ff), dayF).lerp(new THREE.Color(0xffc090), warm * 0.4);
    this.hemi.groundColor.set(0x1a1a24).lerp(new THREE.Color(0x7a6a45), dayF);
    this.renderer.toneMappingExposure = lerp(0.62, 0.78, dayF);
  }

  private updateEffects(dt: number) {
    const t = this.t;
    // campfires
    const fires = this.pieces.filter((p) => p.type === 'campfire');
    fires.sort((a, b) => Math.hypot(a.x - this.pos.x, a.z - this.pos.z) - Math.hypot(b.x - this.pos.x, b.z - this.pos.z));
    this.fireLights.forEach((l, i) => {
      const f = fires[i];
      if (f && Math.hypot(f.x - this.pos.x, f.z - this.pos.z) < 60) {
        l.position.set(f.x, f.y + 1.2, f.z);
        l.intensity = 14 + Math.sin(t * 17 + f.phase) * 2 + Math.sin(t * 5.3) * 2;
      } else l.intensity = 0;
    });
    for (const f of fires) {
      if (f.flame) {
        f.flame.scale.set(1 + Math.sin(t * 13 + f.phase) * 0.15, 1 + Math.sin(t * 9 + f.phase) * 0.3, 1 + Math.cos(t * 11 + f.phase) * 0.15);
        if (Math.hypot(f.x - this.pos.x, f.z - this.pos.z) < 50) {
          if (Math.random() < dt * 8) this.particles.emit(f.x + (Math.random() - 0.5) * 0.3, f.y + 0.6, f.z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, 1.4, (Math.random() - 0.5) * 0.3, 0.9, 0.06, Math.random() < 0.5 ? 0xffaa33 : 0xff6a1a, -0.5);
          if (Math.random() < dt * 4) this.particles.emit(f.x + (Math.random() - 0.5) * 0.2, f.y + 1.1, f.z, 0.2, 1.0, 0.1, 2.2, 0.22, 0x777777, -0.3, 0.6);
        }
      }
    }
    // leaf fall ambient
    if (this.mode === 'play' && !this.driving && Math.random() < dt * 2) {
      const a = Math.random() * TAU, r = 6 + Math.random() * 14;
      this.particles.emit(this.pos.x + Math.cos(a) * r, this.pos.y + 7, this.pos.z + Math.sin(a) * r, 0.6, -0.7, 0.3, 7, 0.08, Math.random() < 0.5 ? 0x7fae45 : 0xc9a24a, 0, 0, 0);
    }
  }
}

const _dir = new THREE.Vector3();
export const game = new Game();
export { sites, HALF, RECIPES, BUILD };
