import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '/Users/jcoeyman/.npm/_npx/dd4723f69cd11a73/node_modules/playwright/index.mjs';

const ROOT = '/Users/jcoeyman/cloudflare/cloudterm';
const TERMLAB = '/Users/jcoeyman/cloudflare/termlab';
const CHROME =
  '/Users/jcoeyman/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';

const BASELINE_PAINT_LAYOUT_MS = 1274.3;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? NaN;
};

async function runCmd(cmd: string[], cwd: string): Promise<string> {
  const proc = Bun.spawn(cmd, { cwd, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  if (code !== 0) {
    throw new Error(`Command failed (${code}): ${cmd.join(' ')}\n${out}\n${err}`);
  }
  return out + err;
}

async function measureFryOnce(url: string): Promise<{
  fps: number;
  paintMs: number;
  layoutMs: number;
  scriptMs: number;
  spans: number;
  canvasCount: number;
  svgCount: number;
  rowCount: number;
  minRowLen: number;
  halfBlockOk: boolean;
}> {
  const browser = await chromium.launch({
    executablePath: CHROME,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  let cdp: Awaited<ReturnType<Awaited<ReturnType<typeof browser.newContext>>['newCDPSession']>> | null = null;
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    cdp = await ctx.newCDPSession(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#tui-term .cloudterm-line', { timeout: 10000 });
    await page.waitForTimeout(400);
    await page.keyboard.press('6');
    await page.waitForTimeout(900);

    const events: Array<{ name?: string; ph?: string; dur?: number }> = [];
    cdp.on('Tracing.dataCollected', (m: { value: Array<{ name?: string; ph?: string; dur?: number }> }) => {
      events.push(...m.value);
    });
    const done = Promise.race([
      new Promise<void>((r) => cdp!.once('Tracing.tracingComplete', () => r())),
      new Promise<void>((r) => setTimeout(r, 8000)),
    ]);

    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline,blink.user_timing',
      transferMode: 'ReportEvents',
    });
    await page.waitForTimeout(2000);
    await cdp.send('Tracing.end');
    await done;

    const probe = await page.evaluate(() => {
      const host = document.querySelector('#tui-term');
      if (!host) throw new Error('missing #tui-term');
      const lines = [...host.querySelectorAll('.cloudterm-line')];
      const stageLines = lines.slice(0, -1);
      const foot = lines[lines.length - 1]?.textContent ?? '';
      const fpsMatch = foot.match(new RegExp('(\\d+)\\s+fps'));
      const fps = fpsMatch ? Number(fpsMatch[1]) : 0;
      const lens = stageLines.map((l) => (l.textContent ?? '').length);
      const halfBlockOk = stageLines.every((l) => (l.textContent ?? '').includes('\u2580'));
      return {
        fps,
        spans: host.querySelectorAll('.cloudterm-line span').length,
        canvasCount: host.querySelectorAll('canvas').length,
        svgCount: host.querySelectorAll('svg').length,
        rowCount: stageLines.length,
        minRowLen: Math.min(...lens),
        halfBlockOk,
      };
    });

    if (errors.length > 0) throw new Error(`page errors: ${errors.join('; ')}`);

    let paintMs = 0;
    let layoutMs = 0;
    let scriptMs = 0;
    for (const e of events) {
      if (e.ph !== 'X' || !e.dur) continue;
      const ms = e.dur / 1000;
      if (e.name === 'Paint' || e.name === 'PrePaint' || e.name === 'Layerize') paintMs += ms;
      else if (e.name === 'UpdateLayoutTree' || e.name === 'Layout' || e.name === 'RecalculateStyles') layoutMs += ms;
      else if (e.name === 'FunctionCall' || e.name === 'EvaluateScript') scriptMs += ms;
    }

    return {
      ...probe,
      paintMs: Math.round(paintMs * 10) / 10,
      layoutMs: Math.round(layoutMs * 10) / 10,
      scriptMs: Math.round(scriptMs * 10) / 10,
    };
  } finally {
    await cdp?.detach().catch(() => {});
    await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
  }
}

const failures: string[] = [];
const fastOnly = process.argv.includes('--fry-only');

console.log('[1/5] typecheck + build + size + tests + readme + demo...');
await runCmd(['bun', 'run', 'typecheck'], ROOT);
await runCmd(['bun', 'run', 'build'], ROOT);
const sizeOut = await runCmd(['bun', 'run', 'size'], ROOT);
await runCmd(['perl', '-e', 'alarm 110; exec @ARGV', 'bun', 'test'], ROOT);
await runCmd(['bun', 'run', 'check:readme'], ROOT);
await runCmd(['bun', 'run', 'build:demo'], ROOT);
const gzipMatch = sizeOut.match(new RegExp('gzip:\\s*(\\d+)\\s*bytes'));
const gzipBytes = gzipMatch ? Number(gzipMatch[1]) : 999999;
if (gzipBytes >= 23552) failures.push(`gzipBytes ${gzipBytes} >= 23552`);

console.log('[2/5] 3x headless Chromium CDP-traced 6-fry runs...');
const distDemo = join(ROOT, 'site');
const staticServer = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(req) {
    const pathname = new URL(req.url).pathname;
    const rel = pathname.endsWith('/') ? pathname + 'index.html' : pathname;
    const f = Bun.file(join(distDemo, rel));
    if (await f.exists()) return new Response(f);
    const fIdx = Bun.file(join(distDemo, pathname, 'index.html'));
    if (await fIdx.exists()) return new Response(fIdx);
    return new Response('not found', { status: 404 });
  },
});
const fryRuns = [];
try {
  const tuiUrl = `http://127.0.0.1:${staticServer.port}/tui/`;
  for (let i = 0; i < 3; i++) {
    const r = await measureFryOnce(tuiUrl);
    fryRuns.push(r);
    console.log(`  fry[${i}]: ${r.fps} fps | paint=${r.paintMs}ms layout=${r.layoutMs}ms script=${r.scriptMs}ms | spans=${r.spans} rows=${r.rowCount} minRowLen=${r.minRowLen}`);
  }
} finally {
  staticServer.stop(true);
}

