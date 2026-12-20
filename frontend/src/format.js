export function formatTime(milliseconds = 0) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

export function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en', {
    day: 'numeric', month: 'short', year: 'numeric',
  }).format(date);
}

export const statusLabels = {
  RECORDING: 'Recording', UPLOADING: 'Uploading', TRANSCRIBING: 'Transcribing',
  EXTRACTING: 'Extracting instructions', REVIEW: 'Ready for review', READY: 'Saved',
  FAILED: 'Needs attention', DELETING: 'Deleting',
};

export function recipeRoute(recipe) {
  return '#/' + (['REVIEW', 'READY'].includes(recipe.processingStatus) ? 'recipes/' : 'processing/') + recipe.recipeId;
}
