import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { createHeadless, type Headless } from './headless.js';
import { mount, type Terminal } from './index.js';

const BEL = '\x07';
const ST = '\x1b\\';
const osc = (wire: string, end = BEL): string => `\x1b]9999;${wire}${end}`;

// Captured from the live /api/cosm endpoints.
const SUNDOG = 'c[h Sundog;r[m Verdict idle;m Pass 0;m Block 0;m p50 "judge 977ms"];r[m Model n/a;m L0.5 "gen 1";m L1.5 n/a]]';
const BARO = 'c[h baro;r[m Route "balanced";m Pressure "0% clear";m p50 "n/a";m Throttle "allow"]]';
const LOBE = 'c[h "Lobe 0/4";r[m Spine "19 DO idle";m Tok/s -;m Adapter "0 KiB"];t base]';

const text = (h: Headless): string => h.snapshot().text;
const allText = (h: Headless): string[] => {
  const out: string[] = [];
  for (let i = 0; i < h.grid.totalLines(); i++) out.push(h.grid.lineText(h.grid.trimmed + i));
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
};
const run = (input: string, cols = 80, rows = 12): Headless => {
  const h = createHeadless(cols, rows);
  h.feedString(input);
  return h;
};

test('vendored parser is the canonical 2,471 byte build', () => {
  const src = readFileSync(new URL('./cosm2-parser.js', import.meta.url));
  expect(src.length).toBe(2471);
  expect(createHash('sha256').update(src).digest('hex')).toBe('354c46bc1ded08e8b1fdc6b1bf8a4fac2f566188a3bbc27468963e5e0a83ac15');
});

describe('OSC 9999 valid cards', () => {
  test('renders sundog, baro, and lobe with BEL and ST', () => {
    for (const end of [BEL, ST]) {
      const h = run(`before\r\n${osc(SUNDOG, end)}${osc(BARO, end)}${osc(LOBE, end)}after`);
      expect(text(h).split('\n')).toEqual([
        'before',
        '▌ Sundog',
        '▌ Verdict idle   Pass 0   Block 0   p50 judge 977ms',
        '▌ Model n/a   L0.5 gen 1   L1.5 n/a',
        '▌ baro',
        '▌ Route balanced   Pressure 0% clear   p50 n/a   Throttle allow',
        '▌ Lobe 0/4',
        '▌ Spine 19 DO idle   Tok/s -   Adapter 0 KiB',
        '▌ base',
        'after',
      ]);
    }
  });

  test('renders buttons, toggles, and windows as inert text', () => {
    const h = run(osc('win "Deploy" 40x10 [t "Ship it?";r[btn #y Approve p;btn #n Reject d];r[tgl #a Auto on;tgl #b Dry off]]'));
    expect(text(h).split('\n')).toEqual([
      '▌ Deploy',
      '▌ Ship it?',
      '▌ [ Approve ]   [ Reject ]',
      '▌ ● Auto on   ○ Dry off',
    ]);
  });

  test('accepts the indented multi-line form', () => {
    expect(text(run(osc('col\n  h Hi\n  m A 1')))).toBe('▌ Hi\n▌ A 1');
  });

  test('survives any chunk boundary and split UTF-8', () => {
    const bytes = new TextEncoder().encode(`a\r\n${osc('c[h "Größe 漢字";m A 1]', ST)}b`);
    const want = 'a\n▌ Größe 漢字\n▌ A 1\nb';
    for (let i = 1; i < bytes.length; i++) {
      const h = createHeadless(40, 8);
      h.feed(bytes.subarray(0, i));
      h.feed(bytes.subarray(i));
      expect(text(h)).toBe(want);
    }
  });
});

