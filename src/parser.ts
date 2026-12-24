// ANSI parser. CSI state machine, OSC capture, SGR to cell attrs.
// Intentionally minimal: covers the subset listed in the cloudterm spec.

export interface CellAttr {
  fg: number; // -1 = default, 0-15 basic, 16-255 xterm 256, 0x01000000|rgb for truecolor
  bg: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  reverse: boolean;
  link?: string;
}

export function defaultAttr(): CellAttr {
  return { fg: -1, bg: -1, bold: false, italic: false, underline: false, reverse: false };
}

export const DEFAULT_ATTR: CellAttr = Object.freeze(defaultAttr());

const cache = new Map<string, CellAttr>();
const colorCache = new Map<number, CellAttr>();

function cachedColorAttr(kind: number, color: number): CellAttr {
  if (color === -1 && kind < 2) return DEFAULT_ATTR;
  const key = kind * 0x4000000 + color;
  let existing = colorCache.get(key);
  if (!existing) {
    if (colorCache.size >= 8192) colorCache.clear();
    existing = {
      fg: kind === 1 ? -1 : color,
      bg: kind === 1 ? color : -1,
      bold: kind === 2,
      italic: false,
      underline: false,
      reverse: false,
    };
    colorCache.set(key, existing);
  }
  return existing;
}

const PAIR_CACHE_SIZE = 512;
const pairFg = new Int32Array(PAIR_CACHE_SIZE).fill(-2);
const pairBg = new Int32Array(PAIR_CACHE_SIZE).fill(-2);
const pairAttr: (CellAttr | undefined)[] = new Array(PAIR_CACHE_SIZE);

function plainPairAttr(fg: number, bg: number): CellAttr {
  if (bg === -1) return cachedColorAttr(0, fg);
  if (fg === -1) return cachedColorAttr(1, bg);
  const slot = ((fg * 2654435761) ^ (bg * 2246822519)) & (PAIR_CACHE_SIZE - 1);
  if (pairFg[slot] === fg && pairBg[slot] === bg) return pairAttr[slot]!;
  const a: CellAttr = { fg, bg, bold: false, italic: false, underline: false, reverse: false };
  pairFg[slot] = fg;
  pairBg[slot] = bg;
  pairAttr[slot] = a;
  return a;
}

function canonicalAttr(attr: CellAttr): CellAttr {
  if (!attr.italic && !attr.underline && !attr.reverse && attr.link === undefined) {
    if (!attr.bold && attr.bg === -1) return cachedColorAttr(0, attr.fg);
    if (!attr.bold && attr.fg === -1) return cachedColorAttr(1, attr.bg);
    if (attr.bold && attr.bg === -1) return cachedColorAttr(2, attr.fg);
    if (!attr.bold) return plainPairAttr(attr.fg, attr.bg);
  }
  const key = `${attr.fg},${attr.bg},${+attr.bold}${+attr.italic}${+attr.underline}${+attr.reverse},${attr.link ?? ''}`;
  if (key === '-1,-1,0000,') return DEFAULT_ATTR;
  const existing = cache.get(key);
  if (existing) return existing;
  if (cache.size >= 4096) cache.clear();
  const canonical = { ...attr };
  cache.set(key, canonical);
  return canonical;
}

function withColor(base: CellAttr, isFg: boolean, color: number): CellAttr {
  if (!base.italic && !base.underline && !base.reverse && base.link === undefined) {
    if (!base.bold) {
      return isFg ? plainPairAttr(color, base.bg) : plainPairAttr(base.fg, color);
    }
    if (isFg && base.bg === -1) return cachedColorAttr(2, color);
  }
  const next: CellAttr = { ...base };
  if (isFg) next.fg = color;
  else next.bg = color;
  return canonicalAttr(next);
}

const FAST_P = new Int32Array(12);

const quickSgrCache = new Map<CellAttr, (CellAttr | undefined)[]>();

function applySimpleSgr(next: CellAttr, code: number): boolean {
  if (code === 0) Object.assign(next, defaultAttr());
  else if (code === 1 || code === 22) next.bold = code === 1;
  else if (code === 3 || code === 23) next.italic = code === 3;
  else if (code === 4 || code === 24) next.underline = code === 4;
  else if (code === 7 || code === 27) next.reverse = code === 7;
  else if (code >= 30 && code <= 37) next.fg = code - 30;
  else if (code === 39) next.fg = -1;
  else if (code >= 40 && code <= 47) next.bg = code - 40;
  else if (code === 49) next.bg = -1;
  else if (code >= 90 && code <= 97) next.fg = code - 82;
  else if (code >= 100 && code <= 107) next.bg = code - 92;
  else return false;
  return true;
}

