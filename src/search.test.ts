import { describe, expect, test } from 'bun:test';
import { createHeadless } from './headless.js';

describe('searchGrid', () => {
  test('returns plain matches with absolute line indexes', () => {
    const terminal = createHeadless(20, 3);
    terminal.feedString('first\r\nneedle');
    expect(terminal.search('needle')).toEqual([{ line: 1, col: 0, length: 6 }]);
  });

  test('is case-insensitive by default and honors caseSensitive', () => {
    const terminal = createHeadless(20, 2);
    terminal.feedString('Needle needle');
    expect(terminal.search('needle')).toEqual([
      { line: 0, col: 0, length: 6 },
      { line: 0, col: 7, length: 6 },
    ]);
    expect(terminal.search('needle', { caseSensitive: true })).toEqual([
      { line: 0, col: 7, length: 6 },
    ]);
  });

  test('supports regular expressions and rejects invalid patterns', () => {
    const terminal = createHeadless(20, 2);
    terminal.feedString('item-42 item-99');
    expect(terminal.search('item-\\d+', { regex: true })).toEqual([
      { line: 0, col: 0, length: 7 },
      { line: 0, col: 8, length: 7 },
    ]);
    expect(terminal.search('[', { regex: true })).toEqual([]);
  });

  test('uses cell columns and lengths after wide characters', () => {
    const terminal = createHeadless(20, 2);
    terminal.feedString('foo 日本 bar');
    expect(terminal.search('bar')).toEqual([{ line: 0, col: 9, length: 3 }]);
    expect(terminal.search('日本 bar')).toEqual([{ line: 0, col: 4, length: 8 }]);
  });

  test('preserves surviving absolute indexes through scrollback eviction', () => {
    const terminal = createHeadless(20, 2, { maxScrollback: 5 });
    terminal.feedString('old\r\nkeep\r\nline-2\r\nline-3');
    const before = terminal.search('keep')[0]!;
    terminal.feedString('\r\nline-4\r\nline-5\r\nline-6\r\nline-7');
    expect(terminal.search('keep')).toEqual([before]);
    expect(terminal.search('old')).toEqual([]);
  });
});

describe('search covers the whole scrollback', () => {
  test('finds the first of 10,000 lines after it scrolled off screen', () => {
    const terminal = createHeadless(80, 24);
    const lines = Array.from({ length: 10_000 }, (_, i) => `line ${i}${i === 0 ? ' needle-first' : ''}${i === 9_999 ? ' needle-last' : ''}`);
    terminal.feedString(lines.join('\r\n'));
    expect(terminal.grid.scrollback.length).toBeGreaterThan(9_900);
    expect(terminal.search('needle-first')).toEqual([{ line: 0, col: 7, length: 12 }]);
    expect(terminal.search('needle-last')).toEqual([{ line: 9_999, col: 10, length: 11 }]);
  });

  test('reports trimmed lines as gone once scrollback exceeds maxScrollback', () => {
    const terminal = createHeadless(80, 24, { maxScrollback: 100 });
    const lines = Array.from({ length: 1_000 }, (_, i) => `row ${i}${i === 0 ? ' needle-first' : ''}`);
    terminal.feedString(lines.join('\r\n'));
    expect(terminal.search('needle-first')).toEqual([]);
    expect(terminal.search('row 999')).toHaveLength(1);
  });
});
