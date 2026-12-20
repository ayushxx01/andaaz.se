import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from './api.js';
import { Modal, Notice } from './components.jsx';

export const deletionMessage = 'Recipe deleted from your collection. Storage cleanup will finish in the background.';

export function returnToCollection() {
  sessionStorage.setItem('andaaz-collection-notice', deletionMessage);
  location.hash = '/collection';
}

export function DeleteRecipeDialog({ recipe, onClose, onScheduled }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function destroy() {
    setBusy(true);
    setError('');
    try {
      await api('/recipes/' + recipe.recipeId, { method: 'DELETE' });
      onScheduled();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <Modal title="Delete this recipe?" busy={busy} onClose={onClose}>
    <p className="muted">“{recipe.title || 'Untitled recipe'}” and its stored media will be permanently deleted.</p>
    {error && <Notice>{error}</Notice>}
    <div className="action-row dialog-actions">
      <button className="button outline" disabled={busy} onClick={onClose}>Cancel</button>
      <button className="button primary" disabled={busy} onClick={destroy}><Trash2 size={16} /> {busy ? 'Deleting…' : 'Delete recipe'}</button>
    </div>
  </Modal>;
}
