import { mount, type Terminal } from '../src/index.ts';
import data from './data.json';
import {
  CHIME_AT,
  DURATION,
  FILTER_START,
  FILTER_GAP,
  FILTER_VERDICT_AT,
  FPS,
  HEAVEN_FROM,
  HEAVEN_FULL,
  INSTALL_CMD,
  NEON_ON,
  NEON_SUB_AT,
  RACES,
  RACE_LEAD,
  RACE_SECONDS_PER_MS,
  SCENES,
  SCORE_HITS,
  TERMINAL_LINES_AT,
  TYPE_AT,
  TYPE_CPS,
  USES,
  USE_GAP,
  USE_START,
  finalists,
  keepsTextInDom,
  rosterRevealTimes,
  sceneAt,
  type ReelData,
} from './cues.ts';

const reel = data as ReelData;
type RGB = [number, number, number];

let PW = 0;
let PH = 0;
let ASPECT = 1.2;
let R = new Float32Array(0);
let G = new Float32Array(0);
let B = new Float32Array(0);

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const smooth = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixRgb = (a: RGB, b: RGB, k: number): RGB => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

function hash(n: number): number {
  let x = Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

function clear(c: RGB): void {
  R.fill(c[0]);
  G.fill(c[1]);
  B.fill(c[2]);
}

function add(x: number, y: number, c: RGB, a: number): void {
  const xi = x | 0;
  const yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= PW || yi >= PH || a <= 0) return;
  const i = yi * PW + xi;
  R[i]! += c[0] * a;
  G[i]! += c[1] * a;
  B[i]! += c[2] * a;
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

function scale(k: number): void {
  for (let i = 0; i < R.length; i++) {
    R[i]! *= k;
    G[i]! *= k;
    B[i]! *= k;
  }
}

interface Mask {
  w: number;
  h: number;
  a: Float32Array;
  pts: number[];
  glow: Float32Array | null;
  halo: Float32Array | null;
}

const PAD = 7;
const masks = new Map<string, Mask>();

function textMask(text: string, h: number, weight = 700): Mask {
  const key = `${text}|${h}|${weight}`;
  const hit = masks.get(key);
  if (hit) return hit;
  const up = 4;
  const fontPx = h * up;
  const font = `${weight} ${fontPx}px 'IBM Plex Mono'`;
  const probe = new OffscreenCanvas(8, 8).getContext('2d')!;
  probe.font = font;
  const hiW = Math.ceil(probe.measureText(text).width / ASPECT) + PAD * 2 * up;
  const hiH = Math.ceil(fontPx * 1.25) + PAD * 2 * up;
  const c = new OffscreenCanvas(hiW, hiH);
  const ctx = c.getContext('2d')!;
  ctx.font = font;
  ctx.fillStyle = '#fff';
  ctx.setTransform(1 / ASPECT, 0, 0, 1, PAD * up, 0);
  ctx.fillText(text, 0, PAD * up + fontPx * 0.95);
  const img = ctx.getImageData(0, 0, hiW, hiH).data;
  const w = Math.ceil(hiW / up);
  const hh = Math.ceil(hiH / up);
  const a = new Float32Array(w * hh);
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let dy = 0; dy < up; dy++) {
        for (let dx = 0; dx < up; dx++) {
          const sx = x * up + dx;
          const sy = y * up + dy;
          if (sx < hiW && sy < hiH) s += img[(sy * hiW + sx) * 4 + 3]!;
        }
      }
      a[y * w + x] = s / (up * up * 255);
    }
  }
  const pts: number[] = [];
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (a[y * w + x]! > 0.42) pts.push(x, y);
  const m: Mask = { w, h: hh, a, pts, glow: null, halo: null };
  masks.set(key, m);
  return m;
}

function blur(src: Float32Array, w: number, h: number, r: number, passes: number): Float32Array {
  let cur = Float32Array.from(src);
  const tmp = new Float32Array(w * h);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += cur[y * w + Math.max(0, Math.min(w - 1, x + k))]!;
        tmp[y * w + x] = s / (2 * r + 1);
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += tmp[Math.max(0, Math.min(h - 1, y + k)) * w + x]!;
        cur[y * w + x] = s / (2 * r + 1);
      }
    }
  }
  return cur;
}

function glowOf(m: Mask): Float32Array {
  if (!m.glow) m.glow = blur(m.a, m.w, m.h, 2, 2);
  return m.glow;
}

function haloOf(m: Mask): Float32Array {
  if (!m.halo) m.halo = blur(m.a, m.w, m.h, 5, 2);
  return m.halo;
}

function blitField(f: Float32Array, m: Mask, cx: number, cy: number, c: RGB, k: number): void {
  const x0 = Math.round(cx - m.w / 2);
  const y0 = Math.round(cy - m.h / 2);
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      const a = f[y * m.w + x]!;
      if (a > 0.01) add(x0 + x, y0 + y, c, a * k);
    }
  }
}

