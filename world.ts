import * as THREE from 'three';
import { Grid, mulberry32, smooth, tick, clamp } from './util';
import { ITEMS, LOOT, type Stack } from './items';
import {
  HALF, WATER_Y, buildTerrain, buildWater, buildMinimap, generateHeights, heightAt, noise, roadAmount, sites, trailAmount, riverDist,
} from './terrain';
import {
  makeTreeVariants, makeRock, makeGrassTuft, makeFlower, makeBush, makeStump, containerGeo, makeDropMesh, windMaterial, GeoBuilder,
  type TreeVariant, pieceGeo, timeU,
} from './models';
import { buildBuilding, buildSiteProps, buildTower, towerTexture, type BKind } from './buildings';
import { buildCar, CAR_COLORS, type CarKind, type CarModel } from './cars';
import { makeGrunge } from './terrain';

export interface Collider { kind: 'c' | 'b'; x: number; z: number; r: number; hx: number; hz: number; cos: number; sin: number; active: boolean }
export interface Surface { x: number; z: number; hx: number; hz: number; cos: number; sin: number; y: number; active: boolean }
export interface Hit { kind: string; x: number; y: number; z: number; r: number; h: number; active: boolean; ref: any }

export interface Quality { name: string; trees: number; rocks: number; grass: number; bushes: number; flowers: number; shadows: boolean; shadowMap: number; fog: number }
export const QUALITY: Record<string, Quality> = {
  low: { name: 'Low', trees: 380, rocks: 140, grass: 9000, bushes: 260, flowers: 500, shadows: false, shadowMap: 512, fog: 190 },
  medium: { name: 'Medium', trees: 800, rocks: 220, grass: 20000, bushes: 520, flowers: 1100, shadows: true, shadowMap: 1024, fog: 250 },
  high: { name: 'High', trees: 1200, rocks: 280, grass: 34000, bushes: 800, flowers: 1800, shadows: true, shadowMap: 2048, fog: 300 },
};

export interface ResNode {
  type: 'tree' | 'rock';
  kind: string;
  x: number; y: number; z: number; s: number; rot: number;
  inst: THREE.InstancedMesh; idx: number; geo: THREE.BufferGeometry;
  hp: number; maxHp: number; alive: boolean; regrowAt: number; shake: number; grow: number;
  hit: Hit; col: Collider; stump?: THREE.Mesh; apple?: boolean;
}
export interface Container {
  type: string; group: THREE.Group; lid: THREE.Group | null; axis: 'x' | 'y'; angle: number; open: number; want: number;
  items: Stack[]; hit: Hit; refillAt: number; x: number; z: number; y: number; cap: number; player?: boolean; piece?: any;
}
export interface Pickup { stack: Stack; mesh: THREE.Object3D; x: number; y: number; z: number; auto: boolean; active: boolean; hit: Hit; t: number; born: number; vy: number }
export interface Bush { group: THREE.Group; berries: THREE.Mesh | null; has: boolean; regrowAt: number; hit: Hit }

export class Car {
  x = 0; z = 0; y = 0; heading = 0; speed = 0; steer = 0; pitch = 0; roll = 0; wheelRoll = 0; hoodOpen = 0; wantHood = false;
  parts = { engine: false, battery: false, radiator: false, wheels: [true, true, true, true] };
  health = 50; fuel = 0; maxFuel = 60; id = 0; kind: CarKind = 'sedan'; smoke = 0; fuelWarned = false; sag = [0, 0, 0, 0];
  constructor(public model: CarModel) {}
  missing() {
    const m: string[] = [];
    if (!this.parts.engine) m.push('Engine');
    if (!this.parts.battery) m.push('Battery');
    if (!this.parts.radiator) m.push('Radiator');
    this.parts.wheels.forEach((w, i) => !w && m.push(['Front-left wheel', 'Front-right wheel', 'Rear-left wheel', 'Rear-right wheel'][i]));
    return m;
  }
  drivable() { return this.missing().length === 0 && this.health > 0; }
  applyParts() {
    const p = this.parts, m = this.model;
    m.engine.visible = p.engine; m.battery.visible = p.battery; m.radiator.visible = p.radiator;
    m.steer.forEach((s, i) => (s.visible = p.wheels[i]));
    this.wantHood = !(p.engine && p.battery && p.radiator);
  }
  /** place car on ground with pitch/roll from wheels */
  pose(smoothing = 1) {
    const m = this.model, c = Math.cos(this.heading), s = Math.sin(this.heading);
    const g: number[] = [];
    m.wheelPos.forEach(([lx, lz], i) => {
      const wx = this.x + lx * c + lz * s, wz = this.z - lx * s + lz * c;
      const target = this.parts.wheels[i] ? 0 : -0.3;
      this.sag[i] += (target - this.sag[i]) * Math.min(1, 6 * smoothing);
      g.push(heightAt(wx, wz) + this.sag[i]);
    });
    const front = (g[0] + g[1]) / 2, rear = (g[2] + g[3]) / 2, left = (g[0] + g[2]) / 2, right = (g[1] + g[3]) / 2;
    const wb = m.wheelPos[0][1] - m.wheelPos[2][1], tr = m.wheelPos[0][0] - m.wheelPos[1][0];
    const tp = Math.atan2(front - rear, wb), tro = Math.atan2(left - right, tr);
    const k = Math.min(1, 8 * smoothing);
    this.pitch += (tp - this.pitch) * k;
    this.roll += (tro - this.roll) * k;
    const ty = (g[0] + g[1] + g[2] + g[3]) / 4;
    this.y += (ty - this.y) * Math.min(1, 14 * smoothing);
    m.group.position.set(this.x, this.y, this.z);
    m.group.rotation.set(-this.pitch, this.heading, this.roll, 'YXZ');
    m.steer.forEach((st, i) => {
      if (i < 2) st.rotation.y = this.steer * 0.5;
      m.rollers[i].rotation.x = this.wheelRoll;
    });
  }
}

