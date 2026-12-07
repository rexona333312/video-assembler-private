import React, {useEffect, useId, useState} from 'react';
import {AbsoluteFill, Img, Video, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {MOTIONS} from './V2';
import {DISPLAY_SCALE, FONT, useChannelFonts} from './Fonts';
import {EASE_OUT, EASE_PEN, INK, MarkerStroke, RisingWords, clamp01, fitLines} from './TextKit';
import {exitAt, motionEase, pick, useExit, useMotion, useStage, vary, VINTAGE_BACKGROUND, VintageBackdrop} from './Theme';
import {CreditLine} from './PhotoStill';

// A photographic print tossed onto a surface.
//
// Everything is a pure function of the frame number, so any frame can be rendered on its own
// and in any order. One fixed light (upper left) drives the shadow offset and the shading of the
// paper; one slow camera move carries the whole surface, so the
// card and its background stay in the same space.

// Unit direction the card arrives from. Diagonals follow the frame diagonal.
const DIRECTIONS = {
  'top-right': [0.87, -0.49],
  'top-left': [-0.87, -0.49],
  'bottom-right': [0.87, 0.49],
  'bottom-left': [-0.87, 0.49],
  top: [0, -1],
  bottom: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

// Resting skew in degrees: a hand-placed print is never perfectly level.
const REST_ANGLE = {
  'top-right': -1.3, 'top-left': 1.2, 'bottom-right': 1.1, 'bottom-left': -1.2,
  top: 0.8, bottom: -0.9, left: 1.0, right: -1.0,
};

const LIGHT = [0.42, 0.66]; // shadow travel per unit of height, x and y
const SHADOW_RGB = '26, 18, 12';
const lerp = (a, b, t) => a + (b - a) * t;

// Soft shadow of a rounded rectangle without a blur filter: a solid core plus a box-shadow whose
// spread equals its blur, so the falloff is centred on the true outline and has no seam.
const Shadow = ({width, height, radius, blur, alpha, transform}) => {
  const inset = Math.min(blur, Math.min(width, height) / 2 - 1);
  const color = `rgba(${SHADOW_RGB}, ${alpha})`;
  return <div style={{position: 'absolute', left: -width / 2 + inset, top: -height / 2 + inset,
    width: width - inset * 2, height: height - inset * 2, borderRadius: Math.max(0, radius - inset),
    background: color, boxShadow: `0 0 ${blur}px ${inset}px ${color}`, transform}} />;
};

// Mean brightness of the background (0–1), so caption lettering can pick ink or white by itself.
const useLuminance = (source, enabled) => {
  const [value, setValue] = useState(null);
  const [handle] = useState(() => enabled ? delayRender('Reading background brightness') : null);
  useEffect(() => {
    if (!enabled) return;
    const image = new Image();
    const done = result => {setValue(result); continueRender(handle);};
    image.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 32; canvas.height = 18;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, 32, 18);
      const data = context.getImageData(0, 0, 32, 18).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      done(sum / (32 * 18 * 255));
    };
    image.onerror = () => done(0.8);
    image.src = source;
  }, [enabled, handle, source]);
  return value;
};

