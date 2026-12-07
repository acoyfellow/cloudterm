import { mount } from '../../src/index.js';
import type { Terminal } from '../../src/index.js';
import {
  Box,
  CombinedAutocompleteProvider,
  Container,
  Editor,
  Loader,
  Markdown,
  Spacer,
  Text,
  TuiMainScreen,
  visibleWidth,
  type Component,
  type EditorTheme,
  type MarkdownTheme,
  type SlashCommand,
} from '@earendil-works/pi-tui';
import { CloudtermTerminal } from './cloudterm-terminal.ts';

type SkinName = 'horizon' | 'paper' | 'dusk' | 'phosphor';
type FontMode = 'mono' | 'sans' | 'serif';

interface ChatMsg {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;
}

interface PresenceMsg {
  type: 'presence' | 'leave' | 'turn_user' | 'turn_done' | 'peers';
  peerId?: string;
  label?: string;
  color?: string;
  slot?: number;
  lineIdx?: number;
  startOff?: number;
  endOff?: number;
  text?: string;
  answer?: string;
  peers?: { peerId: string; label: string; color: string }[];
}

const MODEL_ID = '@cf/ibm-granite/granite-4.0-h-micro';
const CONTEXT_WINDOW = 131000;

const SKINS: Record<SkinName, {
  art: string;
  dark: boolean;
  bg: string;
  fg: string;
  cursor: string;
  palette: [
    string, string, string, string, string, string, string, string,
    string, string, string, string, string, string, string, string,
  ];
}> = {
  horizon: {
    art: '/brand/art/skin-horizon.jpg',
    dark: false,
    bg: 'transparent',
    fg: '#1e2544',
    cursor: '#b87654',
    palette: ['#1e2544', '#a64253', '#2e7061', '#9c6b27', '#355c9c', '#7a4b7e', '#286c7a', '#64708a', '#4d5878', '#bf4d5f', '#388573', '#b57e2e', '#436db5', '#915c96', '#338191', '#141933'],
  },
  paper: {
    art: '/brand/art/skin-paper.jpg',
    dark: false,
    bg: 'transparent',
    fg: '#1f1b16',
    cursor: '#c84b31',
    palette: ['#1f1b16', '#b83c24', '#2c6b48', '#996515', '#2a568f', '#783c6b', '#1e6e70', '#696055', '#4f463d', '#cf482e', '#378259', '#b2781c', '#3668a8', '#8f4980', '#278487', '#14110d'],
  },
  dusk: {
    art: '/brand/art/skin-dusk.jpg',
    dark: true,
    bg: 'transparent',
    fg: '#eef1fb',
    cursor: '#e29d63',
    palette: ['#121629', '#f28b82', '#81c995', '#f6c177', '#8ab4f8', '#d7aefb', '#78d9ec', '#cbd3e8', '#7884a6', '#f6a19a', '#9ad9ab', '#fad196', '#a4c6fa', '#e4c5fc', '#97e4f2', '#ffffff'],
  },
  phosphor: {
    art: '/brand/art/skin-phosphor.jpg',
    dark: true,
    bg: 'transparent',
    fg: '#e4ebf2',
    cursor: '#7cc4ff',
    palette: ['#0b0f14', '#ff7b72', '#7ee787', '#f2cc60', '#79c0ff', '#d2a8ff', '#76e3ea', '#c9d1d9', '#6e7681', '#ffa198', '#a5f2ac', '#f8df8c', '#a5d6ff', '#e2c5ff', '#a2eff5', '#f0f6fc'],
  },
};

const FONTS: Record<FontMode, string> = {
  mono: "'IBM Plex Mono', ui-monospace, monospace",
  sans: "'Google Sans Flex', -apple-system, sans-serif",
  serif: "'Newsreader', Georgia, serif",
};

const PEER_COLORS = ['#e29d63', '#60a5fa', '#a78bfa', '#34d399'];

const enc = new TextEncoder();
const dec = new TextDecoder();

const url = new URL(location.href);
const room = (url.searchParams.get('room') || 'lobby').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'lobby';
const peerId = crypto.randomUUID().slice(0, 6);
const peerSlot = parseInt(peerId.slice(0, 2), 16) % PEER_COLORS.length;
const peerColor = PEER_COLORS[peerSlot]!;
const peerLabel = `peer-${peerId.slice(0, 3)}`;

