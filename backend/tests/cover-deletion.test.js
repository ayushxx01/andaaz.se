import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DYNAMODB_TABLE_NAME = 'test-table';
process.env.S3_BUCKET_NAME = 'test-bucket';
// Local signing only. These are deliberately nonfunctional test values.
process.env.AWS_ACCESS_KEY_ID = 'test-access-key';
process.env.AWS_SECRET_ACCESS_KEY = 'test-secret-key';
const { dynamoDocumentClient, s3Client } = await import('../src/config/aws.js');
const { coverKeyFor, prepareCover, setCover, removeCover } = await import('../src/services/cover-service.js');
const { beginDeletion, finishDeletion } = await import('../src/services/deletion-service.js');
const { recipeObjectKeys } = await import('../src/utils/storage-keys.js');
const keys = recipeObjectKeys('user-a', 'recipe-a');
const cue = { id: 'cue-a', imageKey: keys.cue('cue-a') };
const recipe = () => ({
  userId: 'user-a', recipeId: 'recipe-a', version: 1, processingStatus: 'REVIEW', cues: [cue],
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
});

function mockUpdates(t) {
  const updates = [];
  t.mock.method(dynamoDocumentClient, 'send', async command => {
    updates.push(command.input);
    return { Attributes: {} };
  });
  return updates;
}

test('covers accept only owned cue or generated cover keys', async t => {
  const updates = mockUpdates(t);
  assert.equal(coverKeyFor(recipe()), null);
  assert.equal(coverKeyFor({ ...recipe(), coverImageKey: cue.imageKey }), cue.imageKey);
  assert.equal(coverKeyFor({ ...recipe(), coverImageKey: 'users/user-b/recipe-a/covers/x.jpg' }), null);
  await assert.rejects(setCover(recipe(), { cueId: 'other' }), e => e.status === 404);
  await assert.rejects(setCover({ ...recipe(), cues: [{ ...cue, imageKey: 'users/user-b/recipe-a/cues/cue-a.jpg' }] },
    { cueId: cue.id }), e => e.status === 404);
  await setCover(recipe(), { cueId: cue.id });
  assert.ok(Object.values(updates.at(-1).ExpressionAttributeValues).includes(cue.imageKey));
  await removeCover({ ...recipe(), coverImageKey: cue.imageKey });
  assert.ok(Object.values(updates.at(-1).ExpressionAttributeValues).includes(null));
  assert.equal(cue.imageKey, keys.cue('cue-a'));
});

test('cover uploads validate type, size, ownership and actual file signature', async t => {
  mockUpdates(t);
  for (const input of [{ type: 'image/svg+xml', size: 10 }, { type: 'image/png', size: 0 },
    { type: 'image/jpeg', size: 5242881 }]) {
    await assert.rejects(prepareCover(recipe(), input), e => e.status === 400);
  }
  await assert.rejects(prepareCover({ ...recipe(), processingStatus: 'EXTRACTING' },
    { type: 'image/png', size: 20 }), e => e.status === 409);
  const plan = await prepareCover(recipe(), { type: 'image/png', size: 20 });
  assert.ok(plan.url.startsWith('https://'));
  const pendingCover = { id: plan.uploadId, key: keys.cover(plan.uploadId, 'png'), type: 'image/png', size: 20 };
  await assert.rejects(setCover({ ...recipe(), pendingCover }, { uploadId: 'other' }), e => e.status === 404);
  let valid = false;
  t.mock.method(s3Client, 'send', async command => command.constructor.name === 'HeadObjectCommand'
    ? { ContentLength: 20, ContentType: 'image/png' }
    : { Body: { transformToByteArray: async () => valid ? Buffer.from([137,80,78,71,13,10,26,10]) : Buffer.alloc(8) } });
  await assert.rejects(setCover({ ...recipe(), pendingCover }, { uploadId: plan.uploadId }), e => e.status === 400);
  valid = true;
  await setCover({ ...recipe(), pendingCover }, { uploadId: plan.uploadId });
  await assert.rejects(setCover({ ...recipe(), pendingCover: { ...pendingCover, key: 'users/user-b/x.jpg' } },
    { uploadId: plan.uploadId }), e => e.status === 400);
});

