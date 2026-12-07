import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig, interpolate, Easing} from 'remotion';
import {FONT, useChannelFonts} from './Fonts';
import {EASE_OUT, LabelBar, PRINT_SHADOW, clamp01} from './TextKit';
import {Exit, useTheme, VintageBackdrop} from './Theme';

// Three layouts share one ruler:
//   default            the ruler scrolls sideways to `year`, then the print and its label appear
//   layout: 'vertical' the ruler runs down the left side and the print sits beside it
//   events: [...]      several {year, label} entries are marked one after another on a fixed scale
const opts = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};

const timelineInk = '#f4eee3';
const Surface = ({life}) => <VintageBackdrop style={{transform: `scale(${1.04 + .03 * life})`}} />;

const Print = ({picture, left, top, width, height, edge, reveal, life, k, theme, cover}) =>
  <div style={{position: 'absolute', left, top: top + (1 - reveal) * 60 * k, width, height, opacity: clamp01(reveal * 2.2), padding: edge,
    boxSizing: 'border-box', background: theme.paper, borderRadius: 6 * k, boxShadow: PRINT_SHADOW,
    transform: `rotate(${-1.2 - 3 * (1 - reveal)}deg) scale(${.96 + .04 * reveal + .02 * life})`}}>
    <Img src={staticFile(picture)} style={{display: 'block', width: '100%', height: '100%', objectFit: cover ? 'cover' : 'contain', borderRadius: 2 * k}} />
  </div>;

// Largest print with the picture's proportions inside a box.
const printSize = (pictureWidth, pictureHeight, boxWidth, boxHeight, edge) => {
  const fit = pictureWidth && pictureHeight ? Math.min(boxWidth / pictureWidth, boxHeight / pictureHeight) : 0;
  return fit ? [pictureWidth * fit + edge * 2, pictureHeight * fit + edge * 2, true] : [boxWidth, boxHeight, false];
};

const Events = ({events, scrollFrames = 60}) => {
  const theme = useTheme();
  const frame = useCurrentFrame();
  const {width, height, fps, durationInFrames} = useVideoConfig();
  const k = width / 1920, tempo = fps / 30, ink = timelineInk;
  const life = clamp01(frame / Math.max(1, durationInFrames - 1));
  const sorted = [...events].sort((a, b) => a.year - b.year);
  const first = sorted[0].year, last = sorted[sorted.length - 1].year, span = Math.max(1, last - first);
  const left = width * .11, right = width * .89, axis = height * .52;
  const at = year => left + (right - left) * (year - first) / span;
  const draw = interpolate(frame, [0, 18 * tempo], [0, 1], {...opts, easing: EASE_OUT});
  // The playhead reaches every event at an even pace over `scrollFrames`.
  const head = interpolate(frame, [10 * tempo, 10 * tempo + scrollFrames], [0, 1], {...opts, easing: Easing.inOut(Easing.sin)});
  const step = Math.max(1, Math.ceil(span / 12));
  return <AbsoluteFill style={{backgroundColor: theme.surface, overflow: 'hidden', fontFamily: FONT.mono, fontWeight: 500, color: ink}}>
    <Surface life={life} />
    <Exit to="down">
      <div style={{position: 'absolute', left, top: axis, width: right - left, height: 4 * k, background: ink,
        transform: `scaleX(${draw})`, transformOrigin: 'left center'}} />
      {Array.from({length: Math.floor(span / step) + 1}, (_, i) => first + i * step).map(year =>
        <div key={year} style={{position: 'absolute', left: at(year) - 1 * k, top: axis - 14 * k, width: 2 * k, height: 14 * k,
          background: ink, opacity: .5 * clamp01((draw * (right - left) - (at(year) - left)) / (40 * k) + 1)}} />)}
      <div style={{position: 'absolute', left: left + (right - left) * head - 2 * k, top: axis - 46 * k, width: 4 * k, height: 96 * k,
        background: theme.accent, opacity: draw}} />
      {sorted.map((event, i) => {
        const reach = (event.year - first) / span;
        const start = 10 * tempo + scrollFrames * (sorted.length < 2 ? 0 : i / (sorted.length - 1));
        const pop = interpolate(frame, [start, start + 14 * tempo], [0, 1], {...opts, easing: EASE_OUT});
        const above = i % 2 === 0, x = at(event.year);
        return <React.Fragment key={i}>
          <div style={{position: 'absolute', left: x - 13 * k, top: axis - 11 * k, width: 26 * k, height: 26 * k, background: theme.accent,
            boxShadow: `0 0 0 ${4 * k}px ${theme.surface}`, transform: `rotate(45deg) scale(${pop})`}} />
          <div style={{position: 'absolute', left: x - 1.5 * k, top: above ? axis - 96 * k : axis + 30 * k, width: 3 * k, height: 66 * k,
            background: ink, opacity: .55, transform: `scaleY(${pop})`, transformOrigin: above ? 'bottom' : 'top'}} />
          <div style={{position: 'absolute', left: x - 260 * k, width: 520 * k, textAlign: 'center',
            [above ? 'bottom' : 'top']: above ? height - axis + 108 * k : axis + 108 * k,
            opacity: clamp01(pop * 2), transform: `translateY(${(above ? 1 : -1) * (1 - pop) * 26 * k}px)`}}>
            <div style={{fontSize: 84 * k, lineHeight: 1, letterSpacing: '-0.02em'}}>{event.year}</div>
            <div style={{marginTop: 14 * k, fontFamily: FONT.ui, fontWeight: 500, fontSize: 32 * k, lineHeight: 1.15, transform: `rotate(${i % 2 ? 1 : -1}deg)`}}>
              <LabelBar frame={frame} start={start + 5 * tempo} tempo={tempo}>{String(event.label ?? '').toLowerCase()}</LabelBar>
            </div>
          </div>
        </React.Fragment>;
      })}
    </Exit>
  </AbsoluteFill>;
};

