import { prepare, layout } from '@chenglou/pretext';
import type { CellAttr } from './parser.js';
import type { RenderLine } from './grid.js';
import { Grid } from './grid.js';
import type { PredictionBuffer } from './predict.js';

export interface AutoHeightOptions {
  minRows?: number;
  maxRows?: number;
}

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

const HEX2: readonly string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const XTERM_256: readonly string[] = Array.from({ length: 256 }, (_, n) => {
  if (n < 16) return PALETTE_16[n]!;
  if (n >= 232) {
    const v = HEX2[8 + (n - 232) * 10]!;
    return '#' + v + v + v;
  }
  const i = n - 16;
  const m = [0, 95, 135, 175, 215, 255];
  return '#' + HEX2[m[i / 36 | 0]!]! + HEX2[m[i % 36 / 6 | 0]!]! + HEX2[m[i % 6]!]!;
});

function colorOf(n: number, fallback: string, palette?: readonly string[]): string {
  if (n < 0) return fallback;
  if (n & 0x01000000) {
    return '#' + HEX2[(n >> 16) & 0xff]! + HEX2[(n >> 8) & 0xff]! + HEX2[n & 0xff]!;
  }
  if (n < 16) return palette?.[n] ?? PALETTE_16[n]!;
  if (n < 256) return XTERM_256[n]!;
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
  thumb: HTMLDivElement;
  surface: HTMLDivElement;
  linesEl: HTMLDivElement;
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
  private lastAttrEpoch = 0;

  // Virtualization: track rendered line indexes -> their divs.
  private rendered = new Map<number, HTMLDivElement>();
  private linePool: HTMLDivElement[] = [];
  private overscan: number | null = null;
  private hadPredictions = false;
  private runState = new WeakMap<HTMLElement, { key: string | number; text: string; styled: boolean; linked: boolean }>();
  private lineTop = new WeakMap<HTMLElement, number>();
  private gridCssW1: (readonly string[] | null | undefined)[] = [];
  private gridCssWide = new Map<number, readonly string[] | null>();
  private lastTargetHeight = -1;
  private lastVpHeight = 0;
  private lastScrollTop = 0;
  private scrollPos = 0;
  private lastThumbKey = '';
  private lastLinesY = Number.NaN;
  private lastTrimmed = -1;
  private lastPaintedScrollTop = -1;
  private lastFirst = -1;
  private lastLast = -1;
  private lastCursorKey = '';
  private lastSearchKey = '';

  // Optional speculative-echo overlay. When set, paint() rebuilds the overlay
  // layer from this buffer on every frame. Items are small (0-5 typical).
  predictions: PredictionBuffer | null = null;
  private stripDivs = new WeakSet<HTMLDivElement>();
  private stripText = new WeakMap<HTMLDivElement, string>();
  autoHeight: AutoHeightOptions | null = null;
  private lastAutoHeightPx = -1;

  constructor(host: HTMLElement, grid: Grid, theme: Theme) {
    this.host = host;
    this.grid = grid;
    this.theme = theme;
    const el = <K extends keyof HTMLElementTagNameMap>(t: K, c: string) => {
      const n = document.createElement(t);
      n.className = c;
      return n;
    };
    this.root = el('div', 'cloudterm');
    this.viewport = el('div', 'cloudterm-viewport');
    this.thumb = el('div', 'cloudterm-thumb');
    this.surface = el('div', 'cloudterm-surface');
    this.linesEl = el('div', 'cloudterm-lines');
    this.cursorEl = el('span', 'cloudterm-cursor');
    this.searchEl = el('span', 'cloudterm-search-match');
    this.predictLayer = el('div', 'cloudterm-predictions');
    this.surface.append(this.linesEl, this.predictLayer, this.searchEl, this.cursorEl);
    this.viewport.append(this.surface, this.thumb);
    this.root.appendChild(this.viewport);

    const maxScroll = () => Math.max(0, this.grid.totalLines() * this.lineHeight - (this.lastVpHeight || this.viewport.clientHeight || this.grid.rows * this.lineHeight));
    const clampScroll = (v: number) => Math.max(0, Math.min(maxScroll(), Number(v) || 0));
    const userScroll = (v: number) => {
      const next = clampScroll(v);
      this.scrollPos = this.lastScrollTop = next;
      this.stickBottom = next >= maxScroll() - 2;
      this.paint();
    };
    Object.defineProperties(this.viewport, {
      scrollHeight: {
        configurable: true,
        get: () => Math.max(this.lastVpHeight || this.viewport.clientHeight, this.grid.totalLines() * this.lineHeight),
      },
      scrollTop: {
        configurable: true,
        get: () => this.scrollPos,
        set: (v: number) => { this.scrollPos = this.lastScrollTop = clampScroll(v); },
      },
    });

    this.viewport.addEventListener('wheel', (e) => {
      if (this.grid.mouseTracking || e.ctrlKey || maxScroll() <= 0) return;
      e.preventDefault();
      userScroll(this.scrollPos + e.deltaY);
    }, { passive: false });

    this.thumb.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const y0 = e.clientY;
      const s0 = this.scrollPos;
      const vpH = this.lastVpHeight || this.viewport.clientHeight || this.grid.rows * this.lineHeight;
      const max = Math.max(1, maxScroll());
      const track = Math.max(1, vpH - Math.max(24, Math.round((vpH / (vpH + max)) * vpH)));
      const move = (mv: MouseEvent) => userScroll(s0 + ((mv.clientY - y0) / track) * max);
      const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
      addEventListener('mousemove', move);
      addEventListener('mouseup', up);
    });

    this.host.appendChild(this.root);

    this.applyTheme();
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
    this.gridCssW1.length = 0;
    this.gridCssWide.clear();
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
    if (this.viewport.offsetWidth > this.viewport.clientWidth) {
      this.surface.style.right = `${this.viewport.offsetWidth - this.viewport.clientWidth}px`;
    }
    this.root.style.setProperty('--ct-row-h', `${this.lineHeight}px`);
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
        this.gridCssWide.clear();
        this.themeVersion++;
      }
    }
  }

  private measureLineX(absLine: number, col: number): number {
    if (!this.isProportional || col <= 0 || !this.measureCtx) return col * this.charWidth;
    const line = this.grid.renderLine(absLine);
    const limit = Math.min(col, line.codes.length);
    let text = '';
    for (let i = 0; i < limit; i++) {
      const code = line.needsClear && i >= line.clearStart ? 32 : line.codes[i]!;
      const charCode = code & 0xffff;
      if (charCode === 0) continue;
      text += charCode < 128 ? String.fromCharCode(charCode) : line.strings[charCode - 128]!;
    }
    if (col > limit) text += ' '.repeat(col - limit);
    this.measureCtx.font = this.measureFont;
    return this.measureCtx.measureText(text).width;
  }

  computeGrid(): { cols: number; rows: number } {
    const rect = this.root.getBoundingClientRect();
    const w = rect.width - 2;
    const h = rect.height;
    const cols = w > 0 ? Math.max(1, Math.floor(w / this.charWidth)) : this.grid.cols;
    const rows = this.autoHeight
      ? Math.max(1, this.autoHeight.maxRows ?? this.grid.rows)
      : h > 0
        ? Math.max(1, Math.floor(h / this.lineHeight))
        : 1;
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
    if (this.lastAttrEpoch !== this.grid.attrEpoch) {
      this.lastAttrEpoch = this.grid.attrEpoch;
      this.themeVersion++;
      this.gridCssW1.length = 0;
      this.gridCssWide.clear();
      this.grid.dirtyAll = true;
    }
    const total = this.grid.totalLines();
    let contentLines = total;
    const vp = this.viewport;
    let vpHeight = this.lastVpHeight;
    if (vpHeight === 0) {
      vpHeight = vp.clientHeight || this.grid.rows * this.lineHeight;
      this.lastVpHeight = vpHeight;
    }

    if (this.autoHeight) {
      const minR = Math.max(1, this.autoHeight.minRows ?? 1);
      const maxR = Math.max(minR, this.autoHeight.maxRows ?? 24);
      const used = this.grid.usedLineCount();
      contentLines = Math.max(minR, used);
      const desiredRows = Math.min(maxR, contentLines);
      const desiredPx = desiredRows * this.lineHeight;
      if (desiredPx !== this.lastAutoHeightPx) {
        this.lastAutoHeightPx = desiredPx;
        this.host.style.height = `${desiredPx}px`;
        this.lastVpHeight = desiredPx;
        vpHeight = desiredPx;
      }
    }

    const targetHeight = contentLines * this.lineHeight;
    const heightChanged = targetHeight !== this.lastTargetHeight;

    let scrollTop = this.lastScrollTop;
    if (heightChanged) this.lastTargetHeight = targetHeight;
    if (this.stickBottom) {
      scrollTop = Math.max(0, targetHeight - vpHeight);
      if (scrollTop !== this.lastScrollTop || vp.scrollTop !== scrollTop) {
        this.fitting = true;
        vp.scrollTop = scrollTop;
        this.fitting = false;
      }
      this.scrollPos = scrollTop;
      this.lastScrollTop = scrollTop;
    } else {
      scrollTop = vp.scrollTop;
      this.scrollPos = scrollTop;
      this.lastScrollTop = scrollTop;
    }

    const maxScroll = targetHeight - vpHeight;
    if (maxScroll <= 0) {
      if (this.lastThumbKey !== '') {
        this.lastThumbKey = '';
        this.thumb.style.display = 'none';
      }
    } else {
      const th = Math.max(24, Math.round((vpHeight / targetHeight) * vpHeight));
      const ty = Math.round((scrollTop / maxScroll) * (vpHeight - th));
      const key = `${ty}:${th}`;
      if (key !== this.lastThumbKey) {
        if (!this.lastThumbKey) this.thumb.style.display = 'block';
        this.lastThumbKey = key;
        this.thumb.style.transform = `translateY(${ty}px) scaleY(${(th / vpHeight).toFixed(4)})`;
      }
    }

    const overscan = this.overscan ?? (this.stickBottom ? 0 : this.grid.rows);
    const trimmed = this.grid.trimmed;
    const first = trimmed + Math.max(0, Math.floor(scrollTop / this.lineHeight) - overscan);
    const last = trimmed + Math.min(
      total - 1,
      Math.ceil((scrollTop + vpHeight) / this.lineHeight) + overscan,
    );

    const { dirtyAll, dirtyLines } = this.grid.consumeDirty();

    const sameWindow = first === this.lastFirst && last === this.lastLast && trimmed === this.lastTrimmed && scrollTop === this.lastPaintedScrollTop;
    if (sameWindow && !dirtyAll && dirtyLines.size <= 8) {
      for (const idx of dirtyLines) {
        if (idx < first || idx > last) continue;
        const existing = this.rendered.get(idx);
        if (existing) this.renderLineInto(existing, this.grid.renderLine(idx), idx);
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
      const firstTop = (first - trimmed) * this.lineHeight - scrollTop;
      if (firstTop !== this.lastLinesY) {
        this.lastLinesY = firstTop;
        this.linesEl.style.transform = firstTop ? `translateY(${firstTop}px)` : '';
      }

      for (let i = first; i <= last; i++) {
        const existing = this.rendered.get(i);
        const topPx = (i - trimmed) * this.lineHeight - scrollTop;
        const mustRebuild = dirtyAll || dirtyLines.has(i);
        if (existing) {
          if (this.lineTop.get(existing) !== topPx) {
            existing.style.top = `${topPx}px`;
            this.lineTop.set(existing, topPx);
          }
          if (mustRebuild) {
            this.renderLineInto(existing, this.grid.renderLine(i), i);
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
        this.renderLineInto(div, this.grid.renderLine(i), i);
        if (!(reused && inPlaceAll)) {
          if (firstExistingEl && i < this.lastFirst) {
            this.linesEl.insertBefore(div, firstExistingEl);
          } else {
            this.linesEl.appendChild(div);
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
      this.lastPaintedScrollTop = scrollTop;
    }

    this.paintPredictions();
    this.positionCursor();
    this.positionSearchMatch();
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
    const top = (match.line - this.grid.trimmed) * this.lineHeight - this.lastScrollTop;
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
    const top = (cursorAbs - this.grid.trimmed) * this.lineHeight - this.lastScrollTop + (style === 'underline' ? this.lineHeight - 2 : 0);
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
      span.style.top = `${(abs - this.grid.trimmed) * this.lineHeight - this.lastScrollTop}px`;
      span.style.left = `${this.measureLineX(abs, p.col)}px`;
      span.style.width = `${this.charWidth}px`;
      span.style.height = `${this.lineHeight}px`;
      span.textContent = p.ch;
      this.predictLayer.appendChild(span);
    }
  }

  private renderLineInto(div: HTMLDivElement, line: RenderLine, absLine = -1): void {
    if (this.grid.hasBlocks && absLine >= 0) {
      const info = this.grid.blockInfoAt(absLine);
      if (info) {
        div.dataset.blockId = String(info.id);
        div.dataset.blockRole = info.role;
        if (info.exitCode !== null) div.dataset.exitCode = String(info.exitCode);
        else delete div.dataset.exitCode;
      } else if (div.dataset.blockId !== undefined) {
        delete div.dataset.blockId;
        delete div.dataset.blockRole;
        delete div.dataset.exitCode;
      }
    }
    const codes = line.codes;
    const attrs = line.attrs;
    const strings = line.strings;
    const stringWidths = line.stringWidths;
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
      if (this.stripDivs.has(div)) this.clearStrip(div);
      if (div.firstChild) div.textContent = '';
      return;
    }
    if (strings.length > 0 && this.tryRenderHalfBlockStrip(div, codes, attrs, strings, end)) {
      return;
    }
    if (this.stripDivs.has(div)) {
      this.clearStrip(div);
      div.textContent = '';
    }
    let node: ChildNode | null = div.firstChild;
    let runIndex = 0;
    const emit = (text: string, attrId: number, width: number): void => {
      const next = node ? node.nextSibling : null;
      if (attrId === 0 && width === 1 && runIndex++ > 0) {
        if (node?.nodeType === 3) {
          if ((node as Text).data !== text) (node as Text).data = text;
        } else {
          const tn = document.createTextNode(text);
          if (node) div.replaceChild(tn, node);
          else div.appendChild(tn);
        }
        node = next;
        return;
      }
      const attr = attrs[attrId]!;
      const link = safeLink(attr.link);
      const tagName = link ? 'A' : 'SPAN';
      let element: HTMLElement;
      if (node?.nodeType === 1 && (node as HTMLElement).tagName === tagName) {
        element = node as HTMLElement;
      } else {
        element = document.createElement(tagName.toLowerCase());
        if (node) div.replaceChild(element, node);
        else div.appendChild(element);
      }
      node = next;
      this.emitRun(element, text, attr, width, link, attrId);
    };
    let runAttrId = -1;
    let runMode = 1;
    let runWideCols = 0;
    let runBuf = '';
    const flushRun = (): void => {
      if (!runBuf) return;
      emit(runBuf, runAttrId, runMode === 2 ? -runWideCols : runMode);
      runBuf = '';
      runAttrId = -1;
      runWideCols = 0;
    };
    for (let i = 0; i < end; i++) {
      const code = codes[i]!;
      const charCode = code & charMask;
      if (charCode === 0) continue;
      const attrId = code >>> 16;
      const ch = charCode < 128 ? String.fromCharCode(charCode) : strings[charCode - 128]!;
      const next = charCode >= 128 && i + 1 < codes.length && !(needsClear && i + 1 >= clearStart) ? codes[i + 1]! & charMask : 32;
      const isWide = charCode >= 128 && next === 0 && stringWidths[charCode - 128] === 2;
      const mode = isWide ? 2 : 1;
      if (attrId === runAttrId && mode === runMode) {
        runBuf += ch;
        if (isWide) runWideCols += 2;
      } else {
        flushRun();
        runAttrId = attrId;
        runMode = mode;
        runBuf = ch;
        runWideCols = isWide ? 2 : 0;
      }
    }
    flushRun();
    while (node) {
      const next = node.nextSibling;
      div.removeChild(node);
      node = next;
    }
  }

  private clearStrip(div: HTMLDivElement): void {
    this.stripDivs.delete(div);
    this.stripText.delete(div);
    div.removeAttribute('style');
    div.style.height = `${this.lineHeight}px`;
    const top = this.lineTop.get(div);
    if (top !== undefined) div.style.top = `${top}px`;
  }

  private tryRenderHalfBlockStrip(
    div: HTMLDivElement,
    codes: Uint32Array,
    attrs: readonly CellAttr[],
    strings: readonly string[],
    end: number,
  ): boolean {
    let hasHalf = false;
    for (let i = 0; i < end; i++) {
      const code = codes[i]!;
      const ch = code & 0xffff;
      const a = attrs[code >>> 16]!;
      if (a.link || a.underline) return false;
      if (ch === 32 || ch === 0) continue;
      if (ch < 128) return false;
      const s = strings[ch - 128]!;
      if (s !== '\u2580' && s !== '\u2584') return false;
      hasHalf = true;
    }
    if (!hasHalf) return false;

    let rowText = '';
    const stops = ['', ''];
    const cur = ['', ''];
    const start = [0, 0];
    const any = [false, false];

    for (let i = 0; i < end; i++) {
      const code = codes[i]!;
      const ch = code & 0xffff;
      const [fgC, bgC] = this.attrColors(attrs[code >>> 16]!);
      const s = ch >= 128 ? strings[ch - 128]! : ' ';
      rowText += s;
      for (let k = 0; k < 2; k++) {
        const c = (k === 0 ? s === '\u2580' : s === '\u2584') ? fgC : bgC;
        if (c !== 'transparent') any[k] = true;
        if (i === 0) cur[k] = c;
        else if (c !== cur[k]) {
          stops[k] += `${stops[k] ? ',' : ''}${cur[k]} ${start[k]}ch ${i}ch`;
          cur[k] = c;
          start[k] = i;
        }
      }
    }
    const grad = (k: number) =>
      any[k] ? `linear-gradient(to right,${stops[k] ? stops[k] + ',' : ''}${cur[k]} ${start[k]}ch ${end}ch,transparent ${end}ch)` : 'none';

    const st = div.style;
    if (!this.stripDivs.has(div)) {
      this.stripDivs.add(div);
      st.color = 'transparent';
      st.backgroundRepeat = 'no-repeat';
      st.backgroundPosition = '0 0,0 100%';
      st.backgroundSize = '100% 50%,100% 50%';
    }
    st.backgroundImage = `${grad(0)},${grad(1)}`;

    if (this.stripText.get(div) !== rowText) {
      const first = div.firstChild;
      if (first && first.nodeType === 3 && div.childNodes.length === 1) {
        (first as Text).data = rowText;
      } else {
        div.textContent = rowText;
      }
      this.stripText.set(div, rowText);
    }
    return true;
  }

  private emitRun(element: HTMLElement, text: string, attr: CellAttr, width: number, link: string | undefined, attrId: number): void {
    const state = this.runState.get(element);
    let styled = state?.styled ?? false;
    let linked = state?.linked ?? false;
    let key: string | number;
    let style: readonly string[] | null | undefined;

    if (width < 0) {
      const wKey = (attrId << 8) | -width;
      key = (this.themeVersion * 16777216) + wKey;
      if (!state || state.key !== key) {
        style = this.gridCssWide.get(wKey);
        if (style === undefined) {
          style = this.buildCss(attr, width);
          this.gridCssWide.set(wKey, style);
        }
      }
    } else {
      key = attrId >= 0 ? (this.themeVersion * 1048576) + attrId : -1;
      if (!state || key < 0 || state.key !== key) {
        if (attrId >= 0) {
          style = this.gridCssW1[attrId];
          if (style === undefined) {
            style = this.buildCss(attr, 1);
            this.gridCssW1[attrId] = style;
          }
        } else {
          style = this.buildCss(attr, 1);
        }
      }
    }

    if (style !== undefined) {
      if (style) {
        const st = element.style;
        if (styled) {
          st.color = "";
          st.background = "";
        }
        if (style[0]) st.color = style[0];
        if (style[1]) st.background = style[1];
        st.fontWeight = style[2]!;
        st.fontStyle = style[3]!;
        st.textDecoration = style[4]!;
        st.display = style[5]!;
        st.width = style[6]!;
        styled = true;
      } else if (styled) {
        element.removeAttribute('style');
        styled = false;
      }
      if (link) {
        element.className = 'cloudterm-link';
        for (const [a, v] of [['href', link], ['target', '_blank'], ['rel', 'noopener noreferrer']] as const) element.setAttribute(a, v);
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

  private attrColors(attr: CellAttr): [string, string] {
    const fg = attr.reverse ? attr.bg : attr.fg;
    const bg = attr.reverse ? attr.fg : attr.bg;
    const pal = this.theme.palette;
    const revBg = this.theme.background === 'transparent' ? '#ffffff' : 'var(--ct-bg)';
    return [
      colorOf(fg, attr.reverse ? revBg : 'var(--ct-fg)', pal),
      colorOf(bg, attr.reverse ? 'var(--ct-fg)' : 'transparent', pal),
    ];
  }

  private buildCss(attr: CellAttr, width: number): readonly string[] | null {
    const [fgColor, bgColor] = this.attrColors(attr);
    const c = fgColor !== 'var(--ct-fg)' ? fgColor : '';
    const b = bgColor !== 'transparent' ? bgColor : '';
    const fw = attr.bold ? 'bold' : '';
    const fs = attr.italic ? 'italic' : '';
    const td = attr.underline ? 'underline' : '';
    const wide = width === 2 || width < 0;
    const d = wide ? 'inline-block' : '';
    const w = wide ? `${this.charWidth * (width < 0 ? -width : 2)}px` : '';
    return c || b || fw || fs || td || d ? [c, b, fw, fs, td, d, w] : null;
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