test('deletion rejects active processing and respects outstanding upload links', async t => {
  const updates = mockUpdates(t);
  for (const processingStatus of ['TRANSCRIBING', 'EXTRACTING']) {
    await assert.rejects(beginDeletion({ ...recipe(), processingStatus }), e => e.status === 409);
  }
  assert.equal(updates.length, 0);
  const expires = Date.now() + 60000;
  await beginDeletion({ ...recipe(), uploadExpiresAt: expires });
  assert.ok(Object.values(updates[0].ExpressionAttributeValues).includes('DELETING'));
  assert.ok(Object.values(updates[0].ExpressionAttributeValues).includes(expires));
  assert.equal(await finishDeletion({ ...recipe(), processingStatus: 'DELETING', deleteAfter: expires }), false);
});

test('partial storage failure leaves the item for retry; cleanup includes versions and markers', async t => {
  const calls = [];
  let fail = true;
  t.mock.method(s3Client, 'send', async command => {
    calls.push(command);
    if (command.constructor.name === 'ListObjectVersionsCommand') {
      assert.equal(command.input.Prefix, keys.prefix);
      return { Versions: [{ Key: keys.cue('cue-a'), VersionId: 'v1' }],
        DeleteMarkers: [{ Key: keys.audio('webm'), VersionId: 'v2' }] };
    }
    assert.equal(command.constructor.name, 'DeleteObjectsCommand');
    assert.equal(command.input.Delete.Objects.length, 2);
    return fail ? { Errors: [{ Code: 'AccessDenied' }] } : {};
  });
  const deletes = [];
  t.mock.method(dynamoDocumentClient, 'send', async command => { deletes.push(command); return {}; });
  const item = { ...recipe(), processingStatus: 'DELETING', deleteAfter: 0 };
  await assert.rejects(finishDeletion(item), /cleanup incomplete/);
  assert.equal(deletes.length, 0);
  fail = false;
  assert.equal(await finishDeletion(item), true);
  assert.equal(deletes[0].constructor.name, 'DeleteCommand');
  assert.deepEqual(deletes[0].input.Key, { userId: 'user-a', recipeId: 'recipe-a' });
  assert.match(deletes[0].input.ConditionExpression, /#version/);
});

test('cover selection persists across fresh reads and removal preserves cues', async t => {
  let stored = recipe();
  t.mock.method(dynamoDocumentClient, 'send', async command => {
    const input = command.input;
    if (command.constructor.name === 'GetCommand') return { Item: structuredClone(stored) };
    assert.equal(command.constructor.name, 'UpdateCommand');
    assert.equal(input.ExpressionAttributeValues[':old'], stored.version);
    for (const [name, field] of Object.entries(input.ExpressionAttributeNames)) {
      if (!name.startsWith('#f')) continue;
      stored[field] = input.ExpressionAttributeValues[':v' + name.slice(2)];
    }
    return { Attributes: structuredClone(stored) };
  });
  const { getRecipe } = await import('../src/services/recipe-service.js');
  const { coverUrl } = await import('../src/services/cover-service.js');
  await setCover(await getRecipe('user-a', 'recipe-a'), { cueId: cue.id });
  const refreshed = await getRecipe('user-a', 'recipe-a');
  assert.equal(refreshed.coverImageKey, cue.imageKey);
  assert.ok((await coverUrl(refreshed)).includes('/cues/cue-a.jpg'));
  await removeCover(refreshed);
  const afterRemoval = await getRecipe('user-a', 'recipe-a');
  assert.equal(await coverUrl(afterRemoval), null);
  assert.deepEqual(afterRemoval.cues, [cue]);
});

test('worker retries failed cleanup and eventually removes the tombstone', async t => {
  const { tickWorker } = await import('../src/services/processing-service.js');
  let stored = { ...recipe(), processingStatus: 'DELETING', deleteAfter: 0 };
  let fail = true;
  let attempts = 0;
  t.mock.method(console, 'error', () => {});
  t.mock.method(dynamoDocumentClient, 'send', async command => {
    switch (command.constructor.name) {
      case 'ScanCommand': return { Items: stored ? [{ userId: stored.userId, recipeId: stored.recipeId }] : [] };
      case 'GetCommand': return { Item: stored };
      case 'DeleteCommand': stored = null; return {};
      default: throw new Error('Unexpected DynamoDB command');
    }
  });
  t.mock.method(s3Client, 'send', async command => {
    if (command.constructor.name === 'ListObjectVersionsCommand') {
      return { Versions: [{ Key: keys.cue('cue-a'), VersionId: 'v1' }] };
    }
    assert.equal(command.constructor.name, 'DeleteObjectsCommand');
    attempts++;
    return fail ? { Errors: [{ Code: 'AccessDenied' }] } : {};
  });
  await tickWorker(false);
  assert.equal(stored.processingStatus, 'DELETING');
  fail = false;
  await tickWorker(false);
  assert.equal(stored, null);
  assert.equal(attempts, 2);
  await tickWorker(false);
  assert.equal(attempts, 2);
});

test('a new cover can be uploaded and read back for a recipe with no cues', async t => {
  let stored = { ...recipe(), cues: [], processingStatus: 'READY' };
  t.mock.method(dynamoDocumentClient, 'send', async command => {
    if (command.constructor.name === 'GetCommand') return { Item: structuredClone(stored) };
    if (command.constructor.name === 'QueryCommand') return { Items: [structuredClone(stored)] };
    const input = command.input;
    assert.equal(input.ExpressionAttributeValues[':old'], stored.version);
    for (const [name, field] of Object.entries(input.ExpressionAttributeNames)) {
      if (name.startsWith('#f')) stored[field] = input.ExpressionAttributeValues[':v' + name.slice(2)];
    }
    return { Attributes: structuredClone(stored) };
  });
  t.mock.method(s3Client, 'send', async command => command.constructor.name === 'HeadObjectCommand'
    ? { ContentLength: 20, ContentType: 'image/png' }
    : { Body: { transformToByteArray: async () => Buffer.from([137,80,78,71,13,10,26,10]) } });
  const { getRecipe } = await import('../src/services/recipe-service.js');
  const { coverUrl } = await import('../src/services/cover-service.js');
  const plan = await prepareCover(stored, { type: 'image/png', size: 20 });
  await setCover(await getRecipe('user-a', 'recipe-a'), { uploadId: plan.uploadId });
  const refreshed = await getRecipe('user-a', 'recipe-a');
  assert.equal(refreshed.coverImageKey, keys.cover(plan.uploadId, 'png'));
  assert.ok((await coverUrl(refreshed)).includes('/covers/' + plan.uploadId + '.png'));
  assert.deepEqual(refreshed.cues, []);
  const { list } = await import('../src/controllers/recipe-controller.js');
  let collection;
  await list({ userId: 'user-a' }, { json(value) { collection = value; } });
  assert.ok(collection[0].coverUrl.includes('/covers/' + plan.uploadId + '.png'));
});

test('scheduled deletion is accepted without S3 cleanup and omitted from collection reads', async t => {
  const { destroy, list } = await import('../src/controllers/recipe-controller.js');
  let stored = recipe();
  t.mock.method(dynamoDocumentClient, 'send', async command => {
    if (command.constructor.name === 'GetCommand') return { Item: structuredClone(stored) };
    if (command.constructor.name === 'QueryCommand') {
      assert.equal(command.input.ConsistentRead, true);
      return { Items: [stored, { ...recipe(), recipeId: 'other', processingStatus: 'READY' }] };
    }
    const input = command.input;
    for (const [name, field] of Object.entries(input.ExpressionAttributeNames)) {
      if (name.startsWith('#f')) stored[field] = input.ExpressionAttributeValues[':v' + name.slice(2)];
    }
    return { Attributes: structuredClone(stored) };
  });
  t.mock.method(s3Client, 'send', async () => { throw new Error('Cleanup must be deferred'); });
  let status, body;
  const response = { status(value) { status = value; return this; }, json(value) { body = value; } };
  await destroy({ userId: 'user-a', params: { id: 'recipe-a' } }, response);
  assert.equal(status, 202);
  assert.equal(body.scheduled, true);
  assert.equal(stored.processingStatus, 'DELETING');
  await list({ userId: 'user-a' }, response);
  assert.deepEqual(body.map(item => item.recipeId), ['other']);
});
