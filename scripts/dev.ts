import { existsSync } from 'node:fs';
import { join } from 'node:path';
import demoPage from '../demo/index.html';

const root = join(import.meta.dir, '..');
const pub = join(root, 'demo');
const port = Number(process.env.PORT ?? 4173);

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
  fetch(req) {
    const pathname = new URL(req.url).pathname;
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
