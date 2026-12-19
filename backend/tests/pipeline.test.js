import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline } from '../src/services/timeline-service.js';
import { normalizeTranscript } from '../src/services/transcribe-service.js';
import { parseExtraction } from '../src/services/bedrock-service.js';

const words = [
  { id: 0, text: 'Wash', startMs: 1000, endMs: 1400 },
  { id: 1, text: 'carrots', startMs: 1500, endMs: 3000 },
  { id: 2, text: 'Grate', startMs: 2500, endMs: 3500 },
];

test('timeline merges cues, overlaps and deterministic ties', () => {
  const instructions = [
    { content: 'Wash carrots', startWordId: 0, endWordId: 1 },
    { content: 'Grate', startWordId: 2, endWordId: 2 },
  ];
  const cues = [{ id: 'cue-1', timestampMs: 1000, imageKey: 'users/u/r/cues/1.jpg' }];
  const events = buildTimeline(words, instructions, cues);
  assert.deepEqual(events.map(e => e.type), ['instruction', 'image', 'instruction']);
  assert.equal(events[0].endTimestampMs, 3000);
  assert.equal(events[2].timestampMs, 2500);
  assert.throws(() => buildTimeline(words, [{ ...instructions[0], endWordId: 99 }], []));
  assert.throws(() => buildTimeline(words, [{ ...instructions[0], startWordId: 1, endWordId: 0 }], []));
});

test('AI responses reject truncation, invalid JSON and invented word IDs', () => {
  const response = (text, stopReason = 'end_turn') => ({
    choices: [{ finish_reason: stopReason === 'end_turn' ? 'stop' : stopReason, message: { content: text } }],
  });
  const valid = JSON.stringify({ title: 'Carrots', instructions: [{ content: 'Wash', startWordId: 0, endWordId: 1 }] });
  assert.equal(parseExtraction(response(valid), words).title, 'Carrots');
  assert.throws(() => parseExtraction(response(valid, 'max_tokens'), words));
  assert.throws(() => parseExtraction(response('{'), words));
  assert.throws(() => parseExtraction(response(valid.replace('endWordId":1', 'endWordId":99')), words));
  assert.throws(() => parseExtraction(response(valid.replace('"content":"Wash"', '"content":"Wash","timestampMs":9')), words));
});

test('normalization keeps pronunciation timing and joins punctuation', () => {
  const raw = { results: { transcripts: [{ transcript: 'Wash carrots.' }], items: [
    { type: 'pronunciation', start_time: '1.0', end_time: '1.4', alternatives: [{ content: 'Wash' }] },
    { type: 'pronunciation', start_time: '1.5', end_time: '3.0', alternatives: [{ content: 'carrots' }] },
    { type: 'punctuation', alternatives: [{ content: '.' }] },
  ] } };
  const normalized = normalizeTranscript(raw);
  assert.deepEqual(normalized.words[1], { id: 1, text: 'carrots.', startMs: 1500, endMs: 3000 });
  assert.equal(normalized.fullTranscript, 'Wash carrots.');
  assert.equal(raw.results.items.length, 3);
});
