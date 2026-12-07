import { mount } from '../../src/index.js';
import { LAB_SKINS, wireLabSkins, type SkinId } from './shared.ts';

const FONTS = {
  mono: "'IBM Plex Mono', ui-monospace, monospace",
  sans: "'Google Sans Flex', sans-serif",
  serif: "'Newsreader', Georgia, serif",
} as const;

const WORKER_CODE = `
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const c = (code, t) => '\\x1b[' + code + 'm' + t + '\\x1b[0m';
function fmt(v) {
  if (v === undefined) return c('90', 'undefined');
  if (v === null) return c('1;90', 'null');
  if (typeof v === 'number' || typeof v === 'bigint') return c('33', String(v));
  if (typeof v === 'boolean') return c('35', String(v));
  if (typeof v === 'string') return c('32', JSON.stringify(v));
  if (v instanceof Error) return c('31', v.name + ': ' + v.message);
  try { return c('36', JSON.stringify(v, null, 2)); } catch { return String(v); }
}
onmessage = async (ev) => {
  const { id, code } = ev.data;
  const t0 = performance.now();
  try {
    let body = code.trim();
    const m = body.match(new RegExp('^(const|let|var)\\\\s+([A-Za-z_$][\\\\w$]*)\\\\s*=\\\\s*([\\\\s\\\\S]+)$'));
    if (m) body = 'const __v = (' + m[3].replace(new RegExp(';+$'), '') + '); globalThis[' + JSON.stringify(m[2]) + '] = __v; return __v;';
    else {
      try { new AsyncFunction('return (' + body + ')'); body = 'return (' + body + ');'; } catch {}
    }
    const val = await new AsyncFunction(body)();
    globalThis.$_ = val;
    postMessage({ id, ok: true, out: fmt(val), ms: Math.round((performance.now() - t0) * 10) / 10 });
  } catch (err) {
    postMessage({ id, ok: false, out: fmt(err), ms: Math.round((performance.now() - t0) * 10) / 10 });
  }
};
`;

const host = document.getElementById('term-host') as HTMLElement;
const enc = new TextEncoder();
const dec = new TextDecoder();
let skin: SkinId = 'horizon';
let buf = '';
let fryTimer = 0;
let seq = 0;
let worker!: Worker;
let workerUrl = '';
let pending: { id: number; resolve: (code: number) => void } | null = null;

function spawnWorker(): void {
  if (worker) worker.terminate();
  if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([WORKER_CODE], { type: 'application/javascript' }));
  worker = new Worker(workerUrl);
  worker.onmessage = (ev) => {
    const m = ev.data as { id: number; ok: boolean; out: string; ms: number };
    if (pending && m.id === pending.id) {
      const done = pending.resolve;
      pending = null;
      write(`${m.out.replace(new RegExp('\\r?\\n', 'g'), '\r\n')} \x1b[90m(${m.ms}ms)\x1b[0m\r\n`);
      done(m.ok ? 0 : 1);
    }
  };
}

const term = await mount(host, {
  theme: {
    fontFamily: FONTS.mono,
    fontSize: 14,
    lineHeight: 1.55,
    cursorStyle: 'bar',
    ...LAB_SKINS[skin].theme,
  },
  onData(bytes) {
    const s = dec.decode(bytes, { stream: true });
    if (s.includes('\x03') || s.includes('\x1b[99;5u')) {
      stopFry();
      if (pending) {
        const done = pending.resolve;
        pending = null;
        spawnWorker();
        write('^C \x1b[33mInterrupted — worker restarted\x1b[0m\r\n');
        done(130);
      } else {
        buf = '';
        write('^C\r\n');
        prompt();
      }
      return;
    }
    if (fryTimer) {
      stopFry();
      prompt();
      return;
    }
    for (const ch of s) {
      if (ch === '\r') {
        void runLine(buf);
      } else if (ch === '\x7f' || ch === '\b') {
        if (buf.length > 0) {
          buf = buf.slice(0, -1);
          write('\b \b');
        }
      } else if (ch >= ' ') {
        buf += ch;
        write(ch);
      }
    }
  },
});

