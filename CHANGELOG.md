# Changelog

All notable changes to cloudterm will be documented here.

## Unreleased

- **OSC 9999 inline COSM/2 cards:** `OSC 9999 ; <wire> BEL|ST` prints a compact card (`h`, `r`, `c`, `m`, `t`, `btn`, `tgl`, `win`) as ordinary terminal cells, so scrollback, selection, search, and serialize work unchanged. Parsing uses the canonical 2,471-byte COSM/2 parser and fails closed: wires that are malformed, over 2,048 bytes, or contain control characters are dropped. Buttons and toggles are display only. Ignored on the alternate screen.
- **Bundle size:** 25,706 bytes gzip, up from 23,893 on the previous commit. The size budget moves from 23,552 (already exceeded) to 26,112.
- **Demo:** "Demo OSC 9999" button (key `6`, `/?mode=cosm`) streams live `sundog`, `baro`, and `lobe` cards through the new `GET /api/cosm`. Switching chapters while paused now paints the full frame instead of its first row.

## 0.0.21

- **`cloudterm/webmcp` agent tools** (separate import, 3.2 KB gzip): registers WebMCP tools on `navigator.modelContext`. Read tools: `read_screen`, `search_scrollback`, `last_command`, `wait_for`, `diff`, `errors`, `links`. Input tools, on by default: `type`, `key`, `run`. Pass `confirm` to ask before each input, or `allowInput: false` for read only.
- **`term.input(data)`:** sends text or bytes through `onData`, the same path as keyboard input.
- **Many terminals:** scrollback grows as lines arrive instead of preallocating 10,000 slots, and the alt screen is allocated on first use. About 110 KB to 18 KB RSS per idle 80x24 terminal; create time 3-4x lower. Benches in `scripts/many.ts` (headless) and `scripts/many-dom.ts` (Chrome).
- Docs: search scope (Cmd+F vs `term.search()`), WebMCP tools, `term.input` in `/docs` and `llms.txt`.

## 0.0.20

- Fix `autoHeight` sizing: keep `maxRows` during grid compute and size from used lines.
- README: inline 35s reel, refreshed screenshots, current bundle size.

## 0.0.19

- **Pure-DOM rendering & virtual scroll optimizations:** replaced native `overflow-y: auto` + `.cloudterm-sizer` with virtual scrolling (`overflow: hidden; contain: strict`, translated `.cloudterm-lines` block-flow container, compatible `scrollTop`/`scrollHeight` descriptors, and draggable `.cloudterm-thumb` overlay scrollbar), eliminating Chrome's 2× per-frame layout churn on live paced streams (`paced-stream` 109.5 ms → 72–82 ms CPU).
- **Half-block truecolor strip renderer:** uniform `▀`/`▄` 24-bit rows render via CSS `linear-gradient` stops while preserving exact `innerText`, native selection, and zero `<canvas>`/`<svg>` elements (`6 fry` ~6,400 unique truecolor cells/frame: 35–38 fps → 60 fps, 3.4× lower Paint+Layout ms).
- **Parser & grid fixes:** unified CSI/SGR fast path with fused truecolor fg+bg pairs, 512-entry `plainPairAttr` cache, CR/LF fast paths, `Grid.compactAttrs()` deduplication + alt-screen resize scrollback fix.
- **Agent & shell protocols:** OSC 133 semantic command blocks (`getBlocks()`, `onBlock`, `data-block-*`), Kitty Keyboard Protocol (`CSI > / < / = / ? u`), inline/transcript mode (`interactive: false`, `autoHeight`, `snapshot()`, `waitFor()`, `waitForIdle()`).
- **Demos:** 6-mode `/tui` shader/3D studio (`1 fluid`, `2 sdf`, `3 bulb`, `4 maze`, `5 earth/cam`, `6 fry`) and `/repl` isolated Web Worker JS REPL with `Ctrl+C` worker interrupt, Kitty `Shift+Enter` multiline editing, Tab completion, and OSC 133 blocks.

