import { mount } from '../../src/index.js';
import { LAB_SKINS, wireLabSkins, type SkinId } from './shared.ts';

const enc = new TextEncoder();
const dec = new TextDecoder();
let skin: SkinId = 'paper';

const ribbonEl = document.getElementById('term-ribbon') as HTMLElement;
const replEl = document.getElementById('term-repl') as HTMLElement;
const agentEl = document.getElementById('term-agent') as HTMLElement;
const snapEl = document.getElementById('snap-json') as HTMLElement;
const runDeployBtn = document.getElementById('run-deploy') as HTMLButtonElement;

const ribbon = await mount(ribbonEl, {
  interactive: false,
  autoHeight: { minRows: 6, maxRows: 6 },
  theme: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, lineHeight: 1.35, ...LAB_SKINS[skin].theme },
});

let buf = '';
const repl = await mount(replEl, {
  autoHeight: { minRows: 3, maxRows: 12 },
  theme: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 13.5, lineHeight: 1.55, cursorStyle: 'bar', ...LAB_SKINS[skin].theme },
  onData(bytes) {
    const s = dec.decode(bytes, { stream: true });
    for (const ch of s) {
      if (ch === '\r') {
        const expr = buf.trim();
        buf = '';
        repl.write(enc.encode('\r\n\x1b]133;C\x07'));
        let exit = 0;
        if (expr) {
          try {
            const val = new Function(`return (${expr})`)();
            repl.write(enc.encode(`\x1b[32m${JSON.stringify(val)}\x1b[0m\r\n`));
          } catch (e) {
            exit = 1;
            repl.write(enc.encode(`\x1b[31m${String(e)}\x1b[0m\r\n`));
          }
        }
        repl.write(enc.encode(`\x1b]133;D;${exit}\x07\x1b]133;A\x07\x1b[33m›\x1b[0m \x1b]133;B\x07`));
      } else if (ch === '\x7f' || ch === '\b') {
        if (buf.length > 0) {
          buf = buf.slice(0, -1);
          repl.write(enc.encode('\b \b'));
        }
      } else if (ch >= ' ') {
        buf += ch;
        repl.write(enc.encode(ch));
      }
    }
  },
});

const agent = await mount(agentEl, {
  interactive: false,
  autoHeight: { minRows: 4, maxRows: 10 },
  theme: { fontFamily: "'IBM Plex Mono', monospace", fontSize: 12.5, lineHeight: 1.5, ...LAB_SKINS[skin].theme },
  onBlock() {
    updateSnap();
  },
});

function updateSnap(): void {
  const s = agent.snapshot();
  snapEl.textContent = JSON.stringify({
    cols: s.cols,
    rows: s.rows,
    blocks: s.blocks.map((b) => ({ id: b.id, command: b.command, exitCode: b.exitCode, lines: b.output.split('\n').filter(Boolean).length })),
  }, null, 2);
}

skin = wireLabSkins('paper', (next) => {
  skin = next;
  ribbon.setTheme(LAB_SKINS[next].theme);
  repl.setTheme(LAB_SKINS[next].theme);
  agent.setTheme(LAB_SKINS[next].theme);
  renderRibbon(ribbonPhase);
});

repl.write(enc.encode('\x1b]133;A\x07\x1b[33m›\x1b[0m \x1b]133;B\x07[1, 2, 3, 4].map(n => n * n)\r\n\x1b]133;C\x07\x1b[32m[1,4,9,16]\x1b[0m\r\n\x1b]133;D;0\x07\x1b]133;A\x07\x1b[33m›\x1b[0m \x1b]133;B\x07'));

async function streamDeploy(): Promise<void> {
  agent.write(enc.encode('\x1b[2J\x1b[H\x1b]133;A\x07$ \x1b]133;B\x07wrangler deploy\r\n\x1b]133;C\x07'));
  updateSnap();
  const lines = [
    '\x1b[90mbuilding bundle (23.4 KB gzip, 0 WASM)...\x1b[0m',
    '\x1b[36muploaded 5 assets in 0.8s\x1b[0m',
    '\x1b[32m✓ live at cloudterm.customer0.dev\x1b[0m',
  ];
  for (const l of lines) {
    await new Promise((r) => setTimeout(r, 260));
    agent.write(enc.encode(l + '\r\n'));
    updateSnap();
  }
  agent.write(enc.encode('\x1b]133;D;0\x07'));
  updateSnap();
}

runDeployBtn.addEventListener('click', () => void streamDeploy());
void streamDeploy();

function renderRibbon(phase: number): void {
  const cols = Math.max(40, ribbon.cols);
  const rows = 6;
  const dark = LAB_SKINS[skin].dark;
  const out: string[] = ['\x1b[?2026h\x1b[H'];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const x = c / cols;
      const y = r / rows;
      const w = Math.sin(x * 5 + phase) * 0.5 + Math.cos(y * 3 - phase * 0.7) * 0.5;
      const base = dark ? 42 : 168;
      const amp = dark ? 68 : 54;
      const r1 = Math.max(0, Math.min(255, Math.floor(base + amp * Math.sin(w + 0.6))));
      const g1 = Math.max(0, Math.min(255, Math.floor(base + amp * Math.sin(w + 1.8))));
      const b1 = Math.max(0, Math.min(255, Math.floor(base + amp * Math.cos(w - 0.5))));
      const r2 = Math.max(0, Math.min(255, Math.floor(base + amp * Math.sin(w + 1.0))));
      const g2 = Math.max(0, Math.min(255, Math.floor(base + amp * Math.sin(w + 2.2))));
      const b2 = Math.max(0, Math.min(255, Math.floor(base + amp * Math.cos(w - 0.1))));
      line += `\x1b[38;2;${r1};${g1};${b1};48;2;${r2};${g2};${b2}m▀`;
    }
    out.push(line + '\x1b[0m' + (r < rows - 1 ? '\r\n' : ''));
  }
  out.push('\x1b[?2026l');
  ribbon.write(enc.encode(out.join('')));
}
let ribbonPhase = 0;
renderRibbon(ribbonPhase);
ribbonEl.addEventListener('pointermove', (e) => {
  ribbonPhase = (e.clientX / Math.max(1, window.innerWidth)) * 4.5;
  renderRibbon(ribbonPhase);
});