export class World {
  root = new THREE.Group();
  colliders = new Grid<Collider>(12);
  surfaces = new Grid<Surface>(12);
  hits = new Grid<Hit>(12);
  nodes: ResNode[] = [];
  containers: Container[] = [];
  pickups: Pickup[] = [];
  cars: Car[] = [];
  bushes: Bush[] = [];
  falling: { g: THREE.Group; t: number; dx: number; dz: number; node: ResNode; landed: boolean; done: number }[] = [];
  q: Quality = QUALITY.medium;
  time = 0;
  houseMat!: THREE.MeshLambertMaterial;
  treeMat!: THREE.MeshLambertMaterial;
  grass!: THREE.InstancedMesh;
  grassCenter = new THREE.Vector2(1e9, 1e9);
  waterNormal!: THREE.Texture;
  minimap!: HTMLCanvasElement;
  spawn = new THREE.Vector3();
  stumpGeo!: THREE.BufferGeometry;
  treeVariants: TreeVariant[] = [];
  onCollect: (p: Pickup) => boolean = () => false;
  private tmp: Collider[] = [];
  private tmpS: Surface[] = [];
  private tmpH: Hit[] = [];
  private rng = mulberry32(2024);
  buildingZones: { x: number; z: number; r: number }[] = [];

  /* ---------- registration ---------- */
  addCircle(x: number, z: number, r: number) {
    const c: Collider = { kind: 'c', x, z, r, hx: 0, hz: 0, cos: 1, sin: 0, active: true };
    this.colliders.add(c, x, z, r);
    return c;
  }
  addBox(x: number, z: number, hx: number, hz: number, ry: number) {
    const c: Collider = { kind: 'b', x, z, r: 0, hx, hz, cos: Math.cos(ry), sin: Math.sin(ry), active: true };
    const rr = Math.hypot(hx, hz);
    this.colliders.add(c, x, z, rr);
    return c;
  }
  addSurface(x: number, z: number, hx: number, hz: number, ry: number, y: number) {
    const s: Surface = { x, z, hx, hz, cos: Math.cos(ry), sin: Math.sin(ry), y, active: true };
    this.surfaces.add(s, x, z, Math.hypot(hx, hz));
    return s;
  }
  addHit(kind: string, x: number, y: number, z: number, r: number, h: number, ref: any) {
    const o: Hit = { kind, x, y, z, r, h, active: true, ref };
    this.hits.add(o, x, z, r);
    return o;
  }

