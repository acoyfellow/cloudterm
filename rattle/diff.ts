// Differential oracle: proved bounded VT state machine (Rattle ELF) vs real cloudterm AnsiParser.step().
import { createHash } from 'node:crypto';
import { AnsiParser } from '../src/parser.ts';

const BIN = process.argv[2];
if (!BIN) {
  console.error('usage: bun rattle/diff.ts <path-to-cloudterm_vt-bin>');
  process.exit(2);
}

const noop = () => {};
const sink = new Proxy(
  {},
  { get: (_t, k) => (k === 'printAscii' || k === 'printRunRange' || k === 'printRun' ? undefined : noop) },
) as any;

let s = 0xc0ffee >>> 0;
const rnd = () => ((s ^= s << 13), (s ^= s >>> 17), (s ^= s << 5), s >>> 0);
const ALPHA = '\x1b\x1b\x1b[[[]]0123456789;;;:?>  !(mHKJhlrABCDsu\\\\\x07\x07PX^_NOc78a\n\r\x7f\x01';
const parts: string[] = [];

for (let t = 0; t < 20000; t++) {
  let x = '';
  const len = rnd() % 24;
  for (let i = 0; i < len; i++) x += ALPHA[rnd() % ALPHA.length];
  parts.push(x);
}
for (let t = 0; t < 8000; t++) {
  const np = rnd() % 40;
  let x = '\x1b[' + ['', '?', '>', '?!', ' '][rnd() % 5];
  for (let i = 0; i < np; i++) {
    x += (rnd() % 3 ? String(rnd() % (rnd() % 2 ? 100 : 200000)) : '') + (i + 1 < np ? (rnd() % 5 ? ';' : ':') : '');
  }
  parts.push(x + 'mHKJhlqr@~'[rnd() % 10]);
  if (t % 4 === 0) {
    parts.push('\x1b]' + ['0', '2', '8', '52', 'x'][rnd() % 5] + ';' + 't\x1bq'.repeat(rnd() % 30) + (rnd() % 2 ? '\x07' : '\x1b\\'));
  }
}
parts.push('\x1b[' + '1;'.repeat(31) + '1m', '\x1b[' + '1;'.repeat(32) + '1m', '\x1b[' + ';'.repeat(500) + 'H');
parts.push('\x1b[?1;2 q', '\x1b[?? !q', '\x1b[' + '9'.repeat(30) + 'm', '\x1b[65534m', '\x1b[65535m', '\x1b[4294967297m');
// TCB break regressions: ESC ESC, ESC inside CSI/charset, tmux DCS passthrough, colon sub-params.
parts.push('\x1b\x1b[31mX', '\x1b[12\x1b[32mG', '\x1b(\x1b[33mY', '\x1b\x1b\x1b\x1b[m');
parts.push('\x1bPtmux;\x1b\x1b]52;c;aGVsbG8=\x07\x1b\x1b[31mSECRET\x1b\\ok', '\x1bPtmux;\x1b\x1bP+q544e\x1b\x1b\\\x1b\\$ ');
parts.push('\x1b_Gx\x07still-apc\x1b\\', '\x1b^pm\x1b\x1b\x1b\\', '\x1bXsos\x1bq');
parts.push('\x1b[4:3m', '\x1b[38:2::255:128:7m', '\x1b[38:2:1:2:3;48:5:196m', '\x1b[58:5:1m', '\x1b[5:9;7:1H');
parts.push('\x1b]0;' + 'A'.repeat(1048574) + '\x07');
parts.push('\x1b]0;' + 'A'.repeat(1048575) + '\x1b\\');
parts.push('\x1b]0;' + 'A'.repeat(1048570) + '\x1bx\x1by\x1bz\x07');

const input = parts.join('');
const bytes = Buffer.from(input, 'latin1');

const p = new AnsiParser(sink) as any;
const exp: number[] = [];
const actions = { none: 0, csi: 0, csiDropped: 0, osc: 0, oscDropped: 0, esc: 0 };
const t0 = performance.now();
for (let i = 0; i < input.length; i++) {
  const ch = input[i]!;
  const code = input.charCodeAt(i);
  const st = p.state;
  let a = 0;
  let extra: number[] = [];
  if (st === 2 && code >= 0x40 && code <= 0x7e) {
    const overflow = p.ov || p.params.length >= 32;
    if (overflow) {
      a = 2;
    } else {
      a = 1;
      const ps: number[] = [...p.params, p.currentParam];
      extra = [ps.length, p.intermediate.length];
      for (const v of ps) {
        const w = v < 0 ? 65535 : Math.min(v, 65534);
        extra.push(w & 255, w >> 8);
      }
    }
  } else if ((st === 3 && code === 7) || (st === 4 && ch === '\\')) {
    a = p.ov ? 4 : 3;
  }
  p.writeString(ch);
  if (!a && (st === 1 || (st === 7 && ch !== '\\')) && p.state === 0) a = 5;
  exp.push(p.state * 16 + a, ...extra);
  (actions as any)[['none', 'csi', 'csiDropped', 'osc', 'oscDropped', 'esc'][a]!]++;
}
const tTs = performance.now() - t0;

const t1 = performance.now();
const got = Bun.spawnSync([BIN], { stdin: bytes }).stdout;
const tRt = performance.now() - t1;

let mismatches = 0;
let firstMismatch = -1;
const n = Math.max(got.length, exp.length);
for (let i = 0; i < n; i++) {
  if (got[i] !== exp[i]) {
    mismatches++;
    if (firstMismatch < 0) firstMismatch = i;
  }
}

console.log(
  JSON.stringify(
    {
      inputBytes: bytes.length,
      outBytes: got.length,
      actions,
      mismatches,
      firstMismatch,
      tsMs: +tTs.toFixed(0),
      rattleMs: +tRt.toFixed(1),
      sha256: createHash('sha256').update(got).digest('hex'),
    },
    null,
    2,
  ),
);
if (mismatches > 0) process.exit(1);
