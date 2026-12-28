// Cell grid + scrollback buffer.
//
// Two regions:
//   scrollback: rows that have scrolled off the top, read-only history.
//   screen:    rows[0..rows-1] that represent the active grid.
//
// Cursor lives inside the screen region. Writes mutate screen rows.
// When LF at the bottom, the top screen row is pushed into scrollback.
//
// Dirty tracking:
//   dirty:      boolean, true if any mutation happened since last consume.
//   dirtyAll:   boolean, true if everything visible must be repainted
//               (resize, alt-screen swap). Overrides dirtyLines.
//   dirtyLines: Set<number> of absolute line indexes that changed since
//               last consume. Absolute index = scrollback.length + screenRow
//               at the time the mutation happened, which stays stable across
//               subsequent scrollback pushes.
//
// The renderer calls consumeDirty() once per paint, which returns and clears
// both dirtyAll and dirtyLines. Cursor moves between lines dirty both old
// and new line; moves within a line dirty just that line. The renderer
// draws the cursor as a surface-level element so same-line moves are cheap
// even though the line is still marked dirty.

import type { CellAttr } from './parser.js';
import { DEFAULT_ATTR } from './parser.js';
import { wcwidth } from './wcwidth.js';

export interface CommandBlock {
  id: number;
  promptLine: number;
  commandLine: number;
  outputLine: number;
  endLine: number;
  command: string;
  output: string;
  exitCode: number | null;
  state: 'prompt' | 'running' | 'done';
}

interface InternalBlock {
  id: number;
  promptLine: number;
  commandLine: number;
  commandCol: number;
  outputLine: number;
  endLine: number;
  command: string;
  exitCode: number | null;
  state: 'prompt' | 'running' | 'done';
}

export interface Cell {
  ch: string; // single grapheme or empty
  attr: CellAttr;
}

const BLANK = Object.freeze({ ch: ' ', attr: DEFAULT_ATTR });
const cellCache = new WeakMap<CellAttr, Cell[]>();

function internCell(ch: string, attr: CellAttr): Cell {
  const code = ch.length === 1 ? ch.charCodeAt(0) : 128;
  return code < 128 ? (asciiCells(attr)[code] ??= Object.freeze({ ch, attr })) : { ch, attr };
}

let lastAttr: CellAttr | null = null;
let lastCells: Cell[] = [];

function asciiCells(attr: CellAttr): Cell[] {
  if (attr === lastAttr) return lastCells;
  let cells = cellCache.get(attr);
  if (!cells) {
    cells = [];
    cellCache.set(attr, cells);
  }
  lastAttr = attr;
  lastCells = cells;
  return cells;
}

export function blankCell(): Cell {
  return BLANK;
}

const CHAR_BITS = 16;
const CHAR_MASK = (1 << CHAR_BITS) - 1;
const CONTINUATION = 0;

export class Row {
  codes: Uint32Array;
  needsClear = false;
  clearStart = 0;
  wrapped = false;
  constructor(cols: number) { this.codes = new Uint32Array(cols); this.codes.fill(32); }
}

export function makeRow(cols: number): Row {
  return new Row(cols);
}

export interface GridSnapshot {
  scrollbackLen: number;
  screen: Cell[][];
  cursorRow: number;
  cursorCol: number;
  cursorVisible: boolean;
}

export interface DirtyState {
  dirtyAll: boolean;
  dirtyLines: Set<number>;
}

export interface RenderLine {
  codes: Uint32Array;
  needsClear: boolean;
  clearStart: number;
  attrs: readonly CellAttr[];
  strings: readonly string[];
  stringWidths: readonly number[];
}

interface SerializedSnapshot {
  v: 1;
  cols: number;
  rows: number;
  cursor: [number, number];
  modes: { applicationCursor: boolean; bracketedPaste: boolean; autowrap: boolean; mouseTracking: 0 | 9 | 1000 | 1002 | 1003; mouseSgr: boolean };
  scrollback: number[];
  screen: number[];
  lines: SerializedLine[];
  attrs: CellAttr[];
  trimmed: number;
  alt?: boolean;
}

type SerializedLine = Array<[string, number]>;

export class RingBuffer<T> {
  private values: (T | undefined)[] = [];
  private start = 0;
  length = 0;

  constructor(private readonly capacity: number) {}

  evicted: T | undefined;

  push(value: T): boolean {
    this.evicted = undefined;
    if (this.capacity === 0) return false;
    const full = this.length === this.capacity;
    if (!full && this.start === 0) {
      this.values[this.length] = value;
      this.length += 1;
      return false;
    }
    const index = (this.start + this.length) % this.capacity;
    if (full) this.evicted = this.values[index];
    this.values[index] = value;
    if (full) this.start = (this.start + 1) % this.capacity;
    else this.length += 1;
    return full;
  }

  get(index: number): T | undefined {
    if (index < 0 || index >= this.length) return undefined;
    return this.values[(this.start + index) % this.capacity];
  }

  clear(): void {
    this.values = [];
    this.start = 0;
    this.length = 0;
  }
}

export class Grid {
  cols: number;
  rows: number;
  maxScrollback: number;

  private rowsData: Row[] = [];
  scrollback: RingBuffer<Row>;
  trimmed = 0;

  cursorRow = 0;
  cursorCol = 0;
  cursorVisible = true;
  autoWrapMode = true;
  private pendingWrap = false;

  private savedRow = 0;
  private savedCol = 0;

  scrollTop = 0;
  scrollBottom = 0;

  // Alternate screen buffer state. When inAltScreen is true, `screen` points
  // at the alt buffer and `scrollback` is an empty array. The main-screen
  // buffer + real scrollback are stashed in the `main*` fields until exit.
  inAltScreen = false;
  private altScreen: Row[] = [];
  private mainScreen: Row[] = [];
  private mainScrollback: RingBuffer<Row> | null = null;
  private mainTrimmed = 0;
  private altReturnRow = 0;
  private altReturnCol = 0;

  // DECCKM (CSI ?1 h/l). Purely input-side: when true, InputHandler emits
  // `ESC O A/B/C/D` for plain arrow keys instead of `CSI A/B/C/D`. Independent
  // of alt-screen state (1049 does not reset this).
  applicationCursorMode = false;

  // Bracketed paste (CSI ?2004 h/l). Purely input-side: when true, pasted
  // text from the clipboard is wrapped with ESC [ 200 ~ and ESC [ 201 ~ so
  // the shell can distinguish it from keystrokes. No rendering effect.
  bracketedPasteMode = false;
  mouseTracking: 0 | 9 | 1000 | 1002 | 1003 = 0;
  mouseSgr = false;

  private mainKittyStack: number[] = [];
  private altKittyStack: number[] = [];
  private blocks: InternalBlock[] = [];
  private nextBlockId = 1;

  dirty = true;
  dirtyAll = true;
  private dirtyRows: Uint32Array;
  private tabStops: Uint8Array;
  private tick = 1;
  private skip = false;

  constructor(cols: number, rows: number, maxScrollback = 10_000) {
    this.cols = Math.max(1, cols);
    this.rows = Math.max(1, rows);
    this.maxScrollback = Math.max(0, maxScrollback);
    this.scrollback = new RingBuffer<Row>(this.maxScrollback);
    this.rowsData = Array.from({ length: this.rows }, () => makeRow(this.cols));
    this.dirtyRows = new Uint32Array(this.rows);
    this.tabStops = this.makeDefaultTabStops(this.cols);
    this.scrollBottom = this.rows - 1;
  }

  private makeDefaultTabStops(cols: number): Uint8Array {
    const stops = new Uint8Array(cols);
    for (let c = 8; c < cols; c += 8) stops[c] = 1;
    return stops;
  }