export const HistoryTimeline = props => {
  useChannelFonts();
  if (Array.isArray(props.events) && props.events.length) return <Events {...props} />;
  return <Ruler {...props} />;
};

const Ruler = ({picture, pictureWidth, pictureHeight, year, fromYear, label, scrollFrames, layout}) => {
  const theme = useTheme();
  const frame = useCurrentFrame();
  const {width, height, fps, durationInFrames} = useVideoConfig();
  const k = width / 1920, tempo = fps / 30, ink = timelineInk;
  const vertical = layout === 'vertical';
  const t = interpolate(frame, [0, scrollFrames], [0, 1], {...opts, easing: Easing.inOut(Easing.cubic)});
  const current = fromYear + (year - fromYear) * t;
  const base = Math.floor(current);
  const reveal = interpolate(frame, [scrollFrames + 3, scrollFrames + 24], [0, 1], {...opts, easing: EASE_OUT});
  const life = clamp01(frame / Math.max(1, durationInFrames - 1));
  const edge = 14 * k;
  const years = Array.from({length: 13}, (_, i) => base - 6 + i).filter(y => y >= 1 && y <= 9999);

  if (vertical) {
    const spacing = height / 5.2, axis = width * .2, centre = height / 2;
    const [printWidth, printHeight, cover] = printSize(pictureWidth, pictureHeight, width * .5, height * .6, edge);
    const printLeft = width * .36 + (width * .56 - printWidth) / 2;
    return <AbsoluteFill style={{backgroundColor: theme.surface, overflow: 'hidden', fontFamily: FONT.mono, fontWeight: 500}}>
      <Surface life={life} />
      <div style={{position: 'absolute', left: axis, top: 0, width: 4 * k, height: '100%', background: ink}} />
      {years.map(y => {
        const pos = centre + (y - current) * spacing;
        const emphasis = Math.max(0, 1 - Math.abs(y - current));
        return <React.Fragment key={y}>
          {[0, .25, .5, .75].map(offset => {
            const long = offset === 0 ? 40 : offset === .5 ? 24 : 13;
            return <div key={offset} style={{position: 'absolute', top: pos + offset * spacing - 1.5 * k, left: axis - long * k,
              width: long * k, height: (offset ? 2 : 3) * k, background: ink, opacity: offset === 0 ? 1 : .6}} />;
          })}
          <div style={{position: 'absolute', left: axis + 34 * k, top: pos, transform: `translateY(-50%) scale(${1 + .9 * emphasis})`,
            transformOrigin: 'left center', fontSize: width * .026, color: ink, opacity: .34 + .66 * emphasis}}>{y}</div>
        </React.Fragment>;
      })}
      <div style={{position: 'absolute', left: axis - 62 * k, top: centre - 1.5 * k, width: 62 * k, height: 3 * k, background: theme.accent}} />
      <div style={{position: 'absolute', left: axis - 100 * k, top: centre, width: width * .024, height: width * .024, background: theme.accent,
        transform: 'translate(-50%, -50%) rotate(45deg)', boxShadow: '3px 3px 0 rgba(0,0,0,.2)'}} />
      <Exit to="right">
        <Print picture={picture} left={printLeft} top={height * .12 + (height * .6 - printHeight) / 2} width={printWidth} height={printHeight}
          edge={edge} reveal={reveal} life={life} k={k} theme={theme} cover={cover} />
        <div style={{position: 'absolute', top: height * .8, left: width * .36, width: width * .56, textAlign: 'center',
          fontFamily: FONT.ui, fontWeight: 500, fontSize: width * .024, lineHeight: 1.15, transform: 'rotate(-1.2deg)'}}>
          <LabelBar frame={frame} start={scrollFrames + 10 * tempo} tempo={tempo}>{label.toLowerCase()}</LabelBar>
        </div>
      </Exit>
    </AbsoluteFill>;
  }

  const spacing = width / 7, axis = height * .69;
  const [printWidth, printHeight, cover] = printSize(pictureWidth, pictureHeight, width * .46, height * .45, edge);
  return <AbsoluteFill style={{backgroundColor: theme.surface, overflow: 'hidden', fontFamily: FONT.mono, fontWeight: 500}}>
    <Surface life={life} />
    <div style={{position: 'absolute', top: axis, width: '100%', height: 4 * k, background: ink}} />
    {years.map(y => {
      const x = width / 2 + (y - current) * spacing;
      const emphasis = Math.max(0, 1 - Math.abs(y - current));
      return <React.Fragment key={y}>
        {[0, .25, .5, .75].map(offset => {
          const tall = offset === 0 ? 40 : offset === .5 ? 24 : 13;
          return <div key={offset} style={{position: 'absolute', left: x + offset * spacing - 1.5 * k, top: axis - tall * k,
            height: tall * k, width: (offset ? 2 : 3) * k, background: ink, opacity: offset === 0 ? 1 : .6}} />;
        })}
        <div style={{position: 'absolute', left: x, top: height * .715, transform: `translateX(-50%) scale(${1 + .55 * emphasis})`,
          transformOrigin: 'center top', fontSize: width * .026, color: ink, opacity: .34 + .66 * emphasis}}>{y}</div>
      </React.Fragment>;
    })}
    <div style={{position: 'absolute', left: width / 2 - 1.5 * k, top: axis - 58 * k, width: 3 * k, height: 58 * k, background: theme.accent}} />
    <div style={{position: 'absolute', left: width / 2, top: height * .85,
      width: width * .03, height: width * .03, background: theme.accent,
      borderRadius: '0 0 25% 0', transform: 'translateX(-50%) rotate(45deg)', boxShadow: '3px 3px 0 rgba(0,0,0,.2)'}} />
    <Exit to="up">
      <Print picture={picture} left={(width - printWidth) / 2} top={height * .07 + (height * .45 - printHeight) / 2} width={printWidth} height={printHeight}
        edge={edge} reveal={reveal} life={life} k={k} theme={theme} cover={cover} />
      <div style={{position: 'absolute', top: height * .565, left: 0, right: 0, textAlign: 'center',
        fontFamily: FONT.ui, fontWeight: 500, fontSize: width * .024, lineHeight: 1.15, transform: 'rotate(-1.2deg)'}}>
        <LabelBar frame={frame} start={scrollFrames + 10 * tempo} tempo={tempo}>{label.toLowerCase()}</LabelBar>
      </div>
    </Exit>
  </AbsoluteFill>;
};
