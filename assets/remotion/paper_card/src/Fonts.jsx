import {useEffect, useState} from 'react';
import {delayRender, continueRender, cancelRender} from 'remotion';
// The channel's documentary type system, bundled from npm (no CDN): one set of faces for all four themes.
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-ext-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-ext-700.css';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-ext-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-ext-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-sans/latin-ext-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-ext-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import '@fontsource/ibm-plex-mono/latin-ext-500.css';

// Three roles:
//   display: headings, chapters, impact figures, accents     Barlow Condensed 600/700
//   ui:      captions, tags, lists, maps, split / dissection  IBM Plex Sans 400/500/600
//   mono:    dates, years, coordinates, small source credits IBM Plex Mono 400/500
export const FONT = {
  display: '"Barlow Condensed", "Arial Narrow", sans-serif',
  ui: '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif',
  mono: '"IBM Plex Mono", Menlo, monospace',
};
export const WEIGHTS = {display: [600, 700], ui: [400, 500, 600], mono: [400, 500]};
// Default weight and metrics per role. Barlow Condensed is narrow and tall: a hair of tracking and a tight leading;
// Plex Sans is wider with deep accents (Á, Ñ), so it keeps more leading than the old house face.
export const TYPE = {
  display: {fontFamily: FONT.display, fontWeight: 700, letterSpacing: '0.01em', lineHeight: 1.04},
  ui: {fontFamily: FONT.ui, fontWeight: 500, letterSpacing: '0', lineHeight: 1.18},
  mono: {fontFamily: FONT.mono, fontWeight: 500, letterSpacing: '0.02em', lineHeight: 1.2},
};
export const type = (role, extra = {}) => ({...TYPE[role], ...extra});
// Display sizes are tuned for a condensed face: the same pixel size reads smaller than a regular-width face.
export const DISPLAY_SCALE = 1.1;

// Every glyph the Spanish narration needs; loading it makes sure the accented forms are in before the first frame.
export const SPANISH_SAMPLE = 'ÁÉÍÓÚÑÜáéíóúñü¿¡ Quién Tláloc — 1964 →';

let fontPromise;
const loadAll = () => Promise.all(Object.entries(WEIGHTS).flatMap(([role, weights]) =>
  weights.map(weight => document.fonts.load(`${weight} 48px ${FONT[role]}`, SPANISH_SAMPLE))))
  .then(() => {
    const missing = Object.entries(WEIGHTS).flatMap(([role, weights]) =>
      weights.filter(weight => !document.fonts.check(`${weight} 48px ${FONT[role].split(',')[0]}`, SPANISH_SAMPLE))
        .map(weight => `${role} ${weight}`));
    if (missing.length) throw new Error(`Fonts not loaded: ${missing.join(', ')}`);
  });

export const useChannelFonts = () => {
  const [handle] = useState(() => delayRender('Loading channel fonts'));
  const [ready, setReady] = useState(false);
  useEffect(() => {
    fontPromise ??= loadAll();
    fontPromise.then(() => {setReady(true); continueRender(handle);}).catch(cancelRender);
  }, [handle]);
  return ready;
};

// Canvas font string for measuring: a role name ('display' | 'ui' | 'mono'), optionally with a weight.
export const canvasFont = (size, role = 'ui', weight) => `${weight ?? TYPE[role].fontWeight} ${size}px ${FONT[role]}`;

let measureContext;
export const textWidth = (text, size, role = 'ui', weight) => {
  if (typeof document === 'undefined') return String(text).length * size * (role === 'display' ? 0.42 : 0.56);
  measureContext ??= document.createElement('canvas').getContext('2d');
  measureContext.font = canvasFont(size, role, weight);
  // Tracking widens every glyph: count it so fitted text never touches its frame.
  const tracking = parseFloat(TYPE[role].letterSpacing) || 0;
  return measureContext.measureText(text).width + tracking * size * String(text).length;
};

export const fitFont = (text, preferred, maxWidth, role = 'display', weight) =>
  Math.min(preferred, preferred * maxWidth / Math.max(1, textWidth(text, preferred, role, weight)));
