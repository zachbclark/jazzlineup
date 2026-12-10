import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CASCADE, palette, texture, runCss } from '../wordmark';

// "♫ JazzLineup" as one span per letter, so the mosaic cascade
// (wordmark.js) can light each letter in turn: on load, then every 45s
// while the tab is visible. Nothing moves for people who ask for reduced
// motion. The note and "Lineup" rest in the brand red (--trademark),
// "Jazz" in the text color.
const PARTS = [['brand-note', '♫'], [null, ' '], [null, 'Jazz'], ['brand-accent', 'Lineup']];

// the style lab (localhost, ?lab) runs its own light show over the logo
const labOn = () => {
  try { return window.location.hostname === 'localhost' && !!localStorage.getItem('jl.lab.enabled'); } catch { return false; }
};

export default function Wordmark({ href }) {
  const ref = useRef(null);
  const blobUrl = useRef(null);
  const [run, setRun] = useState(0); // a new run remounts the letters (not the link), restarting the animation
  const [on, setOn] = useState(false); // this run's CSS and texture are in place
  const still = useMemo(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || labOn(), []);
  const pool = useMemo(() => palette(CASCADE.base, CASCADE.spread), []);

  // build this run: fresh colors, a fresh texture, and one continuous
  // pattern across the word (each letter's patch offset by its position,
  // so there's no seam where letters meet)
  useEffect(() => {
    if (still || !ref.current) return undefined;
    let alive = true;
    const { canvas, size } = texture(pool, CASCADE.patch);
    // measure letter positions only once the logo font is in: measured on
    // the fallback font, the pattern would seam between letters
    const fontsReady = document.fonts?.ready ?? Promise.resolve();
    fontsReady.then(() => canvas.toBlob((blob) => {
      if (!alive || !blob || !ref.current) return;
      const url = URL.createObjectURL(blob);
      const link = ref.current;
      link.style.setProperty('--wm-mosaic', `url("${url}")`);
      link.style.setProperty('--wm-mosaic-size', size);
      if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
      blobUrl.current = url;
      const x0 = Math.round(Math.random() * -100);
      const y0 = Math.round(Math.random() * -300);
      const letters = link.querySelectorAll('.wm-l');
      letters.forEach((s) => {
        s.style.setProperty('--mx', `${x0 - s.offsetLeft}px`);
        s.style.setProperty('--my', `${y0}px`);
      });
      let style = document.getElementById('wm-run');
      if (!style) style = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'wm-run' }));
      style.textContent = runCss(letters.length, pool, CASCADE);
      setOn(true);
    }));
    return () => { alive = false; };
  }, [run, still, pool]);

  // again every 45s, but only while someone can see it
  useEffect(() => {
    if (still) return undefined;
    const id = setInterval(() => {
      if (document.hidden) return;
      setOn(false);
      setRun((r) => r + 1);
    }, CASCADE.every * 1000);
    return () => clearInterval(id);
  }, [still]);

  useEffect(() => () => {
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    document.getElementById('wm-run')?.remove();
  }, []);

  let k = 0;
  const letters = (text) => [...text].map((ch) => (ch === ' ' ? ' ' : (
    <span key={k} className="wm-l" data-k={k} data-ch={ch}>{(k++, ch)}</span>
  )));
  return (
    // the link itself stays mounted (keeps focus and clicks); only the
    // letters inside remount for each run
    <a ref={ref} className={'brand-link' + (on ? ' wm-on' : '')} href={href} aria-label="Jazz Lineup home">
      <React.Fragment key={run}>
        {PARTS.map(([cls, text], i) => (cls ? <span key={i} className={cls}>{letters(text)}</span> : <React.Fragment key={i}>{letters(text)}</React.Fragment>))}
      </React.Fragment>
    </a>
  );
}
