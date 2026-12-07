import React from 'react';
import {Easing} from 'remotion';
import {motionEase, useTheme} from './Theme';
import {textWidth} from './Fonts';

// Shared typography helpers for the text templates. Everything here is a pure function of its
// arguments: no timers, no unseeded randomness.

export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
export const clamp01 = v => Math.min(1, Math.max(0, v));
// The episode's motion profile decides the entrance curve of every template (Theme.jsx MOTION_PROFILES):
// editorial_crisp keeps the original bezier(0.16, 1, 0.3, 1); impact and hard_cut_punch land in 1–2 frames.
export const EASE_OUT = t => motionEase(t);
export const EASE_PEN = Easing.bezier(0.3, 0, 0.2, 1);
export const INK = '#16130f';

// Measures in the role the text is set in (Fonts.jsx): 'display' (Barlow Condensed), 'ui' (IBM Plex Sans) or 'mono'.
// Big accent lettering is display; callers setting captions or body copy pass 'ui'.
export const measureText = (text, fontSize, role = 'display', weight) => textWidth(text, fontSize, role, weight);

// Breaks text into lines no wider than maxWidth, then evens the lines out so a paragraph never
// ends on a single stranded word. Explicit line breaks in the text are kept.
export const breakLines = (text, fontSize, maxWidth, role = 'display') => text.split('\n').flatMap(paragraph => {
  const words = paragraph.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const fill = limit => {
    const lines = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && measureText(next, fontSize, role) > limit) {lines.push(line); line = word;} else line = next;
    }
    return [...lines, line];
  };
  const greedy = fill(maxWidth);
  if (greedy.length < 2) return greedy;
  // Narrow the measure until one more step would add a line: same line count, even widths.
  let best = greedy;
  for (let limit = maxWidth * 0.96; limit > maxWidth * 0.5; limit -= maxWidth * 0.04) {
    const attempt = fill(limit);
    if (attempt.length > greedy.length) break;
    best = attempt;
  }
  return best;
});

// Largest size up to `preferred` at which the text sets in at most `maxLines` balanced lines.
// Long sentences wrap first and only then shrink, so they never collapse into one thin strip.
export const fitLines = (text, preferred, maxWidth, maxLines = 3, role = 'display') => {
  let fontSize = preferred, lines = breakLines(text, fontSize, maxWidth, role);
  const widest = () => Math.max(...lines.map(line => measureText(line, fontSize, role)));
  while ((lines.length > maxLines || widest() > maxWidth) && fontSize > preferred * 0.45) {
    fontSize *= 0.95;
    lines = breakLines(text, fontSize, maxWidth, role);
  }
  return {fontSize, lines};
};

// Splits one 0→1 progress across several strokes, each taking time in proportion to its length.
export const strokeProgress = (progress, lengths) => {
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  let start = 0;
  return lengths.map(length => {
    const share = length / total;
    const local = clamp01((progress - start) / share);
    start += share;
    return EASE_PEN(local);
  });
};

