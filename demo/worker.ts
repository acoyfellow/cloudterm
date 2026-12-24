import { parseCOSM } from '../src/cosm2-parser.js';

interface Env {
  ASSETS: Fetcher;
}

const VALID_SKINS = new Set(['horizon', 'paper', 'dusk', 'phosphor']);
const CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; base-uri 'self'; frame-ancestors 'self'";
const HSTS = 'max-age=31536000; includeSubDomains; preload';

function resolveRequestSkin(request: Request): string {
  const url = new URL(request.url);
  const q = url.searchParams.get('skin');
  if (q && VALID_SKINS.has(q)) return q;
  const cookie = request.headers.get('cookie') || '';
  const m = cookie.match(new RegExp('(?:^|;\\s*)cloudterm_skin=(horizon|paper|dusk|phosphor)(?:;|$)'));
  return m ? m[1]! : 'horizon';
}

function applySsrSkin(html: string, skin: string): string {
  return html
    .replace(new RegExp('<html([^>]*?)data-skin="[^"]*"', 'i'), `<html$1data-skin="${skin}"`)
    .replace(new RegExp('<cloudterm-nav([^>]*?)skin="[^"]*"', 'i'), `<cloudterm-nav$1skin="${skin}"`);
}

// Fixed list: the live COSM/2 emitters behind the "Demo OSC 9999" button.
const COSM_SOURCES = ['sundog', 'baro', 'lobe'] as const;

async function readCosm(name: string): Promise<string> {
  const res = await fetch(`https://${name}.customer0.dev/api/cosm`, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const wire = (await res.text()).trim();
  if (wire.length > 2048 || new RegExp('[\\x00-\\x08\\x0b-\\x1f\\x7f-\\x9f]').test(wire)) throw new Error('invalid wire');
  parseCOSM(wire);
  return wire;
}

// Terminal bytes, streamed in order as each source answers.
function streamCosm(): Response {
  const enc = new TextEncoder();
  const wires = COSM_SOURCES.map((name) => readCosm(name).then((wire) => ({ wire }), () => ({ wire: null })));
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const [i, name] of COSM_SOURCES.entries()) {
        const { wire } = await wires[i]!;
        controller.enqueue(enc.encode(
          `\x1b[90m$ curl ${name}.customer0.dev/api/cosm\x1b[0m\r\n` +
          (wire === null ? `\x1b[31m${name} is not answering right now\x1b[0m\r\n` : `\x1b]9999;${wire}\x07`) +
          '\r\n',
        ));
      }
      controller.close();
    },
  });
  return new Response(body, {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'strict-transport-security': HSTS,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/repl' || url.pathname === '/repl/') {
      return Response.redirect(new URL('/?mode=repl', url).toString(), 302);
    }
    if (url.pathname === '/tui' || url.pathname === '/tui/') {
      return Response.redirect(new URL('/?mode=tui', url).toString(), 302);
    }
    if (url.pathname === '/api/cosm') {
      if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET' } });
      return streamCosm();
    }
    let assetRes = await env.ASSETS.fetch(request);
    let status = assetRes.status;
    if (status === 404) {
      const accept = request.headers.get('accept') || '';
      if (accept.includes('text/html') || !url.pathname.includes('.')) {
        const nf = await env.ASSETS.fetch(new Request(new URL('/404.html', url), { method: 'GET' }));
        if (nf.ok) {
          assetRes = nf;
          status = 404;
        }
      }
    }
    const headers = new Headers(assetRes.headers);
    headers.set('strict-transport-security', HSTS);
    headers.set('x-content-type-options', 'nosniff');
    headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    if (url.pathname === '/sw.js') {
      headers.set('cache-control', 'no-cache');
    }
    const ct = headers.get('content-type') || '';
    if (ct.includes('text/html')) {
      const skin = resolveRequestSkin(request);
      const html = applySsrSkin(await assetRes.text(), skin);
      headers.set('content-security-policy', CSP);
      headers.append('vary', 'Cookie');
      headers.delete('content-length');
      return new Response(html, { status, headers });
    }
    return new Response(assetRes.body, { status, headers });
  },
};
