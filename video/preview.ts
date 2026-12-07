import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('.', import.meta.url).pathname;
const CHROME = '/Users/jcoeyman/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const TIMES = [1.5, 5.2, 9.6, 11.7, 13.8, 16.9, 18.5, 19.4, 22.0, 26.5, 29.0, 30.5, 34.5];

const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`file://${ROOT}reel.html?capture`);
await page.waitForFunction(() => (window as any).__ready, null, { timeout: 20_000 });
console.log('grid', await page.evaluate(() => (window as any).__grid));
const files: string[] = [];
for (const t of TIMES) {
  const t0 = performance.now();
  await page.evaluate((x) => (window as any).__seek(x), t);
  const file = `/tmp/reel2-${t}.png`;
  await page.screenshot({ path: file });
  files.push(file);
  console.log(`t=${t} ${Math.round(performance.now() - t0)}ms`);
}
await browser.close();
console.log('errors', errors);

const inputs = files.flatMap((f) => ['-i', f]);
const layout = files.map((_, i) => `${(i % 4) * 1280}_${Math.floor(i / 4) * 720}`).join('|');
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', ...inputs,
  '-filter_complex', `xstack=inputs=${files.length}:layout=${layout}:fill=black,scale=1920:-1`,
  '-frames:v', '1', '-update', '1', '/tmp/reel2-sheet.jpg',
]);
console.log('wrote /tmp/reel2-sheet.jpg');
