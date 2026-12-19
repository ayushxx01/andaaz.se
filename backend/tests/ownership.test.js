import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DYNAMODB_TABLE_NAME = 'test-table';
const { dynamoDocumentClient } = await import('../src/config/aws.js');
const { getRecipe, listRecipes } = await import('../src/services/recipe-service.js');

test('reads and queries are scoped to the authenticated user', async t => {
  const calls = [];
  t.mock.method(dynamoDocumentClient, 'send', async command => {
    calls.push(command.input);
    return { Items: [] };
  });
  await assert.rejects(getRecipe('user-a', 'recipe-b'), error => error.status === 404);
  await listRecipes('user-a');
  assert.deepEqual(calls[0].Key, { userId: 'user-a', recipeId: 'recipe-b' });
  assert.equal(calls[1].ExpressionAttributeValues[':user'], 'user-a');
});
