import type { RasterBuffers } from './mesh3d.ts';

const MAP = [
  '1111111111111111',
  '1000001000000001',
  '1022001003330001',
  '1020000003000201',
  '1000001000000201',
  '1003301110022201',
  '1003000000000001',
  '1000002000300001',
  '1020002000300101',
  '1022000000000101',
  '1000001100220001',
  '1111111111111111',
];

function packRgb(r: number, g: number, b: number): number {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  return (cr << 16) | (cg << 8) | cb;
}

export class MazeGame {
  px = 1.6;
  py = 4.5;
  angle = 0.08;

  private isWall(x: number, y: number): number {
    const mx = Math.floor(x);
    const my = Math.floor(y);
    if (my < 0 || my >= MAP.length || mx < 0 || mx >= MAP[0]!.length) return 1;
    return Number(MAP[my]![mx]!);
  }

  move(forward: number, strafe: number): void {
    const dx = Math.cos(this.angle) * forward - Math.sin(this.angle) * strafe;
    const dy = Math.sin(this.angle) * forward + Math.cos(this.angle) * strafe;
    const nx = this.px + dx;
    const ny = this.py + dy;
    if (this.isWall(nx + Math.sign(dx) * 0.2, this.py) === 0) this.px = nx;
    if (this.isWall(this.px, ny + Math.sign(dy) * 0.2) === 0) this.py = ny;
  }

  turn(delta: number): void {
    this.angle += delta;
  }

  renderTo(buf: RasterBuffers, time: number, dark: boolean): void {
    const { w, h, color, lum } = buf;
    const fov = 1.05;
    const halfH = h * 0.5;
    const flicker = 0.92 + 0.08 * Math.sin(time * 9.3) * Math.cos(time * 4.7);

    for (let x = 0; x < w; x++) {
      const rayAngle = this.angle - fov * 0.5 + ((x + 0.5) / w) * fov;
      const rdx = Math.cos(rayAngle);
      const rdy = Math.sin(rayAngle);

      let mapX = Math.floor(this.px);
      let mapY = Math.floor(this.py);
      const deltaX = Math.abs(1 / (rdx || 1e-6));
      const deltaY = Math.abs(1 / (rdy || 1e-6));
      const stepX = rdx < 0 ? -1 : 1;
      const stepY = rdy < 0 ? -1 : 1;
      let sideX = rdx < 0 ? (this.px - mapX) * deltaX : (mapX + 1 - this.px) * deltaX;
      let sideY = rdy < 0 ? (this.py - mapY) * deltaY : (mapY + 1 - this.py) * deltaY;

      let hit = 0;
      let side = 0;
      for (let i = 0; i < 32; i++) {
        if (sideX < sideY) {
          sideX += deltaX;
          mapX += stepX;
          side = 0;
        } else {
          sideY += deltaY;
          mapY += stepY;
          side = 1;
        }
        hit = this.isWall(mapX, mapY);
        if (hit > 0) break;
      }

      const rawDist = side === 0 ? sideX - deltaX : sideY - deltaY;
      const dist = Math.max(0.12, rawDist * Math.cos(rayAngle - this.angle));
      const wallH = Math.floor(h / dist);
      const drawStart = Math.max(0, Math.floor(halfH - wallH * 0.5));
      const drawEnd = Math.min(h - 1, Math.floor(halfH + wallH * 0.5));

      let wallX = side === 0 ? this.py + rawDist * rdy : this.px + rawDist * rdx;
      wallX -= Math.floor(wallX);
      const texX = Math.floor(wallX * 16) & 15;
      const fog = Math.max(0.14, Math.min(1, (1.5 / (1 + dist * 0.34)) * flicker));
      const sideDim = side === 1 ? 0.74 : 1.0;

      for (let y = 0; y < drawStart; y++) {
        const t = 1 - y / Math.max(1, halfH);
        color[y * w + x] = dark
          ? packRgb(14 + 22 * t, 18 + 26 * t, 34 + 38 * t)
          : packRgb(198 + 32 * t, 208 + 28 * t, 224 + 22 * t);
        lum[y * w + x] = 0.08;
      }

      for (let y = drawStart; y <= drawEnd; y++) {
        const v = (y - (halfH - wallH * 0.5)) / Math.max(1, wallH);
        const texY = Math.floor(v * 16) & 15;
        const brickMortar = texY === 0 || texY === 8 || ((texX + ((texY >> 3) * 8)) & 15) === 0 ? 0.58 : 1;
        const shade = fog * sideDim * brickMortar;
        let r = 0, g = 0, b = 0;
        if (hit === 1) {
          r = 122 * shade; g = 148 * shade; b = 198 * shade;
        } else if (hit === 2) {
          r = 228 * shade; g = 126 * shade; b = 68 * shade;
        } else {
          r = 78 * shade; g = 188 * shade; b = 158 * shade;
        }
        color[y * w + x] = packRgb(r, g, b);
        lum[y * w + x] = Math.min(1, shade);
      }

      for (let y = drawEnd + 1; y < h; y++) {
        const t = (y - halfH) / Math.max(1, halfH);
        color[y * w + x] = dark
          ? packRgb(22 + 34 * t, 26 + 32 * t, 42 + 40 * t)
          : packRgb(132 + 54 * t, 138 + 52 * t, 156 + 48 * t);
        lum[y * w + x] = 0.14 * t;
      }
    }

    const mmW = MAP[0]!.length;
    const mmH = MAP.length;
    if (w >= mmW + 4 && h >= mmH + 4) {
      for (let my = 0; my < mmH; my++) {
        for (let mx = 0; mx < mmW; mx++) {
          const cell = MAP[my]![mx]!;
          const idx = (my + 2) * w + (mx + 2);
          color[idx] = cell === '0' ? packRgb(18, 22, 34) : cell === '2' ? packRgb(235, 134, 68) : packRgb(118, 152, 212);
          lum[idx] = cell === '0' ? 0.1 : 0.7;
        }
      }
      const pIdx = (Math.floor(this.py) + 2) * w + (Math.floor(this.px) + 2);
      if (pIdx >= 0 && pIdx < color.length) {
        color[pIdx] = packRgb(255, 240, 120);
        lum[pIdx] = 1;
      }
    }
  }
}
