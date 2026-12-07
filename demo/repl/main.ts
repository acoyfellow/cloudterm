import { mount, type Theme, type Terminal } from '../../src/index.js';

type SkinId = 'horizon' | 'paper' | 'dusk' | 'phosphor';

const SKINS: Record<SkinId, { art: string; theme: Partial<Theme> }> = {
  horizon: {
    art: '/brand/art/skin-horizon.jpg',
    theme: {
      background: 'transparent',
      foreground: '#1e2544',
      cursor: '#b87654',
      selection: 'rgba(138, 164, 214, 0.34)',
      palette: [
        '#2d375c', '#c24d43', '#2d7a5e', '#a86425', '#3e62b5', '#8a4c91', '#227788', '#d5ddeb',
        '#647194', '#dc5d53', '#389673', '#c27932', '#5278cc', '#a45eac', '#2d93a8', '#151b33',
      ],
    },
  },
  paper: {
    art: '/brand/art/skin-paper.jpg',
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
    art: '/brand/art/skin-dusk.jpg',
    theme: {
      background: 'transparent',
      foreground: '#eef1fb',
      cursor: '#e29d63',
      selection: 'rgba(226, 157, 99, 0.28)',
      palette: [
        '#2b3354', '#f07178', '#7cd992', '#f2c179', '#82aaff', '#c792ea', '#7fdbca', '#cfd7ee',
        '#69759e', '#ff8b92', '#9ae8ac', '#ffd594', '#a1c2ff', '#dbb0ff', '#a3eee0', '#ffffff',
      ],
    },
  },
  phosphor: {
    art: '/brand/art/skin-phosphor.jpg',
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

const WORKER_SOURCE = `
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const scope = Object.create(null);

function color(code, text) {
  return '\\x1b[' + code + 'm' + text + '\\x1b[0m';
}

function fmt(val, depth, seen) {
  if (val === undefined) return color('90', 'undefined');
  if (val === null) return color('1;90', 'null');
  const t = typeof val;
  if (t === 'number' || t === 'bigint') return color('33', String(val) + (t === 'bigint' ? 'n' : ''));
  if (t === 'boolean') return color('35', String(val));
  if (t === 'string') return depth === 0 ? color('32', JSON.stringify(val)) : color('32', JSON.stringify(val));
  if (t === 'symbol') return color('36', String(val));
  if (t === 'function') return color('36', '[Function' + (val.name ? ': ' + val.name : '') + ']');
  if (val instanceof Error) return color('31', (val.name || 'Error') + ': ' + val.message);
  if (val instanceof Date) return color('35', val.toISOString());
  if (val instanceof RegExp) return color('31', String(val));
  if (seen.has(val)) return color('36', '[Circular]');
  if (depth > 2) return color('36', Array.isArray(val) ? '[Array(' + val.length + ')]' : '[Object]');
  seen.add(val);
  try {
    if (Array.isArray(val)) {
      if (val.length === 0) return '[]';
      const limit = Math.min(val.length, 40);
      const items = [];
      for (let i = 0; i < limit; i++) items.push(fmt(val[i], depth + 1, seen));
      if (val.length > limit) items.push(color('90', '... ' + (val.length - limit) + ' more'));
      const joined = items.join(', ');
      return joined.length < 72 ? '[ ' + joined + ' ]' : '[\\n  ' + items.join(',\\n  ') + '\\n]';
    }
    if (ArrayBuffer.isView(val)) {
      const arr = Array.from(val).slice(0, 24);
      const more = val.length > 24 ? ', ... ' + (val.length - 24) + ' more' : '';
      return color('36', val.constructor.name + '(' + val.length + ')') + ' [ ' + arr.join(', ') + more + ' ]';
    }
    if (val instanceof Map) {
      const entries = [];
      for (const [k, v] of val.entries()) {
        if (entries.length >= 20) { entries.push(color('90', '...')); break; }
        entries.push(fmt(k, depth + 1, seen) + ' => ' + fmt(v, depth + 1, seen));
      }
      return color('36', 'Map(' + val.size + ')') + ' { ' + entries.join(', ') + ' }';
    }
    if (val instanceof Set) {
      const entries = [];
      for (const v of val.values()) {
        if (entries.length >= 20) { entries.push(color('90', '...')); break; }
        entries.push(fmt(v, depth + 1, seen));
      }
      return color('36', 'Set(' + val.size + ')') + ' { ' + entries.join(', ') + ' }';
    }
    const keys = Object.keys(val);
    if (keys.length === 0) return '{}';
    const limit = Math.min(keys.length, 24);
    const props = [];
    for (let i = 0; i < limit; i++) {
      const k = keys[i];
      props.push(color('34', k) + ': ' + fmt(val[k], depth + 1, seen));
    }
    if (keys.length > limit) props.push(color('90', '... ' + (keys.length - limit) + ' more'));
    const joined = props.join(', ');
    return joined.length < 72 ? '{ ' + joined + ' }' : '{\\n  ' + props.join(',\\n  ') + '\\n}';
  } finally {
    seen.delete(val);
  }
}

function sendLog(level, args) {
  const rendered = args.map((a) => typeof a === 'string' ? a : fmt(a, 0, new Set())).join(' ');
  const prefix = level === 'error' ? color('31', 'err ') : level === 'warn' ? color('33', 'warn ') : '';
  postMessage({ type: 'log', text: prefix + rendered });
}

console.log = (...a) => sendLog('log', a);
console.info = (...a) => sendLog('log', a);
console.warn = (...a) => sendLog('warn', a);
console.error = (...a) => sendLog('error', a);

function compileCode(raw) {
  const trimmed = raw.trim();
  const declRe = new RegExp('^(const|let|var)\\\\s+([A-Za-z_$][\\\\w$]*)\\\\s*=\\\\s*([\\\\s\\\\S]+)$');
  const m = trimmed.match(declRe);
  if (m) {
    const name = m[2];
    const rhs = m[3].replace(new RegExp(';+$'), '');
    return 'const __v = (' + rhs + '); globalThis[' + JSON.stringify(name) + '] = __v; return __v;';
  }
  const fnRe = new RegExp('^(async\\\\s+)?function\\\\s+([A-Za-z_$][\\\\w$]*)');
  const fm = trimmed.match(fnRe);
  if (fm) {
    const name = fm[2];
    return trimmed + '; globalThis[' + JSON.stringify(name) + '] = ' + name + '; return ' + name + ';';
  }
  try {
    new AsyncFunction('return (' + trimmed + ')');
    return 'return (' + trimmed + ');';
  } catch {
    return trimmed;
  }
}

function complete(prefix) {
  const dot = prefix.lastIndexOf('.');
  let target = globalThis;
  let head = '';
  let tail = prefix;
  if (dot >= 0) {
    head = prefix.slice(0, dot + 1);
    tail = prefix.slice(dot + 1);
    const parts = prefix.slice(0, dot).split('.');
    for (const p of parts) {
      if (target == null) return [];
      target = target[p];
    }
  }
  if (target == null) return [];
  const names = new Set();
  let cur = target;
  let hops = 0;
  while (cur && hops < 3) {
    for (const k of Object.getOwnPropertyNames(cur)) {
      if (k.startsWith(tail) && !k.startsWith('__')) names.add(head + k);
    }
    cur = Object.getPrototypeOf(cur);
    hops++;
  }
  return Array.from(names).sort().slice(0, 24);
}

onmessage = async (ev) => {
  const msg = ev.data;
  if (msg.type === 'complete') {
    postMessage({ type: 'complete', id: msg.id, items: complete(msg.prefix) });
    return;
  }
  if (msg.type === 'eval') {
    const t0 = performance.now();
    try {
      const body = compileCode(msg.code);
      const fn = new AsyncFunction(body);
      const result = await fn();
      globalThis.$_ = result;
      scope.$_ = result;
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      postMessage({ type: 'result', id: msg.id, ok: true, formatted: fmt(result, 0, new Set()), ms });
    } catch (err) {
      const ms = Math.round((performance.now() - t0) * 10) / 10;
      const text = err instanceof Error ? fmt(err, 0, new Set()) : color('31', String(err));
      postMessage({ type: 'result', id: msg.id, ok: false, formatted: text, ms });
    }
  }
};
`;

const container = document.getElementById('repl-term') as HTMLDivElement;
const backdrop = document.getElementById('backdrop-art') as HTMLDivElement;

const urlSkin = new URLSearchParams(location.search).get('skin') as SkinId | null;
const ssrSkin = document.documentElement.dataset.skin as SkinId | undefined;
let currentSkin: SkinId = urlSkin && urlSkin in SKINS
  ? urlSkin
  : ssrSkin && ssrSkin in SKINS
    ? ssrSkin
    : 'horizon';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

let term!: Terminal;
let worker!: Worker;
let workerUrl = '';
let evalSeq = 0;
let pendingEval: { id: number; resolve: (exitCode: number) => void } | null = null;
let pendingComplete: { id: number; resolve: (items: string[]) => void } | null = null;

let buffer = '';
let cursor = 0;
let renderedLines = 0;
let history: string[] = [];
let historyIdx = -1;
let draft = '';
let busy = false;
let turnCount = 0;

function writeStr(s: string): void {
  term.write(encoder.encode(s));
}

function osc133(code: string): void {
  writeStr(`\x1b]133;${code}\x07`);
}

function promptPrefix(lineIndex: number): string {
  return lineIndex === 0 ? '\x1b[1;36m>\x1b[0m ' : '\x1b[90m·\x1b[0m ';
}

function spawnWorker(): void {
  if (worker) worker.terminate();
  if (!workerUrl) {
    workerUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'application/javascript' }));
  }
  worker = new Worker(workerUrl);
  worker.onmessage = (ev: MessageEvent) => {
    const msg = ev.data as {
      type: string;
      id?: number;
      text?: string;
      ok?: boolean;
      formatted?: string;
      ms?: number;
      items?: string[];
    };
    if (msg.type === 'log' && typeof msg.text === 'string') {
      writeStr(msg.text.replace(new RegExp('\\r?\\n', 'g'), '\r\n') + '\r\n');
      return;
    }
    if (msg.type === 'complete' && pendingComplete && msg.id === pendingComplete.id) {
      const fn = pendingComplete.resolve;
      pendingComplete = null;
      fn(msg.items ?? []);
      return;
    }
    if (msg.type === 'result' && pendingEval && msg.id === pendingEval.id) {
      const fn = pendingEval.resolve;
      pendingEval = null;
      const body = (msg.formatted ?? '').replace(new RegExp('\\r?\\n', 'g'), '\r\n');
      const timing = msg.ms !== undefined ? ` \x1b[90m(${msg.ms}ms)\x1b[0m` : '';
      writeStr(`${body}${timing}\r\n`);
      fn(msg.ok ? 0 : 1);
    }
  };
  worker.onerror = (err) => {
    if (pendingEval) {
      const fn = pendingEval.resolve;
      pendingEval = null;
      writeStr(`\x1b[31mWorkerError: ${err.message}\x1b[0m\r\n`);
      fn(1);
    }
  };
}

