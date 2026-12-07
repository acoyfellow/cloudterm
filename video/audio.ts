import { writeFileSync } from 'node:fs';
import data from './data.json';
import {
  BEAT,
  CHIME_AT,
  CHIME_GAP_SECRET,
  CHIME_NOTES,
  DURATION,
  FILTER_VERDICT_AT,
  HEAVEN_FROM,
  NEON_ON,
  SCENES,
  SCORE_HITS,
  filterStrikeTimes,
  raceFinishTimes,
  rosterRevealTimes,
  typeClickTimes,
  useHitTimes,
  type ReelData,
} from './cues.ts';

const RATE = 48_000;
const reel = data as ReelData;
const L = new Float32Array(RATE * DURATION);
const Rt = new Float32Array(RATE * DURATION);

type Voice = (t: number) => number;

let seed = 99;
const noise = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
};

function add(at: number, seconds: number, voice: Voice, gain: number, pan = 0): void {
  const start = Math.floor(at * RATE);
  const len = Math.floor(seconds * RATE);
  const lg = gain * Math.min(1, 1 - pan);
  const rg = gain * Math.min(1, 1 + pan);
  for (let i = 0; i < len && start + i < L.length; i++) {
    if (start + i < 0) continue;
    const v = voice(i / RATE);
    L[start + i]! += v * lg;
    Rt[start + i]! += v * rg;
  }
}

const saw = (hz: number, t: number) => 2 * ((hz * t) % 1) - 1;
const sq = (hz: number, t: number) => ((hz * t) % 1 < 0.5 ? 1 : -1);

const kick: Voice = (t) => Math.tanh(3 * Math.sin(2 * Math.PI * (45 * t + (150 / 28) * (1 - Math.exp(-t * 28))))) * Math.exp(-t * 7);
const hat: Voice = (t) => noise() * Math.exp(-t * 80);
const clap: Voice = (t) => noise() * (Math.exp(-t * 30) + 0.6 * Math.exp(-Math.abs(t - 0.012) * 300));
const tick: Voice = (t) => (noise() * 0.5 + sq(2600, t) * 0.5) * Math.exp(-t * 300);
const buzz = (hz: number): Voice => (t) => (sq(hz, t) * 0.5 + noise() * 0.5) * (t < 0.06 ? 1 : 0);
const zap = (hz: number): Voice => (t) => Math.sin(2 * Math.PI * hz * t * (1 + 2 * Math.exp(-t * 18))) * Math.exp(-t * 14);
const crunch: Voice = (t) => Math.tanh(4 * (Math.sin(2 * Math.PI * 55 * t) + noise() * Math.exp(-t * 18))) * Math.exp(-t * 7);
const impact: Voice = (t) => Math.tanh(5 * (Math.sin(2 * Math.PI * (32 + 80 * Math.exp(-t * 6)) * t) + noise() * 0.6 * Math.exp(-t * 9))) * Math.exp(-t * 2.5);
const riser = (sec: number): Voice => (t) => (noise() * 0.5 + saw(200 + 1800 * (t / sec) ** 2, t) * 0.3) * (t / sec) ** 2;
const laser = (hz: number): Voice => (t) => saw(hz * Math.exp(-t * 6), t) * Math.exp(-t * 5);
const harp = (hz: number): Voice => (t) =>
  (Math.sin(2 * Math.PI * hz * t) + 0.35 * Math.sin(2 * Math.PI * hz * 2 * t) * Math.exp(-t * 6) + 0.15 * Math.sin(2 * Math.PI * hz * 3 * t) * Math.exp(-t * 9)) *
  Math.exp(-t * 2.2) * Math.min(1, t * 400);
const choir = (hz: number): Voice => (t) => {
  let s = 0;
  for (const d of [-0.4, -0.13, 0.13, 0.4]) s += Math.sin(2 * Math.PI * hz * (1 + d / 100) * t + Math.sin(t * 5) * 0.3);
  return (s / 4) * Math.min(1, t / 0.9);
};

const HUM_END = SCENES[1]!.start;
add(0, HUM_END + 0.2, (t) => (Math.sin(2 * Math.PI * 60 * t) * 0.6 + Math.sin(2 * Math.PI * 120 * t) * 0.3) * Math.min(1, t * 4) * (1 - t / (HUM_END + 0.2)), 0.18);
for (const [a, b] of NEON_ON) {
  add(a, 0.06, buzz(120), 0.35);
  add(a, b - a, (t) => sq(120, t) * 0.25 + noise() * 0.1, 0.08);
}
add(1.3, 0.5, impact, 0.5);

const DOOM_END = HEAVEN_FROM;
const bassNotes = [41.2, 41.2, 43.65, 41.2, 49, 41.2, 46.25, 38.9];
let step = 0;
for (let t = SCENES[1]!.start; t < DOOM_END - 0.01; t += BEAT / 2, step++) {
  const k = Math.min(1, (t - 3) / 25);
  const beatIn = step % 2 === 0;
  if (beatIn) add(t, 0.6, kick, 0.75 + k * 0.25);
  else add(t, 0.07, hat, 0.08 + k * 0.08, 0.35);
  if (t >= 12 && step % 8 === 4) add(t, 0.25, clap, 0.3 + k * 0.2, -0.1);
  const hz = bassNotes[Math.floor(step / 2) % bassNotes.length]!;
  const drive = 1.5 + k * 8;
  add(t, BEAT / 2, (u) => Math.tanh(drive * (saw(hz, u) * 0.6 + saw(hz * 1.007, u) * 0.4)) * Math.exp(-u * (3 - k * 2)), 0.11 + k * 0.07);
  if (t >= 21) {
    const tri = [82.4, 87.3, 98, 92.5][Math.floor(step / 8) % 4]!;
    add(t, BEAT / 2, (u) => Math.tanh(6 * saw(tri, u)) * Math.exp(-u * 4), 0.07 + k * 0.05, (step % 4) / 4 - 0.4);
    if (step % 2 === 1) add(t, 0.04, tick, 0.12);
  }
}
add(3, 25, (t) => Math.sin(2 * Math.PI * 27.5 * t) * Math.min(1, t / 6) * (0.5 + 0.5 * Math.sin(t * 0.7)), 0.12);

