export interface Mesh3D {
  name: string;
  verts: Float32Array;
  tris: Uint32Array;
  normals: Float32Array;
}

function finalizeMesh(name: string, verts: number[], tris: number[]): Mesh3D {
  const vCount = Math.floor(verts.length / 3);
  if (vCount === 0 || tris.length < 3) {
    return createTorusMesh();
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < verts.length; i += 3) {
    const x = verts[i]!, y = verts[i + 1]!, z = verts[i + 2]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  let maxR = 1e-6;
  const outV = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const x = verts[i * 3]! - cx;
    const y = verts[i * 3 + 1]! - cy;
    const z = verts[i * 3 + 2]! - cz;
    const r = Math.hypot(x, y, z);
    if (r > maxR) maxR = r;
    outV[i * 3] = x;
    outV[i * 3 + 1] = y;
    outV[i * 3 + 2] = z;
  }
  const invR = 1 / maxR;
  for (let i = 0; i < outV.length; i++) outV[i] = outV[i]! * invR;

  const maxTris = 8000;
  const rawTriCount = Math.floor(tris.length / 3);
  const step = rawTriCount > maxTris ? Math.ceil(rawTriCount / maxTris) : 1;
  const keptCount = Math.ceil(rawTriCount / step);
  const outT = new Uint32Array(keptCount * 3);
  const outN = new Float32Array(keptCount * 3);
  let tOut = 0;
  for (let t = 0; t < rawTriCount; t += step) {
    const a = tris[t * 3]!;
    const b = tris[t * 3 + 1]!;
    const c = tris[t * 3 + 2]!;
    if (a >= vCount || b >= vCount || c >= vCount) continue;
    outT[tOut * 3] = a;
    outT[tOut * 3 + 1] = b;
    outT[tOut * 3 + 2] = c;
    const ax = outV[a * 3]!, ay = outV[a * 3 + 1]!, az = outV[a * 3 + 2]!;
    const ux = outV[b * 3]! - ax, uy = outV[b * 3 + 1]! - ay, uz = outV[b * 3 + 2]! - az;
    const vx = outV[c * 3]! - ax, vy = outV[c * 3 + 1]! - ay, vz = outV[c * 3 + 2]! - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    outN[tOut * 3] = nx / nl;
    outN[tOut * 3 + 1] = ny / nl;
    outN[tOut * 3 + 2] = nz / nl;
    tOut++;
  }
  return {
    name,
    verts: outV,
    tris: outT.subarray(0, tOut * 3),
    normals: outN.subarray(0, tOut * 3),
  };
}

export function parseObj(text: string, name = 'model.obj'): Mesh3D {
  const verts: number[] = [];
  const tris: number[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line.length < 3 || line.startsWith('#')) continue;
    if (line.startsWith('v ')) {
      const parts = line.split(' ').filter(Boolean);
      if (parts.length >= 4) {
        const x = Number(parts[1]);
        const y = Number(parts[2]);
        const z = Number(parts[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          verts.push(x, y, z);
        }
      }
    } else if (line.startsWith('f ')) {
      const parts = line.split(' ').filter(Boolean);
      const vCount = verts.length / 3;
      const idx: number[] = [];
      for (let k = 1; k < parts.length; k++) {
        const raw = Number(parts[k]!.split('/')[0]);
        if (!Number.isFinite(raw) || raw === 0) continue;
        idx.push(raw > 0 ? raw - 1 : vCount + raw);
      }
      for (let k = 1; k + 1 < idx.length; k++) {
        tris.push(idx[0]!, idx[k]!, idx[k + 1]!);
      }
    }
  }
  return finalizeMesh(name, verts, tris);
}

export function parseStl(buf: ArrayBuffer, name = 'model.stl'): Mesh3D {
  const bytes = new Uint8Array(buf);
  const head = new TextDecoder().decode(bytes.subarray(0, Math.min(256, bytes.length)));
  const isBinary = bytes.byteLength >= 84 && (() => {
    const view = new DataView(buf);
    const triCount = view.getUint32(80, true);
    return 84 + triCount * 50 === bytes.byteLength;
  })();

  const verts: number[] = [];
  const tris: number[] = [];
  if (isBinary) {
    const view = new DataView(buf);
    const count = view.getUint32(80, true);
    for (let i = 0; i < count; i++) {
      const off = 84 + i * 50 + 12;
      const base = verts.length / 3;
      for (let k = 0; k < 3; k++) {
        const o = off + k * 12;
        verts.push(view.getFloat32(o, true), view.getFloat32(o + 4, true), view.getFloat32(o + 8, true));
      }
      tris.push(base, base + 1, base + 2);
    }
    return finalizeMesh(name, verts, tris);
  }
  if (head.includes('solid')) {
    const full = new TextDecoder().decode(bytes);
    const lines = full.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!.trim();
      if (!line.startsWith('vertex ')) continue;
      const parts = line.split(' ').filter(Boolean);
      if (parts.length >= 4) {
        verts.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
      }
    }
    const vCount = Math.floor(verts.length / 3);
    for (let i = 0; i + 2 < vCount; i += 3) tris.push(i, i + 1, i + 2);
  }
  return finalizeMesh(name, verts, tris);
}