function cursorRowCol(): { row: number; col: number; lines: string[] } {
  const before = buffer.slice(0, cursor);
  const beforeLines = before.split('\n');
  const row = beforeLines.length - 1;
  const col = beforeLines[row]!.length;
  return { row, col, lines: buffer.split('\n') };
}

function renderInput(freshPrompt = false): void {
  const { row, col, lines } = cursorRowCol();
  if (!freshPrompt && renderedLines > 0) {
    writeStr('\r');
    if (renderedLines > 1) writeStr(`\x1b[${renderedLines - 1}A`);
  }
  writeStr('\x1b[J');
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) writeStr('\r\n');
    if (i === 0 && freshPrompt) osc133('A');
    writeStr(promptPrefix(i));
    if (i === 0 && freshPrompt) osc133('B');
    writeStr(lines[i]!);
  }
  const backUp = lines.length - 1 - row;
  if (backUp > 0) writeStr(`\x1b[${backUp}A`);
  writeStr(`\r\x1b[${col + 2}C`);
  renderedLines = lines.length;
}

function startPrompt(): void {
  buffer = '';
  cursor = 0;
  renderedLines = 0;
  historyIdx = -1;
  draft = '';
  renderInput(true);
}

function printBanner(): void {
  writeStr('\x1b[1;36mcloudterm\x1b[0m \x1b[90mjs repl · isolated web worker · osc 133 blocks · kitty multiline\x1b[0m\r\n');
  writeStr('\x1b[90mEnter eval · Shift+Enter newline · Tab complete · Ctrl+C interrupt · .help commands\x1b[0m\r\n\r\n');
}

