import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import {DISPLAY_SCALE, FONT, useChannelFonts} from './Fonts';
import {pick, seedOf, useTheme} from './Theme';
import {EASE_OUT, Marked, MarkerStroke, QUIET_STYLES, clamp, fitLines, measureText, strokeProgress} from './TextKit';

export {MarkerStroke};
export const EDITORIAL_TEXT = ['marker_highlight', 'question_panel_bottom', 'question_panel_top'];

const LIGHT_TEXT = {color: '#ffffff', textShadow: '0 2px 4px rgba(0,0,0,.75), 0 4px 22px rgba(0,0,0,.55)'};

export const EditorialText = ({cue}) => {
  useChannelFonts();
  const theme = useTheme();
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const k = width / 1920, tempo = fps / 30;
  const frames = cue.duration_frames;
  const marker = cue.template === 'marker_highlight';
  const text = cue.text.toLowerCase();
  const {fontSize, lines} = fitLines(text, (cue.params.font_size ?? 84) * DISPLAY_SCALE * k, width * (marker ? 0.8 : 0.74));
  const exit = interpolate(frame, [frames - 10 * tempo, frames - 1], [0, 1], clamp);

  if (marker) {
    const appear = interpolate(frame, [0, 6 * tempo], [0, 1], {...clamp, easing: EASE_OUT});
    const progress = interpolate(frame, [cue.params.marker_delay_frames,
      cue.params.marker_delay_frames + cue.params.marker_frames], [0, 1], clamp);
    const strokes = strokeProgress(progress, lines.map(line => measureText(line, fontSize)));
    // Unless the cue names a style, each cue picks one from its own text, so marker scenes differ.
    const seed = cue.params.seed ?? seedOf(cue.template + cue.text);
    const variant = cue.params.marker_style ?? pick(seed, QUIET_STYLES);
    const bracket = variant === 'bracket';
    // The whole phrase is the key phrase here, so `dim` pushes the picture back instead of other words.
    return <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', fontFamily: FONT.display,
      fontWeight: 600, fontSize, letterSpacing: '0.012em', opacity: appear * (1 - exit), transform: `translateY(${(1 - appear) * 14 * k}px)`}}>
      {variant === 'dim' && <AbsoluteFill style={{opacity: progress,
        background: 'radial-gradient(ellipse at center, rgba(0,0,0,.42) 0%, rgba(0,0,0,.62) 60%, rgba(0,0,0,.82) 100%)'}} />}
      <div style={{position: 'relative', display: 'flex', flexDirection: 'column', alignItems: bracket ? 'flex-start' : 'center'}}>
        {bracket && <svg viewBox="0 0 30 100" preserveAspectRatio="none" style={{position: 'absolute', left: '-0.75em', top: '-0.12em',
          width: '0.45em', height: 'calc(100% + 0.24em)', overflow: 'visible'}}>
          <path d="M 28 2 L 4 3 L 3 97 L 28 98" fill="none" stroke={theme.marker} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"
            vectorEffect="non-scaling-stroke" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - progress} opacity={progress > 0 ? 1 : 0} />
        </svg>}
        {lines.map((line, i) => <div key={i} style={{marginTop: i ? '0.12em' : 0}}>
          {bracket ? <span style={{...LIGHT_TEXT, display: 'block', lineHeight: 1.14, padding: '0.05em 0', whiteSpace: 'nowrap'}}>{line}</span>
            : <Marked progress={strokes[i]} seed={i + 1 + text.length} fontSize={fontSize} lightStyle={LIGHT_TEXT} variant={variant}>{line}</Marked>}
        </div>)}
      </div>
    </AbsoluteFill>;
  }

  // Question panels: one bar per line, stacked like cut paper labels. The bars wipe open, then the
  // lettering rises into them; on the way out they close faster than they opened.
  const direction = cue.template === 'question_panel_top' ? -1 : 1;
  const order = i => direction > 0 ? lines.length - 1 - i : i;
  const dim = interpolate(frame, [0, 21 * tempo], [0, 1], {...clamp, easing: EASE_OUT});
  const travel = interpolate(frame, [0, 21 * tempo], [1, 0], {...clamp, easing: EASE_OUT});
  const leave = interpolate(frame, [frames - 10 * tempo, frames - 1], [0, 1], {...clamp, easing: t => t * t * t});
  return <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center'}}>
    <AbsoluteFill style={{opacity: dim * (1 - exit),
      background: 'radial-gradient(ellipse at center, rgba(0,0,0,.10) 15%, rgba(0,0,0,.42) 58%, rgba(0,0,0,.84) 100%)'}} />
    <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', fontFamily: FONT.display, fontWeight: 700, fontSize,
      letterSpacing: '0.014em', lineHeight: 1.1, color: theme.accentInk,
      transform: `translateY(${direction * travel * 64 * k}px) rotate(-1.2deg)`}}>
      {lines.map((line, i) => {
        const delay = order(i) * 3 * tempo;
        const open = interpolate(frame, [delay, delay + 13 * tempo], [0, 1], {...clamp, easing: EASE_OUT});
        const rise = interpolate(frame, [delay + 4 * tempo, delay + 17 * tempo], [0, 1], {...clamp, easing: EASE_OUT});
        const shut = `${leave * 104}%`;
        return <div key={i} style={{position: 'relative', marginTop: i ? '-0.06em' : 0, zIndex: lines.length - i,
          clipPath: `inset(-20px ${(1 - open) * 104}% -20px ${shut})`}}>
          <div style={{background: theme.accent, padding: '0.17em 0.55em 0.2em', borderRadius: 3 * k, overflow: 'hidden', whiteSpace: 'nowrap',
            boxShadow: `${7 * k}px ${7 * k}px 0 rgba(0,0,0,.38), inset 0 ${-3 * k}px 0 rgba(0,0,0,.14)`}}>
            <span style={{display: 'block', transform: `translateY(${(1 - rise) * 115}%)`,
              textShadow: '0 1px 2px rgba(0,0,0,.22)'}}>{line}</span>
          </div>
        </div>;
      })}
    </div>
  </AbsoluteFill>;
};
