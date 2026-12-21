import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './util';
import type { ItemDef } from './items';

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);

export class GeoBuilder {
  parts: THREE.BufferGeometry[] = [];
  base: THREE.Matrix4 | null = null;
  constructor(public rng: () => number = Math.random, base?: THREE.Matrix4) {
    if (base) this.base = base;
  }
  mat(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz, 'YXZ');
    _q.setFromEuler(_e);
    _v.set(x, y, z);
    _s.set(sx, sy, sz);
    const m = new THREE.Matrix4().compose(_v, _q, _s);
    return this.base ? this.base.clone().multiply(m) : m;
  }
  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, m: THREE.Matrix4, jitter = 0.06, grad = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    const pos = g.getAttribute('position');
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const c = new THREE.Color(color).multiplyScalar(1 + (this.rng() - 0.5) * 2 * jitter);
    const col = new Float32Array(pos.count * 3);
    const span = Math.max(bb.max.y - bb.min.y, 1e-4);
    for (let i = 0; i < pos.count; i++) {
      const t = grad ? (pos.getY(i) - bb.min.y) / span : 1;
      const f = 1 - grad + grad * t;
      col[i * 3] = c.r * f; col[i * 3 + 1] = c.g * f; col[i * 3 + 2] = c.b * f;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.applyMatrix4(m);
    this.parts.push(g);
  }
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, jit = 0.06) {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++)
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v;
        uv.setXY(i, uv.getX(i) * dims[f][0] * 0.3, uv.getY(i) * dims[f][1] * 0.3);
      }
    this.add(g, color, this.mat(x, y, z, rx, ry, rz), jit);
    g.dispose();
  }
  cyl(rt: number, rb: number, h: number, seg: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, grad = 0) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1);
    this.add(g, color, this.mat(x, y, z, rx, ry, rz), 0.06, grad);
    g.dispose();
  }
  cone(r: number, h: number, seg: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, ry = 0, grad = 0, lumpy = 0) {
    const g = new THREE.ConeGeometry(r, h, seg, 1);
    if (lumpy) lump(g, lumpy);
    this.add(g, color, this.mat(x, y, z, 0, ry, 0), 0.07, grad);
    g.dispose();
  }
  blob(r: number, detail: number, color: THREE.ColorRepresentation, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, grad = 0, lumpy = 0.18, ry = 0) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    if (lumpy) lump(g, lumpy);
    this.add(g, color, this.mat(x, y, z, 0, ry, 0, sx, sy, sz), 0.08, grad);
    g.dispose();
  }
  tri(a: number[], b: number[], c: number[], color: THREE.ColorRepresentation) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...a, ...b, ...c]), 3));
    g.computeVertexNormals();
    this.add(g, color, this.mat(0, 0, 0), 0.05);
    g.dispose();
  }
  build() {
    const g = mergeGeometries(this.parts, false)!;
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }
}

function hash3(x: number, y: number, z: number) {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}
export function lump(g: THREE.BufferGeometry, amt: number) {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const f = 1 + (hash3(Math.round(x * 20), Math.round(y * 20), Math.round(z * 20)) - 0.5) * 2 * amt;
    p.setXYZ(i, x * f, y * f, z * f);
  }
  g.computeVertexNormals();
}