describe('OSC 9999 keeps surrounding text intact', () => {
  test('starts on a fresh line when the cursor is mid-line', () => {
    expect(text(run(`abc${osc('h X')}def`))).toBe('abc\n▌ X\ndef');
  });

  test('does not leak card styles into following text', () => {
    const h = run(`\x1b[31mred${osc(SUNDOG)}still`);
    expect(h.getAttr().fg).toBe(1);
    const row = h.grid.screen[h.grid.cursorRow]!;
    expect(row[0]!.attr.fg).toBe(1);
    expect(row[0]!.attr.bold).toBe(false);
  });

  test('pushes existing rows down instead of overwriting them', () => {
    expect(text(run(`one\r\ntwo\r\nthree\x1b[2;1H${osc(LOBE)}`)).split('\n')).toEqual([
      'one', '▌ Lobe 0/4', '▌ Spine 19 DO idle   Tok/s -   Adapter 0 KiB', '▌ base', 'two', 'three',
    ]);
  });

  test('loses nothing on a full screen', () => {
    const h = run(`l1\r\nl2\r\nl3\r\nl4\r\nprogress 50%\r${osc(LOBE)}progress 60%`, 80, 5);
    expect(allText(h)).toEqual([
      'l1', 'l2', 'l3', 'l4', '▌ Lobe 0/4', '▌ Spine 19 DO idle   Tok/s -   Adapter 0 KiB', '▌ base', 'progress 60%',
    ]);
  });

  test('stays inside the width and reflows cleanly on resize', () => {
    for (const cols of [8, 12, 20, 40]) {
      const h = run(`${osc(SUNDOG)}${osc('t "漢字漢字漢字漢字漢字 supercalifragilistic"')}end`, cols, 40);
      for (const line of allText(h).slice(0, -1)) expect(line.startsWith('▌ ')).toBe(true);
      expect(allText(h).join('').replaceAll('▌ ', '').replaceAll(' ', '')).toContain('judge977ms');
    }
    const h = run(`${osc(SUNDOG)}end`, 80, 12);
    const before = allText(h);
    h.resize(20, 12);
    h.resize(80, 12);
    expect(allText(h)).toEqual(before);
  });

  test('a card splitting a soft-wrapped line does not join it on reflow', () => {
    const h = run(`abcdefghijKLM\r${osc('h X')}`, 10, 6);
    h.resize(30, 6);
    expect(allText(h)).toEqual(['abcdefghij', '▌ X', 'KLM']);
  });

  test('is ignored while a full-screen program owns the screen', () => {
    expect(text(run(`\x1b[?1049h\x1b[2;1Hvim${osc(SUNDOG)}!`))).toBe('\nvim!');
    expect(text(run(`\x1b[2;5r\x1b[1;1Htop${osc(SUNDOG)}!`))).toBe('top!');
  });

  test('round-trips through serialize and is searchable', () => {
    const h = run(osc(BARO));
    const copy = createHeadless(80, 12);
    copy.restore(h.serialize());
    expect(text(copy)).toBe(text(h));
    expect(h.search('Throttle').length).toBe(1);
  });
});

const HOSTILE: [string, string][] = [
  ['empty', ''],
  ['unknown op', 'iframe "x"'],
  ['html', '<img src=x onerror=alert(1)>'],
  ['unclosed', 'c[h A'],
  ['unterminated string', 'h "abc'],
  ['bad escape', 'h "\\x1b[31m"'],
  ['two roots', 'h A\nh B'],
  ['header line', 'cosm 2\nh A'],
  ['raw C0 control', 'h "a\x01b"'],
  ['raw C1 control', 'h "a\u009b31mb"'],
  ['nested escape', 'h "a\x1b[31mb"'],
  ['nested OSC', 'h "a\x1b]0;owned"'],
  ['prototype', '__proto__[h A]'],
  ['over 2048 chars', `h "${'A'.repeat(2048)}"`],
  ['over 2048 bytes in fewer chars', `h "${'漢'.repeat(700)}"`],
  ['JSON', '{"root":{"type":"h"}}'],
];