function handleDotCommand(cmd: string): number {
  if (cmd === '.help') {
    writeStr(
      [
        '\x1b[1mDot commands\x1b[0m',
        '  \x1b[36m.help\x1b[0m      show this help',
        '  \x1b[36m.examples\x1b[0m  show sample expressions',
        '  \x1b[36m.blocks\x1b[0m    inspect OSC 133 command blocks from term.getBlocks()',
        '  \x1b[36m.clear\x1b[0m     clear screen',
        '  \x1b[36m.reset\x1b[0m     terminate and restart the JS worker',
      ].join('\r\n') + '\r\n',
    );
    return 0;
  }
  if (cmd === '.examples') {
    writeStr(
      [
        '\x1b[1mTry these\x1b[0m',
        '  \x1b[33mArray.from({ length: 8 }, (_, i) => 2 ** i)\x1b[0m',
        '  \x1b[33mawait new Promise(r => setTimeout(() => r("resolved"), 250))\x1b[0m',
        '  \x1b[33mconst stats = { dom: true, wasm: 0, gzipKB: 23.5 }\x1b[0m',
        '  \x1b[33mwhile (true) {}\x1b[0m  \x1b[90m(then press Ctrl+C to kill and restart worker)\x1b[0m',
      ].join('\r\n') + '\r\n',
    );
    return 0;
  }
  if (cmd === '.clear') {
    writeStr('\x1b[2J\x1b[H');
    return 0;
  }
  if (cmd === '.reset') {
    spawnWorker();
    writeStr('\x1b[90mWorker restarted.\x1b[0m\r\n');
    return 0;
  }
  if (cmd === '.blocks') {
    const blocks = term.getBlocks();
    if (blocks.length === 0) {
      writeStr('\x1b[90mNo completed blocks yet.\x1b[0m\r\n');
      return 0;
    }
    for (const b of blocks) {
      const badge = b.exitCode === 0 ? '\x1b[32m0\x1b[0m' : b.exitCode === null ? '\x1b[33m…\x1b[0m' : `\x1b[31m${b.exitCode}\x1b[0m`;
      const cmdPreview = b.command.replace(new RegExp('\\s+', 'g'), ' ').slice(0, 60);
      writeStr(`\x1b[90m#${b.id}\x1b[0m [${badge}] \x1b[36m${cmdPreview}\x1b[0m\r\n`);
    }
    return 0;
  }
  writeStr(`\x1b[31mUnknown command: ${cmd}\x1b[0m \x1b[90m(try .help)\x1b[0m\r\n`);
  return 1;
}

