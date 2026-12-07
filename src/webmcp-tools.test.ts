import { describe, expect, test } from 'bun:test';
import { createHeadless } from './headless.js';
import { exposeWebMcp, type WebMcpTool } from './webmcp.js';

const READ_TOOLS = ['read_screen', 'search_scrollback', 'last_command', 'wait_for', 'diff', 'errors', 'links'];
const INPUT_TOOLS = ['type', 'key', 'run'];

function fakeModelContext() {
  const tools = new Map<string, WebMcpTool>();
  return {
    tools,
    registerTool(tool: WebMcpTool) {
      tools.set(tool.name, tool);
    },
    unregisterTool(name: string) {
      tools.delete(name);
    },
  };
}

async function call(tool: WebMcpTool | undefined, input: Record<string, unknown>) {
  if (!tool) throw new Error('missing tool');
  const result = await tool.execute(input);
  return JSON.parse(result.content[0]!.text);
}

function fakeShell(opts: { marks: boolean }) {
  const term = createHeadless(60, 8);
  const typed: string[] = [];
  let line = '';
  const prompt = () => term.feedString(opts.marks ? '\x1b]133;A\x07$ \x1b]133;B\x07' : '$ ');
  const outputs: Record<string, [string, number]> = {
    'echo hi': ['hi', 0],
    'ls nope': ['ls: nope: No such file or directory', 1],
  };
  const answer = (command: string) => {
    const [out, code] = outputs[command] ?? [`${command}: command not found`, 127];
    term.feedString(opts.marks ? `\x1b]133;C\x07\r\n${out}\r\n\x1b]133;D;${code}\x07` : `\r\n${out}\r\n`);
    prompt();
  };
  const shell = Object.assign(term, {
    input(data: string) {
      typed.push(data);
      for (const ch of data) {
        if (ch === '\r') {
          const command = line;
          line = '';
          setTimeout(() => answer(command), 20);
        } else if (ch >= ' ') {
          line += ch;
          term.feedString(ch);
        }
      }
    },
  });
  prompt();
  return { term: shell, typed };
}