function stamp(m: Mask, cx: number, cy: number, c: RGB, k = 1): void {
  const x0 = Math.round(cx - m.w / 2);
  const y0 = Math.round(cy - m.h / 2);
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      const a = m.a[y * m.w + x]!;
      if (a > 0.05) put(x0 + x, y0 + y, c, a * k);
    }
  }
}

function stampLeft(m: Mask, left: number, cy: number, c: RGB, k = 1): void {
  stamp(m, left + m.w / 2 - PAD, cy, c, k);
}

function neonText(m: Mask, cx: number, cy: number, tube: RGB, core: RGB, k: number): void {
  blitField(haloOf(m), m, cx, cy, tube, 0.9 * k);
  blitField(glowOf(m), m, cx, cy, tube, 1.6 * k);
  stamp(m, cx, cy, core, k);
}

const ORANGE: RGB = [255, 150, 70];
const CYAN: RGB = [60, 230, 255];
const PINK: RGB = [255, 40, 170];
const RED: RGB = [255, 40, 40];
const WHITE: RGB = [255, 255, 255];
const GOLD: RGB = [255, 210, 120];
const GREEN: RGB = [90, 255, 170];

function knotPoint(u: number, t: number): [number, number, number] {
  const morph = 0.5 + 0.5 * Math.sin(t * 0.9);
  const p = mix(2, 3, morph);
  const q = mix(3, 5, morph);
  const r = Math.cos(q * u) + 2.2;
  let x = r * Math.cos(p * u);
  let y = r * Math.sin(p * u);
  let z = -Math.sin(q * u) * 1.2;
  const ay = t * 0.8;
  const ax = 0.6 + Math.sin(t * 0.5) * 0.3;
  const x1 = x * Math.cos(ay) + z * Math.sin(ay);
  const z1 = -x * Math.sin(ay) + z * Math.cos(ay);
  const y1 = y * Math.cos(ax) - z1 * Math.sin(ax);
  const z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
  x = x1;
  y = y1;
  z = z2;
  return [x, y, z];
}

function knotScreen(u: number, t: number, cx: number, cy: number, s: number): [number, number, number] {
  const [x, y, z] = knotPoint(u, t);
  const f = 6 / (6 + z);
  return [cx + x * s * f * 1.15, cy + y * s * f, z];
}

function drawKnot(t: number, cx: number, cy: number, s: number, k: number): void {
  const N = 2600;
  for (let i = 0; i < N; i++) {
    const u = (i / N) * Math.PI * 2;
    const [x, y, z] = knotScreen(u, t, cx, cy, s);
    const d = clamp01((z + 3) / 6);
    const c = mixRgb(PINK, CYAN, d);
    add(x, y, c, 0.55 * k);
    add(x + 1, y, c, 0.25 * k);
    add(x, y + 1, c, 0.25 * k);
  }
}

function stars(t: number, k: number): void {
  for (let i = 0; i < 160; i++) {
    const x = hash(i * 7) * PW;
    const y = hash(i * 13 + 1) * PH;
    const tw = 0.5 + 0.5 * Math.sin(t * (2 + hash(i) * 4) + i);
    add(x, y, [140, 160, 255], 0.5 * tw * k);
  }
}

function sceneNeon(t: number): void {
  for (let y = 0; y < PH; y++) {
    const row = Math.floor(y / 6);
    for (let x = 0; x < PW; x++) {
      const mortar = y % 6 === 0 || (x + (row % 2) * 7) % 14 === 0;
      const n = hash(x * 31 + y * 977) * 4;
      put(x, y, mortar ? [5, 4, 9] : [14 + n, 9 + n, 20 + n]);
    }
  }
  const on = NEON_ON.some(([a, b]) => t >= a && t < b) && !(t > 1.3 && hash(Math.floor(t * 30)) < 0.05);
  const big = textMask('CLOUDTERM', Math.floor(PH * 0.19));
  const cx = PW / 2;
  const cy = PH * 0.4;
  if (on) neonText(big, cx, cy, PINK, [255, 225, 250], 1);
  else stamp(big, cx, cy, [50, 20, 45]);
  if (t >= NEON_SUB_AT) {
    const sub = textMask('13 WEB TERMINALS. 1 QUESTION.', Math.floor(PH * 0.055));
    const flick = t - NEON_SUB_AT < 0.35 ? (hash(Math.floor(t * 40)) > 0.5 ? 1 : 0.15) : 1;
    neonText(sub, cx, PH * 0.6, CYAN, [220, 255, 255], flick);
  }
  const floor = Math.floor(PH * 0.74);
  for (let y = floor; y < PH; y++) {
    const src = 2 * floor - y - 4;
    const fade = 0.28 * (1 - (y - floor) / (PH - floor));
    for (let x = 0; x < PW; x++) {
      const sx = Math.round(x + Math.sin(y * 0.9 + t * 6) * 1.5);
      if (src < 0 || sx < 0 || sx >= PW) continue;
      const i = y * PW + x;
      const j = src * PW + sx;
      R[i] = 6 + R[j]! * fade;
      G[i] = 5 + G[j]! * fade;
      B[i] = 12 + B[j]! * fade;
    }
  }
}

