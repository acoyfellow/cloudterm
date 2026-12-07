import { mount, type Theme } from '../src/index.js';
import { mountCumulusMark } from './brand/cloudterm-mark-live.js';

const host = document.getElementById('term')!;
const sizeEl = document.getElementById('size')!;
const stage = document.getElementById('stage')!;
const xrayBody = document.getElementById('xray-body')!;
const xrayCount = document.getElementById('xray-count')!;
const toggleXray = document.getElementById('toggle-xray') as HTMLButtonElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const searchStatus = document.getElementById('search-status')!;
const backdropArt = document.getElementById('backdrop-art')!;
const brandMark = document.getElementById('brand-mark') as unknown as SVGSVGElement;
const themeColorMeta = document.querySelector('meta[name="theme-color"]');

const liveMark = mountCumulusMark(brandMark, { reach: 360 });

interface SkinSpec {
  id: 'horizon' | 'paper' | 'dusk' | 'phosphor';
  label: string;
  themeColor: string;
  art: string;
  mark: { top: string; ink: string; dot: string };
  theme: Theme;
}

const SKINS: Record<SkinSpec['id'], SkinSpec> = {
  horizon: {
    id: 'horizon',
    label: 'Horizon',
    themeColor: '#b5c9e8',
    art: '/brand/art/skin-horizon.jpg',
    mark: { top: '#8aa4d6', ink: '#1e2544', dot: '#b87654' },
    theme: {
      background: 'transparent',
      foreground: '#1e2544',
      cursor: '#b87654',
      cursorStyle: 'bar',
      fontFamily: '"Google Sans Flex", system-ui, -apple-system, sans-serif',
      fontSize: 14,
      lineHeight: 1.48,
      selection: 'rgba(178, 128, 194, 0.30)',
      searchMatch: 'rgba(214, 146, 110, 0.55)',
      link: '#9e6043',
      palette: [
        '#2c355f', '#a64d57', '#2b7a75', '#9e6839',
        '#3864b0', '#8c528e', '#327c98', '#68749d',
        '#5a6691', '#c25a64', '#33948d', '#b87b45',
        '#4e7fd0', '#a668a8', '#4697b5', '#1e2544',
      ],
    },
  },
  paper: {
    id: 'paper',
    label: 'Paper',
    themeColor: '#f5f0e6',
    art: '/brand/art/skin-paper.jpg',
    mark: { top: '#9f9484', ink: '#1e1b18', dot: '#c84b31' },
    theme: {
      background: 'transparent',
      foreground: '#1e1b18',
      cursor: '#c84b31',
      cursorStyle: 'underline',
      fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 13.5,
      lineHeight: 1.52,
      selection: 'rgba(200, 75, 49, 0.20)',
      searchMatch: 'rgba(200, 75, 49, 0.34)',
      link: '#b53f27',
      palette: [
        '#1e1b18', '#b83c24', '#2e6f56', '#9a651d',
        '#2b588d', '#7b4372', '#266c75', '#6e655a',
        '#585046', '#d64c32', '#3a8b6c', '#b77b25',
        '#396fb0', '#96548b', '#338892', '#1e1b18',
      ],
    },
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    themeColor: '#121526',
    art: '/brand/art/skin-dusk.jpg',
    mark: { top: '#7d8cc9', ink: '#ebe6f4', dot: '#e29d63' },
    theme: {
      background: 'transparent',
      foreground: '#ebe6f4',
      cursor: '#e29d63',
      cursorStyle: 'bar',
      fontFamily: '"Google Sans Flex", system-ui, -apple-system, sans-serif',
      fontSize: 14,
      lineHeight: 1.48,
      selection: 'rgba(226, 157, 99, 0.28)',
      searchMatch: 'rgba(226, 157, 99, 0.42)',
      link: '#e8ad78',
      palette: [
        '#252945', '#e47c87', '#6cc8ba', '#e5b173',
        '#86a8ef', '#c995de', '#7cc7dc', '#b4b0c9',
        '#6a6d8e', '#f2959f', '#89dbce', '#f2c48c',
        '#a2bef7', '#dbb0ec', '#98d8ea', '#f5f2fb',
      ],
    },
  },
  phosphor: {
    id: 'phosphor',
    label: 'Phosphor',
    themeColor: '#090c10',
    art: '/brand/art/skin-phosphor.jpg',
    mark: { top: '#3a5064', ink: '#e6edf3', dot: '#7cc4ff' },
    theme: {
      background: 'transparent',
      foreground: '#e6edf3',
      cursor: '#7cc4ff',
      cursorStyle: 'block',
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 13.5,
      lineHeight: 1.44,
      selection: 'rgba(124, 196, 255, 0.28)',
      searchMatch: 'rgba(246, 201, 69, 0.42)',
      link: '#7cc4ff',
      palette: [
        '#1c2128', '#f47067', '#57ab5a', '#c69026',
        '#539bf5', '#b083f0', '#39c5cf', '#adbac7',
        '#636e7b', '#ff938a', '#6bc46d', '#daaa3f',
        '#6cb6ff', '#dcbdfb', '#56d4dd', '#f0f6fc',
      ],
    },
  },
};

