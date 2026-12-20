import React, { useEffect, useState } from 'react';
import { ImagePlus, Check, Upload, X } from 'lucide-react';
import { api, post, upload } from './api.js';
import { Loading, Modal, Notice } from './components.jsx';
import { formatTime } from './format.js';

export default function CoverEditor({ recipe, onClose, onChanged }) {
  const [choice, setChoice] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function chooseFile(event) {
    const next = event.target.files?.[0] || null;
    setError('');
    if (next && (!['image/jpeg', 'image/png', 'image/webp'].includes(next.type) || next.size > 5 * 1024 * 1024 || !next.size)) {
      setFile(null); setChoice(''); setError('Choose a JPEG, PNG or WebP image up to 5 MB.'); return;
    }
    setFile(next);
    setChoice(next ? 'upload' : '');
  }

  async function save(remove = false) {
    setBusy(true); setError('');
    try {
      const path = '/recipes/' + recipe.recipeId + '/cover';
      if (remove) await api(path, { method: 'DELETE' });
      else {
        let selection = { cueId: choice };
        if (choice === 'upload') {
          const plan = await post(path + '/uploads', { type: file.type, size: file.size });
          await upload(plan.url, file, file.type);
          selection = { uploadId: plan.uploadId };
        }
        await api(path, { method: 'PUT', body: JSON.stringify(selection) });
      }
      await onChanged();
      onClose();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <Modal title="Recipe cover" busy={busy} onClose={onClose}>
    <p className="muted">Choose a captured photograph or upload a cover image.</p>
    {recipe.cues?.length > 0 && <div className="cover-choices">
      {recipe.cues.map(cue => <button key={cue.id} className={'cover-choice' + (choice === cue.id ? ' selected' : '')}
        aria-pressed={choice === cue.id} disabled={busy} onClick={() => { setChoice(cue.id); setError(''); }}>
        <img src={cue.url} alt="" /><span>{formatTime(cue.timestampMs)}</span>
      </button>)}
    </div>}
    <label className="cover-file"><ImagePlus size={18} /> Upload a new image
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={chooseFile} />
    </label>
    <p className="muted cover-file-note">{choice === 'upload' && file ? file.name : 'JPEG, PNG or WebP · up to 5 MB'}</p>
    {error && <Notice>{error}</Notice>}
    <div className="action-row dialog-actions">
      {recipe.coverUrl && <button className="button outline" disabled={busy} onClick={() => save(true)}><X size={15} /> Remove cover</button>}
      <button className="button primary" disabled={busy || !choice} onClick={() => save()}>
        {choice === 'upload' ? <Upload size={16} /> : <Check size={16} />} {busy ? 'Saving…' : 'Save cover'}
      </button>
    </div>
  </Modal>;
}

export function CollectionCoverEditor({ id, onClose, onChanged }) {
  const [recipe, setRecipe] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    api('/recipes/' + id).then(result => { if (active) setRecipe(result); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [id, attempt]);
  if (recipe) return <CoverEditor recipe={recipe} onClose={onClose} onChanged={onChanged} />;
  return <Modal title="Recipe cover" onClose={onClose}>
    {error ? <Notice onRetry={() => setAttempt(value => value + 1)}>{error}</Notice> : <Loading>Opening cover options…</Loading>}
  </Modal>;
}
