import type { RasterBuffers } from './mesh3d.ts';

function packRgb(r: number, g: number, b: number): number {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  return (cr << 16) | (cg << 8) | cb;
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function mapBlobOnly(px: number, py: number, pz: number, t: number): number {
  const b1 = Math.hypot(px - Math.sin(t * 1.1) * 0.72, py - (0.55 + Math.cos(t * 1.4) * 0.22), pz - Math.cos(t * 0.9) * 0.52) - 0.44;
  const b2 = Math.hypot(px + Math.cos(t * 0.85) * 0.68, py - (0.48 + Math.sin(t * 1.2) * 0.26), pz + Math.sin(t * 1.05) * 0.56) - 0.38;
  const b3 = Math.hypot(px - Math.sin(t * 0.7 + 2.1) * 0.42, py - (0.82 + Math.sin(t * 1.7) * 0.2), pz + Math.cos(t * 1.3) * 0.44) - 0.34;
  const core = Math.hypot(px, py - 0.52, pz) - 0.42;
  return smin(smin(b1, b2, 0.55), smin(b3, core, 0.55), 0.52);
}

function mapMetaballs(px: number, py: number, pz: number, t: number): [number, number] {
  const blob = mapBlobOnly(px, py, pz, t);
  const floor = py + 0.18;
  return blob < floor ? [blob, 1] : [floor, 2];
}

function softShadow(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, t: number): number {
  let res = 1;
  let dist = 0.06;
  for (let i = 0; i < 16; i++) {
    const h = mapBlobOnly(ox + dx * dist, oy + dy * dist, oz + dz * dist, t);
    if (h < 0.004) return 0.18;
    const s = (5.5 * h) / dist;
    if (s < res) res = s;
    dist += Math.max(0.04, h);
    if (dist > 4.5) break;
  }
  return Math.max(0.18, Math.min(1, res));
}

function calcNormalMeta(px: number, py: number, pz: number, t: number): [number, number, number] {
  const e = 0.004;
  const dx = mapMetaballs(px + e, py, pz, t)[0] - mapMetaballs(px - e, py, pz, t)[0];
  const dy = mapMetaballs(px, py + e, pz, t)[0] - mapMetaballs(px, py - e, pz, t)[0];
  const dz = mapMetaballs(px, py, pz + e, t)[0] - mapMetaballs(px, py, pz - e, t)[0];
  const l = Math.hypot(dx, dy, dz) || 1;
  return [dx / l, dy / l, dz / l];
}

export function renderRaymarch(
  buf: RasterBuffers,
  yaw: number,
  pitch: number,
  zoom: number,
  time: number,
  dark: boolean,
  emptyPixel: number,
): void {
  const { w, h, color, lum } = buf;
  const distCam = 3.25 / Math.max(0.45, zoom);
  const elev = Math.max(0.08, Math.min(0.85, pitch * 0.55 + 0.16));
  const cp = Math.cos(elev);
  const sp = Math.sin(elev);
  const rox = Math.sin(yaw) * cp * distCam;
  const roy = 0.32 + sp * distCam;
  const roz = Math.cos(yaw) * cp * distCam;

  let fx = -rox, fy = 0.42 - roy, fz = -roz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = -fy * rz;
  const uy = fx * rz - fz * rx;
  const uz = fy * rx;

  const lx = 0.57, ly = 0.72, lz = 0.39;
  const aspect = w / Math.max(1, h);

  for (let y = 0; y < h; y++) {
    const sy = 1 - ((y + 0.5) / h) * 2;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const sx = (((x + 0.5) / w) * 2 - 1) * aspect;
      let rdx = fx * 1.45 + rx * sx + ux * sy;
      let rdy = fy * 1.45 + uy * sy;
      let rdz = fz * 1.45 + rz * sx + uz * sy;
      const rdl = Math.hypot(rdx, rdy, rdz) || 1;
      rdx /= rdl; rdy /= rdl; rdz /= rdl;

      let d = 0;
      let mat = 0;
      for (let i = 0; i < 36; i++) {
        const hit = mapMetaballs(rox + rdx * d, roy + rdy * d, roz + rdz * d, time);
        if (hit[0] < 0.008) {
          mat = hit[1];
          break;
        }
        d += hit[0];
        if (d > 10) break;
      }

      if (mat === 0) {
        color[row + x] = emptyPixel;
        lum[row + x] = 0;
        continue;
      }

      const px = rox + rdx * d;
      const py = roy + rdy * d;
      const pz = roz + rdz * d;
      const [nx, ny, nz] = mat === 2 ? [0, 1, 0] : calcNormalMeta(px, py, pz, time);
      const diff = Math.max(0, nx * lx + ny * ly + nz * lz);
      const sh = softShadow(px + nx * 0.02, py + ny * 0.02, pz + nz * 0.02, lx, ly, lz, time);
      const ao = Math.max(0.25, Math.min(1, mapMetaballs(px + nx * 0.14, py + ny * 0.14, pz + nz * 0.14, time)[0] / 0.14));

      let r = 0, g = 0, b = 0;
      if (mat === 2) {
        const rad = Math.hypot(px, pz);
        if (rad > 2.35) {
          color[row + x] = emptyPixel;
          lum[row + x] = 0;
          continue;
        }
        const edgeFade = Math.max(0, Math.min(1, (2.35 - rad) / 0.55));
        const chk = ((Math.floor(px * 1.6) + Math.floor(pz * 1.6)) & 1) === 0 ? 1 : 0.74;
        const rrx = rdx;
        const rry = -rdy;
        const rrz = rdz;
        let rd2 = 0.04;
        let reflHit = false;
        for (let k = 0; k < 20; k++) {
          const h2 = mapBlobOnly(px + rrx * rd2, py + 0.02 + rry * rd2, pz + rrz * rd2, time);
          if (h2 < 0.014) {
            reflHit = true;
            break;
          }
          rd2 += Math.max(0.04, h2);
          if (rd2 > 5) break;
        }
        const light = (0.34 + 0.66 * diff * sh) * ao * chk;
        if (dark) {
          const br = 24, bg = 30, bb = 50;
          const fr = 64 * light + (reflHit ? 128 * sh : 0);
          const fg = 82 * light + (reflHit ? 82 * sh : 0);
          const fb = 126 * light + (reflHit ? 68 * sh : 0);
          r = br + (fr - br) * edgeFade;
          g = bg + (fg - bg) * edgeFade;
          b = bb + (fb - bb) * edgeFade;
        } else {
          const br = 224, bg = 228, bb = 238;
          const fr = 178 * light + (reflHit ? 54 : 0);
          const fg = 186 * light + (reflHit ? 28 : 0);
          const fb = 204 * light + (reflHit ? 18 : 0);
          r = br + (fr - br) * edgeFade;
          g = bg + (fg - bg) * edgeFade;
          b = bb + (fb - bb) * edgeFade;
        }
        color[row + x] = packRgb(r, g, b);
        lum[row + x] = Math.min(1, light * edgeFade);
      } else {
        const rim = Math.pow(Math.max(0, 1 - Math.abs(nx * rdx + ny * rdy + nz * rdz)), 2.4);
        const shade = (0.22 + 0.78 * diff * sh) * ao;
        r = (232 * shade + (dark ? 110 : 60) * rim);
        g = (128 * shade + (dark ? 175 : 95) * rim);
        b = (78 * shade + (dark ? 255 : 165) * rim);
        color[row + x] = packRgb(r, g, b);
        lum[row + x] = Math.min(1, shade + rim * 0.4);
      }
    }
  }
}