const NAME_H = () => Math.max(7, Math.floor(((PH - 22) / reel.terminals.length) * 0.72));
const rowY = (i: number) => 20 + i * ((PH - 24) / reel.terminals.length) + NAME_H() / 2;
const NAME_X = 8;
const BAR_X = () => Math.floor(PW * 0.3);
const maxGzip = Math.max(...reel.terminals.map((t) => t.gzipBytes));

function termColor(i: number): RGB {
  const term = reel.terminals[i]!;
  if (term.id === 'cloudterm') return ORANGE;
  return keepsTextInDom(term) ? GREEN : [255, 80, 110];
}

function drawBar(i: number, grow: number, k: number): void {
  const term = reel.terminals[i]!;
  const len = Math.max(2, (term.gzipBytes / maxGzip) * PW * 0.4) * ease(grow);
  const y = rowY(i);
  const bh = Math.max(3, Math.floor(NAME_H() * 0.5));
  const c = termColor(i);
  for (let x = 0; x < len; x++) {
    for (let dy = 0; dy < bh; dy++) put(BAR_X() + x, y - bh / 2 + dy, c, 0.85 * k);
  }
  if (grow >= 1) {
    const kbText = `${(term.gzipBytes / 1024).toFixed(0)}KB ${term.canvas ? 'CANVAS' : 'DOM'}`;
    const lab = textMask(kbText, Math.max(6, NAME_H() - 2), 600);
    stampLeft(lab, BAR_X() + len + 3, y, [200, 205, 230], k);
  }
}

function particleName(i: number, p: number, t: number): void {
  const term = reel.terminals[i]!;
  const m = textMask(term.id, NAME_H());
  const x0 = NAME_X - PAD;
  const y0 = rowY(i) - m.h / 2;
  const e = ease(p);
  const c = termColor(i);
  for (let j = 0; j < m.pts.length; j += 2) {
    const u = hash(i * 4999 + j) * Math.PI * 2;
    const [kx, ky] = knotScreen(u, t, PW * 0.76, PH * 0.5, PH * 0.12);
    const swirl = (1 - e) * 10;
    const tx = x0 + m.pts[j]!;
    const ty = y0 + m.pts[j + 1]!;
    const x = mix(kx, tx, e) + Math.sin(j * 0.7 + t * 9) * swirl;
    const y = mix(ky, ty, e) + Math.cos(j * 0.5 + t * 8) * swirl;
    add(x, y, mixRgb(CYAN, c, e), 1.1);
  }
}

function sceneKnot(t: number): void {
  clear([4, 4, 12]);
  stars(t, 1);
  drawKnot(t, PW * 0.76, PH * 0.5, PH * 0.12, 1);
  const head = textMask('TERMLAB: 13 WEB TERMINALS, GZIP SIZE', 7, 600);
  stampLeft(head, NAME_X, 8, [150, 160, 210]);
  const reveals = rosterRevealTimes(reel.terminals.length);
  reveals.forEach((at, i) => {
    const p = (t - at) / 0.7;
    if (p <= 0) return;
    if (p < 1) particleName(i, p, t);
    else stampLeft(textMask(reel.terminals[i]!.id, NAME_H()), NAME_X, rowY(i), termColor(i));
    if (p > 0.8) drawBar(i, (p - 0.8) / 0.6, 1);
  });
}

function strikeTimeOf(i: number): number {
  let k = 0;
  for (let j = 0; j < i; j++) if (!keepsTextInDom(reel.terminals[j]!)) k++;
  return FILTER_START + k * FILTER_GAP;
}

function explode(m: Mask, left: number, cy: number, dt: number, seed: number): void {
  const x0 = left - PAD;
  const y0 = cy - m.h / 2;
  for (let j = 0; j < m.pts.length; j += 2) {
    const vx = (hash(seed + j) - 0.5) * 70;
    const vy = -hash(seed + j + 1) * 55;
    const x = x0 + m.pts[j]! + vx * dt;
    const y = y0 + m.pts[j + 1]! + vy * dt + 90 * dt * dt;
    const life = 1 - dt / 1.1;
    add(x, y, mixRgb(WHITE, RED, clamp01(dt * 3)), 1.3 * life);
  }
}