const noise = (seed, i) => {
  const value = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// One pass of a chisel-tip highlighter: slanted ends, edges that wander, ink that pools where the
// pen lands and lifts, and felt streaks along the stroke.
export const RED_INK = {color: '#db243a', edge: '#b3142a', streaks: ['#ef5d69', '#a9162b']};
// `tone` picks the theme's highlighter ("marker") or its accent ink ("accent"); explicit colours win.
export const MarkerStroke = ({progress = 1, seed = 1, width = 600, height = 80, tone = 'marker', color: colorProp, edge: edgeProp,
  streaks: streaksProp, clip = true, fill = false}) => {
  const theme = useTheme();
  const color = colorProp ?? theme[tone], edge = edgeProp ?? theme[`${tone}Edge`], streaks = streaksProp ?? theme[`${tone}Streaks`];
  const id = `marker-${seed}-${Math.round(width)}`;
  const slant = height * 0.2, steps = 14;
  const outlineEdge = (base, phase) => Array.from({length: steps + 1}, (_, i) => {
    const x = slant + (width - slant) * i / steps;
    const y = base + (Math.sin(i * 0.9 + phase) * 0.6 + (noise(seed + phase, i) - 0.5)) * height * 0.045;
    return [x, y];
  });
  const top = outlineEdge(height * 0.06, seed), bottom = outlineEdge(height * 0.95, seed + 5).map(([x, y]) => [x - slant, y]).reverse();
  const outline = `M ${[...top, ...bottom].map(point => point.map(n => n.toFixed(1)).join(' ')).join(' L ')} Z`;
  const lead = -6 + 114 * progress;
  return <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none"
    style={{position: 'absolute', overflow: 'visible', transform: 'rotate(-0.5deg)',
      ...(fill ? {inset: 0, width: '100%', height: '100%'} : {left: '-0.16em', right: '-0.16em', top: '0.07em', bottom: '0.03em',
        width: 'calc(100% + 0.32em)', height: 'calc(100% - 0.1em)'}),
      clipPath: clip ? `polygon(-8% -30%, ${lead + 1.5}% -30%, ${lead - 1.5}% 130%, -8% 130%)` : undefined}}>
    <defs>
      <filter id={`${id}-rough`} x="-5%" y="-25%" width="110%" height="150%">
        <feTurbulence type="fractalNoise" baseFrequency="0.05 0.16" numOctaves="2" seed={Math.round(seed * 13) % 997} />
        <feDisplacementMap in="SourceGraphic" scale={height * 0.075} xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <linearGradient id={`${id}-ink`} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stopColor={edge} /><stop offset=".035" stopColor={color} />
        <stop offset=".965" stopColor={color} /><stop offset="1" stopColor={edge} />
      </linearGradient>
    </defs>
    <g filter={`url(#${id}-rough)`}>
      <path d={outline} fill={`url(#${id}-ink)`} />
      {Array.from({length: 6}, (_, i) => {
        const y = height * (0.16 + 0.68 * noise(seed + 9, i));
        return <path key={i} d={`M ${slant * 0.6} ${y.toFixed(1)} L ${width - slant * 0.6} ${(y + (noise(seed, i) - 0.5) * 3).toFixed(1)}`}
          stroke={streaks[i % 2 ? 0 : 1]} strokeWidth={1 + noise(seed + 3, i) * 1.6} opacity={i % 2 ? 0.34 : 0.2} fill="none" />;
      })}
    </g>
  </svg>;
};

// Ways of marking a phrase. `highlight` and `double` cover it with ink (the lettering turns dark
// under the pen); `underline`, `circle` and `strike` are drawn around lettering that keeps its colour.
export const MARKER_STYLES = ['color', 'dim', 'grow', 'highlight', 'double', 'underline', 'circle', 'strike'];
// The three quiet styles put the weight on the lettering itself, with no shape drawn at all:
//   color  the key words take the accent colour, poured in from the left
//   dim    the key words stay as they are while everything else falls back to grey
//   grow   the key words swell and thicken a little while the rest eases off
// These are what a cue gets when it does not name a style.
export const QUIET_STYLES = ['color', 'dim', 'grow'];
// How much the words around a marked phrase should fade for a style, at a given progress.
export const restOpacity = (variant, progress) => variant === 'dim' ? 1 - 0.58 * progress : variant === 'grow' ? 1 - 0.34 * progress : 1;

export const Marked = ({children, progress, seed = 1, fontSize, lightStyle, style, variant = 'highlight', role = 'display'}) => {
  const theme = useTheme();
  const text = String(children);
  const width = measureText(text, fontSize, role) + fontSize * 0.68, height = fontSize * 1.16;
  const box = {display: 'block', padding: '0.05em 0.18em', whiteSpace: 'nowrap'};
  const wrap = {position: 'relative', display: 'inline-block', lineHeight: 1.14, margin: '0 -0.1em', ...style};
  if (variant === 'dim') return <span style={wrap}><span style={{...box, ...lightStyle}}>{text}</span></span>;
  if (variant === 'grow') {
    return <span style={{...wrap, margin: `0 ${-0.1 + 0.2 * progress}em`, transform: `scale(${1 + 0.11 * progress})`, transformOrigin: 'center 62%'}}>
      <span style={{...box, ...lightStyle, WebkitTextStroke: `${(0.022 * progress).toFixed(4)}em currentColor`}}>{text}</span>
    </span>;
  }
  if (variant === 'color') {
    const edge = -6 + 114 * progress;
    return <span style={wrap}>
      <span style={{...box, ...lightStyle, clipPath: `polygon(${edge + 1.5}% -30%, 130% -30%, 130% 130%, ${edge - 1.5}% 130%)`}}>{text}</span>
      <span style={{...box, ...lightStyle, position: 'absolute', inset: 0, color: theme.accentText,
        clipPath: `polygon(-30% -30%, ${edge + 1.5}% -30%, ${edge - 1.5}% 130%, -30% 130%)`}}>{text}</span>
    </span>;
  }
  if (variant === 'underline' || variant === 'strike') {
    const strike = variant === 'strike';
    return <span style={wrap}>
      <span style={{...box, ...lightStyle, opacity: strike ? 1 - 0.4 * progress : 1}}>{text}</span>
      <span style={{position: 'absolute', left: '0.04em', right: '0.04em', height: strike ? '0.13em' : '0.17em',
        top: strike ? '0.56em' : undefined, bottom: strike ? undefined : '-0.02em'}}>
        <MarkerStroke fill progress={progress} seed={seed} width={width} height={fontSize * 0.17} tone={strike ? 'accent' : 'marker'} />
      </span>
    </span>;
  }
  if (variant === 'circle') {
    // One loop drawn by hand: it starts before the top, overshoots its own start and drifts outwards.
    const w = width + fontSize * 0.5, h = height + fontSize * 0.34;
    const loop = Array.from({length: 49}, (_, n) => {
      const t = -1.9 + n / 48 * Math.PI * 2.14, r = 1 + 0.04 * n / 48;
      return `${n ? 'L' : 'M'}${(w / 2 + Math.cos(t) * (w / 2 - fontSize * 0.1) * r).toFixed(1)} ${(h / 2 + Math.sin(t) * (h / 2 - fontSize * 0.1) * r).toFixed(1)}`;
    }).join(' ');
    return <span style={wrap}>
      <span style={{...box, ...lightStyle}}>{text}</span>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{position: 'absolute', left: '-0.25em', right: '-0.25em',
        top: '-0.17em', bottom: '-0.17em', width: 'calc(100% + 0.5em)', height: 'calc(100% + 0.34em)', overflow: 'visible',
        transform: `rotate(${-1.5 + 3 * noise(seed, 5)}deg)`}}>
        <path d={loop} fill="none" stroke={theme.marker} strokeWidth={fontSize * 0.095} strokeLinecap="round" strokeLinejoin="round"
          pathLength="1" strokeDasharray="1" strokeDashoffset={1 - progress} opacity={progress > 0 ? 0.95 : 0} />
      </svg>
    </span>;
  }
  // Two passes: a thin first coat, then a second one that goes over it and makes it solid.
  const double = variant === 'double';
  const first = double ? clamp01(progress / 0.55) : progress, second = double ? clamp01((progress - 0.45) / 0.55) : 0;
  const lead = -6 + 114 * first;
  return <span style={wrap}>
    <span style={{...box, ...lightStyle,
      clipPath: `polygon(${lead + 1.5}% -30%, 130% -30%, 130% 130%, ${lead - 1.5}% 130%)`}}>{text}</span>
    <span style={{...box, position: 'absolute', inset: 0}}>
      <span style={{position: 'absolute', inset: 0, opacity: double ? 0.6 : 1}}>
        <MarkerStroke progress={first} seed={seed} width={width} height={height} />
      </span>
      {double && <span style={{position: 'absolute', inset: 0, transform: 'translateY(0.04em)'}}>
        <MarkerStroke progress={second} seed={seed + 7} width={width} height={height} />
      </span>}
      <span style={{position: 'relative', display: 'block', color: theme.markerInk, textShadow: 'none',
        clipPath: `polygon(-30% -30%, ${lead + 1.5}% -30%, ${lead - 1.5}% 130%, -30% 130%)`}}>{text}</span>
    </span>
  </span>;
};

