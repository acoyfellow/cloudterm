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
interface AutoHeightOptions {
  minRows?: number;
  maxRows?: number;
}
interface Theme {
  background: string;
  foreground: string;
  cursor: string;
  fontFamily: string;
  fontSize: number;
  lineHeight?: number;
  cursorStyle?: 'block' | 'bar' | 'underline';
  selection?: string;
  searchMatch?: string;
  link?: string;
  palette?: readonly string[];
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
interface TerminalSnapshot {
  text: string;
  cols: number;
  rows: number;
  cursor: {
    row: number;
    col: number;
    visible: boolean;
  };
  altScreen: boolean;
  kittyKeyboardFlags: number;
  blocks: CommandBlock[];
}
interface WaitForOptions {
  timeoutMs?: number;
}
interface MountOptions {
  onData?: (data: Uint8Array) => void;
  onResize?: (cols: number, rows: number) => void;
  onTitle?: (title: string) => void;
  onCwd?: (uri: string) => void;
  onClipboard?: (text: string, selection: string) => void;
  onBlock?: (block: CommandBlock) => void;
  theme?: Partial<Theme>;
  maxScrollback?: number;
  predictionMode?: 'off' | 'auto';
  interactive?: boolean;
  autoHeight?: boolean | AutoHeightOptions;
}
interface Terminal {
  write(data: string | Uint8Array): void;
  fit(): void;
  focus(): void;
  setTheme(theme: Partial<Theme>): void;
  destroy(): void;
  search(query: string, opts?: SearchOptions): SearchMatch[];
  findNext(query: string, opts?: SearchOptions): SearchMatch | null;
  findPrevious(query: string, opts?: SearchOptions): SearchMatch | null;
  clearSearch(): void;
  input(data: string | Uint8Array): void;
  serialize(): string;
  restore(data: string): void;
  getBlocks(): CommandBlock[];
  snapshot(): TerminalSnapshot;
  waitFor(pattern: string | RegExp, opts?: WaitForOptions): Promise<string>;
  waitForIdle(idleMs?: number, timeoutMs?: number): Promise<string>;
  readonly cols: number;
  readonly rows: number;
}
declare function mount(el: HTMLElement, opts?: MountOptions): Promise<Terminal>;
export { type AutoHeightOptions, type CommandBlock, MountOptions, type SearchMatch, type SearchOptions, Terminal, TerminalSnapshot, type Theme, WaitForOptions, mount };