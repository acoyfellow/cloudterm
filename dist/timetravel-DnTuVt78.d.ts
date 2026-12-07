interface SearchOptions {
  caseSensitive?: boolean;
  regex?: boolean;
}
interface SearchMatch {
  line: number;
  col: number;
  length: number;
}
interface RecordedWrite {
  t: number;
  data: string;
}
interface TimeTravelOptions {
  cols: number;
  rows: number;
  maxScrollback?: number;
  keyframeEveryBytes?: number;
  maxBytes?: number;
  now?: () => number;
}
interface Frame {
  t: number;
  index: number;
  text: string;
  altScreen: boolean;
}
interface TimeMatch {
  t: number;
  index: number;
  line: number;
  col: number;
  length: number;
  text: string;
}
interface Recorder {
  write(data: string): void;
  readonly writes: readonly RecordedWrite[];
  readonly bytes: number;
  readonly firstIndex: number;
  frameAt(t: number): Frame;
  frameAtIndex(index: number): Frame;
  searchHistory(query: string, opts?: SearchOptions): TimeMatch[];
  exportCast(): string;
}
declare function createRecorder(options: TimeTravelOptions): Recorder;
export { TimeTravelOptions as a, SearchOptions as c, TimeMatch as i, RecordedWrite as n, createRecorder as o, Recorder as r, SearchMatch as s, Frame as t };