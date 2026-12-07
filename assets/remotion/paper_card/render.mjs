import {copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, unlinkSync} from 'node:fs';
import {extname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync, spawn} from 'node:child_process';
import {startMapTiles} from './map-tiles.mjs';
import {randomUUID} from 'node:crypto';
import {availableParallelism, homedir, totalmem} from 'node:os';

// Browser choice: an explicit REMOTION_BROWSER_EXECUTABLE wins; otherwise Remotion's own downloaded
// headless shell is used when present. Only on Linux, when that download is missing (remotion.media
// unreachable), an already installed Chromium is used — macOS and Windows keep Remotion's default.
const findFile = (dir, names, depth = 3) => {
  if (depth < 0 || !existsSync(dir)) return null;
  let entries;
  try {entries = readdirSync(dir, {withFileTypes: true});} catch {return null;}
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isFile() && names.includes(entry.name)) return path;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const found = findFile(join(dir, entry.name), names, depth - 1);
      if (found) return found;
    }
  }
  return null;
};
export const browserExecutable = (root, env = process.env, platform = process.platform) => {
  const explicit = env.REMOTION_BROWSER_EXECUTABLE?.trim();
  if (explicit) {
    if (!existsSync(explicit)) throw new Error('REMOTION_BROWSER_EXECUTABLE not found: ' + explicit);
    return explicit;
  }
  if (platform !== 'linux') return null;
  const own = findFile(resolve(root, 'node_modules/.remotion/chrome-headless-shell'),
    ['chrome-headless-shell', 'headless_shell'], 4);
  if (own) return null;
  const bases = [env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', join(homedir(), '.cache/ms-playwright')].filter(Boolean);
  for (const base of bases) {
    if (!existsSync(base)) continue;
    const folders = readdirSync(base).sort().reverse();
    for (const [prefix, names] of [['chromium_headless_shell-', ['chrome-headless-shell']], ['chromium-', ['chrome']]]) {
      for (const folder of folders.filter(name => name.startsWith(prefix))) {
        const found = findFile(join(base, folder), names, 2);
        if (found) return found;
      }
    }
  }
  return null;
};

const args = process.argv.slice(2);
if (args[0] === '--print-browser') {
  console.log(browserExecutable(fileURLToPath(new URL('.', import.meta.url))) ?? 'remotion-default');
  process.exit(0);
}
let job;
if (args[0] === '--job') {
  job = JSON.parse(readFileSync(args[1], 'utf8'));
} else {
  const [background, picture, output = 'preview.mp4', from = 'top-right', frames = '150', scale = '1'] = args;
  if (!background || !picture) throw new Error('Usage: npm run render -- BACKGROUND IMAGE OUTPUT [ENTRANCE] [FRAMES] [SCALE]');
  job = {composition: 'PaperCard', output, frames: Number(frames), width: Math.round(1920 * Number(scale)),
    height: Math.round(1080 * Number(scale)), props: {from}, media: {background, picture}};
}
if (!['DocumentaryScene', 'GeographicMap', 'PaperCard', 'PhotoStill', 'PhotoCamera', 'AvatarScene', 'PersonIntro', 'HistoryTimeline', 'PhotoCarousel', 'ReferenceScene', 'TextScene', 'TransitionWindow', 'DissectionScene', 'SplitCompare'].includes(job.composition)
    || !Number.isInteger(job.frames) || job.frames < 1
    || !Number.isInteger(job.width) || !Number.isInteger(job.height) || job.width < 2 || job.height < 2) {
  throw new Error('Invalid render job');
}
const root = fileURLToPath(new URL('.', import.meta.url));
const token = randomUUID();
const copies = [];
const props = {...job.props, frames: job.frames};
if (job.composition === 'PersonIntro' && !['left', 'center', 'right'].includes(props.placement)) {
  throw new Error('Unknown character placement: ' + props.placement);
}
if (job.composition === 'PaperCard' && !['top-right', 'top-left', 'bottom-right', 'bottom-left',
  'top', 'bottom', 'left', 'right', 'blur-in', 'fade-in', 'scale-in', 'spring-in'].includes(props.from)) {
  throw new Error('Unknown card entrance: ' + props.from);
}
mkdirSync(resolve(root, 'public'), {recursive: true});
let mapTiles;
try {
  if(job.composition==='GeographicMap'){
    copyFileSync(resolve(root,'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'),resolve(root,'public/maplibre-gl-worker.mjs'));
    mapTiles=await startMapTiles(root);props.tileBase=mapTiles.url;props.tileStatus=mapTiles.status;
  }
  for (const [key, source] of Object.entries(job.media)) {
    if (!['background', 'backdrop', 'picture', 'source', 'left', 'right', 'avatar'].includes(key) && !/^picture[0-4]$/.test(key)) throw new Error('Invalid media key');
    if (key === 'background' && resolve(source) === resolve(root, 'public', 'vintage11.png')) {
      props.background = 'vintage11.png';
      continue;
    }
    const name = `${token}-${key}${extname(source)}`;
    const path = resolve(root, 'public', name);
    copyFileSync(source, path);
    copies.push(path);
    props[key] = name;
    if (key === 'picture' || key === 'left' || key === 'right') {
      const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', source], {encoding: 'utf8'});
      if (probe.error) throw probe.error;
      const [pictureWidth, pictureHeight] = probe.stdout.trim().split('x').map(Number);
      if (probe.status !== 0 || !pictureWidth || !pictureHeight) throw new Error('Cannot read picture dimensions');
      const isVideo = ['.mp4', '.mov', '.webm', '.mkv'].includes(extname(source).toLowerCase());
      if (key === 'picture') Object.assign(props, {pictureWidth, pictureHeight, isVideo});
      else Object.assign(props, {[`${key}Width`]: pictureWidth, [`${key}Height`]: pictureHeight});
    }
  }
  const propsFile = resolve(root, 'public', `${token}-props.json`);
  writeFileSync(propsFile, JSON.stringify(props));
  copies.push(propsFile);
  // `still`: one key frame as PNG (template contact sheets) instead of a clip.
  const still = Number.isInteger(job.still) && job.still >= 0 && job.still < job.frames;
  const renderArgs = still
    ? ['still', 'src/index.jsx', job.composition, resolve(job.output), '--props', propsFile,
      '--frame', String(job.still), '--scale', String(job.width / 1920), '--image-format', 'png']
    : ['render', 'src/index.jsx', job.composition, resolve(job.output), '--props', propsFile,
      '--frames', `0-${job.frames - 1}`, '--scale', String(job.width / 1920),
      '--fps', '30', '--color-space', 'bt709',
      ...(props.archivePhoto ? ['--image-format', 'jpeg', '--jpeg-quality', '95'] : ['--image-format', 'png'])];
  // Measured on Apple Silicon with 16 GB RAM; retain the conservative path elsewhere.
  const fastPhotoCamera = job.composition === 'PhotoCamera' && process.platform === 'darwin'
    && availableParallelism() >= 8 && totalmem() >= 12 * 1024 ** 3;
  const isMap = job.composition === 'GeographicMap';
  const useAngle = process.platform === 'darwin' && (process.arch === 'arm64' || fastPhotoCamera);
  const browser = browserExecutable(root);
  if (browser) renderArgs.push('--browser-executable', browser);
  const run = (options) => new Promise(resolveRun=>{
    const child=spawn(resolve(root, 'node_modules', '.bin', 'remotion'),
      [...renderArgs,...options,'--overwrite'],{cwd:root,stdio:'inherit'});
    child.once('error',error=>resolveRun({error}));child.once('exit',status=>resolveRun({status}));
  });
  // Maps need WebGL: ANGLE where it works; REMOTION_MAP_GL overrides it (e.g. swangle on a headless Linux server).
  const mapGl = process.env.REMOTION_MAP_GL?.trim() || 'angle';
  let result = await run(isMap ? ['--gl', mapGl, ...(still ? [] : ['--concurrency', '1']), '--timeout', '120000'] : [
    ...(useAngle ? ['--gl', 'angle'] : []), ...(still ? [] : ['--concurrency', fastPhotoCamera ? '4' : '2']),
  ]);
  if (useAngle && !isMap && (result.error || result.status !== 0)) {
    console.error('ANGLE render failed; retrying with the original render settings.');
    result = await run(['--concurrency', '2']);
  }
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  if(mapTiles)await mapTiles.close();
  for (const path of copies) if (existsSync(path)) unlinkSync(path);
}
