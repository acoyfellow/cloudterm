import { chromium } from 'playwright';

const CHROME = '/Users/jcoeyman/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell';
const BUNDLE = '/tmp/cloudterm-many/index.js';
const COUNTS = (process.env.COUNTS ?? "1,10,100,1000").split(",").map(Number);

const built = await Bun.build({ entrypoints: [new URL('../src/index.ts', import.meta.url).pathname], outdir: '/tmp/cloudterm-many', format: 'esm', target: 'browser', minify: true });
if (!built.success) throw new Error(built.logs.join('\n'));
const source = await Bun.file(BUNDLE).text();
const css = await Bun.file(new URL('../src/style.css', import.meta.url).pathname).text();

const browser = await chromium.launch({ executablePath: CHROME, args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
console.log('mount() in Chrome headless, 80x24 each, prompt+output write each, one fresh page per row');
console.log('count    mount ms   ms/term   write+paint ms   DOM nodes   heap MB   KB/term');

for (const count of COUNTS) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.route("http://many.test/**", (route) => {
    const url = route.request().url();
    if (url.endsWith("/index.js")) return route.fulfill({ contentType: "text/javascript", body: source });
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><style>${css} .t{width:640px;height:384px;contain:strict}</style><body><script type="module">import { mount } from "./index.js"; window.__mount = mount;</script></body>` });
  });
  await page.goto("http://many.test/");
  await page.waitForFunction(() => typeof (window as any).__mount === 'function', null, { timeout: 20_000 });
  const r = await page.evaluate(async (n) => {
    const w = window as any;
    w.gc?.();
    const heap0 = (performance as any).memory.usedJSHeapSize;
    const nodes0 = document.getElementsByTagName('*').length;
    const hosts: HTMLElement[] = [];
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.className = 't';
      document.body.appendChild(el);
      hosts.push(el);
    }
    const t0 = performance.now();
    const terms = await Promise.all(hosts.map((el) => w.__mount(el, { interactive: false })));
    const mountMs = performance.now() - t0;
    const t1 = performance.now();
    for (const t of terms) t.write('\x1b[32m$\x1b[0m echo hello from terminal\r\nhello from terminal\r\n');
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const writeMs = performance.now() - t1;
    w.gc?.();
    const heap = ((performance as any).memory.usedJSHeapSize - heap0) / 1024 / 1024;
    const nodes = document.getElementsByTagName('*').length - nodes0;
    const ok = terms.every((t) => t.snapshot().text.includes('hello from terminal'));
    w.__keep = terms;
    return { mountMs, writeMs, heap, nodes, ok };
  }, count);
  console.log(
    [
      String(count).padEnd(8),
      r.mountMs.toFixed(0).padStart(8),
      (r.mountMs / count).toFixed(2).padStart(9),
      r.writeMs.toFixed(0).padStart(16),
      String(r.nodes).padStart(11),
      r.heap.toFixed(1).padStart(9),
      ((r.heap * 1024) / count).toFixed(1).padStart(9),
      r.ok ? '' : '  TEXT MISSING',
    ].join(' '),
  );
  await page.close();
}
await browser.close();
