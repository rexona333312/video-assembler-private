import {useEffect, useState} from 'react';
import {staticFile, delayRender, continueRender, cancelRender} from 'remotion';

// coolvetica is the house face; special elite (typewriter) and libre baskerville italic are the
// two voices used for title cards and typed figures.
const FACES = [
  ['coolvetica', 'fonts/coolvetica-rg.ttf', {}],
  ['special elite', 'fonts/special-elite.ttf', {}],
  ['libre baskerville', 'fonts/libre-baskerville-italic.ttf', {style: 'italic', weight: '400 700'}],
];

let fontPromise;
export const useCoolvetica = () => {
  const [handle] = useState(() => delayRender('Loading fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fontPromise ??= Promise.all(FACES.map(([family, file, descriptors]) =>
      new FontFace(family, `url("${staticFile(file)}")`, descriptors).load().then(font => document.fonts.add(font))));
    fontPromise.then(() => {setReady(true); continueRender(handle);}).catch(cancelRender);
  }, [handle]);
  return ready;
};

export const fitFont = (text, preferred, maxWidth, family = 'coolvetica') => {
  if (typeof document === 'undefined') return preferred;
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `${preferred}px "${family}"`;
  return Math.min(preferred, preferred * maxWidth / Math.max(1, ctx.measureText(text).width));
};
