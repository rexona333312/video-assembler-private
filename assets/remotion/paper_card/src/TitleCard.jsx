import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {DISPLAY_SCALE, FONT, fitFont, useChannelFonts} from './Fonts';
import {seedOf, vary} from './Theme';
import {EASE_OUT, EASE_PEN, clamp, clamp01} from './TextKit';

// Title card over footage: the picture sinks into a vignette and goes soft, one or two lines are
// written on (IBM Plex Sans), and the key word is struck underneath in large display capitals (Barlow Condensed).
//
// cue.text            the key word (set large)
// cue.params.lines    the small lines above it (array, or one string with line breaks)
// cue.params.lines_start / word_start / type_frames   optional timing in frames
export const TITLE_TEXT = ['title_card'];

export const TitleCard = ({cue}) => {
  useChannelFonts();
  const frame = useCurrentFrame();
  const {width, fps} = useVideoConfig();
  const k = width / 1920, tempo = fps / 30;
  const p = cue.params ?? {};
  const frames = cue.duration_frames;
  const seed = p.seed ?? seedOf(cue.template + cue.text);
  const word = cue.text.toUpperCase();
  const lines = (Array.isArray(p.lines) ? p.lines : String(p.lines ?? p.subtitle ?? '').split('\n')).filter(Boolean);
  const wordSize = fitFont(word, (p.font_size ?? 190) * DISPLAY_SCALE, 1500, 'display') * k;
  const lineSize = Math.min(wordSize * 0.36, 64 * k);
  const linesStart = p.lines_start ?? 6 * tempo, lineFrames = 16 * tempo, lineGap = 9 * tempo;
  const wordStart = p.word_start ?? linesStart + lines.length * lineGap + 8 * tempo;
  const letters = Array.from(word);
  const typeFrames = p.type_frames ?? Math.min(letters.length * 2.4 * tempo, Math.max(6, frames - wordStart - 22 * tempo));
  const enter = interpolate(frame, [0, 18 * tempo], [0, 1], {...clamp, easing: EASE_OUT});
  const exit = interpolate(frame, [frames - 12 * tempo, frames - 1], [0, 1], {...clamp, easing: t => t * t});
  const hold = enter * (1 - exit);
  const drift = clamp01(frame / Math.max(1, frames - 1));
  return <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
    <AbsoluteFill style={{backdropFilter: `blur(${(hold * 7 * k).toFixed(2)}px)`, background: `rgba(6,10,14,${0.22 * hold})`}} />
    <AbsoluteFill style={{opacity: hold,
      background: 'radial-gradient(ellipse 72% 72% at 50% 50%, rgba(0,0,0,0) 30%, rgba(0,0,0,.55) 78%, rgba(0,0,0,.92) 100%)'}} />
    <div style={{position: 'relative', color: '#f4f1ea', opacity: 1 - exit, transform: `scale(${1 + 0.035 * drift})`,
      textShadow: '0 2px 5px rgba(0,0,0,.55), 0 8px 34px rgba(0,0,0,.5)'}}>
      {lines.map((line, i) => {
        // Written, not faded: a soft edge travels along the line the way a pen would.
        const write = EASE_PEN(clamp01((frame - linesStart - i * lineGap) / lineFrames));
        const edge = -8 + 116 * write;
        return <div key={i} style={{fontFamily: FONT.ui, fontWeight: 400, fontSize: lineSize, lineHeight: 1.24,
          whiteSpace: 'nowrap', marginLeft: `${i * 1.5 - 0.5}em`, padding: '0 .2em',
          WebkitMaskImage: `linear-gradient(90deg, #000 ${edge - 7}%, transparent ${edge + 1}%)`,
          maskImage: `linear-gradient(90deg, #000 ${edge - 7}%, transparent ${edge + 1}%)`,
          transform: `translateY(${(1 - write) * 6 * k}px)`}}>{line}</div>;
      })}
      <div style={{fontFamily: FONT.display, fontWeight: 700, fontSize: wordSize, lineHeight: 1.02, whiteSpace: 'nowrap',
        marginTop: lines.length ? '0.1em' : 0, letterSpacing: '0.02em'}}>
        {letters.map((char, i) => {
          const struck = wordStart + (letters.length < 2 ? 0 : typeFrames * i / (letters.length - 1));
          const age = clamp01((frame - struck) / (3 * tempo));
          const settle = 1 - Math.pow(1 - age, 3);
          // Each key lands a hair off the line and inks unevenly, as on a real machine.
          const dy = (vary(seed, i) - 0.5) * 0.045, turn = (vary(seed, i + 40) - 0.5) * 2.2;
          return <span key={i} style={{display: 'inline-block', whiteSpace: 'pre', visibility: frame >= struck ? 'visible' : 'hidden',
            opacity: 0.86 + 0.14 * vary(seed, i + 80),
            transform: `translateY(${dy}em) rotate(${turn}deg) scale(${1.22 - 0.22 * settle})`}}>{char}</span>;
        })}
      </div>
    </div>
  </AbsoluteFill>;
};
