// OSC 9999: inline COSM/2 cards. A card is written as ordinary styled cells, not
// as an overlay, so scrollback, selection, search, serialize, and the idle paint
// gate need no special cases, and hostile text can only ever become cell text.

import { parseCOSM, type CosmNode } from './cosm2-parser.js';
import type { Grid } from './grid.js';
import { defaultAttr, type CellAttr } from './parser.js';
import { wcwidth } from './wcwidth.js';

export const COSM_MAX_BYTES = 2048;
const MIN_COLS = 8;

// C0/C1 controls other than tab, CR, and LF never belong in a wire.
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/;
// Invisible and bidi-override characters could make a label read as something else.
const INVISIBLE = /[\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

const style = (over: Partial<CellAttr>): CellAttr => Object.freeze({ ...defaultAttr(), ...over });
const PLAIN = style({});
const BOLD = style({ bold: true });
const DIM = style({ fg: 8 });
const BAR = style({ fg: 6 });
const ON = style({ fg: 2 });
const BUTTON = {
  primary: style({ bold: true, reverse: true }),
  danger: style({ fg: 1, bold: true, reverse: true }),
  secondary: BOLD,
  ghost: DIM,
};

type Glyph = [ch: string, attr: CellAttr];

function parseCard(wire: string): CosmNode | null {
  if (wire.length > COSM_MAX_BYTES || CONTROL.test(wire)) return null;
  if (new TextEncoder().encode(wire).length > COSM_MAX_BYTES) return null;
  try {
    return parseCOSM(wire).root;
  } catch {
    return null;
  }
}

function layout(root: CosmNode, width: number): Glyph[][] {
  const lines: Glyph[][] = [];
  let line: Glyph[] | null = null;
  let x = 0;
  const open = (): Glyph[] => {
    x = 0;
    lines.push((line = []));
    return line;
  };
  const put = (gap: number, ...parts: [string | undefined, CellAttr][]): void => {
    const glyphs: Glyph[] = [];
    let size = 0;
    for (const [text = '', attr] of parts) {
      for (const ch of text.replace(INVISIBLE, '').replace(/[\t\n]/g, ' ')) {
        glyphs.push([ch, attr]);
        size += wcwidth(ch);
      }
    }
    let out = line ?? open();
    if (x > 0 && x + gap + size > width) out = open();
    for (; x > 0 && gap > 0; gap--, x++) out.push([' ', PLAIN]);
    for (const glyph of glyphs) {
      const w = wcwidth(glyph[0]);
      if (x + w > width) out = open();
      out.push(glyph);
      x += w;
    }
  };
  const visit = (node: CosmNode, inRow: boolean): void => {
    if (!inRow) line = null;
    switch (node.type) {
      case 'win':
        put(0, [node.title, BOLD]);
        break;
      case 'h':
        put(3, [node.text, BOLD]);
        break;
      case 't':
        node.text!.split(' ').forEach((word, i) => put(i ? 1 : 3, [word, DIM]));
        break;
      case 'm':
        put(3, [node.label + ' ', DIM], [node.value, BOLD]);
        break;
      case 'tgl':
        put(3, [node.on ? '● ' : '○ ', node.on ? ON : DIM], [node.label, PLAIN], [node.on ? ' on' : ' off', DIM]);
        break;
      case 'btn':
        put(3, [`[ ${node.label} ]`, BUTTON[node.variant ?? 'secondary']]);
        break;
    }
    for (const child of node.children ?? []) visit(child, node.type === 'row');
    if (node.children) line = null;
  };
  visit(root, false);
  return lines;
}

/**
 * Print one card at the cursor. Returns false and leaves the grid untouched when
 * the wire is invalid, or when a full-screen program owns the screen.
 */
export function writeCosm(grid: Grid, wire: string): boolean {
  if (grid.inAltScreen || grid.cols < MIN_COLS) return false;
  if (grid.scrollTop !== 0 || grid.scrollBottom !== grid.rows - 1) return false;
  const root = parseCard(wire);
  if (!root) return false;
  const lines = layout(root, grid.cols - 2);
  if (!lines.length) return false;
  if (grid.cursorCol > 0) {
    grid.carriageReturn();
    grid.lineFeed();
  }
  for (const line of lines) {
    grid.insertRowAbove(() => {
      grid.writeChar('▌', BAR);
      grid.writeChar(' ', PLAIN);
      for (const [ch, attr] of line) grid.writeChar(ch, attr);
    });
  }
  return true;
}
