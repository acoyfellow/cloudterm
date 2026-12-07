import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';

const SITE = 'http://localhost:4173';
const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const CHROME = '/Users/jcoeyman/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const SKINS = ['horizon', 'paper', 'dusk', 'phosphor'];

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ['--enable-unsafe-webgpu', '--use-gl=angle', '--use-angle=metal'],
});

async function shot(skin: string, act: string, xray: boolean, file: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await page.goto(`${SITE}/?skin=${skin}&mode=${act}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(900);
  await page.click('#toggle-pause');
  await page.click(`[data-act="${act}"]`);
  await page.waitForTimeout(1300);
  if (xray) {
    await page.click('#toggle-xray');
    await page.waitForTimeout(500);
  }
  await page.screenshot({ path: file });
  await page.close();
}

await shot('horizon', 'tui', true, `${OUT}horizon.png`);
const quad: string[] = [];
for (const skin of SKINS) {
  const file = `/tmp/quad-${skin}.png`;
  await shot(skin, 'dom', false, file);
  quad.push(file);
}
await browser.close();

execFileSync('ffmpeg', [
  '-y', '-loglevel', 'error',
  ...quad.flatMap((f) => ['-i', f]),
  '-filter_complex', 'xstack=inputs=4:layout=0_0|w0_0|0_h0|w0_h0,scale=2560:-1',
  '-frames:v', '1', '-update', '1', `${OUT}skins-quad.png`,
]);
console.log('wrote horizon.png and skins-quad.png');