  private attrIndexes = new WeakMap<CellAttr, number>([[DEFAULT_ATTR, 0]]);
  private attrs: CellAttr[] = [DEFAULT_ATTR];
  attrEpoch = 0;
  private lastCodeAttr: CellAttr | null = DEFAULT_ATTR;
  private lastAttrCode = 0;
  private strings: string[] = [];
  private stringWidths: number[] = [];
  private stringIndexes = new Map<string, number>();
  private bmpCache: Int32Array | null = null;

  private internString(ch: string): number {
    let i = this.stringIndexes.get(ch);
    if (i === undefined) {
      i = this.strings.length;
      this.strings.push(ch);
      this.stringWidths.push(wcwidth(ch));
      this.stringIndexes.set(ch, i);
    }
    return i;
  }

  private compactAttrs(): void {
    const oldAttrs = this.attrs;
    const remap = new Int32Array(oldAttrs.length);
    remap.fill(-1);
    remap[0] = 0;
    const nextAttrs: CellAttr[] = [DEFAULT_ATTR];
    const nextIndexes = new WeakMap<CellAttr, number>([[DEFAULT_ATTR, 0]]);

    const rewriteRow = (row: Row): void => {
      const codes = row.codes;
      const len = row.needsClear ? row.clearStart : codes.length;
      for (let i = 0; i < len; i++) {
        const code = codes[i]!;
        const oldId = code >>> CHAR_BITS;
        if (oldId === 0) continue;
        let newId = remap[oldId]!;
        if (newId < 0) {
          const a = oldAttrs[oldId] ?? DEFAULT_ATTR;
          newId = nextAttrs.length;
          if (newId >= 65535) {
            newId = 0;
          } else {
            nextAttrs.push(a);
            nextIndexes.set(a, newId);
          }
          remap[oldId] = newId;
        }
        codes[i] = (newId << CHAR_BITS) | (code & CHAR_MASK);
      }
    };

    const seen = new Set<Row>();
    const visit = (row: Row): void => {
      if (seen.has(row)) return;
      seen.add(row);
      rewriteRow(row);
    };

    for (let i = 0; i < this.rowsData.length; i++) visit(this.rowsData[i]!);
    for (let i = 0; i < this.scrollback.length; i++) visit(this.scrollback.get(i)!);
    for (let i = 0; i < this.mainScreen.length; i++) visit(this.mainScreen[i]!);
    if (this.mainScrollback) {
      for (let i = 0; i < this.mainScrollback.length; i++) visit(this.mainScrollback.get(i)!);
    }
    for (let i = 0; i < this.altScreen.length; i++) visit(this.altScreen[i]!);

    this.attrs = nextAttrs;
    this.attrIndexes = nextIndexes;
    this.lastCodeAttr = DEFAULT_ATTR;
    this.lastAttrCode = 0;
    this.attrEpoch++;
    this.markAllVisible();
  }

  private attrCode(attr: CellAttr): number {
    if (attr === this.lastCodeAttr) return this.lastAttrCode;
    let index = this.attrIndexes.get(attr);
    if (index === undefined) {
      if (this.attrs.length >= 60_000) {
        this.compactAttrs();
        index = this.attrIndexes.get(attr);
      }
      if (index === undefined) {
        index = this.attrs.length >= 65535 ? 0 : this.attrs.length;
        if (index > 0) {
          this.attrs.push(attr);
          this.attrIndexes.set(attr, index);
        }
      }
    }
    return this.lastAttrCode = index << CHAR_BITS, this.lastCodeAttr = attr, this.lastAttrCode;
  }

  private code(cell: Cell): number {
    const attr = this.attrCode(cell.attr);
    let ch: number;
    if (cell.ch === '') ch = CONTINUATION;
    else if (cell.ch.length === 1 && cell.ch.charCodeAt(0) < 128) ch = cell.ch.charCodeAt(0);
    else ch = 128 + this.internString(cell.ch);
    return attr | ch;
  }

  private isWideAt(row: Row, col: number): boolean {
    if (row.needsClear && col >= row.clearStart) return false;
    const ch = row.codes[col]! & CHAR_MASK;
    return ch >= 128 && this.stringWidths[ch - 128] === 2;
  }

  cellAt(row: Row, col: number): Cell {
    if (row.needsClear && col >= row.clearStart) return BLANK;
    const code = row.codes[col]!;
    const ch = (code & CHAR_MASK) === CONTINUATION ? '' : (code & CHAR_MASK) < 128 ? String.fromCharCode(code & CHAR_MASK) : this.strings[(code & CHAR_MASK) - 128]!;
    return internCell(ch, this.attrs[code >>> CHAR_BITS]!);
  }

  private materializeRow(row: Row): void {
    if (!row.needsClear) return;
    row.codes.fill(32, row.clearStart);
    row.needsClear = false;
  }

  setCell(row: Row, col: number, cell: Cell): void { this.materializeRow(row); row.codes[col] = this.code(cell); }
  fillRow(row: Row, cell = BLANK): void { row.codes.fill(cell === BLANK ? 32 : this.code(cell)); row.needsClear = false; }
  private cells(row: Row): Cell[] { return Array.from(row.codes, (_, col) => this.cellAt(row, col)); }
  private rowFrom(cells: Cell[]): Row { const row = makeRow(cells.length); for (let i = 0; i < cells.length; i++) this.setCell(row, i, cells[i]!); return row; }

  get screen(): Cell[][] {
    const rows = this.rowsData.map((row) => new Proxy(this.cells(row), { get: (target, key, receiver) => { if (typeof key === 'string' && /^\d+$/.test(key)) return this.cellAt(row, Number(key)); return Reflect.get(target, key, receiver); }, set: (target, key, value) => { if (typeof key === 'string' && /^\d+$/.test(key)) { this.setCell(row, Number(key), value as Cell); return true; } return Reflect.set(target, key, value); } }));
    return new Proxy(rows, { set: (target, key, value) => { if (typeof key === 'string' && /^\d+$/.test(key)) { this.rowsData[Number(key)] = this.rowFrom(value as Cell[]); return true; } return Reflect.set(target, key, value); } });
  }
  set screen(value: Cell[][]) { this.rowsData = value.map((row) => this.rowFrom(row)); }

  get hasBlocks(): boolean {
    return this.blocks.length > 0;
  }

  get kittyKeyboardFlags(): number {
    const stack = this.inAltScreen ? this.altKittyStack : this.mainKittyStack;
    return stack.length > 0 ? stack[stack.length - 1]! : 0;
  }

  pushKittyKeyboard(flags: number): void {
    const stack = this.inAltScreen ? this.altKittyStack : this.mainKittyStack;
    if (stack.length >= 32) stack.shift();
    stack.push(flags & 0x1f);
  }

  popKittyKeyboard(count = 1): void {
    const stack = this.inAltScreen ? this.altKittyStack : this.mainKittyStack;
    const n = Math.max(1, count);
    for (let i = 0; i < n && stack.length > 0; i++) stack.pop();
  }

  setKittyKeyboard(flags: number, mode = 1): void {
    const stack = this.inAltScreen ? this.altKittyStack : this.mainKittyStack;
    const cur = stack.length > 0 ? stack[stack.length - 1]! : 0;
    const clean = flags & 0x1f;
    const next = mode === 2 ? (cur | clean) : mode === 3 ? (cur & ~clean) : clean;
    if (stack.length === 0) stack.push(next);
    else stack[stack.length - 1] = next;
  }