function isSkinId(v: string | null): v is SkinSpec['id'] {
  return v === 'horizon' || v === 'paper' || v === 'dusk' || v === 'phosphor';
}

function initialSkinId(): SkinSpec['id'] {
  const fromQuery = new URLSearchParams(location.search).get('skin');
  if (isSkinId(fromQuery)) return fromQuery;
  const fromSsr = document.documentElement.dataset.skin ?? null;
  if (isSkinId(fromSsr)) return fromSsr;
  try {
    const saved = localStorage.getItem('cloudterm:skin');
    if (isSkinId(saved)) return saved;
  } catch {
  }
  return 'horizon';
}

let activeSkinId: SkinSpec['id'] = initialSkinId();
const initialSkin = SKINS[activeSkinId];

const decoder = new TextDecoder();
let lineBuf = '';
let xrayRaf = 0;

const C_BLUE = '\x1b[34m';
const C_ACCENT = '\x1b[33m';
const C_TEAL = '\x1b[32m';
const C_ROSE = '\x1b[31m';
const C_PLUM = '\x1b[35m';
const C_DIM = '\x1b[37m';
const BOLD = '\x1b[1m';
const RST = '\x1b[0m';
const PROMPT = `${C_ACCENT}$${RST} `;

function applyChromeSkin(id: SkinSpec['id']): void {
  const skin = SKINS[id];
  activeSkinId = id;
  document.documentElement.dataset.skin = id;
  backdropArt.style.backgroundImage = `url("${skin.art}")`;
  brandMark.querySelector('[data-r0]')?.setAttribute('fill', skin.mark.top);
  brandMark.querySelector('[data-r1]')?.setAttribute('fill', skin.mark.ink);
  brandMark.querySelector('[data-r2]')?.setAttribute('fill', skin.mark.ink);
  brandMark.querySelector('[data-dot]')?.setAttribute('fill', skin.mark.dot);
  liveMark.poke();
  themeColorMeta?.setAttribute('content', skin.themeColor);
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
    btn.classList.toggle('active', btn.dataset.skinBtn === id);
  }
  try {
    localStorage.setItem('cloudterm:skin', id);
  } catch {
  }
}

applyChromeSkin(activeSkinId);

