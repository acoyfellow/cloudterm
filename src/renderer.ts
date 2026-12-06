// DOM renderer. Pretext-aware measurement. Line virtualization.
//
// Host layout (all inside the mount element):
//   .cloudterm                     position:relative, scrolls via inner viewport
//     .cloudterm-viewport          overflow:auto
//       .cloudterm-sizer           height = totalLines * lineHeight (absolute spacer)
//       .cloudterm-surface         absolute, translated by scrollTop, contains visible line divs
//         .cloudterm-cursor        single long-lived element at surface root
//     textarea.cloudterm-input     offscreen
//
// Each line is a <div class="cloudterm-line"> with absolute top.
// Inside each line, runs of same-styled text are <span>s.
//
// The cursor is a single surface-level <span class="cloudterm-cursor"> that
// never moves out of the DOM. Every paint repositions its top/left/width/
// height. This decouples cursor rendering from line rebuilds: a cursor
// blink or same-line cursor move does not rebuild any line.
//
// Per-line virtualization: only lines whose absolute index lies in the
// viewport (plus overscan) have a div in the DOM. Of those, only lines
// that Grid marked dirty since the last paint are rebuilt. Lines newly
// entering the visible range build regardless (they have no div yet).

import { prepare, layout } from '@chenglou/pretext';
import type { CellAttr } from './parser.js';
import type { RenderLine } from './grid.js';
import { Grid } from './grid.js';
import { wcwidth } from './wcwidth.js';
import type { PredictionBuffer } from './predict.js';

export interface Theme {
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

export const defaultTheme: Theme = {
  background: '#0b0c10',
  foreground: '#e6e8eb',
  cursor: '#7cc4ff',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
  fontSize: 13,
};

// ANSI palette (xterm-ish). 16 colors.
const PALETTE_16 = [
  '#000000', '#cd3131', '#0dbc79', '#e5e510',
  '#2472c8', '#bc3fbc', '#11a8cd', '#e5e5e5',
  '#666666', '#f14c4c', '#23d18b', '#f5f543',
  '#3b8eea', '#d670d6', '#29b8db', '#ffffff',
];

function rgbHex(r: number, g: number, b: number): string {
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function xterm256Color(n: number, palette?: readonly string[]): string {
  if (n < 16) return palette?.[n] ?? PALETTE_16[n]!;
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return rgbHex(v, v, v);
  }
  const i = n - 16;
  const map = [0, 95, 135, 175, 215, 255];
  return rgbHex(map[i / 36 | 0]!, map[i % 36 / 6 | 0]!, map[i % 6]!);
}

const truecolorCache = new Map<number, string>();

function colorOf(n: number, fallback: string, palette?: readonly string[]): string {
  if (n < 0) return fallback;
  if (n & 0x01000000) {
    const cached = truecolorCache.get(n);
    if (cached) return cached;
    const color = rgbHex((n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff);
    if (truecolorCache.size >= 4096) truecolorCache.clear();
    truecolorCache.set(n, color);
    return color;
  }
  if (n < 256) return xterm256Color(n, palette);
  return fallback;
}


function safeLink(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:' || protocol === 'file:' ? value : undefined;
  } catch {
    return undefined;
  }
}


export class DomRenderer {
  host: HTMLElement;
  theme: Theme;
  grid: Grid;

  root: HTMLDivElement;
  viewport: HTMLDivElement;
  sizer: HTMLDivElement;
  surface: HTMLDivElement;
  cursorEl: HTMLSpanElement;
  searchEl: HTMLSpanElement;
  predictLayer: HTMLDivElement;
  searchMatch: { line: number; col: number; length: number } | null = null;

  charWidth = 8;
  lineHeight = 16;
  private stickBottom = true;
  private fitting = false;
  private isProportional = false;
  private measureCtx: CanvasRenderingContext2D | null = null;
  private measureFont = '';
  private themeVersion = 0;

