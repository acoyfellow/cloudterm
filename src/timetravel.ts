import { createHeadless, type Headless } from './headless.js';
import type { SearchOptions } from './search.js';

export interface RecordedWrite {
  t: number;
  data: string;
}

export interface TimeTravelOptions {
  cols: number;
  rows: number;
  maxScrollback?: number;
  keyframeEveryBytes?: number;
  maxBytes?: number;
  now?: () => number;
}

export interface Frame {
  t: number;
  index: number;
  text: string;
  altScreen: boolean;
}

export interface TimeMatch {
  t: number;
  index: number;
  line: number;
  col: number;
  length: number;
  text: string;
}

interface Keyframe {
  index: number;
  state: string;
}

export interface Recorder {
  write(data: string): void;
  readonly writes: readonly RecordedWrite[];
  readonly bytes: number;
  readonly firstIndex: number;
  frameAt(t: number): Frame;
  frameAtIndex(index: number): Frame;
  searchHistory(query: string, opts?: SearchOptions): TimeMatch[];
  exportCast(): string;
}

const DEFAULT_KEYFRAME_BYTES = 64 * 1024;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;

function screenText(term: Headless): string {
  return term.snapshot().text;
}

function compileQuery(query: string, opts: SearchOptions): RegExp | null {
  if (!query) return null;
  const flags = opts.caseSensitive ? '' : 'i';
  try {
    return opts.regex ? new RegExp(query, flags) : new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
  } catch {
    return null;
  }
}

export function createRecorder(options: TimeTravelOptions): Recorder {
  const now = options.now ?? (() => performance.now());
  const keyframeEvery = options.keyframeEveryBytes ?? DEFAULT_KEYFRAME_BYTES;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const start = now();
  const fresh = () => createHeadless(options.cols, options.rows, { maxScrollback: options.maxScrollback });
  const live = fresh();
  const writes: RecordedWrite[] = [];
  const keyframes: Keyframe[] = [{ index: 0, state: live.serialize() }];
  let firstIndex = 0;
  let bytes = 0;
  let sinceKeyframe = 0;

  const evict = () => {
    while (bytes > maxBytes && keyframes.length > 1) {
      const next = keyframes[1]!;
      for (let i = firstIndex; i < next.index; i++) bytes -= writes[i - firstIndex]!.data.length;
      writes.splice(0, next.index - firstIndex);
      firstIndex = next.index;
      keyframes.shift();
    }
  };

  const rebuild = (index: number): Headless => {
    let kf = keyframes[0]!;
    for (const k of keyframes) if (k.index <= index) kf = k;
    const term = fresh();
    term.restore(kf.state);
    for (let i = kf.index; i < index; i++) term.feedString(writes[i - firstIndex]!.data);
    return term;
  };

  const indexAt = (t: number): number => {
    let lo = 0;
    let hi = writes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (writes[mid]!.t <= t) lo = mid + 1;
      else hi = mid;
    }
    return firstIndex + lo;
  };

  const frameFromIndex = (index: number): Frame => {
    const clamped = Math.max(firstIndex, Math.min(firstIndex + writes.length, index));
    const term = rebuild(clamped);
    const snap = term.snapshot();
    const t = clamped > firstIndex ? writes[clamped - 1 - firstIndex]!.t : 0;
    return { t, index: clamped, text: snap.text, altScreen: snap.altScreen };
  };

  return {
    write(data) {
      writes.push({ t: now() - start, data });
      live.feedString(data);
      bytes += data.length;
      sinceKeyframe += data.length;
      if (sinceKeyframe >= keyframeEvery) {
        keyframes.push({ index: firstIndex + writes.length, state: live.serialize() });
        sinceKeyframe = 0;
      }
      evict();
    },
    get writes() {
      return writes;
    },
    get bytes() {
      return bytes;
    },
    get firstIndex() {
      return firstIndex;
    },
    frameAt(t) {
      return frameFromIndex(indexAt(t));
    },
    frameAtIndex(index) {
      return frameFromIndex(index);
    },
    searchHistory(query, opts = {}) {
      const expression = compileQuery(query, opts);
      if (!expression) return [];
      const matches: TimeMatch[] = [];
      const term = rebuild(firstIndex);
      let previous = screenText(term).split('\n');
      for (let i = firstIndex; i < firstIndex + writes.length; i++) {
        term.feedString(writes[i - firstIndex]!.data);
        const lines = screenText(term).split('\n');
        for (let row = 0; row < lines.length; row++) {
          const text = lines[row]!;
          if (text === previous[row]) continue;
          const hit = expression.exec(text);
          if (!hit) continue;
          matches.push({ t: writes[i - firstIndex]!.t, index: i + 1, line: row, col: hit.index, length: hit[0].length, text });
        }
        previous = lines;
      }
      return matches;
    },
    exportCast() {
      const header = JSON.stringify({ version: 2, width: options.cols, height: options.rows });
      const events = writes.map((w) => JSON.stringify([Number((w.t / 1000).toFixed(4)), 'o', w.data]));
      return [header, ...events].join('\n');
    },
  };
}
