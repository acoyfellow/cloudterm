// Headless entry point. Grid + Parser wired together without DOM, renderer,
// input handling, ResizeObserver, fonts, rAF. Feed bytes in, inspect grid
// state directly. Intended for tests, diagnostics, server-side rendering.
//
// This is the single documented way to drive cloudterm outside a browser. If
// you find yourself importing grid.ts or parser.ts from a non-browser
// consumer, reach for createHeadless() instead.
//
// The sink mirrors the one in src/index.ts. Keep in sync if you add parser
// callbacks.

import { AnsiParser, defaultAttr, type CellAttr, type ParserSink } from './parser.js';
import { Grid, type CommandBlock } from './grid.js';
import { writeCosm } from './cosm.js';
import { searchGrid, type SearchMatch, type SearchOptions } from './search.js';

export { Grid } from './grid.js';
export { AnsiParser, defaultAttr } from './parser.js';
export type { CellAttr, ParserSink } from './parser.js';
export type { Cell, CommandBlock, GridSnapshot } from './grid.js';

export interface HeadlessSnapshot {
  text: string;
  cols: number;
  rows: number;
  cursor: { row: number; col: number; visible: boolean };
  altScreen: boolean;
  kittyKeyboardFlags: number;
  blocks: CommandBlock[];
}

export interface Headless {
  grid: Grid;
  parser: AnsiParser;
  /** Current SGR attr tracked by the sink. Useful for tests that want to
   *  assert color/bold state without reaching into parser internals. */
  getAttr(): CellAttr;
  /** Feed raw bytes (as emitted by a PTY). UTF-8 partials are buffered. */
  feed(bytes: Uint8Array): void;
  /** Feed a JS string. Convenience for tests that synthesize escape sequences. */
  feedString(text: string): void;
  /** Resize both dimensions. */
  resize(cols: number, rows: number): void;
  search(query: string, opts?: SearchOptions): SearchMatch[];
  serialize(): string;
  restore(data: string): void;
  getBlocks(): CommandBlock[];
  snapshot(): HeadlessSnapshot;
  titles: string[];
  cwds: string[];
  bells: number;
}

export interface CreateHeadlessOptions {
  maxScrollback?: number;
  reply?: (text: string) => void;
  onBlock?: (block: CommandBlock) => void;
  themeFg?: string;
  themeBg?: string;
  themeCursor?: string;
  version?: string;
}

