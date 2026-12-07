import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const pub = join(root, 'demo');
const port = Number(process.env.PORT ?? 4173);

const VALID_SKINS = new Set(['horizon', 'paper', 'dusk', 'phosphor']);

function resolveSkin(req: Request): string {
  const q = new URL(req.url).searchParams.get('skin');
  if (q && VALID_SKINS.has(q)) return q;
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(new RegExp('(?:^|;\\s*)cloudterm_skin=(horizon|paper|dusk|phosphor)(?:;|$)'));
  return m ? m[1]! : 'horizon';
}

function ssrHtml(html: string, req: Request): Response {
  const skin = resolveSkin(req);
  const patched = html
    .replace(new RegExp('<html([^>]*?)data-skin="[^"]*"', 'i'), `<html$1data-skin="${skin}"`)
    .replace(new RegExp('<cloudterm-nav([^>]*?)skin="[^"]*"', 'i'), `<cloudterm-nav$1skin="${skin}"`);
  return new Response(patched, {
    headers: { 'content-type': 'text/html; charset=utf-8', vary: 'Cookie' },
  });
}

const fsShimPlugin = {
  name: 'browser-node-fs-shim',
  setup(build: {
    onResolve: (o: { filter: RegExp }, cb: () => { path: string; namespace: string }) => void;
    onLoad: (o: { filter: RegExp; namespace: string }, cb: () => { contents: string; loader: 'js' }) => void;
  }) {
    build.onResolve({ filter: new RegExp('^node:fs$') }, () => ({ path: 'node:fs', namespace: 'shim' }));
    build.onLoad({ filter: new RegExp('.*'), namespace: 'shim' }, () => ({
      contents: 'export function writeSync() {}',
      loader: 'js',
    }));
  },
};

function servePublic(relPath: string): Response | null {
  const clean = relPath.replace(new RegExp('^/+'), '');
  if (clean.includes('..')) return null;
  const candidate = join(pub, clean);
  if (existsSync(candidate)) return new Response(Bun.file(candidate));
  return null;
}

Bun.serve({
  hostname: '0.0.0.0',
  port,
  development: { hmr: true },
  async fetch(req) {
    const pathname = new URL(req.url).pathname;
    if (pathname === '/' || pathname === '/index.html') {
      const html = readFileSync(join(pub, 'index.html'), 'utf8')
        .replace('<script type="module" src="./nav.ts"></script>', '<script src="/nav.js"></script>')
        .replace('<script type="module" src="./main.ts"></script>', '<script type="module" src="/app.js"></script>')
        .replaceAll('href="./', 'href="/')
        .replaceAll('src="./', 'src="/');
      return ssrHtml(html, req);
    }
    if (pathname === '/app.js') {
      const built = await Bun.build({
        entrypoints: [join(pub, 'main.ts')],
        target: 'browser',
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    if (pathname === '/nav.js') {
      const built = await Bun.build({
        entrypoints: [join(pub, 'nav.ts')],
        target: 'browser',
        format: 'iife',
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    if (pathname === '/tui' || pathname === '/tui/') {
      const html = readFileSync(join(pub, 'tui/index.html'), 'utf8')
        .replaceAll('href="../', 'href="/')
        .replaceAll('src="../', 'src="/');
      return ssrHtml(html, req);
    }
    if (pathname === '/tui/app.js') {
      const built = await Bun.build({
        entrypoints: [join(pub, 'tui/main.ts')],
        target: 'browser',
        plugins: [fsShimPlugin],
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    if (pathname === '/repl' || pathname === '/repl/') {
      const html = readFileSync(join(pub, 'repl/index.html'), 'utf8')
        .replaceAll('href="../', 'href="/')
        .replaceAll('src="../', 'src="/');
      return ssrHtml(html, req);
    }
    if (pathname === '/repl/app.js') {
      const built = await Bun.build({
        entrypoints: [join(pub, 'repl/main.ts')],
        target: 'browser',
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    const labPage = pathname.match(new RegExp('^/lab(?:/([1-5]))?/?$'));
    if (labPage) {
      const n = labPage[1] ?? '1';
      const html = readFileSync(join(pub, `lab/${n}.html`), 'utf8');
      return ssrHtml(html, req);
    }
    const labJs = pathname.match(new RegExp('^/lab/([1-5])\\.js$'));
    if (labJs) {
      const built = await Bun.build({
        entrypoints: [join(pub, `lab/${labJs[1]}.ts`)],
        target: 'browser',
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    if (pathname === '/docs' || pathname === '/docs/') {
      const html = readFileSync(join(pub, 'docs/index.html'), 'utf8');
      return ssrHtml(html, req);
    }
    if (pathname === '/brand' || pathname === '/brand/') {
      const r = servePublic('brand/index.html');
      if (r) return r;
    }
    if (pathname === '/llms.txt') {
      return new Response(Bun.file(join(root, 'llms.txt')));
    }
    const pubHit = servePublic(pathname);
    if (pubHit) return pubHit;
    return new Response('Not found', { status: 404 });
  },
});

console.log(`Demo server: http://localhost:${port}`);
