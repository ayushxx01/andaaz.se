export function buildTimeline(words, instructions, cues) {
  const byId = new Map(words.map(word => [word.id, word]));
  if (byId.size !== words.length) throw new Error('Duplicate word IDs');
  const events = instructions.map((instruction, index) => {
    const { startWordId, endWordId, content } = instruction;
    const start = byId.get(startWordId);
    const end = byId.get(endWordId);
    if (!Number.isInteger(startWordId) || !Number.isInteger(endWordId) || startWordId > endWordId ||
        !start || !end || !Number.isSafeInteger(start.startMs) || !Number.isSafeInteger(end.endMs) ||
        start.startMs < 0 || end.endMs < start.startMs || typeof content !== 'string' || !content.trim()) {
      throw new Error('Invalid instruction word range');
    }
    return { id: 'step_' + String(index + 1).padStart(3, '0'), type: 'instruction',
      timestampMs: start.startMs, endTimestampMs: end.endMs, content, startWordId, endWordId };
  });
  for (const cue of cues) {
    if (!Number.isSafeInteger(cue.timestampMs) || cue.timestampMs < 0 || !cue.id || !cue.imageKey) {
      throw new Error('Invalid visual cue');
    }
    events.push({ id: cue.id, type: 'image', timestampMs: cue.timestampMs, imageKey: cue.imageKey });
  }
  return events.sort((a, b) => a.timestampMs - b.timestampMs ||
    (a.type === b.type ? 0 : a.type === 'instruction' ? -1 : 1) || a.id.localeCompare(b.id));
}
