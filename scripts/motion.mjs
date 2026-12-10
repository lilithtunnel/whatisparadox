// Silent film: one card as a short silent movie. An opening title card, then each frame's picture followed by an
// intertitle carrying its words, all in sepia, with gate weave, flicker, grain, scratches and dust at 8 steps a second.
//   filmSvg()   self-playing looping SVG for the site (CSS animation only, no script)   -> /p/<slug>/motion.svg
//   filmStill() one moment of the same film as a static SVG, for export-video.mjs to render into an MP4
// Both are built from the same segments and the same effect table, so the site and the video match step for step.

export const FPS = 8; // silent-film cadence: every effect changes on these steps
export const N = 12; // length of the effect cycle in steps (1.5 s)
export const SCENE = 3.2; // seconds a picture is on screen
export const TITLE = 3.5; // seconds for the opening title card
const S = 1080;
const FONT = "Georgia, Gelasio, 'Times New Roman', 'Liberation Serif', serif";
const CREAM = '#EFE6CF';
const DARK = '#100E0B';

// Intertitles stay up long enough to read: 2 s plus about a quarter second per word, at most 10 s, on whole steps.
const steps = (sec) => Math.max(1, Math.round(sec * FPS));
export const readSecs = (text) => steps(Math.min(10, 2 + text.trim().split(/\s+/).length * 0.27)) / FPS;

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
const corners = [[64, 64], [1016, 64], [64, 1016], [1016, 1016]]
  .map(([x, y]) => `<path d="M${x},${y - 12} L${x + 12},${y} L${x},${y + 12} L${x - 12},${y} Z" fill="${CREAM}"/>`).join('');
const cardFrame = `<rect width="${S}" height="${S}" fill="${DARK}"/><rect x="64" y="64" width="952" height="952" fill="none" stroke="${CREAM}" stroke-width="4"/><rect x="82" y="82" width="916" height="916" fill="none" stroke="${CREAM}" stroke-width="1.5"/>${corners}`;

function textBlock(lines, size, cy, extra = '') {
  const lh = size * 1.32;
  const y0 = cy - ((lines.length - 1) * lh) / 2 + size * 0.34;
  return lines.map((l, i) =>
    `<text x="540" y="${r2(y0 + i * lh)}" font-size="${size}" text-anchor="middle" fill="${CREAM}" font-family="${FONT}"${extra}>${esc(l)}</text>`).join('');
}

export function intertitle(text) {
  const len = text.length;
  const size = len > 190 ? 42 : len > 140 ? 46 : len > 90 ? 52 : 58;
  const lines = wrap(text, Math.floor(760 / (size * 0.5)));
  return `${cardFrame}${ornament(190)}${textBlock(lines, size, 540)}${ornament(890)}`;
}

function titleCard(title, brand, sub) {
  const size = title.length > 26 ? 66 : 82;
  const lines = wrap(title, Math.floor(820 / (size * 0.52)));
  return `${cardFrame}<text x="540" y="300" font-size="30" text-anchor="middle" fill="${CREAM}" font-family="${FONT}" letter-spacing="8">${esc(brand)}</text>${
    ornament(360)}${textBlock(lines, size, 530, ' font-weight="700"')}${ornament(720)}${textBlock([sub], 36, 790, ' font-style="italic"')}`;
}

// Segments: [{ steps, body }]. frames: [{ svg, text }]; a frame without text gets no intertitle.
export function segments({ title, frames, brand = 'WHAT IS PARADOX?', sub = 'a paradox in seven scenes', closing }) {
  const out = [{ steps: steps(TITLE), body: titleCard(title, brand, sub) }];
  frames.forEach((f, i) => {
    out.push({ steps: steps(SCENE), body: innerSvg(f.svg, i) });
    if (f.text) out.push({ steps: steps(readSecs(f.text)), body: intertitle(f.text) });
  });
  if (closing) out.push({ steps: steps(readSecs(closing) + 1), body: intertitle(closing) });
  return out;
}

const defs = `<defs>
<filter id="sepia" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0.238 0.467 0.087 0 0.118  0.224 0.440 0.082 0 0.094  0.191 0.375 0.070 0 0.071  0 0 0 1 0"/></filter>
<radialGradient id="vig" cx="50%" cy="50%" r="72%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.62"/></radialGradient>
<pattern id="grain" width="216" height="216" patternUnits="userSpaceOnUse">${
  GRAIN.map((g) => `<circle cx="${g.x}" cy="${g.y}" r="${g.r}" fill="${g.light ? '#FFF6E0' : '#2A2118'}" opacity="0.32"/>`).join('')}</pattern>
</defs>`;

const specks = (e) =>
  e.scratches.map((s) => `<path d="M${s.x},${s.y0} L${s.x + 3},${s.y1}" stroke="#F4EBD6" stroke-width="${s.w}" opacity="${s.o}"/>`).join('') +
  e.dust.map((d) => `<circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="${d.light ? '#F4EBD6' : '#0B0907'}" opacity="0.7"/>`).join('');
