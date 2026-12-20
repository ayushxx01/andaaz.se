import { getRecipe, updateRecipe, activeRecipes, jobName, timelineFields } from './recipe-service.js';
import { ensureTranscription, normalizeTranscript } from './transcribe-service.js';
import { readJson, writeJson } from './media-service.js';
import { extractInstructions } from './bedrock-service.js';
import { buildTimeline } from './timeline-service.js';
import { recipeObjectKeys } from '../utils/storage-keys.js';
import { finishDeletion } from './deletion-service.js';

const leaseMs = 30 * 60 * 1000;
let running = false;

export async function processRecipe(userId, recipeId) {
  let item = await getRecipe(userId, recipeId);
  if (!['TRANSCRIBING', 'EXTRACTING'].includes(item.processingStatus) || item.leaseUntil > Date.now()) return;
  try {
    item = await updateRecipe(item, { leaseUntil: Date.now() + leaseMs });
  } catch (error) {
    if (error.status === 409) return;
    throw error;
  }
  const stage = item.processingStatus;
  try {
    if (stage === 'TRANSCRIBING') {
      const keys = recipeObjectKeys(item.userId, item.recipeId);
      const job = await ensureTranscription(item.transcriptionJobId, item.audioKey, keys.rawTranscript, item.audioFormat);
      if (job.TranscriptionJobStatus === 'FAILED') {
        const error = new Error('Transcription failed');
        error.name = 'TranscriptionFailed';
        throw error;
      }
      if (job.TranscriptionJobStatus !== 'COMPLETED') {
        await updateRecipe(item, { leaseUntil: 0 });
        return;
      }
      const normalized = normalizeTranscript(await readJson(keys.rawTranscript));
      if (!normalized.words.length) throw new Error('No spoken words were transcribed');
      await writeJson(keys.normalizedTranscript, normalized);
      await updateRecipe(item, { processingStatus: 'EXTRACTING', leaseUntil: 0 });
      return;
    }
    if (item.inferenceStarted) {
      const error = new Error('Previous inference outcome is unknown; manual retry required');
      error.name = 'AmbiguousInference';
      throw error;
    }
    const transcript = await readJson(item.transcriptKey);
    item = await updateRecipe(item, { inferenceStarted: true });
    const extracted = await extractInstructions(transcript.words);
    const timeline = buildTimeline(transcript.words, extracted.instructions, item.cues);
    const fields = await timelineFields(item, timeline);
    await updateRecipe(item, {
      ...fields, title: item.title || extracted.title, processingStatus: 'REVIEW', leaseUntil: 0,
    });
  } catch (error) {
    if (error.status === 409) return;
    console.error('Recipe processing failed:', stage, error.name);
    await updateRecipe(item, {
      processingStatus: 'FAILED', failedStage: stage, leaseUntil: 0,
      transcriptionFailed: error.name === 'TranscriptionFailed',
      failureReason: error.name === 'AmbiguousInference' ? 'Previous inference outcome unknown; retry manually' :
        error.name === 'TranscriptionFailed' ? 'Transcription job failed' :
        stage === 'TRANSCRIBING' ? 'Transcription processing failed' : 'Instruction extraction failed',
    });
  }
}

export async function tickWorker(processingEnabled = true) {
  if (running) return;
  running = true;
  try {
    const statuses = processingEnabled ? ['TRANSCRIBING', 'EXTRACTING', 'DELETING'] : ['DELETING'];
    for (const key of await activeRecipes(statuses)) {
      try {
        const item = await getRecipe(key.userId, key.recipeId, { worker: true });
        if (item.processingStatus === 'DELETING') await finishDeletion(item);
        else if (processingEnabled) await processRecipe(key.userId, key.recipeId);
      } catch (error) {
        console.error('Recipe worker item failed:', error.name);
      }
    }
  } finally {
    running = false;
  }
}

export function startWorker(processingEnabled = true) {
  const tick = () => tickWorker(processingEnabled).catch(error => console.error('Recipe worker discovery failed:', error.name));
  void tick();
  const timer = setInterval(tick, 15000);
  timer.unref();
  return () => clearInterval(timer);
}

export async function retryRecipe(item) {
  const changes = { processingStatus: item.failedStage, leaseUntil: 0, failureReason: null, inferenceStarted: false };
  if (item.failedStage === 'TRANSCRIBING' && item.transcriptionFailed) {
    const attempt = (item.transcriptionAttempt || 0) + 1;
    changes.transcriptionAttempt = attempt;
    changes.transcriptionJobId = jobName(item, attempt);
  }
  return updateRecipe(item, changes);
}