function updateXray(): void {
  xrayRaf = 0;
  const lines = host.querySelectorAll<HTMLElement>('.cloudterm-line');
  const populated: { idx: number; text: string; spans: number }[] = [];
  let idx = 0;
  for (const el of lines) {
    idx++;
    const text = el.textContent ?? '';
    if (text.trim().length > 0) {
      populated.push({ idx, text, spans: el.children.length });
    }
  }
  xrayCount.textContent = `${lines.length} DOM rows · ${populated.length} active`;
  const frag = document.createDocumentFragment();
  for (const item of populated.slice(-28)) {
    const row = document.createElement('div');
    row.className = 'xray-row';
    const num = document.createElement('span');
    num.className = 'xray-idx';
    num.textContent = String(item.idx);
    const body = document.createElement('span');
    body.className = 'xray-text';
    const tag = document.createElement('span');
    tag.className = 'xray-tag';
    tag.textContent = `span×${item.spans}`;
    body.appendChild(tag);
    body.appendChild(document.createTextNode(item.text));
    row.appendChild(num);
    row.appendChild(body);
    frag.appendChild(row);
  }
  xrayBody.replaceChildren(frag);
}

function scheduleXray(): void {
  if (xrayRaf) return;
  xrayRaf = requestAnimationFrame(updateXray);
}

function formatReply(text: string): string {
  return text.replace(new RegExp('\\x1b', 'g'), '^[').replace(new RegExp('\\x07', 'g'), '^G');
}

function updateSearch(direction: 'next' | 'prev' | 'stay' = 'stay'): void {
  const query = searchInput.value;
  if (!query) {
    term.clearSearch();
    searchStatus.textContent = '';
    return;
  }
  const matches = term.search(query);
  if (matches.length === 0) {
    term.clearSearch();
    searchStatus.textContent = '0';
    return;
  }
  const match =
    direction === 'prev' ? term.findPrevious(query) : term.findNext(query);
  const index = match
    ? matches.findIndex((m) => m.line === match.line && m.col === match.col) + 1
    : 0;
  searchStatus.textContent = `${index}/${matches.length}`;
}

function setActiveAction(id: string): void {
  for (const btn of document.querySelectorAll('.vessel-actions .vlink')) {
    if (btn.id === 'toggle-xray') continue;
    btn.classList.toggle('active', btn.id === id);
  }
}

let tuiWorker: Worker | null = null;
let lastCols = 80;
let lastRows = 24;

function stopTui(restorePrompt = true): void {
  if (!tuiWorker) return;
  tuiWorker.terminate();
  tuiWorker = null;
  setActiveAction('');
  term.write('\x1b[?25h\x1b[?1049l');
  if (restorePrompt) term.write(PROMPT);
  scheduleXray();
  term.focus();
}

