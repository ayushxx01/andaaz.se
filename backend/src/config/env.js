import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

function validBedrockBaseUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

const optionalText = z.preprocess(value => typeof value === 'string' && !value.trim() ? undefined : value,
  z.string().trim().min(1).optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  AUTH_MODE: z.enum(['disabled', 'dev']).default('disabled'),
  PROCESSING_WORKER: z.enum(['enabled', 'disabled']).default('enabled'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5001),
  FRONTEND_URL: z.url().default('http://localhost:5173'),
  AWS_REGION: z.string().min(1).default('ap-south-1'),
  S3_BUCKET_NAME: z.string().optional(),
  DYNAMODB_TABLE_NAME: z.string().optional(),
  BEDROCK_API_KEY: optionalText,
  BEDROCK_BASE_URL: optionalText.refine(value => !value || validBedrockBaseUrl(value), {
    message: 'BEDROCK_BASE_URL must be HTTPS without credentials, query or fragment',
  }),
  BEDROCK_MODEL_ID: optionalText,
  BEDROCK_MAX_COMPLETION_TOKENS: z.coerce.number().int().min(256).max(128000).default(16384),
}).refine(value => value.AUTH_MODE !== 'dev' || value.NODE_ENV === 'development', {
  message: 'AUTH_MODE=dev is only permitted with NODE_ENV=development',
  path: ['AUTH_MODE'],
});

export const parseEnv = values => schema.parse(values);
export const env = parseEnv(process.env);
