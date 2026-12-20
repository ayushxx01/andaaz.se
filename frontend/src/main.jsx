import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { getCurrentUser, signOut } from 'aws-amplify/auth';
import { Hub } from 'aws-amplify/utils';
import { ArrowRight, LogOut } from 'lucide-react';
import '@aws-amplify/ui-react/styles.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/caveat/latin-600.css';
import './styles.css';
import { authConfigured } from './auth.js';
import { Brand, Loading, Notice, Sprig } from './components.jsx';
import Landing from './Landing.jsx';
import AuthPage from './AuthPage.jsx';
import Collection from './Collection.jsx';
import Recording from './Recording.jsx';
import RecipeDetails from './RecipeDetails.jsx';

function navigate(path) { location.hash = path; }

function Header({ authenticated, onSignOut, landing }) {
  return <header className="site-header">
    <div className="header-inner page-width">
      <Brand />
      <nav className="site-nav" aria-label="Main navigation">
        {authenticated ? <a href="#/collection">Your collection</a> : landing &&
          <button className="nav-link" onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}>How it works</button>}
      </nav>
      <div className="header-actions">{authenticated ?
        <button className="button outline small" onClick={onSignOut}><LogOut size={16} /> <span>Log out</span></button> : <>
        <a className="nav-link" href="#/sign-in">Log in</a>
        <a className="button primary small" href="#/sign-up">Sign up <ArrowRight size={16} /></a>
      </>}</div>
    </div>
  </header>;
}

function Footer() {
  return <footer className="site-footer"><div className="page-width footer-inner">
    <Brand /><span>A family recipe journal</span><Sprig />
  </div></footer>;
}

function App() {
  const [route, setRoute] = useState(location.hash || '#/');
  const [session, setSession] = useState(authConfigured ? 'loading' : 'signed-out');
  useEffect(() => {
    const change = () => { setRoute(location.hash || '#/'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    if (!authConfigured) return;
    let active = true;
    const cancel = Hub.listen('auth', ({ payload }) => {
      if (payload.event === 'signedIn') setSession('signed-in');
      if (['signedOut', 'tokenRefresh_failure'].includes(payload.event)) setSession('signed-out');
    });
    getCurrentUser().then(() => {
      if (active) setSession(current => current === 'loading' ? 'signed-in' : current);
    }).catch(() => {
      if (active) setSession(current => current === 'loading' ? 'signed-out' : current);
    });
    return () => { active = false; cancel(); };
  }, []);

  const authenticated = useCallback(() => setSession('signed-in'), []);

  const signedIn = useCallback(() => {
    setSession('signed-in');
    const next = sessionStorage.getItem('andaaz-return');
    sessionStorage.removeItem('andaaz-return');
    navigate(next && /^#\/(collection|record|recipes\/[A-Za-z0-9_-]+|processing\/[A-Za-z0-9_-]+)$/.test(next) ? next : '#/collection');
  }, []);
  async function logout() {
    try { await signOut(); } finally { setSession('signed-out'); navigate('#/'); }
  }

  const landing = route === '#/' || route === '#';
  const authRoute = route === '#/sign-in' || route === '#/sign-up';
  const id = /^#\/(?:recipes|processing)\/([A-Za-z0-9_-]+)$/.exec(route)?.[1];
  const protectedRoute = route === '#/collection' || route === '#/record' || Boolean(id);
  useEffect(() => {
    if (protectedRoute && session === 'signed-out') {
      sessionStorage.setItem('andaaz-return', route);
      navigate('#/sign-in');
    }
    if (authRoute && session === 'signed-in') signedIn();
  }, [route, session, protectedRoute, authRoute, signedIn]);

  let content;
  if (landing) content = <Landing authenticated={session === 'signed-in'} />;
  else if (authRoute) content = <AuthPage mode={route === '#/sign-up' ? 'sign-up' : 'sign-in'} configured={authConfigured} onAuthenticated={authenticated} />;
  else if (protectedRoute && session === 'loading') content = <Loading />;
  else if (protectedRoute && session !== 'signed-in') content = <Loading>Opening sign in…</Loading>;
  else if (route === '#/collection') content = <Collection />;
  else if (route === '#/record') content = <Recording onDone={id => navigate('#/processing/' + id)} />;
  else if (id) content = <RecipeDetails key={id} id={id} processing={route.startsWith('#/processing/')} />;
  else content = <section className="page-width inner-page"><Notice>Page not found.</Notice><a className="button outline" href="#/">Back to home <ArrowRight size={16} /></a></section>;

  return <div className="app-shell">
    <Header authenticated={session === 'signed-in'} onSignOut={logout} landing={landing} />
    <main>{content}</main>
    <Footer />
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
