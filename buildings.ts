import * as THREE from 'three';
import { GeoBuilder, buildWall, type LBox, type Opening } from './models';
import { mulberry32 } from './util';

export type BKind = 'cottage' | 'farmhouse' | 'garage' | 'ruin' | 'shed';
export interface WBox { x: number; z: number; hx: number; hz: number; ry: number }
export interface BuildingOut {
  geo: THREE.BufferGeometry;
  boxes: WBox[];
  surf: { x: number; z: number; hx: number; hz: number; ry: number; y: number };
  containers: { type: string; x: number; y: number; z: number; ry: number }[];
  carSpot?: { x: number; z: number; ry: number };
  bench?: { x: number; z: number; ry: number };
  radius: number;
  W: number;
  D: number;
}

const WALLS = [0xcfc3a8, 0x9aa896, 0xa0644f, 0x9b7e58, 0xb5b3aa, 0x8fa5b0, 0xc9b27a];
const ROOFS = [0x6b3f33, 0x4b5560, 0x5a4a38, 0x6a2f2a, 0x3f4a3a];
const LEAF = [0x3f7d2a, 0x4f9130, 0x2f6a28, 0x5fa338];

function leafStrip(b: GeoBuilder, x: number, z: number, nx: number, nz: number, top: number, len: number) {
  const r = b.rng;
  const n = Math.floor(len / 0.32);
  for (let i = 0; i < n; i++) {
    const y = top - i * 0.32 - r() * 0.1;
    if (y < 0.25) break;
    const jx = (r() - 0.5) * 0.35;
    b.blob(0.2 + r() * 0.12, 0, LEAF[Math.floor(r() * 4)], x + nx * 0.2 + (nz ? jx : 0), y, z + nz * 0.2 + (nx ? jx : 0), nx ? 0.35 : 1, 1, nz ? 0.35 : 1, 0, 0.25);
  }
}

function overgrow(b: GeoBuilder, W: number, D: number, WH: number, amount: number) {
  const r = b.rng;
  const nv = Math.floor((6 + r() * 6) * amount);
  for (let i = 0; i < nv; i++) {
    const face = Math.floor(r() * 4);
    const top = 0.4 + WH * (0.5 + r() * 0.5);
    const len = 0.8 + r() * 2.4;
    if (face === 0) leafStrip(b, (r() - 0.5) * (W - 0.6), D / 2, 0, 1, top, len);
    else if (face === 1) leafStrip(b, (r() - 0.5) * (W - 0.6), -D / 2, 0, -1, top, len);
    else if (face === 2) leafStrip(b, -W / 2, (r() - 0.5) * (D - 0.6), -1, 0, top, len);
    else leafStrip(b, W / 2, (r() - 0.5) * (D - 0.6), 1, 0, top, len);
  }
  // ground bushes around the house
  const nb = Math.floor(8 * amount) + 2;
  for (let i = 0; i < nb; i++) {
    const a = r() * Math.PI * 2;
    const rx = W / 2 + 0.6 + r() * 1.2, rz = D / 2 + 0.6 + r() * 1.2;
    b.blob(0.5 + r() * 0.5, 1, LEAF[Math.floor(r() * 4)], Math.cos(a) * rx, 0.25, Math.sin(a) * rz, 1, 0.75, 1, 0.4, 0.22, r() * 3);
  }
  // moss at base
  for (let i = 0; i < 5; i++) {
    const w = 1 + r() * 2.2;
    b.box(w, 0.35 + r() * 0.3, 0.06, 0x4c7a34, (r() - 0.5) * W, 0.4, D / 2 + 0.14, 0, 0, 0, 0.1);
    b.box(w, 0.35 + r() * 0.3, 0.06, 0x4c7a34, (r() - 0.5) * W, 0.4, -D / 2 - 0.14, 0, 0, 0, 0.1);
  }
}

