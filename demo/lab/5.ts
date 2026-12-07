import { mount } from '../../src/index.js';
import { LAB_SKINS, wireLabSkins } from './shared.ts';

const GW = 256;
const GH = 128;
const MAX_PARTICLES = 8_000_000;

const WGSL_COMMON = `
struct Params {
  gridW: u32,
  gridH: u32,
  outW: u32,
  outH: u32,
  particleCount: u32,
  mode: u32,
  windTunnel: u32,
  mouseDown: u32,
  dt: f32,
  time: f32,
  mouseX: f32,
  mouseY: f32,
  mouseDx: f32,
  mouseDy: f32,
  pad0: f32,
  pad1: f32,
};

fn isObstacle(x: f32, y: f32, windTunnel: u32) -> bool {
  if (windTunnel == 0u) { return false; }
  let dx = (x - 0.28) * 2.0;
  let dy = (y - 0.50);
  return (dx * dx + dy * dy) < 0.013;
}

fn idx(x: i32, y: i32, w: i32, h: i32) -> u32 {
  let cx = clamp(x, 0, w - 1);
  let cy = clamp(y, 0, h - 1);
  return u32(cy * w + cx);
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
  let h0 = hash(i * 3u + 1u);
  let h1 = hash(i * 3u + 2u);
  let h2 = hash(i * 3u + 3u);
  var x = h0;
  var y = h1;
  if (isObstacle(x, y, P.windTunnel)) {
    x = fract(x + 0.35);
  }
  let vx = (h2 - 0.5) * 0.02 + select(0.0, 0.22, P.windTunnel != 0u);
  let vy = (hash(i * 7u + 5u) - 0.5) * 0.02;
  particles[i] = vec4<f32>(x, y, vx, vy);
}
`;

const WGSL_ADVECT_VEL = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> velIn: array<vec2<f32>>;
@group(0) @binding(2) var<storage, read_write> velOut: array<vec2<f32>>;

fn sampleVel(u: f32, v: f32, w: i32, h: i32) -> vec2<f32> {
  let fx = clamp(u, 0.0, 1.0) * f32(w - 1);
  let fy = clamp(v, 0.0, 1.0) * f32(h - 1);
  let x0 = i32(floor(fx));
  let y0 = i32(floor(fy));
  let tx = fx - f32(x0);
  let ty = fy - f32(y0);
  let a = velIn[idx(x0, y0, w, h)];
  let b = velIn[idx(x0 + 1, y0, w, h)];
  let c = velIn[idx(x0, y0 + 1, w, h)];
  let d = velIn[idx(x0 + 1, y0 + 1, w, h)];
  return mix(mix(a, b, tx), mix(c, d, tx), ty);
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW);
  let h = i32(P.gridH);
  let x = i32(gid.x);
  let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  let u = (f32(x) + 0.5) / f32(w);
  let v = (f32(y) + 0.5) / f32(h);
  let id = u32(y * w + x);

  if (isObstacle(u, v, P.windTunnel)) {
    velOut[id] = vec2<f32>(0.0, 0.0);
    return;
  }

  let cur = velIn[id];
  var vel = sampleVel(u - cur.x * P.dt * 0.45, v - cur.y * P.dt * 0.9, w, h) * 0.994;

  if (P.windTunnel != 0u) {
    if (x < 6) {
      let jet = 0.62 + 0.14 * sin(v * 18.0 + P.time * 2.8);
      vel = mix(vel, vec2<f32>(jet, 0.03 * sin(P.time * 3.1 + v * 9.0)), 0.35);
    }
  } else {
    let a = P.time * 0.9;
    let j1x = 0.25 + 0.12 * cos(a);
    let j1y = 0.50 + 0.24 * sin(a * 1.3);
    let d1 = vec2<f32>((u - j1x) * 2.0, v - j1y);
    let e1 = exp(-dot(d1, d1) * 42.0);
    vel += vec2<f32>(cos(a + 0.4), sin(a * 1.3)) * e1 * 0.16;

    let j2x = 0.75 + 0.12 * sin(a * 0.8);
    let j2y = 0.50 + 0.24 * cos(a * 1.1);
    let d2 = vec2<f32>((u - j2x) * 2.0, v - j2y);
    let e2 = exp(-dot(d2, d2) * 42.0);
    vel += vec2<f32>(-cos(a * 0.8), -sin(a * 1.1)) * e2 * 0.16;
  }

  if (P.mouseDown != 0u) {
    let dm = vec2<f32>((u - P.mouseX) * 2.0, v - P.mouseY);
    let falloff = exp(-dot(dm, dm) * 65.0);
    vel += vec2<f32>(P.mouseDx, P.mouseDy) * falloff * 16.0;
  }

  if (y == 0 || y == h - 1) { vel.y = -vel.y * 0.4; }
  velOut[id] = clamp(vel, vec2<f32>(-2.4, -2.4), vec2<f32>(2.4, 2.4));
}
`;

const WGSL_DIV = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> vel: array<vec2<f32>>;
@group(0) @binding(2) var<storage, read_write> divOut: array<f32>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW);
  let h = i32(P.gridH);
  let x = i32(gid.x);
  let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  let L = vel[idx(x - 1, y, w, h)].x;
  let R = vel[idx(x + 1, y, w, h)].x;
  let B = vel[idx(x, y - 1, w, h)].y;
  let T = vel[idx(x, y + 1, w, h)].y;
  divOut[u32(y * w + x)] = 0.5 * ((R - L) + (T - B));
}
`;

