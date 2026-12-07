import React, {createContext, useContext, useEffect, useState} from 'react';
import {AbsoluteFill, Easing, Img, OffthreadVideo, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

export const VINTAGE_BACKGROUND = 'vintage11.png';
export const VintageBackdrop = ({style}) => {
  const {background, backdrop, backdropFade, backdropFrames, theme} = useStage();
  const frame = useCurrentFrame();
  const {width} = useVideoConfig();
  const blur = backdropFade > 0 ? Math.min(1, frame / backdropFade) : 1;
  const opacity = Math.max(0, Math.min(1, (backdropFrames - 1 - frame) / 10));
  const fill = {position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'};
  return <AbsoluteFill style={style}>
    <Img src={staticFile(background ?? VINTAGE_BACKGROUND)} style={{...fill, filter: theme.backdropFilter}} />
    {backdrop && opacity > 0 && <OffthreadVideo src={staticFile(backdrop)} muted style={{
      ...fill, opacity, transform: `scale(${1 + .1 * blur})`,
      // The blurred footage behind an archive print takes the theme's grade, so archives differ between themes.
      filter: `blur(${40 * width / 1920 * blur}px) brightness(${1 - .44 * blur})${theme.archiveGrade ? ' ' + theme.archiveGrade : ''}`,
    }} />}
  </AbsoluteFill>;
};

// One place that decides how a genre looks and moves. Templates ask the theme for their accent,
// marker and paper instead of hard-coding them, and the stage adds the shared film layer on top.
// Without a `theme` prop everything uses `neutral`, which keeps the established colours.

export const THEMES = {
  neutral: {
    accent: '#db2d2d', accentEdge: '#b3142a', accentStreaks: ['#ef5d69', '#a9162b'], accentInk: '#ffffff', accentText: '#ff5a4f',
    marker: '#ffd21f', markerEdge: '#f0b400', markerStreaks: ['#fff0a3', '#d99e00'], markerInk: '#16130f',
    paper: 'linear-gradient(135deg, #fcfaf5 0%, #f4efe6 48%, #e9e1d3 100%)',
    surface: '#efeeea', surfaceInk: '#171717', block: '#242424',
    grain: 0.05, weave: 0.35, flicker: 0.008, vignette: 0, desaturate: 0, tint: null, energy: 1,
    backdropFilter: undefined, mat: '#14110d', matInk: '#f3ede2', frameSurface: '#efeeea', frameInk: '#171717',
    // Archive mode: cool blue-grey surface, clean footage, a light lift of the paper.
    archiveGrade: 'saturate(.85)', archiveFilm: {grain: 0.03, vignette: 0.15, tint: null, desaturate: 0},
    archivePaper: 'linear-gradient(135deg, #fbf9f4 0%, #f1ece2 55%, #e4dccd 100%)',
  },
  // Cold, drained and unstable: heavy grain, a frame that will not sit still, blood instead of red.
  horror: {
    accent: '#a30d14', accentEdge: '#5c0508', accentStreaks: ['#c8393f', '#470306'], accentInk: '#f4efe6', accentText: '#e8373f',
    marker: '#a30d14', markerEdge: '#5c0508', markerStreaks: ['#c8393f', '#470306'], markerInk: '#f4efe6',
    paper: 'linear-gradient(135deg, #ddd6c6 0%, #c9bfab 48%, #a99d86 100%)',
    surface: '#14161a', surfaceInk: '#e4dfd4', block: '#2b2e33',
    grain: 0.17, weave: 1.7, flicker: 0.055, vignette: 0.55, desaturate: 0.5,
    tint: {color: '#aebcc6', blend: 'multiply', opacity: 0.5}, energy: 1.5,
    backdropFilter: 'grayscale(.55) brightness(.62) contrast(1.15)', mat: '#0b0d10', matInk: '#dfe3e6',
    frameSurface: '#1a1d21', frameInk: '#e4dfd4',
    // Archive mode: near-black cold room, drained footage, heavy vignette and grain, an aged print.
    archiveGrade: 'grayscale(.85) brightness(.55) contrast(1.25) hue-rotate(185deg) saturate(.6)',
    archiveFilm: {grain: 0.14, vignette: 0.7, tint: {color: '#9fb3c2', blend: 'multiply', opacity: 0.35}, desaturate: 0.45},
    archivePaper: 'linear-gradient(135deg, #d6cdb9 0%, #bfb39a 50%, #9b8e74 100%)',
  },
  // Field notebook: sand, ochre and amber, slow and even.
  paleo: {
    accent: '#b5651d', accentEdge: '#84460f', accentStreaks: ['#dba060', '#743a0b'], accentInk: '#fffaf0', accentText: '#f2a654',
    marker: '#ecb53c', markerEdge: '#c98f1f', markerStreaks: ['#f8dc94', '#b27c14'], markerInk: '#1c150b',
    paper: 'linear-gradient(135deg, #f7eedb 0%, #ebddbd 48%, #d8c59b 100%)',
    surface: '#f1e7d0', surfaceInk: '#2a2013', block: '#2e2619',
    grain: 0.08, weave: 0.3, flicker: 0.01, vignette: 0.2, desaturate: 0.16,
    tint: {color: '#c9a36a', blend: 'soft-light', opacity: 0.3}, energy: 0.75,
    backdropFilter: 'sepia(.7) saturate(1.35) hue-rotate(-6deg) brightness(1.18)', mat: '#2a2014', matInk: '#f6e9cc',
    frameSurface: '#efe3c8', frameInk: '#2a2013',
    // Archive mode: sunlit sand table, warm sepia footage, field-notebook paper.
    archiveGrade: 'sepia(.75) saturate(1.3) brightness(1.08)',
    archiveFilm: {grain: 0.06, vignette: 0.25, tint: {color: '#d9a85c', blend: 'soft-light', opacity: 0.45}, desaturate: 0.1},
    archivePaper: 'linear-gradient(135deg, #f6ead0 0%, #e8d6ab 50%, #d2b984 100%)',
  },
  // Magazine gloss: warm black, gold and clean white stock, lively.
  celebrity: {
    accent: '#d9ae45', accentEdge: '#b08724', accentStreaks: ['#f3d98f', '#9c7618'], accentInk: '#17130c', accentText: '#f2cb62',
    marker: '#ffd84a', markerEdge: '#e0b01f', markerStreaks: ['#fff1b0', '#c99a12'], markerInk: '#17130c',
    paper: 'linear-gradient(135deg, #ffffff 0%, #fbf8f1 48%, #f0eadc 100%)',
    surface: '#f6f3ec', surfaceInk: '#17130c', block: '#1b1711',
    grain: 0.045, weave: 0.25, flicker: 0.006, vignette: 0.24, desaturate: 0,
    tint: {color: '#ffcf8a', blend: 'soft-light', opacity: 0.13}, energy: 1.2,
    backdropFilter: 'sepia(.6) saturate(1.6) brightness(.45) contrast(1.25)', mat: '#120f0a', matInk: '#f7ecd0',
    frameSurface: '#fbf8f1', frameInk: '#17130c',
    // Archive mode: glossy warm black with gold light, contrasty footage, bright white stock.
    archiveGrade: 'sepia(.45) saturate(1.5) brightness(.5) contrast(1.35)',
    archiveFilm: {grain: 0.04, vignette: 0.45, tint: {color: '#ffc46b', blend: 'soft-light', opacity: 0.3}, desaturate: 0},
    archivePaper: 'linear-gradient(135deg, #ffffff 0%, #fdfbf6 50%, #f2ecdf 100%)',
  },
};

// ----- motion physics -----
// One profile per episode (Python passes `motionProfile`), sharpened or softened by the scene's `energy`.
//   ease     — the entrance curve every template shares through TextKit's EASE_OUT;
//   speed    — how much faster than its nominal length an entrance completes (never slower: callers clamp t to 1);
//   exit     — exit length when a template asks for none; cutRate — share of scenes that are cut instead of leaving;
//   drift    — slow scale creep while the scene holds, so a held frame never dies.
export const MOTION_PROFILES = {
  // `length` scales entrances a template times by itself (the paper card flight); it mirrors episode_style.py.
  editorial_crisp: {ease: [0.16, 1, 0.3, 1], speed: 1, length: 1, exit: 8, cutRate: 0.42, drift: 0.012},
  snappy_doc: {ease: [0.05, 0.95, 0.15, 1], speed: 1.35, length: 0.75, exit: 6, cutRate: 0.45, drift: 0.01},
  heavy_cinematic: {ease: [0.55, 0, 0.12, 1], speed: 1, length: 1.4, exit: 14, cutRate: 0.4, drift: 0.02},
  hard_cut_punch: {ease: [0, 1, 0, 1], speed: 5, length: 0.45, exit: 0, cutRate: 1, drift: 0.008, hardCut: true},
};
const ENERGY_SPEED = {breather: 0.85, context: 1, emphasis: 1.15, impact: 2.2};
const curves = {};
const curveOf = points => curves[points.join()] ??= Easing.bezier(...points);
// The active motion of the composition being rendered. A render shows one composition with one set of props,
// so withStage sets it before any template computes a frame.
let activeMotion = {profile: MOTION_PROFILES.editorial_crisp, energy: 'context', name: 'editorial_crisp'};
export const motionFor = (name, energy) => {
  const profile = MOTION_PROFILES[name] ?? MOTION_PROFILES.editorial_crisp;
  const hardCut = Boolean(profile.hardCut) || (energy === 'impact' && name !== 'heavy_cinematic');
  return {profile, name: MOTION_PROFILES[name] ? name : 'editorial_crisp', energy: energy ?? 'context',
    hardCut, speed: Math.max(1, profile.speed * (ENERGY_SPEED[energy] ?? 1) * (hardCut ? 4 : 1))};
};
export const setMotion = motion => {activeMotion = motion;};
export const useMotion = () => activeMotion;
// Profile-aware ease-out for entrances; `t` is the clamped 0–1 progress of the nominal entrance.
// A hard cut finishes an 18-frame entrance in 1–2 frames, so the element is simply there after the cut.
export const motionEase = t => {
  const {profile, speed} = activeMotion;
  const p = Math.min(1, Math.max(0, t * (speed ?? 1)));
  return curveOf(profile.ease)(p);
};

const StageContext = createContext({theme: THEMES.neutral, exitFrames: 0, offset: 0, end: null, seed: 1, drift: 0});
export const useTheme = () => useContext(StageContext).theme;

// Variation without randomness: every scene gets a number from its own content, so two scenes that
// use the same template differ in the small things, and a re-render of one scene never changes.
export const seedOf = value => {
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
// Deterministic 0–1 value number `n` for a seed.
export const vary = (seed, n = 0) => {
  const value = Math.sin((seed % 100003) * 12.9898 + n * 78.233) * 43758.5453;
  return value - Math.floor(value);
};
export const pick = (seed, options, n = 0) => options[Math.floor(vary(seed, n) * options.length) % options.length];
export const useSeed = () => useContext(StageContext).seed;
// File names are new on every render, so they are left out of the seed along with the theme.
const UNSTABLE = /^(background|backdrop|picture\d?|source|left|right|leftWidth|leftHeight|rightWidth|rightHeight|avatar|tileBase|tileStatus|frames|theme|seed|episodeSeed|motionProfile|energy)$/;

// 0 while the scene plays, rising to 1 over its last `exit_frames`. Always 0 when no exit was asked for.
// `delay` (0–1) holds an element back so a group can leave in order.
export const useExit = (delay = 0) => {
  const {exitFrames, offset, end, cutExit} = useContext(StageContext);
  const frame = useCurrentFrame() + offset;
  const {durationInFrames} = useVideoConfig();
  if (!exitFrames || cutExit) return 0;
  const last = (end ?? durationInFrames + offset) - 1;
  const t = Math.min(1, Math.max(0, (frame - (last - exitFrames)) / exitFrames));
  const local = Math.min(1, Math.max(0, (t - delay) / (1 - delay)));
  return local * local * local;
};
export const exitAt = (stage, durationInFrames, frame) => {
  if (!stage.exitFrames || stage.cutExit) return 0;
  const last = (stage.end ?? durationInFrames + stage.offset) - 1;
  const t = Math.min(1, Math.max(0, (frame + stage.offset - (last - stage.exitFrames)) / stage.exitFrames));
  return t * t * t;
};
export const useStage = () => useContext(StageContext);

// Wraps a block that should leave at the end of the scene: it accelerates away and is gone before
// it has travelled far, so the exit reads as a departure and not as a slow fade.
export const Exit = ({children, to = 'down', distance = 54, delay = 0, style}) => {
  const out = useExit(delay);
  const [dx, dy] = {down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0]}[to];
  return <div style={{position: 'absolute', inset: 0, ...style, opacity: 1 - Math.min(1, out * 1.5),
    transform: out ? `translate(${dx * distance * out}px, ${dy * distance * out}px) scale(${1 - 0.02 * out})` : undefined}}>{children}</div>;
};

const hash = (a, b) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// Film grain is one seeded noise tile, built once and shifted to a new seeded position each frame.
let grainTile;
const grainUrl = () => {
  if (grainTile) return grainTile;
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = size; canvas.height = size;
  const context = canvas.getContext('2d'), image = context.createImageData(size, size);
  let state = 1234567;
  for (let i = 0; i < size * size; i++) {
    // Sum of three uniform samples: soft bell-shaped grain instead of salt and pepper.
    let value = 0;
    for (let n = 0; n < 3; n++) {state = (state * 1664525 + 1013904223) >>> 0; value += state / 4294967296;}
    const level = Math.round(value / 3 * 255);
    image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = level;
    image.data[i * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  grainTile = canvas.toDataURL('image/png');
  return grainTile;
};

const FilmLayer = ({theme, frame, k}) => {
  const [url, setUrl] = useState(null);
  const [handle] = useState(() => delayRender('Preparing film grain'));
  useEffect(() => {
    const source = grainUrl(), image = new Image();
    image.onload = image.onerror = () => {setUrl(source); continueRender(handle);};
    image.src = source;
  }, [handle]);
  const flicker = theme.flicker * hash(frame, 7);
  return <>
    {theme.desaturate > 0 && <AbsoluteFill style={{background: '#808080', mixBlendMode: 'saturation', opacity: theme.desaturate}} />}
    {theme.tint && <AbsoluteFill style={{background: theme.tint.color, mixBlendMode: theme.tint.blend, opacity: theme.tint.opacity}} />}
    {theme.vignette > 0 && <AbsoluteFill style={{opacity: theme.vignette,
      background: 'radial-gradient(ellipse 75% 75% at 50% 48%, rgba(0,0,0,0) 45%, rgba(0,0,0,.9) 100%)'}} />}
    {url && theme.grain > 0 && <AbsoluteFill style={{backgroundImage: `url(${url})`, backgroundSize: `${384 * k}px ${384 * k}px`,
      backgroundPosition: `${Math.round(hash(frame, 1) * 384 * k)}px ${Math.round(hash(frame, 2) * 384 * k)}px`,
      mixBlendMode: 'overlay', opacity: theme.grain}} />}
    {flicker > 0.001 && <AbsoluteFill style={{background: '#000', opacity: flicker}} />}
  </>;
};

// Micro-drift: 1–2 % scale creep and a seeded sideways glide over the whole scene (or group), linear so cuts stay clean.
const Drift = ({children}) => {
  const {drift, offset, end, seed} = useContext(StageContext);
  const frame = useCurrentFrame() + offset;
  const {durationInFrames, width} = useVideoConfig();
  if (!drift) return children;
  const total = Math.max(1, (end ?? durationInFrames + offset) - 1);
  const life = Math.min(1, Math.max(0, frame / total));
  const side = vary(seed, 23) < 0.5 ? -1 : 1;
  return <AbsoluteFill style={{transform: `translateX(${(side * drift * 0.35 * width * life).toFixed(2)}px) scale(${1 + drift * life})`}}>{children}</AbsoluteFill>;
};

const Stage = ({children, film, archive}) => {
  const {theme, offset} = useContext(StageContext);
  const frame = useCurrentFrame() + offset;
  const {width} = useVideoConfig();
  const k = width / 1920;
  if (archive && theme.archiveFilm) {
    // Archive prints keep a still camera but carry the theme's own light, grain and vignette.
    return <AbsoluteFill style={{overflow: 'hidden'}}>
      <Drift>{children}</Drift>
      <FilmLayer theme={{...theme, ...theme.archiveFilm, flicker: 0}} frame={frame} k={k} />
    </AbsoluteFill>;
  }
  if (!film) return <Drift>{children}</Drift>;
  // Gate weave: a slow wander plus a small per-frame shake, with just enough overscan to hide the edges.
  const amplitude = theme.weave * k;
  const x = (Math.sin(frame * 0.21) * 0.6 + (hash(frame, 3) - 0.5)) * amplitude;
  const y = (Math.sin(frame * 0.17 + 2) * 0.6 + (hash(frame, 4) - 0.5)) * amplitude;
  return <AbsoluteFill style={{overflow: 'hidden', background: '#000'}}>
    <AbsoluteFill style={{transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${1 + amplitude * 3.4 / width})`}}><Drift>{children}</Drift></AbsoluteFill>
    <FilmLayer theme={theme} frame={frame} k={k} />
  </AbsoluteFill>;
};

// Gives a composition its theme, optional exit and (for graphic scenes) the film layer.
// Reads `theme` and `exitFrames` from the props, or `theme` / `exit_frames` from motionParams.
export const withStage = (Component, {film = true, drift = true} = {}) => props => {
  const name = props.theme ?? props.motionParams?.theme ?? 'neutral';
  const energy = props.energy ?? props.motionParams?.energy;
  const motion = motionFor(props.motionProfile ?? props.motionParams?.motion_profile, energy);
  setMotion(motion);
  const asked = props.exitFrames ?? props.motionParams?.exit_frames;
  const stage = {theme: THEMES[name] ?? THEMES.neutral,
    // Without an explicit exit, graphic scenes get the profile's exit; text passes and archive prints keep theirs.
    exitFrames: Math.max(0, asked ?? (film && props.motionProfile && !props.archivePhoto ? motion.profile.exit : 0)),
    offset: props.frameOffset ?? 0, end: props.groupFrames ?? null,
    // The surface comes from the episode theme (Python passes it as `background`); vintage11 stays the fallback.
    background: props.background,
    backdrop: props.backdrop, backdropFade: props.backdropFade ?? 0, backdropFrames: props.backdropFrames ?? 0,
    // Scene content decides the small differences; the episode seed shifts all of them at once, so two episodes
    // with the same footage still differ while a re-render of one scene stays identical.
    seed: props.seed ?? props.motionParams?.seed ?? seedOf((props.episodeSeed === undefined ? '' : `${props.episodeSeed}|`) +
      JSON.stringify(props, (key, value) => UNSTABLE.test(key) ? undefined : value))};
  // Asymmetric exit: by seed a share of scenes is cut on the boundary instead of animating back out.
  stage.cutExit = vary(stage.seed, 41) < motion.profile.cutRate;
  stage.drift = drift && props.motionProfile ? motion.profile.drift * (motion.energy === 'breather' ? 1.3 : 1) : 0;
  return <StageContext.Provider value={stage}><Stage film={film && !props.archivePhoto} archive={Boolean(props.archivePhoto)}>
    <Component {...props} /></Stage></StageContext.Provider>;
};