rosterRevealTimes(reel.terminals.length).forEach((t, i) => add(t, 0.25, zap(500 + i * 90), 0.13, i % 2 ? 0.5 : -0.5));
for (const t of typeClickTimes()) add(t, 0.03, tick, 0.2);
for (let i = 0; i < 40; i++) add(7.05 + i / 30, 0.03, tick, 0.1, -0.2);

for (const t of filterStrikeTimes(reel)) {
  add(t, 0.06, buzz(90), 0.35);
  add(t + 0.1, 0.8, crunch, 0.5, (noise() * 0.6));
}
add(FILTER_VERDICT_AT - 0.8, 0.8, riser(0.8), 0.25);
add(FILTER_VERDICT_AT, 2.5, impact, 0.95);

for (const race of [12, 15]) add(race + 0.05, 0.9, laser(1400), 0.16);
for (const f of raceFinishTimes(reel)) {
  add(f.t, 0.8, laser(f.us ? 1100 : 600), f.us ? 0.32 : 0.14, f.us ? 0 : 0.4);
  if (f.us) add(f.t, 1.2, impact, 0.5);
}

SCORE_HITS.forEach((t, i) => {
  add(t - 0.35, 0.35, riser(0.35), 0.15);
  add(t, 1.8, impact, 0.85);
  add(t, 0.9, laser(900 + i * 300), 0.22);
});

useHitTimes().forEach((t, i) => {
  add(t, 1.6, impact, 0.55 + i * 0.07);
  add(t, 0.06, buzz(70 + i * 10), 0.3);
  add(t + 0.5, 0.5, (u) => Math.tanh(9 * Math.sin(2 * Math.PI * (300 - u * 500) * u)) * Math.exp(-u * 6), 0.12 + i * 0.02, i % 2 ? 0.6 : -0.6);
});
add(HEAVEN_FROM - 1.6, 1.6, riser(1.6), 0.4);
add(HEAVEN_FROM - 1.6, 1.6, (t) => saw(40 + t * 220, t) * (t / 1.6), 0.2);

const swell = HEAVEN_FROM + 0.05;
add(swell, 0.25, (t) => noise() * Math.exp(-t * 12), 0.5);
for (const hz of [261.63, 329.63, 392, 523.25]) add(swell, DURATION - swell, choir(hz), 0.14);

CHIME_NOTES.forEach((hz, i) => {
  add(CHIME_AT + i * CHIME_GAP_SECRET, 2.6, harp(hz), 0.75, (i / CHIME_NOTES.length - 0.5) * 0.8);
  add(CHIME_AT + i * CHIME_GAP_SECRET + 0.25, 2.2, harp(hz * 2), 0.2, 0.5 - i / CHIME_NOTES.length);
});
const last = CHIME_AT + CHIME_NOTES.length * CHIME_GAP_SECRET;
for (const hz of [1046.5, 1318.5, 1568]) add(last, 3, harp(hz), 0.4);

const TERMINAL_AT = SCENES[SCENES.length - 1]!.start;
for (let i = 0; i < L.length; i++) {
  const t = i / RATE;
  if (t > TERMINAL_AT) {
    const k = Math.max(0.12, 1 - (t - TERMINAL_AT) / 1.4);
    L[i]! *= k;
    Rt[i]! *= k;
  }
}
for (const t of typeClickTimes()) add(t, 0.03, tick, 0.3);

const verb = (ch: Float32Array, wet: number, start: number) => {
  const taps = [0.031, 0.053, 0.079, 0.113, 0.149, 0.211];
  const out = Float32Array.from(ch);
  const s0 = Math.floor(start * RATE);
  for (let i = s0; i < ch.length; i++) {
    let s = 0;
    for (let k = 0; k < taps.length; k++) {
      const j = i - Math.floor(taps[k]! * RATE);
      if (j >= 0) s += out[j]! * (0.55 - k * 0.06);
    }
    out[i] = ch[i]! + s * wet;
  }
  ch.set(out);
};
verb(L, 0.32, HEAVEN_FROM);
verb(Rt, 0.3, HEAVEN_FROM);

let peak = 0;
for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]!), Math.abs(Rt[i]!));
const norm = 1.25 / peak;
const fadeOut = RATE * 0.6;

const pcm = Buffer.alloc(44 + L.length * 4);
pcm.write('RIFF', 0);
pcm.writeUInt32LE(36 + L.length * 4, 4);
pcm.write('WAVEfmt ', 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(2, 22);
pcm.writeUInt32LE(RATE, 24);
pcm.writeUInt32LE(RATE * 4, 28);
pcm.writeUInt16LE(4, 32);
pcm.writeUInt16LE(16, 34);
pcm.write('data', 36);
pcm.writeUInt32LE(L.length * 4, 40);
for (let i = 0; i < L.length; i++) {
  const env = Math.min(1, (L.length - i) / fadeOut);
  pcm.writeInt16LE(Math.round(Math.tanh(L[i]! * norm) * 0.92 * env * 32767), 44 + i * 4);
  pcm.writeInt16LE(Math.round(Math.tanh(Rt[i]! * norm) * 0.92 * env * 32767), 46 + i * 4);
}

writeFileSync(new URL('./out/reel.wav', import.meta.url), pcm);
console.log(`wrote video/out/reel.wav ${DURATION}s`);
