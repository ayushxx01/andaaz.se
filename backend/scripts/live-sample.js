import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

if (process.argv[2] !== '--approve-aws-usage' || !process.argv[3] || !process.argv[4]) {
  console.error('Usage: node scripts/live-sample.js --approve-aws-usage audio.wav cue.jpg');
  process.exit(1);
}

const { processRecipe } = await import('../src/services/processing-service.js');
const accessToken = process.env.COGNITO_ACCESS_TOKEN;
if (!accessToken) {
  console.error('Set COGNITO_ACCESS_TOKEN for the sample user.');
  process.exit(1);
}
const base = 'http://127.0.0.1:' + (process.env.PORT || 5000) + '/api';
async function request(path, body) {
  const headers = { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' };
  const response = await fetch(base + path, body === undefined ? { headers } : {
    method: 'POST', headers, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Local API returned ' + response.status);
  return response.json();
}
async function put(url, bytes, type) {
  const response = await fetch(url, {
    method: 'PUT', headers: { 'Content-Type': type, 'If-None-Match': '*' }, body: bytes,
  });
  if (!response.ok) throw new Error('S3 upload returned ' + response.status);
}

try {
  const audio = await readFile(process.argv[3]);
  const cue = await readFile(process.argv[4]);
  const durationMs = Number(process.env.SAMPLE_DURATION_MS || 6000);
  const item = await request('/recipes', { title: 'AWS sample test', recordedBy: 'Local test' });
  console.log('Created sample recipe:', item.recipeId);
  const plan = await request('/recipes/' + item.recipeId + '/uploads', {
    durationMs, audio: { type: 'audio/wav', size: audio.length },
    cues: [{ timestampMs: Math.min(2000, durationMs), size: cue.length }],
  });
  await put(plan.audio.url, audio, 'audio/wav');
  await put(plan.cues[0].url, cue, 'image/jpeg');
  await request('/recipes/' + item.recipeId + '/submit', {});
  const deadline = Date.now() + 600000;
  while (Date.now() < deadline) {
    await processRecipe(item.userId, item.recipeId);
    const result = await request('/recipes/' + item.recipeId);
    console.log('Sample status:', result.processingStatus);
    if (result.processingStatus === 'REVIEW') {
      console.log('Timeline events:', result.timeline.length, 'Transcript words:', result.transcript.words.length);
      await fetch(base + '/recipes/' + item.recipeId + '/timeline', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accessToken },
        body: JSON.stringify({ version: result.version, instructions: result.timeline
          .filter(e => e.type === 'instruction').map(({ id, content }) => ({ id, content })) }),
      }).then(response => { if (!response.ok) throw new Error('Save returned ' + response.status); });
      console.log('Sample saved');
      process.exit(0);
    }
    if (result.processingStatus === 'FAILED') throw new Error(result.failureReason);
    await delay(10000);
  }
  throw new Error('Sample processing timed out');
} catch (error) {
  console.error('Sample test failed:', error.name, error.message);
  process.exitCode = 1;
}
