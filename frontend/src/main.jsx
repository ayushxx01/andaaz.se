import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Authenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import { authConfigured } from './auth.js';
import { api } from './api.js';
import Recording from './Recording.jsx';
import RecipeDetails from './RecipeDetails.jsx';

function Dashboard() {
  const [recipes, setRecipes] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { api('/recipes').then(setRecipes).catch(err => setError(err.message)); }, []);
  return <section><h2>Recipes</h2>
    <a href="#/record">Record a recipe</a>
    {error && <p role="alert">{error}</p>}
    <ul>{recipes.map(recipe => <li key={recipe.recipeId}>
      <a href={'#/recipes/' + recipe.recipeId}>{recipe.title || 'Untitled recipe'}</a> — {recipe.processingStatus}
    </li>)}</ul>
  </section>;
}

function App({ signOut }) {
  const [route, setRoute] = useState(location.hash);
  useEffect(() => {
    const onChange = () => setRoute(location.hash);
    addEventListener('hashchange', onChange);
    return () => removeEventListener('hashchange', onChange);
  }, []);
  const id = /^#\/recipes\/([A-Za-z0-9_-]+)$/.exec(route)?.[1];
  return <main>
    <h1>Andaaz Se</h1>
    <nav>
      <a href="#/">Dashboard</a>{' '}
      <button onClick={() => { location.hash = '/'; signOut(); }}>Log out</button>
    </nav>
    {route === '#/record' ? <Recording onDone={id => { location.hash = '/recipes/' + id; }} />
      : id ? <RecipeDetails key={id} id={id} /> : <Dashboard />}
  </main>;
}

createRoot(document.getElementById('root')).render(
  authConfigured
    ? <Authenticator loginMechanisms={['email']} signUpAttributes={['email']}>
      {({ user, signOut }) => <App user={user} signOut={signOut} />}
    </Authenticator>
    : <p role="alert">Configure the Cognito user pool and client ID to sign in.</p>,
);