const TUI_WORKER_SRC = [
  'let cols = 80, rows = 24, tick = 0, paused = false, sel = 0, tab = 0;',
  'const bars = "▁▂▃▄▅▆▇█";',
  'const histA = Array.from({ length: 48 }, (_, i) => Math.round(35 + 25 * Math.sin(i * 0.25)));',
  'const histB = Array.from({ length: 48 }, (_, i) => Math.round(50 + 30 * Math.cos(i * 0.19)));',
  'const jobs = [',
  '  { name: "edge-router-iad", region: "IAD", base: 14 },',
  '  { name: "worker-dom-diff", region: "SFO", base: 22 },',
  '  { name: "pty-mux-durable", region: "FRA", base: 31 },',
  '  { name: "ansi-sgr-parser", region: "NRT", base: 11 },',
  '  { name: "unicode-reflow ", region: "LHR", base: 19 },',
  '];',
  'const pad = (s, n) => s.length >= n ? s.slice(0, n) : s + " ".repeat(n - s.length);',
  'const spark = (arr, w) => {',
  '  const slice = arr.slice(-Math.max(4, w));',
  '  let out = "";',
  '  for (let i = 0; i < slice.length; i++) {',
  '    const idx = Math.max(0, Math.min(7, Math.floor((slice[i] / 100) * 8)));',
  '    out += bars[idx];',
  '  }',
  '  return out;',
  '};',
  'function render() {',
  '  if (!paused) {',
  '    tick++;',
  '    histA.push(Math.max(5, Math.min(98, Math.round(42 + 28 * Math.sin(tick * 0.14) + 14 * Math.cos(tick * 0.37)))));',
  '    histB.push(Math.max(5, Math.min(98, Math.round(54 + 24 * Math.cos(tick * 0.11) + 12 * Math.sin(tick * 0.29)))));',
  '    if (histA.length > 80) histA.shift();',
  '    if (histB.length > 80) histB.shift();',
  '  }',
  '  const ruleW = Math.max(44, Math.min(72, cols - 2));',
  '  const rule = "\\x1b[90m" + "─".repeat(ruleW) + "\\x1b[0m";',
  '  const tabs = ["1 overview", "2 workers", "3 unicode"];',
  '  const tabBar = tabs.map((t, i) => i === tab ? "\\x1b[7m " + t + " \\x1b[27m" : "\\x1b[90m " + t + " \\x1b[0m").join(" ");',
  '  const lines = [',
  '    "\\x1b[1;34mcloudterm · web worker tui\\x1b[0m   " + tabBar,',
  '    rule,',
  '  ];',
  '  const spW = Math.max(16, Math.min(44, ruleW - 22));',
  '  const curA = histA[histA.length - 1];',
  '  const curB = histB[histB.length - 1];',
  '  if (tab === 0) {',
  '    lines.push("  \\x1b[36mstream\\x1b[0m  " + String(curA).padStart(3) + "%  \\x1b[38;2;56;189;248m" + spark(histA, spW) + "\\x1b[0m");',
  '    lines.push("  \\x1b[32mworker\\x1b[0m  " + String(curB).padStart(3) + "%  \\x1b[38;2;52;211;153m" + spark(histB, spW) + "\\x1b[0m");',
  '    lines.push(rule);',
  '    for (let i = 0; i < jobs.length; i++) {',
  '      const j = jobs[i];',
  '      const pct = Math.max(4, Math.min(99, Math.round(j.base + 18 * Math.abs(Math.sin(tick * 0.08 + i * 1.1)))));',
  '      const bw = Math.max(10, Math.min(24, ruleW - 36));',
  '      const fill = Math.round((pct / 100) * bw);',
  '      const bar = "█".repeat(fill) + "░".repeat(bw - fill);',
  '      const hi = i === sel ? "\\x1b[7m" : "";',
  '      const off = i === sel ? "\\x1b[27m" : "";',
  '      lines.push("  " + hi + (i === sel ? "▸ " : "  ") + pad(j.name, 16) + " \\x1b[90m" + j.region + "\\x1b[0m" + hi + "  \\x1b[36m" + bar + "\\x1b[0m" + hi + " " + String(pct).padStart(3) + "%" + off);',
  '    }',
  '  } else if (tab === 1) {',
  '    for (let i = 0; i < 8; i++) {',
  '      const id = (tick - i + 1000) % 1000;',
  '      const ms = (0.18 + ((id * 17) % 90) / 100).toFixed(2);',
  '      lines.push("  \\x1b[90m#" + String(id).padStart(4, "0") + "\\x1b[0m  \\x1b[32mOK\\x1b[0m  frame=" + String(tick).padStart(5) + "  worker=" + ms + "ms  dom=pure");',
  '    }',
  '  } else {',
  '    lines.push("  Flags & keycaps (native DOM shaping, zero WebGL fallback):");',
  '    lines.push("    🇺🇸  🇯🇵  🇫🇷  🇩🇪  🇬🇧  🇰🇷   1️⃣  2️⃣  3️⃣  🚀  ✨  ☁️");',
  '    lines.push("  CJK & accented widths:");',
  '    lines.push("    日本語テスト  中文终端  한국어 터미널  café résumé naïve");',
  '    lines.push("  Box drawing & math:");',
  '    lines.push("    ┌──┬──┐  ╔══╦══╗  αβγδε λμΩ  ∑∏√∞");',
  '    lines.push("  \\x1b[90mClick any skin orb above — palette morphs live.\\x1b[0m");',
  '  }',
  '  const state = paused ? "\\x1b[33mPAUSED\\x1b[0m" : "\\x1b[32mLIVE\\x1b[0m  ";',
  '  lines.push(rule);',
  '  lines.push("  " + state + " frame " + String(tick).padStart(5) + "   \\x1b[90m↑↓ select · 1-3 tab · space pause · q quit\\x1b[0m");',
  '  postMessage("\\x1b[?2026h\\x1b[H\\x1b[0m" + lines.join("\\x1b[K\\r\\n") + "\\x1b[K\\x1b[J\\x1b[?2026l");',
  '}',
  'onmessage = (e) => {',
  '  const m = e.data;',
  '  if (m.type === "resize") { cols = m.cols; rows = m.rows; render(); }',
  '  else if (m.type === "key") {',
  '    if (m.key === " ") paused = !paused;',
  '    else if (m.key === "1") tab = 0;',
  '    else if (m.key === "2") tab = 1;',
  '    else if (m.key === "3") tab = 2;',
  '    else if (m.key === "\\x1b[A" || m.key === "k") sel = (sel + jobs.length - 1) % jobs.length;',
  '    else if (m.key === "\\x1b[B" || m.key === "j") sel = (sel + 1) % jobs.length;',
  '    render();',
  '  }',
  '};',
  'render();',
  'setInterval(render, 66);',
].join('\n');