function quickSgr(current: CellAttr, code: number): CellAttr | null {
  let row = quickSgrCache.get(current);
  if (!row) {
    if (quickSgrCache.size >= 4096) quickSgrCache.clear();
    quickSgrCache.set(current, (row = []));
  }
  if (row[code]) return row[code];
  const next: CellAttr = { ...current };
  return applySimpleSgr(next, code) ? (row[code] = canonicalAttr(next)) : null;
}

export interface ParserSink {
  print(ch: string): void;
  printRun?(text: string): void;
  printRunRange?(text: string, start: number, end: number): void;
  printAscii?(text: string, index: number, attr: CellAttr): number;
  lineFeed(): void;
  carriageReturn(): void;
  backspace(): void;
  tab(): void;
  bell(): void;
  // CSI handlers
  cursorUp(n: number): void;
  cursorDown(n: number): void;
  cursorForward(n: number): void;
  cursorBack(n: number): void;
  cursorNextLine(n: number): void;
  cursorPrevLine(n: number): void;
  cursorColumn(col: number): void; // 1-based
  cursorPosition(row: number, col: number): void; // 1-based
  eraseInDisplay(mode: number): void;
  eraseInLine(mode: number): void;
  scrollUp(n: number): void;
  scrollDown(n: number): void;
  setScrollRegion(top: number, bottom: number): void;
  cursorRow(row: number): void;
  insertLines(n: number): void;
  deleteLines(n: number): void;
  insertChars(n: number): void;
  deleteChars(n: number): void;
  eraseChars(n: number): void;
  reverseIndex(): void;
  repeatLast(n: number): void;
  saveCursor(): void;
  restoreCursor(): void;
  setAttr(attr: CellAttr): void;
  title(t: string): void;
  // Alternate screen buffer (DEC private modes 47, 1047, 1048, 1049).
  // enabled=true on `h` (set), false on `l` (reset). Flags encode the
  // per-mode behavior: save/restore cursor, clear buffer, perform swap.
  setAltScreen(
    enabled: boolean,
    opts: { save: boolean; clear: boolean; restore: boolean; swap: boolean },
  ): void;
  // DECCKM (DEC private mode 1). When enabled, cursor keys emit `ESC O A/B/C/D`
  // instead of `CSI A/B/C/D`. Set by full-screen apps (vim, less, tmux) so
  // their bindings match the application form. Pure input-side state; does
  // not affect rendering.
  setApplicationCursorMode(enabled: boolean): void;
  setCursorVisible(enabled: boolean): void;
  setAutoWrap(enabled: boolean): void;
  // DEC private mode 2004 (bracketed paste). When enabled, client-side paste
  // wraps pasted text with `ESC [ 200 ~` and `ESC [ 201 ~` so the shell can
  // distinguish it from typed input. Pure input-side state.
  setBracketedPaste(enabled: boolean): void;
  setMouseTracking(mode: 0 | 9 | 1000 | 1002 | 1003): void;
  setMouseSgr(enabled: boolean): void;
  // OSC 7. The shell reports its current working directory as a `file://` URI
  // (e.g. `file://host/home/user`). Consumers typically surface this in a tab
  // title, a breadcrumb, or to spawn new tabs in the same cwd.
  setCurrentDirectory(uri: string): void;
  clipboard?(text: string, selection: string): void;
  // OSC 9999. An unvalidated COSM/2 card wire.
  cosm?(wire: string): void;
  setTabStop?(): void;
  clearTabStop?(mode: number): void;
  setSynchronizedOutput?(enabled: boolean): void;
  shellIntegration?(mark: 'A' | 'B' | 'C' | 'D', exitCode?: number): void;
  kittyKeyboardPush?(flags: number): void;
  kittyKeyboardPop?(count: number): void;
  kittyKeyboardSet?(flags: number, mode: number): void;
  kittyKeyboardQuery?(): void;
  primaryDeviceAttributes?(): void;
  secondaryDeviceAttributes?(): void;
  tertiaryDeviceAttributes?(): void;
  deviceStatusReport?(mode: number): void;
  xtVersion?(): void;
  colorQuery?(which: 'fg' | 'bg' | 'cursor'): void;
}

