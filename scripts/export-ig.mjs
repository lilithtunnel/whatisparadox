// Instagram export: turns each card's 8 frames (7 story frames + the engagement frame) into 1080x1350 PNGs.
//   node scripts/export-ig.mjs                 every published card ("yayında")
//   node scripts/export-ig.mjs monty-hall liar only these slugs (any status)
//   node scripts/export-ig.mjs --out=some/dir  output folder (default ig-export/, git-ignored)
// Output: <out>/<slug>/<slug>-1.png ... -8.png and <slug>/caption.txt (caption + hashtags, ready to paste).
//
// Needs one renderer that is deliberately NOT a project dependency (so the Cloudflare build never installs it):
//   npm install --no-save @resvg/resvg-js
// Fonts: the art asks for Georgia, then Gelasio (a Georgia look-alike with the same metrics). Windows and macOS have
// Georgia; on Linux install Gelasio. Override the fallback for unlabelled text with IG_FONT=<family>.

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outArg = args.find((a) => a.startsWith('--out='));
const OUT = resolve(ROOT, outArg ? outArg.slice(6) : 'ig-export');
const wanted = args.filter((a) => !a.startsWith('--'));

let Resvg;
try {
  ({ Resvg } = await import('@resvg/resvg-js'));
} catch {
  console.error('Missing renderer. Run this once, then try again:\n  npm install --no-save @resvg/resvg-js');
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

const font = {
  loadSystemFonts: true,
  defaultFontFamily: process.env.IG_FONT || (process.platform === 'linux' ? 'Gelasio' : 'Georgia')
};

let files = 0;
const problems = [];
for (const c of cards) {
  const frames = [...c.frames.map((f, i) => [i + 1, f.svg_ig]), [8, c.engagement?.svg_ig]];
  const folder = join(OUT, c.slug);
  mkdirSync(folder, { recursive: true });
  for (const [n, svg] of frames) {
    if (!svg) { problems.push(`${c.slug} frame ${n}: no svg_ig`); continue; }
    const img = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 }, background: '#F6F3EC', font }).render();
    if (img.width !== 1080 || img.height !== 1350) problems.push(`${c.slug} frame ${n}: ${img.width}x${img.height}, expected 1080x1350`);
    writeFileSync(join(folder, `${c.slug}-${n}.png`), img.asPng());
    files++;
  }
  writeFileSync(join(folder, 'caption.txt'), `${c.ig_caption ?? ''}\n\n${(c.hashtags ?? []).join(' ')}\n`);
}
console.log(`${files} PNG files for ${cards.length} cards written to ${OUT}`);
if (problems.length) {
  console.error('Problems:\n  ' + problems.join('\n  '));
  process.exit(1);
}
