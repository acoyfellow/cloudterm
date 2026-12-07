import { mount } from '../src/index.ts';

const LOOP = 6;
let PW = 0;
let PH = 0;
let ASPECT = 1;
let R = new Float32Array(0);
let G = new Float32Array(0);
let B = new Float32Array(0);

type RGB = [number, number, number];
const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

function hash(n: number): number {
  let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

function put(x: number, y: number, c: RGB, a = 1): void {
  const xi = x | 0;
  const yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= PW || yi >= PH) return;
  const i = yi * PW + xi;
  R[i] = mix(R[i]!, c[0], a);
  G[i] = mix(G[i]!, c[1], a);
  B[i] = mix(B[i]!, c[2], a);
}

function add(x: number, y: number, c: RGB, a: number): void {
  const xi = x | 0;
  const yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= PW || yi >= PH) return;
  const i = yi * PW + xi;
  R[i]! += c[0] * a;
  G[i]! += c[1] * a;
  B[i]! += c[2] * a;
}

function hsv(h: number, s: number, v: number): RGB {
  const f = (n: number) => {
    const k = (n + h * 6) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}

interface Mask {
  w: number;
  h: number;
  a: Float32Array;
  glow: Float32Array;
}

function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let cur = Float32Array.from(src);
  const tmp = new Float32Array(w * h);
  for (let p = 0; p < 2; p++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += cur[y * w + Math.max(0, Math.min(w - 1, x + k))]!;
      tmp[y * w + x] = s / (2 * r + 1);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[Math.max(0, Math.min(h - 1, y + k)) * w + x]!;
      cur[y * w + x] = s / (2 * r + 1);
    }
  }
  return cur;
}

function textMask(text: string, h: number): Mask {
  const up = 4;
  const pad = 6;
  const fontPx = h * up;
  const font = `700 ${fontPx}px 'IBM Plex Mono'`;
  const probe = new OffscreenCanvas(8, 8).getContext('2d')!;
  probe.font = font;
  const hiW = Math.ceil(probe.measureText(text).width / ASPECT) + pad * 2 * up;
  const hiH = Math.ceil(fontPx * 1.2) + pad * 2 * up;
  const c = new OffscreenCanvas(hiW, hiH);
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  ctx.fillStyle = '#fff';
  ctx.setTransform(1 / ASPECT, 0, 0, 1, pad * up, 0);
  ctx.fillText(text, 0, pad * up + fontPx * 0.92);
  const img = ctx.getImageData(0, 0, hiW, hiH).data;
  const w = Math.ceil(hiW / up);
  const hh = Math.ceil(hiH / up);
  const a = new Float32Array(w * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = 0; dy < up; dy++) for (let dx = 0; dx < up; dx++) {
      const sx = x * up + dx;
      const sy = y * up + dy;
      if (sx < hiW && sy < hiH) s += img[(sy * hiW + sx) * 4 + 3]!;
    }
    a[y * w + x] = s / (up * up * 255);
  }
  return { w, h: hh, a, glow: blur(a, w, hh, 3) };
}

let WORDS: { hello: Mask; neu: Mask; world: Mask; tag: Mask };

function sky(t: number, horizon: number): void {
  for (let y = 0; y < horizon; y++) {
    const k = y / horizon;
    const c: RGB = [mix(14, 120, k * k), mix(6, 20, k), mix(40, 110, k)];
    for (let x = 0; x < PW; x++) put(x, y, c);
  }
  for (let i = 0; i < 90; i++) {
    const x = hash(i * 7) * PW;
    const y = hash(i * 13 + 1) * horizon * 0.8;
    const tw = 0.5 + 0.5 * Math.sin((t / LOOP) * TAU * (1 + (i % 3)) + i);
    add(x, y, [200, 210, 255], 0.6 * tw);
  }
  const cx = PW * 0.5;
  const r = PH * 0.5;
  for (let y = Math.floor(horizon - r); y < horizon; y++) {
    const band = (horizon - y) / r;
    const slit = Math.floor(((y + (t / LOOP) * 8) / 3)) % 3 === 0 && band < 0.55;
    if (slit) continue;
    const half = Math.sqrt(Math.max(0, r * r - (horizon - y) ** 2)) * 1.15;
    const c: RGB = [255, mix(60, 220, band), mix(150, 90, band)];
    for (let x = cx - half; x < cx + half; x++) put(x, y, c, 0.92);
  }
}

function grid(t: number, horizon: number): void {
  const scroll = (t / LOOP) * 4;
  for (let y = horizon; y < PH; y++) {
    const d = (y - horizon + 1) / (PH - horizon);
    const z = 1 / d;
    const gz = (z + scroll) % 1;
    for (let x = 0; x < PW; x++) {
      const gx = ((x - PW / 2) / PW) * z * 6;
      const near = Math.min(1, d * 1.8);
      const on = gz < 0.08 * z || Math.abs(gx - Math.round(gx)) < 0.03 * z;
      put(x, y, on ? [255 * near, 40, 220 * near] : [10, 2, 22]);
    }
  }
  for (let x = 0; x < PW; x++) add(x, horizon, [255, 120, 230], 1.2);
}

