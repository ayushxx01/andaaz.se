import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, Clock, FileAudio, Image as ImageIcon, ImagePlus, Pencil, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { api, post } from './api.js';
import { Loading, Notice, PhotoDialog, Sprig } from './components.jsx';
import { formatDate, formatTime, statusLabels } from './format.js';
import CoverEditor from './CoverEditor.jsx';
import { DeleteRecipeDialog, returnToCollection } from './RecipeActions.jsx';

const stages = [
  { key: 'UPLOADING', label: 'Media upload', text: 'Keep the original recording and photographs safe.' },
  { key: 'TRANSCRIBING', label: 'Transcription', text: 'Turn spoken words into a timestamped transcript.' },
  { key: 'EXTRACTING', label: 'Recipe timeline', text: 'Organize the cooking instructions and visual cues.' },
  { key: 'REVIEW', label: 'Ready for review', text: 'Review the steps and save your recipe.' },
];

const inlineWordReferences = /\[\s*\d+(?:\s*,\s*\d+)*\s*\]/g;

function instructionText(content) {
  return content.replace(inlineWordReferences, '').replace(/[ \t]{2,}/g, ' ').trim();
}

function preserveInlineReferences(original, edited) {
  if (instructionText(original) === edited) return original;
  const references = original.match(inlineWordReferences) || [];
  return [edited, ...references].join(' ');
}

function Processing({ recipe, onRetry, busy }) {
  const current = recipe.processingStatus === 'FAILED' ? recipe.failedStage : recipe.processingStatus;
  const index = stages.findIndex(stage => stage.key === current);
  const failed = recipe.processingStatus === 'FAILED';
  const unfinished = ['RECORDING', 'UPLOADING'].includes(recipe.processingStatus);
  return <section className="page-width inner-page processing-page">
    <a className="back-link" href="#/collection"><ArrowLeft size={16} /> Your collection</a>
    <div className="eyebrow">IN THE MAKING</div>
    <h1>{unfinished ? 'Entry not submitted' : failed ? 'Processing paused' : 'Preparing your recipe'}</h1>
    <p className="muted">{recipe.title || 'Untitled recipe'} · {statusLabels[recipe.processingStatus]}</p>
    <div className="processing-card">
      <div className="processing-symbol"><Sparkles size={24} /></div>
      <ol className="stage-list">{stages.map((stage, i) => {
        const done = i < index;
        const active = i === index;
        return <li className={done ? 'complete' : active ? 'current' : ''} key={stage.key}>
          <span className="stage-dot">{done ? <Check size={16} /> : i + 1}</span>
          <div><strong>{stage.label}</strong><p>{stage.text}</p></div>
          {active && <span className="stage-status">{failed ? 'Paused' : 'In progress'}</span>}
        </li>;
      })}</ol>
      {unfinished && <Notice>This entry has not been submitted for processing. Return to your collection to start a new recording.</Notice>}
      {failed && <Notice>{recipe.failureReason || 'Processing could not finish.'}</Notice>}
      {failed && <button className="button primary" disabled={busy} onClick={onRetry}><RotateCcw size={17} /> Retry processing</button>}
      {!failed && !unfinished && <p className="muted processing-note">This page updates as your recipe progresses.</p>}
    </div>
  </section>;
}

