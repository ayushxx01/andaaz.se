import { app } from './app.js';
import { env } from './config/env.js';
import { isBedrockConfigured } from './config/bedrock.js';
import { startWorker } from './services/processing-service.js';

const host = env.AUTH_MODE === 'dev' ? '127.0.0.1' : undefined;
const server = app.listen(env.PORT, host, () => {
  console.log('Backend listening on http://localhost:' + env.PORT);
});
const stopWorker = env.AUTH_MODE === 'dev' && env.PROCESSING_WORKER === 'enabled' &&
  env.DYNAMODB_TABLE_NAME && env.S3_BUCKET_NAME && isBedrockConfigured() ? startWorker() : () => {};

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { stopWorker(); server.close(); });
}
