import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { lerp, smooth, mulberry32 } from './util';

/* ---------- Audio ---------- */
let ac: AudioContext | null = null;
let master: GainNode | null = null;
function ctx() {
  if (!ac) {
    try {
      ac = new AudioContext();
      master = ac.createGain();
      master.gain.value = 0.5;
      master.connect(ac.destination);
    } catch {
      return null;
    }
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}
function noiseBuf(a: AudioContext) {
  const b = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
let nb: AudioBuffer | null = null;
function burst(dur: number, freq: number, vol: number, type: BiquadFilterType = 'lowpass', q = 1) {
  const a = ctx();
  if (!a || !master) return;
  if (!nb) nb = noiseBuf(a);
  const s = a.createBufferSource();
  s.buffer = nb;
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
  s.connect(f).connect(g).connect(master);
  s.start();
  s.stop(a.currentTime + dur);
}
function tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine') {
  const a = ctx();
  if (!a || !master) return;
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, a.currentTime);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), a.currentTime + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
  o.connect(g).connect(master);
  o.start();
  o.stop(a.currentTime + dur);
}
export function sfx(name: string) {
  switch (name) {
    case 'chop': burst(0.18, 1400, 0.6, 'lowpass'); tone(140, 60, 0.15, 0.5, 'triangle'); break;
    case 'mine': burst(0.12, 3000, 0.5, 'highpass'); tone(900, 500, 0.08, 0.15, 'square'); break;
    case 'swing': burst(0.14, 1200, 0.12, 'bandpass', 0.7); break;
    case 'pickup': tone(660, 990, 0.1, 0.18); break;
    case 'craft': tone(440, 880, 0.2, 0.2, 'triangle'); setTimeout(() => tone(660, 1320, 0.2, 0.15, 'triangle'), 120); break;
    case 'build': burst(0.2, 500, 0.6); tone(120, 90, 0.2, 0.4, 'square'); break;
    case 'hurt': tone(160, 70, 0.25, 0.4, 'sawtooth'); break;
    case 'eat': burst(0.25, 900, 0.3, 'bandpass', 2); break;
    case 'open': burst(0.2, 600, 0.25, 'bandpass', 1.5); tone(200, 140, 0.15, 0.12, 'triangle'); break;
    case 'fall': burst(0.9, 500, 0.9); tone(90, 40, 0.8, 0.5, 'triangle'); break;
    case 'bang': burst(0.3, 800, 0.8); tone(100, 40, 0.3, 0.6, 'square'); break;
    case 'ignite': tone(80, 180, 0.6, 0.3, 'sawtooth'); break;
    case 'splash': burst(0.35, 1800, 0.3, 'bandpass', 0.8); break;
  }
}
let eng: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; f: BiquadFilterNode } | null = null;
export function engineStart() {
  const a = ctx();
  if (!a || !master || eng) return;
  const o = a.createOscillator(), o2 = a.createOscillator();
  o.type = 'sawtooth'; o2.type = 'square';
  const f = a.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 400;
  const g = a.createGain();
  g.gain.value = 0.0;
  o.connect(f); o2.connect(f); f.connect(g).connect(master);
  o.start(); o2.start();
  eng = { o, o2, g, f };
}
export function engineUpdate(speed: number, throttle: number) {
  if (!eng || !ac) return;
  const f = 38 + Math.abs(speed) * 3.2 + throttle * 14;
  eng.o.frequency.setTargetAtTime(f, ac.currentTime, 0.08);
  eng.o2.frequency.setTargetAtTime(f * 0.5, ac.currentTime, 0.08);
  eng.f.frequency.setTargetAtTime(250 + Math.abs(speed) * 25 + throttle * 200, ac.currentTime, 0.1);
  eng.g.gain.setTargetAtTime(0.09 + throttle * 0.05, ac.currentTime, 0.1);
}
export function engineStop() {
  if (!eng || !ac) return;
  const e = eng;
  eng = null;
  e.g.gain.setTargetAtTime(0, ac.currentTime, 0.1);
  setTimeout(() => { e.o.stop(); e.o2.stop(); }, 400);
}