function mandelbulbDE(px: number, py: number, pz: number): [number, number] {
  let zx = px, zy = py, zz = pz;
  let dr = 1;
  let r = 0;
  let trap = 1e9;
  for (let i = 0; i < 6; i++) {
    r = Math.hypot(zx, zy, zz);
    if (r < trap) trap = r;
    if (r > 2.2) break;
    const theta = Math.acos(Math.max(-1, Math.min(1, zz / (r || 1e-6)))) * 8;
    const phi = Math.atan2(zy, zx) * 8;
    const r7 = r * r * r * r * r * r * r;
    dr = r7 * 8 * dr + 1;
    const zr = r7 * r;
    const st = Math.sin(theta);
    zx = zr * st * Math.cos(phi) + px;
    zy = zr * st * Math.sin(phi) + py;
    zz = zr * Math.cos(theta) + pz;
  }
  return [(0.5 * Math.log(Math.max(r, 1e-6)) * r) / dr, trap];
}

export function renderMandelbulb(
  buf: RasterBuffers,
  yaw: number,
  pitch: number,
  zoom: number,
  dark: boolean,
  emptyPixel: number,
): void {
  const { w, h, color, lum } = buf;
  const distCam = 2.55 / Math.max(0.45, zoom);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const rox = Math.sin(yaw) * cp * distCam;
  const roy = sp * distCam;
  const roz = Math.cos(yaw) * cp * distCam;

  let fx = -rox, fy = -roy, fz = -roz;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl; rz /= rl;
  const ux = -fy * rz;
  const uy = fx * rz - fz * rx;
  const uz = fy * rx;

  const aspect = w / Math.max(1, h);

  for (let y = 0; y < h; y++) {
    const sy = 1 - ((y + 0.5) / h) * 2;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const sx = (((x + 0.5) / w) * 2 - 1) * aspect;
      let rdx = fx * 1.55 + rx * sx + ux * sy;
      let rdy = fy * 1.55 + uy * sy;
      let rdz = fz * 1.55 + rz * sx + uz * sy;
      const rdl = Math.hypot(rdx, rdy, rdz) || 1;
      rdx /= rdl; rdy /= rdl; rdz /= rdl;

      let d = 0;
      let steps = 0;
      let trap = 1;
      let hit = false;
      for (let i = 0; i < 36; i++) {
        steps = i;
        const [de, tr] = mandelbulbDE(rox + rdx * d, roy + rdy * d, roz + rdz * d);
        trap = tr;
        if (de < 0.0028) {
          hit = true;
          break;
        }
        d += de;
        if (d > 5.0) break;
      }

      if (!hit) {
        color[row + x] = emptyPixel;
        lum[row + x] = 0;
        continue;
      }

      const px = rox + rdx * d;
      const py = roy + rdy * d;
      const pz = roz + rdz * d;
      const eps = 0.003;
      const nx = mandelbulbDE(px + eps, py, pz)[0] - mandelbulbDE(px - eps, py, pz)[0];
      const ny = mandelbulbDE(px, py + eps, pz)[0] - mandelbulbDE(px, py - eps, pz)[0];
      const nz = mandelbulbDE(px, py, pz + eps)[0] - mandelbulbDE(px, py, pz - eps)[0];
      const nl = Math.hypot(nx, ny, nz) || 1;
      const nnx = nx / nl, nny = ny / nl, nnz = nz / nl;
      const diff = Math.max(0, nnx * 0.56 + nny * 0.68 + nnz * 0.47);
      const rim = Math.pow(Math.max(0, 1 - Math.abs(nnx * rdx + nny * rdy + nnz * rdz)), 2.2);
      const ao = Math.max(0.18, 1 - steps / 34);
      const shade = (0.24 + 0.76 * diff) * ao;
      const t = Math.min(1, Math.max(0, trap));
      const r = (dark ? 96 + 158 * t : 68 + 166 * t) * shade + (dark ? 130 : 88) * rim;
      const g = (dark ? 132 + 114 * (1 - Math.abs(t - 0.45) * 1.8) : 84 + 112 * (1 - t * 0.7)) * shade + (dark ? 185 : 122) * rim;
      const b = (dark ? 245 - 88 * t : 162 + 64 * (1 - t)) * shade + (dark ? 250 : 175) * rim;
      color[row + x] = packRgb(r, g, b);
      lum[row + x] = Math.min(1, shade + rim * 0.35);
    }
  }
}
