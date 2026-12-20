import React, { useEffect } from 'react';
import { Authenticator } from '@aws-amplify/ui-react';
import { ArrowLeft } from 'lucide-react';

function Authenticated({ onAuthenticated }) {
  useEffect(() => { onAuthenticated(); }, [onAuthenticated]);
  return <p role="status">Opening your journal…</p>;
}

export default function AuthPage({ mode, configured, onAuthenticated }) {
  return <section className="auth-layout page-width">
    <div className="auth-panel">
      <a className="back-link" href="#/"><ArrowLeft size={16} /> Back to home</a>
      <div className="eyebrow">YOUR FAMILY JOURNAL</div>
      <h1>{mode === 'sign-up' ? 'Begin your journal' : 'Welcome back'}</h1>
      <p className="muted">Sign in to open your collection, or create an account to start recording.</p>
      {configured ? <Authenticator key={mode} initialState={mode === 'sign-up' ? 'signUp' : 'signIn'}
        loginMechanisms={['email']} signUpAttributes={['email']}>
        {() => <Authenticated onAuthenticated={onAuthenticated} />}
      </Authenticator> : <p role="alert">Cognito settings are missing. Configure the user pool and client ID to sign in.</p>}
    </div>
    <aside className="auth-photo" aria-label="Cookbook cover photograph">
      <img src="/images/winter-halwa.jpg" alt="" />
      <div><span className="handwritten">From the family table</span><p>A place for the recipes you love.</p></div>
    </aside>
  </section>;
}
