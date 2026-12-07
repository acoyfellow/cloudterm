import { c as SearchOptions, r as Recorder, s as SearchMatch } from "./timetravel-DnTuVt78.js";

interface SearchableTerminal {
  search(query: string, opts?: SearchOptions): SearchMatch[];
  snapshot(): {
    text: string;
    cols: number;
    rows: number;
    altScreen: boolean;
  };
  serialize(): string;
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
  recorder?: Recorder;
  maxMatches?: number;
  modelContext?: ModelContext;
}
interface Exposed {
  tools: WebMcpTool[];
  registered: boolean;
  dispose(): void;
}
declare function buildTools(term: SearchableTerminal, options?: ExposeOptions): WebMcpTool[];
declare function exposeWebMcp(term: SearchableTerminal, options?: ExposeOptions): Exposed;
export { ExposeOptions, Exposed, SearchableTerminal, ToolResult, WebMcpTool, buildTools, exposeWebMcp };