function sceneFilter(t: number): { shake: number; ca: number } {
  clear([4, 4, 12]);
  stars(t, 0.6);
  drawKnot(t, PW * 0.76, PH * 0.5, PH * 0.12, 1 - clamp01((t - 7) / 0.8));
  const q = 'WHICH ONES KEEP THE SCREEN AS REAL TEXT?';
  const typed = q.slice(0, Math.floor((t - 7.05) * 30));
  stampLeft(textMask(typed || ' ', 8), NAME_X, 8, hash(Math.floor(t * 20)) > 0.85 ? CYAN : WHITE);
  let shake = 0;
  reel.terminals.forEach((term, i) => {
    const m = textMask(term.id, NAME_H());
    const y = rowY(i);
    if (keepsTextInDom(term)) {
      const pulse = t > FILTER_VERDICT_AT - 1 ? 0.6 + 0.4 * Math.sin(t * 14) : 0;
      if (pulse) blitField(glowOf(m), m, NAME_X - PAD + m.w / 2, y, termColor(i), pulse * 1.2);
      stampLeft(m, NAME_X, y, termColor(i));
      drawBar(i, 1, 1);
      return;
    }
    const at = strikeTimeOf(i);
    const dt = t - at;
    if (dt < 0) {
      stampLeft(m, NAME_X, y, termColor(i));
      drawBar(i, 1, 1);
      return;
    }
    shake += Math.exp(-dt * 10) * 3.5;
    if (dt < 0.12) {
      for (let s = 0; s < 4; s++) stampLeft(m, NAME_X + (hash(i * 9 + s + Math.floor(t * 60)) - 0.5) * 14, y, RED, 0.7);
      drawBar(i, 1, 1);
    } else {
      explode(m, NAME_X, y, dt - 0.12, i * 7919);
      drawBar(i, 1, clamp01(1 - (dt - 0.12) * 3));
    }
    const reason = term.canvas ? 'CANVAS' : 'NO TEXT';
    const rm = textMask(reason, NAME_H(), 700);
    const flash = dt < 0.3 ? 1 : 0.55;
    stampLeft(rm, BAR_X(), y, RED, flash);
  });
  let ca = 0;
  if (t >= FILTER_VERDICT_AT) {
    const dt = t - FILTER_VERDICT_AT;
    scale(0.4);
    const big = textMask(`${finalists(reel).length} LEFT.`, Math.floor(PH * 0.26 * (1 + 1.6 * Math.exp(-dt * 10))));
    neonText(big, PW / 2, PH * 0.5, ORANGE, [255, 245, 225], 1);
    shake += Math.exp(-dt * 8) * 6;
    ca = Math.exp(-dt * 6) * 4;
  }
  return { shake, ca };
}

function synthFloor(t: number, horizon: number): void {
  for (let y = 0; y < PH; y++) {
    for (let x = 0; x < PW; x++) {
      if (y < horizon) {
        const k = y / horizon;
        put(x, y, [mix(10, 70, k), mix(4, 10, k), mix(30, 70, k)]);
        continue;
      }
      const d = (y - horizon) / (PH - horizon);
      const z = 1 / Math.max(0.02, d);
      const gz = (z * 2 + t * 9) % 4;
      const gx = ((x - PW / 2) / (PW * 0.5)) * z * 3;
      const line = gz < 0.25 || Math.abs(gx - Math.round(gx)) < 0.04 * z;
      put(x, y, line ? [255 * Math.min(1, d * 2), 30, 200 * Math.min(1, d * 2)] : [8, 2, 16]);
    }
  }
  const sunR = PH * 0.22;
  for (let y = Math.floor(horizon - sunR); y < horizon; y++) {
    if (Math.floor(y / 3) % 3 === 0 && y > horizon - sunR * 0.6) continue;
    const half = Math.sqrt(Math.max(0, sunR * sunR - (horizon - y) ** 2)) * 1.1;
    const k = (horizon - y) / sunR;
    for (let x = PW / 2 - half; x < PW / 2 + half; x++) put(x, y, mixRgb([255, 60, 140], [255, 220, 90], k), 0.9);
  }
}

function sceneRace(t: number): { shake: number; ca: number } {
  const race = t < RACES[1]!.start ? RACES[0]! : RACES[1]!;
  const local = t - race.start;
  const horizon = Math.floor(PH * 0.36);
  synthFloor(t, horizon);
  const title = textMask(race.label, Math.floor(PH * 0.09));
  neonText(title, PW / 2, PH * 0.1, CYAN, WHITE, 1);
  const sub = textMask('30 FRAMES, 120x40. LOWER IS FASTER.', 7, 600);
  stamp(sub, PW / 2, PH * 0.2, [220, 220, 255]);
  const fins = finalists(reel);
  const maxMs = Math.max(...fins.map((f) => f[race.key]));
  const ranked = [...fins].sort((a, b) => a[race.key] - b[race.key]);
  const elapsed = (local - RACE_LEAD) / RACE_SECONDS_PER_MS;
  const xs = PW * 0.25;
  const xe = PW * 0.74;
  let shake = 0;
  fins.forEach((f, i) => {
    const y = PH * (0.5 + i * 0.14);
    const us = f.id === 'cloudterm';
    const c = us ? ORANGE : CYAN;
    const ms = f[race.key];
    const p = clamp01(elapsed / ms);
    const head = xs + (xe - xs) * p;
    stampLeft(textMask(f.id, 9), 6, y, us ? ORANGE : WHITE);
    for (let x = xs; x < head; x++) {
      const k = 0.25 + 0.75 * ((x - xs) / Math.max(1, head - xs)) ** 3;
      add(x, y, c, 1.4 * k);
      add(x, y - 1, c, 0.5 * k);
      add(x, y + 1, c, 0.5 * k);
    }
    for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 2; dx++) add(head + dx, y + dy, WHITE, 0.5 * Math.exp(-(dx * dx + dy * dy) / 5));
    if (p >= 1) {
      const dt = (elapsed - ms) * RACE_SECONDS_PER_MS;
      shake += Math.exp(-dt * 12) * (us ? 4 : 1.5);
      const rank = ranked.indexOf(f) + 1;
      const lab = textMask(`${ms}MS #${rank}`, us ? 11 : 9);
      if (us) neonText(lab, xe + lab.w / 2 - PAD + 3, y, ORANGE, WHITE, 1 + Math.exp(-dt * 6));
      else stampLeft(lab, xe + 3, y, [200, 230, 255]);
    }
  });
  const foot = textMask(`3 OF 13 KEEP TEXT IN THE DOM. ${reel.machine.toUpperCase()}, ${reel.browser.toUpperCase()}, 3 ROUNDS, WALL MS.`, 6, 600);
  stamp(foot, PW / 2, PH - 6, [170, 150, 210]);
  return { shake, ca: shake * 0.4 };
}

