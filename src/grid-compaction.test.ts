import { describe, expect, test } from 'bun:test';
import { Grid } from './grid.js';

describe('Grid attr compaction and alt-screen resize', () => {
  test('compacts attr table past 60,000 unique truecolor styles without overflowing 16-bit attr ids', () => {
    const grid = new Grid(40, 4);
    for (let i = 0; i < 65_000; i++) {
      grid.setCursor(0, i % 40);
      grid.writeChar('X', {
        fg: 0x1000000 | (i & 0xffffff),
        bg: -1,
        bold: false,
        italic: false,
        underline: false,
        reverse: false,
      });
    }
    expect(grid.attrEpoch).toBeGreaterThan(0);
    const cell = grid.screen[0]![39]!;
    expect(cell.ch).toBe('X');
    expect(cell.attr.fg).toBe(0x1000000 | (64_999 & 0xffffff));
  });

  test('shrinking alt-screen does not leak rows into scrollback and exitAltScreen restores empty main screen', () => {
    const grid = new Grid(40, 12);
    grid.enterAltScreen(true, true);
    for (let r = 0; r < 12; r++) {
      grid.setCursor(r, 0);
      grid.writeAscii(`alt-row-${r}`, { fg: -1, bg: -1, bold: false, italic: false, underline: false, reverse: false });
    }
    grid.resize(40, 6);
    expect(grid.scrollback.length).toBe(0);
    grid.exitAltScreen(true, true);
    expect(grid.scrollback.length).toBe(0);
    for (let r = 0; r < grid.rows; r++) {
      expect(grid.lineText(grid.trimmed + r)).toBe('');
    }
  });

  test('alt-screen compaction preserves exact cell colors without double-remapping rows', () => {
    const grid = new Grid(40, 4);
    grid.enterAltScreen(true, true);
    const footerFg = 0x1000000 | 0x22cc88;
    grid.setCursor(3, 0);
    grid.writeAscii('status', {
      fg: footerFg,
      bg: -1,
      bold: true,
      italic: false,
      underline: false,
      reverse: false,
    });
    for (let i = 0; i < 62_000; i++) {
      grid.setCursor(0, i % 40);
      grid.writeChar('Y', {
        fg: 0x1000000 | ((i + 100) & 0xffffff),
        bg: 0x1000000 | ((i * 7 + 3) & 0xffffff),
        bold: false,
        italic: false,
        underline: false,
        reverse: false,
      });
    }
    expect(grid.attrEpoch).toBeGreaterThan(0);
    for (let col = 0; col < 6; col++) {
      const c = grid.screen[3]![col]!;
      expect(c.attr.fg).toBe(footerFg);
      expect(c.attr.bg).toBe(-1);
    }
  });
});
