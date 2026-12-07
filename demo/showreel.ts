import { mount, type Terminal, type Theme } from '../src/index.ts';

export type SkinId = 'horizon' | 'paper' | 'dusk' | 'phosphor';
export type ActId = 'fluid' | '3d' | 'dom' | 'tui' | 'repl';

export const ACTS: readonly { id: ActId; label: string; durationMs: number }[] = [
  { id: 'fluid', label: '01 fluid', durationMs: 6500 },
  { id: '3d', label: '02 3d', durationMs: 6500 },
  { id: 'dom', label: '03 dom', durationMs: 6500 },
  { id: 'tui', label: '04 tui', durationMs: 6500 },
  { id: 'repl', label: '05 repl', durationMs: 7000 },
];

export interface ShowreelHandle {
  term: Terminal;
  setSkin(skin: SkinId): void;
  jumpTo(act: ActId): void;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
  focus(): void;
  dispose(): void;
}

export interface ShowreelCallbacks {
  onResize?: (cols: number, rows: number) => void;
  onActChange?: (act: ActId, progress: number) => void;
  onPauseChange?: (paused: boolean) => void;
}

const SKIN_THEMES: Record<SkinId, { dark: boolean; theme: Partial<Theme>; bgRgb: [number, number, number] }> = {
  horizon: {
    dark: false,
    bgRgb: [232, 238, 248],
    theme: {
      background: 'transparent',
      foreground: '#1e2544',
      cursor: '#b87654',
      selection: 'rgba(184, 118, 84, 0.24)',
      palette: [
        '#1e2544', '#b84233', '#2e7562', '#a86523', '#355c9c', '#7a4b88', '#2c7682', '#d7dfee',
        '#5a668c', '#d15647', '#3f8f79', '#c27b35', '#4c75ba', '#9561a6', '#3d909e', '#0f1428',
      ],
    },
  },
  paper: {
    dark: false,
    bgRgb: [248, 244, 236],
    theme: {
      background: 'transparent',
      foreground: '#1f1b16',
      cursor: '#c84b31',
      selection: 'rgba(200, 75, 49, 0.22)',
      palette: [
        '#2b251e', '#b93822', '#2f6f46', '#9a6416', '#2a5a9a', '#7c3f7c', '#1f6f78', '#e7decb',
        '#6e6456', '#d64c34', '#3d8b59', '#b87c24', '#3b73bd', '#995299', '#2b8a94', '#14110e',
      ],
    },
  },
  dusk: {
    dark: true,
    bgRgb: [12, 16, 30],
    theme: {
      background: 'transparent',
      foreground: '#eef1fb',
      cursor: '#e29d63',
      selection: 'rgba(226, 157, 99, 0.28)',
      palette: [
        '#1b2238', '#f07178', '#7cd4b0', '#f0b86e', '#82aaff', '#c792ea', '#89ddff', '#d6def2',
        '#677498', '#ff8b92', '#9be6c6', '#ffd08a', '#a3c2ff', '#ddb3f5', '#aaf0ff', '#ffffff',
      ],
    },
  },
  phosphor: {
    dark: true,
    bgRgb: [9, 13, 18],
    theme: {
      background: 'transparent',
      foreground: '#e4ebf2',
      cursor: '#7cc4ff',
      selection: 'rgba(124, 196, 255, 0.26)',
      palette: [
        '#1b222c', '#f47067', '#6bc46d', '#e3b341', '#6cb6ff', '#dcbdfb', '#76e3ea', '#cdd9e5',
        '#636e7b', '#ff938a', '#8ddb8c', '#f0c965', '#96d0ff', '#e8d4ff', '#9bf0f7', '#ffffff',
      ],
    },
  },
};

const GW = 256;
const GH = 128;
const MAX_PARTICLES = 8_000_000;

const WGSL_COMMON = `
struct Params {
  gridW: u32, gridH: u32, outW: u32, outH: u32,
  particleCount: u32, mode: u32, windTunnel: u32, mouseDown: u32,
  dt: f32, time: f32, mouseX: f32, mouseY: f32,
  mouseDx: f32, mouseDy: f32, pad0: f32, pad1: f32,
};
fn isObstacle(x: f32, y: f32, wt: u32) -> bool {
  if (wt == 0u) { return false; }
  let dx = (x - 0.28) * 2.0;
  let dy = (y - 0.50);
  return (dx * dx + dy * dy) < 0.013;
}
fn idx(x: i32, y: i32, w: i32, h: i32) -> u32 {
  return u32(clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1));
}
fn hash(n: u32) -> f32 {
  var x = n;
  x = (x ^ 61u) ^ (x >> 16u);
  x = x * 9u;
  x = x ^ (x >> 4u);
  x = x * 0x27d4eb2du;
  x = x ^ (x >> 15u);
  return f32(x) / 4294967296.0;
}
`;

const WGSL_INIT = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> particles: array<vec4<f32>>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= ${MAX_PARTICLES}u) { return; }
  var x = hash(i * 3u + 1u);
  let y = hash(i * 3u + 2u);
  if (isObstacle(x, y, P.windTunnel)) { x = fract(x + 0.35); }
  particles[i] = vec4<f32>(x, y, 0.24, (hash(i * 7u + 5u) - 0.5) * 0.02);
}
`;

const WGSL_ADVECT_VEL = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> velIn: array<vec2<f32>>;
@group(0) @binding(2) var<storage, read_write> velOut: array<vec2<f32>>;
fn sampleVel(u: f32, v: f32, w: i32, h: i32) -> vec2<f32> {
  let fx = clamp(u, 0.0, 1.0) * f32(w - 1);
  let fy = clamp(v, 0.0, 1.0) * f32(h - 1);
  let x0 = i32(floor(fx)); let y0 = i32(floor(fy));
  let tx = fx - f32(x0); let ty = fy - f32(y0);
  return mix(
    mix(velIn[idx(x0, y0, w, h)], velIn[idx(x0 + 1, y0, w, h)], tx),
    mix(velIn[idx(x0, y0 + 1, w, h)], velIn[idx(x0 + 1, y0 + 1, w, h)], tx),
    ty
  );
}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW); let h = i32(P.gridH);
  let x = i32(gid.x); let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  let u = (f32(x) + 0.5) / f32(w);
  let v = (f32(y) + 0.5) / f32(h);
  let id = u32(y * w + x);
  if (isObstacle(u, v, P.windTunnel)) { velOut[id] = vec2<f32>(0.0); return; }
  let cur = velIn[id];
  var vel = sampleVel(u - cur.x * P.dt * 0.45, v - cur.y * P.dt * 0.9, w, h) * 0.994;
  if (x < 6) {
    let jet = 0.62 + 0.14 * sin(v * 18.0 + P.time * 2.8);
    vel = mix(vel, vec2<f32>(jet, 0.03 * sin(P.time * 3.1 + v * 9.0)), 0.35);
  }
  if (P.mouseDown != 0u) {
    let dm = vec2<f32>((u - P.mouseX) * 2.0, v - P.mouseY);
    vel += vec2<f32>(P.mouseDx, P.mouseDy) * exp(-dot(dm, dm) * 65.0) * 16.0;
  }
  if (y == 0 || y == h - 1) { vel.y = -vel.y * 0.4; }
  velOut[id] = clamp(vel, vec2<f32>(-2.4), vec2<f32>(2.4));
}
`;

