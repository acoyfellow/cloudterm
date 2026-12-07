import { mount } from '../../src/index.js';
import { LAB_SKINS, wireLabSkins, type SkinId } from './shared.ts';

const stage = document.getElementById('stage3d') as HTMLElement;
const vessel = document.getElementById('vessel3d') as HTMLElement;
const host = document.getElementById('term-host') as HTMLElement;
const expRange = document.getElementById('exp-range') as HTMLInputElement;
const btnFlat = document.getElementById('btn-flat') as HTMLButtonElement;
const btn3d = document.getElementById('btn-3d') as HTMLButtonElement;
const btnShader = document.getElementById('btn-shader') as HTMLButtonElement;

const enc = new TextEncoder();
const dec = new TextDecoder();

let skin: SkinId = 'dusk';
let shaderOn = false;
let rx = 18;
let ry = -26;
let exp = 0.85;
let buf = '';

function applyTransform(): void {
  vessel.style.setProperty('--rx', `${(rx * exp).toFixed(1)}deg`);
  vessel.style.setProperty('--ry', `${(ry * exp).toFixed(1)}deg`);
  vessel.style.setProperty('--exp', exp.toFixed(2));
}
applyTransform();

const term = await mount(host, {
  theme: {
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
    fontSize: 13.5,
    lineHeight: 1.5,
    cursorStyle: 'block',
    ...LAB_SKINS[skin].theme,
  },
  onData(bytes) {
    if (shaderOn) return;
    const s = dec.decode(bytes, { stream: true });
    for (const ch of s) {
      if (ch === '\r') {
        const cmd = buf.trim();
        buf = '';
        term.write(enc.encode('\r\n\x1b]133;C\x07'));
        if (cmd === 'shader') {
          shaderOn = true;
          btnShader.classList.add('active');
        } else if (cmd) {
          term.write(enc.encode(`\x1b[32m✓\x1b[0m \x1b[1m${cmd}\x1b[0m — still a real DOM <div> floating in CSS 3D\r\n`));
        }
        term.write(enc.encode('\x1b]133;D;0\x07\x1b]133;A\x07\x1b[33m$\x1b[0m \x1b]133;B\x07'));
      } else if (ch === '\x7f' || ch === '\b') {
        if (buf.length > 0) {
          buf = buf.slice(0, -1);
          term.write(enc.encode('\b \b'));
        }
      } else if (ch >= ' ') {
        buf += ch;
        term.write(enc.encode(ch));
      }
    }
  },
});

skin = wireLabSkins('dusk', (next) => {
  skin = next;
  term.setTheme(LAB_SKINS[next].theme);
});

function writeIntro(): void {
  term.write(enc.encode(
    '\x1b[2J\x1b[H'
    + '\x1b[1;36mcloudterm · 3D DOM layer stack\x1b[0m\r\n'
    + '\x1b[90mEvery row is a real HTML <div>. Drag the background to orbit, or type right here in 3D.\x1b[0m\r\n\r\n'
    + '\x1b]133;A\x07\x1b[33m$\x1b[0m \x1b]133;B\x07whoami\r\n'
    + '\x1b]133;C\x07\x1b[32mpure html dom · 0 canvas · 0 wasm · 23.4 KB gzip\x1b[0m\r\n'
    + '\x1b]133;D;0\x07\x1b]133;A\x07\x1b[33m$\x1b[0m \x1b]133;B\x07inspect --layers\r\n'
    + '\x1b]133;C\x07  \x1b[34mZ +0px  \x1b[0m .cloudterm-viewport  (virtual scroll)\r\n'
    + '  \x1b[35mZ +46px \x1b[0m .cloudterm-line      (OSC 133 blocks staggered in depth)\r\n'
    + '  \x1b[33mZ +120px\x1b[0m .cloudterm-cursor    (floating live caret)\r\n'
    + '\x1b]133;D;0\x07\x1b]133;A\x07\x1b[33m$\x1b[0m \x1b]133;B\x07',
  ));
}
writeIntro();
term.focus();

let dragging = false;
let sx = 0;
let sy = 0;
stage.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('.controls')) return;
  dragging = true;
  sx = e.clientX;
  sy = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  ry = Math.max(-55, Math.min(55, ry + (e.clientX - sx) * 0.25));
  rx = Math.max(-35, Math.min(45, rx - (e.clientY - sy) * 0.25));
  sx = e.clientX;
  sy = e.clientY;
  applyTransform();
});
window.addEventListener('pointerup', () => { dragging = false; });

expRange.addEventListener('input', () => {
  exp = Number(expRange.value) / 100;
  btnFlat.classList.toggle('active', exp < 0.05);
  btn3d.classList.toggle('active', exp >= 0.05);
  applyTransform();
});
btnFlat.addEventListener('click', () => {
  exp = 0;
  expRange.value = '0';
  btnFlat.classList.add('active');
  btn3d.classList.remove('active');
  applyTransform();
});
btn3d.addEventListener('click', () => {
  exp = 0.85;
  rx = 18;
  ry = -26;
  expRange.value = '85';
  btnFlat.classList.remove('active');
  btn3d.classList.add('active');
  applyTransform();
});
btnShader.addEventListener('click', () => {
  shaderOn = !shaderOn;
  btnShader.classList.toggle('active', shaderOn);
  if (!shaderOn) writeIntro();
});

let frame = 0;
function tick(): void {
  frame += 1;
  const lines = host.querySelectorAll<HTMLDivElement>('.cloudterm-line');
  for (let i = 0; i < lines.length; i++) {
    const el = lines[i]!;
    const block = Number(el.dataset.blockId ?? 0);
    const wave = shaderOn ? Math.sin(frame * 0.07 + i * 0.35) * 26 : 0;
    const z = 36 + (block % 4) * 18 + (i % 3) * 6 + wave;
    el.style.setProperty('--z', `${z.toFixed(1)}px`);
  }
  if (shaderOn) {
    const cols = Math.max(40, Math.min(96, term.cols));
    const rows = Math.max(14, Math.min(26, term.rows));
    const t = frame * 0.06;
    const out: string[] = ['\x1b[?2026h\x1b[H'];
    for (let r = 0; r < rows; r++) {
      let line = '';
      for (let c = 0; c < cols; c++) {
        const u = Math.sin(c * 0.12 + t) + Math.cos(r * 0.25 - t * 0.9);
        const r1 = Math.floor(128 + 115 * Math.sin(u));
        const g1 = Math.floor(128 + 110 * Math.sin(u + 2.1));
        const b1 = Math.floor(145 + 100 * Math.cos(u + 0.8));
        const r2 = Math.floor(128 + 115 * Math.sin(u + 0.5));
        const g2 = Math.floor(128 + 110 * Math.sin(u + 2.6));
        const b2 = Math.floor(145 + 100 * Math.cos(u + 1.3));
        line += `\x1b[38;2;${r1};${g1};${b1};48;2;${r2};${g2};${b2}m▀`;
      }
      out.push(line + '\x1b[0m' + (r < rows - 1 ? '\r\n' : ''));
    }
    out.push('\x1b[?2026l');
    term.write(enc.encode(out.join('')));
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
