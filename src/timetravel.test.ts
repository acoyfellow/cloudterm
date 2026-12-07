import { describe, expect, test } from 'bun:test';
import { createRecorder } from './timetravel.js';

function clock() {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('time travel recorder', () => {
  test('frameAt returns the screen as it was at that time', () => {
    const c = clock();
    const rec = createRecorder({ cols: 20, rows: 3, now: c.now });
    c.advance(100);
    rec.write('first');
    c.advance(100);
    rec.write('\x1b[2J\x1b[Hsecond');
    expect(rec.frameAt(150).text).toBe('first');
    expect(rec.frameAt(250).text).toBe('second');
    expect(rec.frameAt(50).text).toBe('');
  });

  test('recovers alt-screen content that scrollback never kept', () => {
    const c = clock();
    const rec = createRecorder({ cols: 30, rows: 4, now: c.now });
    c.advance(10);
    rec.write('$ htop\r\n');
    c.advance(10);
    rec.write('\x1b[?1049h\x1b[HCPU 97% ERROR fan');
    c.advance(10);
    rec.write('\x1b[?1049l$ ');
    const hits = rec.searchHistory('ERROR');
    expect(hits).toHaveLength(1);
    expect(hits[0]!.t).toBe(20);
    const frame = rec.frameAtIndex(hits[0]!.index);
    expect(frame.altScreen).toBe(true);
    expect(frame.text).toContain('ERROR fan');
    expect(rec.frameAt(1000).text).not.toContain('ERROR');
  });

  test('keyframes give the same frames as full replay', () => {
    const c = clock();
    const sparse = createRecorder({ cols: 40, rows: 6, now: c.now, keyframeEveryBytes: 1 << 30 });
    const c2 = clock();
    const dense = createRecorder({ cols: 40, rows: 6, now: c2.now, keyframeEveryBytes: 64 });
    for (let i = 0; i < 300; i++) {
      const chunk = i % 37 === 0 ? '\x1b[2J\x1b[H' : `\x1b[3${i % 8}mrow ${i}\x1b[0m\r\n`;
      c.advance(5);
      c2.advance(5);
      sparse.write(chunk);
      dense.write(chunk);
    }
    for (const t of [0, 7, 333, 801, 1499, 5000]) expect(dense.frameAt(t).text).toBe(sparse.frameAt(t).text);
  });

  test('maxBytes evicts old history and keeps later frames correct', () => {
    const c = clock();
    const rec = createRecorder({ cols: 20, rows: 3, now: c.now, keyframeEveryBytes: 100, maxBytes: 500 });
    for (let i = 0; i < 200; i++) {
      c.advance(1);
      rec.write(`line ${i}\r\n`);
    }
    expect(rec.bytes).toBeLessThanOrEqual(600);
    expect(rec.firstIndex).toBeGreaterThan(0);
    expect(rec.frameAt(1e9).text).toContain('line 199');
    expect(rec.searchHistory('line 0\\b', { regex: true })).toEqual([]);
  });

  test('exportCast writes asciicast v2', () => {
    const c = clock();
    const rec = createRecorder({ cols: 10, rows: 2, now: c.now });
    c.advance(1500);
    rec.write('hi');
    const [header, event] = rec.exportCast().split('\n');
    expect(JSON.parse(header!)).toEqual({ version: 2, width: 10, height: 2 });
    expect(JSON.parse(event!)).toEqual([1.5, 'o', 'hi']);
  });

  test('jump to any point in 10k writes stays fast with keyframes', () => {
    const c = clock();
    const rec = createRecorder({ cols: 120, rows: 40, now: c.now });
    for (let i = 0; i < 10_000; i++) {
      c.advance(1);
      rec.write(`\x1b[3${i % 8}m${'x'.repeat(60)} ${i}\x1b[0m\r\n`);
    }
    const started = performance.now();
    for (const t of [10, 2_500, 5_000, 7_500, 9_999]) rec.frameAt(t);
    const perJump = (performance.now() - started) / 5;
    console.log(`time travel: ${rec.bytes} bytes recorded, ${perJump.toFixed(1)} ms per jump`);
    expect(perJump).toBeLessThan(100);
  });
});
