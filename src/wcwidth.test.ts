import { describe, expect, test } from 'bun:test';
import { createHeadless } from './headless.js';
import { wcwidth } from './wcwidth.js';

describe('wcwidth', () => {
  test('returns zero for combining and zero-width characters', () => {
    expect(wcwidth('\u0301')).toBe(0);
    expect(wcwidth('\u200d')).toBe(0);
    expect(wcwidth('\ufe0f')).toBe(0);
    expect(wcwidth('\u{e0100}')).toBe(0);
    expect(wcwidth('\u1160')).toBe(0);
    expect(wcwidth('\u1161')).toBe(0);
    expect(wcwidth('\u11a8')).toBe(0);
    expect(wcwidth('\u11ff')).toBe(0);
  });

  test('returns one for narrow, box-drawing, ambiguous, and VS15 text characters', () => {
    for (const ch of ['e', 'a', '0', 'e\u0301', '─', '│', '┌', '┼', '═', '…', '—', '±', '→', '★', '✓', '☺\ufe0e']) {
      expect(wcwidth(ch)).toBe(1);
    }
  });

  test('returns two for wide CJK, emoji, VS16, keycaps, ZWJ, skin-tone, and flags', () => {
    for (const ch of [
      '日', '한', 'Ａ', '🚀', '✨', '😀', '🔥', '⚡', '✅', '❌', '⭐', '🫶', '🫠',
      '❤️', '⚠️', '⚙️', '1️⃣', '👨‍👩‍👧‍👦', '👩‍💻', '🏃‍♀️', '👋🏽', '👍🏿', '🇺🇸', '🇯🇵',
    ]) {
      expect(wcwidth(ch)).toBe(2);
    }
  });
});

describe('wcwidth coverage', () => {
  test('treats scripts with combining marks as zero width', () => {
    expect(wcwidth('\u0915\u094d'.slice(1))).toBe(0);
    expect(wcwidth('\u0e31')).toBe(0);
    expect(wcwidth('\u20dd')).toBe(0);
    expect(wcwidth('\u{1f3fb}')).toBe(2);
  });
});

test('includes both wide interval endpoints and the first combining mark', () =>{
  expect(wcwidth('\u1100')).toBe(2);
  expect(wcwidth('\u115f')).toBe(2);
  expect(wcwidth('\u0300')).toBe(0);
});

test('Greek omega occupies one cell', () => {
  expect(wcwidth('Ω')).toBe(1);
});

describe('Grid Unicode grapheme & width alignment (17+ width classes)', () => {
  const widthCases: [string, string, number][] = [
    ['ASCII narrow', 'a', 1],
    ['Wide CJK Kanji', '日', 2],
    ['Wide Hangul', '한', 2],
    ['Decomposed Hangul Jamo', '\u1112\u1161\u11ab', 2],
    ['Fullwidth Latin', 'Ａ', 2],
    ['Emoji rocket (Transport & Map)', '🚀', 2],
    ['Emoji sparkles (Dingbats)', '✨', 2],
    ['Emoji face', '😀', 2],
    ['Emoji Unicode 14+ (heart hands)', '🫶', 2],
    ['VS16 emoji presentation (heart)', '❤️', 2],
    ['VS16 emoji presentation (warning)', '⚠️', 2],
    ['VS15 text presentation', '☺\ufe0e', 1],
    ['Keycap sequence', '1️⃣', 2],
    ['ZWJ family sequence', '👨‍👩‍👧‍👦', 2],
    ['ZWJ BMP suffix (woman running)', '🏃‍♀️', 2],
    ['Combining mark on narrow base', 'e\u0301', 1],
    ['Skin-tone modifier', '👋🏽', 2],
    ['Regional indicator flag', '🇺🇸', 2],
    ['Two adjacent flags', '🇺🇸🇬🇧', 4],
    ['Box-drawing vertical', '│', 1],
    ['Ambiguous arrow', '→', 1],
  ];

  for (const [label, sample, expectedWidth] of widthCases) {
    test(`${label}: occupies ${expectedWidth} cell(s)`, () => {
      const term = createHeadless(40, 4);
      term.feedString(`${sample}X`);
      expect(term.grid.cursorCol).toBe(expectedWidth + 1);
      expect(term.grid.screen[0]![expectedWidth]!.ch).toBe('X');
    });
  }

  test('vim-style split pane: vertical border stays aligned across all width classes', () => {
    const splitCol = 12;
    const term = createHeadless(30, widthCases.length + 2);
    for (let r = 0; r < widthCases.length; r++) {
      const [, sample, w] = widthCases[r]!;
      const pad = ' '.repeat(splitCol - 2 - w);
      term.feedString(`a ${sample}${pad}│ right\r\n`);
    }
    for (let r = 0; r < widthCases.length; r++) {
      expect(term.grid.screen[r]![splitCol]!.ch).toBe('│');
    }
  });
});
