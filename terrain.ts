import * as THREE from 'three';
import { Noise, clamp, lerp, smooth, mulberry32 } from './util';

export const HALF = 320;
export const RES = 2;
export const N = (HALF * 2) / RES + 1;
export const WATER_Y = 0;
export const noise = new Noise(1337);

export interface Site {
  id: number;
  x: number;
  z: number;
  h: number;
  r: number;
}
export const sites: Site[] = [];
export let hmap = new Float32Array(N * N);

export const riverX = (z: number) => 70 * Math.sin(z * 0.0075 + 0.6) + 34 * Math.sin(z * 0.019 + 2.0) - 20;
export const riverDist = (x: number, z: number) => Math.abs(x - riverX(z)) * 0.92;
const LAKE = { x: -150, z: 140 };

function rawHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  let h = 7 + noise.fbm(x * 0.0048 + 10, z * 0.0048, 5) * 11;
  const m = smooth(0.05, 0.55, noise.fbm(x * 0.0032 + 50, z * 0.0032 - 20, 4));
  h += m * 26 * (0.6 + 0.4 * Math.abs(noise.noise(x * 0.012, z * 0.012)) * 2);
  h += noise.noise(x * 0.07, z * 0.07) * 0.9 + noise.noise(x * 0.2, z * 0.2) * 0.25;
  h = lerp(h, -7, smooth(232, 306, r));
  const t = smooth(2.5, 27, riverDist(x, z));
  h = lerp(-1.5 + noise.noise(x * 0.1, z * 0.1) * 0.25, h, t);
  const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
  const tl = smooth(26, 62, dl);
  h = lerp(-2.6, h, tl);
  return h;
}

function fullHeight(x: number, z: number) {
  let h = rawHeight(x, z);
  for (const s of sites) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < s.r) {
      const t = 1 - smooth(s.r * 0.55, s.r, d);
      h = lerp(h, s.h + noise.noise(x * 0.1, z * 0.1) * 0.05, t);
    }
  }
  return h;
}

