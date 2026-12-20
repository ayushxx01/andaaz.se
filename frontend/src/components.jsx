import React, { useEffect, useRef, useId } from 'react';
import { BookOpen, Leaf, X, AlertCircle, RotateCcw, LoaderCircle } from 'lucide-react';

export function Brand() {
  return <a className="brand" href="#/" aria-label="Andaaz Se home">
    <span className="brand-mark"><BookOpen size={25} strokeWidth={1.6} /><Leaf className="brand-leaf" size={12} /></span>
    <span>Andaaz Se</span>
  </a>;
}

export function Sprig({ className = '' }) {
  return <svg className={className} viewBox="0 0 120 48" fill="none" aria-hidden="true">
    <path d="M5 38C35 39 75 17 114 8M27 35c-9-1-13-7-16-13 10 0 18 5 22 11M43 29c-7-4-9-11-9-17 9 3 15 9 17 14M62 21c-4-5-5-12-3-18 8 5 12 10 13 15M81 15c-2-5-1-10 2-14 6 4 9 8 9 12M39 32c7 4 15 4 23 0-6-5-13-7-19-6M62 23c8 4 16 3 23-2-6-4-12-5-18-4M84 16c8 3 15 1 22-4-7-3-13-4-17-2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

export function Notice({ children, onRetry }) {
  return <div className="notice" role="alert">
    <AlertCircle size={19} aria-hidden="true" />
    <span>{children}</span>
    {onRetry && <button className="text-button" onClick={onRetry}><RotateCcw size={15} /> Retry</button>}
  </div>;
}

export function Loading({ children = 'Opening your journal…' }) {
  return <div className="loading-state" role="status"><LoaderCircle className="spin" size={23} /> {children}</div>;
}

export function PhotoDialog({ photo, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog className="photo-dialog" ref={ref} onClose={onClose} onClick={event => {
    if (event.target === event.currentTarget) ref.current.close();
  }}>
    <button className="dialog-close" aria-label="Close photograph" onClick={() => ref.current.close()}><X size={20} /></button>
    <img src={photo.url} alt={photo.label || 'Captured cooking cue'} />
    {photo.label && <p>{photo.label}</p>}
  </dialog>;
}

export function Modal({ title, onClose, busy = false, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog className="journal-dialog" ref={ref} aria-labelledby={titleId}
    onCancel={event => { if (busy) event.preventDefault(); }} onClose={onClose}>
    <div className="dialog-heading"><h2 id={titleId}>{title}</h2>
      <button className="icon-button" aria-label="Close dialog" disabled={busy} onClick={() => ref.current.close()}><X size={19} /></button>
    </div>
    {children}
  </dialog>;
}
