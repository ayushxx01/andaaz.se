import { randomUUID } from 'node:crypto';
import { recipeObjectKeys } from '../utils/storage-keys.js';
import { requireCondition } from '../utils/errors.js';
import { updateRecipe } from './recipe-service.js';
import { downloadUrl, uploadUrl, verifyObject } from './media-service.js';

const formats = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const uploadLifetimeMs = 16 * 60 * 1000;

function editable(item) {
  requireCondition(['REVIEW', 'READY'].includes(item.processingStatus), 409, 'Recipe is not ready for cover changes');
}

export function coverKeyFor(item) {
  if (!item.coverImageKey) return null;
  const keys = recipeObjectKeys(item.userId, item.recipeId);
  const cue = (item.cues || []).find(c => c.imageKey === item.coverImageKey && c.imageKey === keys.cue(c.id));
  if (cue) return cue.imageKey;
  const prefix = keys.prefix + 'covers/';
  const suffix = item.coverImageKey.startsWith(prefix) ? item.coverImageKey.slice(prefix.length) : '';
  return /^[A-Za-z0-9_-]+\.(jpg|png|webp)$/.test(suffix) ? item.coverImageKey : null;
}

export async function coverUrl(item) {
  const key = coverKeyFor(item);
  return key ? downloadUrl(key) : null;
}

export async function prepareCover(item, { type, size }) {
  editable(item);
  const format = Object.hasOwn(formats, type) && formats[type];
  requireCondition(format && Number.isSafeInteger(size) && size > 0 && size <= 5 * 1024 * 1024,
    400, 'Cover must be a JPEG, PNG or WebP image up to 5 MB');
  const id = randomUUID();
  const key = recipeObjectKeys(item.userId, item.recipeId).cover(id, format);
  const expiresAt = Date.now() + uploadLifetimeMs;
  await updateRecipe(item, {
    pendingCover: { id, key, type, size },
    uploadExpiresAt: Math.max(item.uploadExpiresAt || 0, expiresAt),
  });
  return { uploadId: id, url: await uploadUrl(key, type, size) };
}

export async function setCover(item, selection) {
  editable(item);
  const keys = recipeObjectKeys(item.userId, item.recipeId);
  let key;
  if (selection.cueId) {
    const cue = (item.cues || []).find(c => c.id === selection.cueId);
    requireCondition(cue && cue.imageKey === keys.cue(cue.id), 404, 'Photograph not found');
    key = cue.imageKey;
  } else {
    const pending = item.pendingCover;
    requireCondition(pending && pending.id === selection.uploadId, 404, 'Cover upload not found');
    const format = formats[pending.type];
    requireCondition(format && pending.key === keys.cover(pending.id, format), 400, 'Invalid cover upload');
    await verifyObject({ key: pending.key, size: pending.size, contentType: pending.type, format });
    key = pending.key;
  }
  return updateRecipe(item, { coverImageKey: key, pendingCover: null });
}

export async function removeCover(item) {
  editable(item);
  return updateRecipe(item, { coverImageKey: null, pendingCover: null });
}