async function runCode(code: string): Promise<number> {
  const trimmed = code.trim();
  if (!trimmed) return 0;
  if (history[history.length - 1] !== code) history.push(code);
  turnCount += 1;
  osc133('C');
  let exitCode = 0;
  if (trimmed.startsWith('.')) {
    exitCode = handleDotCommand(trimmed);
  } else {
    const id = ++evalSeq;
    exitCode = await new Promise<number>((resolve) => {
      pendingEval = { id, resolve };
      worker.postMessage({ type: 'eval', id, code });
    });
  }
  osc133(`D;${exitCode}`);
  return exitCode;
}

async function submitBuffer(): Promise<void> {
  const code = buffer;
  const { row, lines } = cursorRowCol();
  const moveDown = lines.length - 1 - row;
  if (moveDown > 0) writeStr(`\x1b[${moveDown}B`);
  writeStr('\r\n');
  if (!code.trim()) {
    startPrompt();
    return;
  }
  busy = true;
  await runCode(code);
  busy = false;
  startPrompt();
}

function interruptRunning(): void {
  if (busy && pendingEval) {
    const fn = pendingEval.resolve;
    pendingEval = null;
    spawnWorker();
    writeStr('^C \x1b[33mInterrupted — worker restarted\x1b[0m\r\n');
    fn(130);
    return;
  }
  const { row, lines } = cursorRowCol();
  const moveDown = lines.length - 1 - row;
  if (moveDown > 0) writeStr(`\x1b[${moveDown}B`);
  writeStr('^C\r\n');
  startPrompt();
}

