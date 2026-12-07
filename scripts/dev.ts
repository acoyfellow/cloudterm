import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import demoPage from '../demo/index.html';
import { piNodeShimPlugin } from './pi-node-shim.ts';

const root = join(import.meta.dir, '..');
const pub = join(root, 'demo');
const port = Number(process.env.PORT ?? 4173);
const CUSTOMER0_ACCOUNT_ID = '29db7c74093386544fed8046ef083a4b';
const CHEAPEST_MODEL = '@cf/ibm-granite/granite-4.0-h-micro';
const SYSTEM_PROMPT = [
  'You are pi running inside cloudterm, a 23 KB pure HTML DOM terminal on Cloudflare Workers AI.',
  'Model: @cf/ibm-granite/granite-4.0-h-micro ($0.017/1M input, $0.112/1M output).',
  'Keep replies crisp, terminal-friendly, and concrete.',
  'When the user asks to evaluate JavaScript, inspect the DOM, or read OSC 133 blocks, call the provided tools.',
].join(' ');

function readWranglerToken(): string | null {
  try {
    const p = join(homedir(), '.wrangler', 'config', 'default.toml');
    const txt = readFileSync(p, 'utf8');
    const m = txt.match(new RegExp('oauth_token\\s*=\\s*"([^"]+)"'));
    return m ? m[1]! : null;
  } catch {
    return null;
  }
}

interface WsPeerData {
  room: string;
  peerId: string;
  label: string;
  color: string;
}

const VALID_SKINS = new Set(['horizon', 'paper', 'dusk', 'phosphor']);

function resolveSkin(req: Request): string {
  const q = new URL(req.url).searchParams.get('skin');
  if (q && VALID_SKINS.has(q)) return q;
  const cookie = req.headers.get('cookie') || '';
  const m = cookie.match(new RegExp('(?:^|;\\s*)cloudterm_skin=(horizon|paper|dusk|phosphor)(?:;|$)'));
  return m ? m[1]! : 'horizon';
}

function ssrHtml(html: string, req: Request): Response {
  const skin = resolveSkin(req);
  const patched = html
    .replace(new RegExp('<html([^>]*?)data-skin="[^"]*"', 'i'), `<html$1data-skin="${skin}"`)
    .replace(new RegExp('<cloudterm-nav([^>]*?)skin="[^"]*"', 'i'), `<cloudterm-nav$1skin="${skin}"`);
  return new Response(patched, {
    headers: { 'content-type': 'text/html; charset=utf-8', vary: 'Cookie' },
  });
}

const roomPeers = new Map<string, Map<object, WsPeerData>>();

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

