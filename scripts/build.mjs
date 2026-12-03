// whatisparadox.com static build. No dependencies.
// Reads content/cards/*.json + content/site.json, writes dist/.
//   node scripts/build.mjs            production: only status "yayında" cards, validated, build fails on errors
//   node scripts/build.mjs --preview  (or PREVIEW=1) preview: drafts included, noindex everywhere, never deploy this output
//   node scripts/build.mjs --check    validate only, write nothing
//   node scripts/build.mjs --strict   validate ALL cards (drafts too) against the publish gate, write nothing
// Output: dist/ (production), dist-preview/ (preview). Override with OUT=<dir>.

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW = process.env.PREVIEW === '1' || process.argv.includes('--preview');
const DIST = join(ROOT, process.env.OUT || (PREVIEW ? 'dist-preview' : 'dist'));
const CHECK_ONLY = process.argv.includes('--check') || process.argv.includes('--strict');
const STRICT = process.argv.includes('--strict'); // validate every card, drafts included
const SITE_URL = 'https://whatisparadox.com';
const BADGES = ['solved', 'debated', 'open'];
const CATEGORIES = [
  ['chance-statistics', 'Chance & Statistics', 'How numbers fool us.'],
  ['infinity-numbers', 'Infinity & Numbers', 'When size and measure surprise us.'],
  ['logic-language', 'Logic & Language', 'What happens when sentences turn back on themselves.'],
  ['identity-meaning', 'Identity & Meaning', 'What do "same", "real" and "possible" mean?'],
  ['choice-strategy', 'Choice & Strategy', 'Why choosing wisely is hard.'],
  ['cosmos-time', 'Cosmos & Time', 'Why the universe and time seem to contradict themselves.']
];
const catSlug = (name) => CATEGORIES.find((c) => c[1] === name)?.[0];

const site = JSON.parse(readFileSync(join(ROOT, 'content/site.json'), 'utf8'));
const cardsDir = join(ROOT, 'content/cards');
const cards = readdirSync(cardsDir)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => ({ ...JSON.parse(readFileSync(join(cardsDir, f), 'utf8')), _file: f }));

