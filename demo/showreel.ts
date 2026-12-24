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
  playCosm(): Promise<void>;
  setPaused(paused: boolean): void;
  isPaused(): boolean;
  focus(): void;
  dispose(): void;
}

export interface ShowreelCallbacks {
  onResize?: (cols: number, rows: number) => void;
  onActChange?: (act: ActId, progress: number) => void;
  onPauseChange?: (paused: boolean) => void;
  onCosmChange?: (active: boolean) => void;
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
  return packRgb(14 + d * 234, 42 + Math.sin(d * 2.6) * 145 + d * 55, 92 + (1 - d) * 148 + d * 24);
}

function sample3dSdf(u: number, v: number, t: number, mx: number, my: number, aspect: number): number {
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
      return packRgb(
        34 + diff * (120 + hue * 118) + rim * 226 + spec * 255,
        52 + diff * (145 + (1 - hue) * 80) + rim * 157 + spec * 255,
        104 + diff * (195 - hue * 70) + rim * 99 + spec * 240,
      );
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
  'Array.from({ length: 8 }, (_, i) => 2 ** (i + 3))',
  '({ pkg: "cloudterm@0.0.19", gzipKB: 25.7, wasm: 0, canvas: 0 })',
  '["fluid", "3d", "dom", "tui", "repl"].map((s, i) => `0${i + 1}:${s}`).join(" · ")',
];

const SPARK = '▁▂▃▄▅▆▇█';
const ANSI_RE = new RegExp('\\x1b\\[[0-9;?]*[ -/]*[@-~]|\\x1b\\]8;;[^\\x07]*\\x07', 'g');

function visLen(s: string): number {
  return s.replace(ANSI_RE, '').length;
}

function fitCell(s: string, width: number): string {
  const v = visLen(s);
  if (v === width) return s;
  if (v < width) return s + ' '.repeat(width - v);
  const plain = s.replace(ANSI_RE, '');
  return plain.slice(0, Math.max(0, width - 1)) + (width > 1 ? '…' : '');
}

function padRight(s: string, n: number): string {
  return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length);
}

function barMeter(ratio: number, width: number, fillAnsi: string, emptyAnsi: string): string {
  const w = Math.max(4, width);
  const n = Math.max(0, Math.min(w, Math.round(ratio * w)));
  return `${fillAnsi}${'█'.repeat(n)}${emptyAnsi}${'░'.repeat(w - n)}\x1b[0m`;
}

