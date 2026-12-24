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
| Bundle | 82,294 bytes raw, 25,706 bytes gzip (`dist/index.js`) |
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
  input(data: string | Uint8Array): void;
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
- `OSC 9999 ; <wire> BEL` (or `ST`) prints an inline [COSM/2](https://cosmic.customer0.dev/) card. See [Inline cards](#inline-cards).
- `interactive: false` mounts a read-only terminal without a hidden textarea or cursor; `autoHeight` dynamically sizes the host height to content (`AutoHeightOptions.minRows`, `maxRows`).
- `Terminal.getBlocks()`, `snapshot()`, `waitFor(pattern, opts)`, and `waitForIdle(idleMs, timeoutMs)` expose structured state and synchronization for agents and tests.
- `Terminal.write`, `fit`, `focus`, `destroy`, `search`, `findNext`, `findPrevious`, `clearSearch`, `input`, `serialize`, `restore`, `cols`, and `rows` control rendering, search, and state persistence.
- `mount` waits for the host to be measurable and returns a terminal.

## Inline cards

A program can print a small status card with one escape sequence:

```sh
printf '\033]9999;c[h Build;r[m Tests "318 pass";m Time 4.2s];tgl #w Watch on]\007'
```

```text
▌ Build
▌ Tests 318 pass   Time 4.2s
▌ ● Watch on
```

- The card is ordinary terminal text: it scrolls, selects, searches, and serializes like any other output. It creates no extra DOM layer and paints nothing while idle.
- It starts on its own line and pushes existing rows down instead of overwriting them.
- Buttons and toggles are display only. Clicking them does nothing.
- A wire that is over 2,048 bytes, malformed, or contains control characters is dropped whole. Invisible and bidi-override characters are removed from labels.
- Cards are ignored while a full-screen program owns the screen (alternate screen or a partial scroll region) and in terminals narrower than 8 columns.

## Search and agents

Browser Cmd+F only finds rows that are in the DOM: the visible screen plus one screen of overscan, because rows are virtualized. `term.search(query)` searches all retained scrollback (`maxScrollback`, default 10,000 lines); `findNext` and `findPrevious` scroll to and highlight each match.

`cloudterm/webmcp` registers tools with [WebMCP](https://github.com/webmachinelearning/webmcp) (`navigator.modelContext`) so an in-browser agent can read and drive the terminal as text, without screenshots:

```ts
import { exposeWebMcp } from 'cloudterm/webmcp';

const term = await mount(el, { onData: (bytes) => socket.send(bytes) });
const exposed = exposeWebMcp(term, {
  confirm: (text) => window.confirm(`Agent wants to type: ${text}`),
});
exposed.dispose();
```

| Tool | Returns |
|---|---|
| `terminal_read_screen` | Visible screen text, size, alt-screen flag |
| `terminal_search_scrollback` | Matches across all scrollback, with line text |
| `terminal_last_command` | Last command, output, exit code, state (needs OSC 133 prompt marks) |
| `terminal_wait_for` | Waits for a pattern, or for output to go idle; reports `timedOut` |
| `terminal_diff` | Only the screen rows that changed since the agent last looked |
| `terminal_errors` | Red text, error words, stack frames, and commands that exited non-zero |
| `terminal_links` | OSC 8 hyperlinks, URLs, and file paths with `:line:col` |
| `terminal_type` | Types text, like a paste |
| `terminal_key` | Presses one key: `enter`, `tab`, arrows, `escape`, `ctrl-c`, and others |
| `terminal_run` | Types a command, presses Enter, waits, and returns output and exit code |

The input tools (`type`, `key`, `run`) are on by default and send bytes through `term.input()`, the same path as keyboard input to `onData`. Pass `confirm` to ask the person before each one; return `false` and nothing is sent. Pass `allowInput: false` to register only the read tools. `run` uses OSC 133 marks for output and exit code when the shell emits them; otherwise it waits for idle output and returns the screen with `exitCode: null`. If the browser has no `navigator.modelContext`, nothing is registered and `exposed.tools` still returns the tool objects, so you can pass them to your own MCP server.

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