// State machine states
const S_GROUND = 0;
const S_ESC = 1;
const S_CSI = 2;
const S_OSC = 3;
const S_OSC_ESC = 4; // seen ESC inside OSC, expecting \
const S_ESC_AWAITING_CHARSET_FINAL = 5;
const S_IGNORED_CONTROL_STRING = 6;
const S_IGNORED_CONTROL_STRING_ESC = 7;
type S = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
const MAX_PARAMS = 32, MAX_INTER = 2, PARAM_MAX = 65534, OSC_MAX = 1_048_576;

const DEC_LINE_DRAWING = ' ◆▒␉␌␍␊°±␤␋┘┐┌└┼⎺⎻─⎼⎽├┤┴┬│≤≥π≠£·';

export class AnsiParser {
  private state: S = S_GROUND;
  private params: number[] = [];
  private currentParam = -1; // -1 means "empty"
  // Bit i set => params[i] was terminated by ':' so params[i + 1] is a
  // sub-parameter of the same group (ITU T.416 / ECMA-48 colon syntax).
  private subMask = 0;
  private intermediate = '';
  private oscBuf = '';
  private ov = false;
  private charsetDesignating = false;
  private g0LineDrawing = false;
  private attr: CellAttr = DEFAULT_ATTR;
  // Streaming UTF-8 decoder. Buffers partial multi-byte sequences across
  // calls internally, so chunk boundaries in the middle of a codepoint
  // are handled natively without a userspace pending-bytes array.
  private utf8Decoder = new TextDecoder();
  private pendingHighSurrogate = '';

  constructor(private sink: ParserSink) {}

  reset(): void {
    this.state = S_GROUND;
    this.params = [];
    this.currentParam = -1;
    this.subMask = 0;
    this.intermediate = '';
    this.oscBuf = '';
    this.charsetDesignating = false;
    this.g0LineDrawing = false;
    // Flush the streaming decoder so any buffered partial bytes are
    // dropped on reset.
    this.utf8Decoder.decode();
    this.pendingHighSurrogate = '';
    this.attr = DEFAULT_ATTR;
    this.sink.setMouseTracking(0);
    this.sink.setMouseSgr(false);
  }

  getAttr(): CellAttr {
    return { ...this.attr };
  }

  writeBytes(bytes: Uint8Array): void {
    const text = this.utf8Decoder.decode(bytes, { stream: true });
    if (text.length > 0) this.writeString(text);
  }

