import type { CommandBlock } from './grid.js';
import type { SearchOptions, SearchMatch } from './search.js';

export interface AgentTerminal {
  search(query: string, opts?: SearchOptions): SearchMatch[];
  snapshot(): { text: string; cols: number; rows: number; altScreen: boolean; blocks: CommandBlock[] };
  serialize(): string;
  input?(data: string): void;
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
  maxMatches?: number;
  allowInput?: boolean;
  confirm?: (data: string) => boolean | Promise<boolean>;
  pollMs?: number;
  modelContext?: ModelContext;
}

export interface Exposed {
  tools: WebMcpTool[];
  registered: boolean;
  dispose(): void;
}

interface SerializedGrid {
  trimmed?: number;
  scrollback?: number[];
  screen?: number[];
  lines?: [string, number][][];
  attrs?: { fg: number; link?: string }[];
}

interface Line {
  line: number;
  text: string;
  runs: [string, number][];
}

const KEYS: Record<string, string> = {
  enter: '\r',
  tab: '\t',
  escape: '\x1b',
  backspace: '\x7f',
  up: '\x1b[A',
  down: '\x1b[B',
  right: '\x1b[C',
  left: '\x1b[D',
  home: '\x1b[H',
  end: '\x1b[F',
  pageup: '\x1b[5~',
  pagedown: '\x1b[6~',
  delete: '\x1b[3~',
  space: ' ',
};

const ERROR_TEXT = new RegExp('\\b(error|fatal|panic|exception|traceback|failed|denied|not found|no such file|cannot|permission)\\b|^\\s+at \\S+ \\(', 'i');
const SLASH = '[/]';
const URL_TEXT = new RegExp(`https?:${SLASH}${SLASH}[^\\s"'<>)\\]]+`, 'g');
const SCHEME_MARK = ':' + '/'.repeat(2);
const PATH_TEXT = new RegExp('(?:^|\\s)((?:\\.{0,2}\\/|~\\/)?[\\w.-]+(?:\\/[\\w.-]+)+\\.[a-z0-9]+(?::\\d+){0,2})', 'gi');
const RED_ANSI = new Set([1, 9, 160, 161, 196, 197, 124, 88]);
const TRUECOLOR = 0x01000000;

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

const timeoutSchema = { type: 'number', description: 'Give up after this many ms. Default 10000.' };

function searchOptions(input: Record<string, unknown>): SearchOptions {
  return { regex: input.regex === true, caseSensitive: input.caseSensitive === true };
}

function isRed(fg: number): boolean {
  if (RED_ANSI.has(fg)) return true;
  if ((fg & TRUECOLOR) === 0 || fg < 0) return false;
  const r = (fg >> 16) & 0xff;
  const g = (fg >> 8) & 0xff;
  const b = fg & 0xff;
  return r > 150 && g < 110 && b < 110;
}

function readGrid(term: AgentTerminal): { lines: Line[]; attrs: NonNullable<SerializedGrid['attrs']> } {
  const data = JSON.parse(term.serialize()) as SerializedGrid;
  const order = [...(data.scrollback ?? []), ...(data.screen ?? [])];
  const base = data.trimmed ?? 0;
  const lines = order.map((index, i) => {
    const runs = data.lines?.[index] ?? [];
    return { line: base + i, runs, text: runs.map((run) => run[0]).join('').trimEnd() };
  });
  return { lines, attrs: data.attrs ?? [] };
}