const WGSL_JACOBI = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> divBuf: array<f32>;
@group(0) @binding(2) var<storage, read> pIn: array<f32>;
@group(0) @binding(3) var<storage, read_write> pOut: array<f32>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW);
  let h = i32(P.gridH);
  let x = i32(gid.x);
  let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  let id = u32(y * w + x);
  if (P.windTunnel != 0u && x >= w - 2) {
    pOut[id] = 0.0;
    return;
  }
  let pL = pIn[idx(x - 1, y, w, h)];
  let pR = pIn[idx(x + 1, y, w, h)];
  let pB = pIn[idx(x, y - 1, w, h)];
  let pT = pIn[idx(x, y + 1, w, h)];
  pOut[id] = (pL + pR + pB + pT - divBuf[id]) * 0.25 * 0.996;
}
`;

const WGSL_PROJECT = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> press: array<f32>;
@group(0) @binding(2) var<storage, read_write> vel: array<vec2<f32>>;

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let w = i32(P.gridW);
  let h = i32(P.gridH);
  let x = i32(gid.x);
  let y = i32(gid.y);
  if (x >= w || y >= h) { return; }
  let u = (f32(x) + 0.5) / f32(w);
  let v = (f32(y) + 0.5) / f32(h);
  let id = u32(y * w + x);
  if (isObstacle(u, v, P.windTunnel)) {
    vel[id] = vec2<f32>(0.0, 0.0);
    return;
  }
  let pL = press[idx(x - 1, y, w, h)];
  let pR = press[idx(x + 1, y, w, h)];
  let pB = press[idx(x, y - 1, w, h)];
  let pT = press[idx(x, y + 1, w, h)];
  vel[id] -= 0.5 * vec2<f32>(pR - pL, pT - pB);
}
`;