  // Virtualization: track rendered line indexes -> their divs.
  private rendered = new Map<number, HTMLDivElement>();
  private linePool: HTMLDivElement[] = [];
  private overscan: number | null = null;
  private hadPredictions = false;
  private runState = new WeakMap<HTMLElement, { key: string | number; text: string; styled: boolean; linked: boolean }>();
  private lineTop = new WeakMap<HTMLElement, number>();
  private styles = new Map<string, string>();
  private gridCssW1: (string | undefined)[] = [];
  private gridCssW2: (string | undefined)[] = [];
  private attrIds = new WeakMap<CellAttr, number>();
  private nextAttrId = 0;
  private lastTargetHeight = -1;
  private lastVpHeight = 0;
  private lastScrollTop = 0;
  private expectedScrollTop = -1;
  private lastTrimmed = -1;
  private lastFirst = -1;
  private lastLast = -1;
  private lastCursorKey = '';
  private lastSearchKey = '';

  // Optional speculative-echo overlay. When set, paint() rebuilds the overlay
  // layer from this buffer on every frame. Items are small (0-5 typical).
  predictions: PredictionBuffer | null = null;

  constructor(host: HTMLElement, grid: Grid, theme: Theme) {
    this.host = host;
    this.grid = grid;
    this.theme = theme;
    this.root = document.createElement('div');
    this.root.className = 'cloudterm';
    this.viewport = document.createElement('div');
    this.viewport.className = 'cloudterm-viewport';
    this.sizer = document.createElement('div');
    this.sizer.className = 'cloudterm-sizer';
    this.surface = document.createElement('div');
    this.surface.className = 'cloudterm-surface';
    // Single long-lived cursor element. Positioned absolutely at surface
    // root so same-line cursor moves never touch a line div. Styling
    // (color, blend mode) lives in the CSS class.
    this.cursorEl = document.createElement('span');
    this.cursorEl.className = 'cloudterm-cursor';
    this.searchEl = document.createElement('span');
    this.searchEl.className = 'cloudterm-search-match';
    // Prediction overlay lives above lines, below cursor's blend layer. Its
    // children are absolute-positioned ghost glyphs rebuilt every paint.
    this.predictLayer = document.createElement('div');
    this.predictLayer.className = 'cloudterm-predictions';
    this.viewport.appendChild(this.sizer);
    this.viewport.appendChild(this.surface);
    this.surface.appendChild(this.predictLayer);
    this.surface.appendChild(this.searchEl);
    this.surface.appendChild(this.cursorEl);
    this.root.appendChild(this.viewport);
    this.host.appendChild(this.root);

    this.applyTheme();

    this.viewport.addEventListener('scroll', () => {
      if (this.fitting) return;
      const vp = this.viewport;
      const st = vp.scrollTop;
      if (this.expectedScrollTop >= 0 && Math.abs(st - this.expectedScrollTop) < 1.5) {
        this.expectedScrollTop = -1;
        this.lastScrollTop = st;
        return;
      }
      this.expectedScrollTop = -1;
      const atBottom = st + vp.clientHeight >= vp.scrollHeight - this.lineHeight;
      this.stickBottom = atBottom;
      this.lastVpHeight = vp.clientHeight;
      this.lastScrollTop = st;
      this.paint();
    });
  }

  applyTheme(): void {
    const t = this.theme;
    const rs = this.root.style;
    const set = (k: string, v?: string): void => {
      if (v !== undefined) rs.setProperty(k, v);
      else rs.removeProperty(k);
    };
    set('--ct-bg', t.background);
    set('--ct-fg', t.foreground);
    set('--ct-cursor', t.cursor);
    set('--ct-font', t.fontFamily);
    set('--ct-font-size', `${t.fontSize}px`);
    set('--ct-line-height', String(t.lineHeight ?? 1.4));
    set('--ct-selection', t.selection);
    set('--ct-search', t.searchMatch);
    set('--ct-link', t.link);
    const style = t.cursorStyle ?? 'block';
    if (style === 'block') this.cursorEl.removeAttribute('data-style');
    else this.cursorEl.setAttribute('data-style', style);
  }

