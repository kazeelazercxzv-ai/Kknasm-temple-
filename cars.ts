import * as THREE from 'three';
import { GeoBuilder } from './models';
import { mulberry32 } from './util';

export type CarKind = 'sedan' | 'pickup' | 'van';
export interface CarModel {
  group: THREE.Group;
  hood: THREE.Group;
  engine: THREE.Mesh;
  battery: THREE.Mesh;
  radiator: THREE.Mesh;
  steer: THREE.Group[];
  rollers: THREE.Mesh[];
  wheelPos: [number, number][];
  W: number;
  zFront: number;
  zRear: number;
  wheelR: number;
}

export const carMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
export const CAR_COLORS = [0x8c2f2a, 0x3f5f8a, 0xc8b45a, 0x6d7a6b, 0xb7b7b0, 0x2e2e34, 0x9a5a2a, 0x5a7d7a];
const LEAF = [0x3f7d2a, 0x4f9130, 0x2f6a28, 0x5fa338];

let wheelGeo: THREE.BufferGeometry | null = null;
function getWheelGeo() {
  if (wheelGeo) return wheelGeo;
  const b = new GeoBuilder(mulberry32(4));
  b.cyl(0.37, 0.37, 0.27, 14, 0x1b1b1b, 0, 0, 0, 0, 0, Math.PI / 2);
  b.cyl(0.21, 0.21, 0.29, 10, 0x8c8c88, 0, 0, 0, 0, 0, Math.PI / 2);
  b.cyl(0.07, 0.07, 0.31, 6, 0x555, 0, 0, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) b.box(0.3, 0.04, 0.04, 0x666, 0, 0, 0, 0, (i / 5) * Math.PI, 0);
  return (wheelGeo = b.build());
}

