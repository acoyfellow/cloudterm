import type { SearchOptions, SearchMatch } from './search.js';
import type { Recorder } from './timetravel.js';

export interface SearchableTerminal {
  search(query: string, opts?: SearchOptions): SearchMatch[];
  snapshot(): { text: string; cols: number; rows: number; altScreen: boolean };
  serialize(): string;
}

export interface ToolResult {
  content: { type: 'text'; text: string }[];
}

export interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
  execute(input: Record<string, unknown>): Promise<ToolResult>;
}

interface ModelContext {
  registerTool?(tool: WebMcpTool): unknown;
  unregisterTool?(name: string): unknown;
  provideContext?(context: { tools: WebMcpTool[] }): unknown;
}

export interface ExposeOptions {
  prefix?: string;
  recorder?: Recorder;
  maxMatches?: number;
  modelContext?: ModelContext;
}

export interface Exposed {
  tools: WebMcpTool[];
  registered: boolean;
  dispose(): void;
}

const text = (value: unknown): ToolResult => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
});

const searchSchema = {
  type: 'object',
  properties: {
    query: { type: 'string', description: 'Text or regular expression to find.' },
    regex: { type: 'boolean', description: 'Treat query as a regular expression.' },
    caseSensitive: { type: 'boolean' },
  },
  required: ['query'],
};

function searchOptions(input: Record<string, unknown>): SearchOptions {
  return { regex: input.regex === true, caseSensitive: input.caseSensitive === true };
}

function lineTextFromSerialized(serialized: string): (line: number) => string {
  const data = JSON.parse(serialized) as { trimmed?: number; scrollback?: number[]; screen?: number[]; lines?: unknown[] };
  const order = [...(data.scrollback ?? []), ...(data.screen ?? [])];
  const base = data.trimmed ?? 0;
  return (line) => {
    const runs = data.lines?.[order[line - base] ?? -1];
    if (!Array.isArray(runs)) return '';
    return runs.map((run) => (Array.isArray(run) ? String(run[0] ?? '') : '')).join('').trimEnd();
  };
}

export function buildTools(term: SearchableTerminal, options: ExposeOptions = {}): WebMcpTool[] {
  const prefix = options.prefix ?? 'terminal';
  const maxMatches = options.maxMatches ?? 50;
  const tools: WebMcpTool[] = [
    {
      name: `${prefix}_read_screen`,
      description: 'Read the visible terminal screen as plain text.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const snap = term.snapshot();
        return text({ cols: snap.cols, rows: snap.rows, altScreen: snap.altScreen, text: snap.text });
      },
    },
    {
      name: `${prefix}_search_scrollback`,
      description: 'Search the whole scrollback, including lines that scrolled off screen. Returns line numbers and the matching line text.',
      inputSchema: searchSchema,
      annotations: { readOnlyHint: true },
      async execute(input) {
        const matches = term.search(String(input.query ?? ''), searchOptions(input));
        const lineText = lineTextFromSerialized(term.serialize());
        const shown = matches.slice(0, maxMatches).map((m) => ({ ...m, text: lineText(m.line) }));
        return text({ total: matches.length, matches: shown });
      },
    },
  ];
  const recorder = options.recorder;
  if (recorder) {
    tools.push(
      {
        name: `${prefix}_search_history`,
        description: 'Search every screen the terminal has shown over time, including full-screen apps that scrollback never kept. Returns times in ms.',
        inputSchema: searchSchema,
        annotations: { readOnlyHint: true },
        async execute(input) {
          const matches = recorder.searchHistory(String(input.query ?? ''), searchOptions(input));
          return text({ total: matches.length, matches: matches.slice(0, maxMatches) });
        },
      },
      {
        name: `${prefix}_screen_at`,
        description: 'Return the screen exactly as it looked at a past time in ms since recording started.',
        inputSchema: {
          type: 'object',
          properties: { t: { type: 'number', description: 'Time in ms since recording started.' } },
          required: ['t'],
        },
        annotations: { readOnlyHint: true },
        async execute(input) {
          return text(recorder.frameAt(Number(input.t ?? 0)));
        },
      },
    );
  }
  return tools;
}

export function exposeWebMcp(term: SearchableTerminal, options: ExposeOptions = {}): Exposed {
  const tools = buildTools(term, options);
  const ctx = options.modelContext ?? (globalThis.navigator as unknown as { modelContext?: ModelContext } | undefined)?.modelContext;
  let registered = false;
  if (ctx?.registerTool) {
    for (const tool of tools) ctx.registerTool(tool);
    registered = true;
  } else if (ctx?.provideContext) {
    ctx.provideContext({ tools });
    registered = true;
  }
  return {
    tools,
    registered,
    dispose() {
      if (!registered || !ctx?.unregisterTool) return;
      for (const tool of tools) ctx.unregisterTool(tool.name);
    },
  };
}