/* ---------- Particles ---------- */
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grav: number; grow: number; drag: number }
export class Particles {
  N = 700;
  mesh: THREE.InstancedMesh;
  p: P[] = [];
  i = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private col = new THREE.Color();
  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), this.N);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.N; i++) this.p.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0, grav: 0, grow: 0, drag: 0 });
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number, grav = 14, grow = 0, drag = 0) {
    const p = this.p[this.i];
    this.mesh.setColorAt(this.i, this.col.set(color));
    this.i = (this.i + 1) % this.N;
    Object.assign(p, { x, y, z, vx, vy, vz, life, max: life, size, grav, grow, drag });
  }
  burst(x: number, y: number, z: number, n: number, color: number | number[], speed = 4, life = 0.8, size = 0.12, grav = 14) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.28, u = Math.random() * 0.9 + 0.1;
      const c = Array.isArray(color) ? color[Math.floor(Math.random() * color.length)] : color;
      this.emit(x, y, z, Math.cos(a) * speed * u, (Math.random() * 0.8 + 0.4) * speed, Math.sin(a) * speed * u, life * (0.6 + Math.random() * 0.6), size * (0.5 + Math.random()), c, grav);
    }
  }
  update(dt: number) {
    const arr = this.mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.N; i++) {
      const p = this.p[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vy -= p.grav * dt;
        if (p.drag) { const d = Math.max(0, 1 - p.drag * dt); p.vx *= d; p.vz *= d; p.vy *= d; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = Math.max(0, p.life / p.max);
        const sz = (p.size + p.grow * (1 - k)) * Math.min(1, k * 3);
        this.pos.set(p.x, p.y, p.z);
        this.s.set(sz, sz, sz);
        this.m.compose(this.pos, this.q, this.s);
      } else this.m.makeScale(0, 0, 0);
      this.m.toArray(arr, i * 16);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/* ---------- Sky, clouds, stars, fireflies ---------- */
export class SkyDome {
  sky = new Sky();
  stars: THREE.Points;
  clouds: THREE.Sprite[] = [];
  flies: THREE.Points;
  fliesPos: Float32Array;
  sunDir = new THREE.Vector3();
  dayF = 1;
  fogCol = new THREE.Color();
  constructor(scene: THREE.Scene) {
    this.sky.scale.setScalar(900);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 5; u.rayleigh.value = 1.3; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    scene.add(this.sky);
    const r = mulberry32(5);
    const sp = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++) {
      const a = r() * 6.28, b = Math.acos(r() * 2 - 1);
      sp[i * 3] = Math.sin(b) * Math.cos(a) * 700; sp[i * 3 + 1] = Math.abs(Math.cos(b)) * 700; sp[i * 3 + 2] = Math.sin(b) * Math.sin(a) * 700;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);
    // clouds
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const g = cv.getContext('2d')!;
    for (let i = 0; i < 26; i++) {
      const x = 50 + r() * 156, y = 40 + r() * 50, rad = 22 + r() * 30;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 256, 128);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 20; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0.85 });
      const s = new THREE.Sprite(m);
      s.position.set((r() - 0.5) * 900, 130 + r() * 60, (r() - 0.5) * 900);
      s.scale.set(180 + r() * 120, 80 + r() * 40, 1);
      scene.add(s);
      this.clouds.push(s);
    }
    this.fliesPos = new Float32Array(70 * 3);
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(this.fliesPos, 3));
    this.flies = new THREE.Points(fg, new THREE.PointsMaterial({ color: 0xd8ff7a, size: 0.14, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flies.frustumCulled = false;
    scene.add(this.flies);
    for (let i = 0; i < 70; i++) { this.fliesPos[i * 3] = r() * 40 - 20; this.fliesPos[i * 3 + 1] = r() * 3 + 0.5; this.fliesPos[i * 3 + 2] = r() * 40 - 20; }
  }
  update(tod: number, cam: THREE.Camera, dt: number, t: number, groundY: number) {
    const ang = (tod - 0.25) * Math.PI * 2;
    const elev = Math.sin(ang);
    this.sunDir.set(Math.cos(ang) * 0.85, elev, 0.35).normalize();
    this.dayF = smooth(-0.1, 0.22, elev);
    const warm = smooth(0.4, 0.0, Math.abs(elev)) * smooth(-0.15, 0.05, elev);
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.rayleigh.value = lerp(0.2, 1.4, this.dayF) + warm * 1.2;
    u.turbidity.value = 4 + warm * 6;
    this.sky.position.copy(cam.position);
    this.stars.position.copy(cam.position);
    (this.stars.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - this.dayF * 1.6) * 0.9;
    const night = new THREE.Color(0x070d1a), day = new THREE.Color(0xb4d0e4), dusk = new THREE.Color(0xe3946a);
    this.fogCol.copy(night).lerp(day, this.dayF).lerp(dusk, warm * 0.55);
    for (const c of this.clouds) {
      c.position.x += dt * 2.5;
      const dx = c.position.x - cam.position.x;
      if (dx > 480) c.position.x -= 960;
      const mat = c.material as THREE.SpriteMaterial;
      mat.color.setScalar(lerp(0.08, 1, this.dayF)).lerp(dusk, warm * 0.35);
    }
    const fm = this.flies.material as THREE.PointsMaterial;
    fm.opacity = Math.max(0, 1 - this.dayF * 2) * (groundY > 1.5 ? 0.9 : 0);
    this.flies.position.set(Math.round(cam.position.x), 0, Math.round(cam.position.z));
    this.flies.position.y = groundY - 0.5;
    for (let i = 0; i < 70; i++) {
      this.fliesPos[i * 3] += Math.sin(t * 0.8 + i) * dt * 0.8;
      this.fliesPos[i * 3 + 1] += Math.cos(t * 1.1 + i * 2) * dt * 0.4;
      this.fliesPos[i * 3 + 2] += Math.cos(t * 0.7 + i * 3) * dt * 0.8;
    }
    (this.flies.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    return { elev, warm };
  }
}
