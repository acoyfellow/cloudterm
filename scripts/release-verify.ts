import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const pwPath = '/Users/jcoeyman/.npm/_npx/dd4723f69cd11a73/node_modules/playwright/index.mjs';
const chromiumBin =
  '/Users/jcoeyman/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const cloudtermRoot = '/Users/jcoeyman/cloudflare/cloudterm';
const termlabRoot = '/Users/jcoeyman/cloudflare/termlab';
const localOnly = process.argv.includes('--local');

const cloudtermBase = localOnly
  ? 'http:' + String.fromCharCode(47, 47) + 'localhost:4173'
  : ['https:', '', 'cloudterm.customer0.dev'].join('/');
const termlabBase = ['https:', '', 'termlab.coey.dev'].join('/');

function runCmd(cmd: string, args: string[], cwd?: string): string {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8' }).trim();
}

async function main() {
  const failures: string[] = [];
  const report: Record<string, unknown> = { mode: localOnly ? 'local' : 'production' };

  if (!localOnly) {
    const ctPkg = JSON.parse(readFileSync(join(cloudtermRoot, 'package.json'), 'utf8')) as { version: string };
    const expected = ctPkg.version;
    report.cloudtermVersion = expected;
    if (expected !== '0.0.19') failures.push(`cloudterm package.json version is ${expected}, expected 0.0.19`);

    const npmVer = runCmd('npm', ['view', 'cloudterm', 'version']);
    report.npmVersion = npmVer;
    if (npmVer !== expected) failures.push(`npm view cloudterm version is ${npmVer}, expected ${expected}`);

    const ctDirty = runCmd('git', ['status', '--short'], cloudtermRoot);
    const tlDirty = runCmd('git', ['status', '--short'], termlabRoot);
    report.gitClean = { cloudterm: ctDirty === '', termlab: tlDirty === '' };
    if (ctDirty !== '') failures.push(`cloudterm git tree dirty:\n${ctDirty}`);
    if (tlDirty !== '') failures.push(`termlab git tree dirty:\n${tlDirty}`);

    const tlPkg = JSON.parse(readFileSync(join(termlabRoot, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const tlCtInstalled = JSON.parse(
      readFileSync(join(termlabRoot, 'node_modules/cloudterm/package.json'), 'utf8'),
    ) as { version: string };
    report.termlabCloudterm = { dep: tlPkg.dependencies?.cloudterm, installed: tlCtInstalled.version };
    if (tlCtInstalled.version !== expected) {
      failures.push(`termlab installed cloudterm is ${tlCtInstalled.version}, expected ${expected}`);
    }

    const bench = JSON.parse(readFileSync(join(termlabRoot, 'src/lib/bench-results.json'), 'utf8')) as {
      workloads: Record<string, string>;
      terminals: Array<{ id: string; version: string; timings: Record<string, { cpuMs?: { medianMs: number } }> }>;
    };
    const conf = JSON.parse(readFileSync(join(termlabRoot, 'src/lib/conformance-results.json'), 'utf8')) as {
      terminals: Array<{ id: string; passed: number; total: number }>;
    };
    const use = JSON.parse(readFileSync(join(termlabRoot, 'src/lib/usability-results.json'), 'utf8')) as {
      terminals: Array<{ id: string; passed: number; total: number }>;
    };
    const ax = JSON.parse(readFileSync(join(termlabRoot, 'src/lib/ax-results.json'), 'utf8')) as {
      terminals: Array<{
        id: string;
        reads: { innerText: { matched: number }; accessibility: { matched: number } };
        input: { passed: number };
      }>;
    };

    const ctBench = bench.terminals.find((t) => t.id === 'cloudterm');
    const ctConf = conf.terminals.find((t) => t.id === 'cloudterm');
    const ctUse = use.terminals.find((t) => t.id === 'cloudterm');
    const ctAx = ax.terminals.find((t) => t.id === 'cloudterm');

    report.termlabBench = {
      cloudtermVersion: ctBench?.version,
      workloads: Object.keys(bench.workloads),
      conformance: ctConf ? `${ctConf.passed}/${ctConf.total}` : 'missing',
      usability: ctUse ? `${ctUse.passed}/${ctUse.total}` : 'missing',
      ax: ctAx
        ? `${ctAx.reads.innerText.matched}/11 · ${ctAx.reads.accessibility.matched}/11 · ${ctAx.input.passed}/8`
        : 'missing',
    };

    if (ctBench?.version !== expected) {
      failures.push(`termlab bench-results cloudterm version is ${ctBench?.version}, expected ${expected}`);
    }
    if (!bench.workloads['halfblock-60hz'] || !bench.workloads['shader-60hz']) {
      failures.push('termlab bench-results missing halfblock-60hz or shader-60hz');
    }
    if (!ctConf || ctConf.passed < 18) failures.push(`conformance ${ctConf?.passed}/18 < 18`);
    if (!ctUse || ctUse.passed < 10) failures.push(`usability ${ctUse?.passed}/10 < 10`);
    if (!ctAx || ctAx.reads.innerText.matched < 11 || ctAx.reads.accessibility.matched < 10 || ctAx.input.passed < 8) {
      failures.push('AX score regression');
    }
  }

  const { chromium } = await import(pwPath);
  const browser = await chromium.launch({ executablePath: chromiumBin, headless: true });
  try {
    const pages: Record<string, unknown> = {};
    for (const path of ['/', '/tui', '/docs', '/repl']) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const errors: string[] = [];
      page.on('pageerror', (e: Error) => errors.push(String(e)));
      page.on('console', (m: { type: () => string; text: () => string }) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      const res = await page.goto(cloudtermBase + path, { waitUntil: 'networkidle' });
      const status = res?.status() ?? 0;
      await page.waitForTimeout(300);

      if (path === '/repl') {
        await page.evaluate(async () => {
          const r = (window as unknown as {
            __cloudtermRepl: { evalLine: (s: string) => Promise<void> };
          }).__cloudtermRepl;
          await r.evalLine('2 ** 10');
          await r.evalLine('await Promise.resolve("async-ok")');
          await r.evalLine('const answer = 41');
          await r.evalLine('answer + 1');
        });
        await page.evaluate(() => {
          const r = (window as unknown as {
            __cloudtermRepl: { evalLine: (s: string) => Promise<void> };
          }).__cloudtermRepl;
          void r.evalLine('while (true) {}');
        });
        await page.waitForTimeout(250);
        await page.keyboard.press('Control+c');
        await page.waitForTimeout(250);
        await page.evaluate(async () => {
          const r = (window as unknown as {
            __cloudtermRepl: { evalLine: (s: string) => Promise<void> };
          }).__cloudtermRepl;
          await r.evalLine('6 * 7');
        });
        await page.waitForTimeout(150);

        const replCheck = await page.evaluate(() => {
          const r = (window as unknown as {
            __cloudtermRepl: { term: { getBlocks: () => Array<{ command: string; exitCode: number | null }> } };
          }).__cloudtermRepl;
          const surface = document.querySelector('.cloudterm-surface') as HTMLElement | null;
          const text = surface?.innerText ?? '';
          const blocks = r.term.getBlocks();
          return {
            has1024: text.includes('1024'),
            hasAsync: text.includes('async-ok'),
            has42: text.includes('42'),
            hasInterrupted: text.includes('Interrupted'),
            blockCount: blocks.length,
            exitCodes: blocks.map((b) => b.exitCode),
          };
        });
        pages[path] = { status, errors, replCheck };
        if (!replCheck.has1024 || !replCheck.hasAsync || !replCheck.has42 || !replCheck.hasInterrupted) {
          failures.push(`/repl functional check failed: ${JSON.stringify(replCheck)}`);
        }
        if (replCheck.blockCount < 5 || !replCheck.exitCodes.includes(130)) {
          failures.push(`/repl OSC 133 blocks failed: ${JSON.stringify(replCheck)}`);
        }
      } else {
        pages[path] = { status, errors };
      }

      if (status !== 200) failures.push(`${cloudtermBase}${path} returned HTTP ${status}`);
      if (errors.length > 0) failures.push(`${cloudtermBase}${path} console errors: ${errors.join('; ')}`);
      await page.close();
    }

    if (!localOnly) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      const errors: string[] = [];
      page.on('pageerror', (e: Error) => errors.push(String(e)));
      page.on('console', (m: { type: () => string; text: () => string }) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      const res = await page.goto(termlabBase, { waitUntil: 'load', timeout: 45000 });
      const status = res?.status() ?? 0;
      await page.waitForTimeout(1000);
      const body = await page.evaluate(() => document.body.innerText);
      const has019 = body.includes('0.0.19');
      const hasHalfblock = body.includes('Half-block') || body.includes('halfblock');
      const hasShader = body.includes('Mixed shader') || body.includes('shader');
      pages.termlab = { status, errors, has019, hasHalfblock, hasShader };
      if (status !== 200) failures.push(`${termlabBase} returned HTTP ${status}`);
      if (errors.length > 0) failures.push(`${termlabBase} console errors: ${errors.join('; ')}`);
      if (!has019) failures.push(`${termlabBase} does not show 0.0.19`);
      if (!hasHalfblock || !hasShader) failures.push(`${termlabBase} missing new 60Hz stress workloads`);
      await page.close();
    }
    report.pages = pages;
  } finally {
    await browser.close();
  }

  report.failures = failures;
  console.log(JSON.stringify(report, null, 2));
  if (failures.length > 0) process.exit(1);
}

await main();
