// Regression tests for the four TCB breaks found by the adversarial spec-breaker:
//   1. CSI S/T scroll counts were not clamped to screen height (CPU DoS).
//   2. Colon sub-parameters (ESC[4:3m, 38:2::r:g:b) were misparsed as separate params.
//   3. The 1,048,576 OSC/title cap could be exceeded by a surrogate pair at the boundary.
//   4. ESC ESC / tmux DCS passthrough leaked raw text to the screen.
import { describe, test, expect } from 'bun:test';
import { createHeadless } from './headless.js';
import { AnsiParser, type ParserSink } from './parser.js';

function countArrayCalls(arr: unknown[], methods: string[]): { n: number } {
  const counter = { n: 0 };
  for (const m of methods) {
    const orig = (arr as any)[m] as (...a: unknown[]) => unknown;
    (arr as any)[m] = function (this: unknown[], ...a: unknown[]) {
      counter.n++;
      return orig.apply(this, a);
    };
  }
  return counter;
}

describe('TCB break 1: CSI S/T scroll counts are clamped to screen height', () => {
  test('ESC[65534S does at most `rows` row shifts and scrollback grows by at most `rows`', () => {
    const t = createHeadless(20, 5, { maxScrollback: 100_000 });
    t.feedString('a\r\nb\r\nc\r\nd\r\ne');
    const before = t.grid.totalLines();
    const calls = countArrayCalls((t.grid as any).rowsData, ['shift', 'push']);
    t.feedString('\x1b[65534S');
    expect(calls.n).toBeLessThanOrEqual(2 * 5);
    expect(t.grid.totalLines() - before).toBeLessThanOrEqual(5);
    // Scrolling by >= rows is equivalent to clearing the visible screen.
    for (let r = 0; r < 5; r++) expect(t.grid.getLine(t.grid.totalLines() - 5 + r).map((c) => c.ch).join('').trim()).toBe('');
  });

  test('ESC[65534T does at most `rows` row shifts and blanks the screen', () => {
    const t = createHeadless(20, 5);
    t.feedString('a\r\nb\r\nc\r\nd\r\ne');
    const calls = countArrayCalls((t.grid as any).rowsData, ['pop', 'unshift']);
    t.feedString('\x1b[65534T');
    expect(calls.n).toBeLessThanOrEqual(2 * 5);
    for (let r = 0; r < 5; r++) expect(t.grid.getLine(t.grid.totalLines() - 5 + r).map((c) => c.ch).join('').trim()).toBe('');
  });

  test('small counts still scroll exactly n lines', () => {
    const t = createHeadless(10, 4);
    t.feedString('1\r\n2\r\n3\r\n4');
    t.feedString('\x1b[1T');
    const line = (r: number) => t.grid.getLine(t.grid.totalLines() - 4 + r).map((c) => c.ch).join('').trim();
    expect([line(0), line(1), line(2), line(3)]).toEqual(['', '1', '2', '3']);
    t.feedString('\x1b[2S');
    expect([line(0), line(1), line(2), line(3)]).toEqual(['2', '3', '', '']);
  });

  test('400 bytes of max-count S/T is not a CPU amplifier', () => {
    const t = createHeadless(80, 24);
    const counter = { n: 0 };
    for (const m of ['shift', 'push', 'pop', 'unshift']) {
      const arr = (t.grid as any).rowsData;
      const orig = arr[m];
      arr[m] = function (...a: unknown[]) {
        counter.n++;
        return orig.apply(this, a);
      };
    }
    const payload = '\x1b[65534T\x1b[65534S'.repeat(25); // 400 bytes
    expect(payload.length).toBe(400);
    t.feedString(payload);
    // 50 sequences x 24 rows x 2 array ops, never 50 x 65534 x 2.
    expect(counter.n).toBeLessThanOrEqual(50 * 24 * 2);
  });
});