export function createTorusMesh(): Mesh3D {
  const segU = 36;
  const segV = 20;
  const R = 0.68;
  const r = 0.28;
  const verts: number[] = [];
  const tris: number[] = [];
  for (let i = 0; i < segU; i++) {
    const u = (i / segU) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j < segV; j++) {
      const v = (j / segV) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const rad = R + r * cv;
      verts.push(rad * cu, r * sv, rad * su);
    }
  }
  for (let i = 0; i < segU; i++) {
    const ni = (i + 1) % segU;
    for (let j = 0; j < segV; j++) {
      const nj = (j + 1) % segV;
      const a = i * segV + j;
      const b = ni * segV + j;
      const c = ni * segV + nj;
      const d = i * segV + nj;
      tris.push(a, b, c, a, c, d);
    }
  }
  return finalizeMesh('torus', verts, tris);
}

export function createKnotMesh(): Mesh3D {
  const segU = 72;
  const segV = 14;
  const tubeR = 0.2;
  const verts: number[] = [];
  const tris: number[] = [];
  const sample = (t: number): [number, number, number] => [
    Math.sin(t) + 2 * Math.sin(2 * t),
    Math.cos(t) - 2 * Math.cos(2 * t),
    -Math.sin(3 * t),
  ];
  for (let i = 0; i < segU; i++) {
    const t = (i / segU) * Math.PI * 2;
    const [px, py, pz] = sample(t);
    const [nx, ny, nz] = sample(t + 0.01);
    let tx = nx - px, ty = ny - py, tz = nz - pz;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    let bx = ty * 0 - tz * 1, by = tz * 0 - tx * 0, bz = tx * 1 - ty * 0;
    if (Math.hypot(bx, by, bz) < 0.01) { bx = 1; by = 0; bz = 0; }
    const bl = Math.hypot(bx, by, bz) || 1;
    bx /= bl; by /= bl; bz /= bl;
    const ux = ty * bz - tz * by;
    const uy = tz * bx - tx * bz;
    const uz = tx * by - ty * bx;
    for (let j = 0; j < segV; j++) {
      const v = (j / segV) * Math.PI * 2;
      const cv = Math.cos(v) * tubeR;
      const sv = Math.sin(v) * tubeR;
      verts.push(px + bx * cv + ux * sv, py + by * cv + uy * sv, pz + bz * cv + uz * sv);
    }
  }
  for (let i = 0; i < segU; i++) {
    const ni = (i + 1) % segU;
    for (let j = 0; j < segV; j++) {
      const nj = (j + 1) % segV;
      const a = i * segV + j;
      const b = ni * segV + j;
      const c = ni * segV + nj;
      const d = i * segV + nj;
      tris.push(a, b, c, a, c, d);
    }
  }
  return finalizeMesh('knot', verts, tris);
}

export interface RasterBuffers {
  w: number;
  h: number;
  zbuf: Float32Array;
  color: Uint32Array;
  lum: Float32Array;
}

export function ensureBuffers(prev: RasterBuffers | null, w: number, h: number): RasterBuffers {
  if (prev && prev.w === w && prev.h === h) return prev;
  const n = Math.max(1, w * h);
  return {
    w,
    h,
    zbuf: new Float32Array(n),
    color: new Uint32Array(n),
    lum: new Float32Array(n),
  };
}

export interface Palette3D {
  bgTop: [number, number, number];
  bgBot: [number, number, number];
  base: [number, number, number];
  shadow: [number, number, number];
  accent: [number, number, number];
}

