import React, { useEffect, useState } from 'react';
import { api, post } from './api.js';

export default function RecipeDetails({ id }) {
  const [recipe, setRecipe] = useState(null);
  const [edits, setEdits] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const result = await api('/recipes/' + id);
    setRecipe(result);
    setEdits(Object.fromEntries(result.timeline.filter(e => e.type === 'instruction').map(e => [e.id, e.content])));
    return result;
  }

  useEffect(() => {
    let active = true;
    let timer;
    async function poll() {
      try {
        const result = await api('/recipes/' + id);
        if (!active) return;
        setRecipe(result);
        setEdits(Object.fromEntries(result.timeline.filter(e => e.type === 'instruction').map(e => [e.id, e.content])));
        if (['TRANSCRIBING', 'EXTRACTING'].includes(result.processingStatus)) timer = setTimeout(poll, 5000);
      } catch (err) { if (active) setError(err.message); }
    }
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [id]);

  async function save() {
    setBusy(true);
    setError('');
    try {
      await api('/recipes/' + id + '/timeline', {
        method: 'PUT', body: JSON.stringify({ version: recipe.version,
          instructions: Object.entries(edits).map(([id, content]) => ({ id, content })) }),
      });
      await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function retry() {
    setBusy(true);
    try {
      await post('/recipes/' + id + '/retry');
      location.reload();
    } catch (err) { setError(err.message); setBusy(false); }
  }

  if (!recipe) return <p>{error || 'Loading recipe…'}</p>;
  const editable = ['REVIEW', 'READY'].includes(recipe.processingStatus);
  return <section>
    <h2>{recipe.title || 'Untitled recipe'}</h2>
    <p>Status: {recipe.processingStatus}</p>
    {error && <p role="alert">{error}</p>}
    {recipe.processingStatus === 'FAILED' && <p>{recipe.failureReason} <button disabled={busy} onClick={retry}>Retry processing</button></p>}
    {recipe.audioUrl && <audio controls src={recipe.audioUrl} />}
    <h3>Timeline</h3>
    <ol>{recipe.timeline.map(event => <li key={event.id}>
      <span>{event.timestampMs} ms </span>
      {event.type === 'image'
        ? <img width="180" alt="Visual cue" src={recipe.cues.find(c => c.imageKey === event.imageKey)?.url} />
        : <textarea value={edits[event.id] ?? ''} disabled={!editable}
          onChange={e => setEdits(current => ({ ...current, [event.id]: e.target.value }))} />}
    </li>)}</ol>
    {editable && <button disabled={busy} onClick={save}>Save instructions</button>}
    <h3>Original transcript</h3>
    <p>{recipe.transcript?.fullTranscript || 'Available after transcription.'}</p>
  </section>;
}