function gableRoof(b: GeoBuilder, W: number, D: number, y0: number, color: number, decay: number, wallColor: number) {
  const r = b.rng;
  const rise = D * 0.3;
  const ov = 0.45;
  const run = D / 2 + ov;
  const theta = Math.atan((rise + 0.15) / run);
  const Ls = Math.hypot(run, rise + 0.15);
  const n = Math.ceil((W + 0.9) / 1.25);
  const pw = (W + 0.9) / n;
  for (const s of [1, -1]) {
    for (let k = 0; k < n; k++) {
      const x = -(W + 0.9) / 2 + pw * (k + 0.5);
      if (decay > 0 && r() < decay) continue;
      b.box(pw - 0.03, 0.12, Ls, color, x, y0 + (rise - 0.15) / 2 + 0.0, (s * run) / 2, 0, s * theta, 0, 0.1);
    }
    // rafters
    for (let k = 0; k <= 4; k++) {
      const x = -W / 2 + (W * k) / 4;
      b.box(0.12, 0.16, Ls, 0x4a3a2a, x, y0 + (rise - 0.15) / 2 - 0.1, (s * run) / 2, 0, s * theta, 0);
    }
  }
  b.box(W + 1, 0.16, 0.2, 0x3e3024, 0, y0 + rise, 0);
  for (const s of [1, -1]) b.tri([s * W / 2, y0, D / 2 - 0.1], [s * W / 2, y0, -D / 2 + 0.1], [s * W / 2, y0 + rise - 0.05, 0], wallColor);
  // moss clumps & small plants on the roof
  const nm = 3 + Math.floor(r() * 4);
  for (let i = 0; i < nm; i++) {
    const s = r() < 0.5 ? 1 : -1;
    const t = 0.2 + r() * 0.65;
    b.blob(0.35 + r() * 0.35, 1, LEAF[Math.floor(r() * 4)], (r() - 0.5) * W, y0 + rise * (1 - t) + 0.15, s * (run * t), 1, 0.5, 1, 0.3, 0.25);
  }
}

function bed(b: GeoBuilder, x: number, z: number, ry: number) {
  b.box(1.0, 0.3, 2.0, 0x6b4a30, x, 0.35, z, ry);
  b.box(0.92, 0.16, 1.9, 0xbfb6a0, x, 0.55, z, ry);
  const s = Math.sin(ry), c = Math.cos(ry);
  b.box(0.7, 0.12, 0.35, 0xd8d2c0, x - s * 0.7, 0.68, z - c * 0.7, ry);
}
function table(b: GeoBuilder, x: number, z: number, w = 1.3, d = 0.85) {
  b.box(w, 0.07, d, 0x8a6a46, x, 0.8, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.07, 0.75, 0.07, 0x5e4630, x + sx * (w / 2 - 0.08), 0.43, z + sz * (d / 2 - 0.08));
  for (const sx of [-1, 1]) {
    b.box(0.42, 0.05, 0.42, 0x7a5a3c, x + sx * 0.45, 0.5, z + d / 2 + 0.4);
    b.box(0.42, 0.45, 0.05, 0x7a5a3c, x + sx * 0.45, 0.75, z + d / 2 + 0.6);
  }
}