function screenLines(term: AgentTerminal): string[] {
  return term.snapshot().text.split('\n');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function compile(pattern: string, regex: boolean): RegExp {
  return regex ? new RegExp(pattern) : new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
}

function keyBytes(name: string): string | null {
  const key = name.toLowerCase().trim();
  if (KEYS[key] !== undefined) return KEYS[key]!;
  const ctrl = new RegExp('^(?:ctrl|control)[-+]([a-z])$').exec(key);
  if (ctrl) return String.fromCharCode(ctrl[1]!.charCodeAt(0) - 96);
  return null;
}

function lastBlock(term: AgentTerminal): CommandBlock | null {
  const blocks = term.snapshot().blocks;
  return blocks.length ? blocks[blocks.length - 1]! : null;
}

export function buildTools(term: AgentTerminal, options: ExposeOptions = {}): WebMcpTool[] {
  const prefix = options.prefix ?? 'terminal';
  const maxMatches = options.maxMatches ?? 50;
  const pollMs = options.pollMs ?? 50;
  const allowInput = (options.allowInput ?? true) && typeof term.input === 'function';
  let lastSeen: string[] = [];

  const waitUntil = async (done: () => boolean, timeoutMs: number): Promise<boolean> => {
    const deadline = Date.now() + timeoutMs;
    while (!done()) {
      if (Date.now() >= deadline) return false;
      await sleep(pollMs);
    }
    return true;
  };

  const waitIdle = async (idleMs: number, timeoutMs: number): Promise<boolean> => {
    const deadline = Date.now() + timeoutMs;
    let previous = term.snapshot().text;
    let stableSince = Date.now();
    while (Date.now() - stableSince < idleMs) {
      if (Date.now() >= deadline) return false;
      await sleep(Math.min(pollMs, idleMs));
      const current = term.snapshot().text;
      if (current !== previous) {
        previous = current;
        stableSince = Date.now();
      }
    }
    return true;
  };

  const send = async (data: string): Promise<boolean> => {
    if (options.confirm && !(await options.confirm(data))) return false;
    term.input!(data);
    return true;
  };

  const tools: WebMcpTool[] = [
    {
      name: `${prefix}_read_screen`,
      description: 'Read the visible terminal screen as plain text.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const snap = term.snapshot();
        lastSeen = snap.text.split('\n');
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
        const byLine = new Map(readGrid(term).lines.map((l) => [l.line, l.text]));
        const shown = matches.slice(0, maxMatches).map((m) => ({ ...m, text: byLine.get(m.line) ?? '' }));
        return text({ total: matches.length, matches: shown });
      },
    },
    {
      name: `${prefix}_last_command`,
      description: 'Return the most recent shell command, its output, exit code, and state. Needs a shell that emits OSC 133 prompt marks.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const block = [...term.snapshot().blocks].reverse().find((b) => b.command !== '' || b.state !== 'prompt');
        if (!block) return text({ found: false, reason: 'No OSC 133 command marks seen. Use read_screen instead.' });
        return text({ found: true, command: block.command, output: block.output, exitCode: block.exitCode, state: block.state });
      },
    },
    {
      name: `${prefix}_wait_for`,
      description: 'Wait until the screen contains a pattern, or until output stops changing when no pattern is given. Returns the screen.',
      inputSchema: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Text or regular expression to wait for. Omit to wait for idle.' },
          regex: { type: 'boolean' },
          idleMs: { type: 'number', description: 'Quiet time that counts as idle. Default 300.' },
          timeoutMs: timeoutSchema,
        },
      },
      annotations: { readOnlyHint: true },
      async execute(input) {
        const timeoutMs = Number(input.timeoutMs ?? 10_000);
        const pattern = typeof input.pattern === 'string' && input.pattern ? compile(input.pattern, input.regex === true) : null;
        const ok = pattern
          ? await waitUntil(() => pattern.test(term.snapshot().text), timeoutMs)
          : await waitIdle(Number(input.idleMs ?? 300), timeoutMs);
        return text({ ok, timedOut: !ok, text: term.snapshot().text });
      },
    },
    {
      name: `${prefix}_diff`,
      description: 'Return only the screen rows that changed since this agent last read the screen. The first call returns every non-empty row.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const now = screenLines(term);
        const changed = now
          .map((line, row) => ({ row, text: line }))
          .filter(({ row, text: line }) => line !== (lastSeen[row] ?? '') && (line !== '' || lastSeen[row]));
        const cleared = lastSeen.length > now.length ? lastSeen.length - now.length : 0;
        lastSeen = now;
        return text({ changed, clearedRowsAtBottom: cleared });
      },
    },
    {
      name: `${prefix}_errors`,
      description: 'Find lines that look like errors: red text, error words, stack frames, and commands that exited non-zero.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const { lines, attrs } = readGrid(term);
        const hits = lines
          .filter((l) => l.text)
          .map((l) => {
            const red = l.runs.some(([chunk, attr]) => chunk.trim() !== '' && isRed(attrs[attr]?.fg ?? -1));
            const words = ERROR_TEXT.test(l.text);
            return red || words ? { line: l.line, text: l.text, red, words } : null;
          })
          .filter((hit) => hit !== null)
          .slice(-maxMatches);
        const failed = term
          .snapshot()
          .blocks.filter((b) => b.exitCode !== null && b.exitCode !== 0)
          .map((b) => ({ command: b.command, exitCode: b.exitCode }));
        return text({ lines: hits, failedCommands: failed });
      },
    },
    {
      name: `${prefix}_links`,
      description: 'List URLs and file paths in the scrollback and screen, including OSC 8 hyperlinks.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const { lines, attrs } = readGrid(term);
        const seen = new Set<string>();
        const found: { kind: 'hyperlink' | 'url' | 'path'; target: string; line: number }[] = [];
        const add = (kind: 'hyperlink' | 'url' | 'path', target: string, line: number) => {
          const key = `${kind}:${target}`;
          if (seen.has(key)) return;
          seen.add(key);
          found.push({ kind, target, line });
        };
        for (const l of lines) {
          for (const [, attr] of l.runs) {
            const link = attrs[attr]?.link;
            if (link) add('hyperlink', link, l.line);
          }
          for (const m of l.text.matchAll(URL_TEXT)) add('url', m[0], l.line);
          for (const m of l.text.matchAll(PATH_TEXT)) if (!m[1]!.includes(SCHEME_MARK)) add('path', m[1]!, l.line);
        }
        return text({ links: found.slice(-maxMatches) });
      },
    },
  ];

  if (allowInput) {
    tools.push(
      {
        name: `${prefix}_type`,
        description: 'Type text into the terminal as if pasted. Does not press Enter unless the text ends with \\r.',
        inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
        async execute(input) {
          const sent = await send(String(input.text ?? ''));
          return text({ sent });
        },
      },
      {
        name: `${prefix}_key`,
        description: `Press one key. Names: ${Object.keys(KEYS).join(', ')}, or ctrl-a through ctrl-z (ctrl-c interrupts).`,
        inputSchema: { type: 'object', properties: { key: { type: 'string' } }, required: ['key'] },
        async execute(input) {
          const bytes = keyBytes(String(input.key ?? ''));
          if (bytes === null) return text({ sent: false, reason: `Unknown key: ${String(input.key)}` });
          return text({ sent: await send(bytes) });
        },
      },
      {
        name: `${prefix}_run`,
        description: 'Type a command, press Enter, wait for it to finish, and return its output and exit code. Uses OSC 133 marks when the shell emits them, otherwise waits for idle output.',
        inputSchema: {
          type: 'object',
          properties: { command: { type: 'string' }, timeoutMs: timeoutSchema },
          required: ['command'],
        },
        async execute(input) {
          const command = String(input.command ?? '');
          const timeoutMs = Number(input.timeoutMs ?? 30_000);
          const open = lastBlock(term);
          const watchId = open && open.state !== 'done' ? open.id : (open?.id ?? 0) + 1;
          const watched = () => term.snapshot().blocks.find((b) => b.id === watchId) ?? null;
          if (!(await send(`${command}\r`))) return text({ sent: false });
          const usesMarks = open !== null;
          if (usesMarks) {
            const done = await waitUntil(() => watched()?.state === 'done', timeoutMs);
            const block = watched();
            return text({ sent: true, marks: true, timedOut: !done, output: block?.output ?? '', exitCode: block?.exitCode ?? null });
          }
          const idle = await waitIdle(400, timeoutMs);
          return text({ sent: true, marks: false, timedOut: !idle, exitCode: null, text: term.snapshot().text });
        },
      },
    );
  }
  return tools;
}

export function exposeWebMcp(term: AgentTerminal, options: ExposeOptions = {}): Exposed {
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
