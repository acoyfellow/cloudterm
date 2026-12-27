import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import worker from '../demo/worker.ts';

const ROOT = join(import.meta.dir, '..');
const DEMO_HTML_FILES = [
  'demo/index.html',
  'demo/404.html',
  'demo/docs/index.html',
  'demo/brand/index.html',
  'demo/lab/1.html',
  'demo/lab/2.html',
  'demo/lab/3.html',
  'demo/lab/4.html',
  'demo/lab/5.html',
];

const NAV_CSS_ORDER_CASES: readonly [string, string][] = [
  ['demo/index.html', './index.css'],
  ['demo/404.html', '/404.css'],
  ['demo/docs/index.html', '/docs/docs.css'],
  ['demo/lab/1.html', '/lab/1.css'],
  ['demo/lab/2.html', '/lab/2.css'],
  ['demo/lab/3.html', '/lab/3.css'],
  ['demo/lab/4.html', '/lab/4.css'],
  ['demo/lab/5.html', '/lab/5.css'],
];

async function fetchHtmlCsp(): Promise<string> {
  const res = await worker.fetch(new Request('https://cloudterm.customer0.dev/'), {
    ASSETS: {
      fetch: async () =>
        new Response('<!doctype html><html data-skin="horizon"><cloudterm-nav skin="horizon"></cloudterm-nav></html>', {
          headers: { 'content-type': 'text/html; charset=utf-8' },
        }),
    } as unknown as Fetcher,
  });
  return res.headers.get('content-security-policy') ?? '';
}

describe('demo worker CSP', () => {
  test('omits unsafe-inline from script-src and style-src while keeping Cloudflare Insights', async () => {
    const csp = await fetchHtmlCsp();
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).toContain("script-src 'self' blob: https://static.cloudflareinsights.com");
    expect(csp).toContain("style-src 'self' https://fonts.googleapis.com");
    expect(csp).toContain("connect-src 'self' https://cloudflareinsights.com");
  });

  test('worker entrypoint only exports default handler (workerd-safe)', () => {
    const src = readFileSync(join(ROOT, 'demo/worker.ts'), 'utf8');
    expect(src).not.toMatch(/^export\s+const\s+/m);
  });

  test('demo HTML pages contain no inline <style>, inline executable <script>, or style="..." attributes', () => {
    for (const rel of DEMO_HTML_FILES) {
      const html = readFileSync(join(ROOT, rel), 'utf8');
      expect(html, `${rel} should not contain <style>`).not.toMatch(/<style[\s>]/i);
      expect(html, `${rel} should not contain inline style="..."`).not.toMatch(/\sstyle="/i);

      const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
      for (const [, attrs = ''] of scripts) {
        const isExternal = /\bsrc\s*=/i.test(attrs);
        const isLdJson = /\btype\s*=\s*["']application\/ld\+json["']/i.test(attrs);
        expect(isExternal || isLdJson, `${rel} has inline executable <script${attrs}>`).toBe(true);
      }
    }
  });

  test('demo/nav.ts does not inject an inline <style> element', () => {
    const nav = readFileSync(join(ROOT, 'demo/nav.ts'), 'utf8');
    expect(nav).not.toMatch(/createElement\(['"]style['"]\)/);
  });

  test('nav.css loads after page stylesheet to preserve transition cascade order', () => {
    for (const [rel, pageCss] of NAV_CSS_ORDER_CASES) {
      const html = readFileSync(join(ROOT, rel), 'utf8');
      const pageIdx = html.indexOf(`href="${pageCss}"`);
      const navIdx = html.indexOf('id="cloudterm-nav-css"');
      expect(pageIdx, `${rel} missing ${pageCss}`).toBeGreaterThan(-1);
      expect(navIdx, `${rel} missing cloudterm-nav-css`).toBeGreaterThan(pageIdx);
    }
  });

  test('demo/sw.js precaches /404 (not redirected /404.html) and extracted 404/nav assets', () => {
    const sw = readFileSync(join(ROOT, 'demo/sw.js'), 'utf8');
    expect(sw).not.toContain("'/404.html'");
    for (const asset of ['/404', '/404.css', '/404.js', '/nav.css', '/nav.js']) {
      expect(sw, `sw.js missing ${asset}`).toContain(`'${asset}'`);
    }
    expect(sw).toContain("caches.match('/404')");
  });

  test('ecosystem ring includes unified COSM links in demo/index.html and demo/nav.ts', () => {
    const required = [
      'https://cosm.customer0.dev/',
      'https://cosm-ui.customer0.dev/',
      'https://cosmic.customer0.dev/',
      'https://cosmic.customer0.dev/browser',
      'https://cloudterm.customer0.dev/',
      'https://prove.customer0.dev',
      'https://coey.dev/cosm',
      'https://spore.customer0.dev/acoyfellow/cloudterm',
    ];
    for (const rel of ['demo/index.html', 'demo/nav.ts']) {
      const text = readFileSync(join(ROOT, rel), 'utf8');
      for (const url of required) {
        expect(text, `${rel} missing ${url}`).toContain(url);
      }
    }
  });

  test('rattle workflow skips advisory only on exact HTTP 404', () => {
    const yml = readFileSync(join(ROOT, '.github/workflows/rattle.yml'), 'utf8');
    expect(yml).toContain("curl -sSLI -o /dev/null -w '%{http_code}'");
    expect(yml).toContain('404)');
    expect(yml).toContain('exit 1');
  });
});
