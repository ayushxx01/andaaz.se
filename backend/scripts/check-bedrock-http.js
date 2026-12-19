import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const { BEDROCK_API_KEY: apiKey, BEDROCK_BASE_URL: baseUrl, BEDROCK_MODEL_ID: model } = process.env;

function sanitize(value) {
  let text = String(value);
  for (const [name, secret] of Object.entries(process.env)) {
    if (secret && secret.length >= 4 && /secret|token|password|credential|access.?key|api.?key/i.test(name)) {
      text = text.split(secret).join('[REDACTED]');
      text = text.split(encodeURIComponent(secret)).join('[REDACTED]');
    }
  }
  if (apiKey) text = text.split(apiKey).join('[REDACTED]');
  return text
    .replace(/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
}

async function main() {
  if (!apiKey || !baseUrl || !model) {
    console.error('Set BEDROCK_API_KEY, BEDROCK_BASE_URL and BEDROCK_MODEL_ID in backend/.env.');
    return 1;
  }

  let endpoint;
  try {
    const base = new URL(baseUrl);
    if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error();
    endpoint = baseUrl.replace(/\/+$/, '') + '/chat/completions';
  } catch {
    console.error('BEDROCK_BASE_URL must be an HTTPS base URL without credentials, query or fragment.');
    return 1;
  }

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + apiKey },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Return only JSON: {"status":"ok"}' }],
        max_completion_tokens: 100,
      }),
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    console.error('Bedrock HTTP request failed. Check the base URL and network connection.');
    return 1;
  }

  let body;
  try {
    const text = await response.text();
    try { body = JSON.parse(text); } catch { body = { message: text }; }
  } catch {
    console.error('Bedrock HTTP ' + response.status + ': unable to read response.');
    return 1;
  }

  if (!response.ok) {
    const message = body?.error?.message || body?.message || body?.Message || 'Request failed';
    console.error('Bedrock HTTP ' + response.status + ': ' + sanitize(message).slice(0, 4000));
    return 1;
  }

  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    console.error('Bedrock HTTP ' + response.status + ': response has no message content.');
    return 1;
  }
  console.log(sanitize(content));
  return 0;
}

process.exitCode = await main();