function stampWord(m: Mask, left: number, top: number, t: number, hueBase: number, alpha: number, jitter: number): void {
  const phase = (t / LOOP) * TAU;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const i = y * m.w + x;
    const wave = Math.sin(phase * 2 + (left + x) * 0.06) * 2.2;
    const px = left + x + (jitter ? (hash(y * 17 + Math.floor(t * 30)) - 0.5) * jitter : 0);
    const py = top + y + wave;
    const g = m.glow[i]!;
    const hue = (hueBase + (left + x) / PW * 0.5 + t / LOOP) % 1;
    if (g > 0.02) add(px, py, hsv(hue, 0.85, 1), g * 1.3 * alpha);
    const a = m.a[i]!;
    if (a > 0.05) {
      const shine = clamp01(1 - Math.abs(((left + x) / PW) - ((t / LOOP) * 1.6 - 0.3)) * 6);
      const chrome: RGB = y / m.h < 0.5 ? [250, 250, 255] : hsv(hue, 0.55, 1);
      put(px, py, [mix(chrome[0], 255, shine), mix(chrome[1], 255, shine), mix(chrome[2], 255, shine)], a * alpha);
    }
  }
}

function neonOn(t: number): number {
  const u = (t % LOOP) / LOOP;
  const cuts = [0.12, 0.14, 0.18, 0.2, 0.55, 0.56, 0.8, 0.83];
  for (let i = 0; i < cuts.length; i += 2) if (u >= cuts[i]! && u < cuts[i + 1]!) return 0.12;
  return 1;
}

function draw(t: number): void {
  const horizon = Math.floor(PH * 0.66);
  sky(t, horizon);
  grid(t, horizon);
  const { hello, neu, world, tag } = WORDS;
  const gap = 3;
  const total = hello.w + neu.w + world.w - gap * 2;
  let x = Math.round(PW / 2 - total / 2);
  const top = Math.round(PH * 0.34 - hello.h / 2);
  const bob = (k: number) => Math.round(Math.sin((t / LOOP) * TAU + k) * 1.5);
  stampWord(hello, x, top + bob(0), t, 0.55, 1, 0);
  x += hello.w - gap;
  const on = neonOn(t);
  stampWord(neu, x, top + Math.round(neu.h * 0.08) + bob(1), t, 0.9, on, on < 1 ? 6 : 0);
  x += neu.w - gap;
  stampWord(world, x, top + bob(2), t, 0.2, 1, 0);
  const tagTop = Math.round(PH * 0.86 - tag.h / 2);
  const tagLeft = Math.round(PW / 2 - tag.w / 2);
  for (let y = tagTop + 2; y < tagTop + tag.h - 2; y++) for (let xx = tagLeft; xx < tagLeft + tag.w; xx++) put(xx, y, [8, 2, 20], 0.82);
  for (let y = 0; y < tag.h; y++) for (let xx = 0; xx < tag.w; xx++) {
    const a = tag.a[y * tag.w + xx]!;
    if (a > 0.1) put(tagLeft + xx, tagTop + y, [255, 235, 250], a * 0.95);
  }
}

function cl(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v | 0;
}

function present(t: number): string {
  const u = (t % LOOP) / LOOP;
  const glitch = u > 0.555 && u < 0.575;
  let s = '\x1b[?2026h\x1b[?25l\x1b[?7l';
  for (let r = 0; r < PH / 2; r++) {
    s += `\x1b[${r + 1};1H`;
    const shift = glitch && hash(r * 5) < 0.35 ? Math.round((hash(r * 9) - 0.5) * 18) : 0;
    for (let x = 0; x < PW; x++) {
      const sx = Math.max(0, Math.min(PW - 1, x + shift));
      const i = r * 2 * PW + sx;
      const j = i + PW;
      const ca = glitch ? 2 : 0;
      const ir = r * 2 * PW + Math.min(PW - 1, sx + ca);
      const jr = ir + PW;
      s += `\x1b[38;2;${cl(R[ir]!)};${cl(G[i]!)};${cl(B[i]!)};48;2;${cl(R[jr]!)};${cl(G[j]!)};${cl(B[j]!)}m\u2580`;
    }
  }
  return s + '\x1b[0m\x1b[?2026l';
}

async function boot(): Promise<void> {
  await document.fonts.load("700 20px 'IBM Plex Mono'");
  await document.fonts.ready;
  const host = document.getElementById('pix')!;
  const term = await mount(host, {
    interactive: false,
    theme: { background: '#000', foreground: '#fff', fontFamily: "'IBM Plex Mono', monospace", fontSize: 6, lineHeight: 1 },
  });
  term.write('\x1b[?1049h');
  PW = term.cols;
  PH = term.rows * 2;
  ASPECT = host.clientWidth / term.cols / (host.clientHeight / term.rows / 2);
  R = new Float32Array(PW * PH);
  G = new Float32Array(PW * PH);
  B = new Float32Array(PW * PH);
  const big = Math.floor(PH * 0.3);
  WORDS = {
    hello: textMask('hello', big),
    neu: textMask('(new)', Math.floor(big * 0.82)),
    world: textMask('world', big),
    tag: textMask('rendered by cloudterm \u00b7 0 <canvas>', 9),
  };
  const w = window as unknown as { __seek: (t: number) => Promise<void>; __ready: boolean; __grid: string; __loop: number };
  w.__seek = async (t: number) => {
    R.fill(0);
    G.fill(0);
    B.fill(0);
    draw(t);
    term.write(present(t));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
  };
  w.__grid = `${PW}x${PH}`;
  w.__loop = LOOP;
  w.__ready = true;
}

void boot();