// Title and text set beside the card once it has moved aside. Lines rise one after another and
// the title is underlined with a marker, so the block reads as being written, not faded in.
const Caption = ({title, text, frame, start, left, width, k, tempo, color}) => {
  const leaving = useExit();
  const heading = fitLines(title.toLowerCase(), 88 * DISPLAY_SCALE * k, width, 3, 'display');
  const body = fitLines(text, 40 * k, width, 8, 'ui');
  const light = color !== INK;
  const shadow = light ? '0 2px 4px rgba(0,0,0,.6), 0 6px 24px rgba(0,0,0,.45)' : undefined;
  const underline = EASE_PEN(clamp01((frame - start - (6 + heading.lines.length * 3) * tempo) / (13 * tempo)));
  const bodyStart = start + (title ? 12 + heading.lines.length * 3 : 0) * tempo;
  return <div style={{position: 'absolute', left, top: 0, width, fontFamily: FONT.ui, opacity: 1 - Math.min(1, leaving * 1.6),
    transform: `translateY(-50%) translateY(${leaving * 40 * k}px)`,
    color, textShadow: shadow, textAlign: 'left'}}>
    {title && <div style={{fontFamily: FONT.display, fontWeight: 700, fontSize: heading.fontSize, lineHeight: 1.04, letterSpacing: '0.012em'}}>
      {heading.lines.map((line, i) => <div key={i} style={{whiteSpace: 'nowrap'}}>
        <RisingWords text={line} frame={frame} start={start + i * 3 * tempo} duration={14 * tempo} stagger={1.5 * tempo} />
      </div>)}
      <div style={{position: 'relative', width: Math.min(width, 260 * k), height: 11 * k, margin: `${20 * k}px 0 ${text ? 30 * k : 0}px`}}>
        <MarkerStroke fill progress={underline} seed={title.length} width={260 * k} height={11 * k} tone="accent" />
      </div>
    </div>}
    {text && <div style={{fontWeight: 400, fontSize: body.fontSize, lineHeight: 1.38, opacity: light ? .94 : .86}}>
      {body.lines.map((line, i) => {
        const rise = EASE_OUT(clamp01((frame - bodyStart - i * 3 * tempo) / (14 * tempo)));
        return <div key={i} style={{overflow: 'hidden', whiteSpace: 'nowrap', padding: '0 0 .1em', marginBottom: '-.1em'}}>
          <div style={{transform: `translateY(${(1 - rise) * 110}%)`, opacity: clamp01(rise * 1.6)}}>{line}</div>
        </div>;
      })}
    </div>}
  </div>;
};

