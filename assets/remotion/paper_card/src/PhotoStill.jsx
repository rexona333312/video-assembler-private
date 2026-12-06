import React from 'react';
import {AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {useCoolvetica} from './Fonts';
import {EASE_OUT, clamp01, fitLines} from './TextKit';
import {pick, useStage, vary, VintageBackdrop} from './Theme';

// Clean presentations of a real photo without a scene template. No paper print, no flight:
//   dark_mat        — the photo on the theme's surface, darkened to a mat, slow push-in.
//   editorial_frame — a strict keyline frame on the theme's flat surface, photo off-centre, title and credit set beside it.
// Orientation decides the layout; the seed picks side and drift so neighbouring photos differ.

// Small credit line: archive, author or owning domain. Never a web-page title.
export const CreditLine = ({text, color, k, align = 'left', style}) => text ? <div style={{
  fontFamily: 'coolvetica', fontSize: 22 * k, letterSpacing: '.04em', color, opacity: .72,
  textAlign: align, whiteSpace: 'nowrap', ...style}}>{text}</div> : null;

export const PhotoStill = ({picture, pictureWidth = 1600, pictureHeight = 1000, variant = 'dark_mat', motionParams = {}}) => {
  useCoolvetica();
  const frame = useCurrentFrame();
  const {width, height, durationInFrames, fps} = useVideoConfig();
  const stage = useStage(), theme = stage.theme, seed = stage.seed;
  const k = Math.min(width / 1920, height / 1080);
  const life = durationInFrames <= 1 ? 0 : clamp01(frame / (durationInFrames - 1));
  const arrive = EASE_OUT(clamp01(frame / Math.max(1, Math.min(fps * 0.6, durationInFrames - 1))));
  const title = motionParams.caption_title ?? '';
  const credit = motionParams.photo_credit ?? '';
  const ratio = pictureWidth / pictureHeight;
  const portrait = ratio < 0.9;
  const side = pick(seed, [-1, 1], 5);
  const push = 1 + (0.035 + vary(seed, 6) * 0.025) * life;
  const driftX = (vary(seed, 7) - 0.5) * 24 * k * life;

  if (variant === 'editorial_frame') {
    const hasText = Boolean(title || credit);
    const boxW = width * (hasText ? (portrait ? 0.36 : 0.58) : (portrait ? 0.42 : 0.74));
    const boxH = height * 0.76;
    const fit = Math.min(boxW / pictureWidth, boxH / pictureHeight);
    const w = pictureWidth * fit, h = pictureHeight * fit;
    const centre = hasText ? width / 2 + side * width * (portrait ? 0.14 : 0.1) : width / 2;
    const textW = width * 0.26;
    const textX = side > 0 ? centre - w / 2 - 56 * k - textW : centre + w / 2 + 56 * k;
    const lines = fitLines((title || '').toLowerCase(), 56 * k, textW, 3);
    const keyline = 3 * k, gap = 14 * k;
    return <AbsoluteFill style={{background: theme.frameSurface, overflow: 'hidden'}}>
      <AbsoluteFill style={{opacity: .14}}><VintageBackdrop /></AbsoluteFill>
      <div style={{position: 'absolute', left: centre - w / 2 + driftX, top: height / 2 - h / 2,
        width: w, height: h, opacity: arrive, transform: `translateY(${(1 - arrive) * 18 * k}px)`}}>
        <div style={{position: 'absolute', inset: -gap, border: `${keyline}px solid ${theme.frameInk}`}} />
        <div style={{position: 'absolute', inset: 0, overflow: 'hidden', boxShadow: `0 ${14 * k}px ${40 * k}px rgba(0,0,0,.22)`}}>
          <Img src={staticFile(picture)} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block',
            transform: `scale(${push})`, transformOrigin: `${50 + side * 12}% 50%`}} />
        </div>
      </div>
      {hasText && <div style={{position: 'absolute', left: textX, top: height / 2, width: textW,
        transform: `translateY(-50%) translateY(${(1 - EASE_OUT(clamp01((frame - fps * 0.35) / (fps * 0.6)))) * 22 * k}px)`,
        opacity: clamp01((frame - fps * 0.35) / (fps * 0.5)), textAlign: side > 0 ? 'right' : 'left', color: theme.frameInk}}>
        <div style={{width: 64 * k, height: 6 * k, background: theme.accent, margin: side > 0 ? `0 0 ${22 * k}px auto` : `0 0 ${22 * k}px`}} />
        {lines.lines.map((line, i) => <div key={i} style={{fontFamily: 'coolvetica', fontSize: lines.fontSize, lineHeight: 1.08}}>{line}</div>)}
        <CreditLine text={credit} color={theme.frameInk} k={k} align={side > 0 ? 'right' : 'left'} style={{marginTop: 18 * k}} />
      </div>}
    </AbsoluteFill>;
  }

  // dark_mat
  const boxW = width * (portrait ? 0.5 : 0.8), boxH = height * (title ? 0.74 : 0.82);
  const fit = Math.min(boxW / pictureWidth, boxH / pictureHeight);
  const w = pictureWidth * fit, h = pictureHeight * fit;
  const offsetX = portrait ? side * width * 0.12 : 0;
  const top = (height - h) / 2 - (title ? 30 * k : 0);
  const matOpacity = interpolate(life, [0, 1], [0.62, 0.7]);
  return <AbsoluteFill style={{background: theme.mat, overflow: 'hidden'}}>
    <AbsoluteFill style={{transform: `scale(${1.04 + 0.03 * life})`, filter: 'blur(2px)'}}><VintageBackdrop /></AbsoluteFill>
    <AbsoluteFill style={{background: theme.mat, opacity: matOpacity}} />
    <AbsoluteFill style={{background: 'radial-gradient(ellipse 80% 80% at 50% 48%, rgba(0,0,0,0) 40%, rgba(0,0,0,.55) 100%)'}} />
    <div style={{position: 'absolute', left: (width - w) / 2 + offsetX + driftX, top, width: w, height: h,
      opacity: arrive, transform: `scale(${(0.985 + 0.015 * arrive) * push})`,
      boxShadow: `0 ${18 * k}px ${60 * k}px rgba(0,0,0,.55), 0 0 0 ${1.5 * k}px rgba(255,255,255,.12)`}}>
      <Img src={staticFile(picture)} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}} />
    </div>
    {(title || credit) && <div style={{position: 'absolute', left: (width - w) / 2 + offsetX, top: top + h + 26 * k, width: w,
      display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', color: theme.matInk,
      opacity: clamp01((frame - fps * 0.4) / (fps * 0.5))}}>
      <div style={{fontFamily: 'coolvetica', fontSize: 34 * k, letterSpacing: '.01em'}}>
        {title && <span style={{borderLeft: `${5 * k}px solid ${theme.accent}`, paddingLeft: 14 * k}}>{title.toLowerCase()}</span>}
      </div>
      <CreditLine text={credit} color={theme.matInk} k={k} align="right" />
    </div>}
  </AbsoluteFill>;
};