/* ---------- Shared wind uniform & materials ---------- */
export const timeU = { value: 0 };
export function windMaterial(opts: { amp: number; startY: number; vertexColors?: boolean; flat?: boolean; side?: THREE.Side; power?: number }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: opts.vertexColors ?? true, flatShading: opts.flat ?? false, side: opts.side ?? THREE.FrontSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = timeU;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = vec3(instanceMatrix[3]);
        #else
          vec3 ip = vec3(0.0);
        #endif
        float sw = pow(max(position.y - ${opts.startY.toFixed(2)}, 0.0), ${(opts.power ?? 1).toFixed(2)}) * ${opts.amp.toFixed(4)};
        transformed.x += sin(uTime * 1.5 + ip.x * 0.35 + ip.z * 0.21 + position.y * 0.6) * sw;
        transformed.z += cos(uTime * 1.2 + ip.z * 0.33 + ip.x * 0.17 + position.y * 0.5) * sw * 0.8;`,
      );
  };
  return m;
}

/* ---------- Trees ---------- */
export interface TreeVariant { geo: THREE.BufferGeometry; kind: 'oak' | 'pine' | 'birch'; h: number; r: number }
const OAK_GREENS = [0x3f7d2a, 0x4f9130, 0x2f6a28, 0x5fa338, 0x3a7a3c];
const BIRCH_GREENS = [0x7fb84a, 0x92c957, 0x6aa840];

function oak(seed: number): TreeVariant {
  const r = mulberry32(seed);
  const b = new GeoBuilder(r);
  const bark = 0x5b4330;
  const th = 3.4 + r() * 1.4;
  let ox = 0, oz = 0;
  const segs = 4;
  for (let i = 0; i < segs; i++) {
    const len = th / segs;
    const rb = 0.46 - i * 0.055, rt = 0.46 - (i + 1) * 0.055;
    b.cyl(rt, rb, len + 0.05, 8, bark, ox, i * len + len / 2, oz);
    ox += (r() - 0.5) * 0.18;
    oz += (r() - 0.5) * 0.18;
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r();
    b.cyl(0.08, 0.22, 0.9, 5, bark, Math.cos(a) * 0.38, 0.2, Math.sin(a) * 0.38, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
  }
  const nb = 4 + Math.floor(r() * 2);
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2 + r() * 0.8;
    const len = 1.5 + r() * 0.9;
    const tilt = 0.7 + r() * 0.4;
    const by = th * (0.62 + r() * 0.35);
    b.cyl(0.07, 0.15, len, 5, bark, ox + Math.cos(a) * len * 0.35, by + len * 0.3, oz + Math.sin(a) * len * 0.35, Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
  }
  const nl = 9 + Math.floor(r() * 3);
  for (let i = 0; i < nl; i++) {
    const a = r() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.9 + r() * 1.5;
    const rad = 1.15 + r() * 0.75;
    const y = th + 0.3 + r() * 2.4 + (i === 0 ? 1.0 : 0);
    b.blob(rad, 1, OAK_GREENS[Math.floor(r() * OAK_GREENS.length)], ox + Math.cos(a) * d, y, oz + Math.sin(a) * d, 1, 0.82, 1, 0.55, 0.16, r() * 3);
  }
  return { geo: b.build(), kind: 'oak', h: th + 4.2, r: 0.45 };
}

function pine(seed: number): TreeVariant {
  const r = mulberry32(seed);
  const b = new GeoBuilder(r);
  const h = 8 + r() * 3;
  b.cyl(0.1, 0.38, h * 0.8, 7, 0x4a3626, 0, h * 0.4, 0);
  const layers = 6 + Math.floor(r() * 2);
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const rad = 2.5 * (1 - t) + 0.55;
    const y = 1.6 + t * (h - 3.4);
    const col = [0x2b5a34, 0x24502f, 0x31633a][Math.floor(r() * 3)];
    b.cone(rad, 2.1 + (1 - t) * 0.6, 9, col, 0, y + 1, 0, r() * 3, 0.5, 0.1);
  }
  b.cone(0.35, 1.2, 6, 0x35703f, 0, h - 0.2, 0);
  return { geo: b.build(), kind: 'pine', h, r: 0.4 };
}

function birch(seed: number): TreeVariant {
  const r = mulberry32(seed);
  const b = new GeoBuilder(r);
  const h = 5 + r() * 1.5;
  b.cyl(0.13, 0.24, h, 7, 0xe3ded0, 0, h / 2, 0);
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2;
    b.box(0.12, 0.08 + r() * 0.1, 0.05, 0x2a2622, Math.cos(a) * 0.2, 0.5 + r() * (h - 1), Math.sin(a) * 0.2, -a + Math.PI / 2);
  }
  for (let i = 0; i < 3; i++) {
    const a = r() * Math.PI * 2;
    b.cyl(0.04, 0.08, 1.4, 5, 0xd8d3c4, Math.cos(a) * 0.5, h * 0.7 + i * 0.3, Math.sin(a) * 0.5, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
  }
  const nl = 8;
  for (let i = 0; i < nl; i++) {
    const a = r() * Math.PI * 2;
    const d = i === 0 ? 0 : 0.5 + r() * 1.1;
    b.blob(0.8 + r() * 0.55, 1, BIRCH_GREENS[Math.floor(r() * 3)], Math.cos(a) * d, h - 1.2 + r() * 2.2, Math.sin(a) * d, 1, 0.9, 1, 0.5, 0.16, r() * 3);
  }
  return { geo: b.build(), kind: 'birch', h: h + 1.5, r: 0.25 };
}

export function makeTreeVariants(): TreeVariant[] {
  return [oak(11), oak(23), oak(37), pine(5), pine(9), birch(3), birch(17)];
}

/* ---------- Rocks ---------- */
export function makeRock(seed: number, iron: boolean) {
  const r = mulberry32(seed);
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.getAttribute('position');
  const ox = r() * 10, oz = r() * 10;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + (hash3(Math.round(x * 6 + ox), Math.round(y * 6), Math.round(z * 6 + oz)) - 0.5) * 0.5 + Math.sin(x * 2.3 + ox) * 0.12 + Math.cos(z * 2.1 + oz) * 0.1;
    x *= n * (1 + r() * 0.0); y *= n * 0.78; z *= n;
    if (y < -0.45) y = -0.45;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const col = new Float32Array(p.count * 3);
  const base = new THREE.Color(iron ? 0x6f6a66 : 0x8b8a84);
  const moss = new THREE.Color(0x4f7a35);
  const ore = new THREE.Color(0xb4622a);
  const c = new THREE.Color();
  const nrm = g.getAttribute('normal');
  for (let t = 0; t < p.count; t += 3) {
    const cx = (p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, cy = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3, cz = (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3;
    const ny = nrm.getY(t);
    c.copy(base).multiplyScalar(0.85 + hash3(Math.round(cx * 9), Math.round(cy * 9), Math.round(cz * 9)) * 0.3);
    if (ny > 0.55) c.lerp(moss, Math.min(1, (ny - 0.5) * 1.1) * (0.35 + 0.4 * hash3(ox, cx * 3, cz * 3)));
    if (iron && hash3(Math.round(cx * 4 + 3), Math.round(cy * 4), Math.round(cz * 4)) > 0.68) c.copy(ore).multiplyScalar(0.8 + hash3(cx, cy, cz) * 0.5);
    for (let k = 0; k < 3; k++) {
      col[(t + k) * 3] = c.r; col[(t + k) * 3 + 1] = c.g; col[(t + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

/* ---------- Grass / flowers / bushes ---------- */
export function makeGrassTuft() {
  const r = mulberry32(99);
  const blades = 7;
  const pos: number[] = [], col: number[] = [], nor: number[] = [];
  const cb = new THREE.Color(0x2c5a1e), ct = new THREE.Color(0xa4d455);
  for (let i = 0; i < blades; i++) {
    const a = r() * Math.PI * 2;
    const ox = (r() - 0.5) * 0.45, oz = (r() - 0.5) * 0.45;
    const h = 0.45 + r() * 0.55;
    const w = 0.055 + r() * 0.03;
    const lean = 0.1 + r() * 0.25;
    const px = Math.cos(a + Math.PI / 2) * w, pz = Math.sin(a + Math.PI / 2) * w;
    const tx = ox + Math.cos(a) * lean, tz = oz + Math.sin(a) * lean;
    const mx = ox + Math.cos(a) * lean * 0.25, mz = oz + Math.sin(a) * lean * 0.25;
    // two segments: base quad + tip triangle
    const v = [
      [ox - px, 0, oz - pz, 0], [ox + px, 0, oz + pz, 0], [mx + px * 0.7, h * 0.5, mz + pz * 0.7, 0.45],
      [ox - px, 0, oz - pz, 0], [mx + px * 0.7, h * 0.5, mz + pz * 0.7, 0.45], [mx - px * 0.7, h * 0.5, mz - pz * 0.7, 0.45],
      [mx - px * 0.7, h * 0.5, mz - pz * 0.7, 0.45], [mx + px * 0.7, h * 0.5, mz + pz * 0.7, 0.45], [tx, h, tz, 1],
    ];
    for (const q of v) {
      pos.push(q[0], q[1], q[2]);
      const c = new THREE.Color().copy(cb).lerp(ct, q[3]);
      col.push(c.r, c.g, c.b);
      nor.push(0, 1, 0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export function makeFlower() {
  const b = new GeoBuilder(mulberry32(5));
  b.cyl(0.012, 0.015, 0.32, 4, 0x4a7a2a, 0, 0.16, 0);
  b.blob(0.06, 0, 0xffffff, 0, 0.34, 0, 1, 0.6, 1, 0, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.blob(0.045, 0, 0xffffff, Math.cos(a) * 0.065, 0.34, Math.sin(a) * 0.065, 1, 0.5, 1, 0, 0);
  }
  return b.build();
}

export function makeBush(berries: boolean, seed: number) {
  const r = mulberry32(seed);
  const b = new GeoBuilder(r);
  const greens = [0x3d7a2c, 0x4f8f35, 0x2f6a2a];
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.28, d = i === 0 ? 0 : 0.35 + r() * 0.35;
    b.blob(0.45 + r() * 0.25, 1, greens[Math.floor(r() * 3)], Math.cos(a) * d, 0.35 + r() * 0.25, Math.sin(a) * d, 1, 0.8, 1, 0.5, 0.2, r() * 3);
  }
  const bush = b.build();
  if (!berries) return { bush, berries: null };
  const bb = new GeoBuilder(r);
  for (let i = 0; i < 11; i++) {
    const a = r() * 6.28, d = 0.4 + r() * 0.55;
    bb.blob(0.055, 0, i % 3 ? 0x4b3bb8 : 0xa8264a, Math.cos(a) * d, 0.3 + r() * 0.5, Math.sin(a) * d, 1, 1, 1, 0, 0);
  }
  return { bush, berries: bb.build() };
}

export function makeStump() {
  const b = new GeoBuilder(mulberry32(3));
  b.cyl(0.4, 0.5, 0.6, 8, 0x5b4330, 0, 0.3, 0);
  b.cyl(0.38, 0.38, 0.04, 8, 0xc9a56b, 0, 0.61, 0);
  return b.build();
}

/* ---------- Containers ---------- */
export interface ContGeo { body: THREE.BufferGeometry; lid: THREE.BufferGeometry | null; pivot: THREE.Vector3; axis: 'x' | 'y'; angle: number; r: number }
const contCache: Record<string, ContGeo> = {};
export function containerGeo(type: string): ContGeo {
  if (contCache[type]) return contCache[type];
  const b = new GeoBuilder(mulberry32(type.length * 31 + 7));
  const l = new GeoBuilder(mulberry32(type.length * 17 + 3));
  let pivot = new THREE.Vector3(), axis: 'x' | 'y' = 'x', angle = -1.2, r = 0.8;
  let hasLid = true;
  switch (type) {
    case 'cabinet': {
      b.box(0.9, 1.7, 0.5, 0x7a5a3c, 0, 0.85, 0);
      b.box(0.86, 0.04, 0.46, 0x5e4630, 0, 0.9, 0.0);
      for (const y of [0.45, 1.0, 1.45]) b.box(0.8, 0.04, 0.4, 0x4f3a28, 0, y, -0.02);
      pivot.set(-0.45, 0.85, 0.26); axis = 'y'; angle = -1.9;
      l.box(0.88, 1.64, 0.05, 0x8a6a46, 0.44, 0, 0); l.box(0.06, 0.1, 0.06, 0xc0b080, 0.78, 0, 0.05);
      r = 1.0;
      break;
    }
    case 'wardrobe': {
      b.box(1.2, 2.1, 0.6, 0x5b4a3a, 0, 1.05, 0);
      b.box(0.04, 1.9, 0.02, 0x3a2e24, 0, 1.0, 0.31);
      pivot.set(-0.6, 1.05, 0.31); axis = 'y'; angle = -1.9;
      l.box(0.58, 2.0, 0.05, 0x6d5a46, 0.3, 0, 0); l.box(0.05, 0.12, 0.05, 0xc0b080, 0.52, 0, 0.05);
      r = 1.2;
      break;
    }
    case 'fridge': {
      b.box(0.8, 1.7, 0.7, 0xd5dad6, 0, 0.85, 0);
      pivot.set(-0.4, 0.85, 0.36); axis = 'y'; angle = -1.7;
      l.box(0.78, 1.64, 0.06, 0xe6eae6, 0.39, 0, 0); l.box(0.05, 0.5, 0.05, 0x777, 0.68, 0.2, 0.05);
      r = 1.0;
      break;
    }
    case 'crate': {
      b.box(0.9, 0.8, 0.9, 0x8a6a42, 0, 0.4, 0);
      for (const [x, z] of [[-0.43, -0.43], [0.43, -0.43], [-0.43, 0.43], [0.43, 0.43]]) b.box(0.08, 0.84, 0.08, 0x5e4630, x, 0.42, z);
      pivot.set(0, 0.8, -0.45);
      l.box(0.94, 0.06, 0.94, 0x9a7a52, 0, 0.03, 0.47);
      r = 0.9;
      break;
    }
    case 'toolbox': {
      b.box(0.7, 0.3, 0.32, 0xb03030, 0, 0.15, 0);
      b.box(0.6, 0.03, 0.25, 0x555, 0, 0.31, 0);
      pivot.set(0, 0.3, -0.16);
      l.box(0.72, 0.06, 0.34, 0xc04040, 0, 0.03, 0.17); l.box(0.3, 0.04, 0.05, 0x222, 0, 0.08, 0.17);
      r = 0.6;
      break;
    }
    case 'barrel': {
      b.cyl(0.38, 0.38, 0.95, 12, 0x3a6a8a, 0, 0.475, 0);
      for (const y of [0.2, 0.75]) b.cyl(0.395, 0.395, 0.05, 12, 0x2a4a60, 0, y, 0);
      pivot.set(0.2, 0.96, 0); axis = 'x'; angle = -0.5;
      l.cyl(0.33, 0.33, 0.04, 12, 0x2a4a60, -0.2, 0, 0);
      r = 0.8;
      break;
    }
    case 'shelf': {
      for (const x of [-0.8, 0.8]) b.box(0.06, 1.9, 0.5, 0x6c7078, x, 0.95, 0);
      for (const y of [0.1, 0.65, 1.2, 1.75]) b.box(1.66, 0.04, 0.5, 0x8d9199, 0, y, 0);
      b.box(0.5, 0.35, 0.4, 0x3d4044, -0.45, 0.3, 0); b.box(0.3, 0.2, 0.2, 0x2c6b3a, 0.1, 0.78, 0);
      b.box(0.4, 0.4, 0.4, 0x8a5a2a, 0.5, 0.88, 0); b.box(0.5, 0.25, 0.4, 0xa03030, -0.4, 1.35, 0);
      b.cyl(0.22, 0.22, 0.18, 12, 0x222, 0.4, 1.3, 0, Math.PI / 2);
      hasLid = false;
      r = 1.2;
      break;
    }
    default: {
      // player chest
      b.box(1.1, 0.6, 0.7, 0x8a6338, 0, 0.3, 0);
      for (const x of [-0.45, 0.45]) b.box(0.08, 0.62, 0.72, 0x4f3a28, x, 0.31, 0);
      b.box(0.1, 0.1, 0.04, 0xd0b060, 0, 0.55, 0.36);
      pivot.set(0, 0.6, -0.35);
      l.box(1.12, 0.14, 0.72, 0x9a7344, 0, 0.07, 0.36);
      for (const x of [-0.45, 0.45]) l.box(0.08, 0.16, 0.74, 0x4f3a28, x, 0.08, 0.36);
      r = 1.0;
    }
  }
  const body = b.build();
  const lid = hasLid ? l.build() : null;
  return (contCache[type] = { body, lid, pivot, axis, angle, r });
}

/* ---------- Walls (shared by houses and player pieces) ---------- */
export interface Opening { x: number; w: number; y0: number; y1: number; door?: boolean }
export interface LBox { x: number; z: number; hx: number; hz: number; ry: number }
export function buildWall(
  b: GeoBuilder,
  o: { len: number; h: number; th?: number; cx: number; cz: number; rot: number; y: number; color: number; openings?: Opening[]; decay?: number; trim?: number; collide?: boolean },
): LBox[] {
  const th = o.th ?? 0.25;
  const ops = [...(o.openings ?? [])].sort((a, c) => a.x - c.x);
  const cos = Math.cos(o.rot), sin = Math.sin(o.rot);
  const boxes: LBox[] = [];
  const decay = o.decay ?? 0;
  const rng = b.rng;
  const piece = (u0: number, u1: number, y0: number, y1: number, full: boolean) => {
    const w = u1 - u0;
    if (w < 0.04 || y1 - y0 < 0.04) return;
    let top = y1;
    if (decay > 0 && y1 >= o.h - 0.01 && rng() < decay) top = y0 + (y1 - y0) * (0.25 + rng() * 0.55);
    if (decay > 0 && rng() < decay * 0.25) return;
    const u = (u0 + u1) / 2;
    const px = o.cx + u * cos, pz = o.cz - u * sin;
    b.box(w, top - y0, th, o.color, px, o.y + y0 + (top - y0) / 2, pz, o.rot);
    if (full && o.collide !== false) {
      const sw = Math.abs(cos), sc = Math.abs(sin);
      boxes.push({ x: px, z: pz, hx: (w / 2) * sw + (th / 2) * sc, hz: (w / 2) * sc + (th / 2) * sw, ry: 0 });
    }
  };
  let cur = -o.len / 2;
  for (const op of ops) {
    const a = op.x - op.w / 2, c = op.x + op.w / 2;
    piece(cur, a, 0, o.h, true);
    if (op.y0 > 0.01) piece(a, c, 0, op.y0, !op.door);
    if (op.y1 < o.h - 0.01) piece(a, c, op.y1, o.h, !op.door);
    if (!op.door && o.collide !== false) {
      const sw = Math.abs(cos), sc = Math.abs(sin);
      const u = op.x, px = o.cx + u * cos, pz = o.cz - u * sin;
      boxes.push({ x: px, z: pz, hx: (op.w / 2) * sw + (th / 2) * sc, hz: (op.w / 2) * sc + (th / 2) * sw, ry: 0 });
    }
    // frame
    const fc = o.trim ?? 0x4a3a2a;
    const put = (u: number, y: number, w: number, h: number) =>
      b.box(w, h, th + 0.08, fc, o.cx + u * cos, o.y + y, o.cz - u * sin, o.rot, 0, 0, 0.03);
    put(a, (op.y0 + op.y1) / 2, 0.1, op.y1 - op.y0);
    put(c, (op.y0 + op.y1) / 2, 0.1, op.y1 - op.y0);
    put(op.x, op.y1, op.w + 0.1, 0.1);
    if (!op.door) put(op.x, op.y0, op.w + 0.1, 0.08);
    cur = c;
  }
  piece(cur, o.len / 2, 0, o.h, true);
  return boxes;
}

/* ---------- Player build pieces ---------- */
export const CELL = 4;
export const WALL_H = 3;
const pieceCache: Record<string, THREE.BufferGeometry> = {};
export function pieceGeo(type: string): { geo: THREE.BufferGeometry; boxes: LBox[] } {
  const b = new GeoBuilder(mulberry32(type.length * 13 + 1));
  let boxes: LBox[] = [];
  const wood = 0xa8814f;
  switch (type) {
    case 'foundation':
      b.box(CELL, 3.2, CELL, 0x8a897f, 0, -1.6, 0);
      b.box(CELL - 0.1, 0.1, CELL - 0.1, 0xa8814f, 0, 0.0, 0);
      for (let i = -1; i <= 1; i++) b.box(CELL - 0.1, 0.02, 0.04, 0x6a5030, 0, 0.055, i * 1.2);
      break;
    case 'wall':
      boxes = buildWall(b, { len: CELL, h: WALL_H, cx: 0, cz: 0, rot: 0, y: 0, color: wood });
      b.box(0.22, WALL_H, 0.34, 0x6f5232, -CELL / 2 + 0.1, WALL_H / 2, 0);
      b.box(0.22, WALL_H, 0.34, 0x6f5232, CELL / 2 - 0.1, WALL_H / 2, 0);
      b.box(CELL, 0.16, 0.34, 0x6f5232, 0, WALL_H - 0.08, 0);
      break;
    case 'doorway':
      boxes = buildWall(b, { len: CELL, h: WALL_H, cx: 0, cz: 0, rot: 0, y: 0, color: wood, openings: [{ x: 0, w: 1.5, y0: 0, y1: 2.3, door: true }] });
      b.box(0.22, WALL_H, 0.34, 0x6f5232, -CELL / 2 + 0.1, WALL_H / 2, 0);
      b.box(0.22, WALL_H, 0.34, 0x6f5232, CELL / 2 - 0.1, WALL_H / 2, 0);
      b.box(CELL, 0.16, 0.34, 0x6f5232, 0, WALL_H - 0.08, 0);
      break;
    case 'window':
      boxes = buildWall(b, { len: CELL, h: WALL_H, cx: 0, cz: 0, rot: 0, y: 0, color: wood, openings: [{ x: 0, w: 1.5, y0: 0.9, y1: 2.1 }] });
      b.box(0.22, WALL_H, 0.34, 0x6f5232, -CELL / 2 + 0.1, WALL_H / 2, 0);
      b.box(0.22, WALL_H, 0.34, 0x6f5232, CELL / 2 - 0.1, WALL_H / 2, 0);
      b.box(CELL, 0.16, 0.34, 0x6f5232, 0, WALL_H - 0.08, 0);
      break;
    case 'roof': {
      b.cone(3.25, 1.7, 4, 0x6b4a32, 0, 0.85, 0, Math.PI / 4, 0, 0);
      b.cone(3.3, 0.2, 4, 0x4f3724, 0, 0.1, 0, Math.PI / 4);
      break;
    }
    case 'campfire': {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.blob(0.14, 0, 0x8a8a84, Math.cos(a) * 0.5, 0.1, Math.sin(a) * 0.5, 1, 0.8, 1, 0, 0.2);
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI;
        b.cyl(0.07, 0.07, 0.8, 6, 0x4a3320, 0, 0.14, 0, 0, a, Math.PI / 2.3);
      }
      b.cyl(0.4, 0.4, 0.04, 10, 0x2a2420, 0, 0.03, 0);
      break;
    }
    case 'workbench': {
      b.box(1.9, 0.12, 0.85, 0x9a7a4e, 0, 0.95, 0);
      for (const x of [-0.8, 0.8]) for (const z of [-0.32, 0.32]) b.box(0.1, 0.9, 0.1, 0x5e4630, x, 0.45, z);
      b.box(1.7, 0.06, 0.7, 0x6f5232, 0, 0.3, 0);
      b.box(0.25, 0.18, 0.2, 0x777b82, 0.7, 1.1, 0);
      b.box(0.5, 0.04, 0.12, 0xb0b4bc, -0.4, 1.03, 0.1, 0.3);
      b.box(0.3, 0.08, 0.1, 0x8a5a2a, -0.5, 1.05, -0.15, -0.4);
      break;
    }
  }
  const key = type;
  if (!pieceCache[key]) pieceCache[key] = b.build();
  else b.build().dispose();
  return { geo: pieceCache[key], boxes };
}

/* ---------- Held tool models ---------- */
const lam = (c: number | string) => new THREE.MeshLambertMaterial({ color: c });
const M = (g: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
};
const BG = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const CG = (rt: number, rb: number, h: number, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s);

export function buildHeld(def: ItemDef | null): THREE.Group {
  const g = new THREE.Group();
  const wood = lam(0x8a5a30);
  if (!def) return g;
  const stone = lam(def.color);
  if (def.tool?.type === 'axe') {
    g.add(M(CG(0.022, 0.028, 0.75), wood, 0, 0.2, 0));
    g.add(M(BG(0.07, 0.17, 0.2), stone, 0, 0.5, 0.08));
    g.add(M(BG(0.03, 0.2, 0.05), lam(0xdddddd), 0, 0.5, 0.2));
    g.add(M(BG(0.08, 0.05, 0.06), lam(0x6a5a40), 0, 0.5, -0.02));
  } else if (def.tool?.type === 'pickaxe') {
    g.add(M(CG(0.022, 0.028, 0.75), wood, 0, 0.2, 0));
    g.add(M(BG(0.05, 0.05, 0.5), stone, 0, 0.55, 0));
    g.add(M(new THREE.ConeGeometry(0.03, 0.12, 6), stone, 0, 0.55, 0.3, Math.PI / 2));
    g.add(M(new THREE.ConeGeometry(0.03, 0.12, 6), stone, 0, 0.55, -0.3, -Math.PI / 2));
  } else if (def.tool?.type === 'hammer') {
    g.add(M(CG(0.022, 0.028, 0.6), wood, 0, 0.15, 0));
    g.add(M(BG(0.12, 0.13, 0.24), lam(0x666a70), 0, 0.46, 0));
    g.add(M(BG(0.06, 0.05, 0.1), lam(0x666a70), 0, 0.46, 0.17));
  } else if (def.tool?.type === 'wrench') {
    g.add(M(BG(0.04, 0.5, 0.025), lam(0xaab0b8), 0, 0.2, 0));
    g.add(M(new THREE.TorusGeometry(0.06, 0.02, 6, 10), lam(0xaab0b8), 0, 0.5, 0));
  } else if (def.id === 'torch') {
    g.add(M(CG(0.03, 0.025, 0.6), wood, 0, 0.15, 0));
    g.add(M(CG(0.05, 0.035, 0.1), lam(0x222), 0, 0.46, 0));
    const f = M(new THREE.ConeGeometry(0.06, 0.22, 7), new THREE.MeshBasicMaterial({ color: 0xffa030 }), 0, 0.6, 0);
    f.name = 'flame';
    g.add(f);
  } else if (def.id === 'flashlight') {
    g.add(M(CG(0.035, 0.03, 0.3), lam(0x333a44), 0, 0.12, 0));
    g.add(M(CG(0.05, 0.035, 0.07), lam(0x222), 0, 0.3, 0));
    g.add(M(CG(0.04, 0.04, 0.01), new THREE.MeshBasicMaterial({ color: 0xffffcc }), 0, 0.34, 0));
  } else {
    const c = lam(def.color);
    switch (def.shape) {
      case 'log': g.add(M(CG(0.06, 0.06, 0.4), lam(0x7a5230), 0, 0.15, 0, 0, 0, Math.PI / 2.4)); break;
      case 'rock': g.add(M(new THREE.IcosahedronGeometry(0.1, 0), c, 0, 0.12, 0)); break;
      case 'bottle': g.add(M(CG(0.04, 0.04, 0.2), c, 0, 0.12, 0)); g.add(M(CG(0.015, 0.025, 0.06), c, 0, 0.25, 0)); break;
      case 'can': g.add(M(CG(0.05, 0.05, 0.14), c, 0, 0.12, 0)); break;
      case 'ball': g.add(M(new THREE.SphereGeometry(0.07, 10, 8), c, 0, 0.12, 0)); break;
      case 'tuft': g.add(M(new THREE.ConeGeometry(0.1, 0.25, 6), c, 0, 0.15, 0)); break;
      default: g.add(M(BG(0.16, 0.1, 0.2), c, 0, 0.12, 0));
    }
  }
  return g;
}

export function makeDropMesh(def: ItemDef): THREE.Object3D {
  const c = lam(def.color);
  switch (def.shape) {
    case 'log': return M(CG(0.1, 0.1, 0.8, 8), lam(0x7a5230), 0, 0.12, 0, 0, 0, Math.PI / 2);
    case 'rock': return M(new THREE.IcosahedronGeometry(0.2, 0), c, 0, 0.12, 0);
    case 'bottle': return M(CG(0.07, 0.07, 0.28), c, 0, 0.14, 0);
    case 'can': return M(CG(0.09, 0.09, 0.22), c, 0, 0.11, 0);
    case 'ball': return M(new THREE.SphereGeometry(0.12, 8, 6), c, 0, 0.12, 0);
    case 'tuft': return M(new THREE.ConeGeometry(0.16, 0.3, 6), c, 0, 0.15, 0);
    default: return M(BG(0.3, 0.18, 0.3), c, 0, 0.1, 0);
  }
}