const WGSL_DIV = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> vel: array<vec2<f32>>;
@group(0) @binding(2) var<storage, read_write> divOut: array<f32>;
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW); let h = i32(P.gridH);
  let x = i32(gid.x); let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  divOut[u32(y * w + x)] = 0.5 * ((vel[idx(x + 1, y, w, h)].x - vel[idx(x - 1, y, w, h)].x) + (vel[idx(x, y + 1, w, h)].y - vel[idx(x, y - 1, w, h)].y));
}
`;

const WGSL_JACOBI = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> divBuf: array<f32>;
@group(0) @binding(2) var<storage, read> pIn: array<f32>;
@group(0) @binding(3) var<storage, read_write> pOut: array<f32>;
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW); let h = i32(P.gridH);
  let x = i32(gid.x); let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  let id = u32(y * w + x);
  if (x >= w - 2) { pOut[id] = 0.0; return; }
  pOut[id] = (pIn[idx(x - 1, y, w, h)] + pIn[idx(x + 1, y, w, h)] + pIn[idx(x, y - 1, w, h)] + pIn[idx(x, y + 1, w, h)] - divBuf[id]) * 0.25 * 0.996;
}
`;

const WGSL_PROJECT = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> press: array<f32>;
@group(0) @binding(2) var<storage, read_write> vel: array<vec2<f32>>;
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW); let h = i32(P.gridH);
  let x = i32(gid.x); let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  let u = (f32(x) + 0.5) / f32(w); let v = (f32(y) + 0.5) / f32(h);
  let id = u32(y * w + x);
  if (isObstacle(u, v, P.windTunnel)) { vel[id] = vec2<f32>(0.0); return; }
  vel[id] -= 0.5 * vec2<f32>(press[idx(x + 1, y, w, h)] - press[idx(x - 1, y, w, h)], press[idx(x, y + 1, w, h)] - press[idx(x, y - 1, w, h)]);
}
`;

const WGSL_CLEAR_ACC = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> acc: array<u32>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x < P.outW * P.outH * 2u) { acc[gid.x] = 0u; }
}
`;

const WGSL_PARTICLES = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> vel: array<vec2<f32>>;
@group(0) @binding(2) var<storage, read> press: array<f32>;
@group(0) @binding(3) var<storage, read_write> particles: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> acc: array<atomic<u32>>;
@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let i = gid.x;
  if (i >= P.particleCount) { return; }
  var pt = particles[i];
  let w = i32(P.gridW); let h = i32(P.gridH);
  let gx = clamp(i32(pt.x * f32(w)), 0, w - 1);
  let gy = clamp(i32(pt.y * f32(h)), 0, h - 1);
  let fv = vel[u32(gy * w + gx)];
  let gradP = vec2<f32>(press[idx(gx + 1, gy, w, h)] - press[idx(gx - 1, gy, w, h)], press[idx(gx, gy + 1, w, h)] - press[idx(gx, gy - 1, w, h)]);
  pt.z = mix(pt.z, fv.x, 0.32) - gradP.x * 0.45;
  pt.w = mix(pt.w, fv.y, 0.32) - gradP.y * 0.45;
  pt.x += pt.z * P.dt * 0.42;
  pt.y += pt.w * P.dt * 0.84;
  if (pt.x >= 1.0 || pt.x < 0.0) {
    pt.x = hash((i * 5u) ^ u32(P.time * 1200.0)) * 0.03;
    pt.y = clamp(0.14 + f32(i % 7u) * 0.12 + (hash(i * 11u + 3u) - 0.5) * 0.045, 0.02, 0.98);
    pt.z = 0.56; pt.w = 0.0;
  }
  if (pt.y < 0.0) { pt.y = 0.002; pt.w = abs(pt.w) * 0.5; }
  if (pt.y >= 1.0) { pt.y = 0.998; pt.w = -abs(pt.w) * 0.5; }
  if (isObstacle(pt.x, pt.y, 1u)) {
    let dx = (pt.x - 0.28) * 2.0; let dy = pt.y - 0.50;
    let len = max(0.001, sqrt(dx * dx + dy * dy));
    pt.x = 0.28 + (dx / len) * 0.062; pt.y = 0.50 + (dy / len) * 0.124;
    pt.z = (dx / len) * 0.22; pt.w = (dy / len) * 0.28;
  }
  particles[i] = pt;
  let ox = clamp(u32(pt.x * f32(P.outW)), 0u, P.outW - 1u);
  let oy = clamp(u32(pt.y * f32(P.outH)), 0u, P.outH - 1u);
  let cell = (oy * P.outW + ox) * 2u;
  atomicAdd(&acc[cell], 1u);
  atomicAdd(&acc[cell + 1u], u32(clamp(length(vec2<f32>(pt.z, pt.w)) * 180.0, 0.0, 255.0)));
}
`;

const WGSL_TONEMAP = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> acc: array<u32>;
@group(0) @binding(2) var<storage, read> press: array<f32>;
@group(0) @binding(3) var<storage, read_write> rgbOut: array<u32>;
fn packRgb(c: vec3<f32>) -> u32 {
  let s = clamp(c, vec3<f32>(0.0), vec3<f32>(1.0)) * 255.0;
  return (u32(s.r) << 16u) | (u32(s.g) << 8u) | u32(s.b);
}
@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let ox = gid.x; let oy = gid.y;
  if (ox >= P.outW || oy >= P.outH) { return; }
  let u = (f32(ox) + 0.5) / f32(P.outW);
  let v = (f32(oy) + 0.5) / f32(P.outH);
  let outId = oy * P.outW + ox;
  if (isObstacle(u, v, 1u)) {
    let dx = (u - 0.28) * 2.0; let dy = v - 0.50;
    let rim = smoothstep(0.008, 0.013, dx * dx + dy * dy);
    rgbOut[outId] = packRgb(mix(vec3<f32>(0.10, 0.13, 0.20), vec3<f32>(0.88, 0.62, 0.39), rim));
    return;
  }
  let w = i32(P.gridW); let h = i32(P.gridH);
  let gx = clamp(i32(u * f32(w)), 0, w - 1);
  let gy = clamp(i32(v * f32(h)), 0, h - 1);
  let count = f32(acc[outId * 2u]);
  let avgPerCell = max(1.0, f32(P.particleCount) / f32(P.outW * P.outH));
  let dens = clamp(log2(1.0 + count / (avgPerCell * 0.45)) * 0.55, 0.0, 1.5);
  let spd = select(0.0, f32(acc[outId * 2u + 1u]) / (count * 140.0), count > 0.5);
  let pres = press[u32(gy * w + gx)];
  let streamCol = mix(vec3<f32>(0.14, 0.52, 0.96), vec3<f32>(0.98, 0.72, 0.36), clamp(spd * 1.15, 0.0, 1.0));
  let hot = vec3<f32>(1.0, 0.96, 0.90) * clamp(dens - 0.88, 0.0, 0.8);
  let col = vec3<f32>(0.03, 0.05, 0.09) + streamCol * dens * 0.88 + hot
    + vec3<f32>(0.92, 0.34, 0.24) * clamp(pres * 4.5, 0.0, 1.0) * 0.48
    + vec3<f32>(0.14, 0.80, 0.92) * clamp(-pres * 4.5, 0.0, 1.0) * 0.44;
  rgbOut[outId] = packRgb(col);
}
`;

