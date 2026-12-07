import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { piNodeShimPlugin } from './pi-node-shim.ts';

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

const built = await Bun.build({
  entrypoints: [join(root, 'demo/main.ts')],
  outdir: out,
  minify: true,
  target: 'browser',
  naming: 'app.js',
});
if (!built.success) {
  for (const log of built.logs) console.error(log);
  process.exit(1);
}

const tuiOut = join(out, 'tui');
mkdirSync(tuiOut, { recursive: true });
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
const builtTui = await Bun.build({
  entrypoints: [join(root, 'demo/tui/main.ts')],
  outdir: tuiOut,
  minify: true,
  target: 'browser',
  naming: 'app.js',
  plugins: [fsShimPlugin],
});
if (!builtTui.success) {
  for (const log of builtTui.logs) console.error(log);
  process.exit(1);
}

const replOut = join(out, 'repl');
mkdirSync(replOut, { recursive: true });
const builtRepl = await Bun.build({
  entrypoints: [join(root, 'demo/repl/main.ts')],
  outdir: replOut,
  minify: true,
  target: 'browser',
  naming: 'app.js',
});
if (!builtRepl.success) {
  for (const log of builtRepl.logs) console.error(log);
  process.exit(1);
}

const piOut = join(out, 'pi');
mkdirSync(piOut, { recursive: true });
const builtPi = await Bun.build({
  entrypoints: [join(root, 'demo/pi/main.ts')],
  outdir: piOut,
  minify: true,
  target: 'browser',
  naming: 'app.js',
  plugins: [piNodeShimPlugin],
  define: {
    'process.env': '{}',
    'process.platform': '"browser"',
  },
});
if (!builtPi.success) {
  for (const log of builtPi.logs) console.error(log);
  process.exit(1);
}

const html = readFileSync(join(root, 'demo/index.html'), 'utf8')
  .replace('<script type="module" src="./nav.ts"></script>', '<script src="/nav.js"></script>')
  .replace('<script type="module" src="./main.ts"></script>', '<script type="module" src="/app.js"></script>')
  .replaceAll('href="./', 'href="/')
  .replaceAll('src="./', 'src="/');
writeFileSync(join(out, 'index.html'), html);

const tuiHtml = readFileSync(join(root, 'demo/tui/index.html'), 'utf8')
  .replace('<script type="module" src="./main.ts"></script>', '<script type="module" src="/tui/app.js"></script>')
  .replaceAll('href="../', 'href="/')
  .replaceAll('src="../', 'src="/');
writeFileSync(join(tuiOut, 'index.html'), tuiHtml);
const replHtml = readFileSync(join(root, 'demo/repl/index.html'), 'utf8')
  .replace('<script type="module" src="./main.ts"></script>', '<script type="module" src="/repl/app.js"></script>')
  .replaceAll('href="../', 'href="/')
  .replaceAll('src="../', 'src="/');
writeFileSync(join(replOut, 'index.html'), replHtml);
const piHtml = readFileSync(join(root, 'demo/pi/index.html'), 'utf8')
  .replaceAll('href="../', 'href="/')
  .replaceAll('src="../', 'src="/');
writeFileSync(join(piOut, 'index.html'), piHtml);
cpSync(join(demoDir, 'brand'), join(out, 'brand'), { recursive: true });
if (existsSync(join(demoDir, 'docs'))) {
  cpSync(join(demoDir, 'docs'), join(out, 'docs'), { recursive: true });
}
for (const asset of ['og.png', 'site.webmanifest', 'robots.txt', 'sitemap.xml']) {
  const src = join(demoDir, asset);
  if (existsSync(src)) copyFileSync(src, join(out, asset));
}
copyFileSync(join(root, 'llms.txt'), join(out, 'llms.txt'));
console.log(`Built demo site in ${out}`);