function extrude(m: Mask, cx: number, cy: number, s: number, ang: number, front: RGB, side: RGB): void {
  const layers = 9;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  for (let z = layers; z >= 0; z--) {
    const c = z === 0 ? front : mixRgb(side, [20, 10, 30], z / layers);
    for (let j = 0; j < m.pts.length; j += 2) {
      const X = (m.pts[j]! - m.w / 2) * s;
      const Y = (m.pts[j + 1]! - m.h / 2) * s;
      const Z = z * 1.3 * s;
      const x1 = X * ca - Z * sa;
      const z1 = X * sa + Z * ca;
      const f = 160 / (160 + z1);
      const px = cx + x1 * f;
      const py = cy + Y * f;
      put(px, py, c);
      if (s > 1) put(px + 1, py, c);
    }
  }
}

function sceneScores(t: number): { shake: number; ca: number } {
  let i = 0;
  for (let k = 0; k < SCORE_HITS.length; k++) if (t >= SCORE_HITS[k]!) i = k;
  const local = Math.max(0, t - SCORE_HITS[i]!);
  const palettes: [RGB, RGB, RGB][] = [
    [ORANGE, [140, 50, 10], [40, 10, 4]],
    [CYAN, [10, 80, 120], [2, 20, 36]],
    [[255, 90, 210], [100, 10, 80], [30, 2, 26]],
  ];
  const [front, side, bg] = palettes[i]!;
  clear(bg);
  const rot = t * 0.7;
  for (let y = 0; y < PH; y++) {
    for (let x = 0; x < PW; x++) {
      const a = Math.atan2((y - PH / 2) * 1.2, x - PW / 2) + rot;
      if (Math.sin(a * 12) > 0.6) add(x, y, side, 0.5);
    }
  }
  if (t < SCORE_HITS[0]!) return { shake: 0, ca: 0 };
  const big = [reel.conformance, reel.usability, `${reel.axReadMs} MS`][i]!;
  const label = ['VT CONFORMANCE', 'INPUT USABILITY', 'AGENT READS THE SCREEN'][i]!;
  const detail = ['TMUX TRACE CASES PASSED', 'IME, PASTE, NO GHOST KEYS', `${reel.axDomNodes} DOM NODES AS INNERTEXT`][i]!;
  const m = textMask(big, Math.floor(PH * 0.15));
  const s = 1.6 + 3 * Math.exp(-local * 9);
  const ang = (1 - ease(local / 0.45)) * 1.5 + Math.sin(local * 2.5) * 0.22;
  extrude(m, PW / 2, PH * 0.42, s, ang, front, side);
  if (local > 0.2) {
    neonText(textMask(label, 10), PW / 2, PH * 0.74, front, WHITE, 1);
    stamp(textMask(detail, 7, 600), PW / 2, PH * 0.86, [230, 230, 240]);
  }
  return { shake: Math.exp(-local * 9) * 7, ca: Math.exp(-local * 5) * 5 };
}

const FIRE_PAL: RGB[] = Array.from({ length: 37 }, (_, i) => {
  const k = i / 36;
  if (k < 0.25) return mixRgb([0, 0, 0], [110, 6, 6], k / 0.25);
  if (k < 0.55) return mixRgb([110, 6, 6], [230, 60, 10], (k - 0.25) / 0.3);
  if (k < 0.8) return mixRgb([230, 60, 10], [255, 190, 40], (k - 0.55) / 0.25);
  return mixRgb([255, 190, 40], [255, 255, 230], (k - 0.8) / 0.2);
});
const HEAVEN_PAL: RGB[] = Array.from({ length: 37 }, (_, i) => {
  const k = i / 36;
  if (k < 0.4) return mixRgb([150, 190, 255], [215, 230, 255], k / 0.4);
  if (k < 0.75) return mixRgb([215, 230, 255], [255, 250, 235], (k - 0.4) / 0.35);
  return mixRgb([255, 250, 235], [255, 225, 140], (k - 0.75) / 0.25);
});

let fire = new Uint8Array(0);
let fireTime = -1;
let fireSeed = 1;

