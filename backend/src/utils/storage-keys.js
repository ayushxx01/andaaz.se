// IDs must be single path segments.
function segment(value, name) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new TypeError('Invalid ' + name);
  }
  return value;
}

export function userPartitionKey(userId) {
  return { userId: segment(userId, 'userId') };
}

export function recipeKey(userId, recipeId) {
  return { ...userPartitionKey(userId), recipeId: segment(recipeId, 'recipeId') };
}

export function recipeObjectKeys(userId, recipeId) {
  const key = recipeKey(userId, recipeId);
  const prefix = 'users/' + key.userId + '/' + key.recipeId;
  return {
    prefix: prefix + '/',
    cover: (id, extension) => {
      if (!['jpg', 'png', 'webp'].includes(extension)) throw new TypeError('Invalid cover format');
      return prefix + '/covers/' + segment(id, 'coverId') + '.' + extension;
    },
    audio: extension => {
      if (!['webm', 'ogg', 'mp4', 'wav'].includes(extension)) throw new TypeError('Invalid audio extension');
      return prefix + '/audio.' + extension;
    },
    cue: cueId => prefix + '/cues/' + segment(cueId, 'cueId') + '.jpg',
    rawTranscript: prefix + '/transcript.raw.json',
    normalizedTranscript: prefix + '/transcript.normalized.json',
    timeline: id => prefix + '/timelines/' + segment(id, 'timelineId') + '.json',
  };
}