export const PaperCard = ({picture, from, isVideo, pictureWidth, pictureHeight, motionParams = {}}) => {
  const timelineFrame = useCurrentFrame();
  const {durationInFrames, fps, width, height} = useVideoConfig();
  const filterId = `paper-card-blur-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const k = Math.min(width / 1920, height / 1080), tempo = fps / 30;
  const Motion = MOTIONS[from];
  const stage = useStage(), energy = stage.theme.energy;
  const archive = motionParams.archive_still === true;
  const instant = archive && durationInFrames < 24;
  const lead = archive && !instant ? Math.round((stage.backdropFade ?? 0) / 2) : 0;
  const frame = instant ? 80 : Math.max(0, timelineFrame - lead);
  const captionTitle = motionParams.caption_title ?? '';
  const captionText = motionParams.caption_text ?? motionParams.caption ?? '';
  const hasCaption = Boolean(captionTitle || captionText);
  useChannelFonts();
  const luminance = useLuminance(staticFile(stage.background ?? VINTAGE_BACKGROUND), (hasCaption || Boolean(motionParams.photo_credit)) && !motionParams.caption_color);

  // ----- layout: the picture decides the card, never the other way round -----
  const cardScale = motionParams.card_scale ?? 1;
  const fit = Math.min(width * 0.72 / pictureWidth, height * 0.74 / pictureHeight) * cardScale;
  const mediaWidth = Math.round(pictureWidth * fit);
  const mediaHeight = Math.round(pictureHeight * fit);
  const border = Math.round(18 * k * cardScale);
  const cardWidth = mediaWidth + border * 2;
  const cardHeight = mediaHeight + border * 2;
  const radius = (motionParams.corner_radius ?? 12) * k;

  // ----- timing -----
  // The episode's physics: a heavy profile lands slowly, a snappy one quickly, a hard cut has the print on the table
  // from the first frame (no flight at all).
  const motion = useMotion();
  const nominal = Math.round(fps * (archive ? 0.48 : 0.9) * (motion.profile.length ?? 1));
  const arrival = Math.min(motionParams.arrival_frames ?? nominal, Math.max(1, durationInFrames - 1 - lead));
  const hardCut = motion.hardCut && motionParams.arrival_frames === undefined;
  const seconds = durationInFrames / fps;
  const life = durationInFrames <= 1 ? 0 : clamp01(frame / (durationInFrames - 1));

  // ----- camera: one slow, constant-speed move for the whole shot -----
  // Constant speed (no ease) keeps the shot alive across the cuts at both ends; the total travel
  // grows with the duration but is capped, so a 12 s scene drifts instead of swinging.
  const [dirX, dirY] = DIRECTIONS[from] ?? [0, 0];
  const drift = archive ? 0 : motionParams.camera_drift ?? 1;
  const side = dirX < 0 ? -1 : 1;
  const sweep = Math.min(5.2, Math.max(1.8, seconds * 0.95)) * drift;
  const camY = lerp(-sweep / 2, sweep / 2, life) * side;
  const camX = lerp(sweep * 0.22, -sweep * 0.22, life);
  const push = 1 + Math.min(0.05, seconds * 0.008) * drift * life;
  const perspective = 1800 * k;
  const overscan = 1.02 + Math.sin(sweep / 2 * Math.PI / 180) * (width / 2) / perspective * 1.25;
  const world = `scale(${push}) rotateX(${camX}deg) rotateY(${camY}deg)`;

  // ----- caption: after a hold in the centre the card steps aside and makes room for text -----
  // The card keeps travelling the way it came: in from the right means it ends up on the left.
  const cardSide = motionParams.caption_side === 'left' ? 1 : motionParams.caption_side === 'right' ? -1 : dirX < 0 ? 1 : -1;
  const asideScale = hasCaption ? Math.min(1, width * 0.47 / cardWidth, height * 0.8 / cardHeight) : 1;
  const margin = width * 0.06, gap = width * 0.045;
  const captionWidth = Math.min(780 * k, width - margin * 2 - gap - cardWidth * asideScale);
  const slack = (width - margin * 2 - gap - cardWidth * asideScale - captionWidth) / 2;
  const asideX = cardSide * (width / 2 - margin - slack - cardWidth * asideScale / 2);
  const captionLeft = cardSide < 0 ? asideX + cardWidth * asideScale / 2 + gap : asideX - cardWidth * asideScale / 2 - gap - captionWidth;
  const shiftFrames = archive ? arrival : Math.round(fps * 0.9);
  const shiftStart = motionParams.caption_start
    ?? (archive ? 0 : arrival + Math.round(Math.min(fps * 1.2, Math.max(0, durationInFrames - arrival) * 0.3)));
  const aside = f => {
    if (!hasCaption) return 0;
    const t = clamp01((f - shiftStart) / shiftFrames);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };

  // ----- flight: where the card is at any (fractional) frame -----
  // The same entrance never lands twice the same way: the resting angle and the tape come from the scene.
  const restAngle = motionParams.rest_angle ?? ((REST_ANGLE[from] ?? 0) + (vary(stage.seed, 1) - 0.5) * 1.6) * energy;
  const tape = motionParams.tape ?? pick(stage.seed, ['none', 'none', 'top', 'corner'], 2);
  const startHeight = 230 * k;
  // Far enough that the lifted, spinning card is completely off screen on frame 0.
  const reach = Math.hypot(cardWidth, cardHeight) / 2 * 1.16 + 30 * k;
  const distance = Math.min(
    dirX ? (width / 2 + reach) / Math.abs(dirX) : Infinity,
    dirY ? (height / 2 + reach) / Math.abs(dirY) : Infinity);
  const pose = f => {
    const p = hardCut ? 1 : clamp01(f / arrival);
    // Sliding friction: fast in, long even deceleration, no bounce back. Other profiles use their own curve.
    const s = motion.name === 'editorial_crisp' || hardCut ? 1 - Math.pow(1 - p, 3) : motionEase(p);
    const away = 1 - s;
    // The path bows sideways and straightens out as the card slows down.
    const bow = away * away * s * 4 * 150 * k * side;
    const x = dirX * distance * away - dirY * bow;
    const y = dirY * distance * away + dirX * bow;
    const z = startHeight * Math.pow(away, 1.6);
    // Rotation is under-damped: it overshoots the resting angle by under a degree and settles.
    const tau = hardCut ? 8 : Math.max(0, f / arrival);
    const settle = archive || hardCut ? s : 1 - Math.exp(-3.2 * tau) * (Math.cos(4.2 * tau) + 0.76 * Math.sin(4.2 * tau));
    const rz = lerp(restAngle - 11 * side * energy, restAngle, settle);
    // In the air the leading edge rides high; on landing the print flutters once on its air cushion.
    const t = Math.max(0, f - arrival * 0.72) / fps;
    const flutter = archive || hardCut ? 0 : Math.exp(-5 * t) * Math.sin(2 * Math.PI * 1.7 * t) * 1.1 * energy;
    const rx = -dirY * 15 * away + flutter * (dirY || 0.6);
    const ry = dirX * 15 * away + flutter * (dirX || 0.6) * 0.7;
    // Stepping aside: the card leans into the move and straightens as it stops.
    const q = aside(f);
    // Optional exit: the card is picked up and carried off the way it was heading.
    const out = exitAt(stage, durationInFrames, instant ? timelineFrame : f + lead);
    const [outX, outY] = hasCaption || !(dirX || dirY) ? [cardSide, 0] : [-dirX, -dirY];
    const leave = out * (Math.max(width, height) * 0.62 + reach);
    return {x: x + asideX * q + outX * leave, y: y + outY * leave, z: z + out * 190 * k, rx: rx + outY * 12 * out, ry: ry - outX * 12 * out,
      rz: rz + cardSide * 1.4 * Math.sin(Math.PI * q) - side * 9 * out, scale: lerp(1, asideScale, q), shift: asideX * q};
  };
  const now = pose(frame);

  // ----- motion blur along the direction of travel (180° shutter) -----
  const before = pose(frame - 0.5), after = pose(frame + 0.5);
  const depth = perspective / (perspective - now.z);
  // Only the flight is fast enough to smear; the step aside stays sharp so the caption can be read.
  const velocityX = (after.x - after.shift - before.x + before.shift) * depth, velocityY = (after.y - before.y) * depth;
  const speed = Math.hypot(velocityX, velocityY);
  const smear = Motion ? 0 : speed * 0.15 * (motionParams.motion_blur ?? 1);
  const blurred = smear > 0.5 * k;
  const travelAngle = blurred ? Math.atan2(velocityY, velocityX) * 180 / Math.PI : 0;

  // ----- light -----
  const lift = Motion ? 0 : now.z;
  const softBlur = 26 * k + lift * 0.34;
  const softAlpha = 0.30 / (1 + lift / (150 * k));
  const contactAlpha = 0.34 * clamp01(1 - lift / (60 * k));
  // The shadow plane sits just under the surface so the tilting card can never cut through it.
  const shadowAt = (dx, dy) => Motion ? `translate(${dx + now.shift}px, ${dy}px) scale(${now.scale})`
    : `translate3d(${now.x + dx + lift * LIGHT[0]}px, ${now.y + dy + lift * LIGHT[1]}px, ${-32 * k}px) rotateZ(${now.rz}deg) scale(${now.scale})`;
  const mediaRadius = Math.max(2 * k, radius * 0.28);
  const mediaStyle = {display: 'block', width: '100%', height: '100%', objectFit: 'cover'};

  const card = <div style={{position: 'absolute', left: -cardWidth / 2, top: -cardHeight / 2,
    width: cardWidth, height: cardHeight, padding: border, boxSizing: 'border-box', borderRadius: radius,
    // Archive prints use the theme's own stock: aged in horror, sand in paleo, bright white in celebrity.
    background: archive ? stage.theme.archivePaper ?? stage.theme.paper : stage.theme.paper,
    // Lit top/left edge, shaded bottom/right edge, and one pixel of paper thickness.
    boxShadow: `inset ${1.5 * k}px ${1.5 * k}px 0 rgba(255,255,255,.85), inset ${-1.5 * k}px ${-1.5 * k}px 0 rgba(96,78,58,.20), ${1 * k}px ${1.5 * k}px 0 #c9bfae`,
    outline: '1px solid transparent', backfaceVisibility: 'hidden',
    transform: Motion ? `translate(${now.shift}px, 0) scale(${now.scale})`
      : `translate3d(${now.x}px, ${now.y}px, ${now.z}px) rotateZ(${now.rz}deg) rotateX(${now.rx}deg) rotateY(${now.ry}deg) scale(${now.scale})`}}>
    {tape !== 'none' && <div style={{position: 'absolute', zIndex: 2, width: 150 * k, height: 40 * k, background: 'rgba(228,216,182,.78)',
      boxShadow: `0 ${1.5 * k}px ${3 * k}px rgba(30,22,14,.3), inset 0 0 0 ${1 * k}px rgba(255,255,255,.18)`,
      ...(tape === 'corner' ? {left: -44 * k, top: 6 * k, transform: 'rotate(-41deg)'}
        : {left: cardWidth / 2 - 75 * k + (vary(stage.seed, 3) - 0.5) * cardWidth * 0.3, top: -20 * k, transform: `rotate(${(vary(stage.seed, 4) - 0.5) * 7}deg)`})}} />}
    <div style={{position: 'relative', width: mediaWidth, height: mediaHeight, borderRadius: mediaRadius,
      overflow: 'hidden', background: '#1b1917'}}>
      {isVideo ? <Video src={staticFile(picture)} muted loop style={mediaStyle} />
        : <Img src={staticFile(picture)} style={mediaStyle} />}
      <div style={{position: 'absolute', inset: 0, borderRadius: mediaRadius,
        boxShadow: `inset 0 0 0 ${1 * k}px rgba(30,22,14,.28), inset 0 ${2 * k}px ${5 * k}px rgba(30,22,14,.16)`}} />
    </div>
  </div>;

  const group = <div style={{position: 'relative', width: 0, height: 0, transformStyle: 'preserve-3d'}}>
    <Shadow width={cardWidth} height={cardHeight} radius={radius} blur={softBlur} alpha={softAlpha}
      transform={shadowAt(12 * k, 18 * k)} />
    <Shadow width={cardWidth} height={cardHeight} radius={radius} blur={7 * k} alpha={contactAlpha}
      transform={shadowAt(3 * k, 4 * k)} />
    {card}
  </div>;

  const lens = {alignItems: 'center', justifyContent: 'center', perspective, perspectiveOrigin: '50% 50%'};
  const span = Math.ceil(Math.hypot(width, height) * 1.25);
  const captionColor = motionParams.caption_color ?? ((luminance ?? 1) > 0.45 ? INK : '#f6f1e7');
  const scene = <AbsoluteFill style={lens}>
    <div style={{transform: world, transformStyle: 'preserve-3d'}}>
      {Motion ? <Motion durationInFrames={arrival} exit={stage.exitFrames > 0} exitInFrames={stage.exitFrames || undefined}>{group}</Motion> : group}
    </div>
  </AbsoluteFill>;

  // The caption shares the camera with the card but sits in its own layer, so motion blur never touches the lettering.
  const captionLayer = hasCaption && <AbsoluteFill style={lens}>
    <div style={{transform: world}}>
      <div style={{position: 'relative', width: 0, height: 0}}>
        <Caption title={captionTitle} text={captionText} frame={frame} start={shiftStart + shiftFrames * 0.45}
          left={captionLeft} width={captionWidth} k={k} tempo={tempo} color={captionColor} />
      </div>
    </div>
  </AbsoluteFill>;

  return (
    <AbsoluteFill style={{backgroundColor: '#d9d0c5', overflow: 'hidden'}}>
      <AbsoluteFill style={lens}>
        <AbsoluteFill style={{transform: world}}>
          <VintageBackdrop style={archive ? undefined : {transform: `scale(${overscan})`}} />
        </AbsoluteFill>
      </AbsoluteFill>
      {blurred ? <>
        <svg width="0" height="0" style={{position: 'absolute'}}>
          <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation={`${smear.toFixed(2)} 0`} />
          </filter>
        </svg>
        {/* The blur filter only works along x, so the layer is turned to the direction of travel. */}
        <div style={{position: 'absolute', left: (width - span) / 2, top: (height - span) / 2, width: span, height: span,
          transform: `rotate(${travelAngle}deg)`, filter: `url(#${filterId})`}}>
          <div style={{position: 'absolute', left: (span - width) / 2, top: (span - height) / 2, width, height,
            transform: `rotate(${-travelAngle}deg)`}}>{scene}</div>
        </div>
      </> : scene}
      {captionLayer}
      {motionParams.photo_credit && <CreditLine text={motionParams.photo_credit} k={k} align="right"
        color={(luminance ?? 0.3) > 0.45 ? INK : '#f6f1e7'}
        style={{position: 'absolute', right: 40 * k, bottom: 30 * k, opacity: .7 * clamp01((frame - arrival) / (fps * 0.4))}} />}
      {/* One pool of light for the surface and the card: brighter towards the lamp, falling off to the corners. */}
      {!archive && <><AbsoluteFill style={{background:
        'radial-gradient(ellipse 85% 85% at 30% 22%, rgba(255,244,226,.10) 0%, rgba(255,244,226,0) 60%)'}} />
      <AbsoluteFill style={{background:
        'radial-gradient(ellipse 78% 78% at 46% 44%, rgba(18,12,8,0) 52%, rgba(18,12,8,.20) 100%)'}} /></>}
    </AbsoluteFill>
  );
};