  setTheme(partial: Partial<Theme>): void {
    this.theme = { ...this.theme, ...partial };
    this.themeVersion++;
    this.styles.clear();
    this.gridCssW1.length = 0;
    this.gridCssW2.length = 0;
    this.lastCursorKey = '';
    this.lastSearchKey = '';
    this.lastTargetHeight = -1;
    this.applyTheme();
    this.measure();
    for (const div of this.rendered.values()) {
      div.style.height = `${this.lineHeight}px`;
    }
    this.grid.dirtyAll = true;
    this.grid.dirty = true;
  }

  measure(): void {
    const mult = this.theme.lineHeight ?? 1.4;
    const font = `${this.theme.fontSize}px ${this.theme.fontFamily}`;
    this.measureFont = font;
    try {
      const prepared = prepare('M', font);
      const r = layout(prepared, 10_000, this.theme.fontSize * mult);
      this.lineHeight = Math.max(
        this.theme.fontSize + 2,
        Math.round(r.height || this.theme.fontSize * mult),
      );
    } catch {
      this.lineHeight = Math.round(this.theme.fontSize * mult);
    }
    if (!this.measureCtx && typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      this.measureCtx = canvas.getContext('2d');
    }
    const ctx = this.measureCtx;
    if (ctx) {
      ctx.font = font;
      const mW = ctx.measureText('M').width;
      const iW = ctx.measureText('i').width;
      this.isProportional = Math.abs(mW - iW) > 0.25;
      const nextWidth = this.isProportional
        ? Math.max(1, ctx.measureText('abcdefghijklmnopqrstuvwxyz0123456789 ').width / 37)
        : Math.max(1, mW);
      if (nextWidth !== this.charWidth) {
        this.charWidth = nextWidth;
        this.gridCssW2.length = 0;
        this.themeVersion++;
      }
    }
  }

  private measureLineX(absLine: number, col: number): number {
    if (!this.isProportional || col <= 0) return col * this.charWidth;
    const line = this.grid.renderLine(absLine);
    const limit = Math.min(col, line.codes.length);
    let text = '';
    for (let i = 0; i < limit; i++) {
      const code = line.needsClear && i >= line.clearStart ? 32 : line.codes[i]!;
      const charCode = code & 0xffff;
      if (charCode === 0) continue;
      text += charCode < 128 ? String.fromCharCode(charCode) : line.strings[charCode - 128]!;
    }
    const div = this.rendered.get(absLine);
    if (div && typeof document !== 'undefined' && typeof document.createRange === 'function') {
      const surfaceLeft = this.surface.getBoundingClientRect().left;
      let remaining = text.length;
      let lastText: Text | null = null;
      let lastLen = 0;
      const caretX = (node: Text, offset: number): number => {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset);
        const rect = range.getBoundingClientRect();
        return rect.height > 0 || rect.left > surfaceLeft ? rect.left - surfaceLeft : -1;
      };
      for (let child = div.firstChild; child; child = child.nextSibling) {
        const textNode = child.nodeType === 3 ? (child as Text) : (child.firstChild as Text | null);
        if (!textNode || textNode.nodeType !== 3) continue;
        const len = textNode.data.length;
        if (remaining <= len) {
          const x = caretX(textNode, remaining);
          if (x >= 0) return x;
        }
        remaining -= len;
        lastText = textNode;
        lastLen = len;
      }
      if (lastText) {
        const x = caretX(lastText, lastLen);
        if (x >= 0) {
          const extraSpaces = Math.max(0, remaining) + Math.max(0, col - limit);
          if (extraSpaces === 0) return x;
          const spaceW = this.measureCtx ? (this.measureCtx.font = this.measureFont, this.measureCtx.measureText(' ').width) : this.charWidth;
          return x + extraSpaces * spaceW;
        }
      }
    }
    if (!this.measureCtx) return col * this.charWidth;
    if (col > limit) text += ' '.repeat(col - limit);
    this.measureCtx.font = this.measureFont;
    return this.measureCtx.measureText(text).width;
  }

