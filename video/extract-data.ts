import { readFileSync, writeFileSync } from 'node:fs';
import type { ReelData } from './cues.ts';

const TERMLAB_OUT = '/Users/jcoeyman/cloudflare/termlab/bench/.out';
const load = (name: string) => JSON.parse(readFileSync(`${TERMLAB_OUT}/${name}-results.json`, 'utf8'));

const bench = load('bench');
const conformance = load('conformance').terminals[0];
const usability = load('usability').terminals[0];
const ax = load('ax').terminals[0];

const data: ReelData = {
  generatedAt: bench.generatedAt.slice(0, 10),
  machine: bench.machine.split(',')[0],
  browser: bench.browser.replace('Google Chrome for Testing', 'Chrome').split('.')[0],
  terminals: bench.terminals.map((t: Record<string, any>) => ({
    id: t.id,
    version: String(t.version).split(' ')[0],
    gzipBytes: t.gzipBytes,
    canvas: t.canvas,
    textInDom: t.textInDom,
    halfblockMs: t.timings['halfblock-60hz'].medianMs,
    shaderMs: t.timings['shader-60hz'].medianMs,
  })),
  conformance: `${conformance.passed}/${conformance.total}`,
  usability: `${usability.passed}/${usability.total}`,
  axDomNodes: ax.domNodes,
  axReadMs: ax.readableDomMs,
};

writeFileSync(new URL('./data.json', import.meta.url), JSON.stringify(data, null, 2));
console.log(`wrote video/data.json: ${data.terminals.length} terminals, ${data.generatedAt}`);
