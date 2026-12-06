import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = join(import.meta.dir, '..');
const out = join(root, 'site');
const demoDir = join(root, 'demo');

execFileSync('node', [join(root, 'scripts', 'build-brand.mjs')], { stdio: 'inherit' });

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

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

const html = readFileSync(join(root, 'demo/index.html'), 'utf8')
  .replace('<script type="module" src="./main.ts"></script>', '<script type="module" src="/app.js"></script>')
  .replaceAll('href="./', 'href="/')
  .replaceAll('src="./', 'src="/');
writeFileSync(join(out, 'index.html'), html);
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