  markShellIntegration(mark: 'A' | 'B' | 'C' | 'D', exitCode?: number): CommandBlock | null {
    const abs = this.trimmed + this.scrollback.length + this.cursorRow;
    while (this.blocks.length > 0 && this.blocks[0]!.endLine >= 0 && this.blocks[0]!.endLine < this.trimmed) {
      this.blocks.shift();
    }
    if (mark === 'A') {
      const prev = this.blocks[this.blocks.length - 1];
      if (prev && prev.state !== 'done') {
        prev.endLine = Math.max(prev.outputLine >= 0 ? prev.outputLine : prev.promptLine, abs - 1);
        prev.state = 'done';
      }
      this.blocks.push({
        id: this.nextBlockId++,
        promptLine: abs,
        commandLine: abs,
        commandCol: this.cursorCol,
        outputLine: -1,
        endLine: -1,
        command: '',
        exitCode: null,
        state: 'prompt',
      });
      if (this.blocks.length > 500) this.blocks.shift();
      this.markRow(this.cursorRow);
      return null;
    }
    let cur = this.blocks[this.blocks.length - 1];
    if (!cur) {
      cur = {
        id: this.nextBlockId++,
        promptLine: abs,
        commandLine: abs,
        commandCol: this.cursorCol,
        outputLine: -1,
        endLine: -1,
        command: '',
        exitCode: null,
        state: 'prompt',
      };
      this.blocks.push(cur);
    }
    if (mark === 'B') {
      cur.commandLine = abs;
      cur.commandCol = this.cursorCol;
      this.markRow(this.cursorRow);
      return null;
    }
    if (mark === 'C') {
      const raw = this.lineText(cur.commandLine);
      cur.command = raw.slice(cur.commandCol).trimEnd();
      cur.outputLine = abs === cur.commandLine && this.cursorCol > 0 ? abs + 1 : abs;
      cur.state = 'running';
      this.markRow(this.cursorRow);
      return this.materializeBlock(cur);
    }
    cur.endLine = Math.max(cur.outputLine >= 0 ? cur.outputLine : cur.promptLine, abs - (this.cursorCol === 0 && abs > cur.outputLine ? 1 : 0));
    cur.exitCode = exitCode ?? null;
    cur.state = 'done';
    this.markRow(this.cursorRow);
    return this.materializeBlock(cur);
  }

  private materializeBlock(b: InternalBlock): CommandBlock {
    const maxLine = this.trimmed + this.totalLines() - 1;
    const endLine = b.endLine >= 0 ? Math.min(b.endLine, maxLine) : maxLine;
    let output = '';
    if (b.outputLine >= 0) {
      const start = Math.max(b.outputLine, this.trimmed);
      const outLines: string[] = [];
      for (let i = start; i <= endLine; i++) outLines.push(this.lineText(i));
      while (outLines.length > 0 && outLines[outLines.length - 1] === '') outLines.pop();
      output = outLines.join('\n');
    }
    return {
      id: b.id,
      promptLine: b.promptLine,
      commandLine: b.commandLine,
      outputLine: b.outputLine,
      endLine,
      command: b.command,
      output,
      exitCode: b.exitCode,
      state: b.state,
    };
  }

  getBlocks(): CommandBlock[] {
    while (this.blocks.length > 0 && this.blocks[0]!.endLine >= 0 && this.blocks[0]!.endLine < this.trimmed) {
      this.blocks.shift();
    }
    return this.blocks.map((b) => this.materializeBlock(b));
  }