  /* ---------- queries ---------- */
  collide(p: { x: number; z: number }, r: number, ignore?: Car | null) {
    let hit = false;
    const list = this.colliders.query(p.x, p.z, r + 1, this.tmp);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.active) continue;
      const dx = p.x - c.x, dz = p.z - c.z;
      if (c.kind === 'c') {
        const d = Math.hypot(dx, dz), m = r + c.r;
        if (d < m) {
          const k = d > 1e-4 ? (m - d) / d : 0;
          if (d > 1e-4) { p.x += dx * k; p.z += dz * k; } else p.x += m;
          hit = true;
        }
      } else {
        const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
        const cx = clamp(lx, -c.hx, c.hx), cz = clamp(lz, -c.hz, c.hz);
        let px = 0, pz = 0;
        const ex = lx - cx, ez = lz - cz;
        const d = Math.hypot(ex, ez);
        if (d > 1e-5) {
          if (d < r) { px = (ex / d) * (r - d); pz = (ez / d) * (r - d); } else continue;
        } else {
          const ox = c.hx - Math.abs(lx), oz = c.hz - Math.abs(lz);
          if (ox < oz) px = (lx >= 0 ? 1 : -1) * (ox + r);
          else pz = (lz >= 0 ? 1 : -1) * (oz + r);
        }
        p.x += px * c.cos + pz * c.sin;
        p.z += -px * c.sin + pz * c.cos;
        hit = true;
      }
    }
    for (const car of this.cars) {
      if (car === ignore) continue;
      if (Math.abs(car.x - p.x) > 5 || Math.abs(car.z - p.z) > 5) continue;
      const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
      for (const o of [-1.5, 0, 1.5]) {
        const cx = car.x + fx * o, cz = car.z + fz * o;
        const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz), m = r + 1.0;
        if (d < m && d > 1e-4) { p.x += (dx / d) * (m - d); p.z += (dz / d) * (m - d); hit = true; }
      }
    }
    return hit;
  }

  /** does a circle overlap any static obstacle (trees, rocks, houses)? */
  blocked(x: number, z: number, r: number) {
    const list = this.colliders.query(x, z, r + 1, this.tmp);
    for (const c of list) {
      if (!c.active) continue;
      const dx = x - c.x, dz = z - c.z;
      if (c.kind === 'c') { if (Math.hypot(dx, dz) < r + c.r) return true; }
      else {
        const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
        if (Math.hypot(lx - clamp(lx, -c.hx, c.hx), lz - clamp(lz, -c.hz, c.hz)) < r) return true;
      }
    }
    for (const car of this.cars) if (Math.hypot(car.x - x, car.z - z) < r + 2.6) return true;
    return false;
  }

  groundAt(x: number, z: number, y: number) {
    let g = heightAt(x, z);
    const list = this.surfaces.query(x, z, 0.5, this.tmpS);
    for (const s of list) {
      if (!s.active) continue;
      const dx = x - s.x, dz = z - s.z;
      const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
      if (Math.abs(lx) <= s.hx && Math.abs(lz) <= s.hz && s.y <= y + 0.7 && s.y > g) g = s.y;
    }
    return g;
  }
  insideSurface(x: number, z: number, margin = 0) {
    const list = this.surfaces.query(x, z, 1, this.tmpS);
    for (const s of list) {
      if (!s.active) continue;
      const dx = x - s.x, dz = z - s.z;
      const lx = dx * s.cos - dz * s.sin, lz = dx * s.sin + dz * s.cos;
      if (Math.abs(lx) <= s.hx + margin && Math.abs(lz) <= s.hz + margin) return true;
    }
    return false;
  }
  nearHits(x: number, z: number, r: number) {
    return this.hits.query(x, z, r, this.tmpH);
  }

  /* ---------- loot ---------- */
  rollLoot(type: string, rng = this.rng): Stack[] {
    const t = LOOT[type];
    if (!t) return [];
    const n = t.rolls[0] + Math.floor(rng() * (t.rolls[1] - t.rolls[0] + 1));
    const total = t.items.reduce((a, b) => a + b.w, 0);
    const out: Stack[] = [];
    for (let i = 0; i < n; i++) {
      let r = rng() * total;
      for (const e of t.items) {
        r -= e.w;
        if (r <= 0) {
          const def = ITEMS[e.id];
          const cnt = e.min + Math.floor(rng() * (e.max - e.min + 1));
          const ex = out.find((o) => o.id === e.id && def.stack > 1);
          if (ex) ex.n = Math.min(def.stack, ex.n + cnt);
          else out.push({ id: e.id, n: cnt, dur: def.tool ? Math.floor(def.tool.dur * (0.35 + rng() * 0.6)) : undefined });
          break;
        }
      }
    }
    return out;
  }

  spawnContainer(type: string, x: number, y: number, z: number, ry: number, items?: Stack[], player = false) {
    const cg = containerGeo(type);
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = ry;
    const body = new THREE.Mesh(cg.body, this.houseMat);
    body.castShadow = true;
    g.add(body);
    let lid: THREE.Group | null = null;
    if (cg.lid) {
      lid = new THREE.Group();
      lid.position.copy(cg.pivot);
      const lm = new THREE.Mesh(cg.lid, this.houseMat);
      lm.castShadow = true;
      lid.add(lm);
      g.add(lid);
    }
    this.root.add(g);
    const c: Container = {
      type, group: g, lid, axis: cg.axis, angle: cg.angle, open: 0, want: 0, items: items ?? this.rollLoot(type), hit: null as any, refillAt: 0, x, y, z, cap: 16, player,
    };
    c.hit = this.addHit('container', x, y + 0.7, z, 0.85, 0, c);
    this.containers.push(c);
    return c;
  }

  spawnPickup(stack: Stack, x: number, z: number, y?: number, auto = false, vy = 0) {
    const def = ITEMS[stack.id];
    const mesh = makeDropMesh(def);
    const gy = y ?? heightAt(x, z);
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.set(x, gy, z);
    holder.rotation.y = Math.random() * 6;
    mesh.traverse((o) => ((o as THREE.Mesh).castShadow = false));
    this.root.add(holder);
    const p: Pickup = { stack, mesh: holder, x, y: gy, z, auto, active: true, hit: null as any, t: 0, born: this.time, vy };
    p.hit = this.addHit('pickup', x, gy + 0.2, z, 0.55, 0, p);
    this.pickups.push(p);
    return p;
  }
  removePickup(p: Pickup) {
    p.active = false;
    p.hit.active = false;
    this.root.remove(p.mesh);
  }

  /* ---------- tree / rock nodes ---------- */
  nodeMatrix(n: ResNode, m = new THREE.Matrix4()) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(n.shake > 0 ? Math.sin(n.shake * 40) * n.shake * 0.12 : 0, n.rot, n.shake > 0 ? Math.cos(n.shake * 37) * n.shake * 0.1 : 0, 'YXZ'));
    const s = n.s * n.grow;
    return m.compose(new THREE.Vector3(n.x, n.y, n.z), q, new THREE.Vector3(s, s, s));
  }
  updateNode(n: ResNode) {
    this.nodeMatrix(n, _m4);
    n.inst.setMatrixAt(n.idx, n.alive ? _m4 : _zero);
    n.inst.instanceMatrix.needsUpdate = true;
  }
  killNode(n: ResNode) {
    n.alive = false;
    n.hit.active = false;
    n.col.active = false;
    this.updateNode(n);
  }
  fellTree(n: ResNode, fromX: number, fromZ: number) {
    this.killNode(n);
    let dx = n.x - fromX, dz = n.z - fromZ;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l; dz /= l;
    const g = new THREE.Group();
    g.position.set(n.x, n.y, n.z);
    const m = new THREE.Mesh(n.geo, this.treeMat);
    m.rotation.y = n.rot;
    m.scale.setScalar(n.s);
    m.castShadow = true;
    g.add(m);
    this.root.add(g);
    const st = new THREE.Mesh(this.stumpGeo, this.treeMat);
    st.position.set(n.x, n.y - 0.05, n.z);
    st.scale.setScalar(n.s);
    st.castShadow = true;
    this.root.add(st);
    n.stump = st;
    this.falling.push({ g, t: 0, dx, dz, node: n, landed: false, done: 0 });
  }
  regrow(n: ResNode) {
    n.hp = n.maxHp;
    n.alive = true;
    n.grow = 0.05;
    n.hit.active = true;
    n.col.active = true;
    if (n.stump) { this.root.remove(n.stump); n.stump = undefined; }
    this.updateNode(n);
  }

  /* ---------- Car creation ---------- */
  spawnCar(x: number, z: number, heading: number, rng: () => number, forceParts = false) {
    const kinds: CarKind[] = ['sedan', 'sedan', 'pickup', 'van'];
    const kind = kinds[Math.floor(rng() * kinds.length)];
    const model = buildCar(kind, CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)], Math.floor(rng() * 1e6));
    const car = new Car(model);
    car.kind = kind;
    car.id = this.cars.length;
    car.x = x; car.z = z; car.heading = heading;
    car.parts.engine = forceParts || rng() < 0.4;
    car.parts.battery = forceParts || rng() < 0.4;
    car.parts.radiator = forceParts || rng() < 0.5;
    car.parts.wheels = [0, 1, 2, 3].map(() => forceParts || rng() < 0.65);
    car.health = forceParts ? 70 : Math.floor(15 + rng() * 60);
    car.fuel = forceParts ? 25 : rng() < 0.4 ? 0 : Math.floor(rng() * 22);
    car.applyParts();
    car.hoodOpen = car.wantHood ? 1 : 0;
    model.hood.rotation.x = -1.1 * car.hoodOpen;
    car.sag = car.parts.wheels.map((w) => (w ? 0 : -0.3));
    car.y = heightAt(x, z);
    car.pose(100);
    this.root.add(model.group);
    this.cars.push(car);
    return car;
  }

  /* ---------- Grass ring ---------- */
  updateGrass(px: number, pz: number, force = false) {
    if (!force && Math.hypot(px - this.grassCenter.x, pz - this.grassCenter.y) < 4) return;
    this.grassCenter.set(px, pz);
    const g = this.grass;
    const cell = this.q.grass > 25000 ? 1.15 : this.q.grass > 12000 ? 1.45 : 2.0;
    const R = Math.sqrt((this.q.grass * cell * cell) / Math.PI) * 0.98;
    const cx0 = Math.floor((px - R) / cell), cx1 = Math.floor((px + R) / cell);
    const cz0 = Math.floor((pz - R) / cell), cz1 = Math.floor((pz + R) / cell);
    const arr = g.instanceMatrix.array as Float32Array;
    const col = g.instanceColor!.array as Float32Array;
    let n = 0;
    const max = this.q.grass;
    const m = _m4, q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), e = new THREE.Euler();
    for (let i = cx0; i <= cx1 && n < max; i++)
      for (let j = cz0; j <= cz1 && n < max; j++) {
        const h1 = hashi(i, j), h2 = hashi(j + 71, i - 13), h3 = hashi(i * 3 + 9, j * 7 + 1);
        const x = (i + h1) * cell, z = (j + h2) * cell;
        const d = Math.hypot(x - px, z - pz);
        if (d > R) continue;
        const y = heightAt(x, z);
        if (y < 1.1 || y > 27) continue;
        if (Math.abs(heightAt(x + 1, z) - y) > 0.7) continue;
        if (roadAmount(x, z) > 0.45 || trailAmount(x, z) > 0.5) continue;
        if (this.insideSurface(x, z, 0.4)) continue;
        const dens = 0.5 + 0.5 * noise.noise(x * 0.05 + 11, z * 0.05);
        if (h3 > 0.35 + dens * 0.75) continue;
        const sc0 = (0.7 + h1 * 0.9) * (1 - smooth(R * 0.72, R, d)) * (0.75 + 0.6 * dens);
        pos.set(x, y - 0.03, z);
        e.set(0, h2 * 6.28, 0);
        q.setFromEuler(e);
        sc.set(sc0, sc0 * (0.8 + h3 * 0.6), sc0);
        m.compose(pos, q, sc);
        m.toArray(arr, n * 16);
        const t = 0.8 + h3 * 0.45;
        col[n * 3] = t * (0.9 + h1 * 0.2); col[n * 3 + 1] = t; col[n * 3 + 2] = t * 0.8;
        n++;
      }
    g.count = n;
    g.instanceMatrix.needsUpdate = true;
    g.instanceColor!.needsUpdate = true;
  }

  /* ---------- build ---------- */
  async build(quality: string, progress: (p: number, msg: string) => void) {
    this.q = QUALITY[quality] ?? QUALITY.medium;
    const q = this.q;
    const rng = this.rng;
    progress(0.02, 'Shaping the land…');
    await tick();
    generateHeights();
    progress(0.12, 'Painting the earth…');
    await tick();
    const terrain = buildTerrain();
    this.root.add(terrain);
    const { mesh: water, nm } = buildWater();
    this.waterNormal = nm;
    this.root.add(water);
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshPhongMaterial({ color: 0x1b5f86, shininess: 80, specular: 0x99bbdd, transparent: true, opacity: 0.93 }));
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.04;
    this.root.add(ocean);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshBasicMaterial({ color: 0x0c2a40 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -9;
    this.root.add(floor);
    progress(0.22, 'Mapping the world…');
    await tick();
    this.minimap = buildMinimap(256);
    const s0 = sites[0];
    this.spawn.set(s0.x + 6, heightAt(s0.x + 6, s0.z + 6) + 1, s0.z + 6);

    this.houseMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: makeGrunge(128, 235, 0.16, true), side: THREE.DoubleSide });
    this.treeMat = windMaterial({ amp: 0.0085, startY: 2.2, power: 1.15 });

    /* --- towns --- */
    progress(0.3, 'Reviving ruined towns…');
    await tick();
    const kindsFirst: BKind[] = ['cottage', 'garage', 'farmhouse', 'cottage', 'ruin', 'shed', 'garage', 'cottage'];
    const towerTex = towerTexture();
    const towerMat = new THREE.MeshLambertMaterial({ map: towerTex, color: 0xd8d8d0 });
    let seed = 100;
    for (const s of sites) {
      const placed: { x: number; z: number; r: number }[] = [];
      const target = s.id === 0 ? 9 : 7;
      let attempts = 0, count = 0;
      while (count < target && attempts < 260) {
        attempts++;
        const a = rng() * Math.PI * 2, d = 15 + rng() * 22;
        const lx = Math.cos(a) * d, lz = Math.sin(a) * d;
        if (Math.abs(lx) < 11 || Math.abs(lz) < 11) continue;
        const x = s.x + lx, z = s.z + lz;
        let kind: BKind = kindsFirst[count] ?? (['cottage', 'farmhouse', 'ruin', 'shed', 'garage', 'cottage'] as BKind[])[Math.floor(rng() * 6)];
        if (s.id > 0 && count === 0) kind = 'garage';
        const rad = kind === 'farmhouse' ? 9 : kind === 'garage' ? 8.5 : kind === 'shed' ? 4.5 : 7;
        if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + rad)) continue;
        const fx = Math.abs(lx) < Math.abs(lz) ? -Math.sign(lx) : 0, fz = Math.abs(lx) < Math.abs(lz) ? 0 : -Math.sign(lz);
        const ry = Math.atan2(fx, fz) + (rng() - 0.5) * 0.1;
        const y = heightAt(x, z);
        if (Math.abs(y - s.h) > 0.6) continue;
        placed.push({ x, z, r: rad });
        count++;
        this.placeBuilding(kind, x, y, z, ry, seed++);
      }
      this.buildingZones.push(...placed);
      // towers
      const nt = s.id % 2 === 0 ? 2 : 1;
      for (let i = 0; i < nt; i++) {
        const sx = (i === 0 ? 1 : -1) * (s.id % 3 === 0 ? 1 : -1), sz = i === 0 ? -1 : 1;
        const tx = s.x + sx * (42 + rng() * 4), tz = s.z + sz * (40 + rng() * 6);
        const w = 11 + rng() * 4, d = 11 + rng() * 4, h = 26 + rng() * 26;
        const ty = heightAt(tx, tz);
        const t = buildTower(tx, ty, tz, 0, w, d, h, seed++);
        const bm = new THREE.Mesh(t.body, towerMat);
        bm.castShadow = bm.receiveShadow = true;
        const gm = new THREE.Mesh(t.growth, this.houseMat);
        gm.castShadow = true;
        this.root.add(bm, gm);
        this.addBox(tx, tz, w / 2, d / 2, 0);
        this.buildingZones.push({ x: tx, z: tz, r: Math.max(w, d) });
      }
      const props = buildSiteProps(s.x, s.h, s.z, seed++, s.id === 0 || s.id === 3, heightAt);
      const pm = new THREE.Mesh(props.geo, this.houseMat);
      pm.castShadow = true;
      this.root.add(pm);
      props.circles.forEach((c) => this.addCircle(c.x, c.z, c.r));
      // roadside cars
      const nc = s.id === 0 ? 7 : 5;
      for (let i = 0; i < nc; i++) {
        const alongX = rng() < 0.5;
        const t = (rng() < 0.5 ? -1 : 1) * (10 + rng() * 32);
        const lane = (rng() < 0.5 ? -1 : 1) * 1.8;
        const x = alongX ? s.x + t : s.x + lane, z = alongX ? s.z + lane : s.z + t;
        const hd = alongX ? (lane > 0 ? -Math.PI / 2 : Math.PI / 2) : lane > 0 ? 0 : Math.PI;
        if (this.blocked(x, z, 1.4)) continue;
        this.spawnCar(x, z, hd + (rng() - 0.5) * 0.3, rng, s.id === 0 && i === 0);
      }
    }
    // a few wild cars
    for (let i = 0; i < 6; i++) {
      for (let k = 0; k < 30; k++) {
        const x = (rng() * 2 - 1) * 240, z = (rng() * 2 - 1) * 240;
        const h = heightAt(x, z);
        if (h < 2 || h > 14 || Math.abs(heightAt(x + 3, z) - h) > 0.5 || this.blocked(x, z, 2.5)) continue;
        this.spawnCar(x, z, rng() * 6.28, rng);
        break;
      }
    }

    /* --- trees --- */
    progress(0.5, 'Growing the forests…');
    await tick();
    this.treeVariants = makeTreeVariants();
    this.stumpGeo = makeStump();
    this.placeTrees(q.trees, rng);
    progress(0.65, 'Scattering stones & ore…');
    await tick();
    this.placeRocks(q.rocks, rng);
    progress(0.75, 'Planting bushes & flowers…');
    await tick();
    this.placeFlora(q, rng);
    progress(0.88, 'Dropping supplies…');
    await tick();
    this.placePickups(rng);
    // grass
    const gm = new THREE.InstancedMesh(makeGrassTuft(), windMaterial({ amp: 0.32, startY: 0, power: 2, side: THREE.DoubleSide }), q.grass);
    gm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(q.grass * 3), 3);
    gm.frustumCulled = false;
    gm.count = 0;
    this.grass = gm;
    this.root.add(gm);
    // ground-level props around the world: dead bits
    progress(1, 'Ready');
  }

  placeBuilding(kind: BKind, x: number, y: number, z: number, ry: number, seed: number) {
    const o = buildBuilding(kind, x, y, z, ry, seed);
    const m = new THREE.Mesh(o.geo, this.houseMat);
    m.castShadow = true;
    m.receiveShadow = true;
    this.root.add(m);
    o.boxes.forEach((b) => this.addBox(b.x, b.z, b.hx, b.hz, 0));
    this.addSurface(o.surf.x, o.surf.z, o.surf.hx, o.surf.hz, o.surf.ry, o.surf.y);
    o.containers.forEach((c) => this.spawnContainer(c.type, c.x, c.y, c.z, c.ry));
    if (o.bench) this.staticBench?.(o.bench.x, y + 0.2, o.bench.z, o.bench.ry);
    if (o.carSpot && kind === 'garage' && this.rng() < 0.85) {
      const car = this.spawnCar(o.carSpot.x, o.carSpot.z, o.carSpot.ry + (this.rng() - 0.5) * 0.1, this.rng);
      car.parts.engine = car.parts.engine || this.rng() < 0.4;
      car.applyParts();
      car.hoodOpen = car.wantHood ? 1 : 0;
      car.model.hood.rotation.x = -1.1 * car.hoodOpen;
    }
    return o;
  }
  staticBench?: (x: number, y: number, z: number, ry: number) => void;

  placeTrees(count: number, rng: () => number) {
    const V = this.treeVariants;
    const grid = new Grid<{ x: number; z: number }>(4);
    const items: { x: number; y: number; z: number; v: number; s: number; rot: number }[] = [];
    let attempts = 0;
    const tmp: { x: number; z: number }[] = [];
    while (items.length < count && attempts < count * 40) {
      attempts++;
      const x = (rng() * 2 - 1) * 296, z = (rng() * 2 - 1) * 296;
      const h = heightAt(x, z);
      if (h < 1.3 || h > 31) continue;
      if (Math.abs(heightAt(x + 2, z) - h) > 1.4 || Math.abs(heightAt(x, z + 2) - h) > 1.4) continue;
      const dens = noise.fbm(x * 0.011 + 200, z * 0.011 + 200, 3);
      if (rng() > smooth(-0.3, 0.2, dens) * 0.95 + 0.04) continue;
      let nearSite = 1e9;
      for (const s of sites) nearSite = Math.min(nearSite, Math.hypot(x - s.x, z - s.z));
      if (nearSite < 36 && rng() < 0.9) continue;
      if (roadAmount(x, z) > 0.15 || trailAmount(x, z) > 0.4) continue;
      if (grid.query(x, z, 3.2, tmp).some((p) => Math.hypot(p.x - x, p.z - z) < 3.2)) continue;
      if (this.blocked(x, z, 2.2) || this.insideSurface(x, z, 3)) continue;
      const n2 = noise.noise(x * 0.02 + 5, z * 0.02);
      let v: number;
      if (h > 15 && rng() < 0.8) v = 3 + Math.floor(rng() * 2);
      else if (n2 > 0.22) v = 3 + Math.floor(rng() * 2);
      else if (rng() < 0.18) v = 5 + Math.floor(rng() * 2);
      else v = Math.floor(rng() * 3);
      const s = rng() < 0.03 ? 1.9 + rng() * 0.5 : 0.8 + rng() * 0.7;
      grid.add({ x, z }, x, z, 0);
      items.push({ x, y: h - 0.12, z, v, s, rot: rng() * 6.28 });
    }
    // allocate instanced chunk meshes
    const CH = 160;
    const buckets = new Map<string, typeof items>();
    for (const it of items) {
      const k = `${Math.floor((it.x + HALF) / CH)}_${Math.floor((it.z + HALF) / CH)}_${it.v}`;
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k)!.push(it);
    }
    for (const [, list] of buckets) {
      const v = V[list[0].v];
      const inst = new THREE.InstancedMesh(v.geo, this.treeMat, list.length);
      inst.castShadow = this.q.shadows;
      inst.receiveShadow = false;
      list.forEach((it, i) => {
        const hp = 70 + it.s * 55;
        const node: ResNode = {
          type: 'tree', kind: v.kind, x: it.x, y: it.y, z: it.z, s: it.s, rot: it.rot, inst, idx: i, geo: v.geo,
          hp, maxHp: hp, alive: true, regrowAt: 0, shake: 0, grow: 1, hit: null as any, col: null as any, apple: v.kind === 'oak' && rng() < 0.35,
        };
        node.hit = this.addHit('tree', it.x, it.y, it.z, 0.55 * it.s + 0.1, Math.min(v.h * it.s * 0.8, 5.5 * it.s), node);
        node.col = this.addCircle(it.x, it.z, 0.5 * it.s);
        this.nodes.push(node);
        this.nodeMatrix(node, _m4);
        inst.setMatrixAt(i, _m4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.root.add(inst);
    }
  }

  placeRocks(count: number, rng: () => number) {
    const geos = [makeRock(1, false), makeRock(2, false), makeRock(3, false), makeRock(4, true), makeRock(5, true)];
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const items: { x: number; y: number; z: number; v: number; s: number; rot: number }[] = [];
    let attempts = 0;
    while (items.length < count && attempts < count * 30) {
      attempts++;
      const x = (rng() * 2 - 1) * 295, z = (rng() * 2 - 1) * 295;
      const h = heightAt(x, z);
      if (h < 0.6) continue;
      const slope = Math.abs(heightAt(x + 2, z) - h);
      const nearWater = riverDist(x, z) < 45;
      if (!(h > 14 || slope > 0.5 || nearWater) && rng() < 0.7) continue;
      if (roadAmount(x, z) > 0.1 || this.blocked(x, z, 2) || this.insideSurface(x, z, 3)) continue;
      const iron = h > 12 ? rng() < 0.4 : rng() < 0.12;
      const v = iron ? 3 + Math.floor(rng() * 2) : Math.floor(rng() * 3);
      items.push({ x, y: h - 0.1, z, v, s: 0.7 + rng() * 1.6, rot: rng() * 6.28 });
    }
    geos.forEach((geo, vi) => {
      const list = items.filter((i) => i.v === vi);
      if (!list.length) return;
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      inst.castShadow = this.q.shadows;
      inst.receiveShadow = true;
      list.forEach((it, i) => {
        const hp = 90 + it.s * 60;
        const node: ResNode = {
          type: 'rock', kind: vi >= 3 ? 'iron' : 'stone', x: it.x, y: it.y, z: it.z, s: it.s, rot: it.rot, inst, idx: i, geo,
          hp, maxHp: hp, alive: true, regrowAt: 0, shake: 0, grow: 1, hit: null as any, col: null as any,
        };
        node.hit = this.addHit('rock', it.x, it.y, it.z, 0.95 * it.s, 1.4 * it.s, node);
        node.col = this.addCircle(it.x, it.z, 0.85 * it.s);
        this.nodes.push(node);
        this.nodeMatrix(node, _m4);
        inst.setMatrixAt(i, _m4);
      });
      inst.computeBoundingSphere();
      this.root.add(inst);
    });
  }

  placeFlora(q: Quality, rng: () => number) {
    // decorative bushes
    const bush = makeBush(false, 7).bush;
    const bi = new THREE.InstancedMesh(bush, new THREE.MeshLambertMaterial({ vertexColors: true }), q.bushes);
    const fl = new THREE.InstancedMesh(makeFlower(), new THREE.MeshLambertMaterial({ vertexColors: true }), q.flowers);
    fl.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(q.flowers * 3), 3);
    const tints = [0xffee55, 0xffffff, 0xff7aa8, 0xb48cff, 0xff8a3c, 0x7ac8ff].map((c) => new THREE.Color(c));
    const m = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler();
    let nb = 0, nf = 0, att = 0;
    while ((nb < q.bushes || nf < q.flowers) && att < 60000) {
      att++;
      const x = (rng() * 2 - 1) * 298, z = (rng() * 2 - 1) * 298;
      const h = heightAt(x, z);
      if (h < 1.4 || h > 24) continue;
      if (roadAmount(x, z) > 0.2 || trailAmount(x, z) > 0.4 || this.insideSurface(x, z, 1.5)) continue;
      if (Math.abs(heightAt(x + 1.5, z) - h) > 0.9) continue;
      if (this.blocked(x, z, 0.6)) continue;
      e.set(0, rng() * 6, 0);
      qt.setFromEuler(e);
      if (nb < q.bushes && rng() < 0.5) {
        const s = 0.8 + rng() * 1.1;
        m.compose(new THREE.Vector3(x, h - 0.05, z), qt, new THREE.Vector3(s, s, s));
        bi.setMatrixAt(nb++, m);
      } else if (nf < q.flowers) {
        const cl = noise.noise(x * 0.04 + 40, z * 0.04) > 0.1;
        if (!cl && rng() < 0.7) continue;
        const s = 0.9 + rng() * 0.8;
        m.compose(new THREE.Vector3(x, h - 0.02, z), qt, new THREE.Vector3(s, s, s));
        fl.setMatrixAt(nf, m);
        fl.setColorAt(nf, tints[Math.floor((noise.noise(x * 0.03, z * 0.03) * 3 + 3 + rng()) % 6)]);
        nf++;
      }
    }
    bi.count = nb; fl.count = nf;
    bi.instanceMatrix.needsUpdate = true; fl.instanceMatrix.needsUpdate = true;
    if (fl.instanceColor) fl.instanceColor.needsUpdate = true;
    bi.castShadow = q.shadows;
    bi.computeBoundingSphere(); fl.computeBoundingSphere();
    this.root.add(bi, fl);
    // berry bushes
    const bg = makeBush(true, 21);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const berryMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a1040 });
    let placed = 0, tries = 0;
    while (placed < 70 && tries < 6000) {
      tries++;
      const x = (rng() * 2 - 1) * 280, z = (rng() * 2 - 1) * 280;
      const h = heightAt(x, z);
      if (h < 1.5 || h > 18 || roadAmount(x, z) > 0.1 || this.blocked(x, z, 1) || this.insideSurface(x, z, 2)) continue;
      const g = new THREE.Group();
      g.position.set(x, h - 0.05, z);
      g.rotation.y = rng() * 6;
      g.add(new THREE.Mesh(bg.bush, mat));
      const bm = new THREE.Mesh(bg.berries!, berryMat);
      g.add(bm);
      this.root.add(g);
      const b: Bush = { group: g, berries: bm, has: true, regrowAt: 0, hit: null as any };
      b.hit = this.addHit('bush', x, h + 0.5, z, 0.9, 0, b);
      this.bushes.push(b);
      placed++;
    }
  }

  placePickups(rng: () => number) {
    const spawn = (id: string, n: number, x: number, z: number) => this.spawnPickup({ id, n }, x, z);
    let n = 0, tries = 0;
    while (n < 260 && tries < 20000) {
      tries++;
      const x = (rng() * 2 - 1) * 290, z = (rng() * 2 - 1) * 290;
      const h = heightAt(x, z);
      if (h < 0.6 || h > 28 || this.blocked(x, z, 0.5) || this.insideSurface(x, z, 0.5)) continue;
      const near = sites.some((s) => Math.hypot(s.x - x, s.z - z) < 70);
      const r = rng();
      if (n < 60 && !near && h < 12 && riverDist(x, z) > 25) {
        if (r < 0.6) spawn('wood', 1 + Math.floor(rng() * 2), x, z); else spawn('stone', 1 + Math.floor(rng() * 2), x, z);
      } else if (r < 0.3) spawn('wood', 1 + Math.floor(rng() * 2), x, z);
      else if (r < 0.55) spawn('stone', 1 + Math.floor(rng() * 2), x, z);
      else if (r < 0.85) spawn('fiber', 1 + Math.floor(rng() * 3), x, z);
      else if (near) spawn(rng() < 0.5 ? 'scrap_metal' : 'empty_bottle', 1, x, z);
      else spawn('apple', 1, x, z);
      n++;
    }
    // beginner kit next to spawn
    const s0 = sites[0];
    const kit: [string, number][] = [['wood', 3], ['stone', 3], ['fiber', 3], ['wood', 2], ['stone', 2], ['fiber', 2], ['scrap_metal', 2]];
    kit.forEach(([id, c], i) => {
      const a = (i / kit.length) * Math.PI * 2 + 0.4;
      spawn(id, c, s0.x + 6 + Math.cos(a) * (3 + (i % 2) * 2), s0.z + 6 + Math.sin(a) * (3 + (i % 2) * 2));
    });
  }

  /* ---------- per-frame world animation ---------- */
  update(dt: number, px: number, pz: number, onFellLand: (n: ResNode, dx: number, dz: number) => void) {
    this.time += dt;
    timeU.value = this.time;
    this.waterNormal.offset.x += dt * 0.012;
    this.waterNormal.offset.y += dt * 0.007;
    for (const n of this.nodes) {
      if (n.shake > 0 || n.grow < 1) {
        if (n.shake > 0) n.shake = Math.max(0, n.shake - dt);
        if (n.grow < 1 && n.alive) n.grow = Math.min(1, n.grow + dt / 6);
        this.updateNode(n);
      }
      if (!n.alive && n.regrowAt && this.time > n.regrowAt && Math.hypot(n.x - px, n.z - pz) > 8) {
        n.regrowAt = 0;
        this.regrow(n);
      }
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      const T = 1.7;
      const k = Math.min(1, f.t / T);
      let ang = (Math.PI / 2) * (k * k * (1.4 - 0.4 * k));
      if (k >= 1) ang = Math.PI / 2 - Math.sin((f.t - T) * 14) * Math.exp(-(f.t - T) * 5) * 0.07;
      f.g.quaternion.setFromAxisAngle(_axis.set(f.dz, 0, -f.dx), Math.min(ang, Math.PI / 2 + 0.02));
      if (k >= 1 && !f.landed) {
        f.landed = true;
        onFellLand(f.node, f.dx, f.dz);
      }
      if (f.landed) {
        f.done += dt;
        if (f.done > 2.2) {
          f.g.scale.setScalar(Math.max(0.01, 1 - (f.done - 2.2) * 1.6));
          if (f.done > 3.0) { this.root.remove(f.g); this.falling.splice(i, 1); }
        }
      }
    }
    for (const c of this.containers) {
      if (!c.lid) continue;
      c.open += (c.want - c.open) * Math.min(1, dt * 8);
      if (c.axis === 'x') c.lid.rotation.x = c.angle * c.open;
      else c.lid.rotation.y = c.angle * c.open;
      if (c.type === 'barrel') c.lid.rotation.z = 0.4 * c.open;
      if (!c.player && c.refillAt && this.time > c.refillAt) { c.items = this.rollLoot(c.type); c.refillAt = 0; }
    }
    for (const b of this.bushes) if (!b.has && this.time > b.regrowAt) { b.has = true; if (b.berries) b.berries.visible = true; }
    for (const p of this.pickups) {
      if (!p.active) continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d > 70) continue;
      p.t += dt;
      if (p.vy !== 0 || p.y > heightAt(p.x, p.z) + 0.01) {
        p.vy -= 18 * dt;
        p.y += p.vy * dt;
        const g = heightAt(p.x, p.z);
        if (p.y <= g) { p.y = g; p.vy = 0; }
        p.mesh.position.y = p.y;
        p.hit.y = p.y + 0.2;
      }
      p.mesh.rotation.y += dt * 0.8;
      if (p.auto && d < 4.2 && this.time - p.born > 0.7) {
        const dx = px - p.x, dz = pz - p.z;
        const sp = 8 * dt;
        p.x += (dx / (d + 1e-4)) * sp; p.z += (dz / (d + 1e-4)) * sp;
        p.y += ((heightAt(px, pz) + 1.0) - p.y) * Math.min(1, dt * 6);
        p.mesh.position.set(p.x, p.y, p.z);
        p.hit.x = p.x; p.hit.z = p.z;
        if (d < 1.0 && this.onCollect(p)) this.removePickup(p);
      }
    }
    if (this.pickups.length > 600) this.pickups = this.pickups.filter((p) => p.active);
  }
}

const _m4 = new THREE.Matrix4();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);
const _axis = new THREE.Vector3();
function hashi(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export { WATER_Y, GeoBuilder, pieceGeo };