function spectrumStrip(width: number, t: number): string {
  let s = '';
  const w = Math.max(8, width);
  for (let i = 0; i < w; i++) {
    const p = (i / w) * Math.PI * 2 + t * 1.4;
    const r = Math.round(128 + 115 * Math.sin(p));
    const g = Math.round(128 + 115 * Math.sin(p + 2.09));
    const b = Math.round(128 + 115 * Math.sin(p + 4.18));
    s += `\x1b[38;2;${r};${g};${b}m▀`;
  }
  return s + '\x1b[0m';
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
  let paused = true;
  let rafId = 0;
  let onceRafId = 0;
  let lastHostTransform = '';
  let lastActProgressKey = '';
  let cosmActive = false;
  let cosmRun = 0;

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
  const userReplHistory: { cmd: string; out: string; ok: boolean; ms: number }[] = [
    {
      cmd: '({ engine: "@chenglou/pretext", vt: "18/18", ax: "11/11" })',
      out: '{"engine":"@chenglou/pretext","vt":"18/18","ax":"11/11"}',
      ok: true,
      ms: 0.12,
    },
  ];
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
      lineHeight: 1.05,
      cursorStyle: 'bar',
      ...SKIN_THEMES[skin].theme,
    },
    onData(bytes) {
      const ch = dec.decode(bytes);
      if (ch === '6' && (cosmActive || !paused || ACTS[actIdx]!.id !== 'repl')) {
        void playCosm();
        return;
      }
      if (cosmActive) {
        if (ch === ' ') setPaused(false);
        else if (ch >= '1' && ch <= '5') jumpTo(ACTS[Number(ch) - 1]!.id);
        return;
      }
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
              if (userReplHistory.length > 10) userReplHistory.shift();
              requestRenderOnce();
            });
          }
        } else if (ch === '\x7f' || ch === '\b') {
          userReplInput = userReplInput.slice(0, -1);
        } else if (ch.length === 1 && ch.charCodeAt(0) >= 32) {
          userReplInput += ch;
        }
        requestRenderOnce();
      }
    },
    onResize(cols, rows) {
      cbs.onResize?.(cols, rows);
      requestRenderOnce();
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
    if (paused) requestRenderOnce();
  };
  const onPointerMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    mouseDx = nx - mouseX;
    mouseDy = ny - mouseY;
    mouseX = nx;
    mouseY = ny;
    if (paused && mouseDown) requestRenderOnce();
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
  const gpuOutW = Math.max(80, Math.min(180, term.cols));
  const gpuOutH = Math.max(40, Math.min(108, (term.rows - 1) * 2));
  void initGpuFluid(gpuOutW, gpuOutH).then((eng) => {
    if (disposed) { eng?.destroy(); return; }
    gpu = eng;
  }).catch(() => {});

  function leaveCosm(): void {
    if (!cosmActive) return;
    cosmActive = false;
    cosmRun++;
    lastActProgressKey = '';
    term.write('\x1b[?1049h\x1b[?25l\x1b[?7l');
    cbs.onCosmChange?.(false);
  }

  // Runs on the main screen, because cards are ignored on the alt screen the acts use.
  async function playCosm(): Promise<void> {
    setPaused(true);
    const run = ++cosmRun;
    cosmActive = true;
    cbs.onCosmChange?.(true);
    applyActDomStyle('repl', 0);
    term.write('\x1b[?2026l\x1b[?1049l\x1b[?7h\x1b[?25l\x1b[0m\x1b[3J\x1b[2J\x1b[H');
    term.write('\x1b[1mOSC 9999\x1b[0m \x1b[90m· live COSM/2 cards\x1b[0m\r\n\r\n');
    try {
      const res = await fetch('/api/cosm');
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (run !== cosmRun || disposed) {
          void reader.cancel();
          return;
        }
        if (done) break;
        term.write(value);
      }
      term.write('\x1b[90m6 run again · 1-5 showreel\x1b[0m');
    } catch (err) {
      if (run === cosmRun && !disposed) term.write(`\x1b[31mCould not load the live cards: ${(err as Error).message}\x1b[0m\r\n`);
    }
  }

  function jumpTo(id: ActId): void {
    const nextIdx = ACTS.findIndex((a) => a.id === id);
    if (nextIdx < 0) return;
    leaveCosm();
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
    notifyActChange(id, paused ? 1 : 0);
    requestRenderOnce();
  }

  function setPaused(next: boolean): void {
    if (paused === next) return;
    paused = next;
    if (!paused) {
      leaveCosm();
      actStartedAt = performance.now();
      lastFrameAt = actStartedAt;
      scheduleTick();
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    cbs.onPauseChange?.(paused);
    notifyActChange(ACTS[actIdx]!.id, paused ? 1 : 0);
  }

  function applyActDomStyle(act: ActId, elapsed: number): void {
    const isDomAct = act === 'dom';
    const isPixelAct = act === 'fluid' || act === '3d';
    const fontFamily = isDomAct
      ? "'Google Sans Flex', -apple-system, BlinkMacSystemFont, sans-serif"
      : "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace";
    const lineHeight = isPixelAct ? 1.05 : 1.28;
    const styleKey = `${fontFamily}|${lineHeight}`;
    if (host.dataset.actStyle !== styleKey) {
      host.dataset.actStyle = styleKey;
      term.setTheme({ fontFamily, lineHeight });
      term.fit();
      host.querySelector('.cloudterm-viewport')?.scrollTo(0, 0);
    }
    if (isDomAct) {
      const wave = Math.sin(elapsed * 0.0014);
      const ry = (wave * 6.5).toFixed(2);
      const rx = (3.0 + Math.cos(elapsed * 0.0011) * 1.8).toFixed(2);
      const nextTransform = `perspective(1300px) rotateX(${rx}deg) rotateY(${ry}deg) scale(0.99)`;
      if (lastHostTransform !== nextTransform) {
        lastHostTransform = nextTransform;
        host.style.transform = nextTransform;
        host.style.transition = 'transform 160ms ease-out';
      }
    } else if (lastHostTransform) {
      lastHostTransform = '';
      host.style.transform = '';
      host.style.transition = 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
    }
  }

  function renderPixelAct(act: ActId, cols: number, rows: number, t: number, morphT: number, prevAct: ActId): string {
    const simRows = Math.max(10, rows - 1);
    const outH = simRows * 2;
    const aspect = Math.max(0.85, Math.min(2.2, (cols / Math.max(1, outH)) * 1.15));
    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l\x1b[1;1H'];
    const pLabel = gpu ? `${gpu.particleCount.toLocaleString()} WebGPU particles` : 'Navier-Stokes fluid';
    const narrow = cols < 68;
    const hud = act === 'fluid'
      ? (narrow
        ? `\x1b[1;38;2;226;157;99m01 · ${pLabel}\x1b[0m \x1b[90m· 0 <canvas>\x1b[0m\x1b[K`
        : `\x1b[1;38;2;226;157;99m01 · ${pLabel}\x1b[0m \x1b[90m· drag to stir · 256×128 pressure · 0 <canvas> · pure HTML DOM\x1b[0m\x1b[K`)
      : (narrow
        ? `\x1b[1;38;2;130;170;255m02 · 3D SDF raymarch\x1b[0m \x1b[90m· 0 <canvas>\x1b[0m\x1b[K`
        : `\x1b[1;38;2;130;170;255m02 · live 3D SDF raymarch\x1b[0m \x1b[90m· torus ↔ orb morph · move pointer to orbit · 0 <canvas>\x1b[0m\x1b[K`);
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
      if (which === '3d') return sample3dSdf(u, v, t, mouseX, mouseY, aspect);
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

    const w = Math.max(28, cols);
    const rule = '─'.repeat(Math.max(12, w - 4));
    const innerW = Math.max(16, w - 6);
    const scanPos = Math.floor((Math.sin(t * 1.6) * 0.5 + 0.5) * Math.max(4, innerW - 36));
    const domLines = host.querySelectorAll('.cloudterm-line').length;
    const domSpans = host.querySelectorAll('.cloudterm-line span').length;

    const rowsBuf: string[] = [];
    rowsBuf.push(`${hi}03 · real HTML DOM + proportional typography\x1b[0m ${dim}· @chenglou/pretext · native Cmd+F & selection\x1b[0m`);
    rowsBuf.push(`${dim}${rule}\x1b[0m`);
    rowsBuf.push('');
    rowsBuf.push(`  ${ink}This terminal is not a <canvas>.\x1b[0m`);
    rowsBuf.push(`  ${dim}Every line is live selectable HTML tilted in CSS 3D right now — zero bitmap rasterizer.\x1b[0m`);
    rowsBuf.push('');
    rowsBuf.push(`  ${teal}✓\x1b[0m  Proportional Google Sans Flex layout measured live via ${blue}@chenglou/pretext\x1b[0m`);
    rowsBuf.push(`  ${teal}✓\x1b[0m  Real clickable OSC 8 anchors → \x1b]8;;https://termlab.coey.dev/\x07${blue}\x1b[4mtermlab.coey.dev\x1b[24m\x1b[0m\x1b]8;;\x07  ·  \x1b]8;;/docs\x07${blue}\x1b[4m/docs\x1b[24m\x1b[0m\x1b]8;;\x07`);
    rowsBuf.push(`  ${teal}✓\x1b[0m  Zero WASM  ·  ${hi}25.7 KB gzip\x1b[0m  ·  18/18 VT conformance  ·  11/11 agent innerText`);
    rowsBuf.push(`  ${teal}✓\x1b[0m  Cookie-SSR theme (${hi}${skin}\x1b[0m)  ·  Click ${ink}</>\x1b[0m top-right to inspect live HTML nodes`);
    rowsBuf.push('');
    rowsBuf.push(`  ${dim}┌─ live selection & highlight sweep ${'─'.repeat(Math.max(2, innerW - 35))}┐\x1b[0m`);
    rowsBuf.push(`  ${dim}│\x1b[0m ${' '.repeat(Math.max(0, scanPos))}${hi}◆ select · copy · inspect · style with CSS\x1b[0m`);
    rowsBuf.push(`  ${dim}└${'─'.repeat(Math.max(4, innerW))}┘\x1b[0m`);
    rowsBuf.push('');
    rowsBuf.push(`  ${dim}Live DOM snapshot (${domLines} .cloudterm-line divs · ${domSpans} styled spans · 0 <canvas>):\x1b[0m`);

    const previewNodes = [
      `<div class="cloudterm-viewport" role="log" aria-live="polite">`,
      `  <div class="cloudterm-line" data-line="0"><span style="color:var(--accent)">03 · real HTML DOM</span></div>`,
      `  <div class="cloudterm-line" data-line="7"><a href="https://termlab.coey.dev/" rel="noreferrer">termlab.coey.dev</a></div>`,
      `  <div class="cloudterm-line" data-line="12"><span>style="transform: perspective(1300px) rotateY(...)"</span></div>`,
      `</div>`,
    ];
    for (const p of previewNodes) {
      rowsBuf.push(`  ${blue}${p.slice(0, Math.max(20, w - 4))}\x1b[0m`);
    }

    while (rowsBuf.length < rows - 2) {
      if (rowsBuf.length === rows - 4) {
        rowsBuf.push(`  ${spectrumStrip(Math.max(12, w - 6), t)}`);
      } else {
        rowsBuf.push('');
      }
    }
    rowsBuf[rows - 2] = `${dim}${rule}\x1b[0m`;
    rowsBuf[rows - 1] = `${dim}  viewport ${cols}×${rows}  ·  nodes ${domLines}  ·  canvas 0  ·  space pause  ·  1-5 jump\x1b[0m`;

    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l'];
    const revealRows = Math.ceil(rows * Math.min(1, morphT * 1.35));
    for (let r = 0; r < rows; r++) {
      out.push(`\x1b[${r + 1};1H${r < revealRows ? (rowsBuf[r] ?? '') : ''}\x1b[0m\x1b[K`);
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
    const plum = dark ? '\x1b[38;2;199;146;234m' : '\x1b[38;2;122;75;136m';
    const dim = '\x1b[90m';

    const hz = (59.5 + 0.4 * Math.sin(t * 3.1)).toFixed(1);
    const ms = (1.6 + 0.35 * Math.cos(t * 2.3)).toFixed(1);
    const hitPct = (98.2 + 0.8 * Math.sin(t * 1.5)).toFixed(1);

    const makeSpark = (w: number, phase: number, freq: number): string => {
      let s = '';
      for (let i = 0; i < Math.max(6, w); i++) {
        const v = 0.5 + 0.46 * Math.sin(t * freq + i * 0.31 + phase) * Math.cos(i * 0.11 - t * 1.3);
        s += SPARK[Math.max(0, Math.min(7, Math.floor(v * 7.99)))];
      }
      return s;
    };

    const rowsBuf: string[] = [];
    const wide = cols >= 92;

    if (wide) {
      const boxW = cols;
      const leftInner = Math.floor((boxW - 3) * 0.56);
      const rightInner = boxW - 3 - leftInner;
      const barW = Math.max(10, leftInner - 26);

      rowsBuf.push(`${dim}┌${'─'.repeat(boxW - 2)}┐\x1b[0m`);
      const hdrLeft = ` ${hi}04 · cloudterm@0.0.19\x1b[0m  ${teal}● ${hz} fps\x1b[0m  ${dim}frame\x1b[0m ${blue}${ms} ms\x1b[0m  ${dim}gzip\x1b[0m ${hi}25.7 KB\x1b[0m  ${dim}0 WASM · 0 <canvas>\x1b[0m`;
      const hdrRight = `${dim}${cols}×${rows} \x1b[0m`;
      const hdrGap = Math.max(1, (boxW - 2) - visLen(hdrLeft) - visLen(hdrRight));
      rowsBuf.push(`${dim}│\x1b[0m${hdrLeft}${' '.repeat(hdrGap)}${hdrRight}${dim}│\x1b[0m`);
      rowsBuf.push(`${dim}├${'─'.repeat(leftInner)}┬${'─'.repeat(rightInner)}┤\x1b[0m`);

      const leftRows: string[] = [
        ` ${ink}LIVE RENDER PIPELINE\x1b[0m`,
        ` ${dim}DOM throughput \x1b[0m ${teal}${makeSpark(leftInner - 18, 0.0, 4.4)}\x1b[0m`,
        ` ${dim}VT parser rate \x1b[0m ${blue}${makeSpark(leftInner - 18, 1.7, 3.2)}\x1b[0m`,
        ` ${dim}SGR truecolor  \x1b[0m ${plum}${makeSpark(leftInner - 18, 3.1, 3.8)}\x1b[0m`,
        ` ${dim}Row pool reuse \x1b[0m ${barMeter(0.98, barW, hi, dim)} ${ink}${hitPct}%\x1b[0m`,
        ` ${dim}Frame budget   \x1b[0m ${barMeter(0.14 + 0.06 * Math.sin(t * 2), barW, teal, dim)} ${teal}${ms}ms/16.6\x1b[0m`,
        `${dim}${'─'.repeat(leftInner)}\x1b[0m`,
        ` ${ink}TERMLAB BENCHMARK (13 WEB TERMINALS)\x1b[0m`,
        ` ${padRight('scroll-flood', 16)} ${barMeter(0.96, Math.max(8, leftInner - 38), teal, dim)} ${teal}32.3 ms\x1b[0m ${dim}#1/13\x1b[0m`,
        ` ${padRight('full-redraw', 16)} ${barMeter(0.94, Math.max(8, leftInner - 38), teal, dim)} ${teal}19.4 ms\x1b[0m ${dim}#1/13\x1b[0m`,
        ` ${padRight('shader-60hz', 16)} ${barMeter(0.84, Math.max(8, leftInner - 38), blue, dim)} ${blue}349 ms\x1b[0m  ${dim}#1 DOM\x1b[0m`,
        ` ${padRight('conformance', 16)} ${barMeter(1.0, Math.max(8, leftInner - 38), hi, dim)} ${hi}18 / 18\x1b[0m ${dim}tmux\x1b[0m`,
        ` ${padRight('agent innerText', 16)} ${barMeter(1.0, Math.max(8, leftInner - 38), hi, dim)} ${hi}11 / 11\x1b[0m ${dim}native\x1b[0m`,
        `${dim}${'─'.repeat(leftInner)}\x1b[0m`,
        ` ${ink}24-BIT SGR HALF-BLOCK SPECTRUM\x1b[0m`,
        ` ${spectrumStrip(leftInner - 2, t)}`,
        ` ${spectrumStrip(leftInner - 2, t + 1.2)}`,
      ];

      const bodyH = Math.max(8, rows - 6);
      while (leftRows.length < bodyH) {
        const idx = leftRows.length;
        const load = 0.25 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.2 + idx * 0.7));
        leftRows.push(` ${dim}lane-${String(idx - 16).padStart(2, '0')} \x1b[0m ${barMeter(load, Math.max(8, leftInner - 18), blue, dim)} ${dim}${Math.round(load * 100)}%\x1b[0m`);
      }

      const rightRows: string[] = [
        ` ${ink}OSC 133 SEMANTIC STREAM\x1b[0m`,
        `${dim}${'─'.repeat(rightInner)}\x1b[0m`,
      ];
      const events = [
        ['OSC 133;A', 'prompt start', teal],
        ['CSI ?2026h', 'sync frame begin', blue],
        ['SGR 38;2', 'truecolor span pooled', hi],
        ['OSC 133;D;0', 'block exit=0 · 1.4ms', teal],
        ['CSI ?1u', 'kitty keyboard active', plum],
        ['PRETEXT', 'monospace O(1) fast path', blue],
        ['POOL', '0 allocations · 0 gc pause', teal],
        ['DOM', '0 <canvas> · selectable text', hi],
      ];
      const tickOff = Math.floor(t * 3.5);
      for (let i = 0; i < bodyH - 2; i++) {
        const ev = events[(i + tickOff) % events.length]!;
        const seq = String(tickOff + i + 1040).padStart(4, '0');
        rightRows.push(` ${dim}#${seq}\x1b[0m ${ev[2]}${padRight(ev[0]!, 12)}\x1b[0m ${dim}${ev[1]}\x1b[0m`);
      }

      for (let r = 0; r < bodyH; r++) {
        const L = fitCell(leftRows[r] ?? '', leftInner);
        const R = fitCell(rightRows[r] ?? '', rightInner);
        rowsBuf.push(`${dim}│\x1b[0m${L}${dim}│\x1b[0m${R}${dim}│\x1b[0m`);
      }

      rowsBuf.push(`${dim}├${'─'.repeat(leftInner)}┴${'─'.repeat(rightInner)}┤\x1b[0m`);
      const ftr = ` ${dim}keys:\x1b[0m ${ink}1-5\x1b[0m ${dim}acts ·\x1b[0m ${ink}space\x1b[0m ${dim}pause ·\x1b[0m ${ink}</>\x1b[0m ${dim}live DOM inspector · click logo for theme\x1b[0m`;
      rowsBuf.push(`${dim}│\x1b[0m${fitCell(ftr, boxW - 2)}${dim}│\x1b[0m`);
      rowsBuf.push(`${dim}└${'─'.repeat(boxW - 2)}┘\x1b[0m`);
    } else {
      const inner = Math.max(20, cols - 2);
      const sw = Math.max(8, inner - 14);
      rowsBuf.push(`${dim}┌${'─'.repeat(inner)}┐\x1b[0m`);
      rowsBuf.push(`${dim}│\x1b[0m${fitCell(` ${hi}04 · TUI\x1b[0m ${teal}● ${hz}fps\x1b[0m ${dim}25.7KB gz\x1b[0m`, inner)}${dim}│\x1b[0m`);
      rowsBuf.push(`${dim}├${'─'.repeat(inner)}┤\x1b[0m`);
      const mobileLines = [
        ` ${dim}DOM \x1b[0m ${teal}${makeSpark(sw, 0, 4.4)}\x1b[0m`,
        ` ${dim}VT  \x1b[0m ${blue}${makeSpark(sw, 1.5, 3.2)}\x1b[0m`,
        ` ${dim}SGR \x1b[0m ${plum}${makeSpark(sw, 3.0, 3.8)}\x1b[0m`,
        ` ${dim}Hit \x1b[0m ${barMeter(0.98, Math.max(6, sw - 6), hi, dim)} ${ink}${hitPct}%\x1b[0m`,
        `${dim}${'─'.repeat(inner)}\x1b[0m`,
        ` ${ink}termlab (13 terminals)\x1b[0m`,
        ` ${padRight('scroll-flood', 15)} ${teal}32.3ms #1\x1b[0m`,
        ` ${padRight('full-redraw', 15)} ${teal}19.4ms #1\x1b[0m`,
        ` ${padRight('conformance', 15)} ${hi}18/18 VT\x1b[0m`,
        ` ${padRight('agent text', 15)} ${hi}11/11 AX\x1b[0m`,
        `${dim}${'─'.repeat(inner)}\x1b[0m`,
        ` ${spectrumStrip(inner - 2, t)}`,
        ` ${spectrumStrip(inner - 2, t + 1.2)}`,
      ];
      const bodyH = Math.max(8, rows - 4);
      const tickOff = Math.floor(t * 3);
      while (mobileLines.length < bodyH) {
        const seq = tickOff + mobileLines.length;
        mobileLines.push(` ${dim}#${seq}\x1b[0m ${teal}OSC 133;D;0\x1b[0m ${dim}0 <canvas>\x1b[0m`);
      }
      for (let r = 0; r < bodyH; r++) {
        rowsBuf.push(`${dim}│\x1b[0m${fitCell(mobileLines[r] ?? '', inner)}${dim}│\x1b[0m`);
      }
      rowsBuf.push(`${dim}└${'─'.repeat(inner)}┘\x1b[0m`);
    }

    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l'];
    const revealRows = Math.ceil(rows * Math.min(1, morphT * 1.4));
    for (let r = 0; r < rows; r++) {
      out.push(`\x1b[${r + 1};1H${r < revealRows ? (rowsBuf[r] ?? '') : ''}\x1b[0m\x1b[K`);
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
      const targetStep = Math.min(DEMO_REPL_SCRIPTS.length - 1, Math.floor(elapsed / 2000));
      const localMs = elapsed - targetStep * 2000;
      const src = DEMO_REPL_SCRIPTS[targetStep]!;
      replScriptStep = targetStep;
      replTypedChars = Math.min(src.length, Math.floor(localMs / 20));
      if (replTypedChars >= src.length && replLastEvalStep < targetStep) {
        replLastEvalStep = targetStep;
        void evalInWorker(src).then((res) => {
          userReplHistory.push({ cmd: src, ...res });
          if (userReplHistory.length > 10) userReplHistory.shift();
        });
      }
    }

    const activePromptText = paused
      ? userReplInput
      : (DEMO_REPL_SCRIPTS[replScriptStep] ?? '').slice(0, replTypedChars);
    const caret = Math.floor(performance.now() / 480) % 2 === 0 ? `${hi}▏\x1b[0m` : ' ';
    const rule = '─'.repeat(Math.max(12, cols - 2));

    const lines: string[] = [
      `${hi}05 · isolated Web Worker JS REPL\x1b[0m ${dim}· live execution · start typing anytime to take over\x1b[0m`,
      `${dim}${rule}\x1b[0m`,
      '',
    ];
    const maxHistory = Math.max(2, Math.floor((rows - 8) / 3));
    for (const h of userReplHistory.slice(-maxHistory)) {
      lines.push(`  ${hi}>\x1b[0m ${ink}${h.cmd.slice(0, Math.max(18, cols - 6))}\x1b[0m`);
      lines.push(`  ${h.ok ? teal : red}${h.out.slice(0, Math.max(18, cols - 14))}\x1b[0m ${dim}(${h.ms}ms)\x1b[0m`);
      lines.push('');
    }
    lines.push(`  ${hi}>\x1b[0m ${ink}${activePromptText}\x1b[0m${caret}`);

    while (lines.length < rows - 2) lines.push('');
    lines[rows - 2] = `${dim}${rule}\x1b[0m`;
    lines[rows - 1] = paused
      ? `${teal}  interactive mode\x1b[0m ${dim}· press Enter to eval in Web Worker · click play to resume showreel\x1b[0m`
      : `${dim}  Web Worker sandbox · ${userReplHistory.length} evaluated turns · type any JS expression to pause & interact\x1b[0m`;

    const out: string[] = ['\x1b[?2026h\x1b[?25l\x1b[?7l'];
    const revealRows = Math.ceil(rows * Math.min(1, morphT * 1.4));
    for (let r = 0; r < rows; r++) {
      out.push(`\x1b[${r + 1};1H${r < revealRows ? (lines[r] ?? '') : ''}\x1b[0m\x1b[K`);
    }
    out.push('\x1b[?2026l');
    return out.join('');
  }

  let lastFrameAt = performance.now();
  let lastRenderAt = 0;

  function notifyActChange(actId: ActId, progress: number): void {
    const key = `${actId}:${Math.round(progress * 200)}`;
    if (key === lastActProgressKey) return;
    lastActProgressKey = key;
    cbs.onActChange?.(actId, progress);
  }

  async function renderFrame(now: number, dt: number, force = false): Promise<void> {
    if (disposed || cosmActive) return;
    const currentAct = ACTS[actIdx]!;
    let elapsed = paused ? 0 : now - actStartedAt;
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
    const progress = paused ? 1 : Math.min(1, elapsed / act.durationMs);
    // Paused acts paint once, so that single frame must be the finished one.
    const morphT = paused ? 1 : Math.min(1, (now - morphStartedAt) / MORPH_MS);

    notifyActChange(act.id, progress);
    applyActDomStyle(act.id, elapsed);

    const isPixelAct = act.id === 'fluid' || act.id === '3d';
    const minInterval = isPixelAct ? 16 : 65;

    if (force || now - lastRenderAt >= minInterval) {
      lastRenderAt = now;
      const t = now * 0.001;
      const cols = Math.max(24, term.cols);
      const rows = Math.max(12, term.rows);

      if (act.id === 'fluid' && gpu) {
        const px = await gpu.step(t, dt, mouseX, mouseY, mouseDx, mouseDy, mouseDown);
        if (px) lastGpuPixels = px;
        if (disposed || cosmActive) return;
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
  }

  function requestRenderOnce(): void {
    if (disposed || !paused || onceRafId) return;
    onceRafId = requestAnimationFrame(() => {
      onceRafId = 0;
      void renderFrame(performance.now(), 0.016, true);
    });
  }

  function scheduleTick(): void {
    if (disposed || paused || rafId || (typeof document !== 'undefined' && document.hidden)) return;
    rafId = requestAnimationFrame(() => void tick());
  }

  async function tick(): Promise<void> {
    rafId = 0;
    if (disposed || paused || (typeof document !== 'undefined' && document.hidden)) return;
    const now = performance.now();
    const dt = Math.min(0.033, Math.max(0.008, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    await renderFrame(now, dt, false);
    scheduleTick();
  }

  const onVisibilityChange = () => {
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else if (!paused) {
      lastFrameAt = performance.now();
      scheduleTick();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  // Paint one crisp initial hero frame on boot, then remain idle (0 DOM mutations/sec) until user interacts.
  cbs.onPauseChange?.(paused);
  void renderFrame(performance.now(), 0.016, true);

  return {
    term,
    setSkin(next: SkinId) {
      skin = next;
      term.setTheme(SKIN_THEMES[next].theme);
      requestRenderOnce();
    },
    jumpTo,
    playCosm,
    setPaused,
    isPaused: () => paused,
    focus() {
      term.focus();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(onceRafId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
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