const fryFps = median(fryRuns.map((r) => r.fps));
const fryPaintLayout = Math.round(median(fryRuns.map((r) => r.paintMs + r.layoutMs)) * 10) / 10;
const fryScript = Math.round(median(fryRuns.map((r) => r.scriptMs)) * 10) / 10;
const frySpeedup = Math.round((BASELINE_PAINT_LAYOUT_MS / Math.max(1, fryPaintLayout)) * 100) / 100;

if (fryFps < 58) failures.push(`6-fry median fps ${fryFps} < 58`);
if (frySpeedup < 3) failures.push(`6-fry Paint+Layout speedup ${frySpeedup}x < 3x (${fryPaintLayout}ms vs ${BASELINE_PAINT_LAYOUT_MS}ms)`);
for (const r of fryRuns) {
  if (r.canvasCount !== 0) failures.push(`non-cheating violation: canvasCount=${r.canvasCount}`);
  if (r.svgCount !== 0) failures.push(`non-cheating violation: svgCount=${r.svgCount}`);
  if (!r.halfBlockOk || r.minRowLen < 120) failures.push(`non-cheating violation: innerText incomplete (minRowLen=${r.minRowLen})`);
}

let termlabSummary: Record<string, unknown> = {};
if (!fastOnly) {
  console.log('[3/5] syncing dist into termlab/node_modules/cloudterm/dist (restored on exit)...');
  const targetDir = join(TERMLAB, 'node_modules/cloudterm/dist');
  const backupDir = join(TERMLAB, 'bench/.out/cloudterm-dist-bak');
  mkdirSync(backupDir, { recursive: true });
  const files = ['index.js', 'index.d.ts'];
  for (const f of files) copyFileSync(join(targetDir, f), join(backupDir, f));
  try {
    for (const f of files) copyFileSync(join(ROOT, 'dist', f), join(targetDir, f));

    console.log('[4/5] running termlab traced benchmarks + conformance + usability + ax...');
    await runCmd(['bun', 'bench/run.ts', '3', 'cloudterm'], TERMLAB);
    await runCmd(['bun', 'bench/conformance.ts', 'cloudterm'], TERMLAB);
    await runCmd(['bun', 'bench/usability.ts', 'cloudterm'], TERMLAB);
    await runCmd(['bun', 'bench/ax.ts', 'cloudterm'], TERMLAB);

    const benchJson = JSON.parse(readFileSync(join(TERMLAB, 'bench/.out/bench-results.json'), 'utf8'));
    const confJson = JSON.parse(readFileSync(join(TERMLAB, 'bench/.out/conformance-results.json'), 'utf8'));
    const useJson = JSON.parse(readFileSync(join(TERMLAB, 'bench/.out/usability-results.json'), 'utf8'));
    const axJson = JSON.parse(readFileSync(join(TERMLAB, 'bench/.out/ax-results.json'), 'utf8'));

    const ct = benchJson.terminals.find((t: { id: string }) => t.id === 'cloudterm');
    const cpu = (w: string): number => ct?.timings?.[w]?.cpuMs?.medianMs ?? 9999;

    const targets: Record<string, number> = {
      'unicode-truecolor': 45,
      'sgr-tokens': 24,
      'tui-session': 26,
      'paced-stream': 90,
      'scroll-flood': 38,
      'full-redraw': 22,
      'resize-reflow': 33,
    };

    const cpuMap: Record<string, number> = {};
    for (const [w, maxMs] of Object.entries(targets)) {
      const got = cpu(w);
      cpuMap[w] = got;
      if (got > maxMs) failures.push(`termlab ${w} cpuMs ${got} > ${maxMs}`);
    }

    const confEntry = confJson.terminals.find((t: { id: string }) => t.id === 'cloudterm');
    const useEntry = useJson.terminals.find((t: { id: string }) => t.id === 'cloudterm');
    const axEntry = axJson.terminals.find((t: { id: string }) => t.id === 'cloudterm');

    const confPass = confEntry?.passed ?? 0;
    const confTotal = confEntry?.total ?? 18;
    const usePass = useEntry?.passed ?? 0;
    const useTotal = useEntry?.total ?? 10;
    const axText = axEntry?.reads?.innerText?.matched ?? axEntry?.text?.passed ?? 0;
    const axA11y = axEntry?.reads?.accessibility?.matched ?? axEntry?.a11y?.passed ?? 0;
    const axInput = axEntry?.input?.passed ?? 0;

    if (confPass < confTotal) failures.push(`conformance ${confPass}/${confTotal}`);
    if (usePass < useTotal) failures.push(`usability ${usePass}/${useTotal}`);
    if (axText < 11 || axA11y < 10 || axInput < 8) {
      failures.push(`ax ${axText}/11 ${axA11y}/11 ${axInput}/8`);
    }

    termlabSummary = {
      cpuMs: cpuMap,
      conformance: `${confPass}/${confTotal}`,
      usability: `${usePass}/${useTotal}`,
      ax: { text: axText, a11y: axA11y, input: axInput },
    };
  } finally {
    for (const f of files) copyFileSync(join(backupDir, f), join(targetDir, f));
    rmSync(backupDir, { recursive: true, force: true });
  }
}

console.log('[5/5] Summary:');
console.log(
  JSON.stringify(
    {
      gzipBytes,
      fry: { medianFps: fryFps, paintLayoutMs: fryPaintLayout, speedupVsBaseline: `${frySpeedup}x`, scriptMs: fryScript },
      termlab: termlabSummary,
      failures,
    },
    null,
    2,
  ),
);

if (failures.length > 0) {
  process.exit(1);
}
