import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, BookOpenText, ImagePlus, MoreHorizontal, Plus, NotebookPen, Trash2 } from 'lucide-react';
import { api } from './api.js';
import { Loading, Notice, Sprig } from './components.jsx';
import { formatDate, recipeRoute, statusLabels } from './format.js';
import { CollectionCoverEditor } from './CoverEditor.jsx';
import { DeleteRecipeDialog, deletionMessage } from './RecipeActions.jsx';

const processing = status => ['TRANSCRIBING', 'EXTRACTING'].includes(status);

export default function Collection() {
  const [recipes, setRecipes] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [coverId, setCoverId] = useState(null);
  const [message, setMessage] = useState('');
  const removed = useRef(new Set());
  const load = useCallback(() => {
    setError('');
    return api('/recipes').then(items => setRecipes(items.filter(item =>
      item.processingStatus !== 'DELETING' && !removed.current.has(item.recipeId))))
      .catch(err => setError(err?.message || 'Could not load your recipes. Please try again.'));
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const notice = sessionStorage.getItem('andaaz-collection-notice');
    if (notice) { sessionStorage.removeItem('andaaz-collection-notice'); setMessage(notice); }
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  function deleted() {
    removed.current.add(selected.recipeId);
    setRecipes(items => items?.filter(item => item.recipeId !== selected.recipeId));
    setSelected(null);
    setMessage(deletionMessage);
    location.hash = '/collection';
    load();
  }

  return <section className="page-width inner-page collection-page">
    <div className="page-heading">
      <div><div className="eyebrow">YOUR FAMILY JOURNAL</div><h1>Recipe collection</h1>
        <p className="muted">The recipes you’ve captured, kept together in one place.</p></div>
      {recipes?.length > 0 && <a className="button primary" href="#/record"><Plus size={19} /> Record a recipe</a>}
    </div>
    {message && <p className="collection-message" role="status">{message}</p>}
    {error ? <Notice onRetry={load}>{error}</Notice> : recipes === null ? <Loading /> : recipes.length === 0 ?
      <div className="empty-book"><span className="empty-icon"><BookOpenText size={34} strokeWidth={1.4} /></span>
        <h2>Your first page awaits</h2><p>Record a recipe to begin your family collection.</p>
        <a className="button primary" href="#/record"><NotebookPen size={18} /> Record a recipe</a>
      </div> :
      <div className="collection-grid">{recipes.map((recipe, index) =>
        <article className={'recipe-cover cover-tone-' + index % 3} key={recipe.recipeId}>
          <a className="cover-link" href={recipeRoute(recipe)}>
            <div className={'cover-art' + (recipe.coverUrl ? ' has-cover' : '')}>
              {recipe.coverUrl ? <img src={recipe.coverUrl} alt="" /> : <><Sprig className="cover-sprig" /><BookOpen size={45} strokeWidth={1} /></>}
            </div>
            <div className="cover-content">
              <span className="eyebrow">RECIPE {String(index + 1).padStart(2, '0')}</span>
              <h2>{recipe.title || 'Untitled recipe'}</h2>
              <div className="cover-meta"><span>{statusLabels[recipe.processingStatus] || recipe.processingStatus}</span><span>{formatDate(recipe.createdAt)}</span></div>
            </div>
            <span className="cover-arrow"><ArrowRight size={18} /></span>
          </a>
          <details className="card-menu">
            <summary aria-label={'Actions for ' + (recipe.title || 'untitled recipe')}><MoreHorizontal size={20} /></summary>
            <div className="card-menu-items">
              <button disabled={!['REVIEW', 'READY'].includes(recipe.processingStatus)} onClick={event => {
                event.currentTarget.closest('details').open = false;
                setCoverId(recipe.recipeId);
              }}><ImagePlus size={15} /> Change cover</button>
              <button disabled={processing(recipe.processingStatus)} onClick={event => {
                event.currentTarget.closest('details').open = false;
                setSelected(recipe);
              }}><Trash2 size={15} /> Delete recipe</button>
              {processing(recipe.processingStatus) && <span>Available after processing</span>}
            </div>
          </details>
        </article>)}</div>}
    {selected && <DeleteRecipeDialog recipe={selected} onClose={() => setSelected(null)} onScheduled={deleted} />}
    {coverId && <CollectionCoverEditor key={coverId} id={coverId} onClose={() => setCoverId(null)} onChanged={load} />}
  </section>;
}
