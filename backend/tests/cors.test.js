import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.NODE_ENV = 'development';
process.env.FRONTEND_URL = 'http://localhost:5173';
const { createApp } = await import('../src/app.js');
const app = createApp({ verifier: { verify: async () => ({ sub: 'user-a', exp: Date.now() / 1000 + 60 }) } });

test('allowed preflight precedes auth and recipe route remains protected', async () => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/recipes';
  const origin = 'http://localhost:5173';
  try {
    const preflight = await fetch(url, {
      method: 'OPTIONS',
      headers: { Origin: origin, 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,authorization' },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
    assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
    assert.match(preflight.headers.get('access-control-allow-headers'), /content-type/i);
    assert.match(preflight.headers.get('access-control-allow-headers'), /authorization/i);

    // Invalid input reaches the existing route and is rejected before any AWS call.
    const post = await fetch(url, {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', Authorization: 'Bearer a.b.c' },
      body: JSON.stringify({ title: 123 }),
    });
    assert.equal(post.status, 400);
    assert.equal(post.headers.get('access-control-allow-origin'), origin);

    const denied = await fetch(url, {
      method: 'OPTIONS',
      headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'POST' },
    });
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get('access-control-allow-origin'), null);
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
