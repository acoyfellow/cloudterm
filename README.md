# cloudterm

Tiny DOM-rendered terminal emulator for the web.

[![CI](https://github.com/acoyfellow/cloudterm/actions/workflows/ci.yml/badge.svg)](https://github.com/acoyfellow/cloudterm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Live demo: [cloudterm.customer0.dev](https://cloudterm.customer0.dev/) · Benchmarks & VT conformance: [termlab.coey.dev](https://termlab.coey.dev/)

<video src="https://cloudterm.customer0.dev/reel.mp4" poster="docs/screenshots/reel-poster.jpg" controls muted playsinline width="100%"></video>

The 35-second reel above is one cloudterm terminal ([mp4](https://cloudterm.customer0.dev/reel.mp4)). Each frame is 236×130 truecolor half-block cells written as VT escapes, with 0 `<canvas>`. The numbers come from the [termlab](https://termlab.coey.dev/) result files (Apple M4 Pro, Chrome 159, 3 rounds). The source is in [`video/`](video/): `reel.ts` draws the frames, `audio.ts` builds the soundtrack from the same cue file, and `capture.ts` writes the mp4.

![cloudterm homepage: Horizon skin, TUI act, live DOM inspector open](docs/screenshots/horizon.png)

Pure DOM means the terminal does not have to look like a black `<canvas>` box. Swap typography (monospace or proportional), cursor shape (`block` / `bar` / `underline`), 16-color ANSI palettes, and glass or paper surfaces live with `term.setTheme()`:

![cloudterm live skins: Horizon, Paper, Dusk, and Phosphor](docs/screenshots/skins-quad.png)

## Quick start

Install the package:

```sh
npm i cloudterm
# bun add cloudterm
# pnpm add cloudterm
```

Create a host with an explicit size in `index.html`:

```html
<div id="terminal" style="width: 800px; height: 400px"></div>
<script type="module" src="/main.js"></script>
```

Then put this in `main.js`:

```js
import { mount } from 'cloudterm';
import 'cloudterm/style.css';

const decoder = new TextDecoder();
const el = document.getElementById('terminal');
if (!el) throw new Error('missing #terminal element');

const term = await mount(el, {
  onData(bytes) {
    const text = decoder.decode(bytes);
    console.log('send input to your server:', text);
  },
});

term.write('cloudterm is ready\r\n');
term.focus();
```

The CSS import and a measurable host element are required. `onData` receives a `Uint8Array`; decode it before sending text to a transport. This is everything needed for an embed; full types are below.

## Why

cloudterm renders selectable terminal text in the DOM and leaves the transport to your application. It has one runtime dependency and no framework wrapper.

## Properties

| | |
|---|---|
| Renderer | DOM text with virtualized visible lines |
| Dependencies | 1 (`@chenglou/pretext`) |
| Bundle | 77,200 bytes raw, 23,481 bytes gzip (`dist/index.js`) |
| Agent readability | 11/11 `innerText`, 10/11 a11y, 8/8 input (226 tokens) |
| VT conformance | 18/18 automated checks |
| General usability | 10/10 interactive typing, IME, paste, selection & scrollback checks |
| License | MIT |

## How it works

Call `write` with server output. cloudterm parses terminal escapes and paints the visible grid in the host element. Keyboard and paste input arrive at `onData` as bytes for your transport to send; call `focus` after mounting when the terminal should accept input.

## API

```ts
interface Theme {
  background: string;
  foreground: string;
  cursor: string;
  fontFamily: string;
  fontSize: number;
  lineHeight?: number;
  cursorStyle?: 'block' | 'bar' | 'underline';
  selection?: string;
  searchMatch?: string;
  link?: string;
  palette?: readonly string[];
}
interface SearchOptions {
  caseSensitive?: boolean;
  regex?: boolean;
}
interface SearchMatch {
  line: number;
  col: number;
  length: number;
}
interface AutoHeightOptions {
  minRows?: number;
  maxRows?: number;
}
interface CommandBlock {
  id: number;
  promptLine: number;
  commandLine: number;
  outputLine: number | null;
  endLine: number | null;
  command: string;
  output: string;
  exitCode: number | null;
  state: 'prompt' | 'running' | 'done';
}
interface TerminalSnapshot {
  text: string;
  cols: number;
  rows: number;
  cursor: { row: number; col: number; visible: boolean };
  altScreen: boolean;
  kittyKeyboardFlags: number;
  blocks: CommandBlock[];
}
interface WaitForOptions {
  timeoutMs?: number;
}
interface MountOptions {
  onData?: (data: Uint8Array) => void;
  onResize?: (cols: number, rows: number) => void;
  onTitle?: (title: string) => void;
  onCwd?: (uri: string) => void;
  onClipboard?: (text: string, selection: string) => void;
  onBlock?: (block: CommandBlock) => void;
  theme?: Partial<Theme>;
  maxScrollback?: number;
  predictionMode?: 'off' | 'auto';
  interactive?: boolean;
  autoHeight?: boolean | AutoHeightOptions;
}
interface Terminal {
  write(data: string | Uint8Array): void;
  fit(): void;
  focus(): void;
  setTheme(theme: Partial<Theme>): void;
  destroy(): void;
  search(query: string, opts?: SearchOptions): SearchMatch[];
  findNext(query: string, opts?: SearchOptions): SearchMatch | null;
  findPrevious(query: string, opts?: SearchOptions): SearchMatch | null;
  clearSearch(): void;
  serialize(): string;
  restore(data: string): void;
  getBlocks(): CommandBlock[];
  snapshot(): TerminalSnapshot;
  waitFor(pattern: string | RegExp, opts?: WaitForOptions): Promise<string>;
  waitForIdle(idleMs?: number, timeoutMs?: number): Promise<string>;
  readonly cols: number;
  readonly rows: number;
}
declare function mount(el: HTMLElement, opts?: MountOptions): Promise<Terminal>;
export {
  type AutoHeightOptions,
  type CommandBlock,
  type MountOptions,
  type SearchMatch,
  type SearchOptions,
  type Terminal,
  type TerminalSnapshot,
  type Theme,
  type WaitForOptions,
  mount,
};
```

- `Theme.background`, `foreground`, `cursor`, `fontFamily`, `fontSize`, `lineHeight`, `cursorStyle`, `selection`, `searchMatch`, `link`, and `palette` (16 ANSI colors) style the terminal without CSS overrides; `Terminal.setTheme` updates them live without remounting or losing scrollback.
- `SearchOptions.caseSensitive` matches letter case; `regex` treats the query as a regular expression.
- `SearchMatch.line`, `col`, and `length` locate one search result.
- `CommandBlock` tracks OSC 133 (`A`/`B`/`C`/`D;exit`) prompt, command, output, and exit code; `.cloudterm-line` rows carry `data-block-id`, `data-block-role`, and `data-exit-code` attributes.
- `MountOptions.onData` receives terminal input bytes (including Kitty keyboard protocol `CSI u` sequences when enabled via `CSI > 1 u`); omit for read-only transcripts.
- `onResize`, `onTitle`, `onCwd`, `onClipboard`, and `onBlock` report size, OSC 0/2 title, OSC 7 cwd, OSC 52 clipboard, and OSC 133 command blocks.
- `interactive: false` mounts a read-only terminal without a hidden textarea or cursor; `autoHeight` dynamically sizes the host height to content (`AutoHeightOptions.minRows`, `maxRows`).
- `Terminal.getBlocks()`, `snapshot()`, `waitFor(pattern, opts)`, and `waitForIdle(idleMs, timeoutMs)` expose structured state and synchronization for agents and tests.
- `Terminal.write`, `fit`, `focus`, `destroy`, `search`, `findNext`, `findPrevious`, `clearSearch`, `serialize`, `restore`, `cols`, and `rows` control rendering, search, and state persistence.
- `mount` waits for the host to be measurable and returns a terminal.

## Search, time travel, and agents

Browser Cmd+F only finds rows that are in the DOM: the visible screen plus one screen of overscan, because rows are virtualized. `term.search(query)` searches all retained scrollback (`maxScrollback`, default 10,000 lines); `findNext` and `findPrevious` scroll to and highlight each match.

Scrollback does not keep full-screen apps (`htop`, `vim`, any alt-screen UI). `cloudterm/timetravel` records every write with a timestamp and keeps a serialized keyframe every 64 KB, so any past screen can be rebuilt:

```ts
import { createRecorder } from 'cloudterm/timetravel';

const rec = createRecorder({ cols: term.cols, rows: term.rows, maxBytes: 8 << 20 });
socket.onmessage = (e) => {
  term.write(e.data);
  rec.write(e.data);
};

rec.searchHistory('ERROR');
rec.frameAt(12_400).text;
rec.exportCast();
```

`searchHistory` returns `{ t, index, line, col, length, text }` for every screen row that changed to contain the query. `exportCast` writes asciicast v2. Recording keeps everything that was printed, including text later cleared from the screen, so it is off unless you create a recorder. In the tests, a jump into 10,000 recorded writes (759 KB) takes 17.8 ms on an Apple M4 Pro. The module is a separate entry point (13 KB gzip, it includes its own headless parser) and does not change the core bundle.

`cloudterm/webmcp` registers read-only tools with [WebMCP](https://github.com/webmachinelearning/webmcp) (`navigator.modelContext`) so an in-browser agent can read the terminal without screenshots:

```ts
import { exposeWebMcp } from 'cloudterm/webmcp';

const exposed = exposeWebMcp(term, { recorder: rec });
exposed.registered;
exposed.dispose();
```

| Tool | Returns |
|---|---|
| `terminal_read_screen` | Visible screen text, size, alt-screen flag |
| `terminal_search_scrollback` | Matches across all scrollback, with line text |
| `terminal_search_history` | Matches across every recorded screen, with time (needs `recorder`) |
| `terminal_screen_at` | The screen at a past time (needs `recorder`) |

The tools cannot type into the terminal. If the browser has no `navigator.modelContext`, nothing is registered and `exposed.tools` still returns the tool objects, so you can pass them to your own MCP server.

## Theme via CSS variables

```css
.cloudterm {
  --ct-bg: #111;
  --ct-fg: #eee;
  --ct-cursor: #4ade80;
  --ct-font: 'JetBrains Mono', monospace;
  --ct-font-size: 14px;
}
```

## Not included

- A shell, PTY, or WebSocket transport
- Framework wrappers or addons
- Canvas or WebGL rendering

## Development

```sh
bun install
bun run build
bun run size
bun run check:readme
bun test
```

## License

MIT. See `LICENSE` for xterm.js attribution on the ported keyboard module.