// ---------- helpers ----------
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const words = (s) => (String(s ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'’/.-]*/gu) ?? []).length;
const isUrl = (u) => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u);

// ---------- schema validation (sema.md v0.2 §6) ----------
// Visible text of an SVG, normalised, so we can check the baked-in text matches the source field.
const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}\/]+/gu, '');
const svgText = (svg) => norm([...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ')).join(' '));
const sameText = (svg, text) => svgText(svg).includes(norm(text));
function validate(card) {
  const e = [];
  const need = (ok, msg) => { if (!ok) e.push(msg); };
  need(/^[a-z0-9-]+$/.test(card.slug ?? ''), 'slug must be lowercase letters, digits, hyphens');
  need(card.title, 'title missing');
  need(BADGES.includes(card.badge), 'badge must be solved | debated | open');
  need(card.badge_reason, 'badge_reason missing');
  need(catSlug(card.category), `category must be one of: ${CATEGORIES.map((c) => c[1]).join(' | ')}`);
  need(Array.isArray(card.sources) && card.sources.length > 0, 'sources empty');
  (card.sources ?? []).forEach((s, i) => {
    need(s.title, `source ${i + 1}: title missing`);
    need(s.url === null || isUrl(s.url), `source ${i + 1}: url must be https or null`);
  });
  need(Array.isArray(card.frames) && card.frames.length === 7, 'frames must be exactly 7');
  (card.frames ?? []).forEach((f, i) => {
    const n = i + 1;
    need(f.n === n, `frame ${n}: n must be ${n}`);
    if (!f.svg) { e.push(`frame ${n}: svg missing`); }
    else {
      need(/viewBox="0 0 1080 1080"/.test(f.svg), `frame ${n}: svg needs viewBox="0 0 1080 1080"`);
      need(!/<script|<foreignObject|\son[a-z]+\s*=|javascript:|href\s*=\s*["']https?:/i.test(f.svg),
        `frame ${n}: svg contains script, event handler, foreignObject or external link`);
    }
    if (!f.svg_ig) { e.push(`frame ${n}: svg_ig missing`); }
    else {
      need(/viewBox="0 0 1080 1350"/.test(f.svg_ig), `frame ${n}: svg_ig needs viewBox="0 0 1080 1350"`);
      need(!/<script|<foreignObject|\son[a-z]+\s*=|javascript:|href\s*=\s*["']https?:/i.test(f.svg_ig),
        `frame ${n}: svg_ig contains script, event handler, foreignObject or external link`);
      need(sameText(f.svg_ig, f.text_ig), `frame ${n}: svg_ig text does not contain text_ig verbatim`);
    }
    need(f.alt, `frame ${n}: alt missing`);
    const ws = words(f.text_site);
    need(ws >= 40 && ws <= 50, `frame ${n}: text_site is ${ws} words, must be 40-50`);
    const wi = words(f.text_ig);
    need(wi >= 1 && wi <= 30, `frame ${n}: text_ig is ${wi} words, must be 1-30`);
  });
  need(Array.isArray(card.hashtags) && card.hashtags.length >= 1 && card.hashtags.length <= 5, 'hashtags: 1 to 5');
  need(card.ig_caption && !/#/.test(card.ig_caption), 'ig_caption missing or contains a hashtag (hashtags live in hashtags[])');
  const en = card.engagement;
  if (!en) e.push('engagement missing');
  else {
    const wq = words(en.question);
    need(wq >= 1 && wq <= 30, `engagement.question is ${wq} words, must be 1-30`);
    need(en.alt, 'engagement.alt missing');
    if (!en.svg_ig) e.push('engagement.svg_ig missing');
    else {
      need(/viewBox="0 0 1080 1350"/.test(en.svg_ig), 'engagement.svg_ig needs viewBox="0 0 1080 1350"');
      need(!/<script|<foreignObject|\son[a-z]+\s*=|javascript:|href\s*=\s*["']https?:/i.test(en.svg_ig), 'engagement.svg_ig contains script, event handler, foreignObject or external link');
      need(sameText(en.svg_ig, en.question), 'engagement.svg_ig text does not contain engagement.question verbatim');
    }
    if (!en.svg) e.push('engagement.svg missing');
    else {
      need(/viewBox="0 0 1080 1080"/.test(en.svg), 'engagement.svg needs viewBox="0 0 1080 1080"');
      need(!/<script|<foreignObject|\son[a-z]+\s*=|javascript:|href\s*=\s*["']https?:/i.test(en.svg), 'engagement.svg contains script, event handler, foreignObject or external link');
    }
  }
  return e;
}

const problems = [];
for (const c of cards) {
  if (STRICT || c.status === 'yayında') validate(c).forEach((m) => problems.push(`${c._file}: ${m}`));
}
if (problems.length) {
  console.error(`${STRICT ? 'STRICT CHECK FAILED' : 'BUILD FAILED. A card marked "yayında"'} does not meet the schema:\n  ` + problems.join('\n  '));
  process.exit(1);
}
const visible = cards.filter((c) => PREVIEW || c.status === 'yayında');
console.log(`cards: ${cards.length} total, ${visible.length} in this build (${PREVIEW ? 'PREVIEW' : 'PRODUCTION'})${STRICT ? ', strict check passed' : ''}`);
if (CHECK_ONLY) process.exit(0);

// ---------- templates ----------
const pageVisible = (p) => PREVIEW || !p.draft;
const nav = () => {
  const items = [
    ...BADGES.map((b) => [`/${b}/`, site.badges[b].label]),
    ...(visible.length ? [['/random/', 'Random']] : []),
    ...(pageVisible(site.about) ? [['/about/', 'About']] : []),
    ...(pageVisible(site.calendar) ? [['/calendar/', 'Calendar']] : [])
  ];
  return items.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('');
};

const layout = ({ title, description, path, body }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${PREVIEW ? '<meta name="robots" content="noindex, nofollow">' : `<link rel="canonical" href="${SITE_URL}${path}">`}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/style.css">
</head>
<body>
${PREVIEW ? '<div class="preview">PREVIEW BUILD · drafts visible · not for deploy</div>' : ''}
<header class="top"><a class="brand" href="/">WHAT IS PARADOX?</a><nav>${nav()}</nav></header>
<main>
${body}
</main>
<footer class="foot">WHAT IS PARADOX? · whatisparadox.com</footer>
<script src="/deck.js" defer></script>
</body>
</html>
`;

const badgePill = (b) =>
  `<span class="pill pill-${b}" title="${esc(site.badges[b].blurb)}"><span aria-hidden="true">${site.badges[b].glyph}</span> ${esc(site.badges[b].label)}</span>`;

const cardRow = (c) =>
  `<li><a href="/p/${c.slug}/"><span class="row-title">${esc(c.title)}</span> ${badgePill(c.badge)}${
    PREVIEW && c.status !== 'yayında' ? ` <span class="draft">${esc(c.status)}</span>` : ''}</a></li>`;

const DAY = { Tuesday: 0, Thursday: 1, Saturday: 2 };
const slotKey = (c) => {
  const m = /Week (\d+) · (\w+)/.exec(c.slot ?? '');
  return m ? Number(m[1]) * 10 + (DAY[m[2]] ?? 0) : 999;
};
const bySlot = (list) => [...list].sort((a, b) => slotKey(a) - slotKey(b));
const thumb = (c) => (c.frames[0]?.svg ?? '').replace(/ id="(art|text)"/g, '');
const cardTile = (c) =>
  `<li><a class="tile" href="/p/${c.slug}/"><span class="art thumb" aria-hidden="true">${thumb(c)}</span><span class="tile-title">${esc(c.title)}</span>${badgePill(c.badge)}${
    PREVIEW && c.status !== 'yayında' ? ` <span class="draft">${esc(c.status)}</span>` : ''}</a></li>`;
const grid = (list) => `<ul class="grid">${bySlot(list).map(cardTile).join('')}</ul>`;
const randomButton = () =>
  visible.length ? `<p class="rand"><a class="btn" href="/random/" data-random>Random paradox ⤳</a></p>` : '';

function frameHtml(f) {
  const n = f.n;
  if (!f.svg) {
    return `<figure class="frame pending"><div class="art"><span>Frame ${n}<br>waiting for Athena</span></div><figcaption>${
      f.text_site ? esc(f.text_site) : '<em>Text waiting for Hermes.</em>'}</figcaption></figure>`;
  }
  return `<figure class="frame"><div class="art" role="img" aria-label="${esc(f.alt)}">${f.svg}</div><figcaption>${esc(f.text_site)}</figcaption></figure>`;
}

function cardPage(c) {
  const sources = c.sources
    .map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.title)}</a>` : esc(s.title)}</li>`)
    .join('');
  const body = `<article>
<p class="meta">${badgePill(c.badge)} <a class="cat" href="/c/${catSlug(c.category)}/">${esc(c.category)}</a>${PREVIEW ? ` <span class="draft">${esc(c.status)}</span> <a class="cat" href="/ig/${c.slug}/">Instagram preview</a>` : ''}</p>
<h1>${esc(c.title)}</h1>
<div class="deck" data-deck><div class="frames">${c.frames.map(frameHtml).join('')}</div></div>
<aside class="why"><h2>Why this badge?</h2><p>${c.badge_reason ? esc(c.badge_reason) : '<em>Waiting for the badge note.</em>'}</p></aside>
<section class="sources"><h2>Sources</h2><ul>${sources}</ul></section>
</article>`;
  return layout({
    title: `${c.title} · WHAT IS PARADOX?`,
    description: c.frames[0]?.text_site ? c.frames[0].text_site.slice(0, 155) : `${c.title}, explained like you're five.`,
    path: `/p/${c.slug}/`,
    body
  });
}

const IG_BADGE_GLYPH = { solved: '●', debated: '◐', open: '○' };
function igFrame(c, i) {
  const f = c.frames[i];
  if (!f.svg_ig) return `<div class="ig ig-empty">Frame ${i + 1}: waiting</div>`;
  const badge = i === 6 ? `<span class="ig-badge">${IG_BADGE_GLYPH[c.badge]} ${esc(site.badges[c.badge].label)}</span>` : '';
  return `<div class="ig"><div class="ig-art-full" role="img" aria-label="${esc(f.alt)}">${f.svg_ig}</div>${badge}</div>`;
}
function igPage(c) {
  const en = c.engagement;
  const frame8 = en?.svg_ig
    ? `<div class="ig"><div class="ig-art-full" role="img" aria-label="${esc(en.alt)}">${en.svg_ig}</div></div>`
    : '<div class="ig ig-empty">Frame 8: waiting</div>';
  const tags = (c.hashtags ?? []).join(' ');
  const body = `<h1>Instagram preview: ${esc(c.title)}</h1>
<p class="draft-note">Preview only. Frames are 1080×1350 (4:5): art 1080×1080 on top, text_ig in the 1080×270 strip, both inside one SVG. Frame 7 carries the badge (template overlay); frame 8 = engagement.</p>
<div class="igrow">${[0, 1, 2, 3, 4, 5, 6].map((i) => igFrame(c, i)).join('')}${frame8}</div>
<h2>Caption</h2><p>${esc(c.ig_caption ?? '')}</p><p class="cat">${esc(tags)}</p>`;
  return layout({ title: `IG preview · ${c.title}`, description: 'Instagram preview', path: `/ig/${c.slug}/`, body });
}

const tabs = (current) => {
  const used = CATEGORIES.filter(([, name]) => visible.some((c) => c.category === name));
  if (!used.length) return '';
  const item = (href, label, key) => `<a href="${href}"${current === key ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  return `<nav class="tabs" aria-label="Categories">${item('/', 'All', 'all')}${used.map(([slug, name]) => item(`/c/${slug}/`, name, slug)).join('')}</nav>`;
};

function categoryPage([slug, name, blurb]) {
  const list = visible.filter((c) => c.category === name);
  const body = `<h1>${esc(name)}</h1><p class="blurb">${esc(blurb)}</p>${tabs(slug)}${randomButton()}${grid(list)}`;
  return layout({ title: `${name} · WHAT IS PARADOX?`, description: blurb, path: `/c/${slug}/`, body });
}

function homePage() {
  const body = `<section class="hero"><h1>${esc(site.tagline)}</h1><p>${esc(site.intro)}</p></section>
${visible.length ? '' : '<p class="soon">The first paradox lands soon.</p>'}
${tabs('all')}
${randomButton()}
${visible.length ? grid(visible) : ''}`;
  return layout({ title: 'WHAT IS PARADOX?', description: site.tagline, path: '/', body });
}

function randomPage() {
  const slugs = visible.map((c) => c.slug);
  const body = `<h1>Random paradox</h1><p>Picking one for you… <a href="/p/${slugs[0]}/">Open the first paradox</a> if nothing happens.</p><div hidden data-slugs="${slugs.join(',')}"></div><script src="/random.js" defer></script>`;
  return layout({ title: 'Random paradox · WHAT IS PARADOX?', description: 'Open a random paradox.', path: '/random/', body });
}

function badgePage(b) {
  const list = visible.filter((c) => c.badge === b);
  const body = `<h1>${badgePill(b)}</h1><p class="blurb">${esc(site.badges[b].blurb)}</p>${
    list.length ? grid(list) : '<p class="empty">Nothing here yet.</p>'}`;
  return layout({ title: `${site.badges[b].label} paradoxes · WHAT IS PARADOX?`, description: site.badges[b].blurb, path: `/${b}/`, body });
}

function textPage(key, path, extra = '') {
  const p = site[key];
  const body = `<h1>${esc(p.title)}</h1>${PREVIEW && p.draft ? `<p class="draft-note">${esc(p.note)}</p>` : ''}${
    p.paragraphs.map((t) => `<p>${esc(t)}</p>`).join('')}${
    (p.sections || []).map((s) => `<h2>${esc(s.title)}</h2><p>${esc(s.text)}${s.link ? `<a href="${esc(s.link.url)}" rel="noopener">${esc(s.link.label)}</a>` : ''}</p>`).join('')}${extra}`;
  return layout({ title: `${p.title} · WHAT IS PARADOX?`, description: p.paragraphs[0], path, body });
}

const calendarExtra = () => {
  const rows = visible.map((c) => `<li><a href="/p/${c.slug}/">${esc(c.title)}</a> ${badgePill(c.badge)} <span class="cat">${esc(c.slot)}</span></li>`).join('');
  return rows ? `<ul class="list">${rows}</ul>` : '';
};

const notFound = layout({
  title: 'Not found · WHAT IS PARADOX?',
  description: 'This page does not exist.',
  path: '/404.html',
  body: '<h1>Not found</h1><p>This page does not exist. <a href="/">Back to the start.</a></p>'
});

const css = `:root{--bg:#F6F3EC;--fg:#1E1E1E;--mute:#6a665d;--line:#d8d3c6;--accent:#2F6F73;--accent2:#A8502F;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#1b1a17;--fg:#e8e3d6;--mute:#9a9588;--line:#34322c;--accent:#7FB5B5;--accent2:#D9936F}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:18px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
p,li,figcaption{text-wrap:pretty}h1,h2{text-wrap:balance}
a{color:inherit;text-decoration-thickness:1px;text-underline-offset:3px}
main p a,.sources a,.empty a{color:var(--accent)}
a:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
main{max-width:42rem;margin:0 auto;padding:.75rem 1.25rem 4rem}
.top{display:flex;flex-wrap:wrap;gap:.75rem 1.5rem;align-items:baseline;justify-content:space-between;max-width:42rem;margin:0 auto;padding:.75rem 1.25rem}
.top nav{display:flex;gap:1.25rem;flex-wrap:wrap;font-size:.9rem}
.top nav a{color:var(--mute);text-decoration:none}.top nav a:hover{color:var(--accent)}
.brand{font:700 1.7rem Georgia,"Times New Roman",serif;text-decoration:none;letter-spacing:.08em}
h1{font:700 2rem/1.2 Georgia,"Times New Roman",serif;margin:.3rem 0 .6rem}
h2{font:700 1.1rem Georgia,"Times New Roman",serif;margin:2.5rem 0 .75rem}
.hero h1{font-size:2.4rem}.hero p{color:var(--mute)}
.pill{display:inline-block;border:1px solid var(--accent2);color:var(--accent2);border-radius:999px;padding:.05rem .65rem;font:400 .8rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;white-space:nowrap}
.pill-open{border-style:dashed}
.meta{display:flex;gap:.75rem;align-items:center;color:var(--mute);font-size:.9rem;margin:0}
.frames{display:grid;gap:2.5rem;margin:.75rem 0}
.frame{margin:0}
.art{aspect-ratio:1/1;max-width:min(100%,max(20rem,calc(100svh - 20rem)));margin-inline:auto;border:1px solid var(--line);display:grid;place-items:center;overflow:hidden;background:var(--bg)}
.art svg{width:100%;height:100%;display:block}
.pending .art{border-style:dashed;color:var(--mute);text-align:center;font-size:.9rem}
figcaption{margin-top:.75rem}
.why{border-left:3px solid var(--accent);padding:.25rem 0 .25rem 1rem;margin-top:2rem}.why h2{margin-top:0}
.sources ul{padding-left:1.1rem;font-size:.9rem;color:var(--mute)}.sources li{margin:.35rem 0}
.deck-bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:.75rem;margin:.75rem auto 0;max-width:min(100%,max(20rem,calc(100svh - 20rem)));font:400 .85rem system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.deck-bar button{white-space:nowrap;font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--fg);border-radius:999px;padding:.3rem .7rem;cursor:pointer}
.deck-bar button[disabled]{opacity:.35;cursor:default}.deck-bar button[aria-pressed="true"]{background:var(--fg);color:var(--bg)}
.deck-bar [data-prev]{justify-self:start}.deck-bar [data-next]{justify-self:end}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.deck.is-swipe .frames{display:flex;gap:0;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain;margin:.75rem 0}
.deck.is-swipe .frames::-webkit-scrollbar{display:none}
.deck.is-swipe .frame{flex:0 0 100%;scroll-snap-align:start;scroll-snap-stop:always}
.tabs{display:flex;flex-wrap:wrap;gap:.5rem;margin:1.25rem 0 0;font-size:.85rem}
.tabs a{text-decoration:none;color:var(--mute);border:1px solid var(--line);border-radius:999px;padding:.15rem .75rem}
.tabs a:hover{color:var(--accent);border-color:var(--accent)}
.tabs a[aria-current="page"]{color:var(--bg);background:var(--accent);border-color:var(--accent)}
.grid{list-style:none;padding:0;margin:1.5rem 0 0;display:grid;gap:1.25rem 1rem;grid-template-columns:repeat(auto-fill,minmax(8.25rem,1fr))}
.tile{display:flex;flex-direction:column;gap:.5rem;align-items:flex-start;text-decoration:none;height:100%}
.tile .thumb{width:100%;max-width:none;margin:0;transition:border-color .15s}
.tile:hover .thumb,.tile:focus-visible .thumb{border-color:var(--accent)}
.tile-title{font:700 1.05rem/1.25 Georgia,"Times New Roman",serif;flex:1 1 auto}
.rand{margin:1.25rem 0 0}
.btn{display:inline-block;text-decoration:none;color:var(--bg);background:var(--accent);border-radius:999px;padding:.4rem 1.1rem;font-size:.95rem}
.btn:hover{filter:brightness(1.1)}
.cols{display:grid;gap:2rem;margin-top:2rem}
.blurb{color:var(--mute);margin-top:0}
.list{list-style:none;padding:0;margin:0}.list li{border-top:1px solid var(--line);padding:.6rem 0}
.list a{text-decoration:none;display:flex;gap:.75rem;align-items:baseline;justify-content:space-between;flex-wrap:wrap}
.row-title{font-weight:600}
.empty,.soon{color:var(--mute)}
.cat{color:var(--mute);font-size:.85rem}
.draft{border:1px dashed var(--mute);color:var(--mute);border-radius:4px;padding:0 .4rem;font-size:.75rem}
.draft-note{border:1px dashed var(--mute);color:var(--mute);padding:.5rem .75rem;font-size:.85rem}
.preview{background:var(--fg);color:var(--bg);text-align:center;font:600 .75rem system-ui;padding:.35rem;letter-spacing:.04em}
main:has(.igrow){max-width:1180px}
.igrow{display:flex;flex-direction:column;gap:2rem;overflow-x:auto}
.ig{position:relative;flex:none;width:1080px;height:1350px;background:#F6F3EC;color:#1E1E1E;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.ig-art{position:absolute;left:150px;top:24px;width:780px;height:780px}.ig-art svg{width:100%;height:100%;display:block}
.ig-text{position:absolute;left:80px;right:80px;top:820px;margin:0;font-size:40px;line-height:1.3;text-align:center}
.ig-badge{position:absolute;left:48px;top:48px;border:3px solid #1E1E1E;border-radius:999px;padding:6px 26px;font-size:34px}
.ig-n{position:absolute;right:40px;bottom:28px;font-size:28px;color:#666}
.ig-art-full{position:absolute;inset:0}.ig-art-full svg{width:100%;height:100%;display:block}
.ig-q{position:absolute;left:90px;right:90px;top:70px;margin:0;font-size:50px;line-height:1.28;font-weight:600;text-align:center}
.ig-empty{display:grid;place-items:center;border:2px dashed #999}
.foot{max-width:42rem;margin:0 auto;padding:1.5rem 1.25rem 3rem;color:var(--mute);font-size:.8rem;border-top:1px solid var(--line)}
@media (min-width:52rem){.cols{grid-template-columns:repeat(3,1fr)}main,.top,.foot{max-width:62rem}.frames,article,.hero{max-width:42rem}.grid{grid-template-columns:repeat(auto-fill,minmax(12.5rem,1fr))}}
`;

// ---------- write ----------
rmSync(DIST, { recursive: true, force: true });
const out = (rel, data) => {
  const p = join(DIST, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
};
out('index.html', homePage());
out('404.html', notFound);
if (visible.length) out('random/index.html', randomPage());
out('style.css', css);
for (const b of BADGES) out(`${b}/index.html`, badgePage(b));
for (const c of CATEGORIES) if (visible.some((v) => v.category === c[1])) out(`c/${c[0]}/index.html`, categoryPage(c));
for (const c of visible) out(`p/${c.slug}/index.html`, cardPage(c));
if (pageVisible(site.about)) out('about/index.html', textPage('about', '/about/'));
if (pageVisible(site.calendar)) out('calendar/index.html', textPage('calendar', '/calendar/', calendarExtra()));

if (PREVIEW) {
  for (const c of visible) out(`ig/${c.slug}/index.html`, igPage(c));
  out('robots.txt', 'User-agent: *\nDisallow: /\n');
} else {
  const urls = ['/', ...BADGES.map((b) => `/${b}/`),
    ...(pageVisible(site.about) ? ['/about/'] : []), ...(pageVisible(site.calendar) ? ['/calendar/'] : []),
    ...visible.map((c) => `/p/${c.slug}/`)];
  out('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
}
const pub = join(ROOT, 'public');
if (existsSync(pub)) cpSync(pub, DIST, { recursive: true });
console.log(`${DIST.split('/').pop()}/ written`);
