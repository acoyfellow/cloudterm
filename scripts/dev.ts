import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import demoPage from '../demo/index.html';

const root = join(import.meta.dir, '..');
const pub = join(root, 'demo');
const port = Number(process.env.PORT ?? 4173);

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
  routes: {
    '/': demoPage,
  },
  async fetch(req) {
    const pathname = new URL(req.url).pathname;
    if (pathname === '/tui' || pathname === '/tui/') {
      const html = readFileSync(join(pub, 'tui/index.html'), 'utf8')
        .replaceAll('href="../', 'href="/')
        .replaceAll('src="../', 'src="/');
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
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
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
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
    if (pathname === '/docs' || pathname === '/docs/') {
      const r = servePublic('docs/index.html');
      if (r) return r;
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