  computeGrid(): { cols: number; rows: number } {
    const rect = this.viewport.getBoundingClientRect();
    const w = rect.width - 2;
    const h = rect.height;
    const cols = Math.max(1, Math.floor(w / this.charWidth));
    const rows = Math.max(1, Math.floor(h / this.lineHeight));
    return { cols, rows };
  }

  fit(): boolean {
    const wasSticky = this.stickBottom;
    const prev = { cols: this.grid.cols, rows: this.grid.rows };
    const { cols, rows } = this.computeGrid();
    this.lastVpHeight = this.viewport.clientHeight;
    this.lastTargetHeight = -1;
    if (cols === prev.cols && rows === prev.rows) return false;
    this.fitting = true;
    try {
      this.grid.resize(cols, rows);
    } finally {
      this.fitting = false;
      if (wasSticky) this.stickBottom = true;
    }
    return true;
  }

  paint(): void {
    const total = this.grid.totalLines();
    const targetHeight = total * this.lineHeight;
    const heightChanged = targetHeight !== this.lastTargetHeight;
    const vp = this.viewport;
    let vpHeight = this.lastVpHeight;
    if (vpHeight === 0) {
      vpHeight = vp.clientHeight || this.grid.rows * this.lineHeight;
      this.lastVpHeight = vpHeight;
    }

    let scrollTop = this.lastScrollTop;
    let pendingScrollTop = -1;
    if (heightChanged) {
      this.lastTargetHeight = targetHeight;
      if (this.stickBottom) {
        scrollTop = Math.max(0, targetHeight - vpHeight);
        if (scrollTop !== this.lastScrollTop) {
          pendingScrollTop = scrollTop;
          this.lastScrollTop = scrollTop;
        }
      } else {
        scrollTop = vp.scrollTop;
        this.lastScrollTop = scrollTop;
      }
    } else if (!this.stickBottom) {
      scrollTop = vp.scrollTop;
      this.lastScrollTop = scrollTop;
    }

    const overscan = this.overscan ?? (this.stickBottom ? 0 : this.grid.rows);
    const trimmed = this.grid.trimmed;
    const first = trimmed + Math.max(0, Math.floor(scrollTop / this.lineHeight) - overscan);
    const last = trimmed + Math.min(
      total - 1,
      Math.ceil((scrollTop + vpHeight) / this.lineHeight) + overscan,
    );

    const { dirtyAll, dirtyLines } = this.grid.consumeDirty();

    const sameWindow = first === this.lastFirst && last === this.lastLast && trimmed === this.lastTrimmed;
    if (sameWindow && !dirtyAll && dirtyLines.size <= 8) {
      for (const idx of dirtyLines) {
        if (idx < first || idx > last) continue;
        const existing = this.rendered.get(idx);
        if (existing) this.renderLineInto(existing, this.grid.renderLine(idx));
      }
    } else {
      const reusable: HTMLDivElement[] = [];
      for (const [idx, el] of this.rendered) {
        if (idx < first || idx > last) {
          this.rendered.delete(idx);
          reusable.push(el);
        }
      }

      let firstExistingEl: HTMLDivElement | null = null;
      for (let i = first; i <= last; i++) {
        const el = this.rendered.get(i);
        if (el) {
          firstExistingEl = el;
          break;
        }
      }

      const inPlaceAll = firstExistingEl === null && reusable.length > 0;
      let reuseIdx = 0;

      for (let i = first; i <= last; i++) {
        const existing = this.rendered.get(i);
        const topPx = (i - trimmed) * this.lineHeight;
        const mustRebuild = dirtyAll || dirtyLines.has(i);
        if (existing) {
          if (this.lineTop.get(existing) !== topPx) {
            existing.style.top = `${topPx}px`;
            this.lineTop.set(existing, topPx);
          }
          if (mustRebuild) {
            this.renderLineInto(existing, this.grid.renderLine(i));
          }
          continue;
        }
        const reused = reuseIdx < reusable.length ? reusable[reuseIdx++] : undefined;
        const div = reused ?? this.linePool.pop() ?? document.createElement('div');
        if (!reused) {
          div.className = 'cloudterm-line';
          div.style.height = `${this.lineHeight}px`;
        }
        if (this.lineTop.get(div) !== topPx) {
          div.style.top = `${topPx}px`;
          this.lineTop.set(div, topPx);
        }
        this.renderLineInto(div, this.grid.renderLine(i));
        if (!(reused && inPlaceAll)) {
          if (firstExistingEl && i < this.lastFirst) {
            this.surface.insertBefore(div, firstExistingEl);
          } else {
            this.surface.appendChild(div);
          }
        }
        this.rendered.set(i, div);
      }
      for (let k = reuseIdx; k < reusable.length; k++) {
        const leftover = reusable[k]!;
        leftover.remove();
        if (this.linePool.length < this.grid.rows * 4) this.linePool.push(leftover);
      }
      this.lastFirst = first;
      this.lastLast = last;
      this.lastTrimmed = trimmed;
    }

    this.paintPredictions();
    this.positionCursor();
    this.positionSearchMatch();

    if (heightChanged) {
      this.sizer.style.height = `${targetHeight}px`;
      if (pendingScrollTop >= 0) {
        this.expectedScrollTop = pendingScrollTop;
        vp.scrollTop = pendingScrollTop;
      }
    }
  }