function fireRand(): number {
  fireSeed = (fireSeed * 1664525 + 1013904223) >>> 0;
  return fireSeed / 4294967296;
}

function useIndexAt(t: number): number {
  return Math.max(0, Math.min(USES.length - 1, Math.floor((t - USE_START) / USE_GAP)));
}

function useCenterY(): number {
  return PH * 0.36;
}

function fireStep(t: number): void {
  const source = t < HEAVEN_FROM ? 36 : Math.round(36 * (1 - smooth((t - HEAVEN_FROM) / 1.4)));
  const k = clamp01((t - 21) / 7);
  for (let x = 0; x < PW; x++) fire[(PH - 1) * PW + x] = source;
  if (t >= USE_START && t < HEAVEN_FROM) {
    const i = useIndexAt(t);
    const into = (t - USE_START) - i * USE_GAP;
    if (into > USE_GAP - 0.3) {
      const m = textMask(USES[i]!.title, Math.floor(PH * 0.12));
      const x0 = Math.round(PW / 2 - m.w / 2);
      const y0 = Math.round(useCenterY() - m.h / 2);
      for (let j = 0; j < m.pts.length; j += 2) {
        const idx = (y0 + m.pts[j + 1]!) * PW + x0 + m.pts[j]!;
        if (idx >= 0 && idx < fire.length) fire[idx] = 36;
      }
    }
  }
  const decay = 0.62 - k * 0.3;
  for (let y = 1; y < PH; y++) {
    for (let x = 0; x < PW; x++) {
      const src = y * PW + x;
      const heat = fire[src]!;
      if (heat === 0) {
        fire[src - PW] = 0;
        continue;
      }
      const r = Math.floor(fireRand() * 3);
      const dst = Math.max(0, Math.min(fire.length - 1, src - PW - r + 1));
      fire[dst] = Math.max(0, heat - (fireRand() < decay ? 1 : 0));
    }
  }
}

function advanceFire(t: number): void {
  if (fire.length !== PW * PH || t < 21 || t < fireTime - 0.001) {
    fire = new Uint8Array(PW * PH);
    fireTime = 21;
    fireSeed = 7;
  }
  while (fireTime + 1 / FPS <= t + 1e-6) {
    fireStep(fireTime);
    fireTime += 1 / FPS;
  }
}

function drawFire(heaven: number): void {
  for (let i = 0; i < fire.length; i++) {
    const h = fire[i]!;
    const c = mixRgb(FIRE_PAL[h]!, HEAVEN_PAL[h]!, heaven);
    const a = heaven > 0 ? mix(h / 36, 1, heaven) : 1;
    R[i] = mix(R[i]!, c[0], a);
    G[i] = mix(G[i]!, c[1], a);
    B[i] = mix(B[i]!, c[2], a);
  }
}

function sceneHell(t: number): Effects {
  const k = clamp01((t - 21) / 7);
  clear([0, 0, 0]);
  drawFire(0);
  const head = textMask('USE IT FOR', 9);
  stamp(head, PW / 2, 10, [255, 70, 40], 0.9);
  if (t >= USE_START) {
    const i = useIndexAt(t);
    const local = t - USE_START - i * USE_GAP;
    const u = USES[i]!;
    const m = textMask(u.title, Math.floor(PH * 0.12));
    const jx = (hash(Math.floor(t * 30)) - 0.5) * k * 6;
    const heat = mixRgb(WHITE, [255, 120, 30], clamp01(local / USE_GAP));
    const s = 1 + 0.8 * Math.exp(-local * 12);
    const ms = textMask(u.title, Math.floor(PH * 0.12 * s));
    if (local < USE_GAP - 0.3) neonText(ms, PW / 2 + jx, useCenterY(), [255, 60, 0], heat, 1);
    else stamp(m, PW / 2 + jx, useCenterY(), [255, 40, 0], clamp01((USE_GAP - local) / 0.3));
    const line = textMask(u.line.toUpperCase(), 7, 600);
    if (local > 0.15 && local < USE_GAP - 0.2) stamp(line, PW / 2, useCenterY() + m.h * 0.55, [255, 225, 200]);
  }
  const beat = (t * 130) / 60;
  const flash = k > 0.45 && beat % 1 < 0.06;
  if (flash) {
    for (let i = 0; i < R.length; i++) {
      const r = R[i]!;
      R[i] = 255 - G[i]!;
      G[i] = 40;
      B[i] = 255 - r;
    }
  }
  for (let y = 0; y < PH; y++) {
    for (let x = 0; x < PW; x++) {
      const dx = (x / PW - 0.5) * 2;
      const dy = (y / PH - 0.5) * 2;
      const v = clamp01(1 - (dx * dx + dy * dy) * 0.45 * (0.6 + k));
      const i = y * PW + x;
      R[i] = R[i]! * v + (1 - v) * 60 * k;
      G[i]! *= v;
      B[i]! *= v;
    }
  }
  return {
    shake: (k * k * 5 + 0.5) * (hash(Math.floor(t * 60)) > 0.3 ? 1 : 0.3),
    ca: 1 + k * 4,
    block: 1 + Math.floor(k * 1.7),
    glitch: k,
    warp: 0,
  };
}

