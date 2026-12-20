import { randomUUID, createHash } from 'node:crypto';
import {
  PutCommand, GetCommand, UpdateCommand, QueryCommand, ScanCommand, DeleteCommand,
} from '@aws-sdk/lib-dynamodb';
import { dynamoDocumentClient } from '../config/aws.js';
import { env } from '../config/env.js';
import { recipeKey, userPartitionKey, recipeObjectKeys } from '../utils/storage-keys.js';
import { AppError, requireCondition } from '../utils/errors.js';
import { writeJson, readJson } from './media-service.js';
import { sendCleanupCommand } from '../utils/aws-diagnostics.js';

function table() {
  requireCondition(Boolean(env.DYNAMODB_TABLE_NAME), 503, 'DynamoDB table is not configured');
  return env.DYNAMODB_TABLE_NAME;
}

export async function createRecipe(userId, title, recordedBy) {
  const recipeId = randomUUID();
  const now = new Date().toISOString();
  const item = { ...recipeKey(userId, recipeId), title, recordedBy, durationMs: 0,
    audioKey: null, transcriptKey: null, cues: [], timeline: [], timelineKey: null,
    processingStatus: 'RECORDING', createdAt: now, updatedAt: now, version: 0 };
  await dynamoDocumentClient.send(new PutCommand({
    TableName: table(), Item: item, ConditionExpression: 'attribute_not_exists(userId)',
  }));
  return item;
}

export async function getRecipe(userId, recipeId, { worker = false } = {}) {
  const command = new GetCommand({
    TableName: table(), Key: recipeKey(userId, recipeId), ConsistentRead: true,
  });
  const { Item } = worker
    ? await sendCleanupCommand(dynamoDocumentClient, command, 'dynamodb:table/' + table())
    : await dynamoDocumentClient.send(command);
  requireCondition(Boolean(Item), 404, 'Recipe not found');
  return Item;
}

export async function listRecipes(userId) {
  const items = [];
  let cursor;
  do {
    const result = await dynamoDocumentClient.send(new QueryCommand({
      TableName: table(), KeyConditionExpression: 'userId = :user',
      ExpressionAttributeValues: { ':user': userPartitionKey(userId).userId },
      ConsistentRead: true,
      ExclusiveStartKey: cursor,
    }));
    items.push(...(result.Items || []));
    cursor = result.LastEvaluatedKey;
  } while (cursor);
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function updateRecipe(item, changes) {
  const fields = { ...changes, updatedAt: new Date().toISOString(), version: item.version + 1 };
  const names = { '#version': 'version' };
  const values = { ':old': item.version };
  const assignments = Object.entries(fields).map(([key, value], index) => {
    names['#f' + index] = key;
    values[':v' + index] = value;
    return '#f' + index + ' = :v' + index;
  });
  try {
    const result = await dynamoDocumentClient.send(new UpdateCommand({
      TableName: table(), Key: recipeKey(item.userId, item.recipeId),
      UpdateExpression: 'SET ' + assignments.join(', '), ConditionExpression: '#version = :old',
      ExpressionAttributeNames: names, ExpressionAttributeValues: values, ReturnValues: 'ALL_NEW',
    }));
    return result.Attributes;
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') throw new AppError(409, 'Recipe changed; reload and retry');
    throw error;
  }
}

export function jobName(item, attempt = 0) {
  const hash = createHash('sha256').update(item.userId + '/' + item.recipeId + '/' + attempt).digest('hex');
  return 'andaaz-' + hash;
}

export async function timelineFields(item, timeline) {
  // Leave headroom for DynamoDB attribute names and the rest of the item.
  const candidate = { ...item, timeline, timelineKey: null };
  if (Buffer.byteLength(JSON.stringify(candidate)) < 250000) return { timeline, timelineKey: null };
  const key = recipeObjectKeys(item.userId, item.recipeId).timeline(randomUUID());
  await writeJson(key, timeline);
  return { timeline: [], timelineKey: key };
}

export async function loadTimeline(item) {
  return item.timelineKey ? readJson(item.timelineKey) : item.timeline;
}

// Internal worker discovery. API reads always use the authenticated partition.
export async function activeRecipes(statuses = ['TRANSCRIBING', 'EXTRACTING']) {
  const items = [];
  let cursor;
  do {
    const result = await dynamoDocumentClient.send(new ScanCommand({
      TableName: table(), FilterExpression: '#status IN (' + statuses.map((_, i) => ':s' + i).join(', ') + ')',
      ProjectionExpression: 'userId, recipeId',
      ExpressionAttributeNames: { '#status': 'processingStatus' },
      ExpressionAttributeValues: Object.fromEntries(statuses.map((status, i) => [':s' + i, status])),
      ExclusiveStartKey: cursor,
    }));
    items.push(...(result.Items || []));
    cursor = result.LastEvaluatedKey;
  } while (cursor);
  return items;
}

export async function deleteRecipeItem(item) {
  try {
    await sendCleanupCommand(dynamoDocumentClient, new DeleteCommand({
      TableName: table(), Key: recipeKey(item.userId, item.recipeId),
      ConditionExpression: '#version = :version AND #status = :deleting',
      ExpressionAttributeNames: { '#version': 'version', '#status': 'processingStatus' },
      ExpressionAttributeValues: { ':version': item.version, ':deleting': 'DELETING' },
    }), 'dynamodb:table/' + table());
  } catch (error) {
    if (error.name === 'ConditionalCheckFailedException') {
      try { await getRecipe(item.userId, item.recipeId); }
      catch (readError) {
        if (readError.status === 404) return;
        throw readError;
      }
      throw new AppError(409, 'Recipe changed; retry deletion');
    }
    throw error;
  }
}
