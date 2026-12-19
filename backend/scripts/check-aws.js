import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import { ListTranscriptionJobsCommand } from '@aws-sdk/client-transcribe';
import { isBedrockConfigured } from '../src/config/bedrock.js';
import { env } from '../src/config/env.js';
import { hasExpectedRecipeKeys } from '../src/config/dynamodb-schema.js';
import { s3Client, transcribeClient, dynamoDocumentClient } from '../src/config/aws.js';

const sts = new STSClient({ region: env.AWS_REGION });
let failed = false;
let skipped = false;

function redactSecrets(value) {
  let text = String(value);
  for (const [key, secret] of Object.entries(process.env)) {
    if (secret && secret.length >= 4 && /secret|token|password|credential|access.?key|session.?key/i.test(key)) {
      text = text.split(secret).join('[REDACTED]');
    }
  }
  return text
    .replace(/\b(?:AKIA|ASIA|AIDA|AROA)[A-Z0-9]{16}\b/g, '[REDACTED]')
    .replace(/(\b(?:authorization|x-amz-security-token|aws_secret_access_key|aws_session_token)\s*[:=]\s*)(?:Bearer\s+)?[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/([?&](?:X-Amz-Credential|X-Amz-Security-Token|X-Amz-Signature)=)[^&\s]+/gi, '$1[REDACTED]');
}

async function check(name, configured, action, detail = 'read-only API') {
  if (!configured) {
    console.log(`SKIPPED ${name} — configuration missing`);
    skipped = true;
    return;
  }
  try {
    const result = await action();
    console.log(`PASS ${name} — ${typeof result === 'string' ? result : detail}`);
  } catch (error) {
    // Avoid printing request details, credentials or account identifiers.
    console.log(`FAIL ${name} — ${error.name || 'Error'}`);
    failed = true;
  }
}

try {
  await check('STS authentication', true,
    () => sts.send(new GetCallerIdentityCommand({})));
  await check('S3 bucket', Boolean(env.S3_BUCKET_NAME),
    () => s3Client.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET_NAME })));
  await check('DynamoDB table', Boolean(env.DYNAMODB_TABLE_NAME), async () => {
    try {
      const { Table } = await dynamoDocumentClient.send(new DescribeTableCommand({
        TableName: env.DYNAMODB_TABLE_NAME,
      }));
      if (!hasExpectedRecipeKeys(Table)) {
        const error = new Error('Expected userId (S) partition key and recipeId (S) sort key');
        error.name = 'UnexpectedKeySchema';
        throw error;
      }
    } catch (error) {
      console.error('DynamoDB operation: DescribeTable (DescribeTableCommand)');
      console.error(`DynamoDB table: ${redactSecrets(env.DYNAMODB_TABLE_NAME)}`);
      console.error(`DynamoDB region: ${redactSecrets(env.AWS_REGION)}`);
      console.error(`DynamoDB error message: ${redactSecrets(error.message || String(error))}`);
      throw error;
    }
    return 'composite keys userId (S), recipeId (S) verified';
  });
  await check('Transcribe', true,
    () => transcribeClient.send(new ListTranscriptionJobsCommand({ MaxResults: 1 })));
  // HTTP inference can incur charges, so this check only validates configuration.
  skipped = true;
  console.log(isBedrockConfigured()
    ? 'CONFIGURED Bedrock HTTP — live inference untested; run check:bedrock manually'
    : 'SKIPPED Bedrock HTTP — configuration missing');
} finally {
  sts.destroy();
  s3Client.destroy();
  transcribeClient.destroy();
  dynamoDocumentClient.destroy();
}
process.exitCode = failed ? 1 : skipped ? 2 : 0;