const WGSL_CLEAR_ACC = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> acc: array<u32>;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let total = P.outW * P.outH * 2u;
  if (gid.x < total) { acc[gid.x] = 0u; }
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
  let w = i32(P.gridW);
  let h = i32(P.gridH);
  let gx = clamp(i32(pt.x * f32(w)), 0, w - 1);
  let gy = clamp(i32(pt.y * f32(h)), 0, h - 1);
  let gId = u32(gy * w + gx);

  let fv = vel[gId];
  let pL = press[idx(gx - 1, gy, w, h)];
  let pR = press[idx(gx + 1, gy, w, h)];
  let pB = press[idx(gx, gy - 1, w, h)];
  let pT = press[idx(gx, gy + 1, w, h)];
  let gradP = vec2<f32>(pR - pL, pT - pB);

  pt.z = mix(pt.z, fv.x, 0.32) - gradP.x * 0.45;
  pt.w = mix(pt.w, fv.y, 0.32) - gradP.y * 0.45;
  pt.x += pt.z * P.dt * 0.42;
  pt.y += pt.w * P.dt * 0.84;

  if (P.windTunnel != 0u) {
    if (pt.x >= 1.0 || pt.x < 0.0) {
      pt.x = hash((i * 5u) ^ u32(P.time * 1200.0)) * 0.03;
      let band = f32(i % 7u);
      pt.y = clamp(0.14 + band * 0.12 + (hash(i * 11u + 3u) - 0.5) * 0.045, 0.02, 0.98);
      pt.z = 0.56;
      pt.w = 0.0;
    }
    if (pt.y < 0.0) { pt.y = 0.002; pt.w = abs(pt.w) * 0.5; }
    if (pt.y >= 1.0) { pt.y = 0.998; pt.w = -abs(pt.w) * 0.5; }
    if (isObstacle(pt.x, pt.y, 1u)) {
      let dx = (pt.x - 0.28) * 2.0;
      let dy = pt.y - 0.50;
      let len = max(0.001, sqrt(dx * dx + dy * dy));
      let nx = dx / len;
      let ny = dy / len;
      pt.x = 0.28 + nx * 0.062;
      pt.y = 0.50 + ny * 0.124;
      pt.z = nx * 0.22;
      pt.w = ny * 0.28;
    }
  } else {
    pt.x = fract(pt.x + 1.0);
    pt.y = fract(pt.y + 1.0);
  }

  particles[i] = pt;

  let ox = clamp(u32(pt.x * f32(P.outW)), 0u, P.outW - 1u);
  let oy = clamp(u32(pt.y * f32(P.outH)), 0u, P.outH - 1u);
  let cell = (oy * P.outW + ox) * 2u;
  let spd = u32(clamp(length(vec2<f32>(pt.z, pt.w)) * 180.0, 0.0, 255.0));
  atomicAdd(&acc[cell], 1u);
  atomicAdd(&acc[cell + 1u], spd);
}
`;

const WGSL_TONEMAP = WGSL_COMMON + `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read> acc: array<u32>;
@group(0) @binding(2) var<storage, read> vel: array<vec2<f32>>;
@group(0) @binding(3) var<storage, read> press: array<f32>;
@group(0) @binding(4) var<storage, read_write> rgbOut: array<u32>;

fn packRgb(c: vec3<f32>) -> u32 {
  let s = clamp(c, vec3<f32>(0.0), vec3<f32>(1.0)) * 255.0;
  return (u32(s.r) << 16u) | (u32(s.g) << 8u) | u32(s.b);
}

