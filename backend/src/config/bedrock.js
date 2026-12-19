import { env } from './env.js';

export function isBedrockConfigured(config = env) {
  return Boolean(config.BEDROCK_API_KEY && config.BEDROCK_BASE_URL && config.BEDROCK_MODEL_ID);
}

export function bedrockChatConfig(config = env) {
  if (!isBedrockConfigured(config)) {
    throw new Error('Set BEDROCK_API_KEY, BEDROCK_BASE_URL and BEDROCK_MODEL_ID');
  }
  return {
    apiKey: config.BEDROCK_API_KEY,
    baseUrl: config.BEDROCK_BASE_URL.replace(/\/+$/, ''),
    modelId: config.BEDROCK_MODEL_ID,
    maxCompletionTokens: config.BEDROCK_MAX_COMPLETION_TOKENS,
  };
}
