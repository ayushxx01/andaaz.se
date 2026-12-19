import test from 'node:test';
import assert from 'node:assert/strict';
import { extractInstructions } from '../src/services/bedrock-service.js';
import { parseEnv } from '../src/config/env.js';
import { bedrockChatConfig } from '../src/config/bedrock.js';

const words = [
  { id: 0, text: 'Pehle', startMs: 100, endMs: 400 },
  { id: 1, text: 'wash', startMs: 450, endMs: 800 },
  { id: 2, text: 'carrots', startMs: 900, endMs: 1200 },
];
const config = {
  apiKey: 'test-only-key', baseUrl: 'https://example.invalid/openai/v1',
  modelId: 'test-model', maxCompletionTokens: 16384,
};
const result = { title: 'Carrots', instructions: [
  { content: 'First wash the carrots.', startWordId: 0, endWordId: 2 },
] };
const completion = (content, finish_reason = 'stop', extra = {}) => ({
  choices: [{ finish_reason, message: { role: 'assistant', content, ...extra } }],
});
const respond = body => async () => Response.json(body);

test('HTTP extraction uses the schema, indexed bilingual words and configured token limit', async () => {
  let calls = 0;
  const fetchImpl = async (url, options) => {
    calls++;
    assert.equal(url, config.baseUrl + '/chat/completions');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer ' + config.apiKey);
    const body = JSON.parse(options.body);
    assert.equal(body.model, config.modelId);
    assert.equal(body.max_completion_tokens, 16384);
    assert.equal(body.response_format.type, 'json_schema');
    assert.equal(body.response_format.json_schema.strict, true);
    assert.equal(body.response_format.json_schema.schema.additionalProperties, false);
    assert.deepEqual(JSON.parse(body.messages[1].content), words.map(({ id, text }) => ({ id, text })));
    return Response.json(completion(JSON.stringify(result)));
  };
  assert.deepEqual(await extractInstructions(words, { config, fetchImpl }), result);
  assert.equal(calls, 1);
});

test('malformed JSON, invalid references and extra timestamp fields are rejected', async () => {
  const invalid = [
    completion('{'),
    completion(JSON.stringify({ ...result, instructions: [{ ...result.instructions[0], endWordId: 99 }] })),
    completion(JSON.stringify({ ...result, instructions: [{ ...result.instructions[0], startWordId: 2, endWordId: 0 }] })),
    completion(JSON.stringify({ ...result, instructions: [{ ...result.instructions[0], timestampMs: 1 }] })),
    { choices: [] },
  ];
  for (const body of invalid) {
    await assert.rejects(extractInstructions(words, { config, fetchImpl: respond(body) }));
  }
});

test('truncation, refusal and HTTP errors are rejected without retry', async () => {
  const incomplete = [
    completion(JSON.stringify(result), 'length'),
    completion(null, 'stop', { refusal: 'Refused' }),
    completion(JSON.stringify(result), 'content_filter'),
  ];
  for (const body of incomplete) {
    await assert.rejects(extractInstructions(words, { config, fetchImpl: respond(body) }), /did not complete/);
  }
  let calls = 0;
  await assert.rejects(extractInstructions(words, {
    config, fetchImpl: async () => { calls++; return new Response('sensitive error', { status: 400 }); },
  }), /Bedrock HTTP 400/);
  assert.equal(calls, 1);
});

test('Bedrock configuration validates HTTPS and requires all three settings for use', () => {
  assert.throws(() => parseEnv({ BEDROCK_BASE_URL: 'http://example.invalid' }));
  assert.throws(() => parseEnv({ BEDROCK_BASE_URL: 'https://user:secret@example.invalid' }));
  assert.throws(() => parseEnv({ BEDROCK_BASE_URL: 'https://example.invalid/?token=secret' }));
  assert.throws(() => bedrockChatConfig(parseEnv({})), /Set BEDROCK/);
  const parsed = parseEnv({
    BEDROCK_API_KEY: 'test-only-key', BEDROCK_BASE_URL: 'https://example.invalid/openai/v1/',
    BEDROCK_MODEL_ID: 'test-model',
  });
  assert.equal(bedrockChatConfig(parsed).baseUrl, 'https://example.invalid/openai/v1');
});