describe('OSC 9999 fails closed', () => {
  test.each(HOSTILE)('drops %s and keeps terminal text', (_name, wire) => {
    const h = run(`one${osc(wire)}two\r\nthree`);
    expect(text(h)).toBe('onetwo\nthree');
    expect(h.titles).toEqual([]);
  });

  test('accepts exactly 2048 bytes and rejects 2049', () => {
    const wire = (n: number): string => `h "${'A'.repeat(n - 4)}"`;
    expect(text(run(osc(wire(2048)), 80, 40))).toContain('AAAA');
    expect(text(run(osc(wire(2049)), 80, 40))).toBe('');
  });

  test('strips bidi and invisible characters from labels', () => {
    expect(text(run(osc('r[btn #a "Re\u202eject\u200b"]')))).toBe('▌ [ Reject ]');
  });

  test('escaped newlines cannot forge card rows', () => {
    expect(text(run(osc('m A "1\\n\\t2"')))).toBe('▌ A 1  2');
  });

  test('a BEL inside a label ends the frame; the rest is plain text', () => {
    expect(text(run('\x1b]9999;h "a\x07b"'))).toBe('b"');
  });

  test('random mutations never throw or touch text before the frame', () => {
    let seed = 0x9999;
    const rnd = (n: number): number => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) % n;
    const alphabet = [...'[];"\\ \n\t#crhtm\u0000\u202e漢😀<>&'];
    for (let i = 0; i < 4000; i++) {
      const wire = [...[SUNDOG, BARO, LOBE][rnd(3)]!];
      for (let k = rnd(6) + 1; k > 0; k--) wire.splice(rnd(wire.length), rnd(3), alphabet[rnd(alphabet.length)]!);
      const h = run(`safe${osc(wire.join(''))}`, 8 + rnd(80), 1 + rnd(10));
      h.feedString('\r\ntail');
      const lines = allText(h);
      expect(lines[0]).toBe('safe');
      expect(lines[lines.length - 1]).toBe('tail');
    }
  });
});

describe('OSC 9999 in the DOM', () => {
  const names = ['window', 'document', 'ResizeObserver', 'requestAnimationFrame', 'MutationObserver'] as const;
  const saved = new Map<string, unknown>();
  const g = globalThis as unknown as Record<string, unknown>;
  let term: Terminal;
  let host: HTMLElement;
  const settle = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

  beforeAll(async () => {
    const win = new Window();
    for (const n of names) saved.set(n, g[n]);
    Object.assign(g, {
      window: win,
      document: win.document,
      MutationObserver: win.MutationObserver,
      ResizeObserver: class { observe(): void {} disconnect(): void {} },
      requestAnimationFrame: (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 1),
    });
    // happy-dom has no layout; give the terminal a real size.
    (win.HTMLElement.prototype as unknown as { getBoundingClientRect(): object }).getBoundingClientRect =
      () => ({ x: 0, y: 0, left: 0, top: 0, width: 802, height: 400, right: 802, bottom: 400 });
    host = document.createElement('div');
    document.body.appendChild(host);
    term = await mount(host, { interactive: false });
  });

  afterAll(() => {
    term.destroy();
    for (const n of names) g[n] = saved.get(n);
  });

  test('hostile labels become text nodes, never elements', async () => {
    term.write(osc('c[h "<img src=x onerror=alert(1)>";t "<script>alert(1)</script>";btn #a "javascript:alert(1)"]'));
    await settle(30);
    expect(host.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(host.textContent).toContain('<script>alert(1)</script>');
    expect(host.querySelectorAll('img, script, a, button, input').length).toBe(0);
  });

  test('makes zero DOM mutations while idle and for dropped frames', async () => {
    term.write(osc(SUNDOG) + osc(BARO) + osc(LOBE));
    await settle(50);
    expect(host.textContent).toContain('Throttle allow');
    let mutations = 0;
    const observer = new MutationObserver((records) => { mutations += records.length; });
    observer.observe(host, { subtree: true, childList: true, attributes: true, characterData: true });
    await settle(300);
    expect(mutations).toBe(0);
    for (const [, wire] of HOSTILE) term.write(osc(wire));
    await settle(100);
    expect(mutations).toBe(0);
    term.write(osc('h Alive'));
    await settle(50);
    expect(mutations).toBeGreaterThan(0);
    observer.disconnect();
  });
});
