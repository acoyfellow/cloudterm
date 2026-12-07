import { readdirSync } from 'node:fs';

const regionMarker = new RegExp('^/' + '/#(end)?region\\b');
const declarationFiles = readdirSync('dist').filter((name) => name.endsWith('.d.ts'));

for (const name of declarationFiles) {
  const path = `dist/${name}`;
  const source = await Bun.file(path).text();
  await Bun.write(path, source.split('\n').filter((line) => !regionMarker.test(line)).join('\n'));
}