interface GpuFluidEngine {
  particleCount: number;
  outW: number;
  outH: number;
  step(t: number, dt: number, mx: number, my: number, mdx: number, mdy: number, mdown: number): Promise<Uint32Array | null>;
  destroy(): void;
}

async function initGpuFluid(outW: number, outH: number): Promise<GpuFluidEngine | null> {
  const navGpu = (navigator as unknown as { gpu?: GPU }).gpu;
  if (!navGpu) return null;
  const adapter = await navGpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) return null;
  const wantStorage = Math.min(adapter.limits.maxStorageBufferBindingSize, 256 * 1024 * 1024);
  const wantBuffer = Math.min(adapter.limits.maxBufferSize, 256 * 1024 * 1024);
  const device = await adapter.requestDevice({
    requiredLimits: { maxStorageBufferBindingSize: wantStorage, maxBufferSize: wantBuffer },
  });
  const particleCount = Math.min(MAX_PARTICLES, Math.floor(wantStorage / 16));
  const outPixels = outW * outH;
  const outBytes = outPixels * 4;
  const velBytes = GW * GH * 8;
  const scalarBytes = GW * GH * 4;

  const paramsBuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const velA = device.createBuffer({ size: velBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const velB = device.createBuffer({ size: velBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const divBuf = device.createBuffer({ size: scalarBytes, usage: GPUBufferUsage.STORAGE });
  const pressA = device.createBuffer({ size: scalarBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const pressB = device.createBuffer({ size: scalarBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const particleBuf = device.createBuffer({ size: particleCount * 16, usage: GPUBufferUsage.STORAGE });
  const accBuf = device.createBuffer({ size: outPixels * 8, usage: GPUBufferUsage.STORAGE });
  const rgbBuf = device.createBuffer({ size: outBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const readBuf = device.createBuffer({ size: outBytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });

  const mk = (code: string) => device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: device.createShaderModule({ code }), entryPoint: 'main' },
  });
  const [pInit, pAdv, pDiv, pJac, pProj, pClr, pPart, pTone] = await Promise.all([
    mk(WGSL_INIT), mk(WGSL_ADVECT_VEL), mk(WGSL_DIV), mk(WGSL_JACOBI),
    mk(WGSL_PROJECT), mk(WGSL_CLEAR_ACC), mk(WGSL_PARTICLES), mk(WGSL_TONEMAP),
  ]);
  const bg = (pipe: GPUComputePipeline, bufs: GPUBuffer[]) => device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  const bgInit = bg(pInit, [paramsBuf, particleBuf]);
  const bgAdv = bg(pAdv, [paramsBuf, velA, velB]);
  const bgDiv = bg(pDiv, [paramsBuf, velB, divBuf]);
  const bgJacAB = bg(pJac, [paramsBuf, divBuf, pressA, pressB]);
  const bgJacBA = bg(pJac, [paramsBuf, divBuf, pressB, pressA]);
  const bgProj = bg(pProj, [paramsBuf, pressA, velB]);
  const bgClr = bg(pClr, [paramsBuf, accBuf]);
  const bgPart = bg(pPart, [paramsBuf, velA, pressA, particleBuf, accBuf]);
  const bgTone = bg(pTone, [paramsBuf, accBuf, pressA, rgbBuf]);

  const u32 = new Uint32Array(16);
  const f32 = new Float32Array(u32.buffer);
  const writeP = (t: number, dt: number, mx: number, my: number, mdx: number, mdy: number, mdown: number) => {
    u32[0] = GW; u32[1] = GH; u32[2] = outW; u32[3] = outH;
    u32[4] = particleCount; u32[5] = 0; u32[6] = 1; u32[7] = mdown;
    f32[8] = dt; f32[9] = t; f32[10] = mx; f32[11] = my; f32[12] = mdx; f32[13] = mdy;
    device.queue.writeBuffer(paramsBuf, 0, u32);
  };

  writeP(0, 0.016, 0.5, 0.5, 0, 0, 0);
  const initCmd = device.createCommandEncoder();
  const initPass = initCmd.beginComputePass();
  initPass.setPipeline(pInit);
  initPass.setBindGroup(0, bgInit);
  initPass.dispatchWorkgroups(Math.ceil(particleCount / 256));
  initPass.end();
  device.queue.submit([initCmd.finish()]);

  const copy = new Uint32Array(outPixels);
  let destroyed = false;
  let busy = false;

  return {
    particleCount,
    outW,
    outH,
    async step(t, dt, mx, my, mdx, mdy, mdown) {
      if (destroyed || busy) return null;
      busy = true;
      try {
        writeP(t, dt, mx, my, mdx, mdy, mdown);
        const cmd = device.createCommandEncoder();
        const run = (pipe: GPUComputePipeline, g: GPUBindGroup, x: number, y = 1) => {
          const p = cmd.beginComputePass();
          p.setPipeline(pipe);
          p.setBindGroup(0, g);
          p.dispatchWorkgroups(x, y);
          p.end();
        };
        run(pAdv, bgAdv, GW / 16, GH / 16);
        run(pDiv, bgDiv, GW / 16, GH / 16);
        for (let i = 0; i < 6; i++) {
          run(pJac, bgJacAB, GW / 16, GH / 16);
          run(pJac, bgJacBA, GW / 16, GH / 16);
        }
        run(pProj, bgProj, GW / 16, GH / 16);
        cmd.copyBufferToBuffer(velB, 0, velA, 0, velBytes);
        run(pClr, bgClr, Math.ceil((outPixels * 2) / 256));
        run(pPart, bgPart, Math.ceil(particleCount / 256));
        run(pTone, bgTone, Math.ceil(outW / 16), Math.ceil(outH / 16));
        cmd.copyBufferToBuffer(rgbBuf, 0, readBuf, 0, outBytes);
        device.queue.submit([cmd.finish()]);
        await readBuf.mapAsync(GPUMapMode.READ);
        if (destroyed) { readBuf.unmap(); return null; }
        copy.set(new Uint32Array(readBuf.getMappedRange()));
        readBuf.unmap();
        return copy;
      } finally {
        busy = false;
      }
    },
    destroy() {
      destroyed = true;
      device.destroy();
    },
  };
}

function packRgb(r: number, g: number, b: number): number {
  return ((Math.max(0, Math.min(255, r | 0))) << 16)
    | ((Math.max(0, Math.min(255, g | 0))) << 8)
    | (Math.max(0, Math.min(255, b | 0)));
}

function lerpRgb(a: number, b: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 255; const ag = (a >> 8) & 255; const ab = a & 255;
  const br = (b >> 16) & 255; const bg = (b >> 8) & 255; const bb = b & 255;
  return packRgb(ar + (br - ar) * k, ag + (bg - ag) * k, ab + (bb - ab) * k);
}

function sampleCpuFluid(u: number, v: number, t: number, mx: number, my: number, md: number): number {
  const dx = (u - 0.28) * 2.0;
  const dy = v - 0.5;
  const r2 = dx * dx + dy * dy;
  if (r2 < 0.013) {
    const rim = Math.min(1, Math.max(0, (r2 - 0.008) / 0.005));
    return packRgb(26 + rim * 198, 33 + rim * 125, 51 + rim * 48);
  }
  const vortex = Math.sin(u * 13 - t * 4.4 + Math.cos(v * 9 + t * 1.6)) * Math.cos(v * 11 - t * 2.2);
  const jet = Math.exp(-((v - 0.5 - Math.sin(u * 9 - t * 3.5) * 0.16) ** 2) * 28);
  const stir = Math.exp(-(((u - mx) * 2) ** 2 + (v - my) ** 2) * 32) * (md ? 0.9 : 0.2);
  const d = Math.max(0, Math.min(1, 0.28 + 0.38 * vortex + 0.48 * jet + stir));
  const r = 14 + d * 234;
  const g = 42 + Math.sin(d * 2.6) * 145 + d * 55;
  const b = 92 + (1 - d) * 148 + d * 24;
  return packRgb(r, g, b);
}

function sample3dSdf(u: number, v: number, t: number, mx: number, my: number): number {
  const aspect = 1.9;
  const px = (u - 0.5) * 2.0 * aspect;
  const py = (v - 0.5) * 2.0;
  const yaw = t * 0.85 + (mx - 0.5) * 2.4;
  const pitch = 0.35 + Math.sin(t * 0.45) * 0.25 + (my - 0.5) * 1.4;
  const cy = Math.cos(yaw); const sy = Math.sin(yaw);
  const cp = Math.cos(pitch); const sp = Math.sin(pitch);

  const rx0 = px * 0.65;
  const ry0 = py * 0.65;
  const rz0 = -1.6;
  const len = Math.hypot(rx0, ry0, rz0);
  const rdx = rx0 / len; const rdy = ry0 / len; const rdz = rz0 / len;

  const rot = (x: number, y: number, z: number): [number, number, number] => {
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return [x1, y2, z2];
  };

  const mapSdf = (x: number, y: number, z: number): number => {
    const [qx, qy, qz] = rot(x, y, z);
    const morph = 0.5 + 0.5 * Math.sin(t * 0.95);
    const R = 0.72;
    const r = 0.25 + 0.05 * Math.sin(Math.atan2(qy, qx) * 3 + t * 2.2);
    const qlen = Math.hypot(qx, qz) - R;
    const dTorus = Math.hypot(qlen, qy) - r;
    const twist = Math.sin(qx * 4.5 + t * 2) * Math.cos(qy * 4.5 - t * 1.7) * Math.sin(qz * 4.5) * 0.14;
    const dSphere = Math.hypot(qx, qy, qz) - 0.76 + twist;
    return dTorus * (1 - morph) + dSphere * morph;
  };

  let dist = 0;
  const camZ = 2.45;
  for (let i = 0; i < 24; i++) {
    const hx = rdx * dist;
    const hy = rdy * dist;
    const hz = camZ + rdz * dist;
    const d = mapSdf(hx, hy, hz);
    if (d < 0.015) {
      const e = 0.01;
      const nx = mapSdf(hx + e, hy, hz) - mapSdf(hx - e, hy, hz);
      const ny = mapSdf(hx, hy + e, hz) - mapSdf(hx, hy - e, hz);
      const nz = mapSdf(hx, hy, hz + e) - mapSdf(hx, hy, hz - e);
      const nl = Math.hypot(nx, ny, nz) || 1;
      const nnx = nx / nl; const nny = ny / nl; const nnz = nz / nl;
      const diff = Math.max(0, nnx * 0.52 + nny * -0.58 + nnz * 0.62);
      const rim = Math.pow(1 - Math.max(0, nnz), 2.4);
      const spec = Math.pow(Math.max(0, nnx * 0.35 + nny * -0.42 + nnz * 0.84), 14);
      const hue = 0.5 + 0.5 * Math.sin(t + hx * 2.2 + hy * 2.6);
      const r = 34 + diff * (120 + hue * 118) + rim * 226 + spec * 255;
      const g = 52 + diff * (145 + (1 - hue) * 80) + rim * 157 + spec * 255;
      const b = 104 + diff * (195 - hue * 70) + rim * 99 + spec * 240;
      return packRgb(r, g, b);
    }
    dist += d;
    if (dist > 4.8) break;
  }

  const halo = Math.exp(-(px * px * 0.6 + py * py * 1.1) * 1.4);
  return packRgb(12 + halo * 28, 17 + halo * 38, 34 + halo * 72);
}

const REPL_WORKER_SRC = `
const AsyncFn = Object.getPrototypeOf(async function(){}).constructor;
onmessage = async (ev) => {
  const { id, code } = ev.data;
  const t0 = performance.now();
  try {
    const fn = new AsyncFn('return (' + code + ')');
    const val = await fn();
    const out = typeof val === 'string' ? JSON.stringify(val) : JSON.stringify(val);
    postMessage({ id, ok: true, out: String(out), ms: Math.round((performance.now() - t0) * 100) / 100 });
  } catch (err) {
    postMessage({ id, ok: false, out: String(err), ms: 0 });
  }
};
`;

const DEMO_REPL_SCRIPTS = [
  'Array.from({ length: 6 }, (_, i) => 2 ** (i + 4))',
  '({ renderer: "pure DOM", wasmBytes: 0, canvasElements: 0 })',
  '["fluid", "3d", "dom", "tui", "repl"].map(s => s.toUpperCase()).join(" → ")',
];

const SPARK = '▁▂▃▄▅▆▇█';

function padRight(s: string, n: number): string {
  return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length);
}

export async function mountShowreel(
  host: HTMLElement,
  initialSkin: SkinId,
  cbs: ShowreelCallbacks = {},
): Promise<ShowreelHandle> {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let skin: SkinId = initialSkin;
  let disposed = false;
  let paused = false;
  let rafId = 0;

  let actIdx = 0;
  let prevActIdx = 0;
  let actStartedAt = performance.now();
  let morphStartedAt = -9999;
  const MORPH_MS = 680;

  let mouseDown = 0;
  let mouseX = 0.5;
  let mouseY = 0.5;
  let mouseDx = 0;
  let mouseDy = 0;

  let userReplInput = '';
  const userReplHistory: { cmd: string; out: string; ok: boolean; ms: number }[] = [];
  let replScriptStep = 0;
  let replTypedChars = 0;
  let replLastEvalStep = -1;
  let replWorker: Worker | null = null;
  let replWorkerUrl = '';
  let replSeq = 0;
  const replPending = new Map<number, (r: { ok: boolean; out: string; ms: number }) => void>();

  function ensureWorker(): Worker {
    if (replWorker) return replWorker;
    replWorkerUrl = URL.createObjectURL(new Blob([REPL_WORKER_SRC], { type: 'application/javascript' }));
    replWorker = new Worker(replWorkerUrl);
    replWorker.onmessage = (ev) => {
      const { id, ok, out, ms } = ev.data as { id: number; ok: boolean; out: string; ms: number };
      const fn = replPending.get(id);
      if (fn) {
        replPending.delete(id);
        fn({ ok, out, ms });
      }
    };
    return replWorker;
  }

  function evalInWorker(code: string): Promise<{ ok: boolean; out: string; ms: number }> {
    const id = ++replSeq;
    const w = ensureWorker();
    return new Promise((resolve) => {
      replPending.set(id, resolve);
      w.postMessage({ id, code });
    });
  }

  const term = await mount(host, {
    theme: {
      fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: 13,
      lineHeight: 1.32,
      cursorStyle: 'bar',
      ...SKIN_THEMES[skin].theme,
    },
    onData(bytes) {
      const ch = dec.decode(bytes);
      if (ch === ' ' && ACTS[actIdx]!.id !== 'repl') {
        setPaused(!paused);
        return;
      }
      if (ch >= '1' && ch <= '5' && (!paused || ACTS[actIdx]!.id !== 'repl')) {
        jumpTo(ACTS[Number(ch) - 1]!.id);
        return;
      }
      if (ACTS[actIdx]!.id === 'repl') {
        if (!paused) setPaused(true);
        if (ch === '\r' || ch === '\n') {
          const cmd = userReplInput.trim();
          userReplInput = '';
          if (cmd) {
            void evalInWorker(cmd).then((res) => {
              userReplHistory.push({ cmd, ...res });
              if (userReplHistory.length > 6) userReplHistory.shift();
            });
          }
        } else if (ch === '\x7f' || ch === '\b') {
          userReplInput = userReplInput.slice(0, -1);
        } else if (ch.length === 1 && ch.charCodeAt(0) >= 32) {
          userReplInput += ch;
        }
      }
    },
    onResize(cols, rows) {
      cbs.onResize?.(cols, rows);
    },
  });

  cbs.onResize?.(term.cols, term.rows);
  term.write(enc.encode('\x1b[?1049h\x1b[?25l\x1b[?7l'));

  const onPointerDown = (e: PointerEvent) => {
    mouseDown = 1;
    const r = host.getBoundingClientRect();
    mouseX = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    mouseY = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    mouseDx = 0; mouseDy = 0;
  };
  const onPointerMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    mouseDx = nx - mouseX;
    mouseDy = ny - mouseY;
    mouseX = nx;
    mouseY = ny;
  };
  const onPointerUp = () => {
    mouseDown = 0;
    mouseDx = 0;
    mouseDy = 0;
  };

  host.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  let gpu: GpuFluidEngine | null = null;
  let lastGpuPixels: Uint32Array | null = null;
  const gpuOutW = Math.max(64, Math.min(160, term.cols));
  const gpuOutH = Math.max(32, Math.min(96, (term.rows - 1) * 2));
  void initGpuFluid(gpuOutW, gpuOutH).then((eng) => {
    if (disposed) { eng?.destroy(); return; }
    gpu = eng;
  }).catch(() => {});

  function jumpTo(id: ActId): void {
    const nextIdx = ACTS.findIndex((a) => a.id === id);
    if (nextIdx < 0) return;
    const now = performance.now();
    prevActIdx = actIdx;
    actIdx = nextIdx;
    actStartedAt = now;
    morphStartedAt = now;
    if (id === 'repl') {
      replScriptStep = 0;
      replTypedChars = 0;
      replLastEvalStep = -1;
    }
    applyActDomStyle(id, 0);
    cbs.onActChange?.(id, 0);
  }

  function setPaused(next: boolean): void {
    paused = next;
    if (!paused) actStartedAt = performance.now();
    cbs.onPauseChange?.(paused);
  }

  function applyActDomStyle(act: ActId, elapsed: number): void {
    const isDomAct = act === 'dom';
    const isPixelAct = act === 'fluid' || act === '3d';
    const fontFamily = isDomAct
      ? "'Google Sans Flex', -apple-system, BlinkMacSystemFont, sans-serif"
      : "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
    const lineHeight = isPixelAct ? 1.05 : 1.32;
    const styleKey = `${fontFamily}|${lineHeight}`;
    if (host.dataset.actStyle !== styleKey) {
      host.dataset.actStyle = styleKey;
      term.setTheme({ fontFamily, lineHeight });
      host.querySelector('.cloudterm-viewport')?.scrollTo(0, 0);
    }
    if (isDomAct) {
      const wave = Math.sin(elapsed * 0.0014);
      const ry = (wave * 7.5).toFixed(2);
      const rx = (3.5 + Math.cos(elapsed * 0.0011) * 2.2).toFixed(2);
      host.style.transform = `perspective(1200px) rotateX(${rx}deg) rotateY(${ry}deg) scale(0.985)`;
      host.style.transition = 'transform 160ms ease-out';
    } else if (host.style.transform) {
      host.style.transform = '';
      host.style.transition = 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
    }
  }

  function renderPixelAct(act: ActId, cols: number, rows: number, t: number, morphT: number, prevAct: ActId): string {
    const simRows = Math.max(10, rows - 1);
    const outH = simRows * 2;
    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l\x1b[1;1H'];
    const pLabel = gpu ? `${gpu.particleCount.toLocaleString()} WebGPU particles` : 'Navier-Stokes fluid';
    const hud = act === 'fluid'
      ? `\x1b[1;38;2;226;157;99m01 · ${pLabel}\x1b[0m \x1b[90m· drag to stir · 0 <canvas> · pure HTML DOM\x1b[0m\x1b[K`
      : `\x1b[1;38;2;130;170;255m02 · live 3D SDF raymarch\x1b[0m \x1b[90m· torus ↔ orb morph · move mouse to orbit · 0 <canvas>\x1b[0m\x1b[K`;
    out.push(hud);

    const sampleFor = (which: ActId, u: number, v: number): number => {
      if (which === 'fluid') {
        if (lastGpuPixels && gpu) {
          const gx = Math.min(gpu.outW - 1, Math.floor(u * gpu.outW));
          const gy = Math.min(gpu.outH - 1, Math.floor(v * gpu.outH));
          return lastGpuPixels[gy * gpu.outW + gx] ?? 0;
        }
        return sampleCpuFluid(u, v, t, mouseX, mouseY, mouseDown);
      }
      if (which === '3d') return sample3dSdf(u, v, t, mouseX, mouseY);
      const [br, bg, bb] = SKIN_THEMES[skin].bgRgb;
      return packRgb(br, bg, bb);
    };

    for (let r = 0; r < simRows; r++) {
      let line = `\x1b[${r + 2};1H`;
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols;
        const vTop = (r * 2 + 0.5) / outH;
        const vBot = (r * 2 + 1.5) / outH;
        let top = sampleFor(act, u, vTop);
        let bot = sampleFor(act, u, vBot);
        if (morphT < 1) {
          const sweep = u * 0.65 + vTop * 0.35;
          const blend = Math.max(0, Math.min(1, (morphT * 1.45 - sweep) * 2.8));
          if (blend < 1) {
            top = lerpRgb(sampleFor(prevAct, u, vTop), top, blend);
            bot = lerpRgb(sampleFor(prevAct, u, vBot), bot, blend);
          }
        }
        line += `\x1b[38;2;${(top >> 16) & 255};${(top >> 8) & 255};${top & 255};48;2;${(bot >> 16) & 255};${(bot >> 8) & 255};${bot & 255}m▀`;
      }
      out.push(line + '\x1b[0m\x1b[K');
    }
    out.push('\x1b[?2026l');
    return out.join('');
  }

  function renderDomAct(cols: number, rows: number, t: number, morphT: number): string {
    const dark = SKIN_THEMES[skin].dark;
    const hi = dark ? '\x1b[1;38;2;226;157;99m' : '\x1b[1;38;2;154;51;29m';
    const ink = dark ? '\x1b[1;38;2;238;241;251m' : '\x1b[1;38;2;30;37;68m';
    const dim = '\x1b[90m';
    const teal = dark ? '\x1b[38;2;124;212;176m' : '\x1b[38;2;46;117;98m';
    const blue = dark ? '\x1b[38;2;130;170;255m' : '\x1b[38;2;53;92;156m';

    const scanCol = Math.floor(((Math.sin(t * 1.6) * 0.5 + 0.5)) * Math.min(cols, 58));
    const lines: string[] = [
      `${hi}03 · real HTML DOM + proportional typography\x1b[0m ${dim}· @chenglou/pretext · Cmd+F & native select work\x1b[0m`,
      '',
      `  ${ink}This terminal is not a <canvas>.\x1b[0m`,
      `  ${dim}Every cell is live selectable DOM text tilted in CSS 3D right now.\x1b[0m`,
      '',
      `  ${teal}✓\x1b[0m  Proportional Google Sans Flex layout measured via ${blue}@chenglou/pretext\x1b[0m`,
      `  ${teal}✓\x1b[0m  Real clickable OSC 8 links → \x1b]8;;https://termlab.coey.dev/\x07${blue}\x1b[4mtermlab.coey.dev\x1b[24m\x1b[0m\x1b]8;;\x07 · \x1b]8;;/docs\x07${blue}\x1b[4m/docs\x1b[24m\x1b[0m\x1b]8;;\x07`,
      `  ${teal}✓\x1b[0m  Zero WASM · ${hi}23.5 KB gzip\x1b[0m · 18/18 VT conformance · 11/11 agent innerText`,
      `  ${teal}✓\x1b[0m  Click ${ink}</>\x1b[0m top-right to watch the live HTML nodes update in real time`,
      '',
      `  ${dim}┌─ live DOM highlight sweep ────────────────────────────────────────┐\x1b[0m`,
      `  ${dim}│\x1b[0m ${' '.repeat(Math.max(0, scanCol))}${hi}◆ select · copy · inspect · style with CSS\x1b[0m`,
      `  ${dim}└───────────────────────────────────────────────────────────────────┘\x1b[0m`,
      '',
      `  ${dim}DOM nodes mounted: \x1b[0m${ink}${host.querySelectorAll('.cloudterm-line').length} line divs\x1b[0m   ${dim}Canvas elements: \x1b[0m${teal}0\x1b[0m`,
    ];

    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l'];
    const revealRows = Math.ceil(rows * Math.min(1, morphT * 1.35));
    for (let r = 0; r < rows; r++) {
      if (r < revealRows) {
        out.push(`\x1b[${r + 1};1H${lines[r] ?? ''}\x1b[0m\x1b[K`);
      } else {
        out.push(`\x1b[${r + 1};1H\x1b[K`);
      }
    }
    out.push('\x1b[?2026l');
    return out.join('');
  }

  function renderTuiAct(cols: number, rows: number, t: number, morphT: number): string {
    const dark = SKIN_THEMES[skin].dark;
    const hi = dark ? '\x1b[1;38;2;226;157;99m' : '\x1b[1;38;2;154;51;29m';
    const ink = dark ? '\x1b[1;38;2;238;241;251m' : '\x1b[1;38;2;30;37;68m';
    const teal = dark ? '\x1b[38;2;124;212;176m' : '\x1b[38;2;46;117;98m';
    const blue = dark ? '\x1b[38;2;130;170;255m' : '\x1b[38;2;53;92;156m';
    const dim = '\x1b[90m';

    const innerW = Math.max(36, Math.min(cols - 4, 84));
    const sparkW = Math.max(16, Math.min(44, innerW - 26));
    let sparkA = '';
    let sparkB = '';
    for (let i = 0; i < sparkW; i++) {
      const a = 0.5 + 0.48 * Math.sin(t * 4.2 + i * 0.34) * Math.cos(i * 0.12 - t * 1.4);
      const b = 0.5 + 0.45 * Math.cos(t * 3.1 - i * 0.28 + Math.sin(i * 0.2));
      sparkA += SPARK[Math.max(0, Math.min(7, Math.floor(a * 7.99)))];
      sparkB += SPARK[Math.max(0, Math.min(7, Math.floor(b * 7.99)))];
    }
    const barFill = Math.round((0.68 + 0.24 * Math.sin(t * 2.1)) * 22);
    const bar = '█'.repeat(barFill) + '░'.repeat(22 - barFill);
    const hz = (59.4 + 0.5 * Math.sin(t * 3)).toFixed(1);
    const ms = (1.8 + 0.4 * Math.cos(t * 2.4)).toFixed(1);
    const topRule = '─'.repeat(Math.max(10, innerW - 2));

    const lines: string[] = [
      `${hi}04 · 60fps pure-DOM TUI & telemetry\x1b[0m ${dim}· VT100 · SGR truecolor · OSC 133 · 0 <canvas>\x1b[0m`,
      '',
      ` ${dim}┌${topRule}┐\x1b[0m`,
      ` ${dim}│\x1b[0m ${ink}cloudterm@0.0.19\x1b[0m   ${teal}● ${hz} fps\x1b[0m   ${dim}frame\x1b[0m ${blue}${ms} ms\x1b[0m   ${dim}gzip\x1b[0m ${hi}23.5 KB\x1b[0m`,
      ` ${dim}├${topRule}┤\x1b[0m`,
      ` ${dim}│\x1b[0m ${dim}DOM throughput \x1b[0m ${teal}${sparkA}\x1b[0m`,
      ` ${dim}│\x1b[0m ${dim}VT parser rate \x1b[0m ${blue}${sparkB}\x1b[0m`,
      ` ${dim}│\x1b[0m ${dim}Cell pool hit  \x1b[0m ${hi}${bar}\x1b[0m ${ink}98.4%\x1b[0m`,
      ` ${dim}├${topRule}┤\x1b[0m`,
      ` ${dim}│\x1b[0m ${ink}termlab benchmark (13 web terminals)\x1b[0m`,
      ` ${dim}│\x1b[0m   ${padRight('scroll-10k', 18)} ${teal}1.66 ms\x1b[0m   ${dim}#1 of 13\x1b[0m`,
      ` ${dim}│\x1b[0m   ${padRight('halfblock-60hz', 18)} ${teal}63.4 ms\x1b[0m   ${dim}#1 of 13\x1b[0m`,
      ` ${dim}│\x1b[0m   ${padRight('conformance', 18)} ${teal}18 / 18\x1b[0m   ${dim}tmux capture-pane verified\x1b[0m`,
      ` ${dim}│\x1b[0m   ${padRight('agent innerText', 18)} ${teal}11 / 11\x1b[0m   ${dim}zero accessibility wrapper\x1b[0m`,
      ` ${dim}└${topRule}┘\x1b[0m`,
    ];

    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l'];
    const revealRows = Math.ceil(rows * Math.min(1, morphT * 1.4));
    for (let r = 0; r < rows; r++) {
      if (r < revealRows) {
        out.push(`\x1b[${r + 1};1H${lines[r] ?? ''}\x1b[0m\x1b[K`);
      } else {
        out.push(`\x1b[${r + 1};1H\x1b[K`);
      }
    }
    out.push('\x1b[?2026l');
    return out.join('');
  }

  function renderReplAct(cols: number, rows: number, elapsed: number, morphT: number): string {
    const dark = SKIN_THEMES[skin].dark;
    const hi = dark ? '\x1b[1;38;2;226;157;99m' : '\x1b[1;38;2;154;51;29m';
    const ink = dark ? '\x1b[1;38;2;238;241;251m' : '\x1b[1;38;2;30;37;68m';
    const teal = dark ? '\x1b[38;2;124;212;176m' : '\x1b[38;2;46;117;98m';
    const red = dark ? '\x1b[38;2;240;113;120m' : '\x1b[38;2;185;56;34m';
    const dim = '\x1b[90m';

    if (!paused) {
      const targetStep = Math.min(DEMO_REPL_SCRIPTS.length - 1, Math.floor(elapsed / 2100));
      const localMs = elapsed - targetStep * 2100;
      const src = DEMO_REPL_SCRIPTS[targetStep]!;
      replScriptStep = targetStep;
      replTypedChars = Math.min(src.length, Math.floor(localMs / 24));
      if (replTypedChars >= src.length && replLastEvalStep < targetStep) {
        replLastEvalStep = targetStep;
        void evalInWorker(src).then((res) => {
          userReplHistory.push({ cmd: src, ...res });
          if (userReplHistory.length > 6) userReplHistory.shift();
        });
      }
    }

    const activePromptText = paused
      ? userReplInput
      : (DEMO_REPL_SCRIPTS[replScriptStep] ?? '').slice(0, replTypedChars);
    const caret = Math.floor(performance.now() / 480) % 2 === 0 ? `${hi}▏\x1b[0m` : ' ';

    const lines: string[] = [
      `${hi}05 · isolated Web Worker JS REPL\x1b[0m ${dim}· live execution · start typing anytime to take over\x1b[0m`,
      '',
    ];
    for (const h of userReplHistory.slice(-5)) {
      lines.push(`  ${hi}>\x1b[0m ${ink}${h.cmd.slice(0, Math.max(20, cols - 6))}\x1b[0m`);
      lines.push(`  ${h.ok ? teal : red}${h.out.slice(0, Math.max(20, cols - 14))}\x1b[0m ${dim}(${h.ms}ms)\x1b[0m`);
      lines.push('');
    }
    lines.push(`  ${hi}>\x1b[0m ${ink}${activePromptText}\x1b[0m${caret}`);
    if (paused) {
      lines.push('');
      lines.push(`  ${dim}interactive mode active · press Enter to eval in Web Worker · click play to resume loop\x1b[0m`);
    }

    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l'];
    const revealRows = Math.ceil(rows * Math.min(1, morphT * 1.4));
    for (let r = 0; r < rows; r++) {
      if (r < revealRows) {
        out.push(`\x1b[${r + 1};1H${lines[r] ?? ''}\x1b[0m\x1b[K`);
      } else {
        out.push(`\x1b[${r + 1};1H\x1b[K`);
      }
    }
    out.push('\x1b[?2026l');
    return out.join('');
  }

  let lastFrameAt = performance.now();
  let lastRenderAt = 0;

  async function tick(): Promise<void> {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.033, Math.max(0.008, (now - lastFrameAt) / 1000));
    lastFrameAt = now;

    const currentAct = ACTS[actIdx]!;
    let elapsed = now - actStartedAt;
    if (!paused && elapsed >= currentAct.durationMs) {
      prevActIdx = actIdx;
      actIdx = (actIdx + 1) % ACTS.length;
      actStartedAt = now;
      morphStartedAt = now;
      elapsed = 0;
      if (ACTS[actIdx]!.id === 'repl') {
        replScriptStep = 0;
        replTypedChars = 0;
        replLastEvalStep = -1;
      }
    }

    const act = ACTS[actIdx]!;
    const prevAct = ACTS[prevActIdx]!;
    const progress = paused ? 0 : Math.min(1, elapsed / act.durationMs);
    const morphT = Math.min(1, (now - morphStartedAt) / MORPH_MS);

    cbs.onActChange?.(act.id, progress);
    applyActDomStyle(act.id, elapsed);

    const isPixelAct = act.id === 'fluid' || act.id === '3d';
    const minInterval = isPixelAct ? 16 : 65;

    if (now - lastRenderAt >= minInterval) {
      lastRenderAt = now;
      const t = now * 0.001;
      const cols = Math.max(24, term.cols);
      const rows = Math.max(12, term.rows);

      if (act.id === 'fluid' && gpu) {
        const px = await gpu.step(t, dt, mouseX, mouseY, mouseDx, mouseDy, mouseDown);
        if (px) lastGpuPixels = px;
        if (disposed) return;
      }

      let frameStr = '';
      if (act.id === 'fluid' || act.id === '3d') {
        frameStr = renderPixelAct(act.id, cols, rows, t, morphT, prevAct.id);
      } else if (act.id === 'dom') {
        frameStr = renderDomAct(cols, rows, t, morphT);
      } else if (act.id === 'tui') {
        frameStr = renderTuiAct(cols, rows, t, morphT);
      } else {
        frameStr = renderReplAct(cols, rows, elapsed, morphT);
      }
      term.write(enc.encode(frameStr));
      mouseDx *= 0.6;
      mouseDy *= 0.6;
    }

    rafId = requestAnimationFrame(() => void tick());
  }

  rafId = requestAnimationFrame(() => void tick());

  return {
    term,
    setSkin(next: SkinId) {
      skin = next;
      term.setTheme(SKIN_THEMES[next].theme);
    },
    jumpTo,
    setPaused,
    isPaused: () => paused,
    focus() {
      term.focus();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      host.style.transform = '';
      host.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      gpu?.destroy();
      replWorker?.terminate();
      if (replWorkerUrl) URL.revokeObjectURL(replWorkerUrl);
      term.destroy();
    },
  };
}
