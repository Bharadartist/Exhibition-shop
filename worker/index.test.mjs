import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './index.mjs';

const origin = 'https://bharadartist.github.io';
const env = {
  ALLOWED_ORIGIN: origin,
  PAYMENT_LIMITER: { limit: async () => ({ success: true }) }
};

function request(path, { method = 'GET', body, requestOrigin = origin } = {}) {
  return new Request(`https://relay.example${path}`, {
    method,
    headers: {
      Origin: requestOrigin,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
}

test('health endpoint returns CORS headers for the shop origin', async () => {
  const response = await worker.fetch(request('/health'), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
  assert.deepEqual(await response.json(), { ok: true });
});

test('preflight permits JSON posts from the shop origin', async () => {
  const response = await worker.fetch(request('/publish', { method: 'OPTIONS' }), env);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
});

test('rejects origins other than the published shop site', async () => {
  const response = await worker.fetch(request('/health', { requestOrigin: 'https://attacker.example' }), env);
  assert.equal(response.status, 403);
});

test('validates payment item and amount before publishing', async () => {
  const response = await worker.fetch(request('/publish?room=SHOP123', {
    method: 'POST',
    body: { id: 'pay_test', item: '✏️ Pencil', amount: 20, timestamp: Date.now() }
  }), env);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Unknown item or amount' });
});

test('publishes valid payments to ntfy and returns success', async t => {
  const originalFetch = globalThis.fetch;
  let publishedUrl;
  let publishedPayload;
  globalThis.fetch = async (url, options) => {
    publishedUrl = url;
    publishedPayload = JSON.parse(options.body);
    return new Response('', { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const payload = { id: 'pay_test', item: '✏️ Pencil', amount: 10, timestamp: Date.now() };
  const response = await worker.fetch(request('/publish?room=SHOP123', {
    method: 'POST',
    body: payload
  }), env);

  assert.equal(response.status, 200);
  assert.equal(publishedUrl, 'https://ntfy.sh/g1shop_SHOP123');
  assert.deepEqual(publishedPayload, payload);
  assert.deepEqual(await response.json(), { ok: true });
});

test('returns a rate-limit error without publishing', async () => {
  const limitedEnv = {
    ...env,
    PAYMENT_LIMITER: { limit: async () => ({ success: false }) }
  };
  const response = await worker.fetch(request('/publish?room=SHOP123', {
    method: 'POST',
    body: { id: 'pay_test', item: '✏️ Pencil', amount: 10, timestamp: Date.now() }
  }), limitedEnv);
  assert.equal(response.status, 429);
});
