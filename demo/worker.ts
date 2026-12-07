import { DurableObject } from 'cloudflare:workers';

const CHEAPEST_MODEL = '@cf/ibm-granite/granite-4.0-h-micro';

interface Env {
  ASSETS: Fetcher;
  AI: Ai;
  PI_ROOM: DurableObjectNamespace<PiRoomDO>;
}

interface ChatMsg {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;
}

interface ChatBody {
  messages?: ChatMsg[];
  tools?: unknown[];
  model?: string;
}

const SYSTEM_PROMPT = [
  'You are pi running inside cloudterm, a 23 KB pure HTML DOM terminal on Cloudflare Workers AI.',
  'Model: @cf/ibm-granite/granite-4.0-h-micro ($0.017/1M input, $0.112/1M output).',
  'Keep replies crisp, terminal-friendly, and concrete. Use plain text or short ANSI-clean markdown.',
  'When the user asks to compute JavaScript, inspect the live DOM, or read terminal blocks, call your tools instead of guessing.',
].join(' ');

export class PiRoomDO extends DurableObject<Env> {
  private peers = new Map<WebSocket, { peerId: string; label: string; color: string }>();

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    const url = new URL(request.url);
    const peerId = url.searchParams.get('peer') || crypto.randomUUID().slice(0, 8);
    const label = (url.searchParams.get('label') || peerId).slice(0, 24);
    const color = url.searchParams.get('color') || '#e29d63';
    this.peers.set(server, { peerId, label, color });
    this.broadcastPeers();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    for (const sock of this.ctx.getWebSockets()) {
      if (sock !== ws && sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(raw);
        } catch {}
      }
    }
  }

  webSocketClose(ws: WebSocket): void {
    const info = this.peers.get(ws);
    this.peers.delete(ws);
    if (info) {
      const bye = JSON.stringify({ type: 'leave', peerId: info.peerId });
      for (const sock of this.ctx.getWebSockets()) {
        if (sock !== ws && sock.readyState === WebSocket.OPEN) {
          try {
            sock.send(bye);
          } catch {}
        }
      }
    }
    this.broadcastPeers();
  }

  private broadcastPeers(): void {
    const list = [...this.peers.values()];
    const payload = JSON.stringify({ type: 'peers', peers: list });
    for (const sock of this.ctx.getWebSockets()) {
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(payload);
        } catch {}
      }
    }
  }
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  if (!env.AI) {
    return Response.json({ error: 'Workers AI binding unavailable' }, { status: 503 });
  }
  let body: ChatBody;
  try {
    body = (await request.json()) as ChatBody;
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const incoming = Array.isArray(body.messages) ? body.messages.slice(-24) : [];
  const messages: ChatMsg[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...incoming.filter((m) => m && typeof m.content === 'string' && typeof m.role === 'string'),
  ];
  const model = typeof body.model === 'string' && body.model.startsWith('@cf/')
    ? body.model
    : CHEAPEST_MODEL;
  const inputs: Record<string, unknown> = {
    messages,
    max_tokens: 768,
    temperature: 0.4,
    stream: true,
  };
  if (Array.isArray(body.tools) && body.tools.length > 0) {
    inputs.tools = body.tools;
  }
  try {
    const stream = await env.AI.run(model as keyof AiModels, inputs as never);
    if (stream instanceof ReadableStream) {
      return new Response(stream, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'x-pi-model': model,
          'cache-control': 'no-store',
        },
      });
    }
    return Response.json(stream, {
      headers: { 'x-pi-model': model, 'cache-control': 'no-store' },
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : String(err), model },
      { status: 502 },
    );
  }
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
    const url = new URL(request.url);
    if (url.pathname === '/api/pi/info') {
      return Response.json({
        model: CHEAPEST_MODEL,
        pricing: { inputPerM: 0.017, outputPerM: 0.112 },
        contextWindow: 131000,
        aiBound: Boolean(env.AI),
        durableRoom: Boolean(env.PI_ROOM),
      });
    }
    if (url.pathname === '/api/pi/chat' && request.method === 'POST') {
      return handleChat(request, env);
    }
    if (url.pathname === '/ws/pi') {
      if (!env.PI_ROOM) {
        return new Response('PI_ROOM binding unavailable', { status: 503 });
      }
      const room = (url.searchParams.get('room') || 'lobby').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'lobby';
      const id = env.PI_ROOM.idFromName(room);
      return env.PI_ROOM.get(id).fetch(request);
    }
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
