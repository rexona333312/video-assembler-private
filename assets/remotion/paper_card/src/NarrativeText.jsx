import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {DISPLAY_SCALE, FONT, fitFont, useChannelFonts} from './Fonts';
import {pick, seedOf, useTheme} from './Theme';
import {EASE_OUT, Marked, QUIET_STYLES, clamp, clamp01, measureText, restOpacity, strokeProgress} from './TextKit';

export const NARRATIVE_TEXT = ['impact_typewriter', 'speech_words_grid', 'speech_words_overlay', 'selective_marker'];

export const CurvedGrid = () => {
  const frame = useCurrentFrame();
  const {durationInFrames} = useVideoConfig();
  // The grid breathes forward a few percent over the cue so the plate is never a still.
  const push = 1.03 + 0.05 * clamp01(frame / Math.max(1, durationInFrames - 1));
  return <AbsoluteFill style={{background: '#070708'}}>
    <svg viewBox="0 0 1920 1080" preserveAspectRatio="none" style={{width: '100%', height: '100%', transform: `scale(${push})`}}>
      {Array.from({length: 25}, (_, i) => {
        const x = i * 80;
        return <path key={`x${i}`} d={`M ${x} 0 Q ${960+(x-960)*.9} 540 ${x} 1080`} stroke="#8a8a8a" strokeOpacity={i % 4 ? .5 : .85} strokeWidth="1.5" fill="none" />;
      })}
      {Array.from({length: 15}, (_, i) => {
        const y = i * 78;
        return <path key={`y${i}`} d={`M 0 ${y} Q 960 ${540+(y-540)*.84} 1920 ${y}`} stroke="#8a8a8a" strokeOpacity={i % 4 ? .5 : .85} strokeWidth="1.5" fill="none" />;
      })}
    </svg>
    <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(7,7,8,.1) 0%, rgba(7,7,8,.5) 55%, #070708 92%)'}} />
  </AbsoluteFill>;
};

const SHADOW = '0 2px 3px rgba(0,0,0,.7), 0 6px 26px rgba(0,0,0,.55)';