Bun.serve<WsPeerData>({
  hostname: '0.0.0.0',
  port,
  development: { hmr: true },
  websocket: {
    open(ws) {
      const d = ws.data;
      let map = roomPeers.get(d.room);
      if (!map) {
        map = new Map();
        roomPeers.set(d.room, map);
      }
      map.set(ws, d);
      ws.subscribe(`pi:${d.room}`);
      const list = [...map.values()].map((p) => ({ peerId: p.peerId, label: p.label, color: p.color }));
      ws.publish(`pi:${d.room}`, JSON.stringify({ type: 'peers', peers: list }));
      ws.send(JSON.stringify({ type: 'peers', peers: list }));
    },
    message(ws, msg) {
      const raw = typeof msg === 'string' ? msg : new TextDecoder().decode(msg);
      ws.publish(`pi:${ws.data.room}`, raw);
    },
    close(ws) {
      const d = ws.data;
      const map = roomPeers.get(d.room);
      map?.delete(ws);
      ws.publish(`pi:${d.room}`, JSON.stringify({ type: 'leave', peerId: d.peerId }));
    },
  },
  async fetch(req, server) {
    const reqUrl = new URL(req.url);
    const pathname = reqUrl.pathname;
    if (pathname === '/ws/pi') {
      const room = (reqUrl.searchParams.get('room') || 'lobby').replace(new RegExp('[^a-zA-Z0-9_-]', 'g'), '').slice(0, 40) || 'lobby';
      const peerId = reqUrl.searchParams.get('peer') || crypto.randomUUID().slice(0, 6);
      const label = (reqUrl.searchParams.get('label') || peerId).slice(0, 24);
      const color = reqUrl.searchParams.get('color') || '#e29d63';
      if (server.upgrade(req, { data: { room, peerId, label, color } })) return undefined;
      return new Response('WebSocket upgrade failed', { status: 400 });
    }
    if (pathname === '/api/pi/info') {
      return Response.json({
        model: CHEAPEST_MODEL,
        pricing: { inputPerM: 0.017, outputPerM: 0.112 },
        contextWindow: 131000,
        aiBound: Boolean(readWranglerToken()),
        durableRoom: true,
      });
    }
    if (pathname === '/api/pi/chat' && req.method === 'POST') {
      const token = readWranglerToken();
      if (!token) {
        return Response.json({ error: 'No local wrangler OAuth token found' }, { status: 503 });
      }
      const body = (await req.json()) as { messages?: { role: string; content: string; tool_call_id?: string }[]; tools?: unknown[]; model?: string };
      const model = typeof body.model === 'string' && body.model.startsWith('@cf/') ? body.model : CHEAPEST_MODEL;
      const messages = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...(Array.isArray(body.messages) ? body.messages.slice(-24) : []),
      ];
      const payload: Record<string, unknown> = {
        messages,
        max_tokens: 768,
        temperature: 0.4,
        stream: true,
      };
      if (Array.isArray(body.tools) && body.tools.length > 0) payload.tools = body.tools;
      const apiUrl = ['https:', '', 'api.cloudflare.com', 'client', 'v4', 'accounts', CUSTOMER0_ACCOUNT_ID, 'ai', 'run', model].join('/');
      const upstream = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const headers = new Headers(upstream.headers);
      headers.set('x-pi-model', model);
      headers.set('cache-control', 'no-store');
      return new Response(upstream.body, { status: upstream.status, headers });
    }
    if (pathname === '/' || pathname === '/index.html') {
      const html = readFileSync(join(pub, 'index.html'), 'utf8')
        .replace('<script type="module" src="./nav.ts"></script>', '<script src="/nav.js"></script>')
        .replace('<script type="module" src="./main.ts"></script>', '<script type="module" src="/app.js"></script>')
        .replaceAll('href="./', 'href="/')
        .replaceAll('src="./', 'src="/');
      return ssrHtml(html, req);
    }
    if (pathname === '/app.js') {
      const built = await Bun.build({
        entrypoints: [join(pub, 'main.ts')],
        target: 'browser',
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    if (pathname === '/nav.js') {
      const built = await Bun.build({
        entrypoints: [join(pub, 'nav.ts')],
        target: 'browser',
        format: 'iife',
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    if (pathname === '/tui' || pathname === '/tui/') {
      const html = readFileSync(join(pub, 'tui/index.html'), 'utf8')
        .replaceAll('href="../', 'href="/')
        .replaceAll('src="../', 'src="/');
      return ssrHtml(html, req);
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
      return ssrHtml(html, req);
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
    if (pathname === '/pi' || pathname === '/pi/') {
      const html = readFileSync(join(pub, 'pi/index.html'), 'utf8');
      return ssrHtml(html, req);
    }
    if (pathname === '/pi/app.js') {
      const built = await Bun.build({
        entrypoints: [join(pub, 'pi/main.ts')],
        target: 'browser',
        plugins: [piNodeShimPlugin],
        define: {
          'process.env': '{}',
          'process.platform': '"browser"',
        },
      });
      if (!built.success) {
        return new Response(built.logs.map((l) => String(l)).join('\n'), { status: 500 });
      }
      return new Response(await built.outputs[0]!.text(), {
        headers: { 'content-type': 'application/javascript; charset=utf-8' },
      });
    }
    const labPage = pathname.match(new RegExp('^/lab(?:/([1-5]))?/?$'));
    if (labPage) {
      const n = labPage[1] ?? '1';
      const html = readFileSync(join(pub, `lab/${n}.html`), 'utf8');
      return ssrHtml(html, req);
    }
    const labJs = pathname.match(new RegExp('^/lab/([1-5])\\.js$'));
    if (labJs) {
      const built = await Bun.build({
        entrypoints: [join(pub, `lab/${labJs[1]}.ts`)],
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
      const html = readFileSync(join(pub, 'docs/index.html'), 'utf8');
      return ssrHtml(html, req);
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
