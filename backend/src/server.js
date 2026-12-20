import { app } from './app.js';
import { env } from './config/env.js';
import { isBedrockConfigured } from './config/bedrock.js';
import { startWorker } from './services/processing-service.js';

if (!env.COGNITO_USER_POOL_ID || !env.COGNITO_CLIENT_ID) {
  throw new Error('Set COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID');
}
const host = env.NODE_ENV === 'development' ? '127.0.0.1' : undefined;
const server = app.listen(env.PORT, host, () => {
  console.log('Backend listening on http://localhost:' + env.PORT);
});
const processingEnabled = env.PROCESSING_WORKER === 'enabled' && isBedrockConfigured();
const stopWorker = env.DYNAMODB_TABLE_NAME && env.S3_BUCKET_NAME
  ? startWorker(processingEnabled) : () => {};

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { stopWorker(); server.close(); });
}
