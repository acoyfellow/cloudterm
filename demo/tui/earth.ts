import type { RasterBuffers } from './mesh3d.ts';

const LAND_ROWS = [
  '........................................................................',
  '.............#######........#####.......................................',
  '.........###############....#######...............###############.......',
  '.......###################...#####.........########################.....',
  '......####################....###........###########################....',
  '.......##################...............#############################...',
  '........################..............################################..',
  '.........##############..............##################################.',
  '..........############...............#################################..',
  '...........##########.................###############################...',
  '............########...................#############################....',
  '.............######...........#####.....###########################.....',
  '..............####...........#######.....#########################......',
  '...............###..........#########.....#######################.......',
  '................##..........##########.....#####################........',
  '.................###........###########.....###################.........',
  '..................####......############.....#################..........',
  '...................#####.....###########......###############...........',
  '....................#####....##########........######..#####............',
  '....................######....########..........####....###.............',
  '.....................#####....#######............##......##.............',
  '.....................#####....######......................##............',
  '......................####....#####........................##...........',
  '......................####....####......................................',
  '.......................###....###...........................######......',
  '.......................##.....##...........................########.....',
  '.......................##..................................########.....',
  '.......................#....................................######......',
  '.............................................................####.......',
  '........................................................................',
];

const POPS: readonly { code: string; lat: number; lon: number }[] = [
  { code: 'SFO', lat: 37.7, lon: -122.4 },
  { code: 'ORD', lat: 41.8, lon: -87.6 },
  { code: 'IAD', lat: 38.9, lon: -77.0 },
  { code: 'GRU', lat: -23.5, lon: -46.6 },
  { code: 'LHR', lat: 51.5, lon: -0.1 },
  { code: 'FRA', lat: 50.1, lon: 8.6 },
  { code: 'JNB', lat: -26.2, lon: 28.0 },
  { code: 'DXB', lat: 25.2, lon: 55.2 },
  { code: 'BOM', lat: 19.0, lon: 72.8 },
  { code: 'SIN', lat: 1.3, lon: 103.8 },
  { code: 'NRT', lat: 35.6, lon: 139.7 },
  { code: 'SYD', lat: -33.8, lon: 151.2 },
];

const ARCS: readonly [number, number][] = [
  [0, 2], [2, 4], [4, 5], [5, 7], [7, 9], [9, 10],
  [10, 0], [2, 3], [4, 6], [8, 9], [9, 11], [1, 4],
];

const POP_XYZ = POPS.map((p) => {
  const lat = (p.lat * Math.PI) / 180;
  const lon = (p.lon * Math.PI) / 180;
  return [
    Math.cos(lat) * Math.sin(lon),
    Math.sin(lat),
    Math.cos(lat) * Math.cos(lon),
  ] as const;
});

function isLand(lat: number, lon: number): boolean {
  const row = Math.floor(((Math.PI * 0.5 - lat) / Math.PI) * LAND_ROWS.length);
  if (row < 0 || row >= LAND_ROWS.length) return false;
  let u = (lon + Math.PI) / (Math.PI * 2);
  u = u - Math.floor(u);
  const col = Math.floor(u * 72);
  return LAND_ROWS[row]![col] === '#';
}

function packRgb(r: number, g: number, b: number): number {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  return (cr << 16) | (cg << 8) | cb;
}

export interface GlobeTheme {
  dark: boolean;
  bgTop: [number, number, number];
  bgBot: [number, number, number];
  ocean: [number, number, number];
  land: [number, number, number];
  rim: [number, number, number];
  beacon: [number, number, number];
  arc: [number, number, number];
}

export const EMPTY_PIXEL = 0xffffffff;

