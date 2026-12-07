import React from 'react';
import {AbsoluteFill, Easing, Img, Video, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {DISPLAY_SCALE, FONT, fitFont, useChannelFonts} from './Fonts';
import {EASE_OUT, EASE_PEN, MarkerStroke, RisingWords, fitLines, measureText, strokeProgress} from './TextKit';
import {Exit, pick, useSeed, useTheme, VintageBackdrop} from './Theme';
import {nextComponents} from './NextReferenceScene';
import {lateComponents} from './LateReferenceScene';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
const progress = (f, start, duration, easing = Easing.out(Easing.cubic)) =>
  interpolate(f, [start, start+duration], [0, 1], {...clamp, easing});
const mediaStyle = {width: '100%', height: '100%', objectFit: 'cover'};
const Backdrop = ({picture, isVideo, style = {}}) => isVideo
  ? <Video src={staticFile(picture)} muted loop style={{...mediaStyle, ...style}} />
  : <Img src={staticFile(picture)} style={{...mediaStyle, ...style}} />;
const Vignette = ({opacity = 1}) => <AbsoluteFill style={{opacity,
  background: 'radial-gradient(ellipse at center, transparent 15%, rgba(0,0,0,.75) 100%)'}} />;

const Chapter = ({picture, isVideo, p, f, groupFrames = 150}) => {
  const seed = useSeed();
  const text = p.text.toLowerCase(), size = fitFont(text, 132 * DISPLAY_SCALE, 1520);
  // A large numeral sits behind the title: `number` if given, otherwise the first number in the text.
  const numeral = p.number ?? (text.match(/\d+/) ?? [null])[0];
  const reveal = p.reveal ?? pick(seed, ['words', 'letters']);
  const letters = Array.from(text);
  const count = text.split(/\s+/).length;
  const dim = progress(f, 0, p.arrival_frames);
  const life = progress(f, 0, Math.max(1, groupFrames - 1), Easing.linear);
  const underline = progress(f, p.underline_start, p.underline_frames, EASE_PEN);
  return <AbsoluteFill>
    <AbsoluteFill style={{transform: `scale(${1.03 + .05 * life})`}}>
      <Backdrop picture={picture} isVideo={isVideo} style={{filter: `brightness(${.9 - .28 * dim})`}} />
    </AbsoluteFill>
    <Vignette opacity={.3 + .5 * dim} />
    {numeral != null && <AbsoluteFill style={{alignItems: 'flex-end', justifyContent: 'center', overflow: 'hidden', paddingRight: 150}}>
      <div style={{fontSize: 600, lineHeight: 1, color: '#fff', opacity: .2 * dim, letterSpacing: '-0.03em',
        transform: `translateY(${(1 - progress(f, 0, p.arrival_frames * 2, EASE_OUT)) * 90 - 20}px) scale(${1 + .1 * life})`}}>{numeral}</div>
    </AbsoluteFill>}
    <Exit to="up" style={{display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
      <div style={{position: 'relative', color: '#fff', fontSize: size, whiteSpace: 'nowrap', letterSpacing: '0.006em',
        textShadow: '0 3px 4px rgba(0,0,0,.6), 0 10px 34px rgba(0,0,0,.55)', transform: `scale(${1 + .06 * life})`}}>
        {reveal === 'letters'
          ? <span style={{display: 'inline-block', overflow: 'hidden', padding: '0.08em 0.03em 0.16em', margin: '-0.08em -0.03em -0.16em', verticalAlign: 'top'}}>
            {letters.map((char, i) => <span key={i} style={{display: 'inline-block', whiteSpace: 'pre',
              transform: `translateY(${(1 - progress(f, i * Math.min(1.2, p.arrival_frames / letters.length), p.arrival_frames, EASE_OUT)) * 112}%)`}}>{char}</span>)}
          </span>
          : <RisingWords text={text} frame={f} duration={p.arrival_frames} stagger={Math.min(3, p.arrival_frames / count)} />}
        <div style={{position: 'absolute', left: 0, right: 0, bottom: '-0.24em', height: '0.13em'}}>
          <MarkerStroke fill progress={underline} seed={text.length} width={measureText(text, size)} height={size * .13}
            />
        </div>
      </div>
    </Exit>
  </AbsoluteFill>;
};

const DateCounter = ({picture, isVideo, p, f}) => {
  const theme = useTheme();
  const arrival = progress(f, 0, p.arrival_frames, EASE_OUT);
  const line = progress(f, 0, p.line_frames, EASE_OUT);
  const text = progress(f, p.arrival_frames*.5, p.arrival_frames*.5);
  const count = progress(f, p.count_start, p.count_frames, Easing.inOut(Easing.cubic));
  const exact = (p.from_year ?? p.year)+((p.year)-(p.from_year ?? p.year))*count;
  const value = Math.ceil(exact), fraction = value-exact;
  const counting = count > 0 && count < 1;
  const size = Math.round(176 * DISPLAY_SCALE), spacing = 46;
  // The ruler under the year travels with the count, so the number is read off a moving scale.
  const shift = ((exact * spacing) % spacing + spacing) % spacing;
  return <AbsoluteFill>
    <Backdrop picture={picture} isVideo={isVideo} style={{filter: `brightness(${1-arrival*.36})`}} />
    <Vignette opacity={arrival} />
    <Exit to="down">
    <div style={{position: 'absolute', left: 270, top: 440, width: 1380, height: 60, overflow: 'hidden',
      clipPath: `inset(0 ${(1 - line) * 50}% 0 ${(1 - line) * 50}%)`}}>
      {Array.from({length: 33}, (_, i) => {
        const x = i * spacing - shift, major = (Math.floor(exact) - 15 + i) % 5 === 0;
        return <div key={i} style={{position: 'absolute', left: x, bottom: 14, width: 2, height: major ? 30 : 15,
          background: '#fff', opacity: major ? .9 : .5}} />;
      })}
    </div>
    <div style={{position: 'absolute', left: 270, top: 486, width: 1380, height: 2, background: '#fff',
      transform: `scaleX(${line})`, transformOrigin: 'center'}} />
    <div style={{position: 'absolute', left: 960-11, top: 486-10, width: 22, height: 22, background: theme.accent,
      transform: `rotate(45deg) scale(${arrival})`, boxShadow: '0 0 0 3px #fff'}} />
    <div style={{position: 'absolute', top: 520, left: 460, width: 1000, height: size,
      overflow: 'hidden', textAlign: 'center', color: '#fff', fontSize: size, opacity: text, letterSpacing: '0.01em', fontVariantNumeric: 'tabular-nums',
      transform: `translateY(${(1 - arrival) * 26}px)`, textShadow: '0 4px 6px rgba(0,0,0,.55), 0 12px 40px rgba(0,0,0,.5)'}}>
      <div style={{transform: `translateY(${-fraction*size}px)`}}>
        <div style={{height: size, lineHeight: `${size}px`}}>{value}</div>
        {counting && <div style={{height: size, lineHeight: `${size}px`}}>{value-1}</div>}
      </div>
    </div>
    </Exit>
  </AbsoluteFill>;
};

const Statement = ({picture, isVideo, p, f}) => {
  const theme = useTheme();
  const text = p.text.toLowerCase();
  const {fontSize: size, lines} = fitLines(text, 96 * DISPLAY_SCALE, 1180, 3);
  const widths = lines.map(line => measureText(line, size));
  const arrival = progress(f, 0, p.arrival_frames, EASE_OUT);
  const reveal = strokeProgress(progress(f, p.reveal_start, p.reveal_frames, Easing.linear), widths);
  const highlight = strokeProgress(progress(f, p.highlight_start, p.highlight_frames, Easing.linear), widths);
  const upper = progress(f, p.reveal_start, p.reveal_frames+6, EASE_PEN);
  const lower = progress(f, p.reveal_start+p.reveal_frames, Math.max(1,p.highlight_frames-p.reveal_frames), EASE_PEN);
  return <AbsoluteFill style={{background: '#0b0b0b'}}>
    <AbsoluteFill style={{background: theme.surface, transform: `translateY(${(1-arrival)*480}px)`}}>
      <VintageBackdrop />
      <AbsoluteFill style={{opacity: .065, transform: 'translateX(180px) scale(1.1)'}}><Backdrop picture={picture} isVideo={isVideo} style={{filter: 'grayscale(1)'}} /></AbsoluteFill>
      <Exit to="left" style={{display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <div style={{position: 'relative', width: 1280, textAlign: 'left'}}>
          <div style={{height: 5, background: '#f4eee3', transform: `scaleX(${upper})`, transformOrigin: 'left'}} />
          <div style={{margin: '30px 0', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', transform: 'rotate(-.8deg)'}}>
            {lines.map((line, i) => <div key={i} style={{position: 'relative', marginTop: i ? '-0.04em' : 0, padding: '0.1em 0.3em 0.14em',
              color: '#fff', fontSize: size, lineHeight: 1.1, whiteSpace: 'nowrap', background: theme.block,
              clipPath: `inset(-10px ${(1-reveal[i])*102}% -10px -10px)`, textShadow: '0 2px 4px rgba(0,0,0,.35)'}}>
              <span style={{position: 'relative', display: 'block', clipPath: `polygon(${-4 + 110 * highlight[i]}% -30%, 130% -30%, 130% 130%, ${-7 + 110 * highlight[i]}% 130%)`}}>{line}</span>
              <span style={{position: 'absolute', inset: 0, padding: 'inherit', color: theme.accentText,
                clipPath: `polygon(-30% -30%, ${-4 + 110 * highlight[i]}% -30%, ${-7 + 110 * highlight[i]}% 130%, -30% 130%)`}}>{line}</span>
            </div>)}
          </div>
          <div style={{height: 5, background: '#f4eee3', transform: `scaleX(${lower})`, transformOrigin: 'left'}} />
        </div>
      </Exit>
    </AbsoluteFill>
  </AbsoluteFill>;
};

const Evidence = ({left, right, labels, p, f}) => {
  const arrival = progress(f, p.arrival_start, p.arrival_frames);
  const label = progress(f, p.label_start, 10);
  return <AbsoluteFill>
    <VintageBackdrop />
    {[left, right].map((source, i) => <React.Fragment key={i}>
      <div style={{position: 'absolute', left: [180,1020][i], top: 274, width: 720, height: 426,
        boxSizing: 'border-box', border: '24px solid #f7f4f1', boxShadow: '0 16px 45px #0008',
        transform: `scale(${arrival})`, transformOrigin: 'center', opacity: arrival > 0 ? 1 : 0}}>
        <Backdrop picture={source} style={{filter: p.archival ? 'grayscale(1)' : undefined}} />
      </div>
      <div style={{position: 'absolute', left: [279,1119][i], top: 732+(1-label)*18, width: 522, height:74,
        padding: '0 20px', lineHeight:'74px', boxSizing: 'border-box', textAlign: 'center', color: '#fff', background: '#bf1530',
        opacity: label, fontFamily: FONT.ui, fontWeight: 500, fontSize: fitFont(labels[i].toLowerCase(), 54, 482, 'ui')}}>{labels[i].toLowerCase()}</div>
    </React.Fragment>)}
  </AbsoluteFill>;
};

export const ReferenceScene = ({variant, motionParams: p, frameOffset = 0, archivePhoto = false, ...props}) => {
  useChannelFonts();
  const f = useCurrentFrame()+frameOffset;
  const components = {chapter_heading: Chapter, date_countback: DateCounter,
    editorial_statement: Statement, paired_evidence: Evidence, ...nextComponents, ...lateComponents};
  const Component = components[variant];
  if (!Component) throw new Error(`Unknown reference template: ${variant}`);
  const framePhoto = archivePhoto && ['object_pointer', 'detail_callouts', 'corner_section'].includes(variant);
  const enter = framePhoto ? progress(f, 3, 13) : 1;
  const scene = <Component {...props} p={p} f={f} archivePhoto={archivePhoto} />;
  return <AbsoluteFill style={{fontFamily: FONT.display, fontWeight: 700, letterSpacing: '0.01em', overflow: 'hidden'}}>
    {framePhoto ? <><VintageBackdrop />
      <AbsoluteFill style={{transform: `translateY(${(1 - enter) * 65}px) scale(.84)`, opacity: enter,
        outline: '10px solid #e9e4dc', boxShadow: '0 26px 75px #0009', overflow: 'hidden'}}>{scene}</AbsoluteFill>
    </> : scene}
  </AbsoluteFill>;
};
