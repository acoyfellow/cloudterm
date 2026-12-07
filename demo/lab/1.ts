import { mount } from '../../src/index.js';
import { LAB_SKINS, wireLabSkins, type SkinId } from './shared.ts';

const vessel = document.getElementById('vessel') as HTMLElement;
const host = document.getElementById('term-host') as HTMLElement;
const peelRows = document.getElementById('peel-rows') as HTMLElement;
const domStats = document.getElementById('dom-stats') as HTMLElement;
const handle = document.getElementById('peel-handle') as HTMLElement;
const btnWave = document.getElementById('mode-wave') as HTMLButtonElement;
const btnType = document.getElementById('mode-type') as HTMLButtonElement;

const enc = new TextEncoder();
const dec = new TextDecoder();

let skin: SkinId = 'dusk';
let mode: 'wave' | 'type' = 'wave';
let typedBuf = '';
let splitPct = 52;

const term = await mount(host, {
  theme: {
    fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
    fontSize: 13.5,
    lineHeight: 1.5,
    cursorStyle: 'bar',
    ...LAB_SKINS[skin].theme,
  },
  onData(bytes) {
    if (mode !== 'type') return;
    const s = dec.decode(bytes, { stream: true });
    for (const ch of s) {
      if (ch === '\r') {
        term.write(enc.encode('\r\n\x1b]133;C\x07'));
        if (typedBuf.trim()) {
          term.write(enc.encode(`\x1b[32m→\x1b[0m rendered as real DOM text: \x1b[1;36m${typedBuf}\x1b[0m\r\n`));
        }
        typedBuf = '';
        term.write(enc.encode('\x1b]133;D;0\x07\x1b]133;A\x07\x1b[33m$\x1b[0m \x1b]133;B\x07'));
      } else if (ch === '\x7f' || ch === '\b') {
        if (typedBuf.length > 0) {
          typedBuf = typedBuf.slice(0, -1);
          term.write(enc.encode('\b \b'));
        }
      } else if (ch >= ' ') {
        typedBuf += ch;
        term.write(enc.encode(ch));
      }
    }
  },
});

skin = wireLabSkins('dusk', (next) => {
  skin = next;
  term.setTheme(LAB_SKINS[next].theme);
});

function setSplit(pct: number): void {
  splitPct = Math.max(6, Math.min(94, pct));
  vessel.style.setProperty('--split', `${splitPct}%`);
}
setSplit(splitPct);

let dragging = false;
handle.addEventListener('pointerdown', (e) => {
  dragging = true;
  handle.setPointerCapture(e.pointerId);
});
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const r = vessel.getBoundingClientRect();
  setSplit(((e.clientX - r.left) / r.width) * 100);
});
window.addEventListener('pointerup', () => { dragging = false; });

