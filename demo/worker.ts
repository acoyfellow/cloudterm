interface Env {
  ASSETS: Fetcher;
}

const VALID_SKINS = new Set(['horizon', 'paper', 'dusk', 'phosphor']);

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
    const assetRes = await env.ASSETS.fetch(request);
    const ct = assetRes.headers.get('content-type') || '';
    if (ct.includes('text/html')) {
      const skin = resolveRequestSkin(request);
      const html = applySsrSkin(await assetRes.text(), skin);
      const headers = new Headers(assetRes.headers);
      headers.append('vary', 'Cookie');
      headers.delete('content-length');
      return new Response(html, { status: assetRes.status, headers });
    }
    return assetRes;
  },
};
