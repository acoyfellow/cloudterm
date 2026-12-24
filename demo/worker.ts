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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/repl' || url.pathname === '/repl/') {
      return Response.redirect(new URL('/?mode=repl', url).toString(), 302);
    }
    if (url.pathname === '/tui' || url.pathname === '/tui/') {
      return Response.redirect(new URL('/?mode=tui', url).toString(), 302);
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
