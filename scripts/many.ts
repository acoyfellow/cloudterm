import { createHeadless } from '../src/headless.ts';

const COLS = 80;
const ROWS = 24;
const LINE = '\x1b[32m$\x1b[0m echo hello from terminal\r\nhello from terminal\r\n';
const COUNTS = [1_000, 10_000, 100_000, 1_000_000];
const SCROLLBACKS = [10_000, 0];

function heapMb(): number {
  Bun.gc(true);
  return process.memoryUsage().heapUsed / 1024 / 1024;
}

function runOne(count: number, maxScrollback: number): void {
  const before = heapMb();
  const rssBefore = process.memoryUsage().rss / 1024 / 1024;
  const started = performance.now();
  const terms = new Array(count);
  for (let i = 0; i < count; i++) terms[i] = createHeadless(COLS, ROWS, { maxScrollback });
  const createMs = performance.now() - started;
  const writeStart = performance.now();
  for (const t of terms) t.feedString(LINE);
  const writeMs = performance.now() - writeStart;
  const heap = heapMb() - before;
  const rss = process.memoryUsage().rss / 1024 / 1024 - rssBefore;
  console.log(JSON.stringify({ count, maxScrollback, createMs, writeMs, heap, rss, alive: terms.length }));
}

async function main(): Promise<void> {
  const [, , countArg, sbArg] = process.argv;
  if (countArg) {
    runOne(Number(countArg), Number(sbArg));
    return;
  }
  console.log(`headless ${COLS}x${ROWS}, one prompt+output write each, Bun ${Bun.version}, one process per row`);
  console.log('count      scrollback  create ms   write ms   rss MB     KB/term   us/create  us/write');
  for (const maxScrollback of SCROLLBACKS) {
    for (const count of COUNTS) {
      const proc = Bun.spawn(['bun', import.meta.path, String(count), String(maxScrollback)], { stdout: 'pipe', stderr: 'pipe' });
      const timer = setTimeout(() => proc.kill(), 100_000);
      const out = await new Response(proc.stdout).text();
      clearTimeout(timer);
      const code = await proc.exited;
      if (code !== 0) {
        console.log(`${String(count).padEnd(10)} ${String(maxScrollback).padEnd(11)} failed (exit ${code})`);
        continue;
      }
      const r = JSON.parse(out.trim());
      console.log(
        [
          String(r.count).padEnd(10),
          String(r.maxScrollback).padEnd(11),
          r.createMs.toFixed(0).padStart(9),
          r.writeMs.toFixed(0).padStart(10),
          r.rss.toFixed(0).padStart(9),
          ((r.rss * 1024) / r.count).toFixed(1).padStart(10),
          ((r.createMs * 1000) / r.count).toFixed(2).padStart(10),
          ((r.writeMs * 1000) / r.count).toFixed(2).padStart(9),
        ].join(' '),
      );
    }
  }
}

await main();