  writeString(text: string): void {
    let index = 0;
    if (this.pendingHighSurrogate) {
      const first = text.charCodeAt(0);
      if (first >= 0xdc00 && first <= 0xdfff) {
        const ch = this.pendingHighSurrogate + text[0]!;
        this.step(ch, ch.codePointAt(0)!);
        index = 1;
      } else {
        this.step(this.pendingHighSurrogate, this.pendingHighSurrogate.charCodeAt(0));
      }
      this.pendingHighSurrogate = '';
    }
    while (index < text.length) {
      const first = text.charCodeAt(index);
      if (this.state === S_GROUND) {
        if (first === 0x0d) {
          this.sink.carriageReturn();
          index += 1;
          if (index < text.length && text.charCodeAt(index) === 0x0a) {
            this.sink.lineFeed();
            index += 1;
          }
          continue;
        }
        if (first === 0x0a) {
          this.sink.lineFeed();
          index += 1;
          continue;
        }
        if (first === 0x1b && text.charCodeAt(index + 1) === 0x5b && this.attr.link === undefined) {
          let end = index + 2;
          let pCount = 0;
          let cur = -1;
          let overflow = false;
          while (end < text.length) {
            const part = text.charCodeAt(end);
            if (part >= 0x30 && part <= 0x39) {
              cur = Math.min(PARAM_MAX, (cur < 0 ? 0 : cur) * 10 + part - 0x30);
              end++;
              continue;
            }
            if (part === 0x3b) {
              if (pCount < 11) FAST_P[pCount] = cur;
              else overflow = true;
              pCount++;
              cur = -1;
              end++;
              continue;
            }
            break;
          }
          const finalCode = text.charCodeAt(end);
          if (!overflow && finalCode === 0x48 && pCount <= 1) {
            const r = pCount === 0 ? (cur < 0 ? 1 : cur) : (FAST_P[0]! < 0 ? 1 : FAST_P[0]!);
            const c = pCount === 0 ? 1 : (cur < 0 ? 1 : cur);
            this.sink.cursorPosition(r, c);
            index = end + 1;
            continue;
          }
          if (!overflow && finalCode === 0x4b && pCount === 0) {
            this.sink.eraseInLine(cur < 0 ? 0 : cur);
            index = end + 1;
            continue;
          }
          if (!overflow && finalCode === 0x6d) {
            FAST_P[pCount] = cur;
            const total = pCount + 1;
            let a: CellAttr | null = this.attr;
            let i = 0;
            while (i < total && a) {
              const p = FAST_P[i]!;
              if (p <= 0) {
                a = DEFAULT_ATTR;
                i++;
              } else if ((p === 38 || p === 48) && i + 2 < total && FAST_P[i + 1] === 5 && FAST_P[i + 2]! >= 0 && FAST_P[i + 2]! <= 255) {
                a = withColor(a, p === 38, FAST_P[i + 2]!);
                i += 3;
              } else if ((p === 38 || p === 48) && i + 4 < total && FAST_P[i + 1] === 2) {
                const rgb = 0x01000000 | ((FAST_P[i + 2]! & 0xff) << 16) | ((FAST_P[i + 3]! & 0xff) << 8) | (FAST_P[i + 4]! & 0xff);
                if (i + 9 < total && (FAST_P[i + 5] === 38 || FAST_P[i + 5] === 48) && FAST_P[i + 5] !== p && FAST_P[i + 6] === 2 && !a.bold && !a.italic && !a.underline && !a.reverse) {
                  const rgb2 = 0x01000000 | ((FAST_P[i + 7]! & 0xff) << 16) | ((FAST_P[i + 8]! & 0xff) << 8) | (FAST_P[i + 9]! & 0xff);
                  a = plainPairAttr(p === 38 ? rgb : rgb2, p === 38 ? rgb2 : rgb);
                  i += 10;
                } else {
                  a = withColor(a, p === 38, rgb);
                  i += 5;
                }
              } else {
                a = quickSgr(a, p);
                i++;
              }
            }
            if (a) {
              this.sink.setAttr((this.attr = a));
              index = end + 1;
              continue;
            }
          }
        }
      }
      if (this.state === S_GROUND && !this.g0LineDrawing && ((first >= 0x20 && first <= 0x7e) || (first >= 0x80 && (first < 0xd800 || first > 0xdfff)))) {
        if (this.sink.printAscii) {
          const next = this.sink.printAscii(text, index, this.attr);
          if (next > index) {
            index = next;
            continue;
          }
        } else if (first >= 0x20 && first <= 0x7e) {
          const start = index;
          do {
            index += 1;
          } while (index < text.length && text.charCodeAt(index) >= 0x20 && text.charCodeAt(index) <= 0x7e);
          if (this.sink.printRunRange) this.sink.printRunRange(text, start, index);
          else if (this.sink.printRun) this.sink.printRun(text.slice(start, index));
          else for (let i = start; i < index; i++) this.sink.print(text[i]!);
          continue;
        }
      }
      if (first >= 0xd800 && first <= 0xdbff) {
        if (index + 1 < text.length) {
          const second = text.charCodeAt(index + 1);
          if (second >= 0xdc00 && second <= 0xdfff) {
            const ch = text.slice(index, index + 2);
            this.step(ch, ch.codePointAt(0)!);
            index += 2;
            continue;
          }
        }
        this.pendingHighSurrogate = text[index]!;
        index += 1;
        continue;
      }
      const ch = text[index]!;
      this.step(ch, first);
      index += 1;
    }
  }