  setSearchMatch(match: { line: number; col: number; length: number } | null): void {
    this.searchMatch = match;
    this.positionSearchMatch();
  }

  private placeBox(el: HTMLElement, top: number, left: number, width: number, height: number): void {
    const s = el.style;
    s.top = `${top}px`;
    s.left = `${left}px`;
    s.width = `${width}px`;
    s.height = `${height}px`;
  }

  private positionSearchMatch(): void {
    const match = this.searchMatch;
    if (!match) {
      if (this.lastSearchKey !== '') {
        this.lastSearchKey = '';
        this.searchEl.style.display = 'none';
      }
      return;
    }
    const top = (match.line - this.grid.trimmed) * this.lineHeight;
    const left = this.measureLineX(match.line, match.col);
    const width = this.isProportional
      ? Math.max(this.charWidth, this.measureLineX(match.line, match.col + match.length) - left)
      : match.length * this.charWidth;
    const key = `${top}:${left}:${width}:${this.lineHeight}`;
    if (key === this.lastSearchKey) return;
    this.lastSearchKey = key;
    this.searchEl.style.display = 'block';
    this.placeBox(this.searchEl, top, left, width, this.lineHeight);
  }

  private positionCursor(): void {
    if (!this.grid.cursorVisible) {
      if (this.lastCursorKey !== 'off') {
        this.lastCursorKey = 'off';
        this.cursorEl.style.display = 'none';
      }
      return;
    }
    let row = this.grid.cursorRow;
    let col = this.grid.cursorCol;
    const latest = this.latestCursorPrediction();
    if (latest) {
      row = latest.row;
      col = latest.col;
    }
    const cursorAbs = this.grid.trimmed + this.grid.scrollback.length + row;
    const style = this.theme.cursorStyle ?? 'block';
    const top = (cursorAbs - this.grid.trimmed) * this.lineHeight + (style === 'underline' ? this.lineHeight - 2 : 0);
    const left = this.measureLineX(cursorAbs, col);
    const width = style === 'bar' ? 2 : this.charWidth;
    const height = style === 'underline' ? 2 : this.lineHeight;
    const key = `${top}:${left}:${width}:${height}`;
    if (key === this.lastCursorKey) return;
    this.lastCursorKey = key;
    this.cursorEl.style.display = '';
    this.placeBox(this.cursorEl, top, left, width, height);
  }

