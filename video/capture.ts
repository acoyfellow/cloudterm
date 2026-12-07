import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { DURATION, FPS } from './cues.ts';

const ROOT = new URL('.', import.meta.url).pathname;
const FRAMES = `${ROOT}out/frames`;
const WAV = `${ROOT}out/reel.wav`;
const MP4 = '/Users/jcoeyman/Desktop/cloudterm-unhinged.mp4';
const CHROME = '/Users/jcoeyman/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';

rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto(`file://${ROOT}reel.html?capture`);
await page.waitForFunction(() => (window as any).__ready, null, { timeout: 15_000 });

const total = DURATION * FPS;
for (let f = 0; f < total; f++) {
  await page.evaluate((t) => (window as any).__seek(t), f / FPS);
  await page.screenshot({ path: `${FRAMES}/${String(f).padStart(5, '0')}.png` });
}
await browser.close();

execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error',
  '-framerate', String(FPS), '-i', `${FRAMES}/%05d.png`,
  '-i', WAV,
  '-vf', 'scale=1920:1080:flags=lanczos',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '192k',
  '-shortest', '-movflags', '+faststart',
  MP4,
], { stdio: 'inherit' });
console.log(`wrote ${MP4} (${total} frames)`);
