import { S3Client } from '@aws-sdk/client-s3';
import { TranscribeClient } from '@aws-sdk/client-transcribe';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { env } from './env.js';

// The SDK resolves credentials through its standard provider chain.
export const s3Client = new S3Client({
  region: env.AWS_REGION,
  requestChecksumCalculation: 'WHEN_REQUIRED',
});
export const transcribeClient = new TranscribeClient({ region: env.AWS_REGION });
export const dynamoDocumentClient = DynamoDBDocumentClient.from(
  new DynamoDBClient({ region: env.AWS_REGION }),
);