export function renderEarth(
  buf: RasterBuffers,
  yaw: number,
  pitch: number,
  zoom: number,
  time: number,
  theme: GlobeTheme,
): void {
  const { w, h, zbuf, color, lum } = buf;
  zbuf.fill(-1e9);
  color.fill(EMPTY_PIXEL);
  lum.fill(0);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const radius = Math.min(w, h) * 0.42 * zoom;
  const invR = 1 / Math.max(1, radius);
  const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch), sinP = Math.sin(pitch);

  const lx = 0.54, ly = 0.44, lz = 0.72;

  for (let y = 0; y < h; y++) {
    const ny = (cy - (y + 0.5)) * invR;
    const row = y * w;

    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5 - cx) * invR;
      const d2 = nx * nx + ny * ny;
      if (d2 > 1) continue;

      const nz = Math.sqrt(1 - d2);
      zbuf[row + x] = nz;

      const py = ny * cosP + nz * sinP;
      const pz1 = -ny * sinP + nz * cosP;
      const px = nx * cosY - pz1 * sinY;
      const pz = nx * sinY + pz1 * cosY;

      const lat = Math.asin(Math.max(-1, Math.min(1, py)));
      const lon = Math.atan2(px, pz);
      const land = isLand(lat, lon);

      const gridLat = Math.abs(((lat * 6) / Math.PI) % 1);
      const gridLon = Math.abs((((lon + Math.PI) * 12) / (Math.PI * 2)) % 1);
      const graticule = !land && (gridLat < 0.045 || gridLon < 0.045) ? 0.08 : 0;

      const ndl = nx * lx + ny * ly + nz * lz;
      const wrap = Math.max(0, Math.min(1, (ndl + 0.36) / 1.36));
      const shade = 0.28 + 0.72 * wrap;
      const rim = Math.pow(1 - nz, 2.2) * (theme.dark ? 0.55 : 0.3);

      const base = land ? theme.land : theme.ocean;
      const r = base[0] * shade + theme.rim[0] * (rim + graticule);
      const g = base[1] * shade + theme.rim[1] * (rim + graticule);
      const b = base[2] * shade + theme.rim[2] * (rim + graticule);

      color[row + x] = packRgb(r, g, b);
      lum[row + x] = (land ? 0.58 : 0.24) * shade + rim * 0.4;
    }
  }

  const project = (vx: number, vy: number, vz: number): [number, number, number] => {
    const x1 = vx * cosY + vz * sinY;
    const z1 = -vx * sinY + vz * cosY;
    const y2 = vy * cosP - z1 * sinP;
    const z2 = vy * sinP + z1 * cosP;
    return [cx + x1 * radius, cy - y2 * radius, z2];
  };

  for (let a = 0; a < ARCS.length; a++) {
    const [ia, ib] = ARCS[a]!;
    const p0 = POP_XYZ[ia]!;
    const p1 = POP_XYZ[ib]!;
    const pulse = (time * 0.45 + a * 0.23) % 1;
    const steps = 28;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const lift = 1 + Math.sin(f * Math.PI) * 0.24;
      let vx = p0[0] + (p1[0] - p0[0]) * f;
      let vy = p0[1] + (p1[1] - p0[1]) * f;
      let vz = p0[2] + (p1[2] - p0[2]) * f;
      const len = Math.hypot(vx, vy, vz) || 1;
      vx = (vx / len) * lift;
      vy = (vy / len) * lift;
      vz = (vz / len) * lift;
      const [sx, sy, sz] = project(vx, vy, vz);
      if (sz < -0.1) continue;
      const ix = sx | 0;
      const iy = sy | 0;
      if (ix < 0 || ix >= w || iy < 0 || iy >= h) continue;
      const idx = iy * w + ix;
      if (sz + 0.02 < zbuf[idx]!) continue;
      const head = Math.max(0, 1 - Math.abs(f - pulse) * 7.5);
      const intensity = 0.42 + 0.58 * head;
      zbuf[idx] = sz + 0.02;
      color[idx] = packRgb(
        theme.arc[0] * intensity + theme.beacon[0] * head * 0.5,
        theme.arc[1] * intensity + theme.beacon[1] * head * 0.5,
        theme.arc[2] * intensity + theme.beacon[2] * head * 0.5,
      );
      lum[idx] = 0.85 + 0.15 * head;
    }
  }

  const beaconCol = packRgb(theme.beacon[0], theme.beacon[1], theme.beacon[2]);
  for (let i = 0; i < POP_XYZ.length; i++) {
    const p = POP_XYZ[i]!;
    const [sx, sy, sz] = project(p[0] * 1.01, p[1] * 1.01, p[2] * 1.01);
    if (sz < 0.05) continue;
    const ix = Math.round(sx);
    const iy = Math.round(sy);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > 1) continue;
        const px = ix + dx;
        const py = iy + dy;
        if (px < 0 || px >= w || py < 0 || py >= h) continue;
        const idx = py * w + px;
        zbuf[idx] = sz + 0.05;
        color[idx] = beaconCol;
        lum[idx] = 1;
      }
    }
  }
}