  private step(ch: string, code: number): void {
    switch (this.state) {
      case S_GROUND:
        this.ground(ch, code);
        return;
      case S_ESC:
        this.esc(ch, code);
        return;
      case S_CSI:
        this.csi(ch, code);
        return;
      case S_OSC:
        this.osc(ch, code);
        return;
      case S_ESC_AWAITING_CHARSET_FINAL:
        if (code === 0x1b) {
          // ESC aborts an incomplete charset designation and starts a new escape.
          this.charsetDesignating = false;
          this.state = S_ESC;
          return;
        }
        if (this.charsetDesignating) {
          this.g0LineDrawing = ch === '0';
          this.charsetDesignating = false;
        }
        this.state = S_GROUND;
        return;
      case S_OSC_ESC:
        if (ch === '\\') {
          this.dispatchOsc();
          return;
        }
        if (this.oscBuf.length + 1 + ch.length <= OSC_MAX) this.oscBuf += '\x1b' + ch;
        else this.ov = true;
        this.state = S_OSC;
        return;
      case S_IGNORED_CONTROL_STRING:
        // DCS/SOS/PM/APC end at ST (ESC \) only, per ECMA-48 and xterm. BEL is
        // payload here (unlike OSC): tmux passthrough wraps BEL-terminated OSCs
        // inside DCS, and ending the DCS at that BEL leaked the rest as text.
        if (code === 0x1b) this.state = S_IGNORED_CONTROL_STRING_ESC;
        return;
      case S_IGNORED_CONTROL_STRING_ESC:
        if (ch === '\\') {
          this.state = S_GROUND;
          return;
        }
        if (code === 0x1b) {
          // Doubled ESC inside a DCS/SOS/PM/APC body is an escaped ESC (tmux
          // passthrough: ESC P tmux; ESC ESC [ ... ESC \). Stay in the string
          // so the wrapped payload is not leaked to the screen.
          this.state = S_IGNORED_CONTROL_STRING;
          return;
        }
        this.state = S_ESC;
        this.esc(ch, code);
        return;
    }
  }

  private ground(ch: string, code: number): void {
    if (code === 0x1b) {
      this.state = S_ESC;
      return;
    }
    if (code < 0x20 || code === 0x7f) {
      switch (code) {
        case 0x07:
          this.sink.bell();
          return;
        case 0x08:
          this.sink.backspace();
          return;
        case 0x09:
          this.sink.tab();
          return;
        case 0x0a:
        case 0x0b:
        case 0x0c:
          this.sink.lineFeed();
          return;
        case 0x0d:
          this.sink.carriageReturn();
          return;
      }
    }
    if (this.g0LineDrawing && code >= 0x5f && code <= 0x7e) {
      this.sink.print(DEC_LINE_DRAWING[code - 0x5f]!);
      return;
    }
    this.sink.print(ch);
  }

  private esc(ch: string, code: number): void {
    if (code === 0x1b) {
      // ESC ESC: the second ESC restarts the escape (VT500 "anywhere" rule)
      // instead of returning to ground and leaking the rest as text.
      this.state = S_ESC;
      return;
    }
    if (ch === '[') {
      this.params = [];
      this.currentParam = -1;
      this.subMask = 0;
      this.intermediate = '';
      this.ov = false;
      this.state = S_CSI;
      return;
    }
    if (ch === ']') {
      this.oscBuf = '';
      this.ov = false;
      this.state = S_OSC;
      return;
    }
    if (code >= 0x20 && code <= 0x2f) {
      this.charsetDesignating = ch === '(';
      this.state = S_ESC_AWAITING_CHARSET_FINAL;
      return;
    }
    if ('PX^_'.includes(ch)) {
      this.state = S_IGNORED_CONTROL_STRING;
      return;
    }
    if (ch === 'N' || ch === 'O') {
      this.charsetDesignating = false;
      this.state = S_ESC_AWAITING_CHARSET_FINAL;
      return;
    }
    switch (ch) {
      case '7':
        this.sink.saveCursor();
        break;
      case '8':
        this.sink.restoreCursor();
        break;
      case 'D':
        this.sink.lineFeed();
        break;
      case 'E':
        this.sink.carriageReturn();
        this.sink.lineFeed();
        break;
      case 'H':
        this.sink.setTabStop?.();
        break;
      case 'M':
        this.sink.reverseIndex();
        break;
      case 'c':
        this.reset();
        break;
    }
    this.state = S_GROUND;
  }