export function buildBuilding(kind: BKind, wx: number, wy: number, wz: number, ry: number, seed: number): BuildingOut {
  const rng = mulberry32(seed);
  const base = new THREE.Matrix4().compose(new THREE.Vector3(wx, wy, wz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
  const b = new GeoBuilder(rng, base);
  const cs = Math.cos(ry), sn = Math.sin(ry);
  const W2 = (lx: number, lz: number) => ({ x: wx + lx * cs + lz * sn, z: wz - lx * sn + lz * cs });
  const out: BuildingOut = { geo: null as unknown as THREE.BufferGeometry, boxes: [], surf: { x: wx, z: wz, hx: 0, hz: 0, ry, y: wy + 0.2 }, containers: [], radius: 8, W: 0, D: 0 };
  const addBoxes = (bx: LBox[]) =>
    bx.forEach((q) => {
      const p = W2(q.x, q.z);
      out.boxes.push({ x: p.x, z: p.z, hx: q.hx, hz: q.hz, ry });
    });
  const cont = (type: string, lx: number, lz: number, lry: number, elev = 0) => {
    const p = W2(lx, lz);
    out.containers.push({ type, x: p.x, y: wy + 0.2 + elev, z: p.z, ry: ry + lry });
  };
  const wallColor = WALLS[Math.floor(rng() * WALLS.length)];
  const roofColor = ROOFS[Math.floor(rng() * ROOFS.length)];

  let W = 7, D = 6, WH = 2.8;
  let decay = 0.06;
  let front: Opening[] = [], back: Opening[] = [], side: Opening[] = [];
  let roof = true;
  switch (kind) {
    case 'cottage':
      front = [{ x: -1.6, w: 1.3, y0: 0, y1: 2.2, door: true }, { x: 1.6, w: 1.4, y0: 0.9, y1: 2.0 }];
      back = [{ x: 0, w: 1.4, y0: 0.9, y1: 2.0 }];
      side = [{ x: 0, w: 1.4, y0: 0.9, y1: 2.0 }];
      break;
    case 'farmhouse':
      W = 11; D = 8; WH = 3;
      front = [{ x: -3.5, w: 1.4, y0: 0, y1: 2.3, door: true }, { x: 0, w: 1.5, y0: 0.9, y1: 2.1 }, { x: 3.2, w: 1.5, y0: 0.9, y1: 2.1 }, { x: 4.5, w: 0.01, y0: 5, y1: 5 }].slice(0, 3);
      back = [{ x: -3, w: 1.5, y0: 0.9, y1: 2.1 }, { x: 3, w: 1.5, y0: 0.9, y1: 2.1 }];
      side = [{ x: 0, w: 1.5, y0: 0.9, y1: 2.1 }];
      break;
    case 'garage':
      W = 10; D = 8; WH = 3.3;
      front = [{ x: -2.2, w: 4.2, y0: 0, y1: 2.8, door: true }, { x: 3.6, w: 1.2, y0: 0, y1: 2.2, door: true }];
      back = [{ x: 1, w: 1.5, y0: 1.2, y1: 2.3 }];
      side = [{ x: 0, w: 1.5, y0: 1.2, y1: 2.3 }];
      decay = 0.1;
      break;
    case 'ruin':
      decay = 0.7;
      front = [{ x: -1.2, w: 1.4, y0: 0, y1: 2.2, door: true }, { x: 1.8, w: 1.4, y0: 0.9, y1: 2.0 }];
      back = [{ x: 0, w: 1.6, y0: 0.9, y1: 2.0 }];
      side = [{ x: 0, w: 1.6, y0: 0.9, y1: 2.0 }];
      break;
    case 'shed':
      W = 4; D = 3.6; WH = 2.4;
      front = [{ x: 0, w: 1.2, y0: 0, y1: 2.0, door: true }];
      back = []; side = [{ x: 0, w: 0.9, y0: 1.0, y1: 1.8 }];
      break;
  }
  out.W = W; out.D = D;
  out.radius = Math.hypot(W, D) / 2 + 2.5;
  out.surf.hx = (W + 0.5) / 2; out.surf.hz = (D + 0.5) / 2;

  // foundation + floor
  b.box(W + 0.5, 0.6, D + 0.5, 0x8a877d, 0, -0.1, 0);
  b.box(W - 0.2, 0.03, D - 0.2, kind === 'garage' ? 0x7d7f7c : 0x8a6a46, 0, 0.215, 0);
  const wy0 = 0.2;
  const wc = (len: number, cx: number, cz: number, rot: number, ops: Opening[]) =>
    addBoxes(buildWall(b, { len, h: WH, cx, cz, rot, y: wy0, color: wallColor, openings: ops, decay: decay * 0.9 }));
  wc(W + 0.25, 0, D / 2, 0, front);
  wc(W + 0.25, 0, -D / 2, 0, back);
  wc(D - 0.25, -W / 2, 0, Math.PI / 2, side);
  wc(D - 0.25, W / 2, 0, Math.PI / 2, side);
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.3, WH, 0.3, 0x5e4a36, sx * W / 2, wy0 + WH / 2, sz * D / 2);

  if (kind === 'farmhouse') {
    addBoxes(buildWall(b, { len: D - 0.25, h: WH, cx: 1.5, cz: 0, rot: Math.PI / 2, y: wy0, color: wallColor, openings: [{ x: 0, w: 1.3, y0: 0, y1: 2.2, door: true }], decay: 0.05 }));
    b.box(0.9, 4.2, 0.9, 0x8d6a5a, -W / 2 + 1.5, wy0 + WH + 0.5, -D / 2 + 1.6);
    cont('fridge', 4.6, -D / 2 + 0.55, 0);
    cont('cabinet', 2.7, -D / 2 + 0.4, 0);
    cont('wardrobe', -W / 2 + 0.5, -1.2, Math.PI / 2);
    cont('crate', -3.5, -D / 2 + 0.6, 0.3);
    bed(b, -3.8, 1.2, 0);
    table(b, 4.3, 1.0, 1.5, 0.9);
  } else if (kind === 'cottage') {
    cont('cabinet', 2.5, -D / 2 + 0.4, 0);
    cont('crate', -0.4, -D / 2 + 0.55, 0.4);
    if (rng() < 0.5) cont('wardrobe', -W / 2 + 0.45, 1.0, Math.PI / 2);
    bed(b, -2.4, -1.7, 0);
    table(b, 1.6, 0.3);
    b.box(0.8, 3.6, 0.8, 0x8d6a5a, W / 2 - 1.2, wy0 + WH + 0.9, -D / 2 + 1.1);
  } else if (kind === 'garage') {
    cont('shelf', -3.1, -D / 2 + 0.35, 0);
    cont('shelf', -0.9, -D / 2 + 0.35, 0);
    b.box(1.6, 0.9, 0.7, 0x6a6e75, 2.6, 0.65, -D / 2 + 0.5);
    cont('toolbox', 2.6, -D / 2 + 0.5, 0, 1.1);
    cont('barrel', 4.1, -1.6, 0);
    cont('barrel', 4.3, -0.5, 0);
    cont('crate', 4.0, 2.3, 0.6);
    const bp = W2(-W / 2 + 0.7, 0.5);
    out.bench = { x: bp.x, z: bp.z, ry: ry + Math.PI / 2 };
    const cp = W2(-2.2, 0.3);
    out.carSpot = { x: cp.x, z: cp.z, ry };
  } else if (kind === 'ruin') {
    cont('crate', 1.3, -1.8, 0.2);
    cont('barrel', -2.4, -1.7, 0);
    if (rng() < 0.5) cont('toolbox', 2.5, 1.5, 1, 0);
  } else {
    cont('crate', 1.1, -1.0, 0.5);
    cont('toolbox', -1.2, -1.1, 0.2);
  }

  if (roof) {
    const rd = kind === 'ruin' ? 0.82 : kind === 'garage' ? 0.1 : 0.12;
    gableRoof(b, W, D, wy0 + WH, roofColor, rd, wallColor);
  }
  // door hanging ajar on the first front door
  const door = front.find((o) => o.door);
  if (door && rng() < 0.6) b.box(0.08, 2.05, door.w * 0.8, 0x6a4a30, door.x - door.w / 2 + 0.3, wy0 + 1.02, D / 2 + 0.3, -0.5, 0, 0.04);
  overgrow(b, W, D, WH, kind === 'ruin' ? 1.3 : 0.9);
  out.geo = b.build();
  return out;
}

/* ---------- Tall overgrown ruined office towers ---------- */
export function towerTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#9a9a92';
  g.fillRect(0, 0, 64, 64);
  const rng = mulberry32(8);
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(${rng() < 0.5 ? '40,40,35' : '200,200,190'},${rng() * 0.1})`;
    g.fillRect(rng() * 64, rng() * 64, 2, 2);
  }
  g.fillStyle = '#5a6a60';
  g.fillRect(6, 10, 52, 30);
  g.fillStyle = '#2c3a40';
  g.fillRect(9, 13, 46, 24);
  g.fillStyle = '#7a8a90';
  g.fillRect(9, 13, 22, 10);
  g.fillStyle = '#6a6a62';
  g.fillRect(31, 10, 2, 30);
  g.fillStyle = '#4b4a44';
  g.fillRect(0, 46, 64, 3);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildTower(wx: number, wy: number, wz: number, ry: number, w: number, d: number, h: number, seed: number) {
  const rng = mulberry32(seed);
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) * (dims[f][0] / 4), uv.getY(i) * (dims[f][1] / 3.6));
    }
  g.translate(0, h / 2, 0);
  const base = new THREE.Matrix4().compose(new THREE.Vector3(wx, wy - 0.5, wz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(base);
  const b = new GeoBuilder(rng, base);
  // jagged broken top
  for (let i = 0; i < 6; i++) {
    const bw = 2 + rng() * 3, bd = 2 + rng() * 3;
    b.box(bw, 1 + rng() * 3, bd, 0x8f8f86, (rng() - 0.5) * (w - bw), h + 0.5, (rng() - 0.5) * (d - bd));
  }
  for (let i = 0; i < 10; i++) b.cyl(0.03, 0.03, 1.5 + rng() * 2, 4, 0x6b3a22, (rng() - 0.5) * w, h + 2, (rng() - 0.5) * d, (rng() - 0.5) * 0.4, 0, (rng() - 0.5) * 0.4);
  // trees/bushes crowning the top
  for (let i = 0; i < 9; i++) b.blob(1 + rng() * 1.6, 1, LEAF[Math.floor(rng() * 4)], (rng() - 0.5) * w * 0.9, h + 1.5 + rng() * 1.5, (rng() - 0.5) * d * 0.9, 1, 0.7, 1, 0.4, 0.25);
  // hanging vines on faces
  for (let i = 0; i < 26; i++) {
    const face = Math.floor(rng() * 4);
    const top = h * (0.35 + rng() * 0.65);
    const len = 4 + rng() * h * 0.5;
    const u = rng() - 0.5;
    if (face === 0) leafStrip(b, u * (w - 1), d / 2, 0, 1, top, len);
    else if (face === 1) leafStrip(b, u * (w - 1), -d / 2, 0, -1, top, len);
    else if (face === 2) leafStrip(b, -w / 2, u * (d - 1), -1, 0, top, len);
    else leafStrip(b, w / 2, u * (d - 1), 1, 0, top, len);
  }
  for (let i = 0; i < 14; i++) {
    const a = rng() * Math.PI * 2;
    b.blob(1 + rng() * 1.3, 1, LEAF[Math.floor(rng() * 4)], Math.cos(a) * (w / 2 + 0.8), 0.5 + rng() * 1.2, Math.sin(a) * (d / 2 + 0.8), 1, 0.9, 1, 0.4, 0.25);
  }
  return { body: g, growth: b.build() };
}

/* ---------- Town props: lamp posts, barricades, water tower ---------- */
export function buildSiteProps(sx: number, _sy: number, sz: number, seed: number, withTank: boolean, heightAt: (x: number, z: number) => number) {
  const rng = mulberry32(seed);
  const b = new GeoBuilder(rng);
  const circles: { x: number; z: number; r: number }[] = [];
  const lamp = (x: number, z: number) => {
    const y = heightAt(x, z);
    const tilt = rng() < 0.4 ? (rng() - 0.5) * 0.5 : 0;
    const a = rng() * 6.28;
    b.cyl(0.07, 0.11, 4.8, 6, 0x4a4f55, x, y + 2.4, z, Math.sin(a) * tilt, 0, Math.cos(a) * tilt);
    b.box(0.9, 0.12, 0.25, 0x3b3f44, x + Math.sin(a) * tilt * 2.4 + 0.3, y + 4.8, z - Math.cos(a) * tilt * 2.4, a * 0.1);
    leafStrip(b, x, z, 0, 1, 3.5 + y, 3);
  };
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    lamp(sx + s * 5.2 + (rng() - 0.5), sz + s * (14 + i * 11));
    lamp(sx + s * (14 + i * 11), sz - s * 5.2 + (rng() - 0.5));
  }
  for (let i = 0; i < 10; i++) {
    const x = sx + (rng() - 0.5) * 80, z = sz + (rng() - 0.5) * 80;
    const y = heightAt(x, z);
    const k = rng();
    if (k < 0.4) b.box(1.8, 0.8, 0.6, 0x9a9a92, x, y + 0.4, z, rng() * 3);
    else if (k < 0.7) {
      b.cyl(0.45, 0.45, 0.9, 12, 0x2a2a2e, x, y + 0.45, z, 0, 0, 0);
      b.blob(0.5, 1, 0x4f9130, x, y + 0.9, z, 1, 0.6, 1, 0, 0.3);
    } else b.blob(0.9, 1, LEAF[Math.floor(rng() * 4)], x, y + 0.3, z, 1, 0.7, 1, 0.3, 0.25);
  }
  if (withTank) {
    const tx = sx + 26, tz = sz + 26, ty = heightAt(tx, tz);
    b.cyl(2.5, 2.5, 3.4, 14, 0x8c6a4c, tx, ty + 10.5, tz);
    b.cone(2.7, 1.2, 14, 0x4a3a2a, tx, ty + 12.8, tz);
    for (const [dx, dz] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) {
      b.cyl(0.18, 0.22, 9, 6, 0x5a5f66, tx + dx, ty + 4.5, tz + dz);
      circles.push({ x: tx + dx, z: tz + dz, r: 0.35 });
    }
    b.box(4, 0.2, 0.2, 0x5a5f66, tx, ty + 3, tz + 1.8, 0, 0, 0.8);
    for (let i = 0; i < 12; i++) leafStrip(b, tx + (rng() - 0.5) * 4, tz + 2.6, 0, 1, ty + 10 + rng() * 2, 3 + rng() * 4);
  }
  return { geo: b.build(), circles };
}
