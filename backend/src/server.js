import { app } from './app.js';
import { env } from './config/env.js';
import { isBedrockConfigured } from './config/bedrock.js';
import { startWorker } from './services/processing-service.js';

if (!env.COGNITO_USER_POOL_ID || !env.COGNITO_CLIENT_ID) {
  throw new Error('Set COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID');
}
if (env.NODE_ENV === 'production') {
  const frontend = new URL(env.FRONTEND_URL);
  if (frontend.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(frontend.hostname)) {
    throw new Error('Set FRONTEND_URL to the production HTTPS frontend origin');
  }
  if (!env.DYNAMODB_TABLE_NAME || !env.S3_BUCKET_NAME) {
    throw new Error('Set DYNAMODB_TABLE_NAME and S3_BUCKET_NAME');
  }
  if (env.PROCESSING_WORKER === 'enabled' && !isBedrockConfigured()) {
    throw new Error('Set BEDROCK_API_KEY, BEDROCK_BASE_URL and BEDROCK_MODEL_ID');
  }
}
const host = env.NODE_ENV === 'development' ? '127.0.0.1' : '0.0.0.0';
const server = app.listen(env.PORT, host, () => {
  console.log('Backend listening on ' + host + ':' + env.PORT);
});
const processingEnabled = env.PROCESSING_WORKER === 'enabled' && isBedrockConfigured();
const stopWorker = env.DYNAMODB_TABLE_NAME && env.S3_BUCKET_NAME
  ? startWorker(processingEnabled) : () => {};

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { stopWorker(); server.close(); });
}
