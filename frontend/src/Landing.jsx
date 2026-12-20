import React from 'react';
import { ArrowRight, AudioLines, Camera, NotebookPen, MoveDownRight } from 'lucide-react';
import { Sprig } from './components.jsx';

const steps = [
  { icon: AudioLines, title: 'Tell the story', text: 'Record the familiar sounds and spoken steps as you cook.' },
  { icon: Camera, title: 'Capture the cues', text: 'Photograph the little details that tell you when it’s just right.' },
  { icon: NotebookPen, title: 'Keep the recipe', text: 'Review the timeline, add your touch, and save it to your journal.' },
];

export default function Landing({ authenticated }) {
  const start = authenticated ? '#/collection' : '#/sign-up';
  return <>
    <section className="hero page-width">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-line" /> A FAMILY RECIPE JOURNAL</div>
        <h1>Recipes worth<br /><em>remembering.</em></h1>
        <p className="hero-description">From a pinch of spice to a grandmother’s unwritten method, keep the recipes and stories that make your family’s kitchen its own.</p>
        <div className="hero-actions">
          <a className="button primary" href={start}>Start your journal <ArrowRight size={18} /></a>
          <button className="text-button" onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}>
            How it works <MoveDownRight size={17} />
          </button>
        </div>
        <div className="hero-note"><Sprig /> <span>Made for the family table</span></div>
      </div>
      <figure className="hero-figure">
        <div className="photo-frame"><img src="/images/winter-halwa.jpg" alt="Gajar ka halwa in a brass bowl with carrots and winter linen" /></div>
        <figcaption><span className="handwritten">Gajar ka halwa</span><span className="caption-rule" /><span>WINTER TABLE · 01</span></figcaption>
      </figure>
    </section>
    <section className="ritual" id="how-it-works">
      <div className="page-width">
        <div className="section-heading">
          <div><div className="eyebrow">THE JOURNAL RITUAL</div><h2>From kitchen to page</h2></div>
          <p>Three simple steps to preserve the way your family cooks.</p>
        </div>
        <div className="ritual-grid">{steps.map(({ icon: Icon, title, text }, index) =>
          <article className="ritual-step" key={title}>
            <div className="step-top"><span className="step-icon"><Icon size={23} strokeWidth={1.6} /></span><span className="step-number">0{index + 1}</span></div>
            <h3>{title}</h3><p>{text}</p>
          </article>)}</div>
      </div>
    </section>
  </>;
}