describe('TCB break 2: colon sub-parameters are grouped, not flattened', () => {
  test('ESC[4:3m sets (curly) underline and does NOT set italic (3)', () => {
    const t = createHeadless(10, 2);
    t.feedString('\x1b[4:3m');
    const a = t.getAttr();
    expect(a.underline).toBe(true);
    expect(a.italic).toBe(false);
  });

  test('ESC[4:0m clears underline', () => {
    const t = createHeadless(10, 2);
    t.feedString('\x1b[4m\x1b[4:0m');
    expect(t.getAttr().underline).toBe(false);
  });

  test('38:2::r:g:b (ITU T.416 with empty colorspace) sets truecolor fg', () => {
    const t = createHeadless(10, 2);
    t.feedString('\x1b[38:2::255:128:7m');
    expect(t.getAttr().fg).toBe(0x01000000 | (255 << 16) | (128 << 8) | 7);
    expect(t.getAttr().bold).toBe(false);
  });

  test('38:2:r:g:b and 48:5:n colon forms work', () => {
    const t = createHeadless(10, 2);
    t.feedString('\x1b[38:2:1:2:3;48:5:196m');
    expect(t.getAttr().fg).toBe(0x01000000 | (1 << 16) | (2 << 8) | 3);
    expect(t.getAttr().bg).toBe(196);
  });

  test('sub-params never leak as standalone SGR codes (58:5:1 must not set bold)', () => {
    const t = createHeadless(10, 2);
    t.feedString('\x1b[58:5:1m');
    expect(t.getAttr().bold).toBe(false);
    t.feedString('\x1b[58:2::1:1:1;1m');
    expect(t.getAttr().bold).toBe(true);
    expect(t.getAttr().underline).toBe(false);
  });

  test('semicolon forms are unchanged', () => {
    const t = createHeadless(10, 2);
    t.feedString('\x1b[4;3;38;2;9;8;7m');
    expect(t.getAttr().underline).toBe(true);
    expect(t.getAttr().italic).toBe(true);
    expect(t.getAttr().fg).toBe(0x01000000 | (9 << 16) | (8 << 8) | 7);
  });

  test('colon groups in non-SGR CSI keep the leading value only', () => {
    const t = createHeadless(20, 10);
    t.feedString('\x1b[5:9;7:1H');
    expect(t.snapshot().cursor).toMatchObject({ row: 4, col: 6 });
  });
});

describe('TCB break 3: OSC/title cap is strict with surrogate pairs at the boundary', () => {
  const OSC_MAX = 1_048_576;
  const makeSink = (titles: string[]): ParserSink =>
    new Proxy({} as ParserSink, {
      get: (_t, k) => (k === 'title' ? (s: string) => titles.push(s) : k === 'printAscii' || k === 'printRun' || k === 'printRunRange' ? undefined : () => {}),
    });

  test('emoji landing on the last code unit is dropped, never exceeding the cap', () => {
    const titles: string[] = [];
    const parser = new AnsiParser(makeSink(titles));
    // "0;" + (OSC_MAX - 3) 'A' leaves exactly 1 unit; a 2-unit emoji must not fit.
    parser.writeString('\x1b]0;' + 'A'.repeat(OSC_MAX - 3) + '😀\x07');
    for (const t of titles) expect(2 + t.length).toBeLessThanOrEqual(OSC_MAX);
    expect(titles.length).toBe(0);
  });

  test('emoji exactly filling the cap is accepted', () => {
    const titles: string[] = [];
    const parser = new AnsiParser(makeSink(titles));
    parser.writeString('\x1b]0;' + 'A'.repeat(OSC_MAX - 4) + '😀\x07');
    expect(titles.length).toBe(1);
    expect(2 + titles[0]!.length).toBe(OSC_MAX);
  });

  test('split-chunk emoji at the boundary behaves the same', () => {
    const titles: string[] = [];
    const parser = new AnsiParser(makeSink(titles));
    const emoji = '😀';
    parser.writeString('\x1b]0;' + 'A'.repeat(OSC_MAX - 3) + emoji[0]);
    parser.writeString(emoji[1]! + '\x07');
    expect(titles.length).toBe(0);
  });

  test('ESC + emoji inside OSC near the boundary also respects the cap', () => {
    const titles: string[] = [];
    const parser = new AnsiParser(makeSink(titles));
    parser.writeString('\x1b]0;' + 'A'.repeat(OSC_MAX - 4) + '\x1b😀\x07');
    for (const t of titles) expect(2 + t.length).toBeLessThanOrEqual(OSC_MAX);
    expect(titles.length).toBe(0);
  });
});

describe('TCB break 4: ESC ESC and tmux passthrough do not leak raw text', () => {
  const screen = (input: string) => {
    const t = createHeadless(40, 3);
    t.feedString(input);
    return t;
  };

  test('ESC ESC [31m is a CSI, not "[31m" text', () => {
    const t = screen('\x1b\x1b[31mX');
    expect(t.snapshot().text.trim()).toBe('X');
    expect(t.getAttr().fg).toBe(1);
  });

  test('tmux DCS passthrough with doubled ESC leaks nothing', () => {
    const t = screen('\x1bPtmux;\x1b\x1b]52;c;aGVsbG8=\x07\x1b\x1b[31mSECRET\x1b\\ok');
    expect(t.snapshot().text.trim()).toBe('ok');
  });

  test('tmux passthrough of a DCS query (ESC ESC \\\\ inside) leaks nothing', () => {
    const t = screen('\x1bPtmux;\x1b\x1bP+q544e\x1b\x1b\\\x1b\\prompt$ ');
    expect(t.snapshot().text.trim()).toBe('prompt$');
  });

  test('ESC inside an unfinished CSI starts a new sequence instead of leaking', () => {
    const t = screen('\x1b[12\x1b[32mG');
    expect(t.snapshot().text.trim()).toBe('G');
    expect(t.getAttr().fg).toBe(2);
  });

  test('ESC after a charset intermediate starts a new sequence', () => {
    const t = screen('\x1b(\x1b[33mY');
    expect(t.snapshot().text.trim()).toBe('Y');
    expect(t.getAttr().fg).toBe(3);
  });
});