const term = await mount(host, {
  theme: initialSkin.theme,
  onData(bytes) {
    const s = decoder.decode(bytes);
    if (tuiWorker) {
      if (s === 'q' || s === '\x03' || s === '\x1b') {
        stopTui(true);
      } else {
        tuiWorker.postMessage({ type: 'key', key: s });
      }
      return;
    }
    if (s.startsWith('\x1b') && (s.endsWith('c') || s.endsWith('R') || s.endsWith('n') || s.endsWith('\x1b\\'))) {
      timedWrite(`${C_PLUM}reply${RST} ${C_DIM}${formatReply(s)}${RST}\r\n`);
      return;
    }
    if (s === '\r') {
      const cmd = lineBuf;
      lineBuf = '';
      runCommand(cmd);
    } else if (s === '\x7f' || s === '\b') {
      if (lineBuf.length > 0) {
        lineBuf = lineBuf.slice(0, -1);
        term.write('\b \b');
        scheduleXray();
      }
    } else if (s === '\x03') {
      lineBuf = '';
      term.write(`^C\r\n${PROMPT}`);
      scheduleXray();
    } else if (s === '\x0c') {
      lineBuf = '';
      term.write(`\x1b[3J\x1b[2J\x1b[H${PROMPT}`);
      scheduleXray();
    } else if (s === '\x1b[A' || s === '\x1b[B' || s === '\x1b[C' || s === '\x1b[D') {
      const names: Record<string, string> = {
        '\x1b[A': '↑',
        '\x1b[B': '↓',
        '\x1b[C': '→',
        '\x1b[D': '←',
      };
      term.write(`${C_DIM}${names[s]}${RST}`);
      scheduleXray();
    } else if (s >= ' ') {
      lineBuf += s;
      term.write(s);
      scheduleXray();
    }
  },
  onResize(cols, rows) {
    lastCols = cols;
    lastRows = rows;
    sizeEl.textContent = `${cols} × ${rows}`;
    if (tuiWorker) tuiWorker.postMessage({ type: 'resize', cols, rows });
    scheduleXray();
  },
  onTitle(title) {
    document.title = title ? `${title} · cloudterm` : 'cloudterm — a liquid DOM terminal';
  },
});

function switchSkin(id: SkinSpec['id'], announce = false): void {
  applyChromeSkin(id);
  term.setTheme(SKINS[id].theme);
  const url = new URL(location.href);
  if (id === 'horizon') url.searchParams.delete('skin');
  else url.searchParams.set('skin', id);
  history.replaceState(null, '', url);
  if (announce) {
    timedWrite(`${C_TEAL}skin → ${id}${RST}\r\n${PROMPT}`);
  } else {
    scheduleXray();
  }
  term.focus();
}

function timedWrite(text: string): void {
  term.write(text);
  liveMark.poke();
  scheduleXray();
}