async function triggerComplete(): Promise<void> {
  const before = buffer.slice(0, cursor);
  const m = before.match(new RegExp('([A-Za-z_$][\\w$.]*)$'));
  if (!m) return;
  const prefix = m[1]!;
  const id = ++evalSeq;
  const items = await new Promise<string[]>((resolve) => {
    pendingComplete = { id, resolve };
    worker.postMessage({ type: 'complete', id, prefix });
    setTimeout(() => {
      if (pendingComplete && pendingComplete.id === id) {
        pendingComplete = null;
        resolve([]);
      }
    }, 150);
  });
  if (items.length === 0) return;
  let common = items[0]!;
  for (let i = 1; i < items.length; i++) {
    let j = 0;
    while (j < common.length && j < items[i]!.length && common[j] === items[i]![j]) j++;
    common = common.slice(0, j);
  }
  if (common.length > prefix.length) {
    const add = common.slice(prefix.length);
    buffer = buffer.slice(0, cursor) + add + buffer.slice(cursor);
    cursor += add.length;
    renderInput();
    return;
  }
  if (items.length > 1) {
    writeStr('\r\n\x1b[90m' + items.slice(0, 12).join('  ') + '\x1b[0m\r\n');
    renderInput(true);
  }
}

function handleInputChunk(text: string): void {
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    if (rest.startsWith('\x1b[13;2u') || rest.startsWith('\x1b\r')) {
      const step = rest.startsWith('\x1b[13;2u') ? 7 : 2;
      if (!busy) {
        buffer = buffer.slice(0, cursor) + '\n' + buffer.slice(cursor);
        cursor += 1;
        renderInput();
      }
      i += step;
      continue;
    }
    const kittyCtrl = rest.match(new RegExp('^\\x1b\\[(\\d+);5u'));
    if (kittyCtrl) {
      const keyCode = Number(kittyCtrl[1]);
      i += kittyCtrl[0].length;
      if (keyCode >= 97 && keyCode <= 122) {
        text = text.slice(0, i) + String.fromCharCode(keyCode - 96) + text.slice(i);
      }
      continue;
    }
    if (rest.startsWith('\x1b[9;2u')) {
      i += 6;
      continue;
    }
    if (rest.startsWith('\x1b[27u')) {
      i += 5;
      continue;
    }
    if (rest.startsWith('\x1b[A')) {
      if (!busy && history.length > 0) {
        if (historyIdx < 0) {
          draft = buffer;
          historyIdx = history.length - 1;
        } else if (historyIdx > 0) {
          historyIdx -= 1;
        }
        buffer = history[historyIdx]!;
        cursor = buffer.length;
        renderInput();
      }
      i += 3;
      continue;
    }
    if (rest.startsWith('\x1b[B')) {
      if (!busy && historyIdx >= 0) {
        if (historyIdx < history.length - 1) {
          historyIdx += 1;
          buffer = history[historyIdx]!;
        } else {
          historyIdx = -1;
          buffer = draft;
        }
        cursor = buffer.length;
        renderInput();
      }
      i += 3;
      continue;
    }
    if (rest.startsWith('\x1b[C')) {
      if (!busy && cursor < buffer.length) {
        cursor += 1;
        renderInput();
      }
      i += 3;
      continue;
    }
    if (rest.startsWith('\x1b[D')) {
      if (!busy && cursor > 0) {
        cursor -= 1;
        renderInput();
      }
      i += 3;
      continue;
    }
    if (rest.startsWith('\x1b[H') || rest.startsWith('\x1b[1~')) {
      if (!busy) {
        cursor = 0;
        renderInput();
      }
      i += rest.startsWith('\x1b[H') ? 3 : 4;
      continue;
    }
    if (rest.startsWith('\x1b[F') || rest.startsWith('\x1b[4~')) {
      if (!busy) {
        cursor = buffer.length;
        renderInput();
      }
      i += rest.startsWith('\x1b[F') ? 3 : 4;
      continue;
    }
    if (rest.startsWith('\x1b[3~')) {
      if (!busy && cursor < buffer.length) {
        buffer = buffer.slice(0, cursor) + buffer.slice(cursor + 1);
        renderInput();
      }
      i += 4;
      continue;
    }
    if (rest.startsWith('\x1b[')) {
      const m = rest.match(new RegExp('^\\x1b\\[[0-9;?]*[A-Za-z~]'));
      i += m ? m[0].length : 2;
      continue;
    }

    const ch = text[i]!;
    const code = ch.charCodeAt(0);
    i += 1;

    if (code === 3) {
      interruptRunning();
      continue;
    }
    if (busy) continue;

    if (code === 13 || code === 10) {
      void submitBuffer();
      continue;
    }
    if (code === 9) {
      void triggerComplete();
      continue;
    }
    if (code === 127 || code === 8) {
      if (cursor > 0) {
        buffer = buffer.slice(0, cursor - 1) + buffer.slice(cursor);
        cursor -= 1;
        renderInput();
      }
      continue;
    }
    if (code === 1) {
      cursor = 0;
      renderInput();
      continue;
    }
    if (code === 5) {
      cursor = buffer.length;
      renderInput();
      continue;
    }
    if (code === 21) {
      buffer = buffer.slice(cursor);
      cursor = 0;
      renderInput();
      continue;
    }
    if (code === 11) {
      buffer = buffer.slice(0, cursor);
      renderInput();
      continue;
    }
    if (code === 23) {
      const left = buffer.slice(0, cursor).replace(new RegExp('\\S+\\s*$'), '');
      buffer = left + buffer.slice(cursor);
      cursor = left.length;
      renderInput();
      continue;
    }
    if (code === 12) {
      writeStr('\x1b[2J\x1b[H');
      renderInput(true);
      continue;
    }
    if (code >= 32) {
      buffer = buffer.slice(0, cursor) + ch + buffer.slice(cursor);
      cursor += ch.length;
      renderInput();
    }
  }
}

function applySkin(skin: SkinId): void {
  currentSkin = skin;
  document.documentElement.setAttribute('data-skin', skin);
  backdrop.style.backgroundImage = `url(${SKINS[skin].art})`;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
    btn.classList.toggle('active', btn.dataset.skinBtn === skin);
  }
  term?.setTheme(SKINS[skin].theme);
}

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
  btn.addEventListener('click', () => {
    const id = btn.dataset.skinBtn as SkinId | undefined;
    if (id && id in SKINS) applySkin(id);
  });
}

term = await mount(container, {
  theme: {
    fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 13.5,
    lineHeight: 1.5,
    cursorStyle: 'bar',
    ...SKINS[currentSkin].theme,
  },
  onData(bytes) {
    handleInputChunk(decoder.decode(bytes, { stream: true }));
  },
});

applySkin(currentSkin);
spawnWorker();
writeStr('\x1b[>1u');
printBanner();
startPrompt();
term.focus();

(window as unknown as Record<string, unknown>).__cloudtermRepl = {
  term,
  get turns() {
    return turnCount;
  },
  async evalLine(src: string) {
    buffer = src;
    cursor = src.length;
    renderInput();
    await submitBuffer();
  },
};
