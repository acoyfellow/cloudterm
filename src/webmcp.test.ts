import { describe, expect, test } from 'bun:test';
import { createHeadless } from './headless.js';
import { createRecorder } from './timetravel.js';
import { exposeWebMcp, type WebMcpTool } from './webmcp.js';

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

describe('WebMCP exposure', () => {
  test('registers read-only tools and finds a line that scrolled off screen', async () => {
    const term = createHeadless(40, 5, { maxScrollback: 50 });
    term.feedString(['boot ok', 'ERROR disk full', ...Array.from({ length: 30 }, (_, i) => `tick ${i}`)].join('\r\n'));
    const ctx = fakeModelContext();
    const exposed = exposeWebMcp(term, { modelContext: ctx });
    expect(exposed.registered).toBe(true);
    expect([...ctx.tools.keys()]).toEqual(['terminal_read_screen', 'terminal_search_scrollback']);
    expect([...ctx.tools.values()].every((t) => t.annotations?.readOnlyHint === true)).toBe(true);
    const screen = await call(ctx.tools.get('terminal_read_screen'), {});
    expect(screen.text).not.toContain('ERROR');
    const found = await call(ctx.tools.get('terminal_search_scrollback'), { query: 'error' });
    expect(found.total).toBe(1);
    expect(found.matches[0].text).toBe('ERROR disk full');
    exposed.dispose();
    expect(ctx.tools.size).toBe(0);
  });

  test('line text stays correct after scrollback trimming', async () => {
    const term = createHeadless(20, 3, { maxScrollback: 2 });
    term.feedString('a\r\nb\r\nc\r\nd\r\ne\r\nf\r\ngoal');
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx });
    const found = await call(ctx.tools.get('terminal_search_scrollback'), { query: 'goal' });
    expect(found.matches[0]).toEqual({ line: 6, col: 0, length: 4, text: 'goal' });
  });

  test('with a recorder, agents can search and view past full-screen frames', async () => {
    let now = 0;
    const rec = createRecorder({ cols: 30, rows: 4, now: () => now });
    now = 5;
    rec.write('$ top\r\n');
    now = 10;
    rec.write('\x1b[?1049h\x1b[Hload 9.1 PANIC');
    now = 15;
    rec.write('\x1b[?1049l$ ');
    const term = createHeadless(30, 4);
    const ctx = fakeModelContext();
    exposeWebMcp(term, { modelContext: ctx, recorder: rec, prefix: 'shell' });
    const hits = await call(ctx.tools.get('shell_search_history'), { query: 'PANIC' });
    expect(hits.total).toBe(1);
    const frame = await call(ctx.tools.get('shell_screen_at'), { t: hits.matches[0].t });
    expect(frame.altScreen).toBe(true);
    expect(frame.text).toContain('PANIC');
  });

  test('does nothing when the browser has no model context', () => {
    const exposed = exposeWebMcp(createHeadless(10, 2), { modelContext: {} });
    expect(exposed.registered).toBe(false);
    expect(exposed.tools).toHaveLength(2);
  });
});