  private csi(ch: string, code: number): void {
    if (code >= 0x30 && code <= 0x39) {
      this.currentParam = Math.min(PARAM_MAX, (this.currentParam < 0 ? 0 : this.currentParam) * 10 + code - 0x30);
    } else if (ch === ';' || ch === ':' || (code >= 0x40 && code <= 0x7e)) {
      if (this.params.length < MAX_PARAMS) {
        if (ch === ':') this.subMask |= 1 << this.params.length;
        this.params.push(this.currentParam);
      } else this.ov = true;
      this.currentParam = -1;
      if (code >= 0x40) {
        if (!this.ov) this.dispatchCsi(ch);
        this.state = S_GROUND;
        this.params = [];
        this.subMask = 0;
      }
    } else if ((code >= 0x3c && code <= 0x3f) || (code >= 0x20 && code <= 0x2f)) {
      if (this.intermediate.length < MAX_INTER) this.intermediate += ch;
      else this.ov = true;
    } else if (code === 0x1b) {
      // ESC cancels the CSI and begins a new escape sequence.
      this.params = [];
      this.subMask = 0;
      this.state = S_ESC;
    } else {
      this.state = S_GROUND;
    }
  }

  private osc(ch: string, code: number): void {
    if (code === 0x07) {
      this.dispatchOsc();
    } else if (code === 0x1b) {
      this.state = S_OSC_ESC;
    } else if (this.oscBuf.length + ch.length <= OSC_MAX) this.oscBuf += ch;
    else this.ov = true;
  }

  private dispatchOsc(): void {
    const buf = this.ov ? '' : this.oscBuf;
    this.oscBuf = '';
    this.ov = false;
    const idx = buf.indexOf(';');
    if (idx < 0) {
      this.state = S_GROUND;
      return;
    }
    const ps = buf.slice(0, idx);
    const pt = buf.slice(idx + 1);
    if (ps === '0' || ps === '2' || ps === '1') {
      this.sink.title(pt);
    } else if (ps === '7') {
      this.sink.setCurrentDirectory(pt);
    } else if (ps === '8') {
      this.setLink(pt);
    } else if (ps === '52') {
      this.handleClipboard(pt);
    } else if (ps === '9999') {
      this.sink.cosm?.(pt);
    } else if (ps === '10' && pt === '?') {
      this.sink.colorQuery?.('fg');
    } else if (ps === '11' && pt === '?') {
      this.sink.colorQuery?.('bg');
    } else if (ps === '12' && pt === '?') {
      this.sink.colorQuery?.('cursor');
    } else if (ps === '133' && pt.length > 0) {
      const mark = pt[0];
      if (mark === 'A' || mark === 'B' || mark === 'C' || mark === 'D') {
        let exitCode: number | undefined;
        if (mark === 'D' && pt.length > 2 && pt[1] === ';') {
          const raw = pt.slice(2).split(';')[0] ?? '';
          if (raw !== '') {
            const parsed = Number(raw);
            if (Number.isFinite(parsed)) exitCode = parsed;
          }
        }
        this.sink.shellIntegration?.(mark, exitCode);
      }
    }
    this.state = S_GROUND;
  }

  private setLink(value: string): void {
    const separator = value.indexOf(';');
    if (separator < 0) return;
    const uri = value.slice(separator + 1);
    const link = uri === '' ? undefined : this.validLink(uri);
    if (link === this.attr.link) return;
    this.attr = canonicalAttr({ ...this.attr, ...(link === undefined ? { link: undefined } : { link }) });
    this.sink.setAttr(this.attr);
  }

  private validLink(uri: string): string | undefined {
    try {
      const protocol = new URL(uri).protocol;
      return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:' || protocol === 'file:' ? uri : undefined;
    } catch {
      return undefined;
    }
  }

  private handleClipboard(value: string): void {
    const separator = value.indexOf(';');
    if (separator < 0) return;
    const selection = value.slice(0, separator);
    const payload = value.slice(separator + 1);
    if (payload === '?' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(payload)) return;
    try {
      const decoded = atob(payload);
      if (decoded.length > 1_000_000) return;
      const bytes = Uint8Array.from(decoded, (byte) => byte.charCodeAt(0));
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      this.sink.clipboard?.(text, selection);
    } catch {
      return;
    }
  }

  private p(i: number, def: number): number {
    const v = this.params[i];
    if (v === undefined || v < 0) return def;
    return v;
  }

