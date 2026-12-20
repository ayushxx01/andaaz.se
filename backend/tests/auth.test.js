import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
process.env.DYNAMODB_TABLE_NAME = 'test-table';
const { parseEnv } = await import('../src/config/env.js');
const { createCognitoVerifier } = await import('../src/middlewares/auth.js');
const { createApp } = await import('../src/app.js');
const { dynamoDocumentClient } = await import('../src/config/aws.js');

const pool = 'ap-south-1_TestPool';
const client = 'testclient123';
const issuer = 'https://cognito-idp.ap-south-1.amazonaws.com/' + pool;
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256', use: 'sig' };
const verifier = createCognitoVerifier({ COGNITO_USER_POOL_ID: pool, COGNITO_CLIENT_ID: client });
verifier.cacheJwks({ keys: [jwk] });

function token(overrides = {}, key = privateKey) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'RS256', kid: 'test-key' });
  const payload = encode({
    iss: issuer, client_id: client, token_use: 'access', sub: 'user-a',
    iat: Math.floor(Date.now() / 1000) - 10, exp: Math.floor(Date.now() / 1000) + 600,
    ...overrides,
  });
  const data = header + '.' + payload;
  return data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url');
}

test('Cognito configuration fails closed when missing', () => {
  assert.equal(createCognitoVerifier({}), null);
  assert.throws(() => parseEnv({ COGNITO_USER_POOL_ID: 'invalid' }));
});

test('access tokens are verified and recipe reads are isolated by subject', async t => {
  const calls = [];
  t.mock.method(dynamoDocumentClient, 'send', async command => {
    calls.push(command.input);
    const key = command.input.Key;
    if (key) return { Item: key.userId === 'user-b' && key.recipeId === 'recipe-b'
      ? { ...key, timeline: [], cues: [], processingStatus: 'RECORDING' } : undefined };
    return { Items: [] };
  });
  const server = createApp({ verifier }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, jwt) => fetch(base + path, {
    headers: jwt ? { Authorization: 'Bearer ' + jwt } : {},
  });
  try {
    assert.equal((await request('/api/health')).status, 200);
    assert.equal((await request('/api/recipes')).status, 401);
    for (const invalid of [
      token({ exp: Math.floor(Date.now() / 1000) - 120 }),
      token({ exp: undefined }), token({ iss: 'https://example.com/pool' }),
      token({ client_id: 'otherclient' }), token({ token_use: 'id' }),
      token({ sub: '' }), token({}, otherKey), 'invalid',
    ]) {
      assert.equal((await request('/api/recipes', invalid)).status, 401);
    }
    assert.equal(calls.length, 0);
    assert.equal((await request('/api/recipes/recipe-b?userId=user-b', token())).status, 404);
    assert.deepEqual(calls.at(-1).Key, { userId: 'user-a', recipeId: 'recipe-b' });
    for (const suffix of ['/uploads', '/submit', '/retry', '/timeline']) {
      const response = await fetch(base + '/api/recipes/recipe-b' + suffix, {
        method: suffix === '/timeline' ? 'PUT' : 'POST',
        headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(response.status, 404);
      assert.deepEqual(calls.at(-1).Key, { userId: 'user-a', recipeId: 'recipe-b' });
    }
    for (const [suffix, method, body] of [
      ['', 'DELETE'], ['/cover', 'DELETE'], ['/cover', 'PUT', { cueId: 'cue-b' }],
      ['/cover/uploads', 'POST', { type: 'image/jpeg', size: 100 }],
    ]) {
      const response = await fetch(base + '/api/recipes/recipe-b' + suffix + '?userId=user-b', {
        method, headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(response.status, 404);
      assert.deepEqual(calls.at(-1).Key, { userId: 'user-a', recipeId: 'recipe-b' });
    }
    assert.equal((await request('/api/recipes/recipe-b', token({ sub: 'user-b' }))).status, 200);
    assert.deepEqual(calls.at(-1).Key, { userId: 'user-b', recipeId: 'recipe-b' });
    assert.equal((await request('/api/recipes?userId=user-b', token())).status, 200);
    assert.equal(calls.at(-1).ExpressionAttributeValues[':user'], 'user-a');
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