export function createHeadless(
  cols: number,
  rows: number,
  opts: CreateHeadlessOptions = {},
): Headless {
  const grid = new Grid(cols, rows, opts.maxScrollback ?? 10_000);
  let currentAttr: CellAttr = defaultAttr();
  const titles: string[] = [];
  const cwds: string[] = [];
  let bells = 0;
  let lastPrinted = ' ';

  const replyFn = opts.reply;
  const themeFg = opts.themeFg ?? '#e6e8eb';
  const themeBg = opts.themeBg ?? '#0b0c10';
  const themeCursor = opts.themeCursor ?? '#7cc4ff';
  const version = opts.version ?? 'test';
  const hexToXtermRgb = (hex: string): string => {
    let h = hex.trim();
    if (h.startsWith('#')) h = h.slice(1);
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6) return 'rgb:0000/0000/0000';
    const r = h.slice(0, 2);
    const g = h.slice(2, 4);
    const b = h.slice(4, 6);
    return `rgb:${r}${r}/${g}${g}/${b}${b}`;
  };

  const sink: ParserSink = {
    print(ch) {
      lastPrinted = ch;
      grid.writeChar(ch, currentAttr);
    },
    printRun(text) {
      lastPrinted = text[text.length - 1]!;
      grid.writeAscii(text, currentAttr);
    },
    printRunRange(text, start, end) {
      lastPrinted = text[end - 1]!;
      grid.writeAscii(text, currentAttr, start, end);
    },
    printAscii(text, index, attr) {
      const next = grid.writeAsciiFused(text, index, attr);
      if (next > index) lastPrinted = text[next - 1]!;
      return next;
    },
    lineFeed() {
      grid.lineFeed();
    },
    carriageReturn() {
      grid.carriageReturn();
    },
    backspace() {
      grid.backspace();
    },
    tab() {
      grid.tab();
    },
    bell() {
      bells += 1;
    },
    cursorUp(n) {
      grid.cursorUp(n);
    },
    cursorDown(n) {
      grid.cursorDown(n);
    },
    cursorForward(n) {
      grid.cursorForward(n);
    },
    cursorBack(n) {
      grid.cursorBack(n);
    },
    cursorNextLine(n) {
      grid.cursorDown(n);
      grid.carriageReturn();
    },
    cursorPrevLine(n) {
      grid.cursorUp(n);
      grid.carriageReturn();
    },
    cursorColumn(col) {
      grid.setCursor(grid.cursorRow, col - 1);
    },
    cursorPosition(row, col) {
      grid.setCursor(row - 1, col - 1);
    },
    eraseInDisplay(mode) {
      grid.eraseInDisplay(mode);
    },
    eraseInLine(mode) {
      grid.eraseInLine(mode);
    },
    scrollUp(n) {
      grid.scrollUp(n);
    },
    scrollDown(n) {
      grid.scrollDown(n);
    },
    setScrollRegion(top, bottom) {
      grid.setScrollRegion(top - 1, bottom === 0 ? grid.rows - 1 : bottom - 1);
    },
    cursorRow(row) {
      grid.cursorRowAbsolute(row - 1);
    },
    insertLines(n) {
      grid.insertLines(n);
    },
    deleteLines(n) {
      grid.deleteLines(n);
    },
    insertChars(n) {
      grid.insertChars(n);
    },
    deleteChars(n) {
      grid.deleteChars(n);
    },
    eraseChars(n) {
      grid.eraseChars(n);
    },
    reverseIndex() {
      grid.reverseIndex();
    },
    repeatLast(n) {
      for (let i = 0; i < Math.min(n, grid.cols * grid.rows); i++) grid.writeChar(lastPrinted, currentAttr);
    },
    saveCursor() {
      grid.saveCursor();
    },
    restoreCursor() {
      grid.restoreCursor();
    },
    setAttr(a) {
      currentAttr = a;
    },
    title(t) {
      titles.push(t);
    },
    setAltScreen(enabled, o) {
      if (!o.swap) {
        if (enabled && o.save) grid.saveCursorAlt();
        if (!enabled && o.restore) grid.restoreCursorAlt();
        return;
      }
      if (enabled) {
        grid.enterAltScreen(o.save, o.clear);
      } else {
        grid.exitAltScreen(o.clear, o.restore);
      }
    },
    setApplicationCursorMode(enabled) {
      grid.setApplicationCursorMode(enabled);
    },
    setCursorVisible(enabled) {
      grid.setCursorVisible(enabled);
    },
    setAutoWrap(enabled) {
      grid.setAutoWrap(enabled);
    },
    setBracketedPaste(enabled) {
      grid.setBracketedPaste(enabled);
    },
    setMouseTracking(mode) {
      grid.setMouseTracking(mode);
    },
    setMouseSgr(enabled) {
      grid.setMouseSgr(enabled);
    },
    setCurrentDirectory(uri) {
      cwds.push(uri);
    },
    cosm(wire) {
      writeCosm(grid, wire);
    },
    setTabStop() {
      grid.setTabStop();
    },
    clearTabStop(mode) {
      grid.clearTabStop(mode);
    },
    primaryDeviceAttributes() {
      replyFn?.('\x1b[?1;2c');
    },
    secondaryDeviceAttributes() {
      replyFn?.('\x1b[>100;0;0c');
    },
    tertiaryDeviceAttributes() {
      replyFn?.('\x1bP!|00000000\x1b\\');
    },
    deviceStatusReport(mode) {
      if (mode === 5) {
        replyFn?.('\x1b[0n');
      } else if (mode === 6) {
        replyFn?.(`\x1b[${grid.cursorRow + 1};${grid.cursorCol + 1}R`);
      }
    },
    xtVersion() {
      replyFn?.(`\x1bP>|cloudterm ${version}\x1b\\`);
    },
    colorQuery(which) {
      const hex = which === 'fg' ? themeFg : which === 'bg' ? themeBg : themeCursor;
      const ps = which === 'fg' ? '10' : which === 'bg' ? '11' : '12';
      replyFn?.(`\x1b]${ps};${hexToXtermRgb(hex)}\x1b\\`);
    },
    shellIntegration(mark, exitCode) {
      const block = grid.markShellIntegration(mark, exitCode);
      if (block) opts.onBlock?.(block);
    },
    kittyKeyboardPush(flags) {
      grid.pushKittyKeyboard(flags);
    },
    kittyKeyboardPop(count) {
      grid.popKittyKeyboard(count);
    },
    kittyKeyboardSet(flags, mode) {
      grid.setKittyKeyboard(flags, mode);
    },
    kittyKeyboardQuery() {
      replyFn?.(`\x1b[?${grid.kittyKeyboardFlags}u`);
    },
  };

  const parser = new AnsiParser(sink);

  return {
    grid,
    parser,
    getAttr() {
      return { ...currentAttr };
    },
    feed(bytes) {
      parser.writeBytes(bytes);
    },
    feedString(text) {
      parser.writeString(text);
    },
    resize(c, r) {
      grid.resize(c, r);
    },
    search(query, options) {
      return searchGrid(grid, query, options);
    },
    serialize() {
      return grid.serialize();
    },
    restore(data) {
      grid.restore(data);
    },
    getBlocks() {
      return grid.getBlocks();
    },
    snapshot() {
      const base = grid.trimmed + grid.scrollback.length;
      const lines: string[] = [];
      for (let r = 0; r < grid.rows; r++) lines.push(grid.lineText(base + r));
      while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      return {
        text: lines.join('\n'),
        cols: grid.cols,
        rows: grid.rows,
        cursor: { row: grid.cursorRow, col: grid.cursorCol, visible: grid.cursorVisible },
        altScreen: grid.inAltScreen,
        kittyKeyboardFlags: grid.kittyKeyboardFlags,
        blocks: grid.getBlocks(),
      };
    },
    titles,
    cwds,
    get bells() {
      return bells;
    },
  };
}
