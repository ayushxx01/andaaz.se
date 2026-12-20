import { GetTranscriptionJobCommand } from '@aws-sdk/client-transcribe';
import { transcribeClient } from '../config/aws.js';
import { recipeObjectKeys } from '../utils/storage-keys.js';
import { requireCondition } from '../utils/errors.js';
import { updateRecipe, deleteRecipeItem } from './recipe-service.js';
import { deletePrefix } from './media-service.js';
import { uploadLifetimeMs } from './cover-service.js';

export async function beginDeletion(item) {
  if (item.processingStatus === 'DELETING') return item;
  requireCondition(['RECORDING', 'UPLOADING', 'REVIEW', 'READY', 'FAILED'].includes(item.processingStatus),
    409, 'Cannot delete a recipe while it is processing');
  if (item.processingStatus === 'FAILED' && item.failedStage === 'TRANSCRIBING' && item.transcriptionJobId) {
    let job;
    let missing = false;
    try {
      job = (await transcribeClient.send(new GetTranscriptionJobCommand({
        TranscriptionJobName: item.transcriptionJobId,
      }))).TranscriptionJob;
    } catch (error) {
      missing = error.name === 'NotFoundException' ||
        (error.name === 'BadRequestException' && /job (couldn't|could not) be found/i.test(error.message));
      if (!missing) throw error;
    }
    requireCondition(missing || ['COMPLETED', 'FAILED'].includes(job?.TranscriptionJobStatus),
      409, 'Transcription is still processing');
  }
  // Older recipes did not record upload URL expiry. Allow their last update
  // plus a full URL lifetime before removing objects.
  const legacyExpiry = item.audioKey && !item.uploadExpiresAt
    ? (Date.parse(item.updatedAt) || Date.now()) + uploadLifetimeMs : 0;
  return updateRecipe(item, {
    processingStatus: 'DELETING',
    deleteAfter: Math.max(Date.now(), item.uploadExpiresAt || 0, legacyExpiry),
  });
}

export async function finishDeletion(item) {
  requireCondition(item.processingStatus === 'DELETING', 409, 'Recipe is not marked for deletion');
  requireCondition(Number.isFinite(item.deleteAfter), 409, 'Invalid deletion schedule');
  if (Date.now() < item.deleteAfter) return false;
  await deletePrefix(recipeObjectKeys(item.userId, item.recipeId).prefix);
  await deleteRecipeItem(item);
  return true;
}
