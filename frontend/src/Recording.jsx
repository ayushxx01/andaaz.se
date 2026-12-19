import React, { useEffect, useRef, useState } from 'react';
import { post, upload } from './api.js';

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

  function stopTracks() {
    streams.current.forEach(stream => stream.getTracks().forEach(track => track.stop()));
    streams.current = [];
  }

  useEffect(() => () => {
    mounted.current = false;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stopTracks();
    urls.current.forEach(url => URL.revokeObjectURL(url));
  }, []);

  async function start() {
    setError('');
    setPhase('starting');
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Recording is unavailable in this browser');
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) { mic.getTracks().forEach(track => track.stop()); return; }
      streams.current.push(mic);
      const mimeType = recordingType();
      const media = new MediaRecorder(mic, mimeType ? { mimeType } : undefined);
      if (!['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav'].includes(media.mimeType.split(';')[0].toLowerCase())) {
        throw new Error('No supported audio format is available');
      }
      recorder.current = media;
      chunks.current = [];
      media.ondataavailable = event => { if (event.data.size) chunks.current.push(event.data); };
      media.onstop = () => {
        audio.current = new Blob(chunks.current, { type: media.mimeType });
        stopTracks();
        setCamera(false);
        setPhase('stopped');
      };
      media.onerror = () => { setError('Audio recording failed'); stopTracks(); setPhase('idle'); };
      clock.current = performance.now();
      media.start(1000);
      setPhase('recording');
      try {
        const cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!mounted.current || media.state !== 'recording') { cam.getTracks().forEach(t => t.stop()); return; }
        streams.current.push(cam);
        video.current.srcObject = cam;
        setCamera(true);
      } catch {
        setError('Camera unavailable. Audio is still recording.');
      }
    } catch (err) {
      stopTracks();
      setPhase('idle');
      setError(err.message);
    }
  }

  function capture() {
    const preview = video.current;
    if (!preview?.videoWidth || photos.current.length >= 100) return;
    const timestampMs = Math.round(performance.now() - clock.current);
    setCapturing(true);
    const canvas = document.createElement('canvas');
    canvas.width = preview.videoWidth;
    canvas.height = preview.videoHeight;
    canvas.getContext('2d').drawImage(preview, 0, 0);
    canvas.toBlob(blob => {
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
    recorder.current.stop();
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

  return <section>
    <h2>Record a recipe</h2>
    <p><label>Title <input value={title} onChange={e => setTitle(e.target.value)} disabled={phase !== 'idle'} /></label></p>
    <p><label>Cook <input value={cook} onChange={e => setCook(e.target.value)} disabled={phase !== 'idle'} /></label></p>
    <video ref={video} autoPlay muted playsInline style={{ width: 320, display: camera ? 'block' : 'none' }} />
    <p>
      <button onClick={start} disabled={phase !== 'idle'}>Start recording</button>{' '}
      <button onClick={capture} disabled={phase !== 'recording' || !camera || capturing || cues.length >= 100}>Capture photograph</button>{' '}
      <button onClick={stop} disabled={phase !== 'recording' || capturing}>Stop recording</button>{' '}
      <button onClick={submit} disabled={phase !== 'stopped'}>Submit</button>
    </p>
    <p>Status: {phase}</p>
    {error && <p role="alert">{error}</p>}
    <div>{cues.map(cue => <figure key={cue.url} style={{ display: 'inline-block' }}>
      <img src={cue.url} alt="Captured cue" width="160" />
      <figcaption>{cue.timestampMs} ms</figcaption>
    </figure>)}</div>
  </section>;
}
