import type { RasterBuffers } from './mesh3d.ts';

const FONT5X7: Record<string, readonly number[]> = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  '3': [0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x0e, 0x10, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x01, 0x0e],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  '?': [0x0e, 0x11, 0x01, 0x06, 0x04, 0x00, 0x04],
  '.': [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  '-': [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
};

function packRgb(r: number, g: number, b: number): number {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  return (cr << 16) | (cg << 8) | cb;
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const k = (n: number) => (n + h * 6) % 6;
  const f = (n: number) => v - v * s * Math.max(0, Math.min(k(n), 4 - k(n), 1));
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}

export class FluidSim {
  w = 0;
  h = 0;
  u = new Float32Array(0);
  v = new Float32Array(0);
  u0 = new Float32Array(0);
  v0 = new Float32Array(0);
  r = new Float32Array(0);
  g = new Float32Array(0);
  b = new Float32Array(0);
  r0 = new Float32Array(0);
  g0 = new Float32Array(0);
  b0 = new Float32Array(0);
  p = new Float32Array(0);
  div = new Float32Array(0);
  curl = new Float32Array(0);
  hue = 0.08;
  cursorCol = 0;
  seeded = false;

  ensure(w: number, h: number): void {
    const sw = Math.max(24, Math.min(120, w));
    const sh = Math.max(24, Math.min(96, h));
    if (this.w === sw && this.h === sh) return;
    this.w = sw;
    this.h = sh;
    const n = sw * sh;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.u0 = new Float32Array(n);
    this.v0 = new Float32Array(n);
    this.r = new Float32Array(n);
    this.g = new Float32Array(n);
    this.b = new Float32Array(n);
    this.r0 = new Float32Array(n);
    this.g0 = new Float32Array(n);
    this.b0 = new Float32Array(n);
    this.p = new Float32Array(n);
    this.div = new Float32Array(n);
    this.curl = new Float32Array(n);
    this.cursorCol = Math.max(6, Math.floor(sw * 0.14));
    this.seeded = false;
  }

  seedWord(word: string): void {
    if (this.w === 0 || this.h === 0) return;
    const totalW = word.length * 6;
    const startX = Math.max(4, Math.floor((this.w - totalW) * 0.5));
    const startY = Math.max(4, Math.floor((this.h - 7) * 0.5));
    for (let i = 0; i < word.length; i++) {
      this.stampCharAt(word[i]!, startX + i * 6, startY);
    }
    this.seeded = true;
  }

  stampChar(ch: string): void {
    if (this.w === 0 || this.h === 0) return;
    const upper = ch.toUpperCase();
    if (upper === ' ') {
      this.cursorCol += 5;
      if (this.cursorCol > this.w - 8) this.cursorCol = 6;
      return;
    }
    const y = Math.max(4, Math.floor(this.h * 0.5 - 4));
    this.stampCharAt(upper, this.cursorCol, y);
    this.cursorCol += 6;
    if (this.cursorCol > this.w - 8) this.cursorCol = 6;
  }

  private stampCharAt(ch: string, gx: number, gy: number): void {
    const glyph = FONT5X7[ch.toUpperCase()];
    if (!glyph) return;
    this.hue = (this.hue + 0.09) % 1;
    const [cr, cg, cb] = hsvToRgb(this.hue, 0.88, 1);
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row]!;
      const py = gy + row;
      if (py <= 1 || py >= this.h - 2) continue;
      for (let col = 0; col < 5; col++) {
        if ((bits & (1 << (4 - col))) === 0) continue;
        const px = gx + col;
        if (px <= 1 || px >= this.w - 2) continue;
        const idx = py * this.w + px;
        this.r[idx] = Math.min(255, this.r[idx]! + cr * 1.15);
        this.g[idx] = Math.min(255, this.g[idx]! + cg * 1.15);
        this.b[idx] = Math.min(255, this.b[idx]! + cb * 1.15);
        this.u[idx] += (Math.random() - 0.5) * 6;
        this.v[idx] -= 7 + Math.random() * 6;
      }
    }
  }

  splat(nx: number, ny: number, dx: number, dy: number): void {
    if (this.w === 0 || this.h === 0) return;
    const cx = Math.floor(nx * this.w);
    const cy = Math.floor(ny * this.h);
    this.hue = (this.hue + 0.014) % 1;
    const [cr, cg, cb] = hsvToRgb(this.hue, 0.9, 1);
    const rad = 3;
    for (let oy = -rad; oy <= rad; oy++) {
      const py = cy + oy;
      if (py <= 1 || py >= this.h - 2) continue;
      for (let ox = -rad; ox <= rad; ox++) {
        const px = cx + ox;
        if (px <= 1 || px >= this.w - 2) continue;
        const d2 = ox * ox + oy * oy;
        if (d2 > rad * rad) continue;
        const f = Math.exp(-d2 * 0.28);
        const idx = py * this.w + px;
        this.u[idx] += dx * 28 * f;
        this.v[idx] += dy * 28 * f;
        this.r[idx] = Math.min(255, this.r[idx]! + cr * f * 0.95);
        this.g[idx] = Math.min(255, this.g[idx]! + cg * f * 0.95);
        this.b[idx] = Math.min(255, this.b[idx]! + cb * f * 0.95);
      }
    }
  }

  private advect(dst: Float32Array, src: Float32Array, u: Float32Array, v: Float32Array, dt: number, decay: number): void {
    const w = this.w;
    const h = this.h;
    const maxX = w - 1.5;
    const maxY = h - 1.5;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        let bx = x - dt * u[idx]!;
        let by = y - dt * v[idx]!;
        if (bx < 0.5) bx = 0.5;
        else if (bx > maxX) bx = maxX;
        if (by < 0.5) by = 0.5;
        else if (by > maxY) by = maxY;
        const x0 = bx | 0;
        const y0 = by | 0;
        const tx = bx - x0;
        const ty = by - y0;
        const i00 = y0 * w + x0;
        const i10 = i00 + 1;
        const i01 = i00 + w;
        const i11 = i01 + 1;
        const top = src[i00]! * (1 - tx) + src[i10]! * tx;
        const bot = src[i01]! * (1 - tx) + src[i11]! * tx;
        dst[idx] = (top * (1 - ty) + bot * ty) * decay;
      }
    }
  }

  private project(): void {
    const w = this.w;
    const h = this.h;
    const { u, v, p, div } = this;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        div[idx] = -0.5 * (u[idx + 1]! - u[idx - 1]! + v[idx + w]! - v[idx - w]!);
        p[idx] = 0;
      }
    }
    for (let iter = 0; iter < 10; iter++) {
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const idx = row + x;
          p[idx] = (div[idx]! + p[idx - 1]! + p[idx + 1]! + p[idx - w]! + p[idx + w]!) * 0.25;
        }
      }
    }
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        u[idx] -= 0.5 * (p[idx + 1]! - p[idx - 1]!);
        v[idx] -= 0.5 * (p[idx + w]! - p[idx - w]!);
      }
    }
  }

  private addVorticity(dt: number): void {
    const w = this.w;
    const h = this.h;
    const { u, v, curl } = this;
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        curl[idx] = 0.5 * (v[idx + 1]! - v[idx - 1]! - (u[idx + w]! - u[idx - w]!));
      }
    }
    const strength = 2.6;
    for (let y = 2; y < h - 2; y++) {
      const row = y * w;
      for (let x = 2; x < w - 2; x++) {
        const idx = row + x;
        const c = curl[idx]!;
        const dx = Math.abs(curl[idx + 1]!) - Math.abs(curl[idx - 1]!);
        const dy = Math.abs(curl[idx + w]!) - Math.abs(curl[idx - w]!);
        const len = Math.hypot(dx, dy) + 1e-5;
        u[idx] += (dy / len) * c * strength * dt;
        v[idx] -= (dx / len) * c * strength * dt;
      }
    }
  }

  step(dt: number, time: number): void {
    if (!this.seeded) this.seedWord('CLOUDTERM');
    const emitters = 2;
    for (let e = 0; e < emitters; e++) {
      const ang = time * (0.9 + e * 0.35) + e * Math.PI;
      const ex = 0.5 + Math.cos(ang) * 0.28;
      const ey = 0.5 + Math.sin(ang * 1.3) * 0.24;
      this.splat(ex, ey, -Math.sin(ang) * 1.4, Math.cos(ang * 1.3) * 1.4);
    }

    this.addVorticity(dt);
    this.project();
    this.advect(this.u0, this.u, this.u, this.v, dt, 0.992);
    this.advect(this.v0, this.v, this.u, this.v, dt, 0.992);
    let tmp = this.u; this.u = this.u0; this.u0 = tmp;
    tmp = this.v; this.v = this.v0; this.v0 = tmp;
    this.project();

    this.advect(this.r0, this.r, this.u, this.v, dt, 0.988);
    this.advect(this.g0, this.g, this.u, this.v, dt, 0.988);
    this.advect(this.b0, this.b, this.u, this.v, dt, 0.988);
    tmp = this.r; this.r = this.r0; this.r0 = tmp;
    tmp = this.g; this.g = this.g0; this.g0 = tmp;
    tmp = this.b; this.b = this.b0; this.b0 = tmp;
  }

  renderTo(buf: RasterBuffers, emptyPixel: number, dark: boolean): void {
    const { w, h, color, lum } = buf;
    const sw = this.w;
    const sh = this.h;
    for (let y = 0; y < h; y++) {
      const sy = Math.min(sh - 1, Math.floor((y * sh) / h));
      const sRow = sy * sw;
      const dRow = y * w;
      for (let x = 0; x < w; x++) {
        const sx = Math.min(sw - 1, Math.floor((x * sw) / w));
        const si = sRow + sx;
        const rr = this.r[si]!;
        const gg = this.g[si]!;
        const bb = this.b[si]!;
        const mag = (rr + gg + bb) / (255 * 3);
        const cutoff = dark ? 0.045 : 0.075;
        if (mag < cutoff) {
          color[dRow + x] = emptyPixel;
          lum[dRow + x] = 0;
        } else {
          if (dark) {
            color[dRow + x] = packRgb(rr, gg, bb);
          } else {
            const peak = Math.max(rr, gg, bb, 1);
            const satR = (rr / peak) * 215;
            const satG = (gg / peak) * 195;
            const satB = (bb / peak) * 225;
            const alpha = Math.min(1, (mag - cutoff) * 2.4);
            color[dRow + x] = packRgb(
              232 + (satR * 0.72 - 232) * alpha,
              236 + (satG * 0.68 - 236) * alpha,
              244 + (satB * 0.82 - 244) * alpha,
            );
          }
          lum[dRow + x] = Math.min(1, mag * 1.4);
        }
      }
    }
  }
}
