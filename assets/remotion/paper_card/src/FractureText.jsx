import React from 'react';
import {AbsoluteFill, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {DISPLAY_SCALE, FONT, useChannelFonts} from './Fonts';
import {pick, seedOf, useTheme, vary} from './Theme';
import {EASE_OUT, QUIET_STYLES, clamp, clamp01, fitLines} from './TextKit';

// Statement over footage. The picture behind goes soft and comes apart into a few slanted panels
// that slide against each other, the words arrive one at a time, and the key words are set apart.
//
// cue.text                      the statement
// cue.speech_words              optional word timings; without them the words are spaced evenly
// cue.params.highlight_ranges   optional [[from, to], ...] word ranges to set apart
// cue.params.marker_style       'color' | 'dim' | 'grow' (picked from the cue when absent)
// cue.params.parts              number of panels, 3–6 (default 4)
// cue.params.font_size, word_start, word_step   optional
export const FRACTURE_TEXT = ['fracture_words'];

export const FractureText = ({cue, source}) => {
  useChannelFonts();
  const theme = useTheme();
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const k = width / 1920, tempo = fps / 30;
  const p = cue.params ?? {};
  const frames = cue.duration_frames;
  const seed = p.seed ?? seedOf(cue.template + cue.text);
  const variant = p.marker_style ?? pick(seed, QUIET_STYLES);

  // ----- background: one copy of the footage per panel -----
  const open = interpolate(frame, [0, 18 * tempo], [0, 1], {...clamp, easing: EASE_OUT})
    * (1 - interpolate(frame, [frames - 13 * tempo, frames - 1], [0, 1], {...clamp, easing: t => t * t}));
  const life = clamp01(frame / Math.max(1, frames - 1));
  const parts = Math.min(6, Math.max(3, p.parts ?? 4));
  const slant = 70 * k, gap = 9 * k * open;
  const panels = Array.from({length: parts}, (_, i) => {
    const left = i === 0 ? -slant * 2 : width * i / parts + gap, right = i === parts - 1 ? width + slant * 2 : width * (i + 1) / parts - gap;
    const direction = i % 2 ? 1 : -1;
    // Neighbouring panels move opposite ways and keep creeping apart for as long as the cue holds.
    const shift = direction * (20 + 16 * vary(seed, i)) * k * open + direction * 16 * k * life * open;
    return {clip: `polygon(${left + slant}px 0, ${right + slant}px 0, ${right - slant}px ${height}px, ${left - slant}px ${height}px)`,
      shift, shade: 0.5 + 0.12 * vary(seed, i + 20)};
  });

  // ----- words -----
  const text = cue.text.toLowerCase();
  const {fontSize, lines} = fitLines(text, (p.font_size ?? 104) * DISPLAY_SCALE * k, width * 0.76, 4);
  const count = text.split(/\s+/).length;
  const spoken = (cue.speech_words ?? []).length === count ? cue.speech_words : null;
  const step = p.word_step ?? Math.min(6 * tempo, Math.max(2, (frames - 40 * tempo) / count));
  const startOf = n => spoken ? spoken[n].start_frame : (p.word_start ?? 8 * tempo) + n * step;
  const ranges = p.highlight_ranges ?? [];
  const marked = n => ranges.some(([lo, hi]) => n >= lo && n < hi);
  const allIn = startOf(count - 1) + 8 * tempo;
  // `dim` and `grow` wait until the sentence has been read, then set the key words apart.
  const settle = ranges.length ? interpolate(frame, [allIn, allIn + 14 * tempo], [0, 1], {...clamp, easing: EASE_OUT}) : 0;
  const exit = interpolate(frame, [frames - 11 * tempo, frames - 1], [0, 1], {...clamp, easing: t => t * t});
  let index = 0;
  return <AbsoluteFill style={{background: '#0a0a0b', overflow: 'hidden'}}>
    {panels.map((panel, i) => <AbsoluteFill key={i} style={{clipPath: panel.clip}}>
      <AbsoluteFill style={{transform: `translateY(${panel.shift.toFixed(2)}px) scale(${1 + 0.07 * open})`,
        filter: open > 0.002 ? `blur(${(13 * k * open).toFixed(2)}px) brightness(${1 - (1 - panel.shade) * open})` : undefined}}>
        <OffthreadVideo src={staticFile(source)} muted trimBefore={cue.local_start_frame} style={{width: '100%', height: '100%'}} />
      </AbsoluteFill>
    </AbsoluteFill>)}
    <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', opacity: 1 - exit}}>
      <div style={{fontFamily: FONT.display, fontWeight: 700, fontSize, lineHeight: 1.12, color: '#fff', textAlign: 'center', letterSpacing: '0.012em',
        textShadow: '0 3px 5px rgba(0,0,0,.6), 0 12px 40px rgba(0,0,0,.55)', transform: `scale(${1 + 0.03 * life})`}}>
        {lines.map((line, row) => <div key={row} style={{whiteSpace: 'nowrap'}}>
          {line.split(/\s+/).map((word, column) => {
            const n = index++, key = marked(n);
            const rise = EASE_OUT(clamp01((frame - startOf(n)) / (9 * tempo)));
            const color = key && variant === 'color' ? theme.accentText : '#fff';
            const fade = !key && ranges.length ? (variant === 'dim' ? 1 - 0.58 * settle : variant === 'grow' ? 1 - 0.34 * settle : 1) : 1;
            const swell = key && variant === 'grow' ? settle : 0;
            return <React.Fragment key={column}>
              {column > 0 && ' '}
              <span style={{display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', padding: '0.1em 0.05em 0.18em', margin: '-0.1em -0.05em -0.18em'}}>
                <span style={{display: 'inline-block', color, opacity: clamp01(rise * 1.8) * fade,
                  margin: `0 ${0.09 * swell}em`, WebkitTextStroke: swell ? `${(0.02 * swell).toFixed(4)}em currentColor` : undefined,
                  transform: `translateY(${(1 - rise) * 112}%) scale(${1 + 0.1 * swell})`}}>{word}</span>
              </span>
            </React.Fragment>;
          })}
        </div>)}
      </div>
    </AbsoluteFill>
  </AbsoluteFill>;
};