  private latestCursorPrediction(): { row: number; col: number } | null {
    if (!this.predictions) return null;
    let last: { row: number; col: number } | null = null;
    for (const p of this.predictions.iter()) {
      if (p.kind === 'cursor') last = { row: p.row, col: p.col };
    }
    return last;
  }

  private paintPredictions(): void {
    const predictions = this.predictions;
    const hasPredictions = predictions !== null && predictions.size > 0;
    if (!hasPredictions && !this.hadPredictions) return;
    this.predictLayer.textContent = '';
    this.hadPredictions = hasPredictions;
    if (!predictions || !hasPredictions) return;
    const scrollbackLen = this.grid.scrollback.length;
    for (const p of predictions.iter()) {
      if (p.kind !== 'print') continue;
      // Skip predictions that would land outside the current grid shape
      // (resize could have shrunk us below the prediction column).
      if (p.col < 0 || p.col >= this.grid.cols) continue;
      if (p.row < 0 || p.row >= this.grid.rows) continue;
      // If the authoritative cell already matches the prediction, there is
      // no visual benefit to the overlay (and a risk of subpixel ghosting).
      const line = this.grid.screen[p.row];
      if (line && line[p.col] && line[p.col]!.ch === p.ch) continue;
      const abs = this.grid.trimmed + scrollbackLen + p.row;
      const span = document.createElement('span');
      span.className = 'cloudterm-predict';
      span.style.top = `${(abs - this.grid.trimmed) * this.lineHeight}px`;
      span.style.left = `${this.measureLineX(abs, p.col)}px`;
      span.style.width = `${this.charWidth}px`;
      span.style.height = `${this.lineHeight}px`;
      span.textContent = p.ch;
      this.predictLayer.appendChild(span);
    }
  }

  private renderLineInto(div: HTMLDivElement, line: RenderLine): void {
    const codes = line.codes;
    const attrs = line.attrs;
    const strings = line.strings;
    const needsClear = line.needsClear;
    const clearStart = line.clearStart;
    const charMask = 0xffff;
    let end = needsClear ? clearStart : codes.length;
    while (end > 0) {
      const code = codes[end - 1]!;
      const ch = code & charMask;
      const attr = attrs[code >>> 16]!;
      if ((ch === 0 || ch === 32) && attr.bg < 0 && !attr.reverse && !attr.underline && !attr.link) end--;
      else break;
    }
    if (end === 0) {
      if (div.firstChild) div.textContent = '';
      return;
    }
    let child = div.firstElementChild as HTMLElement | null;
    const emit = (text: string, attrId: number, width: number): void => {
      const attr = attrs[attrId]!;
      const link = safeLink(attr.link);
      const tagName = link ? 'A' : 'SPAN';
      let element: HTMLElement;
      if (child) {
        const next = child.nextElementSibling as HTMLElement | null;
        if (child.tagName === tagName) {
          element = child;
        } else {
          element = document.createElement(tagName.toLowerCase());
          child.replaceWith(element);
        }
        child = next;
      } else {
        element = document.createElement(tagName.toLowerCase());
        div.appendChild(element);
      }
      this.emitRun(element, text, attr, width, link, attrId);
    };
    let runAttrId = -1;
    let runBuf = '';
    for (let i = 0; i < end; i++) {
      const code = codes[i]!;
      const charCode = code & charMask;
      if (charCode === 0) continue;
      const attrId = code >>> 16;
      const ch = charCode < 128 ? String.fromCharCode(charCode) : strings[charCode - 128]!;
      const next = charCode >= 128 && i + 1 < codes.length && !(needsClear && i + 1 >= clearStart) ? codes[i + 1]! & charMask : 32;
      if (next === 0 && wcwidth(ch) === 2) {
        if (runBuf) {
          emit(runBuf, runAttrId, 1);
          runBuf = '';
          runAttrId = -1;
        }
        emit(ch, attrId, 2);
      } else if (attrId === runAttrId) {
        runBuf += ch;
      } else {
        if (runBuf) emit(runBuf, runAttrId, 1);
        runAttrId = attrId;
        runBuf = ch;
      }
    }
    if (runBuf) emit(runBuf, runAttrId, 1);
    while (child) {
      const next = child.nextElementSibling as HTMLElement | null;
      child.remove();
      child = next;
    }
  }

