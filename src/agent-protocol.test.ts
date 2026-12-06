import { afterEach, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { createHeadless } from './headless.js';
import { keyToBytes } from './input.js';
import { mount, type CommandBlock } from './index.js';
import { DomRenderer, defaultTheme } from './renderer.js';
import { Grid } from './grid.js';

const originalDocument = globalThis.document;
const originalWindow = globalThis.window;
const originalElement = globalThis.Element;
const originalHTMLElement = globalThis.HTMLElement;
const originalResizeObserver = globalThis.ResizeObserver;
const originalRAF = globalThis.requestAnimationFrame;

function installDom(): Window {
  const win = new Window();
  globalThis.window = win as unknown as typeof globalThis.window;
  globalThis.document = win.document as unknown as Document;
  globalThis.Element = win.Element as unknown as typeof Element;
  globalThis.HTMLElement = win.HTMLElement as unknown as typeof HTMLElement;
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) =>
    setTimeout(() => cb(performance.now()), 0)) as unknown as typeof requestAnimationFrame;
  return win;
}

afterEach(() => {
  globalThis.document = originalDocument;
  globalThis.window = originalWindow;
  globalThis.Element = originalElement;
  globalThis.HTMLElement = originalHTMLElement;
  globalThis.ResizeObserver = originalResizeObserver;
  globalThis.requestAnimationFrame = originalRAF;
});

describe('OSC 133 semantic command blocks', () => {
  test('extracts command, output, exitCode, and fires onBlock in headless mode', () => {
    const events: CommandBlock[] = [];
    const h = createHeadless(80, 12, {
      onBlock: (b) => events.push(b),
    });
    h.feedString(
      '\x1b]133;A\x07$ \x1b]133;B\x07echo hello\x1b]133;C\x07\r\nhello world\r\n\x1b]133;D;0\x07' +
        '\x1b]133;A\x07$ \x1b]133;B\x07false\x1b]133;C\x07\r\nerr\r\n\x1b]133;D;1\x07',
    );
    const blocks = h.getBlocks();
    expect(blocks).toHaveLength(2);
    expect(blocks[0]!.command).toBe('echo hello');
    expect(blocks[0]!.output).toBe('hello world');
    expect(blocks[0]!.exitCode).toBe(0);
    expect(blocks[0]!.state).toBe('done');
    expect(blocks[1]!.command).toBe('false');
    expect(blocks[1]!.output).toBe('err');
    expect(blocks[1]!.exitCode).toBe(1);
    expect(events.filter((b) => b.state === 'done')).toHaveLength(2);
  });

  test('tags DOM line divs with data-block-id, data-block-role, and data-exit-code', () => {
    installDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const grid = new Grid(40, 8);
    const renderer = new DomRenderer(host, grid, defaultTheme);
    grid.markShellIntegration('A');
    grid.writeAscii('$ ', { fg: -1, bg: -1, bold: false, italic: false, underline: false, reverse: false });
    grid.markShellIntegration('B');
    grid.writeAscii('ls', { fg: -1, bg: -1, bold: false, italic: false, underline: false, reverse: false });
    grid.markShellIntegration('C');
    grid.carriageReturn();
    grid.lineFeed();
    grid.writeAscii('README.md', { fg: -1, bg: -1, bold: false, italic: false, underline: false, reverse: false });
    grid.carriageReturn();
    grid.lineFeed();
    grid.markShellIntegration('D', 0);
    renderer.paint();

    const lines = [...renderer.surface.querySelectorAll('.cloudterm-line')];
    expect(lines[0]!.getAttribute('data-block-id')).toBe('1');
    expect(lines[0]!.getAttribute('data-block-role')).toBe('prompt');
    expect(lines[0]!.getAttribute('data-exit-code')).toBe('0');
    expect(lines[1]!.getAttribute('data-block-id')).toBe('1');
    expect(lines[1]!.getAttribute('data-block-role')).toBe('output');
  });
});

describe('Kitty keyboard protocol', () => {
  test('pushes, pops, sets, and replies to CSI ? u with independent main/alt stacks', () => {
    const replies: string[] = [];
    const h = createHeadless(80, 24, { reply: (s) => replies.push(s) });
    h.feedString('\x1b[?u');
    h.feedString('\x1b[>1u\x1b[?u');
    h.feedString('\x1b[?1049h\x1b[?u\x1b[>3u\x1b[?u\x1b[?1049l\x1b[?u');
    h.feedString('\x1b[<1u\x1b[?u');
    h.feedString('\x1b[=5;1u\x1b[?u');
    expect(replies).toEqual([
      '\x1b[?0u',
      '\x1b[?1u',
      '\x1b[?0u',
      '\x1b[?3u',
      '\x1b[?1u',
      '\x1b[?0u',
      '\x1b[?5u',
    ]);
  });

  test('encodes Shift+Enter, Ctrl+Enter, Escape, Shift+Tab, and Ctrl+I unambiguously when flags & 1', () => {
    const dec = new TextDecoder();
    const enc = (k: Parameters<typeof keyToBytes>[0], flags: number) => {
      const b = keyToBytes(k, false, flags);
      return b ? dec.decode(b) : null;
    };
    const base = { keyCode: 13, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
    expect(enc({ ...base, key: 'Enter', shiftKey: true }, 1)).toBe('\x1b[13;2u');
    expect(enc({ ...base, key: 'Enter', ctrlKey: true }, 1)).toBe('\x1b[13;5u');
    expect(enc({ ...base, key: 'Enter', altKey: true }, 1)).toBe('\x1b[13;3u');
    expect(enc({ ...base, key: 'Enter' }, 1)).toBe('\r');
    expect(enc({ ...base, key: 'Escape', keyCode: 27 }, 1)).toBe('\x1b[27u');
    expect(enc({ ...base, key: 'Tab', keyCode: 9, shiftKey: true }, 1)).toBe('\x1b[9;2u');
    expect(enc({ ...base, key: 'i', keyCode: 73, ctrlKey: true }, 1)).toBe('\x1b[105;5u');
    expect(enc({ ...base, key: 'Enter', shiftKey: true }, 0)).toBe('\r');
  });
});

describe('Inline transcript mode, autoHeight, snapshot, and waitFor', () => {
  test('mounts read-only with autoHeight, snapshot, waitFor, and waitForIdle', async () => {
    installDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const term = await mount(host, {
      interactive: false,
      autoHeight: { minRows: 2, maxRows: 5 },
    });
    expect(host.querySelector('.cloudterm-input')).toBeNull();
    expect(host.querySelector('.cloudterm')?.getAttribute('data-interactive')).toBe('false');

    const readyPromise = term.waitFor('DONE', { timeoutMs: 2000 });
    term.write('line 1\r\nline 2\r\nline 3\r\nDONE');
    const matched = await readyPromise;
    expect(matched).toContain('DONE');

    const idleText = await term.waitForIdle(25, 2000);
    expect(idleText).toContain('line 3');

    const snap = term.snapshot();
    expect(snap.text).toContain('DONE');
    expect(snap.altScreen).toBe(false);
    expect(snap.kittyKeyboardFlags).toBe(0);
    expect(host.style.height).not.toBe('');
    term.destroy();
  });
});
