import React from 'react';
import {AbsoluteFill, Easing, Img, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {useCoolvetica, fitFont} from './Fonts';
import {clamp01} from './TextKit';
import {CreditLine} from './PhotoStill';
import {motionEase, pick, useExit, useMotion, useStage, vary, VintageBackdrop} from './Theme';

// photo_dissection: one real photo or document fills the screen on the theme's own surface (no AI footage behind it).
// The camera pushes in to the focus box, a thin frame / circle / underline marks the detail, a leader line carries the
// eye to a 2–5 word factual tag, and a small cleaned credit sits in the corner.
// Dark themes and the neutral one sit on a dark mat; the field-notebook theme (paleo) on its textured paper.
const GROUND = {neutral: 'dark', horror: 'dark', paleo: 'paper', celebrity: 'dark'};
const TAG_FACE = {neutral: 'coolvetica', horror: '"special elite"', paleo: '"special elite"', celebrity: 'coolvetica'};
const CAMERA = Easing.bezier(0.45, 0, 0.15, 1);

export const DissectionScene = ({picture, pictureWidth = 1600, pictureHeight = 1000, motionParams: p, theme: themeName}) => {
  useCoolvetica();
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const stage = useStage(), theme = stage.theme, seed = stage.seed;
  const motion = useMotion();
  const out = useExit();
  const k = Math.min(width / 1920, height / 1080);
  const ground = p.ground && p.ground !== 'theme' ? p.ground : GROUND[themeName] ?? 'dark';
  const dark = ground === 'dark';
  const ink = dark ? theme.matInk : theme.frameInk;

  // The photo, contained in 84 % of the frame.
  const fit = Math.min(width * 0.84 / pictureWidth, height * 0.84 / pictureHeight);
  const w = pictureWidth * fit, h = pictureHeight * fit;
  const [bx, by, bw, bh] = p.focus_box;
  const cx = width / 2, cy = height / 2;
  const focus = [(bx + bw / 2 - 0.5) * w, (by + bh / 2 - 0.5) * h];
  // Push-in: the detail fills about half the frame, the camera lands it beside the tag, never past the photo edge.
  const zoomTo = p.push_zoom ?? Math.max(1.15, Math.min(3.2, Math.min(width * 0.5 / (bw * w), height * 0.52 / (bh * h))));
  const tagSide = p.tag_side ?? (bx + bw / 2 > 0.55 ? 'left' : bx + bw / 2 < 0.45 ? 'right' : pick(seed, ['left', 'right'], 3));
  const landX = cx + (tagSide === 'right' ? -1 : 1) * width * 0.12;
  const landY = cy;
  const arrive = motion.hardCut ? 1 : motionEase(clamp01(frame / p.arrival_frames));
  const travel = motion.hardCut ? (frame >= p.push_start ? 1 : 0)
    : CAMERA(clamp01((frame - p.push_start) / Math.max(1, p.push_frames)));
  // Where the camera ends: the detail on its landing point, but a photo wider (taller) than the frame never shows its edge.
  const keep = (target, size, frameSize, centre) => size * zoomTo < frameSize ? target
    : Math.min(size * zoomTo / 2 - centre, Math.max(frameSize - centre - size * zoomTo / 2, target));
  const endX = keep(landX - cx - zoomTo * focus[0], w, width, cx), endY = keep(landY - cy - zoomTo * focus[1], h, height, cy);
  const z = 1 + (zoomTo - 1) * travel;
  const tx = endX * travel, ty = endY * travel;
  // Slow breathing of the held frame: 1–2 % creep, seeded direction.
  const creep = 1 + (0.012 + vary(seed, 9) * 0.008) * clamp01(frame / 300);

  // Focus box in screen coordinates (strokes stay thin at any zoom).
  const screen = (u, v) => [cx + tx + z * creep * (u - 0.5) * w, cy + ty + z * creep * (v - 0.5) * h];
  const [x0, y0] = screen(bx, by), [x1, y1] = screen(bx + bw, by + bh);
  const mark = motion.hardCut ? (frame >= p.mark_start ? 1 : 0) : motionEase(clamp01((frame - p.mark_start) / p.mark_frames));
  const tagIn = motion.hardCut ? (frame >= p.tag_start ? 1 : 0) : motionEase(clamp01((frame - p.tag_start) / p.tag_frames));
  const spot = 0.5 * clamp01((frame - p.push_start) / Math.max(1, p.push_frames)) * (dark ? 1 : 0.7);
  const stroke = 4 * k, color = theme.accent;
  const pad = 10 * k;
  const rx0 = x0 - pad, ry0 = y0 - pad, rw = x1 - x0 + 2 * pad, rh = y1 - y0 + 2 * pad;
  const perimeter = 2 * (rw + rh);
  const kind = p.mark ?? 'frame';

  // Tag beside the box with a leader line from the box edge.
  const tagW = width * 0.27;
  const tagX = tagSide === 'right' ? Math.min(width - tagW - 70 * k, x1 + 90 * k) : Math.max(70 * k, x0 - 90 * k - tagW);
  const tagY = Math.min(height - 190 * k, Math.max(120 * k, (y0 + y1) / 2 - 40 * k));
  const fromX = tagSide === 'right' ? x1 + pad : x0 - pad, fromY = (y0 + y1) / 2;
  const toX = tagSide === 'right' ? tagX : tagX + tagW, toY = tagY + 40 * k;
  const lead = clamp01((mark - 0.5) * 2);
  const face = TAG_FACE[themeName] ?? 'coolvetica';
  const text = String(p.tag);
  const size = fitFont(text, 54 * k, tagW - 40 * k, face.replace(/"/g, ''));

  return <AbsoluteFill style={{background: dark ? theme.mat : theme.frameSurface, overflow: 'hidden'}}>
    {dark ? <>
      <AbsoluteFill style={{transform: 'scale(1.06)', filter: 'blur(3px)', opacity: 0.55}}><VintageBackdrop /></AbsoluteFill>
      <AbsoluteFill style={{background: theme.mat, opacity: 0.7}} />
    </> : <>
      {/* Textured ground: the theme's paper stock with only a faint trace of the backdrop, never a busy collage. */}
      <AbsoluteFill style={{background: theme.archivePaper ?? theme.paper}} />
      <AbsoluteFill style={{opacity: 0.12, mixBlendMode: 'multiply', filter: 'grayscale(1) blur(2px)'}}><VintageBackdrop /></AbsoluteFill>
    </>}
    <AbsoluteFill style={{background: 'radial-gradient(ellipse 80% 80% at 50% 50%, rgba(0,0,0,0) 45%, rgba(0,0,0,.5) 100%)'}} />
    <div style={{position: 'absolute', left: cx - w / 2, top: cy - h / 2, width: w, height: h, opacity: arrive * (1 - out),
      transform: `translate(${tx}px, ${ty}px) scale(${z * creep * (0.97 + 0.03 * arrive)})`, transformOrigin: '50% 50%',
      boxShadow: `0 ${20 * k}px ${70 * k}px rgba(0,0,0,.55)`, outline: dark ? undefined : `${2 * k}px solid ${theme.frameInk}22`}}>
      <Img src={staticFile(picture)} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}} />
    </div>
    {/* Spotlight: the rest of the photo steps back while the detail stays lit. */}
    {spot > 0 && <div style={{position: 'absolute', left: rx0, top: ry0, width: rw, height: rh,
      boxShadow: `0 0 0 ${4000 * k}px rgba(0,0,0,${(spot * (1 - out)).toFixed(3)})`, borderRadius: kind === 'circle' ? '50%' : 0}} />}
    <svg width={width} height={height} style={{position: 'absolute', inset: 0, opacity: 1 - out}}>
      {kind === 'frame' && <rect x={rx0} y={ry0} width={rw} height={rh} fill="none" stroke={color} strokeWidth={stroke}
        strokeDasharray={perimeter} strokeDashoffset={perimeter * (1 - mark)} />}
      {kind === 'circle' && <ellipse cx={rx0 + rw / 2} cy={ry0 + rh / 2} rx={rw * 0.56} ry={rh * 0.6} fill="none" stroke={color}
        strokeWidth={stroke * 1.2} strokeDasharray={Math.PI * (rw + rh)} strokeDashoffset={Math.PI * (rw + rh) * (1 - mark)}
        transform={`rotate(${-90 + vary(seed, 4) * 20} ${rx0 + rw / 2} ${ry0 + rh / 2})`} />}
      {kind === 'underline' && <line x1={rx0} y1={ry0 + rh + 6 * k} x2={rx0 + rw * mark} y2={ry0 + rh + 6 * k} stroke={color}
        strokeWidth={stroke * 1.6} strokeLinecap="round" />}
      {lead > 0 && <line x1={fromX} y1={fromY} x2={fromX + (toX - fromX) * lead} y2={fromY + (toY - fromY) * lead}
        stroke={color} strokeWidth={2 * k} />}
      {lead > 0 && <circle cx={fromX} cy={fromY} r={5 * k} fill={color} />}
    </svg>
    <div style={{position: 'absolute', left: tagX, top: tagY, width: tagW, opacity: tagIn * (1 - out),
      transform: `translateX(${(1 - tagIn) * (tagSide === 'right' ? 24 : -24) * k}px)`,
      textAlign: tagSide === 'right' ? 'left' : 'right'}}>
      <span style={{display: 'inline-block', padding: `${12 * k}px ${20 * k}px`, background: dark ? theme.accent : theme.block,
        color: dark ? theme.accentInk : '#fff', fontFamily: face, fontSize: size, lineHeight: 1.1,
        letterSpacing: face === 'coolvetica' ? '.01em' : '.04em', boxShadow: `0 ${8 * k}px ${24 * k}px rgba(0,0,0,.35)`}}>{text}</span>
    </div>
    <CreditLine text={p.credit} color={ink} k={k} align="right"
      style={{position: 'absolute', right: 34 * k, bottom: 26 * k, opacity: arrive * (1 - out)}} />
  </AbsoluteFill>;
};