  private dispatchCsi(final: string): void {
    // Private modes start with '?'. Treat SGR specially when no '?'.
    const isPrivate = this.intermediate.includes('?');
    if (this.subMask !== 0 && final !== 'm') {
      // Colon sub-parameters only carry meaning for SGR. Elsewhere keep each
      // group's leading value and drop its sub-parameters rather than
      // misreading them as additional positional parameters.
      this.params = this.params.filter((_, i) => i === 0 || ((this.subMask >>> (i - 1)) & 1) === 0);
    }
    switch (final) {
      case 'A':
        this.sink.cursorUp(this.p(0, 1));
        return;
      case 'B':
        this.sink.cursorDown(this.p(0, 1));
        return;
      case 'C':
        this.sink.cursorForward(this.p(0, 1));
        return;
      case 'D':
        this.sink.cursorBack(this.p(0, 1));
        return;
      case 'E':
        this.sink.cursorNextLine(this.p(0, 1));
        return;
      case 'F':
        this.sink.cursorPrevLine(this.p(0, 1));
        return;
      case 'G':
        this.sink.cursorColumn(this.p(0, 1));
        return;
      case 'H':
      case 'f':
        this.sink.cursorPosition(this.p(0, 1), this.p(1, 1));
        return;
      case 'J':
        if (isPrivate) return;
        this.sink.eraseInDisplay(this.p(0, 0));
        return;
      case 'K':
        this.sink.eraseInLine(this.p(0, 0));
        return;
      case 'S':
        if (isPrivate) return;
        this.sink.scrollUp(this.p(0, 1));
        return;
      case 'T':
        this.sink.scrollDown(this.p(0, 1));
        return;
      case 'd':
        this.sink.cursorRow(this.p(0, 1));
        return;
      case 'r':
        if (isPrivate) return;
        this.sink.setScrollRegion(this.p(0, 1), this.p(1, 0));
        return;
      case 'L':
        this.sink.insertLines(this.p(0, 1));
        return;
      case 'M':
        this.sink.deleteLines(this.p(0, 1));
        return;
      case '@':
        if (this.intermediate !== '') return;
        this.sink.insertChars(this.p(0, 1));
        return;
      case 'P':
        this.sink.deleteChars(this.p(0, 1));
        return;
      case 'X':
        this.sink.eraseChars(this.p(0, 1));
        return;
      case 'b':
        this.sink.repeatLast(this.p(0, 1));
        return;
      case 'g':
        if (!isPrivate) this.sink.clearTabStop?.(this.p(0, 0));
        return;
      case 'm':
        if (!isPrivate) this.handleSgr();
        return;
      case 'h':
      case 'l': {
        // DEC private modes. Only alt-screen variants handled here.
        //   47   swap only
        //   1047 swap + clear on exit
        //   1048 save/restore cursor only, no swap
        //   1049 save cursor + swap + clear, restore on exit
        if (!isPrivate) return;
        const enabled = final === 'h';
        for (const ps of this.params) {
          if (ps === 1) {
            this.sink.setApplicationCursorMode(enabled);
          } else if (ps === 7) {
            this.sink.setAutoWrap(enabled);
          } else if (ps === 25) {
            this.sink.setCursorVisible(enabled);
          } else if (ps === 47) {
            this.sink.setAltScreen(enabled, {
              save: false,
              clear: false,
              restore: false,
              swap: true,
            });
          } else if (ps === 1047) {
            this.sink.setAltScreen(enabled, {
              save: false,
              clear: !enabled, // clear alt on exit
              restore: false,
              swap: true,
            });
          } else if (ps === 1048) {
            this.sink.setAltScreen(enabled, {
              save: enabled,
              clear: false,
              restore: !enabled,
              swap: false,
            });
          } else if (ps === 1049) {
            this.sink.setAltScreen(enabled, {
              save: enabled, // save on enter
              clear: true, // clear alt on both enter and exit
              restore: !enabled, // restore on exit
              swap: true,
            });
          } else if (ps === 2004) {
            this.sink.setBracketedPaste(enabled);
          } else if (ps === 9 || ps === 1000 || ps === 1002 || ps === 1003) {
            this.sink.setMouseTracking(enabled ? ps : 0);
          } else if (ps === 1006) {
            this.sink.setMouseSgr(enabled);
          } else if (ps === 2026) {
            this.sink.setSynchronizedOutput?.(enabled);
          }
        }
        return;
      }
      case 's':
        if (isPrivate) return;
        this.sink.saveCursor();
        return;
      case 'u':
        if (this.intermediate === '') this.sink.restoreCursor();
        else if (this.intermediate === '>') this.sink.kittyKeyboardPush?.(this.p(0, 0));
        else if (this.intermediate === '<') this.sink.kittyKeyboardPop?.(this.p(0, 1));
        else if (this.intermediate === '=') this.sink.kittyKeyboardSet?.(this.p(0, 0), this.p(1, 1));
        else if (this.intermediate === '?') this.sink.kittyKeyboardQuery?.();
        return;
      case 'c':
        if (this.intermediate === '>') {
          this.sink.secondaryDeviceAttributes?.();
        } else if (this.intermediate === '=') {
          this.sink.tertiaryDeviceAttributes?.();
        } else if (this.intermediate === '') {
          this.sink.primaryDeviceAttributes?.();
        }
        return;
      case 'n':
        if (!isPrivate) this.sink.deviceStatusReport?.(this.p(0, 0));
        return;
      case 'q':
        if (this.intermediate === '>') {
          this.sink.xtVersion?.();
        }
        return;
      case 't':
        return;
      default:
        return;
    }
  }