const weaveT = ([dx, dy, r]) => `translate(${dx} ${dy}) rotate(${r} 540 540)`;

// Site: the whole film as one looping SVG.
export function filmSvg({ segs, title, label }) {
  const total = segs.reduce((a, s) => a + s.steps, 0);
  const T = r2(total / FPS);
  const P = r2(N / FPS);
  let at = 0;
  const segCss = segs.map((s, j) => {
    const a = pct(at / total), b = pct((at + s.steps) / total);
    at += s.steps;
    const keys = j === 0 ? `0%{opacity:1}${b}%{opacity:0}` : `0%{opacity:0}${a}%{opacity:1}${b < 100 ? `${b}%{opacity:0}` : ''}`;
    return `.q${j}{animation:q${j} ${T}s step-end infinite}@keyframes q${j}{${keys}}`;
  }).join('');
  const cyc = (prop, val) => EFFECTS.map((e, k) => `${pct(k / N)}%{${prop}:${val(e)}}`).join('');
  const css =
    `.q{opacity:0}.q0{opacity:1}${segCss}` +
    `.wv{transform-origin:540px 540px;animation:wv ${P}s step-end infinite}@keyframes wv{${cyc('transform', (e) => `translate(${e.weave[0]}px,${e.weave[1]}px) rotate(${e.weave[2]}deg)`)}}` +
    `.gr{animation:gr ${P}s step-end infinite}@keyframes gr{${cyc('transform', (e) => `translate(${-e.grain[0]}px,${-e.grain[1]}px)`)}}` +
    `.fl{opacity:0;animation:fl ${P}s step-end infinite}@keyframes fl{${cyc('opacity', (e) => e.flicker)}}` +
    `.k{opacity:0;animation:k ${P}s step-end infinite}@keyframes k{0%{opacity:1}${pct(1 / N)}%{opacity:0}100%{opacity:0}}` +
    EFFECTS.map((_, k) => (k ? `.k${k}{animation-delay:${r2(k / FPS - P)}s}` : '')).join('') +
    `@media (prefers-reduced-motion:reduce){.wv,.gr,.fl,.k{animation:none}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="${esc(label ?? title)}">
<title>${esc(title)}</title>
${defs}
<style>${css}</style>
<rect width="${S}" height="${S}" fill="${DARK}"/>
<g filter="url(#sepia)"><g class="wv">
${segs.map((s, j) => `<g class="q q${j}">${s.body}</g>`).join('\n')}
</g></g>
<rect width="${S}" height="${S}" fill="url(#vig)"/>
<rect class="gr" width="${S + 216}" height="${S + 216}" fill="url(#grain)"/>
${EFFECTS.map((e, k) => `<g class="k k${k}">${specks(e)}</g>`).join('')}
<rect class="fl" width="${S}" height="${S}" fill="#000"/>
</svg>
`;
}

// Video, in layers (fast): the sepia picture of segment j once, the effect overlay of step k once,
// then each moment is the picture moved by that step's weave with the overlay on top (see composite()).
export function filmBase(segs, j) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">${defs}
<g filter="url(#sepia)">${segs[j].body}</g></svg>`;
}
export function filmOverlay(k) {
  const e = EFFECTS[k];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">${defs}
<rect width="${S}" height="${S}" fill="url(#vig)"/>
<rect width="${S + 216}" height="${S + 216}" fill="url(#grain)" transform="translate(${-e.grain[0]} ${-e.grain[1]})"/>
${specks(e)}
<rect width="${S}" height="${S}" fill="#000" opacity="${e.flicker}"/>
</svg>`;
}
export function composite(baseHref, overlayHref, k) {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
<rect width="${S}" height="${S}" fill="${DARK}"/>
<image width="${S}" height="${S}" xlink:href="${baseHref}" transform="${weaveT(EFFECTS[k].weave)}"/>
<image width="${S}" height="${S}" xlink:href="${overlayHref}"/></svg>`;
}

// Video: segment j at effect step k, as a single still (slower; same picture as the layered path).
export function filmStill(segs, j, k) {
  const e = EFFECTS[k];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">${defs}
<rect width="${S}" height="${S}" fill="${DARK}"/>
<g filter="url(#sepia)"><g transform="${weaveT(e.weave)}">${segs[j].body}</g></g>
<rect width="${S}" height="${S}" fill="url(#vig)"/>
<rect width="${S + 216}" height="${S + 216}" fill="url(#grain)" transform="translate(${-e.grain[0]} ${-e.grain[1]})"/>
${specks(e)}
<rect width="${S}" height="${S}" fill="#000" opacity="${e.flicker}"/>
</svg>`;
}