function RecipeBookPage({ recipe, onSave, onChanged, busy, error, setError }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [photo, setPhoto] = useState(null);
  const [coverEditor, setCoverEditor] = useState(false);
  const [deleteDialog, setDeleteDialog] = useState(false);
  const audio = useRef(null);
  const steps = recipe.timeline.filter(event => event.type === 'instruction');

  function beginEdit() {
    setDraft(Object.fromEntries(steps.map(step => [step.id, instructionText(step.content)])));
    setEditing(true);
    setError('');
  }
  async function save() {
    const restored = Object.fromEntries(steps.map(step =>
      [step.id, preserveInlineReferences(step.content, draft[step.id] ?? '')]));
    const ok = await onSave(restored);
    if (ok) setEditing(false);
  }
  function seek(ms) {
    if (!audio.current) return;
    audio.current.currentTime = ms / 1000;
    void audio.current.play().catch(() => setError('Audio could not be played. Use the player to try again.'));
  }
  return <section className="page-width inner-page recipe-page">
    <a className="back-link" href="#/collection"><ArrowLeft size={16} /> Your collection</a>
    <div className="page-heading">
      <div><div className="eyebrow">FAMILY RECIPE</div><h1>{recipe.title || 'Untitled recipe'}</h1>
        <p className="muted">{[recipe.recordedBy && 'Recorded by ' + recipe.recordedBy, formatDate(recipe.createdAt), formatTime(recipe.durationMs)].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="recipe-heading-actions"><span className="status-pill">{statusLabels[recipe.processingStatus]}</span>
        <button className="button outline small" onClick={() => setCoverEditor(true)}><ImagePlus size={16} /> Change cover</button>
        <button className="button outline small" onClick={() => setDeleteDialog(true)}><Trash2 size={16} /> Delete recipe</button>
      </div>
    </div>
    {recipe.coverUrl ? <button className="recipe-cover-photo" onClick={() => setPhoto({ url: recipe.coverUrl, label: 'Recipe cover' })}>
      <img src={recipe.coverUrl} alt="Recipe cover" /><span><ImageIcon size={15} /> View cover</span>
    </button> : <div className="recipe-cover-fallback" aria-hidden="true"><Sprig /><BookOpen size={35} strokeWidth={1.2} /><Sprig /></div>}
    {error && <Notice>{error}</Notice>}
    <div className="recipe-layout">
      <div className="timeline-panel">
        <div className="panel-heading"><div><div className="eyebrow">COOKING NOTES</div><h2>Recipe timeline</h2></div>
          {!editing && <button className="button outline small" onClick={beginEdit}><Pencil size={15} /> Edit</button>}
        </div>
        {editing && <p className="muted">Edit instruction text below. Original timestamps and media stay the same.</p>}
        <ol className="timeline-list">{recipe.timeline.map(event => {
          const cue = event.type === 'image' && recipe.cues.find(c => c.imageKey === event.imageKey);
          return <li key={event.id} className="timeline-event">
            <button className="time-chip" onClick={() => seek(event.timestampMs)} disabled={!recipe.audioUrl}
              aria-label={'Play audio at ' + formatTime(event.timestampMs)}><Clock size={13} /> {formatTime(event.timestampMs)}</button>
            {event.type === 'image' ? cue?.url && <button className="timeline-photo" onClick={() => setPhoto({ url: cue.url, label: 'Cooking cue · ' + formatTime(event.timestampMs) })}>
              <img src={cue.url} alt="Captured cooking cue" /><span><ImageIcon size={15} /> View photograph</span>
            </button> : editing ? <textarea value={draft[event.id] ?? ''} maxLength={2000}
              onChange={e => setDraft(current => ({ ...current, [event.id]: e.target.value }))} /> : <p>{instructionText(event.content)}</p>}
          </li>;
        })}</ol>
        {editing && <div className="action-row"><button className="button primary" disabled={busy || Object.values(draft).some(v => !v.trim())} onClick={save}>
          <Check size={16} /> {busy ? 'Saving…' : 'Save changes'}</button>
          <button className="button outline" disabled={busy} onClick={() => setEditing(false)}>Cancel</button></div>}
      </div>
      <aside className="recipe-aside">
        <div className="paper-panel audio-panel"><div className="eyebrow">ORIGINAL RECORDING</div><h2><FileAudio size={20} /> Listen back</h2>
          {recipe.audioUrl ? <audio ref={audio} controls preload="metadata" src={recipe.audioUrl} /> : <p className="muted">Audio unavailable.</p>}
          <p className="muted">Select a time in the timeline to listen from that moment.</p>
        </div>
        <details className="paper-panel transcript-panel"><summary>Original transcript <ArrowRight size={16} /></summary>
          <p>{recipe.transcript?.fullTranscript || 'No transcript available.'}</p>
        </details>
      </aside>
    </div>
    {photo && <PhotoDialog photo={photo} onClose={() => setPhoto(null)} />}
    {coverEditor && <CoverEditor recipe={recipe} onClose={() => setCoverEditor(false)} onChanged={onChanged} />}
    {deleteDialog && <DeleteRecipeDialog recipe={recipe} onClose={() => setDeleteDialog(false)} onScheduled={returnToCollection} />}
  </section>;
}

export default function RecipeDetails({ id, processing = false }) {
  const [recipe, setRecipe] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const result = await api('/recipes/' + id); setRecipe(result); setError(''); return result; }
    catch (err) { setError(err.message); return null; }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!recipe || error) return;
    if (recipe.processingStatus === 'DELETING') {
      location.hash = '/collection';
      return;
    }
    if (processing && ['REVIEW', 'READY'].includes(recipe.processingStatus)) {
      location.hash = '/recipes/' + id;
      return;
    }
    if (['TRANSCRIBING', 'EXTRACTING'].includes(recipe.processingStatus)) {
      const timer = setTimeout(load, 5000);
      return () => clearTimeout(timer);
    }
  }, [recipe, error, processing, id, load]);

  async function retry() {
    setBusy(true);
    try { await post('/recipes/' + id + '/retry'); await load(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function save(draft) {
    setBusy(true);
    try {
      await api('/recipes/' + id + '/timeline', { method: 'PUT', body: JSON.stringify({
        version: recipe.version, instructions: Object.entries(draft).map(([id, content]) => ({ id, content })),
      }) });
      return Boolean(await load());
    } catch (err) { setError(err.message); return false; }
    finally { setBusy(false); }
  }

  if (!recipe) return <section className="page-width inner-page">{error ? <Notice onRetry={load}>{error}</Notice> : <Loading>Opening recipe…</Loading>}</section>;
  if (recipe.processingStatus === 'DELETING') return <Loading>Opening collection…</Loading>;
  if (processing || !['REVIEW', 'READY'].includes(recipe.processingStatus)) return <>
    {error && <div className="page-width"><Notice onRetry={load}>{error}</Notice></div>}
    <Processing recipe={recipe} onRetry={retry} busy={busy} />
  </>;
  return <RecipeBookPage recipe={recipe} onSave={save} onChanged={load} busy={busy} error={error} setError={setError} />;
}
