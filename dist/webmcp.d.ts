interface CommandBlock {
  id: number;
  promptLine: number;
  commandLine: number;
  outputLine: number;
  endLine: number;
  command: string;
  output: string;
  exitCode: number | null;
  state: 'prompt' | 'running' | 'done';
}
interface SearchOptions {
  caseSensitive?: boolean;
  regex?: boolean;
}
interface SearchMatch {
  line: number;
  col: number;
  length: number;
}
interface AgentTerminal {
  search(query: string, opts?: SearchOptions): SearchMatch[];
  snapshot(): {
    text: string;
    cols: number;
    rows: number;
    altScreen: boolean;
    blocks: CommandBlock[];
  };
  serialize(): string;
  input?(data: string): void;
}
interface ToolResult {
  content: {
    type: 'text';
    text: string;
  }[];
}
interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: {
    readOnlyHint?: boolean;
  };
  execute(input: Record<string, unknown>): Promise<ToolResult>;
}
interface ModelContext {
  registerTool?(tool: WebMcpTool): unknown;
  unregisterTool?(name: string): unknown;
  provideContext?(context: {
    tools: WebMcpTool[];
  }): unknown;
}
interface ExposeOptions {
  prefix?: string;
  maxMatches?: number;
  allowInput?: boolean;
  confirm?: (data: string) => boolean | Promise<boolean>;
  pollMs?: number;
  modelContext?: ModelContext;
}
interface Exposed {
  tools: WebMcpTool[];
  registered: boolean;
  dispose(): void;
}
declare function buildTools(term: AgentTerminal, options?: ExposeOptions): WebMcpTool[];
declare function exposeWebMcp(term: AgentTerminal, options?: ExposeOptions): Exposed;
export { AgentTerminal, ExposeOptions, Exposed, ToolResult, WebMcpTool, buildTools, exposeWebMcp };