function sceneAscend(t: number): Effects {
  const m = smooth((t - HEAVEN_FROM) / (HEAVEN_FULL - HEAVEN_FROM));
  for (let y = 0; y < PH; y++) {
    const k = y / PH;
    const sky = mixRgb(mixRgb([0, 0, 0], [70, 110, 220], m), mixRgb([20, 0, 0], [255, 235, 200], m), k);
    for (let x = 0; x < PW; x++) put(x, y, sky);
  }
  drawFire(m);
  if (m > 0) {
    for (let y = 0; y < PH; y++) {
      for (let x = 0; x < PW; x++) {
        const a = Math.atan2(y + PH * 0.3, x - PW / 2);
        const ray = Math.pow(0.5 + 0.5 * Math.sin(a * 18 + t * 0.8), 6);
        add(x, y, [255, 245, 220], ray * 40 * m * (1 - y / PH));
      }
    }
    for (let i = 0; i < 120; i++) {
      const x = hash(i * 3 + 11) * PW;
      const y = (hash(i * 5 + 3) * PH - t * 18 * (0.5 + hash(i))) % PH;
      const tw = Math.max(0, Math.sin(t * 7 + i));
      add(x, (y + PH) % PH, WHITE, tw * m * 1.5);
    }
  }
  const formAt = CHIME_AT - 0.35;
  if (t >= formAt) {
    const p = ease((t - formAt) / 1.1);
    const word = textMask('CLOUDTERM', Math.floor(PH * 0.17));
    const x0 = PW / 2 - word.w / 2;
    const y0 = PH * 0.4 - word.h / 2;
    for (let j = 0; j < word.pts.length; j += 2) {
      const sx = hash(j * 17) * PW;
      const sy = PH + hash(j * 29) * 30;
      const x = mix(sx, x0 + word.pts[j]!, p) + Math.sin(j + t * 5) * (1 - p) * 6;
      const y = mix(sy, y0 + word.pts[j + 1]!, p);
      add(x, y, [90, 70, 200], 1.4);
    }
    if (p > 0.95) neonText(word, PW / 2, PH * 0.4, [255, 190, 80], [50, 40, 130], 0.9);
    if (t > CHIME_AT + 0.9) stamp(textMask('A WEB TERMINAL MADE OF REAL TEXT', 8, 600), PW / 2, PH * 0.62, [90, 80, 120], clamp01((t - CHIME_AT - 0.9) * 3));
  }
  const out = clamp01((t - 31.0) / 0.8);
  if (out > 0) {
    for (let i = 0; i < R.length; i++) {
      R[i] = mix(R[i]!, 12, out);
      G[i] = mix(G[i]!, 16, out);
      B[i] = mix(B[i]!, 30, out);
    }
  }
  return {
    shake: (1 - m) * 2,
    ca: (1 - m) * 3,
    block: Math.max(1, Math.round(5 * (1 - m))),
    glitch: 0,
    warp: Math.sin(Math.PI * m) * 7,
  };
}

interface Effects {
  shake: number;
  ca: number;
  block: number;
  glitch: number;
  warp: number;
}

const NO_FX: Effects = { shake: 0, ca: 0, block: 1, glitch: 0, warp: 0 };

function sample(arr: Float32Array, x: number, y: number): number {
  const xi = Math.max(0, Math.min(PW - 1, x | 0));
  const yi = Math.max(0, Math.min(PH - 1, y | 0));
  return arr[yi * PW + xi]!;
}

function cl(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : v | 0;
}

function present(t: number, fx: Effects): string {
  const sx = (hash(Math.floor(t * FPS) * 3) - 0.5) * 2 * fx.shake;
  const sy = (hash(Math.floor(t * FPS) * 5 + 1) - 0.5) * 2 * fx.shake;
  const bs = Math.max(1, fx.block);
  const rowShift = new Float32Array(PH);
  if (fx.glitch > 0) {
    for (let y = 0; y < PH; y++) {
      const band = Math.floor(y / 5);
      if (hash(band * 31 + Math.floor(t * 12) * 7) < fx.glitch * 0.22) rowShift[y] = (hash(band + Math.floor(t * 24)) - 0.5) * 16 * fx.glitch;
    }
  }
  const px = (x: number, y: number): [number, number, number] => {
    let X = x + sx + rowShift[y]!;
    let Y = y + sy;
    if (fx.warp) {
      X += Math.sin(y * 0.09 + t * 3.1) * fx.warp;
      Y += Math.cos(x * 0.07 + t * 2.3) * fx.warp * 0.6;
    }
    X = Math.floor(X / bs) * bs;
    Y = Math.floor(Y / bs) * bs;
    return [cl(sample(R, X + fx.ca, Y)), cl(sample(G, X, Y)), cl(sample(B, X - fx.ca, Y))];
  };
  let s = '\x1b[?2026h\x1b[?25l\x1b[?7l';
  for (let r = 0; r < PH / 2; r++) {
    s += `\x1b[${r + 1};1H`;
    for (let x = 0; x < PW; x++) {
      const a = px(x, r * 2);
      const b = px(x, r * 2 + 1);
      s += `\x1b[38;2;${a[0]};${a[1]};${a[2]};48;2;${b[0]};${b[1]};${b[2]}m\u2580`;
    }
  }
  return s + '\x1b[0m\x1b[?2026l';
}