function runCommand(raw: string): void {
  const cmd = raw.trim();
  const parts = cmd.split(new RegExp('\\s+'));
  term.write('\r\n');
  if (cmd === '') {
    term.write(PROMPT);
  } else if (cmd === 'help') {
    timedWrite(
      `${BOLD}commands${RST}\r\n` +
        `  ${C_BLUE}skin <name>${RST}   morph live skin (${C_ACCENT}horizon${RST} · ${C_ACCENT}paper${RST} · ${C_ACCENT}dusk${RST} · ${C_ACCENT}phosphor${RST})\r\n` +
        `  ${C_BLUE}tui${RST}           live Web Worker TUI (1-3 tabs · ↑↓ · space · q)\r\n` +
        `  ${C_BLUE}colors${RST}        ANSI 16 palette for the active skin\r\n` +
        `  ${C_BLUE}256${RST}           256-color table\r\n` +
        `  ${C_BLUE}burst${RST}         10,000 lines scrollback stress test\r\n` +
        `  ${C_BLUE}query${RST}         DA1 + DSR 6n + XTVERSION terminal replies\r\n` +
        `  ${C_BLUE}clear${RST}         clear screen and scrollback\r\n` +
        PROMPT,
    );
  } else if (parts[0] === 'skin') {
    const target = parts[1] ?? '';
    if (isSkinId(target)) {
      switchSkin(target, true);
    } else {
      timedWrite(
        `${C_DIM}active skin:${RST} ${BOLD}${activeSkinId}${RST}  ` +
          `${C_DIM}(try: skin horizon | skin paper | skin dusk | skin phosphor)${RST}\r\n` +
          PROMPT,
      );
    }
  } else if (cmd === 'colors') {
    writeColors();
  } else if (cmd === '256') {
    write256();
  } else if (cmd === 'tui') {
    writeTui();
  } else if (cmd === 'burst') {
    writeBurst();
  } else if (cmd === 'query') {
    writeQueries();
  } else if (cmd === 'clear') {
    term.write(`\x1b[3J\x1b[2J\x1b[H${PROMPT}`);
  } else {
    timedWrite(`${C_ROSE}unknown command:${RST} ${cmd} ${C_DIM}(type help)${RST}\r\n${PROMPT}`);
  }
  scheduleXray();
}

function writeColors(): void {
  setActiveAction('write-colors');
  let out = `\r\n${BOLD}ANSI 16 · ${SKINS[activeSkinId].label} skin${RST}\r\n`;
  for (let i = 0; i < 8; i++) out += `\x1b[3${i}m  color ${i}  `;
  out += `${RST}\r\n`;
  for (let i = 0; i < 8; i++) out += `\x1b[9${i}m  bright ${i} `;
  out += `${RST}\r\n`;
  for (let i = 0; i < 8; i++) out += `\x1b[4${i}m\x1b[97m  bg ${i}  ${RST} `;
  out += `\r\n\x1b[1mbold\x1b[0m  \x1b[3mitalic\x1b[0m  \x1b[4munderline\x1b[0m  \x1b[7mreverse\x1b[0m  ` +
    `\x1b]8;;https://termlab.coey.dev/\x07termlab.coey.dev\x1b]8;;\x07\r\n`;
  timedWrite(out + PROMPT);
  term.focus();
}

function swatchFg(i: number): string {
  if (i < 16) return i === 7 || i === 11 || i === 14 || i === 15 ? '\x1b[38;2;30;37;68m' : '\x1b[38;2;252;250;255m';
  if (i >= 232) return i < 244 ? '\x1b[38;2;252;250;255m' : '\x1b[38;2;30;37;68m';
  const v = i - 16;
  const map = [0, 95, 135, 175, 215, 255];
  const luma = 0.299 * map[Math.floor(v / 36)]! + 0.587 * map[Math.floor((v % 36) / 6)]! + 0.114 * map[v % 6]!;
  return luma < 140 ? '\x1b[38;2;252;250;255m' : '\x1b[38;2;30;37;68m';
}

