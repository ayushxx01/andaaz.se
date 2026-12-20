import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeAwsMessage, sendCleanupCommand, logAwsFailure } from '../src/utils/aws-diagnostics.js';

test('AWS diagnostic messages retain permission context and redact credentials', () => {
  const sampleAccessKey = ['AKIA', '1234567890ABCDEF'].join('');
  const message = sanitizeAwsMessage('Denied s3:ListBucketVersions ' + sampleAccessKey + ' AWS_SECRET_ACCESS_KEY=secret-value Bearer abc.def.ghi https://example.com/?X-Amz-Credential=secret');
  assert.match(message, /s3:ListBucketVersions/);
  for (const secret of [sampleAccessKey, 'secret-value', 'abc.def.ghi', 'https://example.com']) {
    assert.ok(!message.includes(secret));
  }
});

test('failed commands log operation and resource and preserve the original error', async t => {
  const logs = [];
  t.mock.method(console, 'error', (...args) => logs.push(args));
  class ListObjectVersionsCommand {}
  const error = Object.assign(new Error('Access denied for s3:ListBucketVersions'), { name: 'AccessDenied' });
  await assert.rejects(sendCleanupCommand({ send: async () => { throw error; } },
    new ListObjectVersionsCommand(), 's3://test-bucket/users/a/'), e => e === error);
  assert.equal(logs[0][1].operation, 'ListObjectVersionsCommand');
  assert.equal(logs[0][1].resource, 's3://test-bucket/users/a/');
  assert.equal(logs[0][1].code, 'AccessDenied');
  logAwsFailure('DeleteObjectsCommand', 's3://test-bucket/users/a/', { Code: 'AccessDenied', Message: 'Denied' });
  assert.equal(logs[1][1].message, 'Denied');
});
