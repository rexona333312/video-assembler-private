import React from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {FONT, fitFont, useChannelFonts} from './Fonts';
import {clamp01} from './TextKit';
import {motionEase, useExit, useMotion, useStage, vary} from './Theme';

// split_compare: a clean documentary split over two neighbouring scenes. The first scene opens on the left picture
// full-screen; on the first frame of the second scene the divider drops and the right picture opens (50/50, 60/40
// or 40/60). Captions of up to four words sit at the foot of each side. No AI footage behind; not the retired V1 split code.
// Generated stills (kinds[i] === 'ai_still') never get the archival grade.
const ARCHIVE = 'grayscale(1) sepia(.35) contrast(1.08) brightness(.96)';

const Side = ({file, x, w, height, frame, life, seed, n, archival}) => <div style={{position: 'absolute', left: x, top: 0,
  width: w, height, overflow: 'hidden'}}>
  <Img src={staticFile(file)} style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover',
    filter: archival ? ARCHIVE : undefined,
    // Each side drifts its own way, slowly: the pair reads as two exhibits, not one frame.
    transform: `scale(${1.02 + 0.03 * life}) translateX(${((n ? 1 : -1) * (0.6 + vary(seed, 11 + n)) * life).toFixed(2)}%)`}} />
</div>;

export const SplitCompare = ({left, right, labels = ['', ''], kinds = [], motionParams: p, frameOffset = 0, groupFrames,
  theme: themeName}) => {
  useChannelFonts();
  const local = useCurrentFrame();
  const frame = local + frameOffset;
  const {width, height} = useVideoConfig();
  const stage = useStage(), theme = stage.theme, seed = stage.seed;
  const motion = useMotion();
  const out = useExit();
  const k = Math.min(width / 1920, height / 1080);
  const total = Math.max(1, (groupFrames ?? 1) - 1), life = clamp01(frame / total);
  const share = {'50/50': 0.5, '60/40': 0.6, '40/60': 0.4}[p.layout] ?? 0.5;
  const split = p.split_frame;
  const span = motion.hardCut || p.split_frames === 0 ? 0 : Math.max(1, Math.round(p.split_frames / Math.max(1, motion.speed * 0.8)));
  const opening = span === 0 ? (frame >= split ? 1 : 0) : motionEase(clamp01((frame - split) / span));
  // The left picture arrives with the profile (a hard cut is simply there), then yields its share when the split opens.
  const first = motion.hardCut ? 1 : motionEase(clamp01(frame / 10));
  const line = 10 * k;
  const leftW = width - (width - width * share) * opening;
  const rightX = leftW + line;
  const archival = i => Boolean(p.archival) && kinds[i] !== 'ai_still';
  const labelIn = (start) => motion.hardCut ? (frame >= start ? 1 : 0) : motionEase(clamp01((frame - start) / 12));
  const caption = (text, x, w, start, align) => text ? <div style={{position: 'absolute', left: x + 48 * k, width: w - 96 * k,
    bottom: 64 * k, textAlign: align, opacity: labelIn(start) * (1 - out),
    transform: `translateY(${(1 - labelIn(start)) * 20 * k}px)`}}>
    <span style={{display: 'inline-block', padding: `${10 * k}px ${18 * k}px`, background: theme.block, color: '#fff',
      fontFamily: FONT.ui, fontWeight: 500, fontSize: fitFont(text, 40 * k, w - 140 * k, 'ui'), lineHeight: 1.18,
      borderBottom: `${4 * k}px solid ${theme.accent}`, boxShadow: `0 ${8 * k}px ${22 * k}px rgba(0,0,0,.4)`}}>{text}</span>
  </div> : null;

  return <AbsoluteFill style={{background: theme.mat, overflow: 'hidden'}}>
    <div style={{position: 'absolute', inset: 0, opacity: first * (1 - out)}}>
      <Side file={left} x={0} w={leftW} height={height} frame={frame} life={life} seed={seed} n={0} archival={archival(0)} />
      {opening > 0 && <div style={{position: 'absolute', left: rightX, top: 0, width: width - rightX, height,
        overflow: 'hidden'}}>
        <Side file={right} x={0} w={width - width * share - line} height={height} frame={frame} life={life} seed={seed} n={1}
          archival={archival(1)} />
      </div>}
      {opening > 0 && <>
        {/* The hard divider: a full-height bar in the theme accent with thin keylines. */}
        <div style={{position: 'absolute', left: leftW, top: 0, width: line, height: height * (span === 0 ? 1 : clamp01(opening * 1.4)),
          background: theme.accent, borderLeft: `${2 * k}px solid ${theme.matInk}`, borderRight: `${2 * k}px solid ${theme.matInk}`,
          boxSizing: 'border-box', boxShadow: `0 0 ${18 * k}px rgba(0,0,0,.6)`}} />
        {/* Before → after: a small badge on the divider gives the reading direction. */}
        {p.mode === 'before_after' && <div style={{position: 'absolute', left: leftW + line / 2 - 30 * k, top: height / 2 - 30 * k,
          width: 60 * k, height: 60 * k, borderRadius: '50%', background: theme.accent, color: theme.accentInk,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transform: `scale(${labelIn(split + 2)})`}}>
          <svg viewBox="0 0 24 24" width={30 * k} height={30 * k}><path d="M3 12 H19 M13 6 L19 12 L13 18" fill="none" stroke="currentColor"
            strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>}
      </>}
      {caption(labels[0], 0, leftW, Math.min(8, split - 4), 'left')}
      {opening > 0 && caption(labels[1], rightX, width - rightX, split + Math.max(4, span - 2), 'right')}
    </div>
  </AbsoluteFill>;
};