function packRgb(r: number, g: number, b: number): number {
  const cr = r < 0 ? 0 : r > 255 ? 255 : r | 0;
  const cg = g < 0 ? 0 : g > 255 ? 255 : g | 0;
  const cb = b < 0 ? 0 : b > 255 ? 255 : b | 0;
  return (cr << 16) | (cg << 8) | cb;
}

export function rasterizeMesh(
  mesh: Mesh3D,
  buf: RasterBuffers,
  yaw: number,
  pitch: number,
  zoom: number,
  pal: Palette3D,
): void {
  const { w, h, zbuf, color, lum } = buf;
  zbuf.fill(-1e9);
  color.fill(0xffffffff);
  lum.fill(0);

  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const scale = Math.min(w, h) * 0.44 * zoom;
  const cx = w * 0.5;
  const cyScreen = h * 0.5;
  const camDist = 3.0;

  const vCount = mesh.verts.length / 3;
  const px = new Float32Array(vCount);
  const py = new Float32Array(vCount);
  const pz = new Float32Array(vCount);

  for (let i = 0; i < vCount; i++) {
    const x0 = mesh.verts[i * 3]!;
    const y0 = mesh.verts[i * 3 + 1]!;
    const z0 = mesh.verts[i * 3 + 2]!;
    const x1 = x0 * cy + z0 * sy;
    const z1 = -x0 * sy + z0 * cy;
    const y2 = y0 * cp - z1 * sp;
    const z2 = y0 * sp + z1 * cp;
    const persp = camDist / Math.max(0.4, camDist - z2);
    px[i] = cx + x1 * scale * persp;
    py[i] = cyScreen - y2 * scale * persp;
    pz[i] = z2;
  }

  const lx = 0.52, ly = 0.68, lz = 0.52;
  const triCount = mesh.tris.length / 3;
  for (let t = 0; t < triCount; t++) {
    const a = mesh.tris[t * 3]!;
    const b = mesh.tris[t * 3 + 1]!;
    const c = mesh.tris[t * 3 + 2]!;
    const ax = px[a]!, ay = py[a]!, az = pz[a]!;
    const bx = px[b]!, by = py[b]!, bz = pz[b]!;
    const cxp = px[c]!, cyp = py[c]!, czp = pz[c]!;

    const area = (bx - ax) * (cyp - ay) - (by - ay) * (cxp - ax);
    if (Math.abs(area) < 0.01) continue;

    const nx0 = mesh.normals[t * 3]!;
    const ny0 = mesh.normals[t * 3 + 1]!;
    const nz0 = mesh.normals[t * 3 + 2]!;
    const nx1 = nx0 * cy + nz0 * sy;
    const nz1 = -nx0 * sy + nz0 * cy;
    const ny2 = ny0 * cp - nz1 * sp;
    const nz2 = ny0 * sp + nz1 * cp;

    const sign = nz2 < 0 ? -1 : 1;
    const ndl = (nx1 * lx + ny2 * ly + nz2 * lz) * sign;
    const wrap = Math.max(0, Math.min(1, (ndl + 0.42) / 1.42));
    const hemi = 0.5 + 0.5 * (ny2 * sign);
    const shade = Math.max(0.08, Math.min(1, 0.22 + 0.64 * wrap + 0.14 * hemi));

    const r = pal.shadow[0] + (pal.base[0] - pal.shadow[0]) * shade + pal.accent[0] * 0.08 * wrap;
    const g = pal.shadow[1] + (pal.base[1] - pal.shadow[1]) * shade + pal.accent[1] * 0.08 * wrap;
    const bl = pal.shadow[2] + (pal.base[2] - pal.shadow[2]) * shade + pal.accent[2] * 0.08 * wrap;
    const col = packRgb(r, g, bl);

    const minX = Math.max(0, Math.floor(Math.min(ax, bx, cxp)));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cxp)));
    const minY = Math.max(0, Math.floor(Math.min(ay, by, cyp)));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(ay, by, cyp)));
    const invA = 1 / area;

    for (let y = minY; y <= maxY; y++) {
      const pyf = y + 0.5;
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        const pxf = x + 0.5;
        const w0 = ((bx - pxf) * (cyp - pyf) - (by - pyf) * (cxp - pxf)) * invA;
        const w1 = ((cxp - pxf) * (ay - pyf) - (cyp - pyf) * (ax - pxf)) * invA;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * az + w1 * bz + w2 * czp;
        const idx = row + x;
        if (z > zbuf[idx]!) {
          zbuf[idx] = z;
          color[idx] = col;
          lum[idx] = shade;
        }
      }
    }
  }
}