describe('WebMCP agent tools', () => {
  test('input tools are on by default when the terminal can take input', () => {
    const { term } = fakeShell({ marks: true });
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx });
    expect([...ctx.tools.keys()]).toEqual([...READ_TOOLS, ...INPUT_TOOLS].map((n) => `terminal_${n}`));
    const readOnly = [...ctx.tools.values()].filter((t) => t.annotations?.readOnlyHint).map((t) => t.name);
    expect(readOnly).toEqual(READ_TOOLS.map((n) => `terminal_${n}`));
  });

  test('allowInput false leaves only read tools', () => {
    const { term } = fakeShell({ marks: true });
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx, allowInput: false });
    expect([...ctx.tools.keys()]).toEqual(READ_TOOLS.map((n) => `terminal_${n}`));
  });

  test('run returns output and exit code from OSC 133 marks', async () => {
    const { term, typed } = fakeShell({ marks: true });
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx, pollMs: 5 });
    const ok = await call(ctx.tools.get('terminal_run'), { command: 'echo hi', timeoutMs: 2_000 });
    expect(ok).toMatchObject({ sent: true, marks: true, timedOut: false, exitCode: 0 });
    expect(ok.output).toContain('hi');
    const bad = await call(ctx.tools.get('terminal_run'), { command: 'ls nope', timeoutMs: 2_000 });
    expect(bad.exitCode).toBe(1);
    expect(typed).toEqual(['echo hi\r', 'ls nope\r']);
    const last = await call(ctx.tools.get('terminal_last_command'), {});
    expect(last).toMatchObject({ found: true, command: 'ls nope', exitCode: 1, state: 'done' });
    const errors = await call(ctx.tools.get('terminal_errors'), {});
    expect(errors.failedCommands).toEqual([{ command: 'ls nope', exitCode: 1 }]);
    expect(errors.lines.map((l: { text: string }) => l.text)).toContain('ls: nope: No such file or directory');
  });

  test('run falls back to idle output without marks', async () => {
    const { term } = fakeShell({ marks: false });
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx, pollMs: 5 });
    const result = await call(ctx.tools.get('terminal_run'), { command: 'echo hi', timeoutMs: 3_000 });
    expect(result).toMatchObject({ sent: true, marks: false, timedOut: false, exitCode: null });
    expect(result.text).toContain('hi');
    const last = await call(ctx.tools.get('terminal_last_command'), {});
    expect(last.found).toBe(false);
  });

  test('confirm can refuse input, and nothing is typed', async () => {
    const { term, typed } = fakeShell({ marks: true });
    const ctx = fakeModelContext();
    const asked: string[] = [];
    exposeWebMcp(term, { modelContext: ctx, confirm: (data) => (asked.push(data), false) });
    expect(await call(ctx.tools.get('terminal_type'), { text: 'rm -rf /' })).toEqual({ sent: false });
    expect(await call(ctx.tools.get('terminal_run'), { command: 'echo hi' })).toEqual({ sent: false });
    expect(asked).toEqual(['rm -rf /', 'echo hi\r']);
    expect(typed).toEqual([]);
  });

  test('key maps names to bytes and rejects unknown keys', async () => {
    const { term, typed } = fakeShell({ marks: true });
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx });
    for (const key of ['ctrl-c', 'Enter', 'up', 'escape', 'ctrl+d']) await call(ctx.tools.get('terminal_key'), { key });
    expect(typed).toEqual(['\x03', '\r', '\x1b[A', '\x1b', '\x04']);
    const bad = await call(ctx.tools.get('terminal_key'), { key: 'hyper-q' });
    expect(bad.sent).toBe(false);
  });

  test('wait_for resolves on a pattern and times out honestly', async () => {
    const term = createHeadless(40, 4);
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx, pollMs: 5 });
    setTimeout(() => term.feedString('server ready on :8787'), 30);
    const ready = await call(ctx.tools.get('terminal_wait_for'), { pattern: 'ready on :\\d+', regex: true, timeoutMs: 1_000 });
    expect(ready.ok).toBe(true);
    const never = await call(ctx.tools.get('terminal_wait_for'), { pattern: 'never', timeoutMs: 60 });
    expect(never).toMatchObject({ ok: false, timedOut: true });
    const idle = await call(ctx.tools.get('terminal_wait_for'), { idleMs: 30, timeoutMs: 1_000 });
    expect(idle.ok).toBe(true);
  });

  test('diff returns only rows that changed since the last read', async () => {
    const term = createHeadless(30, 4);
    term.feedString('one\r\ntwo');
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx });
    const first = await call(ctx.tools.get('terminal_diff'), {});
    expect(first.changed).toEqual([{ row: 0, text: 'one' }, { row: 1, text: 'two' }]);
    term.feedString('\r\nthree');
    const second = await call(ctx.tools.get('terminal_diff'), {});
    expect(second.changed).toEqual([{ row: 2, text: 'three' }]);
    const third = await call(ctx.tools.get('terminal_diff'), {});
    expect(third.changed).toEqual([]);
  });

  test('errors finds red text and stack frames, not ordinary lines', async () => {
    const term = createHeadless(60, 8);
    term.feedString('all good\r\n\x1b[31mboom\x1b[0m\r\n\x1b[38;2;230;40;40mtruecolor red\x1b[0m\r\n    at run (src/app.ts:4:2)\r\nfine');
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx });
    const result = await call(ctx.tools.get('terminal_errors'), {});
    const texts = result.lines.map((l: { text: string }) => l.text);
    expect(texts).toEqual(['boom', 'truecolor red', '    at run (src/app.ts:4:2)']);
    expect(result.lines[0].red).toBe(true);
  });

  test('links lists OSC 8 hyperlinks, urls, and file paths once each', async () => {
    const term = createHeadless(80, 6);
    term.feedString('\x1b]8;;https://example.com/docs\x07docs\x1b]8;;\x07 see https://termlab.coey.dev/\r\nerror in src/grid.ts:120:4 and ./demo/main.ts\r\nagain https://termlab.coey.dev/');
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx });
    const { links } = await call(ctx.tools.get('terminal_links'), {});
    expect(links).toEqual([
      { kind: 'hyperlink', target: 'https://example.com/docs', line: 0 },
      { kind: 'url', target: 'https://termlab.coey.dev/', line: 0 },
      { kind: 'path', target: 'src/grid.ts:120:4', line: 1 },
      { kind: 'path', target: './demo/main.ts', line: 1 },
    ]);
  });
});