@compute @workgroup_size(16, 16)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let ox = gid.x;
  let oy = gid.y;
  if (ox >= P.outW || oy >= P.outH) { return; }
  let u = (f32(ox) + 0.5) / f32(P.outW);
  let v = (f32(oy) + 0.5) / f32(P.outH);
  let outId = oy * P.outW + ox;

  if (isObstacle(u, v, P.windTunnel)) {
    let dx = (u - 0.28) * 2.0;
    let dy = v - 0.50;
    let rim = smoothstep(0.008, 0.013, dx * dx + dy * dy);
    rgbOut[outId] = packRgb(mix(vec3<f32>(0.10, 0.13, 0.20), vec3<f32>(0.88, 0.62, 0.39), rim));
    return;
  }

  let w = i32(P.gridW);
  let h = i32(P.gridH);
  let gx = clamp(i32(u * f32(w)), 0, w - 1);
  let gy = clamp(i32(v * f32(h)), 0, h - 1);
  let gId = u32(gy * w + gx);

  let count = f32(acc[outId * 2u]);
  let avgPerCell = max(1.0, f32(P.particleCount) / f32(P.outW * P.outH));
  let dens = clamp(log2(1.0 + count / (avgPerCell * 0.45)) * 0.55, 0.0, 1.5);
  let spd = select(0.0, f32(acc[outId * 2u + 1u]) / (count * 140.0), count > 0.5);
  let pres = press[gId];

  let vL = vel[idx(gx - 1, gy, w, h)].y;
  let vR = vel[idx(gx + 1, gy, w, h)].y;
  let uB = vel[idx(gx, gy - 1, w, h)].x;
  let uT = vel[idx(gx, gy + 1, w, h)].x;
  let curl = (vR - vL) - (uT - uB);

  var col = vec3<f32>(0.03, 0.05, 0.09);

  if (P.mode == 0u) {
    let pPos = clamp(pres * 4.5, 0.0, 1.0);
    let pNeg = clamp(-pres * 4.5, 0.0, 1.0);
    let streamCol = mix(vec3<f32>(0.14, 0.52, 0.96), vec3<f32>(0.98, 0.72, 0.36), clamp(spd * 1.15, 0.0, 1.0));
    let hot = vec3<f32>(1.0, 0.96, 0.90) * clamp(dens - 0.88, 0.0, 0.8);
    col = col + streamCol * dens * 0.88 + hot + vec3<f32>(0.92, 0.34, 0.24) * pPos * 0.48 + vec3<f32>(0.14, 0.80, 0.92) * pNeg * 0.44;
  } else if (P.mode == 1u) {
    let pScaled = clamp(pres * 18.0, -1.0, 1.0);
    let posC = vec3<f32>(0.96, 0.40, 0.24) * max(0.0, pScaled);
    let negC = vec3<f32>(0.20, 0.68, 0.98) * max(0.0, -pScaled);
    let iso = smoothstep(0.92, 0.99, abs(sin(pres * 95.0)));
    col = vec3<f32>(0.05, 0.07, 0.13) + posC + negC + vec3<f32>(0.92, 0.95, 1.0) * iso * 0.35 + vec3<f32>(0.8, 0.85, 1.0) * dens * 0.18;
  } else if (P.mode == 2u) {
    let cPos = clamp(curl * 3.5, 0.0, 1.0);
    let cNeg = clamp(-curl * 3.5, 0.0, 1.0);
    col = vec3<f32>(0.06, 0.07, 0.10) + vec3<f32>(0.98, 0.56, 0.26) * cPos + vec3<f32>(0.24, 0.84, 0.82) * cNeg + vec3<f32>(0.95, 0.97, 1.0) * dens * 0.25;
  } else {
    let d = clamp(dens * 0.9, 0.0, 1.0);
    col = vec3<f32>(
      smoothstep(0.05, 0.72, d),
      smoothstep(0.28, 0.92, d) * 0.85,
      smoothstep(0.60, 1.00, d) * 0.95 + (1.0 - d) * d * 0.55,
    );
  }

  rgbOut[outId] = packRgb(col);
}
`;

const vessel = document.getElementById('vessel') as HTMLElement;
const host = document.getElementById('term-host') as HTMLElement;
const enc = new TextEncoder();

const term = await mount(host, {
  interactive: false,
  theme: {
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
    fontSize: 12.5,
    lineHeight: 1.25,
    background: 'transparent',
    foreground: '#eef1fb',
    cursor: '#e29d63',
    palette: LAB_SKINS.dusk.theme.palette,
  },
});

wireLabSkins('dusk', (next) => {
  term.setTheme({ palette: LAB_SKINS[next].theme.palette });
});

let activeParticles = MAX_PARTICLES;
let vizMode = 0;
let windTunnel = 1;
let needsReset = false;

let mouseDown = 0;
let mouseX = 0.5;
let mouseY = 0.5;
let mouseDx = 0;
let mouseDy = 0;

vessel.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('.hud-ctrl')) return;
  mouseDown = 1;
  const r = vessel.getBoundingClientRect();
  mouseX = (e.clientX - r.left) / r.width;
  mouseY = (e.clientY - r.top) / r.height;
  mouseDx = 0;
  mouseDy = 0;
});
window.addEventListener('pointermove', (e) => {
  if (!mouseDown) return;
  const r = vessel.getBoundingClientRect();
  const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
  mouseDx = nx - mouseX;
  mouseDy = ny - mouseY;
  mouseX = nx;
  mouseY = ny;
});
window.addEventListener('pointerup', () => {
  mouseDown = 0;
  mouseDx = 0;
  mouseDy = 0;
});

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-count]')) {
  btn.addEventListener('click', () => {
    activeParticles = Number(btn.dataset.count);
    for (const b of document.querySelectorAll('[data-count]')) b.classList.toggle('active', b === btn);
  });
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  btn.addEventListener('click', () => {
    vizMode = Number(btn.dataset.mode);
    for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('active', b === btn);
  });
}
const btnTunnel = document.getElementById('btn-tunnel') as HTMLButtonElement;
btnTunnel.addEventListener('click', () => {
  windTunnel = windTunnel ? 0 : 1;
  btnTunnel.classList.toggle('active', windTunnel === 1);
  btnTunnel.textContent = windTunnel ? 'wind tunnel: on' : 'wind tunnel: off';
  needsReset = true;
});
document.getElementById('btn-reset')?.addEventListener('click', () => { needsReset = true; });

async function bootGpu(): Promise<void> {
  const dbg = (s: string) => {
    (window as unknown as Record<string, unknown>).__lab5 = s;
    term.write(enc.encode(`\x1b[H\x1b[90m[${s}]\x1b[0m\x1b[K`));
  };
  dbg('checking navigator.gpu');
  const navGpu = (navigator as unknown as { gpu?: GPU }).gpu;
  if (!navGpu) {
    term.write(enc.encode('\x1b[1;31mWebGPU unavailable in this browser.\x1b[0m Open in Chrome / Safari / cmux browser with GPU enabled.\r\n'));
    return;
  }
  dbg('requestAdapter');
  const adapter = await navGpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) {
    term.write(enc.encode('\x1b[1;31mNo WebGPU adapter found.\x1b[0m\r\n'));
    return;
  }
  dbg('requestDevice');
  const wantStorage = Math.min(adapter.limits.maxStorageBufferBindingSize, 256 * 1024 * 1024);
  const wantBuffer = Math.min(adapter.limits.maxBufferSize, 256 * 1024 * 1024);
  const device = await adapter.requestDevice({
    requiredLimits: {
      maxStorageBufferBindingSize: wantStorage,
      maxBufferSize: wantBuffer,
    },
  });

  device.addEventListener('uncapturederror', (ev) => {
    const err = (ev as unknown as { error?: { message?: string } }).error?.message ?? 'WebGPU error';
    term.write(enc.encode(`\x1b[H\x1b[1;31mGPU error:\x1b[0m ${err}\r\n`));
  });

  const maxAllowedParticles = Math.min(MAX_PARTICLES, Math.floor(wantStorage / 16));
  activeParticles = Math.min(activeParticles, maxAllowedParticles);

  const cols = Math.max(40, Math.min(180, term.cols));
  const simRows = Math.max(16, Math.min(54, term.rows - 3));
  const outW = cols;
  const outH = simRows * 2;
  const outPixels = outW * outH;
  const outBytes = outPixels * 4;

  const paramsBuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const velBytes = GW * GH * 8;
  const scalarBytes = GW * GH * 4;
  const velA = device.createBuffer({ size: velBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const velB = device.createBuffer({ size: velBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  const divBuf = device.createBuffer({ size: scalarBytes, usage: GPUBufferUsage.STORAGE });
  const pressA = device.createBuffer({ size: scalarBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const pressB = device.createBuffer({ size: scalarBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const particleBuf = device.createBuffer({ size: maxAllowedParticles * 16, usage: GPUBufferUsage.STORAGE });
  const accBuf = device.createBuffer({ size: outPixels * 8, usage: GPUBufferUsage.STORAGE });
  const rgbBuf = device.createBuffer({ size: outBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const readBuf = device.createBuffer({ size: outBytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });

  const mkPipe = async (name: string, code: string) => {
    const mod = device.createShaderModule({ code });
    const info = await mod.getCompilationInfo();
    const errs = info.messages.filter((m) => m.type === 'error');
    if (errs.length > 0) {
      throw new Error(`WGSL ${name}: ${errs.map((e) => `L${e.lineNum}:${e.message}`).join('; ')}`);
    }
    return device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: mod, entryPoint: 'main' },
    });
  };

  const pInit = await mkPipe('init', WGSL_INIT);
  const pAdvectVel = await mkPipe('advectVel', WGSL_ADVECT_VEL);
  const pDiv = await mkPipe('div', WGSL_DIV);
  const pJacobi = await mkPipe('jacobi', WGSL_JACOBI);
  const pProject = await mkPipe('project', WGSL_PROJECT);
  const pClearAcc = await mkPipe('clearAcc', WGSL_CLEAR_ACC);
  const pParticles = await mkPipe('particles', WGSL_PARTICLES);
  const pTone = await mkPipe('tone', WGSL_TONEMAP);
  dbg('pipelines ready');

  const bg = (pipe: GPUComputePipeline, bufs: GPUBuffer[]) => device.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })),
  });

  const bgInit = bg(pInit, [paramsBuf, particleBuf]);
  const bgAdvVel = bg(pAdvectVel, [paramsBuf, velA, velB]);
  const bgDiv = bg(pDiv, [paramsBuf, velB, divBuf]);
  const bgJacAB = bg(pJacobi, [paramsBuf, divBuf, pressA, pressB]);
  const bgJacBA = bg(pJacobi, [paramsBuf, divBuf, pressB, pressA]);
  const bgProj = bg(pProject, [paramsBuf, pressA, velB]);
  const bgClearAcc = bg(pClearAcc, [paramsBuf, accBuf]);
  const bgParticles = bg(pParticles, [paramsBuf, velA, pressA, particleBuf, accBuf]);
  const bgTone = bg(pTone, [paramsBuf, accBuf, velA, pressA, rgbBuf]);

  const u32View = new Uint32Array(16);
  const f32View = new Float32Array(u32View.buffer);

  function writeUniforms(t: number, dt: number): void {
    u32View[0] = GW;
    u32View[1] = GH;
    u32View[2] = outW;
    u32View[3] = outH;
    u32View[4] = activeParticles;
    u32View[5] = vizMode;
    u32View[6] = windTunnel;
    u32View[7] = mouseDown;
    f32View[8] = dt;
    f32View[9] = t;
    f32View[10] = mouseX;
    f32View[11] = mouseY;
    f32View[12] = mouseDx;
    f32View[13] = mouseDy;
    f32View[14] = 0;
    f32View[15] = 0;
    device.queue.writeBuffer(paramsBuf, 0, u32View);
  }

  function resetSim(): void {
    writeUniforms(0, 0.016);
    const encCmd = device.createCommandEncoder();
    encCmd.clearBuffer(velA);
    encCmd.clearBuffer(velB);
    encCmd.clearBuffer(pressA);
    encCmd.clearBuffer(pressB);
    const pass = encCmd.beginComputePass();
    pass.setPipeline(pInit);
    pass.setBindGroup(0, bgInit);
    pass.dispatchWorkgroups(Math.ceil(maxAllowedParticles / 256));
    pass.end();
    device.queue.submit([encCmd.finish()]);
  }

  resetSim();
  dbg('resetSim submitted');

  const adapterName = (adapter as unknown as { info?: { vendor?: string; architecture?: string } }).info?.vendor ?? 'gpu';
  const modeNames = ['fluid + air pressure', 'air pressure ∇p', 'schlieren curl', 'thermal density'];
  let frames = 0;
  let fps = 60;
  let fpsStart = performance.now();
  let lastT = performance.now();
  let busy = false;

  async function frame(): Promise<void> {
    if (busy) {
      requestAnimationFrame(() => void frame());
      return;
    }
    busy = true;
    const now = performance.now();
    const dt = Math.min(0.033, Math.max(0.008, (now - lastT) / 1000));
    lastT = now;

    if (needsReset) {
      needsReset = false;
      resetSim();
    }

    writeUniforms(now * 0.001, dt);
    const tGpu0 = performance.now();
    const cmd = device.createCommandEncoder();

    const dispatch = (
      pipe: GPUComputePipeline,
      bindGroup: GPUBindGroup,
      x: number,
      y = 1,
    ) => {
      const pass = cmd.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bindGroup);
      pass.dispatchWorkgroups(x, y);
      pass.end();
    };

    dispatch(pAdvectVel, bgAdvVel, GW / 16, GH / 16);
    dispatch(pDiv, bgDiv, GW / 16, GH / 16);
    for (let it = 0; it < 8; it++) {
      dispatch(pJacobi, bgJacAB, GW / 16, GH / 16);
      dispatch(pJacobi, bgJacBA, GW / 16, GH / 16);
    }
    dispatch(pProject, bgProj, GW / 16, GH / 16);

    cmd.copyBufferToBuffer(velB, 0, velA, 0, velBytes);

    dispatch(pClearAcc, bgClearAcc, Math.ceil((outPixels * 2) / 256));
    dispatch(pParticles, bgParticles, Math.ceil(activeParticles / 256));
    dispatch(pTone, bgTone, Math.ceil(outW / 16), Math.ceil(outH / 16));

    cmd.copyBufferToBuffer(rgbBuf, 0, readBuf, 0, outBytes);
    (window as unknown as Record<string, unknown>).__lab5 = 'submitting';
    device.pushErrorScope('validation');
    device.queue.submit([cmd.finish()]);
    const vErr = await device.popErrorScope();
    if (vErr) {
      throw new Error(`GPU validation: ${vErr.message}`);
    }
    (window as unknown as Record<string, unknown>).__lab5 = 'mapping';
    await readBuf.mapAsync(GPUMapMode.READ);
    (window as unknown as Record<string, unknown>).__lab5 = 'running';
    const pixels = new Uint32Array(readBuf.getMappedRange());
    const gpuMs = Math.round((performance.now() - tGpu0) * 10) / 10;

    frames += 1;
    if (now - fpsStart >= 500) {
      fps = Math.round((frames * 1000) / (now - fpsStart));
      frames = 0;
      fpsStart = now;
    }

    const out: string[] = ['\x1b[?2026h\x1b[H'];
    const pStr = activeParticles.toLocaleString();
    const kb = Math.round(outBytes / 1024);
    out.push(
      `\x1b[1;38;2;226;157;99m${pStr} particles\x1b[0m `
      + `\x1b[90m· WebGPU compute (${adapterName} Vulkan/Metal) · ${GW}×${GH} Navier-Stokes pressure · ${modeNames[vizMode]} · ${kb}KB readback · 0 <canvas> · \x1b[1;32m${fps} fps\x1b[0m \x1b[90m(${gpuMs}ms)\x1b[0m\x1b[K\r\n`,
    );

    for (let r = 0; r < simRows; r++) {
      const topOff = r * 2 * outW;
      const botOff = (r * 2 + 1) * outW;
      let line = '';
      for (let c = 0; c < outW; c++) {
        const top = pixels[topOff + c]!;
        const bot = pixels[botOff + c]!;
        line += `\x1b[38;2;${(top >> 16) & 255};${(top >> 8) & 255};${top & 255};48;2;${(bot >> 16) & 255};${(bot >> 8) & 255};${bot & 255}m▀`;
      }
      out.push(line + '\x1b[0m' + (r < simRows - 1 ? '\r\n' : ''));
    }
    out.push('\x1b[?2026l');
    readBuf.unmap();

    mouseDx *= 0.6;
    mouseDy *= 0.6;
    term.write(enc.encode(out.join('')));
    busy = false;
    requestAnimationFrame(() => {
      frame().catch((err) => {
        (window as unknown as Record<string, unknown>).__lab5 = `err:${String(err)}`;
        term.write(enc.encode(`\x1b[H\x1b[1;31mFrame error:\x1b[0m ${String(err)}\r\n`));
      });
    });
  }

  frame().catch((err) => {
    (window as unknown as Record<string, unknown>).__lab5 = `err:${String(err)}`;
    term.write(enc.encode(`\x1b[H\x1b[1;31mFrame error:\x1b[0m ${String(err)}\r\n`));
  });
}

bootGpu().catch((err) => {
  term.write(enc.encode(`\x1b[1;31mWebGPU init failed:\x1b[0m ${String(err)}\r\n`));
});
