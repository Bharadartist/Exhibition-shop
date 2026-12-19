const ITEMS = new Map([
  ['✏️ Pencil', 10],
  ['🧽 Eraser', 10],
  ['✂️ Sharpner', 20],
  ['🍬 Candy', 50]
]);

function jsonResponse(body, status, origin) {
  const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8' });
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    headers.set('Access-Control-Max-Age', '86400');
    headers.set('Vary', 'Origin');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowedOrigin = env.ALLOWED_ORIGIN || 'https://bharadartist.github.io';
    if (origin !== allowedOrigin) {
      return jsonResponse({ error: 'Origin not allowed' }, 403);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': allowedOrigin,
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin'
        }
      });
    }

    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/health') {
      return jsonResponse({ ok: true }, 200, allowedOrigin);
    }
    if (request.method !== 'POST' || url.pathname !== '/publish') {
      return jsonResponse({ error: 'Not found' }, 404, allowedOrigin);
    }

    const room = url.searchParams.get('room') || '';
    if (!/^[A-Z0-9_-]{1,16}$/.test(room)) {
      return jsonResponse({ error: 'Invalid shop ID' }, 400, allowedOrigin);
    }

    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > 2048) {
      return jsonResponse({ error: 'Payment message is too large' }, 413, allowedOrigin);
    }
    let payload;
    try {
      payload = JSON.parse(body);
    } catch {
      return jsonResponse({ error: 'Expected a JSON payment message' }, 400, allowedOrigin);
    }

    if (typeof payload.id !== 'string' || !/^pay_[A-Za-z0-9_-]{1,64}$/.test(payload.id)) {
      return jsonResponse({ error: 'Invalid payment ID' }, 400, allowedOrigin);
    }
    if (typeof payload.item !== 'string' || ITEMS.get(payload.item) !== payload.amount) {
      return jsonResponse({ error: 'Unknown item or amount' }, 400, allowedOrigin);
    }
    if (!Number.isSafeInteger(payload.timestamp) || Math.abs(Date.now() - payload.timestamp) > 5 * 60 * 1000) {
      return jsonResponse({ error: 'Invalid or expired payment timestamp' }, 400, allowedOrigin);
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const rateLimit = await env.PAYMENT_LIMITER.limit({ key: `${ip}:${room}` });
    if (!rateLimit.success) {
      return jsonResponse({ error: 'Too many payment attempts. Please wait and try again.' }, 429, allowedOrigin);
    }

    let ntfyResponse;
    try {
      ntfyResponse = await fetch(`https://ntfy.sh/g1shop_${room}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: JSON.stringify(payload)
      });
    } catch (error) {
      console.error('Unable to publish payment notification:', error);
      return jsonResponse({ error: 'Could not reach ntfy. Please try again.' }, 502, allowedOrigin);
    }
    if (!ntfyResponse.ok) {
      console.error('ntfy rejected payment notification:', ntfyResponse.status);
      return jsonResponse({ error: 'Notification service rejected the payment.' }, 502, allowedOrigin);
    }

    return jsonResponse({ ok: true }, 200, allowedOrigin);
  }
};
