// Silent-film video export: each card as the same short silent film the site plays (scripts/motion.mjs), as an MP4.
//   node scripts/export-video.mjs                 every published card ("yayında")
//   node scripts/export-video.mjs monty-hall liar only these slugs (any status)
//   node scripts/export-video.mjs --lang=tr       Turkish intertitles and art where the card has them
//   node scripts/export-video.mjs --format=square 1080x1080 instead of the vertical 1080x1920 (Reels/Stories/Shorts)
//   node scripts/export-video.mjs --out=some/dir  output folder (default ig-export/, git-ignored)
// Output: <out>/<slug>/<slug>.mp4 (1080x1920 by default, 24 fps, H.264, silent): title card, seven scenes each followed by an
// intertitle (text_ig), and the engagement question as a closing intertitle. Effects step at 8 per second, as on the site.
//
// Needs, outside the project dependencies (so the Cloudflare build never installs them):
//   npm install --no-save @resvg/resvg-js      and ffmpeg on PATH (or FFMPEG=<path to ffmpeg>)

import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, mkdtempSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FPS, N, SQUARE, VERTICAL, segments, filmBase, filmOverlay, composite, filmText } from './motion.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const OUT = resolve(ROOT, opt('out') ?? 'ig-export');
const LANG = opt('lang') ?? 'en';
const wanted = args.filter((a) => !a.startsWith('--'));
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const LAYOUT = opt('format') === 'square' ? SQUARE : VERTICAL;
const SUB = { en: 'a paradox in seven scenes', tr: 'yedi sahnede bir paradoks' };

let Resvg;
try {
  ({ Resvg } = await import('@resvg/resvg-js'));
} catch {
  console.error('Missing renderer. Run this once, then try again:\n  npm install --no-save @resvg/resvg-js');
  process.exit(1);
}
if (spawnSync(FFMPEG, ['-version']).status !== 0) {
  console.error('ffmpeg not found. Install it (winget install Gyan.FFmpeg / brew install ffmpeg) or set FFMPEG=<path>.');
  process.exit(1);
}

const dir = join(ROOT, 'content/cards');
const cards = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
  .filter((c) => (wanted.length ? wanted.includes(c.slug) : c.status === 'yayında'));
const unknown = wanted.filter((s) => !cards.some((c) => c.slug === s));
if (unknown.length) {
  console.error(`No card with slug: ${unknown.join(', ')}`);
  process.exit(1);
}

// Loading every system font costs more than a render, so point resvg at Georgia's files directly when they exist.
const GEORGIA = ['georgia.ttf', 'georgiab.ttf', 'georgiai.ttf', 'georgiaz.ttf'].map((f) => join(process.env.WINDIR ?? 'C:/Windows', 'Fonts', f)).filter(existsSync);
const font = GEORGIA.length && !process.env.IG_FONT
  ? { fontFiles: GEORGIA, loadSystemFonts: false, defaultFontFamily: 'Georgia' }
  : { loadSystemFonts: true, defaultFontFamily: process.env.IG_FONT || (process.platform === 'linux' ? 'Gelasio' : 'Georgia') };
const SCENES = join(ROOT, 'content/scenes');

const render = (svg) => new Resvg(svg, { fitTo: { mode: 'width', value: LAYOUT.w }, font }).render().asPng();
const png = (svg) => `data:image/png;base64,${render(svg).toString('base64')}`;
const OVERLAY = Array.from({ length: N }, (_, k) => png(filmOverlay(k, LAYOUT)));

let done = 0;
const problems = [];
for (const c of cards) {
  const tr = LANG === 'tr' ? c.tr : null;
  // Short intertitles written for the film, where they exist (content/film/<slug>.json); else the card's Instagram text.
  const film = filmText(join(ROOT, 'content/film'), c.slug, LANG);
  const frames = c.frames.map((f, i) => ({ svg: tr?.frames?.[i]?.svg ?? f.svg, text: film?.frames?.[i] ?? tr?.frames?.[i]?.text_ig ?? f.text_ig }));
  if (frames.some((f) => !f.svg)) { problems.push(`${c.slug}: a frame has no art`); continue; }
  const segs = segments({
    title: tr?.title ?? c.title,
    sub: SUB[LANG] ?? SUB.en,
    frames,
    closing: film?.closing ?? tr?.engagement?.question ?? c.engagement?.question,
    layout: LAYOUT,
    staged: existsSync(join(SCENES, `${c.slug}.mjs`)) ? (await import(pathToFileURL(join(SCENES, `${c.slug}.mjs`)).href)).default(LANG) : []
  });

  const tmp = mkdtempSync(join(tmpdir(), `wip-${c.slug}-`));
  try {
    // Layers: each segment's sepia picture once, each effect overlay once (shared by all cards), then one quick
    // composite per (segment, effect step) actually used; the timeline points at those, 1/FPS each.
    // Still segments have one picture; staged scenes (actors that move) have one per step.
    const bases = new Map();
    const base = (j, t) => {
      const key = segs[j].at ? `${j}.${t}` : `${j}`;
      if (!bases.has(key)) bases.set(key, png(filmBase(segs, j, LAYOUT, t)));
      return bases.get(key);
    };
    const made = new Map();
    const still = (j, k, t) => {
      const key = segs[j].at ? `${j}.${t}-${k}` : `${j}-${k}`;
      if (!made.has(key)) {
        const file = join(tmp, `${key}.png`);
        // No text in a composite: skip loading fonts, which costs more than the render itself.
        writeFileSync(file, new Resvg(composite(base(j, t), OVERLAY[k], k, LAYOUT), { font: { loadSystemFonts: false } }).render().asPng());
        made.set(key, file.replace(/\\/g, '/'));
      }
      return made.get(key);
    };
    const list = [];
    let g = 0, last = '';
    segs.forEach((s, j) => {
      for (let t = 0; t < s.steps; t++, g++) { last = still(j, g % N, t); list.push(`file '${last}'\nduration ${1 / FPS}`); }
    });
    list.push(`file '${last}'`); // concat needs the last file twice
    const listFile = join(tmp, 'list.txt');
    writeFileSync(listFile, list.join('\n') + '\n');
    const folder = join(OUT, c.slug);
    mkdirSync(folder, { recursive: true });
    const mp4 = join(folder, `${c.slug}${LANG === 'en' ? '' : `-${LANG}`}${LAYOUT === SQUARE ? '-square' : ''}.mp4`);
    const r = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
      '-vf', 'fps=24,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21',
      '-movflags', '+faststart', '-an', mp4], { encoding: 'utf8' });
    if (r.status !== 0) problems.push(`${c.slug}: ffmpeg failed\n${r.stderr}`);
    else { done++; console.log(`${c.slug} -> ${mp4} (${(g / FPS).toFixed(1)} s)`); }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
console.log(`${done} of ${cards.length} videos written to ${OUT}`);
if (problems.length) {
  console.error('Problems:\n  ' + problems.join('\n  '));
  process.exit(1);
}