function write(s: string): void {
  term.write(enc.encode(s));
}
function prompt(): void {
  buf = '';
  write('\x1b]133;A\x07\x1b[1;33m›\x1b[0m \x1b]133;B\x07');
}

function stopFry(): void {
  if (!fryTimer) return;
  cancelAnimationFrame(fryTimer);
  fryTimer = 0;
  write('\x1b[?25h\x1b[?1049l');
}

function startFry(): void {
  write('\x1b[?1049h\x1b[?25l');
  let f = 0;
  const step = () => {
    f++;
    const cols = Math.max(40, term.cols);
    const rows = Math.max(16, term.rows);
    const t = f * 0.08;
    const out: string[] = ['\x1b[?2026h\x1b[H'];
    out.push(`\x1b[1;36mfry · ${cols}×${rows} (${cols * rows * 2} subpixels/frame) · press any key to return to REPL\x1b[0m\x1b[K\r\n`);
    for (let r = 1; r < rows; r++) {
      let line = '';
      for (let c = 0; c < cols; c++) {
        const u = Math.sin(c * 0.14 + t) + Math.cos(r * 0.22 - t * 0.9);
        const v = Math.sin((c - r) * 0.09 + t * 1.3);
        const r1 = Math.floor(128 + 120 * Math.sin(u + v));
        const g1 = Math.floor(128 + 110 * Math.cos(u - v + 1.2));
        const b1 = Math.floor(140 + 110 * Math.sin(v * 2));
        const r2 = Math.floor(128 + 120 * Math.sin(u + v + 0.5));
        const g2 = Math.floor(128 + 110 * Math.cos(u - v + 1.7));
        const b2 = Math.floor(140 + 110 * Math.sin(v * 2 + 0.5));
        line += `\x1b[38;2;${r1};${g1};${b1};48;2;${r2};${g2};${b2}m▀`;
      }
      out.push(line + '\x1b[0m' + (r < rows - 1 ? '\r\n' : ''));
    }
    out.push('\x1b[?2026l');
    write(out.join(''));
    fryTimer = requestAnimationFrame(step);
  };
  fryTimer = requestAnimationFrame(step);
}

async function runLine(src: string): Promise<void> {
  const cmd = src.trim();
  buf = '';
  write('\r\n');
  if (!cmd) {
    prompt();
    return;
  }
  write('\x1b]133;C\x07');
  let exit = 0;
  if (cmd === 'fry') {
    write('\x1b]133;D;0\x07');
    startFry();
    return;
  } else if (cmd === 'blocks') {
    for (const b of term.getBlocks()) {
      write(`\x1b[90m#${b.id}\x1b[0m [\x1b[32m${b.exitCode ?? '…'}\x1b[0m] ${b.command}\r\n`);
    }
  } else if (cmd === 'clear') {
    write('\x1b[2J\x1b[H');
  } else {
    const id = ++seq;
    exit = await new Promise<number>((resolve) => {
      pending = { id, resolve };
      worker.postMessage({ id, code: cmd });
    });
  }
  write(`\x1b]133;D;${exit}\x07`);
  prompt();
}

skin = wireLabSkins('horizon', (next) => {
  skin = next;
  term.setTheme(LAB_SKINS[next].theme);
});

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-font]')) {
  btn.addEventListener('click', () => {
    const k = btn.dataset.font as keyof typeof FONTS;
    for (const b of document.querySelectorAll('[data-font]')) b.classList.toggle('active', b === btn);
    term.setTheme({ fontFamily: FONTS[k], fontSize: k === 'serif' ? 16 : 14 });
    term.focus();
  });
}
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-cmd]')) {
  btn.addEventListener('click', () => {
    const cmd = btn.dataset.cmd ?? '';
    stopFry();
    write(cmd);
    void runLine(cmd);
    term.focus();
  });
}

spawnWorker();
write('\x1b[>1u');
write('\x1b[1mNo fake shell.\x1b[0m \x1b[90mType real JavaScript, switch fonts live (Mono / Sans / Serif), or type \x1b[36mfry\x1b[90m / \x1b[36mblocks\x1b[90m.\x1b[0m\r\n\r\n');
prompt();
term.focus();