// Words that rise out of their own baseline, one after another.
export const RisingWords = ({text, frame, start = 0, duration = 12, stagger = 2, style}) => text.split(/\s+/).map((word, i) => {
  const t = clamp01((frame - start - i * stagger) / Math.max(1, duration));
  const rise = EASE_OUT(t);
  return <React.Fragment key={i}>
    {i > 0 && ' '}
    <span style={{display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', padding: '0.08em 0.03em 0.16em', margin: '-0.08em -0.03em -0.16em'}}>
      <span style={{display: 'inline-block', transform: `translateY(${(1 - rise) * 112}%)`, ...style}}>{word}</span>
    </span>
  </React.Fragment>;
});

export const PRINT_SHADOW = '0 2px 5px rgba(26,18,12,.36), 0 20px 44px rgba(26,18,12,.32)';
export const PAPER = 'linear-gradient(135deg, #fcfaf5 0%, #f4efe6 48%, #e9e1d3 100%)';

// A cut-paper label: the bar wipes open, then the lettering rises into it.
export const LabelBar = ({children, frame, start = 0, tempo = 1, background: backgroundProp, color: colorProp, style}) => {
  const theme = useTheme();
  const background = backgroundProp ?? theme.accent, color = colorProp ?? theme.accentInk;
  const open = EASE_OUT(clamp01((frame - start) / (13 * tempo)));
  const rise = EASE_OUT(clamp01((frame - start - 4 * tempo) / (13 * tempo)));
  return <div style={{display: 'inline-block', clipPath: `inset(-20px ${(1 - open) * 104}% -20px -20px)`, ...style}}>
    <div style={{background, color, padding: '0.17em 0.55em 0.2em', borderRadius: 3, overflow: 'hidden', whiteSpace: 'nowrap',
      boxShadow: '6px 6px 0 rgba(0,0,0,.38), inset 0 -3px 0 rgba(0,0,0,.14)'}}>
      <span style={{display: 'block', transform: `translateY(${(1 - rise) * 115}%)`}}>{children}</span>
    </div>
  </div>;
};

// Lines of running text that rise one after another.
export const RisingLines = ({lines, frame, start = 0, tempo = 1, stagger = 3}) => lines.map((line, i) => {
  const rise = EASE_OUT(clamp01((frame - start - i * stagger * tempo) / (14 * tempo)));
  return <div key={i} style={{overflow: 'hidden', whiteSpace: 'nowrap', padding: '0 0 .12em', marginBottom: '-.12em'}}>
    <div style={{transform: `translateY(${(1 - rise) * 110}%)`, opacity: clamp01(rise * 1.6)}}>{line}</div>
  </div>;
});
