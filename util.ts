export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export class Noise {
  private p = new Uint8Array(512);
  constructor(seed: number) {
    const r = mulberry32(seed);
    const a = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255];
  }
  private g(h: number, x: number, y: number) {
    switch (h & 7) {
      case 0: return x + y;
      case 1: return x - y;
      case 2: return -x + y;
      case 3: return -x - y;
      case 4: return x;
      case 5: return -x;
      case 6: return y;
      default: return -y;
    }
  }
  noise(x: number, y: number) {
    const X = Math.floor(x), Y = Math.floor(y);
    const xf = x - X, yf = y - Y;
    const xi = X & 255, yi = Y & 255;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const p = this.p;
    const aa = p[p[xi] + yi], ab = p[p[xi] + yi + 1], ba = p[p[xi + 1] + yi], bb = p[p[xi + 1] + yi + 1];
    const x1 = lerp(this.g(aa, xf, yf), this.g(ba, xf - 1, yf), u);
    const x2 = lerp(this.g(ab, xf, yf - 1), this.g(bb, xf - 1, yf - 1), u);
    return lerp(x1, x2, v) * 1.4;
  }
  fbm(x: number, y: number, oct = 5, lac = 2, gain = 0.5) {
    let amp = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) {
      s += this.noise(x * f, y * f) * amp;
      n += amp;
      amp *= gain;
      f *= lac;
    }
    return s / n;
  }
}

/** Spatial hash grid */
export class Grid<T> {
  cells = new Map<number, T[]>();
  constructor(public size = 12) {}
  private key(cx: number, cz: number) {
    return (cx + 2048) * 8192 + (cz + 2048);
  }
  add(o: T, x: number, z: number, r = 0) {
    const s = this.size;
    const x0 = Math.floor((x - r) / s), x1 = Math.floor((x + r) / s);
    const z0 = Math.floor((z - r) / s), z1 = Math.floor((z + r) / s);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const k = this.key(i, j);
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(o);
      }
  }
  query(x: number, z: number, r: number, out: T[] = []): T[] {
    const s = this.size;
    const x0 = Math.floor((x - r) / s), x1 = Math.floor((x + r) / s);
    const z0 = Math.floor((z - r) / s), z1 = Math.floor((z + r) / s);
    out.length = 0;
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const c = this.cells.get(this.key(i, j));
        if (c) for (let n = 0; n < c.length; n++) out.push(c[n]);
      }
    return out;
  }
}

export const tick = () => new Promise<void>((r) => setTimeout(r, 0));