function write256(): void {
  setActiveAction('write-256');
  let out = '\r\n';
  for (let i = 0; i < 256; i++) {
    out += `\x1b[48;5;${i}m${swatchFg(i)} ${i.toString().padStart(3, ' ')} ${RST}`;
    if ((i + 1) % 16 === 0) out += '\r\n';
  }
  timedWrite(out + PROMPT);
  term.focus();
}

function writeTui(): void {
  if (tuiWorker) {
    stopTui(true);
    return;
  }
  setActiveAction('write-tui');
  term.write('\x1b[?1049h\x1b[?25l');
  const blob = new Blob([TUI_WORKER_SRC], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  tuiWorker = worker;
  worker.onmessage = (ev) => {
    if (tuiWorker !== worker) return;
    term.write(String(ev.data));
    scheduleXray();
  };
  worker.postMessage({ type: 'resize', cols: lastCols, rows: lastRows });
  term.focus();
}

function writeBurst(): void {
  setActiveAction('write-burst');
  const now = new Date().toISOString();
  let out = '';
  for (let i = 0; i < 10_000; i++) {
    const color = i % 2 === 0 ? C_BLUE : C_TEAL;
    out += `${color}line ${i}${RST} ${C_DIM}${now}${RST}  scrollback sample\r\n`;
  }
  timedWrite(out + PROMPT);
  term.focus();
}

function writeQueries(): void {
  setActiveAction('write-queries');
  timedWrite(`\r\n${C_DIM}sending DA1, DSR 6n, XTVERSION…${RST}\r\n`);
  term.write('\x1b[c\x1b[6n\x1b[>0q');
  timedWrite(PROMPT);
  term.focus();
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
  btn.onclick = () => {
    const id = btn.dataset.skinBtn ?? null;
    if (isSkinId(id)) switchSkin(id, false);
  };
}

(document.getElementById('write-colors') as HTMLButtonElement).onclick = () => {
  if (tuiWorker) stopTui(false);
  writeColors();
};
(document.getElementById('write-256') as HTMLButtonElement).onclick = () => {
  if (tuiWorker) stopTui(false);
  write256();
};
(document.getElementById('write-burst') as HTMLButtonElement).onclick = () => {
  if (tuiWorker) stopTui(false);
  writeBurst();
};
(document.getElementById('write-tui') as HTMLButtonElement).onclick = writeTui;
(document.getElementById('clear') as HTMLButtonElement).onclick = () => {
  if (tuiWorker) stopTui(false);
  lineBuf = '';
  setActiveAction('');
  timedWrite(`\x1b[3J\x1b[2J\x1b[H${PROMPT}`);
  term.focus();
};

toggleXray.onclick = () => {
  const off = stage.classList.toggle('no-xray');
  toggleXray.classList.toggle('active', !off);
  toggleXray.setAttribute('aria-pressed', String(!off));
  requestAnimationFrame(() => {
    term.fit();
    term.focus();
  });
};

searchInput.oninput = () => updateSearch('stay');
searchInput.onkeydown = (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    updateSearch(e.shiftKey ? 'prev' : 'next');
  } else if (e.key === 'Escape') {
    searchInput.value = '';
    updateSearch('stay');
    term.focus();
  }
};
(document.getElementById('search-prev') as HTMLButtonElement).onclick = () => updateSearch('prev');
(document.getElementById('search-next') as HTMLButtonElement).onclick = () => updateSearch('next');

const cols = Math.max(1, Math.floor((host.clientWidth || 720) / 8));
const rows = Math.max(1, Math.floor((host.clientHeight || 480) / 20));
lastCols = cols;
lastRows = rows;
sizeEl.textContent = `${cols} × ${rows}`;

timedWrite(
  `${BOLD}${C_BLUE}cloudterm${RST}  ${C_DIM}— pure DOM terminal${RST}\r\n` +
    `${C_DIM}Type help, or click an orb above to change skins.${RST}\r\n\r\n${PROMPT}`,
);