const host = document.getElementById('term-host') as HTMLElement;
const backdrop = document.getElementById('backdrop-art') as HTMLElement;
const statusNote = document.getElementById('status-note') as HTMLElement;
const roomPill = document.getElementById('room-pill') as HTMLElement;
const peersLabel = document.getElementById('peers-label') as HTMLElement;
const selfDot = document.getElementById('self-dot') as HTMLElement;
const selBar = document.getElementById('sel-bar') as HTMLElement;
const peerTagsEl = document.getElementById('peer-tags') as HTMLElement;

selfDot.style.background = peerColor;
roomPill.textContent = `room: ${room} · you: ${peerLabel}`;

let currentSkin: SkinName = 'dusk';
let currentFont: FontMode = 'mono';
let fontSize = 13.5;

const ansi = {
  dim: (s: string) => `\x1b[90m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  italic: (s: string) => `\x1b[3m${s}\x1b[0m`,
  strike: (s: string) => `\x1b[9m${s}\x1b[0m`,
  underline: (s: string) => `\x1b[4m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  blue: (s: string) => `\x1b[34m${s}\x1b[0m`,
  magenta: (s: string) => `\x1b[35m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  accent: (s: string) => `\x1b[38;2;226;157;99m${s}\x1b[0m`,
  border: (s: string) => (SKINS[currentSkin].dark ? `\x1b[38;2;96;112;148m${s}\x1b[0m` : `\x1b[38;2;140;150;175m${s}\x1b[0m`),
  userBg: (s: string) => (SKINS[currentSkin].dark ? `\x1b[48;2;28;34;56m${s}\x1b[49m` : `\x1b[48;2;234;238;248m${s}\x1b[49m`),
  toolBg: (s: string) => (SKINS[currentSkin].dark ? `\x1b[48;2;22;36;42m${s}\x1b[49m` : `\x1b[48;2;232;244;238m${s}\x1b[49m`),
  errBg: (s: string) => (SKINS[currentSkin].dark ? `\x1b[48;2;48;24;30m${s}\x1b[49m` : `\x1b[48;2;252;236;236m${s}\x1b[49m`),
};

const mdTheme: MarkdownTheme = {
  heading: (s) => `\x1b[1;36m${s}\x1b[0m`,
  link: (s) => `\x1b[4;34m${s}\x1b[0m`,
  linkUrl: (s) => `\x1b[90m${s}\x1b[0m`,
  code: (s) => `\x1b[33m${s}\x1b[0m`,
  codeBlock: (s) => `\x1b[32m${s}\x1b[0m`,
  codeBlockBorder: (s) => `\x1b[90m${s}\x1b[0m`,
  quote: (s) => `\x1b[3;90m${s}\x1b[0m`,
  quoteBorder: (s) => `\x1b[90m${s}\x1b[0m`,
  hr: (s) => `\x1b[90m${s}\x1b[0m`,
  listBullet: (s) => `\x1b[36m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  italic: (s) => `\x1b[3m${s}\x1b[0m`,
  strikethrough: (s) => `\x1b[9m${s}\x1b[0m`,
  underline: (s) => `\x1b[4m${s}\x1b[0m`,
};

const editorTheme: EditorTheme = {
  borderColor: (s) => ansi.border(s),
  selectList: {
    selectedPrefix: (s) => ansi.accent(s),
    selectedText: (s) => `\x1b[1m${ansi.accent(s)}`,
    description: (s) => ansi.dim(s),
    scrollInfo: (s) => ansi.dim(s),
    noMatch: (s) => ansi.dim(s),
  },
};

function flashStatus(msg: string): void {
  statusNote.textContent = msg;
  window.setTimeout(() => {
    if (statusNote.textContent === msg) statusNote.textContent = '';
  }, 3600);
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replaceAll('-', '+').replaceAll('_', '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deflateToHash(text: string): Promise<string> {
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  void w.write(enc.encode(text));
  void w.close();
  const buf = await new Response(cs.readable).arrayBuffer();
  return toBase64Url(new Uint8Array(buf));
}

async function inflateFromHash(encoded: string): Promise<string> {
  const bytes = fromBase64Url(encoded);
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  void w.write(bytes);
  void w.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return dec.decode(buf);
}

function evalInWorker(code: string): Promise<string> {
  return new Promise((resolve) => {
    const src = `
      self.onmessage = async (e) => {
        try {
          const AsyncFn = Object.getPrototypeOf(async function(){}).constructor;
          const out = await new AsyncFn('return (' + e.data + ')')();
          self.postMessage({ ok: true, value: typeof out === 'string' ? out : JSON.stringify(out) });
        } catch (err) {
          self.postMessage({ ok: false, value: String(err) });
        }
      };
    `;
    const blob = new Blob([src], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);
    const timer = window.setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      resolve('Error: eval_js timeout (2000ms)');
    }, 2000);
    worker.onmessage = (ev) => {
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(workerUrl);
      resolve(String(ev.data?.value ?? 'undefined'));
    };
    worker.postMessage(code);
  });
}

function parseToolArgs(raw: unknown): Record<string, unknown> {
  let val = raw;
  for (let i = 0; i < 2 && typeof val === 'string'; i++) {
    try { val = JSON.parse(val); } catch { break; }
  }
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : {};
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'eval_js',
      description: 'Evaluate a JavaScript expression in an isolated Web Worker and return the result.',
      parameters: {
        type: 'object',
        properties: { code: { type: 'string', description: 'JavaScript expression to evaluate' } },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'inspect_dom',
      description: 'Inspect the live cloudterm HTML DOM: line divs, spans, canvas count, font, skin, and active peers.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_blocks',
      description: 'Read OSC 133 command blocks from the terminal via term.getBlocks().',
      parameters: { type: 'object', properties: {} },
    },
  },
];

let ctTerm: CloudtermTerminal | null = null;
let tui: TuiMainScreen | null = null;

function applySkin(skin: SkinName, term?: Terminal): void {
  currentSkin = skin;
  document.documentElement.dataset.skin = skin;
  backdrop.style.backgroundImage = `url('${SKINS[skin].art}')`;
  for (const b of document.querySelectorAll<HTMLElement>('[data-skin-btn]')) {
    b.classList.toggle('active', b.dataset.skinBtn === skin);
  }
  if (term) {
    const s = SKINS[skin];
    term.setTheme({
      background: s.bg,
      foreground: s.fg,
      cursor: s.cursor,
      palette: s.palette,
    });
  }
  if (tui) tui.requestRender(true);
}

function initialSkin(): SkinId {
  const q = new URLSearchParams(location.search).get('skin');
  if (q === 'horizon' || q === 'paper' || q === 'dusk' || q === 'phosphor') return q;
  const ssr = document.documentElement.dataset.skin;
  if (ssr === 'horizon' || ssr === 'paper' || ssr === 'dusk' || ssr === 'phosphor') return ssr;
  return 'horizon';
}

applySkin(initialSkin());

let busy = false;
let abortCtrl: AbortController | null = null;
let promptTokens = 0;
let completionTokens = 0;
const chatHistory: ChatMsg[] = [];

const term = await mount(host, {
  theme: {
    fontFamily: FONTS.mono,
    fontSize,
    lineHeight: 1.42,
    background: SKINS.dusk.bg,
    foreground: SKINS.dusk.fg,
    cursor: SKINS.dusk.cursor,
    palette: SKINS.dusk.palette,
  },
  onData: (bytes) => {
    const s = dec.decode(bytes);
    if ((s === '\x03' || s === '\x1b[99;5u' || s === '\x1b') && busy && abortCtrl) {
      abortCtrl.abort();
      return;
    }
    ctTerm?.feedInput(s);
  },
  onResize: () => {
    ctTerm?.notifyResize();
  },
});

ctTerm = new CloudtermTerminal(term, {
  onTitle: (title) => { document.title = title; },
});
tui = new TuiMainScreen(ctTerm, true);

const headerBox = new Container();
headerBox.addChild(new Text(
  `${ansi.bold(ansi.accent('pi'))} ${ansi.dim('v1.3.0')} ${ansi.dim('· real @earendil-works/pi-tui inside cloudterm (0 <canvas>, pure DOM)')}\n`
  + `${ansi.dim('escape')} ${ansi.dim('to interrupt')} · ${ansi.dim('shift+enter')} ${ansi.dim('newline')} · ${ansi.dim('/')} ${ansi.dim('commands')} · ${ansi.dim('select text → deep link')}\n\n`
  + `${ansi.dim('[Tools]')} ${ansi.cyan('eval_js')} ${ansi.dim('·')} ${ansi.cyan('inspect_dom')} ${ansi.dim('·')} ${ansi.cyan('read_blocks')}\n`
  + `${ansi.dim('[Web]')}   ${ansi.blue('C23')} ${ansi.dim('#s= URL snapshot')} · ${ansi.blue('C24')} ${ansi.dim('#:~:text= deep link')} · ${ansi.blue('C25')} ${ansi.dim('CSS.highlights presence')}`,
  1,
  0,
));

const chatContainer = new Container();
const statusSlot = new Container();

class PiFooter implements Component {
  invalidate(): void {}
  render(width: number): string[] {
    const topLeft = ansi.dim(`~/cloudflare/cloudterm (main) • pi · room:${room}`);
    const pct = (((promptTokens + completionTokens) / CONTEXT_WINDOW) * 100).toFixed(1);
    const leftStats = ansi.dim(`↑${promptTokens} ↓${completionTokens}  ${pct}%/131k ($0.017/1M)`);
    const rightModel = ansi.dim(MODEL_ID);
    const gap = Math.max(1, width - visibleWidth(leftStats) - visibleWidth(rightModel));
    return [topLeft, `${leftStats}${' '.repeat(gap)}${rightModel}`];
  }
}

const SLASH_COMMANDS: SlashCommand[] = [
  { name: 'share', description: 'C23: compress full session into location.hash (#s=)' },
  { name: 'font', description: 'Switch typography live (mono | sans | serif)', argumentHint: 'mono|sans|serif' },
  { name: 'skin', description: 'Switch skin live (horizon | paper | dusk | phosphor)', argumentHint: 'horizon|paper|dusk|phosphor' },
  { name: 'room', description: 'C25: switch multiplayer room', argumentHint: '<room>' },
  { name: 'clear', description: 'Clear conversation history' },
  { name: 'help', description: 'Show keyboard shortcuts & web features' },
];

const editor = new Editor(tui, editorTheme, { paddingX: 1, autocompleteMaxVisible: 6 });
editor.setAutocompleteProvider(new CombinedAutocompleteProvider(SLASH_COMMANDS, '/'));

const footer = new PiFooter();

tui.addChild(headerBox);
tui.addChild(new Spacer(1));
tui.addChild(chatContainer);
tui.addChild(statusSlot);
tui.addChild(editor);
tui.addChild(footer);
tui.setFocus(editor);

const remotePeers = new Map<string, { label: string; color: string; slot: number; lineIdx?: number; startOff?: number; endOff?: number }>();
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`cloudterm-pi:${room}`) : null;
let ws: WebSocket | null = null;

function broadcast(msg: PresenceMsg): void {
  if (bc) {
    try { bc.postMessage(msg); } catch {}
  }
  if (ws && ws.readyState === WebSocket.OPEN) {
    try { ws.send(JSON.stringify(msg)); } catch {}
  }
}

function updatePeersChip(): void {
  const count = 1 + remotePeers.size;
  peersLabel.textContent = count === 1 ? '1 viewer' : `${count} viewers live`;
}

function findTextPos(el: Node, targetOffset: number): { node: Text; offset: number } | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let seen = 0;
  let cur = walker.nextNode() as Text | null;
  while (cur) {
    const len = cur.data.length;
    if (seen + len >= targetOffset) {
      return { node: cur, offset: Math.max(0, targetOffset - seen) };
    }
    seen += len;
    cur = walker.nextNode() as Text | null;
  }
  return null;
}

function renderPeerHighlights(): void {
  peerTagsEl.innerHTML = '';
  const cssHl = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const HighlightCtor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (cssHl) {
    for (let s = 0; s < PEER_COLORS.length; s++) cssHl.delete(`peer-${s}`);
  }
  const lines = host.querySelectorAll<HTMLDivElement>('.cloudterm-line');
  for (const [, p] of remotePeers) {
    if (p.lineIdx === undefined || p.startOff === undefined || p.endOff === undefined) continue;
    const lineEl = lines[p.lineIdx];
    if (!lineEl) continue;
    const a = findTextPos(lineEl, Math.min(p.startOff, p.endOff));
    const b = findTextPos(lineEl, Math.max(p.startOff, p.endOff));
    if (!a || !b) continue;
    const range = document.createRange();
    try {
      range.setStart(a.node, a.offset);
      range.setEnd(b.node, b.offset);
    } catch {
      continue;
    }
    if (cssHl && HighlightCtor) {
      cssHl.set(`peer-${p.slot}`, new HighlightCtor(range));
    }
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) {
      const tag = document.createElement('div');
      tag.className = 'peer-tag';
      tag.style.background = p.color;
      tag.style.left = `${Math.max(8, rect.left)}px`;
      tag.style.top = `${Math.max(24, rect.top)}px`;
      tag.textContent = p.label;
      peerTagsEl.append(tag);
    }
  }
}

function addUserCard(author: string, text: string): void {
  const box = new Box(1, 0, (s) => ansi.userBg(s));
  const prefix = author === 'you' ? '' : `${ansi.magenta(author)} ${ansi.dim('›')} `;
  box.addChild(new Text(`\x1b]133;A\x07${prefix}${text}\x1b]133;B\x07`, 0, 0));
  chatContainer.addChild(box);
  chatContainer.addChild(new Spacer(1));
  tui?.requestRender();
}

function addToolCard(name: string, args: Record<string, unknown>, result: string, isError = false): void {
  const box = new Box(1, 0, (s) => (isError ? ansi.errBg(s) : ansi.toolBg(s)));
  const head = `${ansi.bold(ansi.cyan(name))} ${ansi.dim(JSON.stringify(args))}`;
  const body = isError ? ansi.red(result) : ansi.dim(result.slice(0, 320));
  box.addChild(new Text(`${head}\n${body}`, 0, 0));
  chatContainer.addChild(box);
  chatContainer.addChild(new Spacer(1));
  tui?.requestRender();
}

function handlePeerMsg(msg: PresenceMsg): void {
  if (!msg || msg.peerId === peerId) return;
  if (msg.type === 'leave' && msg.peerId) {
    remotePeers.delete(msg.peerId);
    updatePeersChip();
    renderPeerHighlights();
    return;
  }
  if (msg.type === 'peers' && Array.isArray(msg.peers)) {
    for (const p of msg.peers) {
      if (p.peerId !== peerId && !remotePeers.has(p.peerId)) {
        remotePeers.set(p.peerId, {
          label: p.label,
          color: p.color,
          slot: parseInt(p.peerId.slice(0, 2), 16) % PEER_COLORS.length,
        });
      }
    }
    updatePeersChip();
    return;
  }
  if (msg.type === 'presence' && msg.peerId) {
    remotePeers.set(msg.peerId, {
      label: msg.label || msg.peerId,
      color: msg.color || PEER_COLORS[0]!,
      slot: msg.slot ?? 0,
      lineIdx: msg.lineIdx,
      startOff: msg.startOff,
      endOff: msg.endOff,
    });
    updatePeersChip();
    renderPeerHighlights();
    return;
  }
  if (msg.type === 'turn_user' && msg.text) {
    addUserCard(msg.label || 'peer', msg.text);
    return;
  }
  if (msg.type === 'turn_done' && msg.answer) {
    chatContainer.addChild(new Markdown(msg.answer, 1, 0, mdTheme));
    chatContainer.addChild(new Spacer(1));
    tui?.requestRender();
  }
}

if (bc) {
  bc.onmessage = (ev) => handlePeerMsg(ev.data as PresenceMsg);
  broadcast({ type: 'presence', peerId, label: peerLabel, color: peerColor, slot: peerSlot });
}

function connectWs(): void {
  try {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({ room, peer: peerId, label: peerLabel, color: peerColor });
    ws = new WebSocket(`${proto}//${location.host}/ws/pi?${qs}`);
    ws.onmessage = (ev) => {
      try { handlePeerMsg(JSON.parse(String(ev.data)) as PresenceMsg); } catch {}
    };
    ws.onopen = () => {
      broadcast({ type: 'presence', peerId, label: peerLabel, color: peerColor, slot: peerSlot });
    };
  } catch {}
}
connectWs();

window.addEventListener('beforeunload', () => {
  broadcast({ type: 'leave', peerId });
});

function getLineOffset(lineEl: HTMLElement, node: Node, offset: number): number {
  const walker = document.createTreeWalker(lineEl, NodeFilter.SHOW_TEXT);
  let total = 0;
  let cur = walker.nextNode() as Text | null;
  while (cur) {
    if (cur === node) return total + offset;
    total += cur.data.length;
    cur = walker.nextNode() as Text | null;
  }
  return total;
}

let activeSelText = '';
let activeSelBlockId: string | null = null;

document.addEventListener('selectionchange', () => {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    selBar.classList.remove('open');
    broadcast({ type: 'presence', peerId, label: peerLabel, color: peerColor, slot: peerSlot });
    return;
  }
  const range = sel.getRangeAt(0);
  if (!host.contains(range.commonAncestorContainer)) {
    selBar.classList.remove('open');
    return;
  }
  const text = sel.toString().trim();
  if (!text) {
    selBar.classList.remove('open');
    return;
  }
  activeSelText = text.slice(0, 140);
  const startNode = range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer as HTMLElement;
  const lineEl = startNode?.closest<HTMLDivElement>('.cloudterm-line') ?? null;
  activeSelBlockId = lineEl?.dataset.blockId ?? null;

  const rect = range.getBoundingClientRect();
  selBar.style.left = `${Math.max(12, Math.min(window.innerWidth - 290, rect.left))}px`;
  selBar.style.top = `${Math.max(12, rect.top - 42)}px`;
  selBar.classList.add('open');

  if (lineEl) {
    const lines = [...host.querySelectorAll<HTMLDivElement>('.cloudterm-line')];
    const lineIdx = lines.indexOf(lineEl);
    if (lineIdx >= 0) {
      const startOff = getLineOffset(lineEl, range.startContainer, range.startOffset);
      const endOff = lineEl.contains(range.endContainer)
        ? getLineOffset(lineEl, range.endContainer, range.endOffset)
        : (lineEl.textContent?.length ?? startOff);
      broadcast({
        type: 'presence',
        peerId,
        label: peerLabel,
        color: peerColor,
        slot: peerSlot,
        lineIdx,
        startOff,
        endOff,
      });
    }
  }
});

async function shareSessionUrl(): Promise<string> {
  const snap = term.serialize();
  const hash = await deflateToHash(snap);
  const target = new URL(location.href);
  target.hash = `s=${hash}`;
  window.history.replaceState(null, '', target.toString());
  try { await navigator.clipboard.writeText(target.toString()); } catch {}
  flashStatus(`URL updated + copied (${hash.length} chars compressed)`);
  return target.toString();
}

function jumpToBlock(blockId: string): void {
  const rows = host.querySelectorAll<HTMLDivElement>(`.cloudterm-line[data-block-id="${CSS.escape(blockId)}"]`);
  if (rows.length === 0) return;
  rows[0]!.scrollIntoView({ block: 'center', behavior: 'smooth' });
  for (const r of rows) r.classList.add('block-flash');
  window.setTimeout(() => {
    for (const r of rows) r.classList.remove('block-flash');
  }, 2400);
}

async function runTool(name: string, rawArgs: unknown): Promise<string> {
  const args = parseToolArgs(rawArgs);
  if (name === 'eval_js') return evalInWorker(String(args.code ?? 'null'));
  if (name === 'inspect_dom') {
    return JSON.stringify({
      lineDivs: host.querySelectorAll('.cloudterm-line').length,
      spans: host.querySelectorAll('.cloudterm-line span').length,
      canvases: document.querySelectorAll('canvas').length,
      renderer: '@earendil-works/pi-tui (TuiMainScreen) -> cloudterm DOM',
      skin: currentSkin,
      font: currentFont,
      fontSize,
      peers: 1 + remotePeers.size,
      cols: term.cols,
      rows: term.rows,
    });
  }
  if (name === 'read_blocks') return JSON.stringify(term.getBlocks().slice(-6));
  return `Unknown tool: ${name}`;
}

async function callWorkersAi(
  messages: ChatMsg[],
  onDelta: (fullText: string) => void,
): Promise<{ text: string; toolCalls: { id: string; name: string; args: Record<string, unknown> }[]; error?: string }> {
  abortCtrl = new AbortController();
  const res = await fetch('/api/pi/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL_ID, messages, tools: TOOLS }),
    signal: abortCtrl.signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    return { text: '', toolCalls: [], error: `HTTP ${res.status}: ${errText.slice(0, 180)}` };
  }

  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/event-stream') || !res.body) {
    const j = (await res.json()) as {
      response?: string;
      choices?: { message?: { content?: string; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
    };
    const msg = j.choices?.[0]?.message;
    const text = msg?.content ?? j.response ?? '';
    if (text) onDelta(text);
    const calls = (msg?.tool_calls ?? []).map((c, idx) => ({
      id: c.id || `tc_${idx}`,
      name: c.function?.name || '',
      args: parseToolArgs(c.function?.arguments),
    })).filter((c) => c.name);
    return { text, toolCalls: calls };
  }

  const reader = res.body.getReader();
  let buf = '';
  let fullText = '';
  const pendingTools = new Map<number, { id: string; name: string; rawArgs: string }>();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl = buf.indexOf('\n');
    while (nl !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      nl = buf.indexOf('\n');
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const chunk = JSON.parse(payload) as {
          response?: string;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
          choices?: { delta?: { content?: string; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[];
          tool_calls?: { name?: string; arguments?: Record<string, unknown> }[];
        };
        if (chunk.usage?.prompt_tokens) promptTokens += chunk.usage.prompt_tokens;
        if (chunk.usage?.completion_tokens) completionTokens += chunk.usage.completion_tokens;
        const deltaText = chunk.choices?.[0]?.delta?.content ?? chunk.response ?? '';
        if (deltaText) {
          fullText += deltaText;
          onDelta(fullText);
        }
        const dtc = chunk.choices?.[0]?.delta?.tool_calls;
        if (Array.isArray(dtc)) {
          for (const c of dtc) {
            const idx = c.index ?? 0;
            const cur = pendingTools.get(idx) ?? { id: c.id || `tc_${idx}`, name: '', rawArgs: '' };
            if (c.id) cur.id = c.id;
            if (c.function?.name) cur.name += c.function.name;
            if (c.function?.arguments) cur.rawArgs += c.function.arguments;
            pendingTools.set(idx, cur);
          }
        }
        if (Array.isArray(chunk.tool_calls)) {
          chunk.tool_calls.forEach((c, idx) => {
            if (c.name) pendingTools.set(idx, { id: `tc_${idx}`, name: c.name, rawArgs: JSON.stringify(c.arguments ?? {}) });
          });
        }
      } catch {}
    }
  }

  const toolCalls = [...pendingTools.values()]
    .filter((t) => t.name)
    .map((t) => ({ id: t.id, name: t.name, args: parseToolArgs(t.rawArgs) }));

  return { text: fullText, toolCalls };
}

function setFont(mode: FontMode): void {
  currentFont = mode;
  term.setTheme({ fontFamily: FONTS[mode] });
  for (const b of document.querySelectorAll<HTMLElement>('[data-font]')) {
    b.classList.toggle('active', b.dataset.font === mode);
  }
  tui?.requestRender(true);
}

async function submitPrompt(raw: string): Promise<void> {
  const trimmed = raw.trim();
  if (!trimmed || busy) return;
  editor.addToHistory(trimmed);

  if (trimmed === '/help') {
    chatContainer.addChild(new Markdown(
      '**Commands:** `/share` (C23 URL hash) · `/font mono|sans|serif` · `/skin horizon|paper|dusk|phosphor` · `/room <id>` (C25 presence) · `/clear`\n\n'
      + '**Keys:** `Shift+Enter` newline · `Tab` / `/` autocomplete · `Esc` or `Ctrl+C` abort.',
      1,
      0,
      mdTheme,
    ));
    chatContainer.addChild(new Spacer(1));
    tui?.requestRender();
    return;
  }
  if (trimmed === '/share') {
    const shared = await shareSessionUrl();
    chatContainer.addChild(new Text(`${ansi.green('Shared URL copied:')} ${ansi.dim(shared.slice(0, 78) + '…')}`, 1, 0));
    chatContainer.addChild(new Spacer(1));
    tui?.requestRender();
    return;
  }
  if (trimmed.startsWith('/font ')) {
    const f = trimmed.slice(6).trim() as FontMode;
    if (f in FONTS) setFont(f);
    return;
  }
  if (trimmed.startsWith('/skin ')) {
    const s = trimmed.slice(6).trim() as SkinName;
    if (s in SKINS) applySkin(s, term);
    return;
  }
  if (trimmed.startsWith('/room ')) {
    const next = trimmed.slice(6).trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (next) {
      const nextUrl = new URL(location.href);
      nextUrl.searchParams.set('room', next);
      location.href = nextUrl.toString();
    }
    return;
  }
  if (trimmed === '/clear') {
    chatHistory.length = 0;
    chatContainer.clear();
    promptTokens = 0;
    completionTokens = 0;
    tui?.requestRender(true);
    return;
  }

  busy = true;
  addUserCard('you', trimmed);
  broadcast({ type: 'turn_user', peerId, label: peerLabel, text: trimmed });
  chatHistory.push({ role: 'user', content: trimmed });

  const loader = new Loader(tui!, (s) => ansi.accent(s), (s) => ansi.dim(s), 'Working...');
  statusSlot.clear();
  statusSlot.addChild(loader);
  statusSlot.addChild(new Spacer(1));
  loader.start();

  let finalAnswer = '';
  try {
    for (let step = 0; step < 3; step++) {
      let mdComp: Markdown | null = null;
      const result = await callWorkersAi(chatHistory, (full) => {
        if (!mdComp) {
          mdComp = new Markdown(full, 1, 0, mdTheme);
          chatContainer.addChild(mdComp);
          chatContainer.addChild(new Spacer(1));
        } else {
          mdComp.setText(full);
        }
        tui?.requestRender();
      });
      if (result.error) {
        addToolCard('error', {}, result.error, true);
        break;
      }
      if (result.toolCalls.length === 0) {
        finalAnswer = result.text;
        chatHistory.push({ role: 'assistant', content: result.text });
        break;
      }
      chatHistory.push({ role: 'assistant', content: result.text || `[tool: ${result.toolCalls.map((t) => t.name).join(', ')}]` });
      for (const tc of result.toolCalls) {
        loader.setMessage(`Running ${tc.name}...`);
        const out = await runTool(tc.name, tc.args);
        addToolCard(tc.name, tc.args, out, out.startsWith('Error:'));
        chatHistory.push({ role: 'tool', tool_call_id: tc.id, content: out });
      }
      loader.setMessage('Working...');
    }
  } catch (err) {
    const msg = (err as { name?: string })?.name === 'AbortError' ? 'Interrupted (Esc / Ctrl+C)' : String(err);
    chatContainer.addChild(new Text(ansi.yellow(msg), 1, 0));
    chatContainer.addChild(new Spacer(1));
  } finally {
    loader.stop();
    statusSlot.clear();
    busy = false;
    abortCtrl = null;
    if (finalAnswer) broadcast({ type: 'turn_done', peerId, answer: finalAnswer });
    tui?.requestRender();
  }
}

editor.onSubmit = (text: string) => {
  void submitPrompt(text);
};

for (const b of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
  b.addEventListener('click', () => applySkin(b.dataset.skinBtn as SkinName, term));
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-font]')) {
  b.addEventListener('click', () => setFont(b.dataset.font as FontMode));
}
document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
  fontSize = Math.min(20, fontSize + 1.5);
  term.setTheme({ fontSize });
  ctTerm?.notifyResize();
});
document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
  fontSize = Math.max(10, fontSize - 1.5);
  term.setTheme({ fontSize });
  ctTerm?.notifyResize();
});
document.getElementById('btn-share')?.addEventListener('click', () => {
  void shareSessionUrl();
});
document.getElementById('btn-clone-tab')?.addEventListener('click', () => {
  const peerUrl = new URL(location.href);
  peerUrl.searchParams.set('room', room);
  peerUrl.hash = '';
  window.open(peerUrl.toString(), '_blank', 'noopener');
});

document.getElementById('sel-text-link')?.addEventListener('click', async () => {
  const base = location.href.split('#')[0];
  const link = `${base}#:~:text=${encodeURIComponent(activeSelText)}`;
  try { await navigator.clipboard.writeText(link); } catch {}
  selBar.classList.remove('open');
  flashStatus('Copied #:~:text= deep link');
});
document.getElementById('sel-block-link')?.addEventListener('click', async () => {
  const id = activeSelBlockId || String(term.getBlocks().at(-1)?.id ?? 1);
  const base = location.href.split('#')[0];
  const link = `${base}#block-${id}`;
  window.history.replaceState(null, '', link);
  try { await navigator.clipboard.writeText(link); } catch {}
  selBar.classList.remove('open');
  jumpToBlock(id);
  flashStatus(`Copied #block-${id} deep link`);
});
document.getElementById('sel-ask-pi')?.addEventListener('click', () => {
  const quote = activeSelText;
  selBar.classList.remove('open');
  if (!quote || busy) return;
  void submitPrompt(`Explain this briefly: ${quote}`);
});

async function boot(): Promise<void> {
  const rawHash = location.hash.slice(1);
  if (rawHash.startsWith('s=')) {
    try {
      const snap = await inflateFromHash(rawHash.slice(2));
      term.restore(snap);
      flashStatus('Restored session from URL #hash (zero backend)');
      term.focus();
      return;
    } catch {
      flashStatus('Invalid #s= snapshot — started fresh pi-tui');
    }
  }
  tui!.start();
  tui!.requestRender(true);
  if (rawHash.startsWith('block-')) {
    window.setTimeout(() => jumpToBlock(rawHash.slice(6)), 150);
  }
  term.focus();
}

void boot();
