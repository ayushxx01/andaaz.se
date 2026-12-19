import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { createRecipe, getRecipe, listRecipes, updateRecipe, jobName, loadTimeline, timelineFields } from '../services/recipe-service.js';
import { audioFormat, uploadUrl, downloadUrl, verifyObject, readJson } from '../services/media-service.js';
import { retryRecipe } from '../services/processing-service.js';
import { recipeObjectKeys } from '../utils/storage-keys.js';
import { requireCondition } from '../utils/errors.js';

const createSchema = z.object({
  title: z.string().trim().max(200).default(''),
  recordedBy: z.string().trim().max(200).default(''),
}).strict();
const uploadSchema = z.object({
  durationMs: z.number().int().positive().max(7200000),
  audio: z.object({ type: z.string(), size: z.number().int().positive().max(100 * 1024 * 1024) }).strict(),
  cues: z.array(z.object({
    timestampMs: z.number().int().nonnegative(),
    size: z.number().int().positive().max(5 * 1024 * 1024),
  }).strict()).max(100),
}).strict();
const saveSchema = z.object({
  version: z.number().int().nonnegative(),
  instructions: z.array(z.object({ id: z.string(), content: z.string().trim().min(1).max(2000) }).strict()).max(500),
}).strict();

export async function create(req, res) {
  const { title, recordedBy } = createSchema.parse(req.body);
  res.status(201).json(await createRecipe(req.userId, title, recordedBy));
}

export async function list(req, res) {
  const recipes = await listRecipes(req.userId);
  res.json(recipes.map(({ recipeId, title, processingStatus, createdAt, updatedAt }) =>
    ({ recipeId, title, processingStatus, createdAt, updatedAt })));
}

function planFor(item) {
  return {
    audio: { key: item.audioKey, type: item.audioType, url: null },
    cues: item.cues.map(cue => ({ ...cue, url: null })),
  };
}

async function signedPlan(item) {
  const plan = planFor(item);
  plan.audio.url = await uploadUrl(item.audioKey, item.audioType, item.audioSize);
  for (const cue of plan.cues) cue.url = await uploadUrl(cue.imageKey, 'image/jpeg', cue.size);
  return plan;
}

export async function prepareUpload(req, res) {
  let item = await getRecipe(req.userId, req.params.id);
  const input = uploadSchema.parse(req.body);
  const format = audioFormat(input.audio.type);
  requireCondition(Boolean(format), 400, 'Unsupported audio type');
  requireCondition(input.cues.every(c => c.timestampMs <= input.durationMs), 400, 'Cue timestamp exceeds duration');
  const type = input.audio.type.split(';')[0].trim().toLowerCase();
  if (item.processingStatus === 'UPLOADING') {
    requireCondition(item.audioType === type && item.audioSize === input.audio.size && item.durationMs === input.durationMs &&
      item.cues.length === input.cues.length && item.cues.every((c, i) =>
        c.size === input.cues[i].size && c.timestampMs === input.cues[i].timestampMs), 409, 'Upload manifest already exists');
  } else {
    requireCondition(item.processingStatus === 'RECORDING', 409, 'Recipe is not recording');
    const keys = recipeObjectKeys(req.userId, item.recipeId);
    const cues = input.cues.map(cue => {
      const id = randomUUID();
      return { id, timestampMs: cue.timestampMs, size: cue.size, imageKey: keys.cue(id) };
    });
    item = await updateRecipe(item, {
      durationMs: input.durationMs, audioKey: keys.audio(format), audioType: type, audioSize: input.audio.size,
      audioFormat: format, transcriptKey: keys.normalizedTranscript, cues, processingStatus: 'UPLOADING',
    });
  }
  res.json(await signedPlan(item));
}

export async function submit(req, res) {
  let item = await getRecipe(req.userId, req.params.id);
  if (['TRANSCRIBING', 'EXTRACTING', 'REVIEW', 'READY'].includes(item.processingStatus)) return res.json(item);
  requireCondition(item.processingStatus === 'UPLOADING', 409, 'Recipe is not uploading');
  await verifyObject({ key: item.audioKey, size: item.audioSize, contentType: item.audioType, format: item.audioFormat });
  for (const cue of item.cues) {
    await verifyObject({ key: cue.imageKey, size: cue.size, contentType: 'image/jpeg', format: 'jpg' });
  }
  item = await updateRecipe(item, {
    processingStatus: 'TRANSCRIBING', transcriptionJobId: jobName(item), transcriptionAttempt: 0, leaseUntil: 0,
  });
  res.status(202).json(item);
}

export async function details(req, res) {
  const item = await getRecipe(req.userId, req.params.id);
  const available = ['TRANSCRIBING', 'EXTRACTING', 'REVIEW', 'READY', 'FAILED'].includes(item.processingStatus);
  const timeline = await loadTimeline(item);
  const cues = available ? await Promise.all(item.cues.map(async cue =>
    ({ ...cue, url: await downloadUrl(cue.imageKey) }))) : [];
  const transcript = ['REVIEW', 'READY'].includes(item.processingStatus) ? await readJson(item.transcriptKey) : null;
  res.json({ ...item, timeline, cues, transcript, audioUrl: available && item.audioKey ? await downloadUrl(item.audioKey) : null });
}

export async function save(req, res) {
  const item = await getRecipe(req.userId, req.params.id);
  const input = saveSchema.parse(req.body);
  requireCondition(['REVIEW', 'READY'].includes(item.processingStatus), 409, 'Recipe is not ready for review');
  requireCondition(item.version === input.version, 409, 'Recipe changed; reload and retry');
  const timeline = await loadTimeline(item);
  const edits = new Map(input.instructions.map(i => [i.id, i.content]));
  const steps = timeline.filter(event => event.type === 'instruction');
  requireCondition(edits.size === input.instructions.length && edits.size === steps.length &&
    steps.every(step => edits.has(step.id)), 400, 'Instruction IDs must match the original timeline');
  const edited = timeline.map(event => event.type === 'instruction' ? { ...event, content: edits.get(event.id) } : event);
  const fields = await timelineFields(item, edited);
  const updated = await updateRecipe(item, { ...fields, processingStatus: 'READY' });
  res.json({ ...updated, timeline: edited });
}

export async function retry(req, res) {
  const item = await getRecipe(req.userId, req.params.id);
  requireCondition(item.processingStatus === 'FAILED' && ['TRANSCRIBING', 'EXTRACTING'].includes(item.failedStage),
    409, 'Recipe cannot be retried');
  res.status(202).json(await retryRecipe(item));
}
