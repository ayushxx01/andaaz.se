import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEnv } from '../src/config/env.js';
import { createAuthMiddleware } from '../src/middlewares/auth.js';

test('development authentication must be explicitly enabled in development', () => {
  assert.equal(parseEnv({}).AUTH_MODE, 'disabled');
  assert.equal(parseEnv({ NODE_ENV: 'development', AUTH_MODE: 'dev' }).AUTH_MODE, 'dev');
  for (const NODE_ENV of ['production', 'test']) {
    assert.throws(() => parseEnv({ NODE_ENV, AUTH_MODE: 'dev' }));
  }
});

test('development identity overrides supplied values', () => {
  const request = {
    userId: 'other-user',
    body: { userId: 'other-user' },
    query: { userId: 'other-user' },
    headers: { 'x-user-id': 'other-user' },
  };
  let called = false;
  createAuthMiddleware('dev')(request, {}, () => { called = true; });
  assert.equal(called, true);
  assert.equal(request.userId, 'dev-user-001');
});

test('unconfigured authentication denies protected requests', () => {
  let status;
  let body;
  const response = {
    status(value) { status = value; return this; },
    json(value) { body = value; },
  };
  createAuthMiddleware('disabled')({}, response, () => assert.fail('Unexpected next()'));
  assert.equal(status, 503);
  assert.equal(body.error, 'Authentication is not configured');
});