function pixelFrame(t: number): string {
  const id = sceneAt(t).id;
  if (t >= 21) advanceFire(t);
  let fx: Effects = NO_FX;
  if (id === 'neon') sceneNeon(t);
  else if (id === 'knot') sceneKnot(t);
  else if (id === 'filter') fx = { ...NO_FX, ...sceneFilter(t) };
  else if (id === 'race') fx = { ...NO_FX, ...sceneRace(t) };
  else if (id === 'scores') fx = { ...NO_FX, ...sceneScores(t) };
  else if (id === 'hell') fx = sceneHell(t);
  else fx = sceneAscend(Math.min(t, 31.8));
  return present(t, fx);
}

function textFrame(t: number, cols: number, rows: number): string {
  const DIM = '\x1b[38;2;110;122;158m';
  const INK = '\x1b[38;2;238;241;251m';
  const ACC = '\x1b[38;2;226;157;99m';
  const OK = '\x1b[38;2;124;212;176m';
  const caret = Math.floor(t * 2.2) % 2 === 0 ? `${ACC}\u258c\x1b[0m` : ' ';
  const cmd = INSTALL_CMD.slice(0, Math.max(0, Math.floor((t - TYPE_AT) * TYPE_CPS)));
  const doneTyping = cmd.length === INSTALL_CMD.length;
  const lines: string[] = [];
  lines.push(`${ACC}$\x1b[0m ${INK}${cmd}\x1b[0m${doneTyping && t >= TERMINAL_LINES_AT[0]! ? '' : caret}`);
  if (t >= TERMINAL_LINES_AT[0]!) lines.push(`${OK}+ cloudterm\x1b[0m ${DIM}0 wasm \u00b7 0 <canvas> \u00b7 the screen is real text\x1b[0m`);
  if (t >= TERMINAL_LINES_AT[1]!) lines.push(`${DIM}  termlab.coey.dev \u00b7 cloudterm.customer0.dev\x1b[0m`);
  if (t >= TERMINAL_LINES_AT[2]!) lines.push(`${ACC}$\x1b[0m ${caret}`);
  const top = Math.max(0, Math.floor(rows / 2) - 2);
  const left = Math.max(0, Math.floor(cols / 2) - 26);
  let s = '\x1b[?2026h\x1b[?25l\x1b[2J';
  lines.forEach((l, i) => {
    s += `\x1b[${top + i + 1};${left + 1}H${l}\x1b[0m`;
  });
  return s + '\x1b[?2026l';
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function boot(): Promise<void> {
  await document.fonts.load("700 20px 'IBM Plex Mono'");
  await document.fonts.load("600 20px 'IBM Plex Mono'");
  await document.fonts.ready;
  const pixHost = document.getElementById('pix')!;
  const textHost = document.getElementById('text')!;
  const pix: Terminal = await mount(pixHost, {
    interactive: false,
    theme: { background: '#000', foreground: '#fff', fontFamily: "'IBM Plex Mono', monospace", fontSize: 9, lineHeight: 1 },
  });
  const txt: Terminal = await mount(textHost, {
    interactive: false,
    theme: { background: 'transparent', foreground: '#eef1fb', fontFamily: "'IBM Plex Mono', monospace", fontSize: 24, lineHeight: 1.4 },
  });
  pix.write('\x1b[?1049h');
  txt.write('\x1b[?1049h');
  PW = pix.cols;
  PH = pix.rows * 2;
  ASPECT = pixHost.clientWidth / pix.cols / (pixHost.clientHeight / pix.rows / 2);
  R = new Float32Array(PW * PH);
  G = new Float32Array(PW * PH);
  B = new Float32Array(PW * PH);
  const w = window as unknown as { __seek: (t: number) => Promise<void>; __ready: boolean; __grid: string };
  w.__seek = async (t: number) => {
    const textOn = clamp01((t - SCENES[SCENES.length - 1]!.start + 0.2) / 0.3);
    pixHost.style.opacity = t < SCENES[SCENES.length - 1]!.start ? '1' : '0';
    textHost.style.opacity = String(textOn);
    if (t < SCENES[SCENES.length - 1]!.start) pix.write(pixelFrame(t));
    else txt.write(textFrame(t, txt.cols, txt.rows));
    await nextFrame();
    await nextFrame();
  };
  w.__grid = `${PW}x${PH} px, aspect ${ASPECT.toFixed(2)}`;
  w.__ready = true;
  if (!new URLSearchParams(location.search).has('capture')) {
    let f = 0;
    const loop = async () => {
      await w.__seek((f / FPS) % DURATION);
      f++;
      requestAnimationFrame(() => void loop());
    };
    void loop();
  }
}

void boot();