export function heightAt(x: number, z: number) {
  const fx = clamp((x + HALF) / RES, 0, N - 1.001);
  const fz = clamp((z + HALF) / RES, 0, N - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  const i = iz * N + ix;
  const a = hmap[i], b = hmap[i + 1], c = hmap[i + N], d = hmap[i + N + 1];
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
}

export function generateHeights() {
  sites.length = 0;
  const rng = mulberry32(777);
  let sep = 130;
  let attempts = 0;
  while (sites.length < 7 && attempts < 6000) {
    attempts++;
    if (attempts % 1000 === 0) sep -= 20;
    const x = (rng() * 2 - 1) * 215, z = (rng() * 2 - 1) * 215;
    if (Math.hypot(x, z) > 225) continue;
    const h = rawHeight(x, z);
    if (h < 3 || h > 15) continue;
    if (riverDist(x, z) < 52 || Math.hypot(x - LAKE.x, z - LAKE.z) < 80) continue;
    let lo = 1e9, hi = -1e9;
    for (const [dx, dz] of [[28, 0], [-28, 0], [0, 28], [0, -28], [20, 20], [-20, -20]]) {
      const hh = rawHeight(x + dx, z + dz);
      lo = Math.min(lo, hh);
      hi = Math.max(hi, hh);
    }
    if (hi - lo > 7 || lo < 1.8) continue;
    if (sites.some((s) => Math.hypot(s.x - x, s.z - z) < sep)) continue;
    sites.push({ id: sites.length, x, z, h: Math.max(h, 3), r: 64 });
  }
  // spawn site first = nearest to centre
  sites.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  sites.forEach((s, i) => (s.id = i));
  for (let iz = 0; iz < N; iz++)
    for (let ix = 0; ix < N; ix++) hmap[iz * N + ix] = fullHeight(ix * RES - HALF, iz * RES - HALF);
}

/** dirt trails linking towns */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
export function trailAmount(x: number, z: number) {
  let d = 1e9;
  for (let i = 0; i < sites.length - 1; i++) {
    const a = sites[i], b = sites[i + 1];
    d = Math.min(d, segDist(x, z, a.x, a.z, b.x, b.z));
  }
  return 1 - smooth(1.6, 3.4, d);
}
export function roadAmount(x: number, z: number) {
  let best = 0;
  for (const s of sites) {
    const dx = Math.abs(x - s.x), dz = Math.abs(z - s.z);
    if (dx > 60 || dz > 60) continue;
    const a = Math.max(1 - smooth(2.6, 4.2, dx), 1 - smooth(2.6, 4.2, dz)) * (1 - smooth(40, 52, Math.max(dx, dz)));
    const plaza = 1 - smooth(8, 10, Math.hypot(dx, dz));
    best = Math.max(best, a, plaza);
  }
  return best;
}

const C = (h: number) => new THREE.Color(h);
const cGrassA = C(0x5a8c30), cGrassB = C(0x86b648), cGrassD = C(0x3b6a2b), cDirt = C(0x7d6040), cSand = C(0xe0cf98),
  cWet = C(0x9c8e66), cRock = C(0x85806f), cRockD = C(0x5e5a54), cRoad = C(0x6d706c), cRoadD = C(0x4d504c), cMoss = C(0x587a38);

function groundColor(x: number, z: number, h: number, ny: number, out: THREE.Color) {
  const n1 = noise.fbm(x * 0.03, z * 0.03, 3);
  const n2 = noise.noise(x * 0.22, z * 0.22);
  out.copy(cGrassA).lerp(cGrassB, 0.5 + 0.7 * n1);
  out.lerp(cGrassD, smooth(0.15, 0.7, noise.fbm(x * 0.012 + 90, z * 0.012, 3)) * 0.7);
  out.lerp(cDirt, smooth(0.22, 0.5, noise.fbm(x * 0.02 + 300, z * 0.02, 3)) * 0.85);
  out.lerp(cMoss, smooth(0.1, 0.5, noise.noise(x * 0.05 + 7, z * 0.05)) * 0.3);
  out.lerp(cSand, 1 - smooth(0.5, 1.8, h + n2 * 0.3));
  out.lerp(cWet, smooth(-0.1, -1.0, h) * 0.9);
  const rk = (1 - smooth(0.7, 0.88, ny)) * 0.95 + smooth(22, 34, h) * 0.8;
  const rc = cRock.clone().lerp(cRockD, 0.5 + 0.5 * n2);
  out.lerp(rc, clamp(rk, 0, 1));
  const tr = trailAmount(x, z);
  if (tr > 0) out.lerp(cDirt, tr * 0.8);
  let ra = roadAmount(x, z);
  if (ra > 0) {
    ra *= 1 - 0.6 * smooth(-0.1, 0.35, noise.fbm(x * 0.12, z * 0.12, 2));
    const crack = smooth(0.1, 0.4, noise.noise(x * 0.6, z * 0.6));
    out.lerp(rc.copy(cRoad).lerp(cRoadD, crack), ra);
  }
  const k = 0.93 + 0.1 * n2;
  out.multiplyScalar(k);
}

export function makeGrunge(size: number, base: number, contrast: number, lines = false) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(size, size);
  const rng = mulberry32(42 + size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const v = base + (rng() - 0.5) * contrast * 255 + Math.sin(x * 0.2 + Math.sin(y * 0.11) * 3) * contrast * 10;
      const i = (y * size + x) * 4;
      let vv = v;
      if (lines && x % 16 < 1) vv *= 0.7;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = clamp(vv, 0, 255);
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function gridGeometry(n: number, step: number, y: (ix: number, iz: number) => number) {
  const pos = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  for (let iz = 0; iz < n; iz++)
    for (let ix = 0; ix < n; ix++) {
      const i = iz * n + ix;
      pos[i * 3] = ix * step - HALF;
      pos[i * 3 + 1] = y(ix, iz);
      pos[i * 3 + 2] = iz * step - HALF;
      uv[i * 2] = (ix * step) / 8;
      uv[i * 2 + 1] = (iz * step) / 8;
    }
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let iz = 0; iz < n - 1; iz++)
    for (let ix = 0; ix < n - 1; ix++) {
      const a = iz * n + ix, b = a + 1, c = a + n, d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b;
      idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

export function buildTerrain() {
  const g = gridGeometry(N, RES, (ix, iz) => hmap[iz * N + ix]);
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal');
  const pos = g.getAttribute('position');
  const col = new Float32Array(N * N * 3);
  const c = new THREE.Color();
  for (let i = 0; i < N * N; i++) {
    groundColor(pos.getX(i), pos.getZ(i), pos.getY(i), nrm.getY(i), c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const tex = makeGrunge(256, 225, 0.22);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  return mesh;
}

export function waterNormalMap() {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(size, size);
  const waves = [[2, 1, 0.3, 0.9], [1, 3, 1.1, 0.7], [4, 2, 2.2, 0.35], [3, 5, 0.7, 0.25], [7, 4, 1.5, 0.12]];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let dx = 0, dy = 0;
      for (const [fx, fy, ph, a] of waves) {
        const c = Math.cos(Math.PI * 2 * (fx * u + fy * v + ph)) * a * Math.PI * 2;
        dx += c * fx; dy += c * fy;
      }
      const s = 0.035;
      let nx = -dx * s, ny = -dy * s, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const i = (y * size + x) * 4;
      img.data[i] = (nx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * 0.5 + 0.5) * 255;
      img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(40, 40);
  return t;
}

export function buildWater() {
  const g = gridGeometry(N, RES, () => WATER_Y);
  const col = new Float32Array(N * N * 4);
  const shallow = C(0x7fd6c8), deep = C(0x1b5f86);
  const c = new THREE.Color();
  for (let i = 0; i < N * N; i++) {
    const depth = WATER_Y - hmap[i];
    c.copy(shallow).lerp(deep, smooth(0.2, 3.2, depth));
    col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b;
    col[i * 4 + 3] = clamp(smooth(-0.15, 0.5, depth) * (0.55 + 0.4 * smooth(0.3, 2.5, depth)), 0, 0.95);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const nm = waterNormalMap();
  const mat = new THREE.MeshPhongMaterial({
    vertexColors: true,
    transparent: true,
    shininess: 120,
    specular: new THREE.Color(0xbbddff),
    normalMap: nm,
    normalScale: new THREE.Vector2(0.6, 0.6),
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.position.y = 0;
  mesh.renderOrder = 2;
  return { mesh, nm };
}

export function buildMinimap(size = 256) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(size, size);
  const c = new THREE.Color();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const wx = (x / size) * HALF * 2 - HALF, wz = (y / size) * HALF * 2 - HALF;
      const h = heightAt(wx, wz);
      const hx = heightAt(wx + 4, wz) - heightAt(wx - 4, wz);
      if (h < WATER_Y) c.set(h < -2 ? 0x1c5b86 : 0x3f93b5);
      else if (h < 1) c.set(0xd8c690);
      else {
        c.set(0x4c7d2c).lerp(new THREE.Color(0x9bbf5a), smooth(2, 18, h)).lerp(new THREE.Color(0x8d8a7e), smooth(20, 32, h));
        if (roadAmount(wx, wz) > 0.5) c.set(0x777a76);
      }
      const sh = 1 + clamp(-hx * 0.04, -0.25, 0.25);
      const i = (y * size + x) * 4;
      img.data[i] = clamp(c.r ** (1 / 2.2) * 255 * sh, 0, 255);
      img.data[i + 1] = clamp(c.g ** (1 / 2.2) * 255 * sh, 0, 255);
      img.data[i + 2] = clamp(c.b ** (1 / 2.2) * 255 * sh, 0, 255);
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return cv;
}
