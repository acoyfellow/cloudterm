import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync } from 'node:fs';

const ROOT = new URL('.', import.meta.url).pathname;
const FRAMES = `${ROOT}out/banner-frames`;
const GIF = `${ROOT}out/hello-new-world.gif`;
const PALETTE = `${ROOT}out/banner-palette.png`;
const CHROME = '/Users/jcoeyman/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const FPS = 20;
const WIDTH = 1280;
const HEIGHT = 320;

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
await page.goto(`file://${ROOT}banner.html`);
await page.waitForFunction(() => (window as any).__ready, null, { timeout: 20_000 });
const loop: number = await page.evaluate(() => (window as any).__loop);
console.log('grid', await page.evaluate(() => (window as any).__grid), 'loop', loop);
const total = loop * FPS;
for (let f = 0; f < total; f++) {
  await page.evaluate((t) => (window as any).__seek(t), f / FPS);
  await page.screenshot({ path: `${FRAMES}/${String(f).padStart(4, '0')}.png` });
}
await browser.close();

const input = ['-framerate', String(FPS), '-i', `${FRAMES}/%04d.png`];
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, '-vf', 'palettegen=max_colors=192:stats_mode=diff', PALETTE]);
execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error', ...input, '-i', PALETTE,
  '-lavfi', 'paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  '-loop', '0', GIF,
]);
console.log(`wrote ${GIF} ${(statSync(GIF).size / 1024 / 1024).toFixed(2)} MB, ${total} frames`);
