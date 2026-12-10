// Silent film: one card as a short silent movie. An opening title card, then each frame's picture followed by an
// intertitle carrying its words, all in sepia, with gate weave, flicker, grain, scratches and dust at 8 steps a second.
//   filmSvg()   self-playing looping SVG for the site (CSS animation only, no script)   -> /p/<slug>/motion.svg
//   filmBase() / filmOverlay() / composite()  the same film in layers, for export-video.mjs to render into an MP4
// Both are built from the same segments and the same effect table, so the site and the video match step for step.
// Two layouts: SQUARE (1080x1080, the site) and VERTICAL (1080x1920, Reels/Stories/Shorts). In the vertical one the
// picture sits as a film strip in the middle, inside the area Instagram's own buttons and captions leave free.

import { play } from './stage.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const FPS = 8; // silent-film cadence: every effect changes on these steps
export const N = 12; // length of the effect cycle in steps (1.5 s)
export const SCENE = 5; // seconds a scene is on screen (staged scenes are timed to fit)
export const TITLE = 2.5; // seconds for the opening title card
export const MAX = 90; // the whole film fits in this many seconds: intertitles give way if it would not
export const SQUARE = { w: 1080, h: 1080 };
export const VERTICAL = { w: 1080, h: 1920 };
const FONT = "Georgia, Gelasio, 'Times New Roman', 'Liberation Serif', serif";
const CREAM = '#EFE6CF';
const DARK = '#100E0B';
const SITE = 'whatisparadox.com';

// Intertitles stay up long enough to read: 2 s plus about a quarter second per word, at most 10 s, on whole steps.
const steps = (sec) => Math.max(1, Math.round(sec * FPS));
export const readSecs = (text) => steps(Math.min(8, 1.5 + text.trim().split(/\s+/).length * 0.3)) / FPS;
// Intertitles put every sentence on a line of its own (a long sentence wraps within its own lines).
export const sentences = (text) => text.trim().split(/(?<=[.?!…])\s+/).filter(Boolean);