## 0.0.18

- **Live skinning & proportional fonts:** extended `Theme` with `lineHeight`, `cursorStyle` (`'block' | 'bar' | 'underline'`), `selection`, `searchMatch`, `link`, and 16-color `palette`; added `Terminal.setTheme(partial)` with `--ct-*` CSS custom properties and DOM `Range` cursor/search alignment for proportional fonts (monospace stays on the `O(1)` fast path).
- **Renderer & state fixes:** preserved strictly ascending DOM order on recycled `.cloudterm-line` divs during scroll, guarded `fit()` scroll events to preserve bottom pinning across resizes, and cleared scrollback on `CSI 3 J` (`eraseInDisplay(3)`).
- **Pass 2 speed improvements:** fused mixed ASCII + BMP Unicode runs with a lazy `Int32Array` glyph cache, integer-keyed 256/truecolor SGR attribute caching, deferred `sizer`/`scrollTop` updates to eliminate double layout passes per frame, FIFO in-place line recycling, flat integer-indexed style tables, and `contain: strict` on line divs.
- **Demo & docs:** 4 live liquid skins (Horizon, Paper, Dusk, Phosphor), interactive Web Worker TUI (`tui`), dedicated `/docs` reference, and matte 3D DOM Cumulus brand mark.

## 0.0.17

- **VT conformance 12/18 → 18/18:** DA1/DA2/DA3, DSR (`CSI 5n` / `CSI 6n`), XTVERSION (`CSI > q`), OSC 10/11/12 color queries, DEC Special Graphics (`ESC ( 0` / `ESC ( B`), custom tab stops (`CSI g` TBC / `ESC H` HTS), real line reflow on resize, and synchronized output (`CSI ?2026h/l`).
- **General usability 5/10 → 10/10:** fix prediction ordering (predict before `onData` so local/fast echoes never double), add IME composition handling, and deduplicate `keydown`+`input`.
- **Interactive input-to-display latency:** microtask flush for small interactive writes, single-dirty-row fast path, and skipped unchanged style writes (DOM ready 9.0 ms → 0.8 ms; display commit 15.7 ms → 9.6–12.9 ms).
- **Throughput:** packed `writeChar`/`clearCell`/`eraseInLine`, cached `stringWidths`, 16-bit attribute table, inline `CSI H`/`CSI K` + 256/truecolor SGR parsing, minimal span styles, in-place line recycling, and bottom-pinned overscan.
- Live public demo deployed at `cloudterm.customer0.dev` with Agent Vision DOM inspector.

## 0.0.16

- Typed-array grid rows, fused parser ASCII scan into grid writes, and deferred recycled row clearing.

## 0.0.15

- Null-safe mount quick-start example and updated `llms.txt` summary.

## 0.0.14

- Self-contained README quick start, full API docs, and `llms.txt`.

## 0.0.13

- Mounting or focusing a terminal no longer scrolls the page to it (`focus({ preventScroll: true })`).
- DOM renderer writes each span's style in one attribute instead of up to seven property calls.

## 0.0.12

- Faster parser and grid: printable ASCII is written a row segment at a time, single-code SGR changes are cached, rows evicted from a full scrollback are reused, and mount skips a frame when fonts are loaded and the host has a size. Against 0.0.11 (bench-compare, 5 rounds): sgr-tokens -49%, scroll-flood -52%, full-redraw -66%.
- `bun run fuzz` compares parser and grid state with a reference tag on random input.

- Polished README for public sharing.
- Added project health files: CI, security policy, contributing guide, issue templates, PR template, and docs index.

## 0.0.3

- DOM renderer with line virtualization.
- ANSI / CSI / OSC parser.
- xterm-style keyboard input.
- Alternate-screen, application-cursor, and bracketed-paste mode support.
- Speculative local echo overlay.
