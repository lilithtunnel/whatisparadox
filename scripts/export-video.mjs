// Stop-motion video export: each card's Instagram frames (7 story frames + the engagement frame) as one MP4.
//   node scripts/export-video.mjs                 every published card ("yayında")
//   node scripts/export-video.mjs monty-hall liar only these slugs (any status)
//   node scripts/export-video.mjs --lang=tr       Turkish frames where the card has them
//   node scripts/export-video.mjs --out=some/dir  output folder (default ig-export/, git-ignored)
// Output: <out>/<slug>/<slug>.mp4 (1080x1350, 30 fps, H.264, silent). Same timing and "boil" poses as the site's
// motion.svg (scripts/motion.mjs): every frame held HOLD seconds, the drawing jumping between three poses on twos.
//
// Needs, outside the project dependencies (so the Cloudflare build never installs them):
//   npm install --no-save @resvg/resvg-js      and ffmpeg on PATH (or FFMPEG=<path to ffmpeg>)

import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HOLD, BOIL_FPS, POSES, innerSvg } from './motion.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const OUT = resolve(ROOT, opt('out') ?? 'ig-export');
const LANG = opt('lang') ?? 'en';
const wanted = args.filter((a) => !a.startsWith('--'));
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const W = 1080, H = 1350, BG = '#F6F3EC';
const END_HOLD = HOLD + 1.5; // the engagement question stays a little longer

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

const font = { loadSystemFonts: true, defaultFontFamily: process.env.IG_FONT || (process.platform === 'linux' ? 'Gelasio' : 'Georgia') };
const posed = (svg, [dx, dy, r], i) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${BG}"/>` +
  `<g transform="translate(${dx} ${dy}) rotate(${r} ${W / 2} ${H / 2})">${innerSvg(svg, i)}</g></svg>`;

let done = 0;
const problems = [];
for (const c of cards) {
  const tr = LANG === 'tr' ? c.tr : null;
  const frames = [
    ...c.frames.map((f, i) => tr?.frames?.[i]?.svg_ig ?? f.svg_ig),
    tr?.engagement?.svg_ig ?? c.engagement?.svg_ig
  ];
  const missing = frames.map((s, i) => (s ? 0 : i + 1)).filter(Boolean);
  if (missing.length) { problems.push(`${c.slug}: no svg_ig for frame ${missing.join(', ')}`); continue; }

  const tmp = mkdtempSync(join(tmpdir(), `wip-${c.slug}-`));
  try {
    const list = [];
    const step = 1 / BOIL_FPS;
    frames.forEach((svg, i) => {
      const pngs = POSES.map((p, k) => {
        const file = join(tmp, `${i + 1}-${k}.png`);
        writeFileSync(file, new Resvg(posed(svg, p, i), { fitTo: { mode: 'width', value: W }, background: BG, font }).render().asPng());
        return file.replace(/\\/g, '/');
      });
      const ticks = Math.round((i === frames.length - 1 ? END_HOLD : HOLD) * BOIL_FPS);
      for (let t = 0; t < ticks; t++) list.push(`file '${pngs[t % POSES.length]}'\nduration ${step}`);
      if (i === frames.length - 1) list.push(`file '${pngs[(ticks - 1) % POSES.length]}'`); // concat needs the last file twice
    });
    const listFile = join(tmp, 'list.txt');
    writeFileSync(listFile, list.join('\n') + '\n');
    const folder = join(OUT, c.slug);
    mkdirSync(folder, { recursive: true });
    const mp4 = join(folder, `${c.slug}${LANG === 'en' ? '' : `-${LANG}`}.mp4`);
    const r = spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
      '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-tune', 'animation',
      '-movflags', '+faststart', '-an', mp4], { encoding: 'utf8' });
    if (r.status !== 0) problems.push(`${c.slug}: ffmpeg failed\n${r.stderr}`);
    else { done++; console.log(`${c.slug} -> ${mp4}`); }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
console.log(`${done} of ${cards.length} videos written to ${OUT}`);
if (problems.length) {
  console.error('Problems:\n  ' + problems.join('\n  '));
  process.exit(1);
}