  blockInfoAt(absLine: number): { id: number; role: 'prompt' | 'output'; exitCode: number | null } | null {
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i]!;
      if (absLine < b.promptLine) continue;
      if (b.endLine >= 0 && absLine > b.endLine) return null;
      const role = b.outputLine >= 0 && absLine >= b.outputLine && absLine > b.promptLine ? 'output' : 'prompt';
      return { id: b.id, role, exitCode: b.exitCode };
    }
    return null;
  }

  lineText(absLine: number): string {
    const line = this.renderLine(absLine);
    const codes = line.codes;
    let end = line.needsClear ? line.clearStart : codes.length;
    while (end > 0) {
      const ch = codes[end - 1]! & CHAR_MASK;
      if (ch === 0 || ch === 32) end--;
      else break;
    }
    let out = '';
    for (let i = 0; i < end; i++) {
      const ch = codes[i]! & CHAR_MASK;
      if (ch === 0) continue;
      out += ch < 128 ? String.fromCharCode(ch) : line.strings[ch - 128]!;
    }
    return out;
  }

  usedLineCount(): number {
    const sb = this.scrollback.length;
    let last = this.cursorRow;
    for (let r = this.rows - 1; r > last; r--) {
      if (this.trimmedRowLen(this.rowsData[r]!) > 0) {
        last = r;
        break;
      }
    }
    return sb + last + 1;
  }

  private get regionIsFullScreen(): boolean {
    return this.scrollTop === 0 && this.scrollBottom === this.rows - 1;
  }

  setScrollRegion(top: number, bottom: number): void {
    const t = Math.max(0, Math.min(this.rows - 1, top));
    const b = Math.max(0, Math.min(this.rows - 1, bottom));
    if (t >= b) {
      this.scrollTop = 0;
      this.scrollBottom = this.rows - 1;
    } else {
      this.scrollTop = t;
      this.scrollBottom = b;
    }
    this.setCursorForced(0, 0);
  }

  private setCursorForced(row: number, col: number): void {
    this.clearPendingWrap();
    this.withCursorMove(() => {
      this.cursorRow = Math.min(this.rows - 1, Math.max(0, row));
      this.cursorCol = Math.min(this.cols - 1, Math.max(0, col));
    });
  }

  private scrollRegionUp(top: number, bottom: number, n: number): void {
    const count = Math.min(n, bottom - top + 1);
    for (let i = 0; i < count; i++) {
      const [gone] = this.rowsData.splice(top, 1);
      if (gone && top === 0 && bottom === this.rows - 1) this.pushScrollback(gone);
      this.rowsData.splice(bottom, 0, makeRow(this.cols));
    }
    this.markRange(top, bottom);
  }

  private scrollRegionDown(top: number, bottom: number, n: number): void {
    const count = Math.min(n, bottom - top + 1);
    for (let i = 0; i < count; i++) {
      this.rowsData.splice(bottom, 1);
      this.rowsData.splice(top, 0, makeRow(this.cols));
    }
    this.markRange(top, bottom);
  }

  cursorRowAbsolute(row: number): void {
    this.setCursorForced(row, this.cursorCol);
  }

  insertLines(n: number): void {
    this.clearPendingWrap();
    if (this.cursorRow < this.scrollTop || this.cursorRow > this.scrollBottom) return;
    this.scrollRegionDown(this.cursorRow, this.scrollBottom, Math.max(1, n));
    this.cursorCol = 0;
  }

  // Write one row above the cursor row. The cursor row keeps its content, moves
  // down, and gets the cursor back at column 0. Rows at the top go to scrollback
  // to make room. Needs a full-screen scroll region.
  insertRowAbove(write: () => void): void {
    let row = this.cursorRow;
    const bottom = this.rows - 1;
    if (row > 0 && (row === bottom || this.trimmedRowLen(this.rowsData[bottom]!) > 0)) {
      this.setCursorForced(bottom, 0);
      this.lineFeed();
      row--;
    }
    this.rowsData[row]!.wrapped = false;
    this.setCursorForced(row, 0);
    this.insertLines(1);
    write();
    this.carriageReturn();
    this.lineFeed();
  }

  deleteLines(n: number): void {
    this.clearPendingWrap();
    if (this.cursorRow < this.scrollTop || this.cursorRow > this.scrollBottom) return;
    const count = Math.min(Math.max(1, n), this.scrollBottom - this.cursorRow + 1);
    for (let i = 0; i < count; i++) {
      this.rowsData.splice(this.cursorRow, 1);
      this.rowsData.splice(this.scrollBottom, 0, makeRow(this.cols));
    }
    this.markRange(this.cursorRow, this.scrollBottom);
    this.cursorCol = 0;
  }

  insertChars(n: number): void {
    const row = this.rowsData[this.cursorRow]!;
    this.materializeRow(row);
    const col = Math.min(this.cursorCol, this.cols - 1);
    const count = Math.min(Math.max(1, n), this.cols - col);
    row.codes.copyWithin(col + count, col, this.cols - count);
    row.codes.fill(32, col, col + count);
    this.normalizeRow(row);
    this.markRow(this.cursorRow);
  }

  deleteChars(n: number): void {
    const row = this.rowsData[this.cursorRow]!;
    this.materializeRow(row);
    const col = Math.min(this.cursorCol, this.cols - 1);
    const count = Math.min(Math.max(1, n), this.cols - col);
    row.codes.copyWithin(col, col + count);
    row.codes.fill(32, this.cols - count);
    this.normalizeRow(row);
    this.markRow(this.cursorRow);
  }

  eraseChars(n: number): void {
    this.clearPendingWrap();
    const row = this.rowsData[this.cursorRow]!;
    const col = Math.min(this.cursorCol, this.cols - 1);
    const end = Math.min(this.cols, col + Math.max(1, n));
    for (let c = col; c < end; c++) this.clearCell(row, c);
    this.markRow(this.cursorRow);
  }

  reverseIndex(): void {
    if (this.cursorRow === this.scrollTop) this.scrollRegionDown(this.scrollTop, this.scrollBottom, 1);
    else this.cursorUp(1);
  }

  // Absolute line index of the given screen row. Stable reference the renderer
  // uses to key its DOM map.
  private absOf(screenRow: number): number {
    return this.trimmed + this.scrollback.length + screenRow;
  }

  private markRow(screenRow: number): void {
    if (screenRow < 0 || screenRow >= this.rows) return;
    if (!this.skip) this.dirtyRows[screenRow] = this.tick;
    this.dirty = true;
  }

  private markRange(rStart: number, rEnd: number): void {
    for (let r = Math.max(0, rStart); r <= rEnd; r++) this.markRow(r);
  }

  private markAllVisible(): void {
    this.dirtyAll = true;
    this.skip = true;
    this.dirty = true;
  }

  // Called around cursor-moving ops. Captures old cursor row, runs the
  // mover, then marks both old and new rows dirty. If the mover itself
  // marked rows, those still stand.
  private withCursorMove(fn: () => void): void {
    this.clearPendingWrap();
    const oldRow = this.cursorRow;
    fn();
    // Mark old and new cursor rows dirty so the cursor element can be
    // cleared from the old line and drawn on the new. Renderer still
    // repositions the cursor span at surface level, so same-line moves
    // only rebuild one line, not all visible lines.
    this.markRow(oldRow);
    if (this.cursorRow !== oldRow) this.markRow(this.cursorRow);
  }

  consumeDirty(): DirtyState {
    const dirtyLines = new Set<number>();
    const top = this.absOf(0);
    for (let row = 0; row < this.rows; row++) {
      if (this.dirtyRows[row] === this.tick) dirtyLines.add(top + row);
    }
    const state: DirtyState = { dirtyAll: this.dirtyAll, dirtyLines };
    this.dirtyAll = false;
    this.skip = false;
    this.dirty = false;
    this.tick += 1;
    if (this.tick === 0) {
      this.dirtyRows.fill(0);
      this.tick = 1;
    }
    return state;
  }

  resize(cols: number, rows: number): void {
    this.clearPendingWrap();
    cols = Math.max(1, cols);
    rows = Math.max(1, rows);
    if (cols === this.cols && rows === this.rows) return;

    if (cols !== this.tabStops.length) {
      const nextStops = new Uint8Array(cols);
      const copyLen = Math.min(this.tabStops.length, cols);
      nextStops.set(this.tabStops.subarray(0, copyLen));
      for (let c = Math.ceil(copyLen / 8) * 8; c < cols; c += 8) {
        if (c > 0) nextStops[c] = 1;
      }
      this.tabStops = nextStops;
    }

    if (!this.inAltScreen && cols !== this.cols) {
      this.reflowMain(cols, rows);
    } else {
      this.resizeBuffer(this.rowsData, cols, rows, !this.inAltScreen);
    }
    const inactive = this.inAltScreen ? this.mainScreen : this.altScreen;
    if (inactive.length) this.resizeBuffer(inactive, cols, rows, false);

    this.cols = cols;
    this.rows = rows;
    this.dirtyRows = new Uint32Array(rows);
    this.tick = 1;
    this.scrollTop = 0;
    this.scrollBottom = rows - 1;
    if (this.cursorRow >= rows) this.cursorRow = rows - 1;
    if (this.cursorCol >= cols) this.cursorCol = cols - 1;
    this.markAllVisible();
  }

  private trimmedRowLen(row: Row): number {
    let end = row.needsClear ? row.clearStart : row.codes.length;
    const codes = row.codes;
    while (end > 0 && codes[end - 1] === 32) end--;
    return end;
  }

  private reflowMain(cols: number, rows: number): void {
    const sbLen = this.scrollback.length;
    const cursorAbs = sbLen + this.cursorRow;
    let lastUsedScreen = this.cursorRow;
    for (let r = this.rowsData.length - 1; r > lastUsedScreen; r--) {
      if (this.trimmedRowLen(this.rowsData[r]!) > 0) {
        lastUsedScreen = r;
        break;
      }
    }
    const sourceCount = sbLen + lastUsedScreen + 1;
    const source = new Array<Row>(sourceCount);
    for (let i = 0; i < sbLen; i++) source[i] = this.scrollback.get(i)!;
    for (let r = 0; r <= lastUsedScreen; r++) source[sbLen + r] = this.rowsData[r]!;

    const out: Row[] = [];
    let scratch = new Uint32Array(Math.max(cols * 4, 512));
    let newCursorAbs = 0;
    let newCursorCol = 0;
    let idx = 0;
    while (idx < sourceCount) {
      let groupEnd = idx + 1;
      while (groupEnd < sourceCount && source[groupEnd]!.wrapped) groupEnd++;
      const hasCursor = cursorAbs >= idx && cursorAbs < groupEnd;
      let logicalCursor = 0;
      let totalCells = 0;
      for (let g = idx; g < groupEnd; g++) {
        const r = source[g]!;
        this.materializeRow(r);
        const isLast = g === groupEnd - 1;
        let len = isLast ? this.trimmedRowLen(r) : r.codes.length;
        if (hasCursor && g === cursorAbs) {
          logicalCursor = totalCells + this.cursorCol;
          if (isLast && this.cursorCol > len) len = this.cursorCol;
        }
        totalCells += len;
      }

      if (totalCells === 0) {
        const blank = makeRow(cols);
        if (hasCursor) {
          newCursorAbs = out.length;
          newCursorCol = 0;
        }
        out.push(blank);
        idx = groupEnd;
        continue;
      }

      if (groupEnd - idx === 1 && totalCells <= cols) {
        const orig = source[idx]!;
        let nextRow: Row;
        if (orig.codes.length === cols) {
          nextRow = orig;
          nextRow.wrapped = false;
        } else {
          nextRow = makeRow(cols);
          nextRow.codes.set(orig.codes.subarray(0, totalCells));
        }
        if (hasCursor) {
          newCursorAbs = out.length;
          newCursorCol = Math.min(cols - 1, logicalCursor);
        }
        out.push(nextRow);
        idx = groupEnd;
        continue;
      }

      if (scratch.length < totalCells) scratch = new Uint32Array(totalCells * 2);
      const flat = scratch;
      let pos = 0;
      for (let g = idx; g < groupEnd; g++) {
        const r = source[g]!;
        const take = Math.min(r.codes.length, totalCells - pos);
        flat.set(r.codes.subarray(0, take), pos);
        pos += take;
      }

      let offset = 0;
      let firstChunk = true;
      let cursorPlaced = false;
      while (offset < totalCells) {
        const nextRow = makeRow(cols);
        nextRow.wrapped = !firstChunk;
        firstChunk = false;
        let chunkLen = Math.min(cols, totalCells - offset);
        if (chunkLen === cols && offset + chunkLen < totalCells && (flat[offset + chunkLen]! & CHAR_MASK) === CONTINUATION) {
          chunkLen = Math.max(1, chunkLen - 1);
        }
        nextRow.codes.set(flat.subarray(offset, offset + chunkLen));
        if (hasCursor && !cursorPlaced && logicalCursor >= offset && (logicalCursor < offset + chunkLen || offset + chunkLen === totalCells)) {
          newCursorAbs = out.length;
          newCursorCol = Math.min(cols - 1, logicalCursor - offset);
          cursorPlaced = true;
        }
        out.push(nextRow);
        offset += chunkLen;
      }
      if (hasCursor && !cursorPlaced) {
        newCursorAbs = out.length - 1;
        newCursorCol = Math.min(cols - 1, totalCells % cols);
      }
      idx = groupEnd;
    }

    const screenStart = Math.max(0, out.length - rows);
    const nextSb = new RingBuffer<Row>(this.maxScrollback);
    let evicted = 0;
    for (let i = 0; i < screenStart; i++) {
      if (nextSb.push(out[i]!)) evicted++;
    }
    this.scrollback = nextSb;
    this.trimmed += evicted;
    const nextScreen = out.slice(screenStart);
    while (nextScreen.length < rows) nextScreen.push(makeRow(cols));
    this.rowsData = nextScreen;
    this.cursorRow = Math.min(rows - 1, Math.max(0, newCursorAbs - screenStart));
    this.cursorCol = Math.min(cols - 1, Math.max(0, newCursorCol));
  }

  private resizeBuffer(
    buf: Row[],
    cols: number,
    rows: number,
    pushExcess: boolean,
  ): void {
    for (const row of buf) {
      this.materializeRow(row);
      if (row.codes.length !== cols) {
        const codes = new Uint32Array(cols);
        codes.fill(32);
        codes.set(row.codes.subarray(0, cols));
        row.codes = codes;
      }
    }
    if (buf.length < rows) {
      while (buf.length < rows) buf.push(makeRow(cols));
    } else if (buf.length > rows) {
      const drop = buf.length - rows;
      for (let i = 0; i < drop; i++) {
        const r = buf.shift();
        if (r && pushExcess) this.pushScrollback(r);
      }
    }
  }

  private freshRow(gone: Row | undefined): Row {
    const recycled = gone && this.pushScrollback(gone);
    if (recycled?.codes.length === this.cols) {
      recycled.needsClear = true;
      recycled.clearStart = 0;
      recycled.wrapped = false;
      return recycled;
    }
    return makeRow(this.cols);
  }

  private pushScrollback(row: Row): Row | undefined {
    if (this.inAltScreen || this.maxScrollback === 0) return undefined;
    if (!this.scrollback.push(row)) return undefined;
    this.trimmed += 1;
    return this.scrollback.evicted;
  }

  private clearPendingWrap(): void {
    this.pendingWrap = false;
  }

  // Move cursor absolute
  setCursor(row: number, col: number): void {
    const nr = Math.min(this.rows - 1, Math.max(0, row));
    const nc = Math.min(this.cols - 1, Math.max(0, col));
    if (nr === this.cursorRow && nc === this.cursorCol) this.clearPendingWrap();
    else this.setCursorForced(nr, nc);
  }


  saveCursor(): void {
    this.savedRow = this.cursorRow;
    this.savedCol = this.cursorCol;
  }
  restoreCursor(): void {
    this.withCursorMove(() => {
      this.cursorRow = Math.min(this.rows - 1, Math.max(0, this.savedRow));
      this.cursorCol = Math.min(this.cols - 1, Math.max(0, this.savedCol));
    });
  }

  writeAsciiFused(text: string, index: number, attr: CellAttr): number {
    const attrCode = this.attrCode(attr);
    if (this.pendingWrap) this.wrapToNextLine();
    const row = this.rowsData[this.cursorRow]!;
    const start = this.cursorCol;
    if (row.needsClear && start !== row.clearStart) this.materializeRow(row);
    const startCode = row.needsClear && start >= row.clearStart ? 32 : row.codes[start]! & CHAR_MASK;
    if (startCode === CONTINUATION || this.isWideAt(row, start)) this.clearCell(row, start);
    let col = start;
    const cols = this.cols;
    const len = text.length;
    if (index < len && text.charCodeAt(index) >= 0x80 && this.joinsPrev('\u200d')) return index;
    let cache = this.bmpCache;
    while (col < cols && index < len) {
      const code = text.charCodeAt(index);
      if (code >= 0x20 && code <= 0x7e) {
        row.codes[col++] = attrCode | code;
        index += 1;
        continue;
      }
      if (code < 0x80 || (code >= 0xd800 && code <= 0xdfff)) break;
      if (!cache) cache = this.bmpCache = new Int32Array(65536);
      let entry = cache[code]!;
      if (entry === 0) {
        const idx = this.internString(String.fromCharCode(code));
        entry = ((this.stringWidths[idx]! + 1) << 20) | (128 + idx);
        cache[code] = entry;
      }
      const w = (entry >>> 20) - 1;
      if (w === 0 || (w === 2 && col + 1 >= cols)) break;
      row.codes[col++] = attrCode | (entry & 0xfffff);
      if (w === 2) row.codes[col++] = attrCode | CONTINUATION;
      index += 1;
    }
    if (col !== start) {
      if (row.needsClear) row.clearStart = col;
      if (col < cols && (!row.needsClear || col < row.clearStart) && (row.codes[col]! & CHAR_MASK) === CONTINUATION) row.codes[col] = 32;
      this.markRow(this.cursorRow);
      this.cursorCol = Math.min(col, cols - 1);
      if (col === cols) this.pendingWrap = this.autoWrapMode;
    }
    return index;
  }

  writeAscii(text: string, attr: CellAttr, index = 0, limit = text.length): void {
    const attrCode = this.attrCode(attr);
    while (index < limit) {
      if (this.pendingWrap) this.wrapToNextLine();
      const row = this.rowsData[this.cursorRow]!;
      this.materializeRow(row);
      const start = this.cursorCol;
      const end = Math.min(this.cols, start + limit - index);
      const startCode = row.codes[start]! & CHAR_MASK;
      if (startCode === CONTINUATION || this.isWideAt(row, start)) this.clearCell(row, start);
      if (end < this.cols && (row.codes[end]! & CHAR_MASK) === CONTINUATION) row.codes[end] = 32;
      for (let col = start; col < end; col++, index++) { const code = text.charCodeAt(index); if (code < 128) row.codes[col] = attrCode | code; else this.setCell(row, col, internCell(String.fromCharCode(code), attr)); }
      this.markRow(this.cursorRow);
      this.cursorCol = Math.min(end, this.cols - 1);
      if (end === this.cols) {
        this.pendingWrap = this.autoWrapMode;
        if (!this.autoWrapMode && index < limit) {
          const ch = text[limit - 1]!;
          if (ch.charCodeAt(0) < 128) row.codes[end - 1] = attrCode | ch.charCodeAt(0);
          else this.setCell(row, end - 1, internCell(ch, attr));
          return;
        }
      }
    }
  }

  writeChar(ch: string, attr: CellAttr): void {
    let chCode: number;
    let width: number;
    if (ch.length === 1) {
      const c0 = ch.charCodeAt(0);
      if (c0 >= 0x20 && c0 <= 0x7e) {
        chCode = c0;
        width = 1;
      } else {
        const idx = this.internString(ch);
        chCode = 128 + idx;
        width = this.stringWidths[idx]!;
      }
    } else {
      const idx = this.internString(ch);
      chCode = 128 + idx;
      width = this.stringWidths[idx]!;
    }
    if (width === 0 || (chCode >= 128 && this.joinsPrev(ch))) {
      this.appendCombining(ch);
      return;
    }
    if (this.pendingWrap) this.wrapToNextLine();
    if (width === 2 && this.cursorCol === this.cols - 1) {
      const row = this.rowsData[this.cursorRow]!;
      this.clearCell(row, this.cursorCol);
      this.markRow(this.cursorRow);
      if (!this.autoWrapMode) return;
      this.wrapToNextLine();
    }
    const row = this.rowsData[this.cursorRow]!;
    const col = this.cursorCol;
    if (row.needsClear && col !== row.clearStart) this.materializeRow(row);
    const prevCode = row.needsClear && col >= row.clearStart ? 32 : row.codes[col]! & CHAR_MASK;
    if (prevCode === CONTINUATION || (prevCode >= 128 && this.stringWidths[prevCode - 128] === 2)) this.clearCell(row, col);
    const attrCode = this.attrCode(attr);
    row.codes[col] = attrCode | chCode;
    if (width === 2) {
      const nextCol = col + 1;
      const nextCode = row.needsClear && nextCol >= row.clearStart ? 32 : row.codes[nextCol]! & CHAR_MASK;
      if (nextCode === CONTINUATION || (nextCode >= 128 && this.stringWidths[nextCode - 128] === 2)) this.clearCell(row, nextCol);
      row.codes[nextCol] = attrCode | CONTINUATION;
      if (row.needsClear) row.clearStart = nextCol + 1;
    } else if (row.needsClear) {
      row.clearStart = col + 1;
    }
    this.markRow(this.cursorRow);
    const next = col + width;
    if (next >= this.cols) {
      this.cursorCol = this.cols - 1;
      this.pendingWrap = this.autoWrapMode;
    } else {
      this.cursorCol = next;
    }
  }

  private joinsPrev(ch: string): boolean {
    const row = this.rowsData[this.cursorRow]!;
    let col = this.pendingWrap ? this.cols - 1 : this.cursorCol - 1;
    if (col >= 0 && this.cellAt(row, col).ch === '') col -= 1;
    const prev = col >= 0 ? this.cellAt(row, col).ch : '';
    if (!prev || prev === ' ') return false;
    if (prev.endsWith('\u200d')) return true;
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x1f3fb && cp <= 0x1f3ff && /\p{Extended_Pictographic}/u.test(prev)) return true;
    return cp >= 0x1f1e6 && cp <= 0x1f1ff && prev.length === 2 && prev.codePointAt(0)! >= 0x1f1e6 && prev.codePointAt(0)! <= 0x1f1ff;
  }

  private appendCombining(ch: string): void {
    const row = this.rowsData[this.cursorRow]!;
    let col = this.pendingWrap ? this.cols - 1 : this.cursorCol - 1;
    if (col < 0) return;
    if (this.cellAt(row, col).ch === '') col -= 1;
    const prev = col >= 0 ? this.cellAt(row, col) : null;
    if (!prev || prev.ch === ' ') return;
    const nextCh = prev.ch + ch;
    this.setCell(row, col, { ...prev, ch: nextCh });
    if (wcwidth(prev.ch) === 1 && wcwidth(nextCh) === 2 && col + 1 < this.cols) {
      const nextCol = col + 1;
      this.clearCell(row, nextCol);
      row.codes[nextCol] = this.attrCode(prev.attr) | CONTINUATION;
      if (col + 2 >= this.cols) { this.cursorCol = this.cols - 1; this.pendingWrap = this.autoWrapMode; }
      else this.cursorCol = col + 2;
    }
    this.markRow(this.cursorRow);
  }

  private clearCell(row: Row, col: number): void {
    if (col < 0 || col >= this.cols) return;
    if (row.needsClear && col >= row.clearStart) return;
    this.materializeRow(row);
    const ch = row.codes[col]! & CHAR_MASK;
    if (ch === CONTINUATION) {
      row.codes[col] = 32;
      if (col > 0) row.codes[col - 1] = 32;
      return;
    }
    if (ch >= 128 && this.stringWidths[ch - 128] === 2 && col + 1 < this.cols && (row.codes[col + 1]! & CHAR_MASK) === CONTINUATION) {
      row.codes[col + 1] = 32;
    }
    row.codes[col] = 32;
  }

  private normalizeRow(row: Row): void {
    for (let col = 0; col < this.cols; col++) {
      if (this.cellAt(row, col).ch === '') {
        if (col === 0 || wcwidth(this.cellAt(row, col - 1).ch) !== 2) this.setCell(row, col, blankCell());
      } else if (wcwidth(this.cellAt(row, col).ch) === 2) {
        if (col === this.cols - 1 || this.cellAt(row, col + 1).ch !== '') this.setCell(row, col, blankCell());
      }
    }
  }

  private wrapToNextLine(): void {
    this.pendingWrap = false;
    this.cursorCol = 0;
    this.lineFeed();
    const row = this.rowsData[this.cursorRow];
    if (row) row.wrapped = true;
  }

  carriageReturn(): void {
    this.clearPendingWrap();
    // Cursor stays on the same row; mark that row so the cursor span is
    // removed from its old column on rebuild.
    this.markRow(this.cursorRow);
    this.cursorCol = 0;
  }

  lineFeed(): void {
    this.clearPendingWrap();
    if (this.cursorRow === this.scrollBottom && !this.regionIsFullScreen) {
      this.scrollRegionUp(this.scrollTop, this.scrollBottom, 1);
      return;
    }
    if (this.cursorRow < this.rows - 1) {
      // Simple move down. Mark both old and new rows for cursor movement.
      this.markRow(this.cursorRow);
      this.cursorRow += 1;
      this.markRow(this.cursorRow);
    } else {
      // Scroll up: top row becomes scrollback, a new blank row appears at
      // the bottom. All visible rows' content moved up one screen slot,
      // but their absolute indexes are stable. The new bottom row is
      // fresh content and the cursor is now on it.
      const gone = this.rowsData.shift();
      this.rowsData.push(this.freshRow(gone));
      // New bottom row's absolute index is the one the cursor is on now.
      this.dirtyRows.copyWithin(0, 1);
      this.dirtyRows[this.rows - 1] = 0;
      this.markRow(this.cursorRow);
    }
    this.dirty = true;
  }

  backspace(): void {
    this.clearPendingWrap();
    if (this.cursorCol >= this.cols) this.cursorCol = this.cols - 1;
    if (this.cursorCol > 0) {
      this.cursorCol -= 1;
      this.markRow(this.cursorRow);
    }
  }

  setTabStop(): void {
    if (this.cursorCol >= 0 && this.cursorCol < this.tabStops.length) {
      this.tabStops[this.cursorCol] = 1;
    }
  }

  clearTabStop(mode: number): void {
    if (mode === 3) {
      this.tabStops.fill(0);
    } else if (mode === 0 && this.cursorCol >= 0 && this.cursorCol < this.tabStops.length) {
      this.tabStops[this.cursorCol] = 0;
    }
  }

  tab(): void {
    this.clearPendingWrap();
    if (this.cursorCol >= this.cols) this.cursorCol = this.cols - 1;
    let next = this.cols - 1;
    for (let c = this.cursorCol + 1; c < this.cols; c++) {
      if (this.tabStops[c]) {
        next = c;
        break;
      }
    }
    this.cursorCol = next;
    this.markRow(this.cursorRow);
  }

  cursorUp(n: number): void {
    this.setCursorForced(this.cursorRow - Math.max(1, n), this.cursorCol);
  }
  cursorDown(n: number): void {
    this.setCursorForced(this.cursorRow + Math.max(1, n), this.cursorCol);
  }
  cursorForward(n: number): void {
    this.setCursorForced(this.cursorRow, this.cursorCol + Math.max(1, n));
  }
  cursorBack(n: number): void {
    this.setCursorForced(this.cursorRow, this.cursorCol - Math.max(1, n));
  }

  eraseInDisplay(mode: number): void {
    this.clearPendingWrap();
    // 0: cursor to end; 1: start to cursor; 2/3: entire screen
    if (mode === 3) {
      if (!this.inAltScreen && this.scrollback.length > 0) {
        this.trimmed += this.scrollback.length;
        this.scrollback = new RingBuffer<Row>(this.maxScrollback);
      }
      for (let r = 0; r < this.rows; r++) this.rowsData[r] = makeRow(this.cols);
      this.markAllVisible();
    } else if (mode === 2) {
      for (let r = 0; r < this.rows; r++) this.rowsData[r] = makeRow(this.cols);
      this.markRange(0, this.rows - 1);
    } else if (mode === 1) {
      for (let r = 0; r < this.cursorRow; r++) this.rowsData[r] = makeRow(this.cols);
      const row = this.rowsData[this.cursorRow]!;
      for (let c = 0; c <= this.cursorCol && c < this.cols; c++) this.clearCell(row, c);
      this.markRange(0, this.cursorRow);
    } else {
      const row = this.rowsData[this.cursorRow]!;
      for (let c = this.cursorCol; c < this.cols; c++) this.clearCell(row, c);
      for (let r = this.cursorRow + 1; r < this.rows; r++) this.rowsData[r] = makeRow(this.cols);
      this.markRange(this.cursorRow, this.rows - 1);
    }
  }

  eraseInLine(mode: number): void {
    this.clearPendingWrap();
    const row = this.rowsData[this.cursorRow]!;
    if (mode === 1) {
      const end = Math.min(this.cols - 1, this.cursorCol);
      this.materializeRow(row);
      if (end + 1 < this.cols && (row.codes[end + 1]! & CHAR_MASK) === CONTINUATION) row.codes[end + 1] = 32;
      row.codes.fill(32, 0, end + 1);
    } else if (mode === 2) {
      row.needsClear = true;
      row.clearStart = 0;
    } else {
      const start = this.cursorCol;
      if (start === 0) {
        row.needsClear = true;
        row.clearStart = 0;
      } else if (!row.needsClear || start < row.clearStart) {
        if (start < this.cols && (row.codes[start]! & CHAR_MASK) === CONTINUATION) row.codes[start - 1] = 32;
        if (row.needsClear) {
          row.clearStart = start;
        } else {
          row.codes.fill(32, start);
        }
      }
    }
    this.markRow(this.cursorRow);
  }

  scrollUp(n: number): void {
    // Clamp to screen height: scrolling more than `rows` lines is equivalent to
    // scrolling exactly `rows`, and an unclamped count (CSI 65534 S) would spin
    // the shift/push loop tens of thousands of times per 8-byte sequence.
    n = Math.min(Math.max(1, n), this.rows);
    if (!this.regionIsFullScreen) {
      this.scrollRegionUp(this.scrollTop, this.scrollBottom, n);
      return;
    }
    for (let i = 0; i < n; i++) {
      const gone = this.rowsData.shift();
      this.rowsData.push(this.freshRow(gone));
    }
    // All visible rows' content shifted but absolute indexes are stable;
    // content at each visible absolute index changed, so mark them all.
    this.markRange(0, this.rows - 1);
  }
  scrollDown(n: number): void {
    n = Math.min(Math.max(1, n), this.rows);
    if (!this.regionIsFullScreen) {
      this.scrollRegionDown(this.scrollTop, this.scrollBottom, n);
      return;
    }
    for (let i = 0; i < n; i++) {
      this.rowsData.pop();
      this.rowsData.unshift(makeRow(this.cols));
    }
    this.markRange(0, this.rows - 1);
  }

  totalLines(): number {
    return this.scrollback.length + this.rows;
  }

  getLine(index: number): Cell[] {
    const relative = index - this.trimmed;
    if (relative >= 0 && relative < this.scrollback.length) return this.cells(this.scrollback.get(relative)!);
    const r = this.rowsData[relative - this.scrollback.length];
    return r ? this.cells(r) : this.cells(makeRow(this.cols));
  }

  private renderBuf: RenderLine = {
    codes: new Uint32Array(0),
    needsClear: false,
    clearStart: 0,
    attrs: [],
    strings: [],
    stringWidths: [],
  };

  renderLine(index: number): RenderLine {
    const relative = index - this.trimmed;
    const row = relative >= 0 && relative < this.scrollback.length
      ? this.scrollback.get(relative)
      : this.rowsData[relative - this.scrollback.length];
    const source = row ?? makeRow(this.cols);
    const out = this.renderBuf;
    out.codes = source.codes;
    out.needsClear = source.needsClear;
    out.clearStart = source.clearStart;
    out.attrs = this.attrs;
    out.strings = this.strings;
    out.stringWidths = this.stringWidths;
    return out;
  }

  clearScrollback(): void {
    this.trimmed += this.scrollback.length;
    this.scrollback.clear();
    this.markAllVisible();
  }

  serialize(): string {
    const sourceScreen = this.inAltScreen ? this.mainScreen : this.rowsData;
    const sourceScrollback = this.inAltScreen ? this.mainScrollback! : this.scrollback;
    const sourceTrimmed = this.inAltScreen ? this.mainTrimmed : this.trimmed;
    const attrs: CellAttr[] = [];
    const indexes = new Map<string, number>();
    const line = (cells: Row): SerializedLine => {
      const runs: SerializedLine = [];
      let text = '';
      let index = -1;
      for (const cell of this.cells(cells)) {
        const key = JSON.stringify(cell.attr);
        let next = indexes.get(key);
        if (next === undefined) {
          next = attrs.length;
          indexes.set(key, next);
          attrs.push({ ...cell.attr });
        }
        if (next !== index && text) runs.push([text, index]);
        if (next !== index) { text = ''; index = next; }
        text += cell.ch === '' ? '\u0000' : cell.ch;
      }
      if (text) runs.push([text, index]);
      const tail = runs[runs.length - 1];
      if (tail && JSON.stringify(attrs[tail[1]]) === JSON.stringify(DEFAULT_ATTR)) {
        const trimmed = tail[0].replace(/ +$/, '');
        if (trimmed) tail[0] = trimmed;
        else runs.pop();
      }
      return runs;
    };
    const lines: SerializedLine[] = [];
    const lineIndexes = new Map<string, number>();
    const encodeLine = (cells: Row): number => {
      const runs = line(cells);
      const key = JSON.stringify(runs);
      let index = lineIndexes.get(key);
      if (index === undefined) {
        index = lines.length;
        lineIndexes.set(key, index);
        lines.push(runs);
      }
      return index;
    };
    const scrollback: number[] = [];
    for (let i = 0; i < sourceScrollback.length; i++) scrollback.push(encodeLine(sourceScrollback.get(i)!));
    return JSON.stringify({ v: 1, cols: this.cols, rows: this.rows, cursor: [this.cursorRow, this.cursorCol], modes: { applicationCursor: this.applicationCursorMode, bracketedPaste: this.bracketedPasteMode, autowrap: this.autoWrapMode, mouseTracking: this.mouseTracking, mouseSgr: this.mouseSgr }, scrollback, screen: sourceScreen.map(encodeLine), lines, attrs, trimmed: sourceTrimmed, ...(this.inAltScreen ? { alt: true } : {}) } satisfies SerializedSnapshot);
  }

  restore(data: string): void {
    let snapshot: SerializedSnapshot;
    try { snapshot = JSON.parse(data) as SerializedSnapshot; } catch { throw new Error('Invalid terminal snapshot'); }
    const validAttr = (attr: unknown): attr is CellAttr => {
      if (!attr || typeof attr !== 'object') return false;
      const value = attr as Record<string, unknown>;
      return Number.isInteger(value.fg) && Number.isInteger(value.bg) && typeof value.bold === 'boolean' && typeof value.italic === 'boolean' && typeof value.underline === 'boolean' && typeof value.reverse === 'boolean' && (value.link === undefined || typeof value.link === 'string');
    };
    const validMouseTracking = (value: unknown): value is 0 | 9 | 1000 | 1002 | 1003 => value === 0 || value === 9 || value === 1000 || value === 1002 || value === 1003;
    if (!snapshot || snapshot.v !== 1 || !Number.isInteger(snapshot.cols) || snapshot.cols < 1 || !Number.isInteger(snapshot.rows) || snapshot.rows < 1 || !Array.isArray(snapshot.cursor) || snapshot.cursor.length !== 2 || !snapshot.cursor.every(Number.isInteger) || !snapshot.modes || typeof snapshot.modes !== 'object' || typeof snapshot.modes.applicationCursor !== 'boolean' || typeof snapshot.modes.bracketedPaste !== 'boolean' || typeof snapshot.modes.autowrap !== 'boolean' || !validMouseTracking(snapshot.modes.mouseTracking) || typeof snapshot.modes.mouseSgr !== 'boolean' || !Array.isArray(snapshot.attrs) || !snapshot.attrs.every(validAttr) || !Array.isArray(snapshot.lines) || !Array.isArray(snapshot.scrollback) || !snapshot.scrollback.every(Number.isInteger) || !Array.isArray(snapshot.screen) || !snapshot.screen.every(Number.isInteger) || !Number.isInteger(snapshot.trimmed) || snapshot.trimmed < 0) throw new Error('Invalid terminal snapshot');
    const sharedAttrs = snapshot.attrs.map((attr) => JSON.stringify(attr) === JSON.stringify(DEFAULT_ATTR) ? DEFAULT_ATTR : Object.freeze({ ...attr }));
    const decode = (runs: SerializedLine): Row => {
      if (!Array.isArray(runs)) throw new Error('Invalid terminal snapshot');
      const cells: Cell[] = [];
      for (const run of runs) {
        if (!Array.isArray(run) || run.length !== 2 || typeof run[0] !== 'string' || !Number.isInteger(run[1]) || !sharedAttrs[run[1]]) throw new Error('Invalid terminal snapshot');
        const attr = sharedAttrs[run[1]]!;
        for (const ch of run[0]) cells.push(ch === '\u0000' ? { ch: '', attr } : internCell(ch, attr));
      }
      if (cells.length > snapshot.cols) throw new Error('Invalid terminal snapshot');
      while (cells.length < snapshot.cols) cells.push(BLANK);
      return this.rowFrom(cells);
    };
    const lines = snapshot.lines.map(decode);
    const resolveLine = (index: number): Row => {
      const line = lines[index];
      if (!line) throw new Error('Invalid terminal snapshot');
      return line;
    };
    const scrollbackLines = snapshot.scrollback.map(resolveLine);
    const screenLines = snapshot.screen.map(resolveLine);
    if (screenLines.length !== snapshot.rows) throw new Error('Invalid terminal snapshot');
    const fit = (row: Row): Row => { const cells = this.cells(row).slice(0, this.cols); while (cells.length < this.cols) cells.push(BLANK); return this.rowFrom(cells); };
    const screen = screenLines.map(fit);
    while (screen.length > this.rows) scrollbackLines.push(screen.shift()!);
    while (screen.length < this.rows) screen.push(makeRow(this.cols));
    const scrollback = new RingBuffer<Row>(this.maxScrollback);
    const start = Math.max(0, scrollbackLines.length - this.maxScrollback);
    for (let i = start; i < scrollbackLines.length; i++) scrollback.push(fit(scrollbackLines[i]!));
    this.inAltScreen = false;
    this.rowsData = screen;
    this.scrollback = scrollback;
    this.trimmed = Math.max(0, snapshot.trimmed + start);
    this.cursorRow = Math.max(0, Math.min(this.rows - 1, snapshot.cursor[0]));
    this.cursorCol = Math.max(0, Math.min(this.cols - 1, snapshot.cursor[1]));
    this.applicationCursorMode = !!snapshot.modes.applicationCursor;
    this.bracketedPasteMode = !!snapshot.modes.bracketedPaste;
    this.autoWrapMode = !!snapshot.modes.autowrap;
    this.mouseTracking = [0, 9, 1000, 1002, 1003].includes(snapshot.modes.mouseTracking) ? snapshot.modes.mouseTracking : 0;
    this.mouseSgr = !!snapshot.modes.mouseSgr;
    this.mainScreen = [];
    this.mainScrollback = null;
    this.markAllVisible();
  }

  // Alternate screen buffer support (xterm DEC private modes 47/1047/1048/1049).
  //
  // enter(save, clear): switch to alt. If save, stash cursor for later restore.
  // If clear, blank the alt buffer on entry.
  // exit(clear, restore): switch back. If clear, blank alt before swap. If
  // restore, put cursor back where it was when we entered.
  //
  // 1049 = enter(save=true, clear=true), exit(clear=true, restore=true).
  // 1047 = enter(save=false, clear=false), exit(clear=true, restore=false).
  //   47  = enter(save=false, clear=false), exit(clear=false, restore=false).

  enterAltScreen(save: boolean, clear: boolean): void {
    this.clearPendingWrap();
    if (this.inAltScreen) {
      if (clear) this.blankBuffer(this.rowsData);
      if (save) {
        this.altReturnRow = this.cursorRow;
        this.altReturnCol = this.cursorCol;
      }
      this.markAllVisible();
      return;
    }
    if (save) {
      this.altReturnRow = this.cursorRow;
      this.altReturnCol = this.cursorCol;
    }
    // Stash main, swap alt in.
    this.mainScreen = this.rowsData;
    this.mainScrollback = this.scrollback;
    this.mainTrimmed = this.trimmed;
    if (this.altScreen.length !== this.rows) this.altScreen = Array.from({ length: this.rows }, () => makeRow(this.cols));
    this.rowsData = this.altScreen;
    this.scrollback = new RingBuffer<Row>(this.maxScrollback);
    this.trimmed = 0;
    this.inAltScreen = true;
    if (clear) this.blankBuffer(this.rowsData);
    this.markAllVisible();
  }

  exitAltScreen(clear: boolean, restore: boolean): void {
    this.clearPendingWrap();
    if (!this.inAltScreen) {
      if (restore) {
        this.withCursorMove(() => {
          this.cursorRow = Math.min(this.rows - 1, Math.max(0, this.altReturnRow));
          this.cursorCol = Math.min(this.cols - 1, Math.max(0, this.altReturnCol));
        });
      }
      return;
    }
    if (clear) this.blankBuffer(this.rowsData);
    // Swap back.
    this.altScreen = this.rowsData;
    this.rowsData = this.mainScreen;
    this.scrollback = this.mainScrollback!;
    this.trimmed = this.mainTrimmed;
    this.mainScreen = [];
    this.mainScrollback = null;
    this.mainTrimmed = 0;
    this.inAltScreen = false;
    if (restore) {
      this.cursorRow = Math.min(this.rows - 1, Math.max(0, this.altReturnRow));
      this.cursorCol = Math.min(this.cols - 1, Math.max(0, this.altReturnCol));
    }
    this.markAllVisible();
  }

  // Save/restore cursor pair used by CSI ?1048. Independent of the buffer swap.
  saveCursorAlt(): void {
    this.altReturnRow = this.cursorRow;
    this.altReturnCol = this.cursorCol;
  }
  restoreCursorAlt(): void {
    this.withCursorMove(() => {
      this.cursorRow = Math.min(this.rows - 1, Math.max(0, this.altReturnRow));
      this.cursorCol = Math.min(this.cols - 1, Math.max(0, this.altReturnCol));
    });
  }

  private blankBuffer(buf: Row[]): void {
    for (let r = 0; r < buf.length; r++) buf[r] = makeRow(this.cols);
  }

  // DECCKM setter. No dirty flag: input-only, renderer doesn't care.
  setApplicationCursorMode(enabled: boolean): void {
    this.applicationCursorMode = enabled;
  }

  setCursorVisible(enabled: boolean): void {
    if (this.cursorVisible === enabled) return;
    this.cursorVisible = enabled;
    this.markRow(this.cursorRow);
  }

  setAutoWrap(enabled: boolean): void {
    this.autoWrapMode = enabled;
    this.clearPendingWrap();
  }

  // Bracketed paste setter. No dirty flag: input-only, renderer doesn't care.
  setBracketedPaste(enabled: boolean): void {
    this.bracketedPasteMode = enabled;
  }

  setMouseTracking(mode: 0 | 9 | 1000 | 1002 | 1003): void {
    this.mouseTracking = mode;
  }

  setMouseSgr(enabled: boolean): void {
    this.mouseSgr = enabled;
  }
}
