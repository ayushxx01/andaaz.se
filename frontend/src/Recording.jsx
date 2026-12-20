import React, { useEffect, useRef, useState } from 'react';
import { post, upload } from './api.js';
import { ArrowLeft, Camera, Mic, RotateCcw, Square, Upload, Image as ImageIcon } from 'lucide-react';
import { Modal, Notice, PhotoDialog } from './components.jsx';
import { formatTime } from './format.js';

function recordingType() {
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/wav']
    .find(type => MediaRecorder.isTypeSupported(type));
}

export default function Recording({ onDone }) {
  const [phase, setPhase] = useState('idle');
  const [title, setTitle] = useState('');
  const [cook, setCook] = useState('');
  const [cues, setCues] = useState([]);
  const [error, setError] = useState('');
  const [camera, setCamera] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [photo, setPhoto] = useState(null);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const video = useRef(null);
  const recorder = useRef(null);
  const streams = useRef([]);
  const clock = useRef(0);
  const duration = useRef(0);
  const chunks = useRef([]);
  const audio = useRef(null);
  const photos = useRef([]);
  const urls = useRef([]);
  const recipe = useRef(null);
  const mounted = useRef(true);
  const generation = useRef(0);

  function stopTracks() {
    streams.current.forEach(stream => stream.getTracks().forEach(track => track.stop()));
    streams.current = [];
    if (video.current) video.current.srcObject = null;
  }

  function discardRecorder() {
    generation.current += 1;
    const media = recorder.current;
    recorder.current = null;
    if (media) {
      media.ondataavailable = null;
      media.onstop = null;
      media.onerror = null;
      if (media.state !== 'inactive') media.stop();
    }
    stopTracks();
  }

  useEffect(() => () => {
    mounted.current = false;
    discardRecorder();
    urls.current.forEach(url => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => {
      if (clock.current) setElapsed(Math.round(performance.now() - clock.current));
    }, 250);
    return () => clearInterval(timer);
  }, [phase]);

  async function start() {
    const current = ++generation.current;
    const active = () => mounted.current && generation.current === current;
    setError('');
    setPhase('starting');
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Recording is unavailable in this browser');
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active()) { mic.getTracks().forEach(track => track.stop()); return; }
      streams.current.push(mic);
      const mimeType = recordingType();
      const media = new MediaRecorder(mic, mimeType ? { mimeType } : undefined);
      if (!['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav'].includes(media.mimeType.split(';')[0].toLowerCase())) {
        throw new Error('No supported audio format is available');
      }
      recorder.current = media;
      chunks.current = [];
      media.ondataavailable = event => { if (active() && event.data.size) chunks.current.push(event.data); };
      media.onstop = () => {
        if (!active()) return;
        audio.current = new Blob(chunks.current, { type: media.mimeType });
        stopTracks();
        setCamera(false);
        setPhase('stopped');
      };
      media.onerror = () => {
        if (!active()) return;
        discardRecorder();
        setError('Audio recording failed'); setCamera(false); setPhase('idle');
      };
      clock.current = performance.now();
      media.start(1000);
      setPhase('recording');
      try {
        const cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!active() || media.state !== 'recording') { cam.getTracks().forEach(t => t.stop()); return; }
        streams.current.push(cam);
        video.current.srcObject = cam;
        setCamera(true);
      } catch {
        if (active()) setError('Camera unavailable. Audio is still recording.');
      }
    } catch (err) {
      if (!active()) return;
      stopTracks();
      setPhase('idle');
      setError(err.message);
    }
  }

  function capture() {
    const preview = video.current;
    if (!preview?.videoWidth || photos.current.length >= 100) return;
    const timestampMs = Math.round(performance.now() - clock.current);
    const current = generation.current;
    setCapturing(true);
    const canvas = document.createElement('canvas');
    canvas.width = preview.videoWidth;
    canvas.height = preview.videoHeight;
    canvas.getContext('2d').drawImage(preview, 0, 0);
    canvas.toBlob(blob => {
      if (!mounted.current || generation.current !== current) return;
      setCapturing(false);
      if (!blob) { setError('Photograph capture failed'); return; }
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      photos.current = [...photos.current, { blob, timestampMs, url }];
      setCues(photos.current);
    }, 'image/jpeg', 0.85);
  }

  function stop() {
    duration.current = Math.max(1, Math.round(performance.now() - clock.current));
    setElapsed(duration.current);
    recorder.current.stop();
  }

  function restart() {
    discardRecorder();
    urls.current.forEach(url => URL.revokeObjectURL(url));
    urls.current = [];
    photos.current = [];
    chunks.current = [];
    audio.current = null;
    clock.current = 0;
    duration.current = 0;
    setCues([]);
    setPhoto(null);
    setCamera(false);
    setCapturing(false);
    setElapsed(0);
    setConfirmRestart(false);
    void start();
  }

  async function submit() {
    setPhase('submitting');
    setError('');
    try {
      if (!recipe.current) recipe.current = await post('/recipes', { title, recordedBy: cook });
      const id = recipe.current.recipeId;
      const type = audio.current.type.split(';')[0].toLowerCase();
      const plan = await post('/recipes/' + id + '/uploads', {
        durationMs: duration.current, audio: { type, size: audio.current.size },
        cues: photos.current.map(p => ({ timestampMs: p.timestampMs, size: p.blob.size })),
      });
      await upload(plan.audio.url, audio.current, plan.audio.type);
      for (let i = 0; i < plan.cues.length; i++) {
        await upload(plan.cues[i].url, photos.current[i].blob, 'image/jpeg');
      }
      await post('/recipes/' + id + '/submit');
      onDone(id);
    } catch (err) {
      setError(err.message);
      setPhase('stopped');
    }
  }

  return <section className="page-width inner-page recording-page">
    <a className="back-link" href="#/collection"><ArrowLeft size={16} /> Your collection</a>
    <div className="page-heading"><div><div className="eyebrow">NEW JOURNAL ENTRY</div><h1>Record a recipe</h1>
      <p className="muted">Cook as you normally would. Capture the moments that matter.</p></div></div>
    <div className="recording-layout">
      <div className="recording-stage">
        <div className="camera-view">
          <video ref={video} autoPlay muted playsInline className={camera ? 'visible' : ''} />
          {!camera && <div className="camera-placeholder"><Camera size={35} strokeWidth={1.4} />
            <strong>Camera preview</strong><span>Camera opens when recording starts.</span></div>}
          {phase === 'recording' && <span className="record-indicator"><i /> Recording</span>}
        </div>
        <div className="record-controls">
          <div className="record-clock"><Mic size={19} /><span>{formatTime(elapsed)}</span></div>
          <div className="action-row">
            {phase === 'idle' && <button className="button primary" onClick={start}><Mic size={17} /> Start recording</button>}
            {phase === 'starting' && <button className="button primary" disabled>Starting…</button>}
            {phase === 'recording' && <>
              <button className="button outline" onClick={capture} disabled={!camera || capturing || cues.length >= 100}><Camera size={17} /> Capture photo</button>
              <button className="button outline" onClick={() => setConfirmRestart(true)}><RotateCcw size={17} /> Restart recording</button>
              <button className="button primary" onClick={stop} disabled={capturing}><Square size={15} /> Finish recording</button>
            </>}
            {['stopped', 'submitting'].includes(phase) && <button className="button primary" onClick={submit} disabled={phase === 'submitting'}>
              <Upload size={17} /> {phase === 'submitting' ? 'Uploading…' : 'Submit for processing'}</button>}
          </div>
        </div>
        {error && <Notice>{error}</Notice>}
      </div>
      <aside className="paper-panel recording-notes">
        <div className="eyebrow">ENTRY DETAILS</div><h2>Recipe notes</h2>
        <label>Recipe title <span>Optional</span><input value={title} onChange={e => setTitle(e.target.value)} disabled={phase !== 'idle'} placeholder="e.g. Gajar ka halwa" maxLength={200} /></label>
        <label>Cook’s name <span>Optional</span><input value={cook} onChange={e => setCook(e.target.value)} disabled={phase !== 'idle'} placeholder="Who is cooking?" maxLength={200} /></label>
        <div className="notes-divider" /><h3><ImageIcon size={17} /> Captured cues</h3>
        {cues.length ? <div className="cue-grid">{cues.map(cue => <button key={cue.url} className="cue-thumb" onClick={() => setPhoto({ url: cue.url, label: 'Cooking cue · ' + formatTime(cue.timestampMs) })}>
          <img src={cue.url} alt="Captured cooking cue" /><span>{formatTime(cue.timestampMs)}</span></button>)}</div>
          : <p className="muted">Photos taken during recording appear here.</p>}
      </aside>
    </div>
    {photo && <PhotoDialog photo={photo} onClose={() => setPhoto(null)} />}
    {confirmRestart && <Modal title="Restart recording?" onClose={() => setConfirmRestart(false)}>
      <p className="muted">Your current audio and captured photos will be discarded.</p>
      <div className="action-row dialog-actions">
        <button className="button outline" onClick={() => setConfirmRestart(false)}>Cancel</button>
        <button className="button primary" onClick={restart}><RotateCcw size={16} /> Restart recording</button>
      </div>
    </Modal>}
  </section>;
}
