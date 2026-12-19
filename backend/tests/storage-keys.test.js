import test from 'node:test';
import assert from 'node:assert/strict';
import { userPartitionKey, recipeKey, recipeObjectKeys } from '../src/utils/storage-keys.js';
import { hasExpectedRecipeKeys } from '../src/config/dynamodb-schema.js';

test('keys include the user and recipe boundaries', () => {
  assert.deepEqual(userPartitionKey('dev-user-001'), { userId: 'dev-user-001' });
  assert.deepEqual(recipeKey('user-1', 'recipe-1'), { userId: 'user-1', recipeId: 'recipe-1' });
  const keys = recipeObjectKeys('user-1', 'recipe-1');
  assert.equal(keys.audio('webm'), 'users/user-1/recipe-1/audio.webm');
  assert.equal(keys.cue('cue-1'), 'users/user-1/recipe-1/cues/cue-1.jpg');
  assert.equal(keys.normalizedTranscript, 'users/user-1/recipe-1/transcript.normalized.json');
  assert.equal(keys.timeline('v1'), 'users/user-1/recipe-1/timelines/v1.json');
  assert.throws(() => recipeObjectKeys('user-1', '../other'));
  assert.throws(() => keys.cue('../other'));
  assert.throws(() => recipeKey('', 'recipe-1'));
});

test('DynamoDB schema requires string partition and sort keys', () => {
  const table = {
    KeySchema: [
      { AttributeName: 'userId', KeyType: 'HASH' },
      { AttributeName: 'recipeId', KeyType: 'RANGE' },
    ],
    AttributeDefinitions: [
      { AttributeName: 'userId', AttributeType: 'S' },
      { AttributeName: 'recipeId', AttributeType: 'S' },
    ],
  };
  assert.equal(hasExpectedRecipeKeys(table), true);
  assert.equal(hasExpectedRecipeKeys(undefined), false);
  assert.equal(hasExpectedRecipeKeys({ ...table, KeySchema: table.KeySchema.slice(0, 1) }), false);
  assert.equal(hasExpectedRecipeKeys({
    ...table,
    AttributeDefinitions: [
      { AttributeName: 'userId', AttributeType: 'S' },
      { AttributeName: 'recipeId', AttributeType: 'N' },
    ],
  }), false);
});