  private handleSgr(): void {
    // SGR produces a new attr object. Grid.writeChar stores a shared
    // reference across adjacent cells, so the attr must be immutable
    // once handed to the sink. Mutating would retroactively repaint
    // cells written under the previous attr.
    const ps = this.params;
    const quick = ps.length === 1 && (ps[0]! < 0 ? DEFAULT_ATTR : this.attr.link === undefined && quickSgr(this.attr, ps[0]!));
    if (quick) {
      this.sink.setAttr((this.attr = quick));
      return;
    }
    const next: CellAttr = { ...this.attr };
    const mask = this.subMask;
    for (let i = 0; i < ps.length; i++) {
      const n = Math.max(0, ps[i]!);
      if ((mask >>> i) & 1) {
        // Colon group: params[i] followed by sub-parameters params[i+1..end].
        let end = i + 1;
        while (end < ps.length - 1 && (mask >>> end) & 1) end++;
        this.applySgrGroup(next, n, ps.slice(i + 1, end + 1));
        i = end;
        continue;
      }
      if (n !== 38 && n !== 48) {
        applySimpleSgr(next, n);
        continue;
      }
      const key = n === 38 ? 'fg' : 'bg';
      const mode = ps[i + 1];
      if (mode === 5 && ps[i + 2] !== undefined) {
        next[key] = ps[i + 2]!;
        i += 2;
      } else if (mode === 2 && ps[i + 4] !== undefined) {
        next[key] = 0x01000000 | ((ps[i + 2]! & 0xff) << 16) | ((ps[i + 3]! & 0xff) << 8) | (ps[i + 4]! & 0xff);
        i += 4;
      }
    }
    this.sink.setAttr((this.attr = canonicalAttr(next)));
  }

  // One colon-delimited SGR group, e.g. `4:3`, `38:5:n`, `38:2::r:g:b`.
  // Sub-parameters never leak out as standalone SGR codes.
  private applySgrGroup(next: CellAttr, code: number, sub: number[]): void {
    if (code === 4) {
      // 4:0 = no underline; 4:1..4:5 = single/double/curly/dotted/dashed.
      const style = sub[0]! < 0 ? 1 : sub[0]!;
      next.underline = style !== 0;
      return;
    }
    if (code === 38 || code === 48) {
      const key = code === 38 ? 'fg' : 'bg';
      const mode = sub[0];
      if (mode === 5) {
        const idx = sub[1];
        if (idx !== undefined && idx >= 0 && idx <= 255) next[key] = idx;
      } else if (mode === 2) {
        // ITU T.416: 38:2:<colorspace>:r:g:b; also accept the common 38:2:r:g:b.
        const rgb = sub.length >= 5 ? sub.slice(2, 5) : sub.length === 4 ? sub.slice(1, 4) : null;
        if (rgb) {
          const [r, g, b] = rgb.map((v) => (v < 0 ? 0 : v & 0xff)) as [number, number, number];
          next[key] = 0x01000000 | (r << 16) | (g << 8) | b;
        }
      }
      return;
    }
    if (code === 58) return; // underline colour: unsupported, ignore whole group
    applySimpleSgr(next, code);
  }
}