export const NarrativeText = ({cue}) => {
  useChannelFonts();
  const theme = useTheme();
  const frame = useCurrentFrame();
  const {width, fps} = useVideoConfig();
  const k = width / 1920, tempo = fps / 30;
  const impact = cue.template === 'impact_typewriter';
  const selective = cue.template === 'selective_marker';
  const text = impact ? cue.text.toUpperCase() : cue.text.toLowerCase();
  const preferred = impact ? 230 : (cue.params.font_size ?? 76) * DISPLAY_SCALE;
  const fontSize = (impact ? fitFont(text, preferred, 1540, 'display') : preferred) * k;
  const words = cue.speech_words ?? [];
  let typed = 0, letters = 0, punch = 0;
  const spans = words.map((word, index) => {
    const value = impact ? word.text.toUpperCase() : word.text.toLowerCase();
    const last = Math.max(word.start_frame + 1, word.end_frame - 1);
    const n = frame < word.start_frame ? 0 : Math.min(value.length, 1 + Math.floor(interpolate(frame,
      [word.start_frame, last], [0, value.length - 1], clamp)));
    typed += n; letters += value.length;
    if (impact) {
      // Each word hits the frame: the whole line kicks forward a touch and settles.
      punch = Math.max(punch, frame < word.start_frame ? 0 : Math.exp(-(frame - word.start_frame) / (4 * tempo)));
      return <React.Fragment key={index}>
        {index > 0 && ' '}
        <span style={{whiteSpace: 'nowrap', display: 'inline-block'}}>
          {Array.from(value).map((char, i) => {
            // Frame on which this letter is struck, from the same schedule that counts `n`.
            const struck = value.length < 2 ? word.start_frame : word.start_frame + (last - word.start_frame) * i / (value.length - 1);
            const age = clamp01((frame - struck) / (3 * tempo));
            const settle = 1 - Math.pow(1 - age, 3);
            return <span key={i} style={{display: 'inline-block', visibility: i < n ? 'visible' : 'hidden',
              transform: `translateY(${(1 - settle) * -0.06}em) scale(${1.16 - 0.16 * settle})`,
              color: age < 1 ? '#fff4f2' : '#fff'}}>{char}</span>;
          })}
        </span>
      </React.Fragment>;
    }
    // Spoken words rise out of the line and hold; the word being said is the brightest thing on screen.
    const arrive = interpolate(frame, [word.start_frame, word.start_frame + 7 * tempo], [0, 1], {...clamp, easing: EASE_OUT});
    const spoken = frame >= word.start_frame && frame < word.end_frame + 2 * tempo;
    return <React.Fragment key={index}>
      {index > 0 && ' '}
      <span style={{whiteSpace: 'nowrap', display: 'inline-block', overflow: 'hidden', verticalAlign: 'top',
        padding: '0 0.04em 0.12em', margin: '0 -0.04em -0.12em'}}>
        <span style={{display: 'inline-block', transform: `translateY(${(1 - arrive) * 0.55}em)`,
          opacity: arrive * (spoken ? 1 : 0.9)}}>{value}</span>
      </span>
    </React.Fragment>;
  });
  const appear = interpolate(frame, [0, 6 * tempo], [0, 1], {...clamp, easing: EASE_OUT});
  let highlighted;
  if (selective) {
    const progress = interpolate(frame,
      [cue.params.marker_delay_frames, cue.params.marker_delay_frames + cue.params.marker_frames], [0, 1], clamp);
    const tokens = text.split(/\s+/), pieces = [];
    const variant = cue.params.marker_style ?? pick(cue.params.seed ?? seedOf(cue.template + cue.text), QUIET_STYLES);
    const rest = {opacity: restOpacity(variant, EASE_OUT(progress))};
    const ranges = cue.params.highlight_ranges;
    const strokes = strokeProgress(progress, ranges.map(([lo, hi]) => measureText(tokens.slice(lo, hi).join(' '), fontSize)));
    let cursor = 0;
    ranges.forEach(([lo, hi], i) => {
      if (lo > cursor) pieces.push(<span key={`plain${i}`} style={rest}>{tokens.slice(cursor, lo).join(' ')}{' '}</span>);
      pieces.push(<Marked key={`mark${i}`} progress={strokes[i]} seed={i + 3 + lo} fontSize={fontSize} variant={variant}
        style={{verticalAlign: 'baseline'}}>{tokens.slice(lo, hi).join(' ')}</Marked>);
      if (hi < tokens.length) pieces.push(' ');
      cursor = hi;
    });
    if (cursor < tokens.length) pieces.push(<span key="tail" style={rest}>{tokens.slice(cursor).join(' ')}</span>);
    highlighted = pieces;
  }
  const heat = typed / Math.max(1, letters);
  return <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', overflow: 'hidden'}}>
    {cue.template === 'speech_words_grid' && <CurvedGrid />}
    {cue.template === 'speech_words_overlay' && <AbsoluteFill style={{opacity: appear,
      background: 'radial-gradient(ellipse at center, rgba(0,0,0,.34) 0%, rgba(0,0,0,.12) 55%, rgba(0,0,0,0) 80%)'}} />}
    {impact && <>
      <AbsoluteFill style={{background: theme.accentEdge, opacity: .18 + .5 * heat, mixBlendMode: 'multiply'}} />
      <AbsoluteFill style={{opacity: .25 + .55 * heat,
        background: 'radial-gradient(ellipse at center, rgba(40,0,2,0) 30%, rgba(40,0,2,.78) 100%)'}} />
    </>}
    <div style={{position: 'relative', width: impact ? '86%' : '80%', textAlign: 'center', fontFamily: FONT.display,
      fontWeight: impact ? 700 : 600, fontSize, color: '#fff', letterSpacing: impact ? '0.02em' : '0.012em',
      lineHeight: selective ? 1.6 : impact ? 1.1 : 1.3, textWrap: 'balance', opacity: selective ? appear : 1,
      transform: impact ? `scale(${1 + 0.035 * punch})` : selective ? `translateY(${(1 - appear) * 14 * k}px)` : undefined,
      textShadow: impact ? '0 4px 0 rgba(60,0,3,.55), 0 10px 30px rgba(0,0,0,.6)' : SHADOW}}>
      {selective ? highlighted : spans}
    </div>
  </AbsoluteFill>;
};