  private emitRun(element: HTMLElement, text: string, attr: CellAttr, width = 1, link = safeLink(attr.link), attrId = -1): void {
    const state = this.runState.get(element);
    let styled = state?.styled ?? false;
    let linked = state?.linked ?? false;
    let key: string | number;
    let style: string | undefined;

    if (attrId >= 0) {
      key = (this.themeVersion * 262144) + (attrId << 1) + (width === 2 ? 1 : 0);
      if (!state || state.key !== key) {
        const arr = width === 2 ? this.gridCssW2 : this.gridCssW1;
        style = arr[attrId];
        if (style === undefined) {
          style = this.buildCss(attr, width);
          arr[attrId] = style;
        }
      }
    } else {
      let id = this.attrIds.get(attr);
      if (id === undefined) {
        id = this.nextAttrId++;
        this.attrIds.set(attr, id);
      }
      key = `${this.themeVersion}:d${id}:${width}:${this.charWidth}`;
      if (!state || state.key !== key) {
        style = this.styles.get(key);
        if (style === undefined) {
          style = this.buildCss(attr, width);
          this.styles.set(key, style);
        }
      }
    }

    if (style !== undefined) {
      if (style) {
        element.setAttribute('style', style);
        styled = true;
      } else if (styled) {
        element.removeAttribute('style');
        styled = false;
      }
      if (link) {
        element.className = 'cloudterm-link';
        element.setAttribute('href', link);
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer');
        linked = true;
      } else if (linked) {
        element.className = '';
        for (const a of ['href', 'target', 'rel']) element.removeAttribute(a);
        linked = false;
      }
    }
    if (!state || state.text !== text) {
      const first = element.firstChild;
      if (first && first.nodeType === 3 && element.childNodes.length === 1) {
        (first as Text).data = text;
      } else {
        element.textContent = text;
      }
    }
    if (state) {
      state.key = key;
      state.text = text;
      state.styled = styled;
      state.linked = linked;
    } else {
      this.runState.set(element, { key, text, styled, linked });
    }
  }

  private buildCss(attr: CellAttr, width: number): string {
    let fg = attr.fg;
    let bg = attr.bg;
    if (attr.reverse) {
      const t = fg;
      fg = bg;
      bg = t;
    }
    const pal = this.theme.palette;
    const revBg = this.theme.background === 'transparent' ? '#ffffff' : 'var(--ct-bg)';
    const fgColor = colorOf(fg, attr.reverse ? revBg : 'var(--ct-fg)', pal);
    const bgColor = colorOf(bg, attr.reverse ? 'var(--ct-fg)' : 'transparent', pal);
    let s = '';
    if (fgColor !== 'var(--ct-fg)') s += `color:${fgColor};`;
    if (bgColor !== 'transparent') s += `background:${bgColor};`;
    if (attr.bold) s += 'font-weight:bold;';
    if (attr.italic) s += 'font-style:italic;';
    if (attr.underline) s += 'text-decoration:underline;';
    if (width === 2) s += `display:inline-block;width:${this.charWidth * 2}px;`;
    return s;
  }

  scrollToLine(line: number): void {
    const vp = this.viewport;
    const top = (line - this.grid.trimmed) * this.lineHeight;
    const target = Math.max(0, top - Math.max(0, vp.clientHeight - this.lineHeight) / 2);
    const bottom = Math.max(0, vp.scrollHeight - vp.clientHeight);
    this.stickBottom = target >= bottom;
    vp.scrollTop = Math.min(target, bottom);
    this.paint();
  }

  scrollToBottom(): void {
    this.stickBottom = true;
    this.paint();
  }

  destroy(): void {
    this.rendered.clear();
    this.root.remove();
  }
}