// Short intertitles written for the film (content/film/<slug>.json): { en: { frames: [7], closing }, tr: {...} }.
export function filmText(dir, slug, lang = 'en') {
  const f = join(dir, `${slug}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8'))[lang] ?? null : null;
}

const r2 = (x) => Math.round(x * 100) / 100;
const pct = (x) => Math.round(x * 100000) / 1000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Deterministic "random" (mulberry32): every build and every video gets the same scratches and dust.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(1895);
const between = (a, b) => a + (b - a) * rand();
export const EFFECTS = Array.from({ length: N }, () => ({
  weave: [r2(between(-2.5, 2.5)), r2(between(-4, 4)), r2(between(-0.2, 0.2))],
  flicker: r2(between(0, 0.14)),
  grain: [Math.round(between(0, 216)), Math.round(between(0, 216))],
  scratches: Array.from({ length: rand() < 0.55 ? 1 + (rand() < 0.3 ? 1 : 0) : 0 }, () => ({
    x: Math.round(between(90, 990)), o: r2(between(0.15, 0.45)), w: r2(between(1, 2.4)), y0: Math.round(between(-40, 300)), y1: Math.round(between(780, 1120))
  })),
  dust: Array.from({ length: Math.floor(between(0, 4)) }, () => ({
    x: Math.round(between(60, 1020)), y: Math.round(between(60, 1020)), r: r2(between(1.5, 5)), light: rand() < 0.4
  }))
}));
const GRAIN = Array.from({ length: 90 }, () => ({ x: Math.round(between(0, 216)), y: Math.round(between(0, 216)), r: r2(between(0.7, 1.7)), light: rand() < 0.45 }));

// Frame art keeps its own markup; ids get a per-segment prefix so the combined file has no duplicates.
export function innerSvg(svg, i) {
  return svg
    .replace(/^\s*<svg\b([^>]*)>/, (m, attrs) =>
      `<svg${attrs.replace(/\s(role|aria-label)="[^"]*"/g, '').replace(/\s(x|y)="[^"]*"/g, '')} x="0" y="0">`)
    .replace(/\sid="([^"]+)"/g, ` id="s${i}-$1"`);
}

// A scene is a picture, not a page: the film drops the swipe card's header (title, badge, category, "3 / 7" and its
// rules, all above y=135) and any caption sentence in the drawing, since the intertitle that follows says it. Short
// labels that belong to the drawing stay (door numbers, "1/2?", "3 / 8 = 0.375", "a white shoe"): a text is dropped
// only when it has four or more real words. The view is then cropped to the drawing's frame, slightly larger.
const words = (s) => (s.replace(/<[^>]+>/g, '').match(/\p{L}{2,}/gu) ?? []).length;
export function sceneArt(svg) {
  return svg
    .replace(/<text\b[^>]*class="ttl"[^>]*>[\s\S]*?<\/text>/g, '')
    .replace(/<g class="meta">[\s\S]*?<\/g>/g, '')
    .replace(/<text\b[^>]*\by="(\d+(?:\.\d+)?)"[^>]*>[\s\S]*?<\/text>/g, (m, y) => (+y <= 135 ? '' : m))
    .replace(/<path d="M\d+,1\d\d L\d+,1\d\d" stroke-width="3"\s*\/>/g, (m) => {
      const ys = [...m.matchAll(/,(\d+)/g)].map((x) => +x[1]);
      return ys.every((y) => y <= 135) ? '' : m;
    })
    .replace(/<text\b[^>]*>[\s\S]*?<\/text>/g, (m) => (words(m) >= 4 ? '' : m))
    .replace(/viewBox="0 0 1080 1080"/, 'viewBox="70 100 940 940"');
}

// Balanced wrap: as few lines as the width allows, then the narrowest width that keeps that count (no lone last word).
function wrap(text, perLine) {
  const lines = greedy(text, perLine);
  let best = lines;
  for (let w = perLine - 1; w > 8; w--) {
    const l = greedy(text, w);
    if (l.length > lines.length) break;
    best = l;
  }
  return best;
}
function greedy(text, perLine) {
  const lines = [];
  let line = '';
  for (const w of text.trim().split(/\s+/)) {
    if (line && (line + ' ' + w).length > perLine) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  if (line) lines.push(line);
  return lines;
}

const ornament = (y) =>
  `<path d="M430,${y} H515 M565,${y} H650" stroke="${CREAM}" stroke-width="2"/><path d="M540,${y - 11} L551,${y} L540,${y + 11} L529,${y} Z" fill="${CREAM}"/>`;
function cardFrame({ w, h }) {
  const corners = [[64, 64], [w - 64, 64], [64, h - 64], [w - 64, h - 64]]
    .map(([x, y]) => `<path d="M${x},${y - 12} L${x + 12},${y} L${x},${y + 12} L${x - 12},${y} Z" fill="${CREAM}"/>`).join('');
  return `<rect width="${w}" height="${h}" fill="${DARK}"/><rect x="64" y="64" width="${w - 128}" height="${h - 128}" fill="none" stroke="${CREAM}" stroke-width="4"/><rect x="82" y="82" width="${w - 164}" height="${h - 164}" fill="none" stroke="${CREAM}" stroke-width="1.5"/>${corners}`;
}

function textBlock(lines, size, cy, extra = '') {
  const lh = size * 1.32;
  const y0 = cy - ((lines.length - 1) * lh) / 2 + size * 0.34;
  return lines.map((l, i) =>
    `<text x="540" y="${r2(y0 + i * lh)}" font-size="${size}" text-anchor="middle" fill="${CREAM}" font-family="${FONT}"${extra}>${esc(l)}</text>`).join('');
}
const smallText = (s, y, size = 30, extra = '') =>
  `<text x="540" y="${y}" font-size="${size}" text-anchor="middle" fill="${CREAM}" font-family="${FONT}"${extra}>${esc(s)}</text>`;

export function intertitle(text, L = SQUARE) {
  const len = text.length;
  const tall = L.h > L.w;
  // Vertical cards have room for bigger type: phones show the whole frame small.
  const size = (len > 190 ? 42 : len > 140 ? 46 : len > 90 ? 52 : 58) + (tall ? 10 : 0);
  const groups = sentences(text).map((t) => wrap(t, Math.floor((tall ? 880 : 760) / (size * 0.5))));
  const lh = size * 1.32, sg = size * 0.5; // line height, extra space between sentences
  const height = groups.reduce((a, g) => a + g.length, 0) * lh - lh + (groups.length - 1) * sg;
  const cy = L.h / 2;
  let y = cy - height / 2 + size * 0.34;
  const body = groups.map((g) => g.map((l) => { const t = `<text x="${L.w / 2}" y="${r2(y)}" font-size="${size}" text-anchor="middle" fill="${CREAM}" font-family="${FONT}">${esc(l)}</text>`; y += lh; return t; }).join('') + ((y += sg), '')).join('');
  const gap = tall ? Math.max(350, height / 2 + size + 120) : Math.max(350, height / 2 + size + 60);
  return `${cardFrame(L)}${ornament(cy - gap)}${body}${ornament(cy + gap)}`;
}

function titleCard(title, brand, sub, L) {
  const size = title.length > 26 ? 66 : 82;
  const lines = wrap(title, Math.floor(820 / (size * 0.52)));
  const d = (L.h - 1080) / 2; // the square design, centred
  return `${cardFrame(L)}${smallText(brand, 300 + d, 30, ' letter-spacing="8"')}${
    ornament(360 + d)}${textBlock(lines, size, 530 + d, ' font-weight="700"')}${ornament(720 + d)}${textBlock([sub], 36, 790 + d, ' font-style="italic"')}${
    L.h > L.w ? smallText(SITE, 980 + d, 30, ' letter-spacing="3"') : ''}`; // above Instagram's caption area
}

// Vertical scene: the square picture as a frame of film, sprocket holes down both sides, the name above and the address below.
function stripScene(art, brand, L) {
  const side = 64, size = L.w - 2 * side, top = Math.round((L.h - size) / 2);
  const holes = [];
  for (let y = 18; y < L.h; y += 92) {
    for (const x of [16, L.w - 48]) holes.push(`<rect x="${x}" y="${y}" width="32" height="50" rx="7" fill="#D9CBA8" opacity="0.85"/>`);
  }
  return `<rect width="${L.w}" height="${L.h}" fill="${DARK}"/>${holes.join('')}` +
    `<path d="M${side - 4},0 V${L.h} M${L.w - side + 4},0 V${L.h}" stroke="#2A241C" stroke-width="3"/>` +
    smallText(brand, top - 70, 34, ' letter-spacing="8"') +
    `<g transform="translate(${side} ${top}) scale(${r2(size / 1080 * 10000) / 10000})">${art}</g>` +
    smallText(SITE, top + size + 92, 30, ' letter-spacing="3"');
}

// Segments: [{ steps, body, at?, anim? }]. frames: [{ svg, text }]; a frame without text gets no intertitle.
// staged: optional hand-written scenes (content/scenes/<slug>.mjs, see stage.mjs), one per frame or null; a staged
// scene replaces the still drawing with actors that move, and carries its own length.
export function segments({ title, frames, brand = 'WHAT IS PARADOX?', sub = 'a paradox in seven scenes', closing, layout = SQUARE, staged = [] }) {
  const L = layout;
  const tall = L.h > L.w;
  const place = (art) => (tall ? stripScene(art, brand, L) : art);
  const out = [{ steps: steps(TITLE), body: titleCard(title, brand, sub, L) }];
  frames.forEach((f, i) => {
    if (staged[i]) {
      const p = play(staged[i], `a${out.length}`, steps(SCENE));
      out.push({ steps: p.steps, body: place(p.body), at: (t) => place(p.at(t)), anim: p.anim });
    } else out.push({ steps: steps(SCENE), body: place(innerSvg(sceneArt(f.svg), i)) });
    if (f.text) out.push({ steps: steps(readSecs(f.text)), body: intertitle(f.text, L), read: true });
  });
  if (closing) out.push({ steps: steps(readSecs(closing) + 1), body: intertitle(closing, L), read: true });
  // Too long for MAX: shorten the intertitles evenly, never below 3 seconds.
  const fixed = out.filter((s) => !s.read).reduce((a, s) => a + s.steps, 0);
  const read = out.filter((s) => s.read).reduce((a, s) => a + s.steps, 0);
  const room = steps(MAX) - fixed;
  if (read > room) for (const s of out) if (s.read) s.steps = Math.max(steps(3), Math.floor((s.steps * room) / read));
  return out;
}

const defs = `<defs>
<filter id="sepia" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.238 0.467 0.087 0 0.118  0.224 0.440 0.082 0 0.094  0.191 0.375 0.070 0 0.071  0 0 0 1 0"/></filter>
<radialGradient id="vig" cx="50%" cy="50%" r="72%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.62"/></radialGradient>
<pattern id="grain" width="216" height="216" patternUnits="userSpaceOnUse">${
  GRAIN.map((g) => `<circle cx="${g.x}" cy="${g.y}" r="${g.r}" fill="${g.light ? '#FFF6E0' : '#2A2118'}" opacity="0.32"/>`).join('')}</pattern>
</defs>`;

// Scratches and dust are laid out on 1080x1080 and stretched to the frame height.
const specks = (e, L) => {
  const sy = L.h / 1080;
  return e.scratches.map((s) => `<path d="M${s.x},${Math.round(s.y0 * sy)} L${s.x + 3},${Math.round(s.y1 * sy)}" stroke="#F4EBD6" stroke-width="${s.w}" opacity="${s.o}"/>`).join('') +
    e.dust.map((d) => `<circle cx="${d.x}" cy="${Math.round(d.y * sy)}" r="${d.r}" fill="${d.light ? '#F4EBD6' : '#0B0907'}" opacity="0.7"/>`).join('');
};
const weaveT = ([dx, dy, r], L) => `translate(${dx} ${dy}) rotate(${r} ${L.w / 2} ${L.h / 2})`;

// Site: the whole film as one looping SVG.
export function filmSvg({ segs, title, label, layout = SQUARE }) {
  const { w, h } = layout;
  const total = segs.reduce((a, s) => a + s.steps, 0);
  const T = r2(total / FPS);
  const P = r2(N / FPS);
  let at = 0;
  // Staged actors: one keyframe per step where the pose changes, placed on the film's whole timeline.
  const actorCss = (s, start) => (s.anim ?? []).map(({ cls, steps: poses }) => {
    let last = '', k = '';
    poses.forEach((p, t) => {
      const v = `transform:${p.tr};opacity:${p.o}`;
      if (v !== last) { k += `${pct((start + t) / total)}%{${v}}`; last = v; }
    });
    return `.${cls}{transform-origin:0 0;transform-box:view-box;animation:${cls} ${T}s step-end infinite}@keyframes ${cls}{${k}}`;
  }).join('');
  const segCss = segs.map((s, j) => {
    const a = pct(at / total), b = pct((at + s.steps) / total);
    const ac = actorCss(s, at);
    at += s.steps;
    const keys = j === 0 ? `0%{opacity:1}${b}%{opacity:0}` : `0%{opacity:0}${a}%{opacity:1}${b < 100 ? `${b}%{opacity:0}` : ''}`;
    return `.q${j}{animation:q${j} ${T}s step-end infinite}@keyframes q${j}{${keys}}${ac}`;
  }).join('');
  const cyc = (prop, val) => EFFECTS.map((e, k) => `${pct(k / N)}%{${prop}:${val(e)}}`).join('');
  const css =
    `.q{opacity:0}.q0{opacity:1}${segCss}` +
    `.wv{transform-origin:${w / 2}px ${h / 2}px;animation:wv ${P}s step-end infinite}@keyframes wv{${cyc('transform', (e) => `translate(${e.weave[0]}px,${e.weave[1]}px) rotate(${e.weave[2]}deg)`)}}` +
    `.gr{animation:gr ${P}s step-end infinite}@keyframes gr{${cyc('transform', (e) => `translate(${-e.grain[0]}px,${-e.grain[1]}px)`)}}` +
    `.fl{opacity:0;animation:fl ${P}s step-end infinite}@keyframes fl{${cyc('opacity', (e) => e.flicker)}}` +
    `.k{opacity:0;animation:k ${P}s step-end infinite}@keyframes k{0%{opacity:1}${pct(1 / N)}%{opacity:0}100%{opacity:0}}` +
    EFFECTS.map((_, k) => (k ? `.k${k}{animation-delay:${r2(k / FPS - P)}s}` : '')).join('') +
    `@media (prefers-reduced-motion:reduce){.wv,.gr,.fl,.k{animation:none}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label ?? title)}">
<title>${esc(title)}</title>
${defs}
<style>${css}</style>
<rect width="${w}" height="${h}" fill="${DARK}"/>
<g filter="url(#sepia)"><g class="wv">
${segs.map((s, j) => `<g class="q q${j}">${s.body}</g>`).join('\n')}
</g></g>
<rect width="${w}" height="${h}" fill="url(#vig)"/>
<rect class="gr" width="${w + 216}" height="${h + 216}" fill="url(#grain)"/>
${EFFECTS.map((e, k) => `<g class="k k${k}">${specks(e, layout)}</g>`).join('')}
<rect class="fl" width="${w}" height="${h}" fill="#000"/>
</svg>
`;
}

// Video, in layers (fast): the sepia picture of segment j once, the effect overlay of step k once,
// then each moment is the picture moved by that step's weave with the overlay on top.
// t: the step within a staged scene (ignored for still segments).
export function filmBase(segs, j, layout = SQUARE, t = 0) {
  const { w, h } = layout;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs}
<g filter="url(#sepia)">${segs[j].at ? segs[j].at(t) : segs[j].body}</g></svg>`;
}
export function filmOverlay(k, layout = SQUARE) {
  const { w, h } = layout;
  const e = EFFECTS[k];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${defs}
<rect width="${w}" height="${h}" fill="url(#vig)"/>
<rect width="${w + 216}" height="${h + 216}" fill="url(#grain)" transform="translate(${-e.grain[0]} ${-e.grain[1]})"/>
${specks(e, layout)}
<rect width="${w}" height="${h}" fill="#000" opacity="${e.flicker}"/>
</svg>`;
}
export function composite(baseHref, overlayHref, k, layout = SQUARE) {
  const { w, h } = layout;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<rect width="${w}" height="${h}" fill="${DARK}"/>
<image width="${w}" height="${h}" xlink:href="${baseHref}" transform="${weaveT(EFFECTS[k].weave, layout)}"/>
<image width="${w}" height="${h}" xlink:href="${overlayHref}"/></svg>`;
}
