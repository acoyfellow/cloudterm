import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = join(import.meta.dir, '..');
const out = join(root, 'site');
const demoDir = join(root, 'demo');

execFileSync('node', [join(root, 'scripts', 'build-brand.mjs')], { stdio: 'inherit' });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const builtNav = await Bun.build({
  entrypoints: [join(root, 'demo/nav.ts')],
  outdir: out,
  minify: true,
  target: 'browser',
  format: 'iife',
  naming: 'nav.js',
});
if (!builtNav.success) {
  for (const log of builtNav.logs) console.error(log);
  process.exit(1);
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

const built = await Bun.build({
  entrypoints: [join(root, 'demo/main.ts')],
  outdir: out,
  minify: true,
  splitting: true,
  target: 'browser',
  naming: {
    entry: 'app.js',
    chunk: 'chunks/[name]-[hash].js',
  },
  plugins: [fsShimPlugin],
});
if (!built.success) {
  for (const log of built.logs) console.error(log);
  process.exit(1);
}

const html = readFileSync(join(root, 'demo/index.html'), 'utf8')
  .replace('<script type="module" src="./nav.ts"></script>', '<script src="/nav.js"></script>')
  .replace('<script type="module" src="./main.ts"></script>', '<script type="module" src="/app.js"></script>')
  .replaceAll('href="./', 'href="/')
  .replaceAll('src="./', 'src="/');
writeFileSync(join(out, 'index.html'), html);

cpSync(join(demoDir, 'brand'), join(out, 'brand'), { recursive: true });
if (existsSync(join(demoDir, 'docs'))) {
  cpSync(join(demoDir, 'docs'), join(out, 'docs'), { recursive: true });
}
for (const asset of ['og.png', 'favicon.ico', 'site.webmanifest', 'robots.txt', 'sitemap.xml', '404.html', '404.css', '404.js', 'index.css', 'nav.css', 'sw.js', 'reel.mp4']) {
  const src = join(demoDir, asset);
  if (existsSync(src)) copyFileSync(src, join(out, asset));
}
copyFileSync(join(root, 'dist', 'style.css'), join(out, 'cloudterm.css'));
copyFileSync(join(root, 'llms.txt'), join(out, 'llms.txt'));
console.log(`Built demo site in ${out}`);