export function buildCar(kind: CarKind, color: number, seed: number): CarModel {
  const r = mulberry32(seed);
  const b = new GeoBuilder(r);
  const W = kind === 'van' ? 1.95 : 1.8;
  const zFront = 2.25;
  const zRear = kind === 'sedan' ? -2.25 : kind === 'pickup' ? -2.85 : -2.6;
  const hinge = 0.9;
  const zR = kind === 'sedan' ? -1.4 : kind === 'pickup' ? -1.95 : -1.7;
  const zF = 1.5;
  const R = 0.37;
  const lowLen = hinge - zRear;
  const lowZ = (hinge + zRear) / 2;
  const glass = 0x1e2c35;
  const rust = 0x7a3f1f;

  // lower body
  b.box(W, 0.62, lowLen, color, 0, 0.62, lowZ);
  // floor pan & front fenders & grille
  b.box(W - 0.4, 0.1, zFront - hinge, 0x2a2a2a, 0, 0.36, (zFront + hinge) / 2);
  for (const s of [-1, 1]) b.box(0.2, 0.52, zFront - hinge, color, s * (W / 2 - 0.1), 0.62, (zFront + hinge) / 2);
  b.box(W - 0.05, 0.5, 0.12, 0x2b2d2e, 0, 0.62, zFront - 0.06);
  b.box(W - 0.4, 0.05, 0.14, 0x9a9a95, 0, 0.7, zFront - 0.05);
  b.box(W + 0.06, 0.2, 0.2, 0x3a3a3a, 0, 0.36, zFront + 0.02);
  b.box(W + 0.06, 0.2, 0.2, 0x3a3a3a, 0, 0.36, zRear - 0.02);
  for (const s of [-1, 1]) {
    b.box(0.34, 0.17, 0.06, 0xe0d9a0, s * (W / 2 - 0.3), 0.78, zFront + 0.0);
    b.box(0.3, 0.14, 0.06, 0x9a1f1f, s * (W / 2 - 0.28), 0.78, zRear - 0.02);
  }
  // cabin
  const c0 = kind === 'sedan' ? -1.45 : kind === 'pickup' ? -0.75 : zRear + 0.08;
  const c1 = kind === 'van' ? 0.85 : 0.65;
  const ch = kind === 'van' ? 1.05 : 0.62;
  const cl = c1 - c0;
  const cz = (c0 + c1) / 2;
  const cy = 0.93;
  b.box(W - 0.2, ch, cl, color, 0, cy + ch / 2, cz);
  b.box(W - 0.1, ch - 0.22, cl - 0.35, glass, 0, cy + ch / 2 + 0.02, cz);
  b.box(W - 0.2, 0.07, cl + 0.04, color, 0, cy + ch + 0.02, cz);
  for (const s of [-1, 1]) for (const z of [c0 + 0.12, c1 - 0.12]) b.box(0.07, ch, 0.12, color, s * (W / 2 - 0.12), cy + ch / 2, z);
  // windshield and rear window (slanted)
  b.box(W - 0.3, 0.8, 0.05, glass, 0, cy + ch / 2 - 0.02, c1 + (kind === 'van' ? 0.12 : 0.22), 0, kind === 'van' ? -0.25 : -0.62);
  if (kind === 'sedan') b.box(W - 0.3, 0.7, 0.05, glass, 0, cy + ch / 2 - 0.02, c0 - 0.2, 0, 0.6);
  if (kind === 'pickup') {
    b.box(W - 0.1, 0.07, 2.3, 0x555a5e, 0, 0.93, zRear + 1.15);
    for (const s of [-1, 1]) b.box(0.08, 0.45, 2.3, color, s * (W / 2 - 0.04), 1.15, zRear + 1.15);
    b.box(W - 0.05, 0.45, 0.08, color, 0, 1.15, zRear + 0.04);
    b.box(W - 0.05, 0.5, 0.08, color, 0, 1.15, zRear + 2.3);
  }
  if (kind === 'van') b.box(W - 0.4, 0.04, 0.04, 0x222, 0, 0.8, zRear - 0.01);
  // rust + moss + vines + dents
  for (let i = 0; i < 6; i++) {
    const s = r() < 0.5 ? -1 : 1;
    b.box(0.03, 0.15 + r() * 0.25, 0.3 + r() * 0.8, rust, s * (W / 2 + 0.01), 0.55 + r() * 0.2, zRear + 0.4 + r() * (lowLen - 0.8), 0, 0, 0, 0.15);
  }
  for (let i = 0; i < 4; i++) b.box(0.4 + r() * 0.7, 0.04, 0.4 + r() * 0.8, 0x4c7a34, (r() - 0.5) * (W - 0.6), cy + ch + 0.07, cz + (r() - 0.5) * (cl - 0.4), r() * 3, 0, 0, 0.1);
  const nv = 3 + Math.floor(r() * 5);
  for (let i = 0; i < nv; i++) {
    const s = r() < 0.5 ? -1 : 1;
    const zz = zRear + 0.4 + r() * (lowLen - 0.8);
    for (let k = 0; k < 4; k++) b.blob(0.13 + r() * 0.08, 0, LEAF[Math.floor(r() * 4)], s * (W / 2 + 0.05), cy + ch * 0.6 - k * 0.22, zz + (r() - 0.5) * 0.2, 0.4, 1, 1, 0, 0.2);
  }
  if (r() < 0.7) for (let i = 0; i < 2; i++) b.blob(0.3 + r() * 0.25, 1, LEAF[Math.floor(r() * 4)], (r() - 0.5) * 0.8, cy + ch + 0.2, cz + (r() - 0.5) * 0.8, 1, 0.6, 1, 0.3, 0.25);
  const body = new THREE.Mesh(b.build(), carMat);
  body.castShadow = true;

  // hood
  const hb = new GeoBuilder(r);
  hb.box(W - 0.04, 0.08, zFront - hinge, color, 0, 0, (zFront - hinge) / 2);
  hb.box(0.6, 0.015, 0.5, 0x2a2a2a, 0, 0.045, 0.5);
  if (r() < 0.8) hb.box(0.5 + r() * 0.5, 0.04, 0.5 + r() * 0.4, 0x4c7a34, (r() - 0.5) * 0.6, 0.06, 0.4 + r() * 0.6, r() * 3, 0, 0, 0.1);
  if (r() < 0.5) hb.blob(0.28, 1, LEAF[Math.floor(r() * 4)], (r() - 0.5) * 0.7, 0.15, 0.7, 1, 0.55, 1, 0.3, 0.25);
  const hood = new THREE.Group();
  hood.position.set(0, 0.97, hinge);
  const hoodMesh = new THREE.Mesh(hb.build(), carMat);
  hoodMesh.castShadow = true;
  hood.add(hoodMesh);

  // engine parts
  const eb = new GeoBuilder(r);
  eb.box(0.85, 0.42, 0.75, 0x3d4044, 0, 0, 0);
  eb.box(0.65, 0.1, 0.6, 0x8a3a22, 0, 0.26, 0);
  for (let i = 0; i < 4; i++) eb.cyl(0.05, 0.05, 0.3, 6, 0x9a9a95, -0.25 + i * 0.17, 0.35, 0.1, 0.3);
  eb.cyl(0.14, 0.14, 0.1, 10, 0x222, 0, 0.1, 0.42, Math.PI / 2);
  const engine = new THREE.Mesh(eb.build(), carMat);
  engine.position.set(0, 0.7, 1.45);

  const bb = new GeoBuilder(r);
  bb.box(0.34, 0.24, 0.22, 0x222428, 0, 0, 0);
  bb.box(0.06, 0.05, 0.06, 0xc03030, -0.1, 0.14, 0);
  bb.box(0.06, 0.05, 0.06, 0x222, 0.1, 0.14, 0);
  const battery = new THREE.Mesh(bb.build(), carMat);
  battery.position.set(-0.55, 0.8, 1.88);

  const rb = new GeoBuilder(r);
  rb.box(1.15, 0.58, 0.07, 0x9aa3a8, 0, 0, 0);
  for (let i = 0; i < 6; i++) rb.box(1.1, 0.02, 0.1, 0x6a7378, 0, -0.24 + i * 0.1, 0);
  rb.cyl(0.04, 0.04, 0.5, 6, 0x222, 0.4, 0.3, 0.1, 0, 0, 0);
  const radiator = new THREE.Mesh(rb.build(), carMat);
  radiator.position.set(0, 0.72, 2.0);

  const group = new THREE.Group();
  group.add(body, hood, engine, battery, radiator);
  const steer: THREE.Group[] = [], rollers: THREE.Mesh[] = [];
  const wheelPos: [number, number][] = [[W / 2 - 0.12, zF], [-(W / 2 - 0.12), zF], [W / 2 - 0.12, zR], [-(W / 2 - 0.12), zR]];
  const wg = getWheelGeo();
  for (const [x, z] of wheelPos) {
    const s = new THREE.Group();
    s.position.set(x, R, z);
    const m = new THREE.Mesh(wg, carMat);
    m.castShadow = true;
    s.add(m);
    group.add(s);
    steer.push(s);
    rollers.push(m);
  }
  return { group, hood, engine, battery, radiator, steer, rollers, wheelPos, W, zFront, zRear, wheelR: R };
}