function esc(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function formatLineHtml(div: HTMLDivElement, idx: number): string {
  const bId = div.dataset.blockId;
  const bAttr = bId ? ` <span class="a">data-block-id</span>=<span class="v">"${esc(bId)}"</span>` : '';
  const st = div.style.backgroundImage ? ` <span class="a">style</span>=<span class="v">"background:linear-gradient(...)"</span>` : '';
  let inner = '';
  let count = 0;
  for (let n = div.firstChild; n && count < 4; n = n.nextSibling, count++) {
    if (n.nodeType === 3) {
      inner += `<span class="x">${esc((n.textContent ?? '').slice(0, 36))}</span>`;
    } else if (n.nodeType === 1) {
      const el = n as HTMLElement;
      const tag = el.tagName.toLowerCase();
      const s = el.getAttribute('style');
      const sHtml = s ? ` <span class="a">style</span>=<span class="v">"${esc(s.slice(0, 28))}"</span>` : '';
      inner += `&lt;<span class="t">${tag}</span>${sHtml}&gt;<span class="x">${esc((el.textContent ?? '').slice(0, 24))}</span>&lt;/<span class="t">${tag}</span>&gt;`;
    }
  }
  if (!inner) inner = '<span class="n">empty</span>';
  return `<div class="peel-row"><span class="n">${String(idx).padStart(2, '0')}</span>&lt;<span class="t">div</span> <span class="a">class</span>=<span class="v">"cloudterm-line"</span>${bAttr}${st}&gt;${inner}&lt;/<span class="t">div</span>&gt;</div>`;
}

function syncPeel(): void {
  const lines = host.querySelectorAll<HTMLDivElement>('.cloudterm-line');
  const canvases = document.querySelectorAll('canvas').length;
  const spans = host.querySelectorAll('.cloudterm-line span').length;
  domStats.textContent = `${lines.length} divs · ${spans} spans · ${canvases} canvas`;
  const count = Math.min(lines.length, 44);
  while (peelRows.children.length < count) {
    const row = document.createElement('div');
    row.className = 'peel-row';
    peelRows.append(row);
  }
  while (peelRows.children.length > count) {
    peelRows.lastElementChild?.remove();
  }
  for (let i = 0; i < count; i++) {
    const html = formatLineHtml(lines[i]!, i);
    const cell = peelRows.children[i] as HTMLDivElement;
    if (cell.innerHTML !== html) cell.innerHTML = html;
  }
}

let frame = 0;
let waveRunning = false;
let rafId = 0;

function renderWaveFrame(): void {
  frame += 1;
  const cols = Math.max(40, Math.min(120, term.cols));
  const rows = Math.max(16, Math.min(36, term.rows));
  const t = frame * 0.055;
  const out: string[] = ['\x1b[?2026h\x1b[H'];
  out.push(`\x1b[1;36mcloudterm · live DOM peel\x1b[0m  \x1b[90mdrag ↔ handle · ${cols}×${rows} · frame ${frame} · 0 <canvas>\x1b[0m\x1b[K\r\n`);
  out.push('\x1b[90m' + '─'.repeat(cols) + '\x1b[0m\r\n');
  const glyphs = ' ·:;+=xX$&#';
  for (let r = 2; r < rows - 2; r++) {
    let line = '';
    if (r < Math.floor(rows * 0.55)) {
      for (let c = 0; c < cols; c++) {
        const x = c / cols;
        const y = r / rows;
        const v1 = Math.sin(x * 7 + t) + Math.cos(y * 6 - t * 0.8);
        const v2 = Math.sin((x + y) * 5 + t * 1.1);
        const r1 = Math.floor(128 + 110 * Math.sin(v1 + 0.5));
        const g1 = Math.floor(128 + 100 * Math.sin(v2 + 2.1));
        const b1 = Math.floor(145 + 105 * Math.cos(v1 - v2));
        const r2 = Math.floor(128 + 110 * Math.sin(v1 + 1.1));
        const g2 = Math.floor(128 + 100 * Math.sin(v2 + 2.7));
        const b2 = Math.floor(145 + 105 * Math.cos(v1 - v2 + 0.6));
        line += `\x1b[38;2;${r1};${g1};${b1};48;2;${r2};${g2};${b2}m▀`;
      }
      line += '\x1b[0m';
    } else {
      for (let c = 0; c < cols; c++) {
        const v = Math.sin(c * 0.14 + t * 1.4 + r * 0.35) * 0.5 + 0.5;
        const gi = Math.min(glyphs.length - 1, Math.floor(v * glyphs.length));
        const rr = Math.floor(90 + v * 155);
        const gg = Math.floor(130 + (1 - v) * 110);
        const bb = Math.floor(190 + v * 60);
        line += `\x1b[38;2;${rr};${gg};${bb}m${glyphs[gi]}`;
      }
      line += '\x1b[0m';
    }
    out.push(line + '\r\n');
  }
  out.push(`\x1b[90mTop half: CSS linear-gradient half-block strips (1 div/row) · Bottom half: live styled <span> glyphs\x1b[0m\x1b[K\x1b[?2026l`);
  term.write(enc.encode(out.join('')));
  requestAnimationFrame(syncPeel);
}

function tickWave(): void {
  if (!waveRunning || mode !== 'wave') return;
  renderWaveFrame();
  rafId = requestAnimationFrame(tickWave);
}

function enterTypeMode(): void {
  mode = 'type';
  waveRunning = false;
  cancelAnimationFrame(rafId);
  btnWave.classList.remove('active');
  btnType.classList.add('active');
  typedBuf = '';
  term.write(enc.encode(
    '\x1b[2J\x1b[H\x1b[1;36mcloudterm · live DOM peel\x1b[0m\r\n'
    + '\x1b[90mDrag the center handle. Type anything — watch real <div> and <span> nodes update live.\x1b[0m\r\n\r\n'
    + '\x1b]133;A\x07\x1b[33m$\x1b[0m \x1b]133;B\x07echo "zero canvas, zero wasm"\r\n'
    + '\x1b]133;C\x07\x1b[32mzero canvas, zero wasm\x1b[0m · \x1b]8;;https:' + String.fromCharCode(47, 47) + 'termlab.coey.dev\x07\x1b[34mtermlab.coey.dev\x07\x1b]8;;\x07\r\n'
    + '\x1b]133;D;0\x07\x1b]133;A\x07\x1b[33m$\x1b[0m \x1b]133;B\x07',
  ));
  term.focus();
  requestAnimationFrame(syncPeel);
}

btnWave.addEventListener('click', () => {
  if (mode === 'wave') {
    waveRunning = !waveRunning;
    btnWave.textContent = waveRunning ? 'pause wave' : 'live wave';
    if (waveRunning) rafId = requestAnimationFrame(tickWave);
    return;
  }
  mode = 'wave';
  waveRunning = true;
  btnWave.textContent = 'pause wave';
  btnWave.classList.add('active');
  btnType.classList.remove('active');
  rafId = requestAnimationFrame(tickWave);
});
btnType.addEventListener('click', enterTypeMode);

window.addEventListener('pointermove', () => {
  if (dragging && mode === 'wave' && !waveRunning) renderWaveFrame();
});
window.addEventListener('keydown', () => {
  if (mode === 'type') requestAnimationFrame(syncPeel);
});

renderWaveFrame();
