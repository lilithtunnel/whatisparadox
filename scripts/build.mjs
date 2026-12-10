// whatisparadox.com static build. No dependencies.
// Reads content/cards/*.json + content/site.json, writes dist/.
//   node scripts/build.mjs            production: only status "yayında" cards, validated, build fails on errors
//   node scripts/build.mjs --preview  (or PREVIEW=1) preview: drafts included, noindex everywhere, never deploy this output
//   node scripts/build.mjs --check    validate only, write nothing
//   node scripts/build.mjs --strict   validate ALL cards (drafts too) against the publish gate, write nothing
// Output: dist/ (production), dist-preview/ (preview). Override with OUT=<dir>.
//
// Turkish layer (optional, dormant until content exists): a card may carry a `tr` block, and content/site.json a `tr` block.
// English output is unchanged without them. Turkish pages (/tr/...) appear in production only when site.tr.enabled === true
// AND a card has tr.status "yayında" (and the card itself is "yayında"). In preview every card with a `tr` block shows.

import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, cpSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { filmSvg, segments as filmSegments, filmText } from './motion.mjs';
import { pathToFileURL } from 'node:url';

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
  ['cosmos-time', 'Cosmos & Time', 'Why the universe and time seem to contradict themselves.'],
  ['life-nature', 'Life & Nature', 'Where living things refuse to follow the textbook.']
];
const catSlug = (name) => CATEGORIES.find((c) => c[1] === name)?.[0];

// Word limits per language. Turkish site text is 20-50 words (Yunus Emre, 7 Dec 2026): Turkish needs fewer words than
// English for the same content, and the earlier 40-word floor was being met with filler sentences.
const TR_LIMITS = { site: [20, 50], ig: 30 };

const SITE_EN = JSON.parse(readFileSync(join(ROOT, 'content/site.json'), 'utf8'));
const TR = SITE_EN.tr ?? null;
// slug -> ISO datetime the card went live. Used for "New" labels, newest-first home grid, RSS, sitemap lastmod and JSON-LD.
// A card missing here still builds; it is treated as the newest and a warning is printed.
const publishedFile = join(ROOT, 'content/published.json');
const PUBLISHED = existsSync(publishedFile) ? JSON.parse(readFileSync(publishedFile, 'utf8')) : {};
// slug -> up to 3 hand-picked related slugs. A card missing here gets neighbours from its own category instead.
const relatedFile = join(ROOT, 'content/related.json');
const RELATED = existsSync(relatedFile) ? JSON.parse(readFileSync(relatedFile, 'utf8')) : {};
const FILTER_MIN = 8; // the home page gets a search box once it lists at least this many paradoxes
const NEW_HOURS = 36; // a card is "New" if it is among the newest NEW_MAX and within NEW_HOURS of the latest one
const NEW_MAX = 6;
// Email list form. Dormant unless site.json "newsletter" has enabled:true and an https action URL.
// When active, the form's origins are the only external hosts added to the CSP form-action directive.
const NL = SITE_EN.newsletter ?? null;
const NL_ON = !!(NL && NL.enabled && /^https:\/\//.test(NL.action ?? ''));
if (NL && NL.enabled && !NL_ON) console.warn('WARNING: newsletter.enabled is true but newsletter.action is not an https URL; form left off');
const nlOrigins = () => NL_ON ? [...new Set([new URL(NL.action).origin, ...(NL.form_origins ?? []).filter((o) => /^https:\/\/[^/\s]+$/.test(o))])] : [];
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
// Shorten text for meta descriptions: end at a sentence if one fits, else at a word, never mid-word.
const clip = (s, max = 155) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  let end = -1;
  for (const m of s.slice(0, max + 1).matchAll(/[.?!](?=\s|$)/g)) end = m.index + 1;
  if (end >= 60) return s.slice(0, end);
  const sp = s.lastIndexOf(' ', max - 1);
  return s.slice(0, sp > 0 ? sp : max).replace(/[\s,;:—–-]+$/, '') + '…';
};
const ldJson = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;

// ---------- schema validation (sema.md v0.2 §6) ----------
// Visible text of an SVG, normalised, so we can check the baked-in text matches the source field.
const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N}\/]+/gu, '');
const svgText = (svg) => norm([...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, ' ')).join(' '));
const sameText = (svg, text) => svgText(svg).includes(norm(text));
const UNSAFE_SVG = /<script|<foreignObject|\son[a-z]+\s*=|javascript:|href\s*=\s*["']https?:/i;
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
      need(!UNSAFE_SVG.test(f.svg),
        `frame ${n}: svg contains script, event handler, foreignObject or external link`);
    }
    if (!f.svg_ig) { e.push(`frame ${n}: svg_ig missing`); }
    else {
      need(/viewBox="0 0 1080 1350"/.test(f.svg_ig), `frame ${n}: svg_ig needs viewBox="0 0 1080 1350"`);
      need(!UNSAFE_SVG.test(f.svg_ig),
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
      need(!UNSAFE_SVG.test(en.svg_ig), 'engagement.svg_ig contains script, event handler, foreignObject or external link');
      need(sameText(en.svg_ig, en.question), 'engagement.svg_ig text does not contain engagement.question verbatim');
    }
    if (!en.svg) e.push('engagement.svg missing');
    else {
      need(/viewBox="0 0 1080 1080"/.test(en.svg), 'engagement.svg needs viewBox="0 0 1080 1080"');
      need(!UNSAFE_SVG.test(en.svg), 'engagement.svg contains script, event handler, foreignObject or external link');
    }
  }
  return e;
}

// Turkish layer of a card: card.tr = { status, title, badge_reason, frames[7]: { alt, text_site, text_ig, svg_ig? },
//   engagement: { question, alt, svg_ig? }, ig_caption, hashtags? }. The language-neutral art (svg), sources, badge,
//   category and slot are shared with the English record. svg_ig is optional until Turkish Instagram frames exist.
function validateTr(card) {
  const e = [];
  const need = (ok, msg) => { if (!ok) e.push(msg); };
  const t = card.tr;
  need(t.title, 'title missing');
  need(t.badge_reason, 'badge_reason missing');
  need(Array.isArray(t.frames) && t.frames.length === 7, 'frames must be exactly 7');
  (t.frames ?? []).forEach((f, i) => {
    const n = i + 1;
    need(f.alt, `frame ${n}: alt missing`);
    const ws = words(f.text_site);
    need(ws >= TR_LIMITS.site[0] && ws <= TR_LIMITS.site[1], `frame ${n}: text_site is ${ws} words, must be ${TR_LIMITS.site.join('-')}`);
    const wi = words(f.text_ig);
    need(wi >= 1 && wi <= TR_LIMITS.ig, `frame ${n}: text_ig is ${wi} words, must be 1-${TR_LIMITS.ig}`);
    if (f.svg_ig) {
      need(/viewBox="0 0 1080 1350"/.test(f.svg_ig), `frame ${n}: svg_ig needs viewBox="0 0 1080 1350"`);
      need(!UNSAFE_SVG.test(f.svg_ig), `frame ${n}: svg_ig contains script, event handler, foreignObject or external link`);
      need(sameText(f.svg_ig, f.text_ig), `frame ${n}: svg_ig text does not contain text_ig verbatim`);
    }
  });
  need(t.ig_caption && !/#/.test(t.ig_caption), 'ig_caption missing or contains a hashtag');
  if (t.hashtags) need(Array.isArray(t.hashtags) && t.hashtags.length >= 1 && t.hashtags.length <= 5, 'hashtags: 1 to 5');
  const en = t.engagement;
  if (!en) e.push('engagement missing');
  else {
    const wq = words(en.question);
    need(wq >= 1 && wq <= TR_LIMITS.ig, `engagement.question is ${wq} words, must be 1-${TR_LIMITS.ig}`);
    need(en.alt, 'engagement.alt missing');
    if (en.svg_ig) {
      need(/viewBox="0 0 1080 1350"/.test(en.svg_ig), 'engagement.svg_ig needs viewBox="0 0 1080 1350"');
      need(!UNSAFE_SVG.test(en.svg_ig), 'engagement.svg_ig contains script, event handler, foreignObject or external link');
      need(sameText(en.svg_ig, en.question), 'engagement.svg_ig text does not contain engagement.question verbatim');
    }
  }
  return e;
}

// Turkish site layer: site.tr = { enabled, tagline, intro, badges{label, blurb}, categories{slug:{name, blurb}}, ui{}, about?, calendar? }
function validateSiteTr() {
  const e = [];
  const need = (ok, msg) => { if (!ok) e.push(msg); };
  need(TR.tagline, 'tagline missing');
  need(TR.intro, 'intro missing');
  for (const b of BADGES) {
    need(TR.badges?.[b]?.label, `badges.${b}.label missing`);
    need(TR.badges?.[b]?.blurb, `badges.${b}.blurb missing`);
  }
  for (const [slug] of CATEGORIES) {
    need(TR.categories?.[slug]?.name, `categories.${slug}.name missing`);
    need(TR.categories?.[slug]?.blurb, `categories.${slug}.blurb missing`);
  }
  for (const k of ['about', 'calendar']) {
    if (TR[k]) need(TR[k].title && Array.isArray(TR[k].paragraphs) && TR[k].paragraphs.length, `${k}: title and paragraphs required`);
  }
  return e;
}

const problems = [];
for (const c of cards) {
  if (STRICT || c.status === 'yayında') validate(c).forEach((m) => problems.push(`${c._file}: ${m}`));
  if (c.tr && (STRICT || (c.status === 'yayında' && c.tr.status === 'yayında'))) {
    validateTr(c).forEach((m) => problems.push(`${c._file} [tr]: ${m}`));
  }
}
if (TR && (STRICT || TR.enabled)) validateSiteTr().forEach((m) => problems.push(`site.json [tr]: ${m}`));
if (problems.length) {
  console.error(`${STRICT ? 'STRICT CHECK FAILED' : 'BUILD FAILED. A card marked "yayında"'} does not meet the schema:\n  ` + problems.join('\n  '));
  process.exit(1);
}
const visibleEn = cards.filter((c) => PREVIEW || c.status === 'yayında');

// Turkish view of a card: Turkish text laid over the shared English record.
const localize = (c) => ({
  ...c,
  title: c.tr.title,
  badge_reason: c.tr.badge_reason,
  frames: c.frames.map((f, i) => ({ ...f, ...c.tr.frames[i], n: f.n, svg: c.tr.frames[i].svg ?? f.svg, svg_ig: c.tr.frames[i].svg_ig ?? f.svg_ig })),
  engagement: { ...c.engagement, ...c.tr.engagement, svg: c.tr.engagement?.svg ?? c.engagement?.svg, svg_ig: c.tr.engagement?.svg_ig ?? c.engagement?.svg_ig },
  ig_caption: c.tr.ig_caption,
  hashtags: c.tr.hashtags ?? c.hashtags
});
const visibleTr = TR && (PREVIEW || TR.enabled)
  ? cards.filter((c) => c.tr && (PREVIEW || (c.status === 'yayında' && c.tr.status === 'yayında'))).map(localize)
  : [];
const trActive = visibleTr.length > 0;
console.log(`cards: ${cards.length} total, ${visibleEn.length} in this build (${PREVIEW ? 'PREVIEW' : 'PRODUCTION'})${STRICT ? ', strict check passed' : ''}${
  TR ? `; Turkish: ${visibleTr.length} cards${trActive ? '' : ' (layer dormant)'}` : ''}`);
if (CHECK_ONLY) process.exit(0);

// ---------- language context ----------
const UI_EN = {
  random: 'Random paradox ⤳', randomNav: 'Random', randomTitle: 'Random paradox',
  randomDesc: 'Open a random paradox.',
  randomBody: 'Picking one for you… {link} if nothing happens.', randomLink: 'Open the first paradox',
  all: 'All', categories: 'Categories', why: 'Why this badge?', whyWaiting: 'Waiting for the badge note.',
  sources: 'Sources', nextParadox: 'Next paradox', empty: 'Nothing here yet.', soon: 'The first paradox lands soon.',
  badgeTitle: '{label} paradoxes', cardDesc: '{title}, explained simply.', cardTitle: '{title}, explained simply',
  search: 'Search paradoxes', noMatch: 'No paradox matches that.', newLabel: 'New', related: 'Related paradoxes', shareFrame: 'Share this frame', linkCopied: 'Link copied',
  prev: '← Back', next: 'Next →', scroll: 'Scroll view', swipe: 'Swipe view',
  prevAria: 'Back to previous frame', nextAria: 'Next frame',
  play: '▶ Play the silent film', stop: '■ Stop', motionLabel: '{title} as a short silent film: seven scenes, each followed by an intertitle, on a loop.',
  filmSub: 'a paradox in seven scenes'
};
const LANG_NAME = { en: 'English', tr: 'Türkçe' };
let LANG = 'en';
let PFX = '';
let site = SITE_EN;
let ui = UI_EN;
let CATS = CATEGORIES.map(([slug, key, blurb]) => ({ slug, key, name: key, blurb }));
let visible = visibleEn;
const u = (p) => PFX + p;
function useLang(lang) {
  LANG = lang;
  PFX = lang === 'en' ? '' : `/${lang}`;
  if (lang === 'en') {
    site = SITE_EN;
    ui = UI_EN;
    CATS = CATEGORIES.map(([slug, key, blurb]) => ({ slug, key, name: key, blurb }));
    visible = visibleEn;
  } else {
    site = {
      ...SITE_EN,
      tagline: TR.tagline,
      intro: TR.intro,
      badges: Object.fromEntries(BADGES.map((b) => [b, { ...SITE_EN.badges[b], ...TR.badges[b] }])),
      about: TR.about ?? null,
      versus: TR.versus ?? null,
      meaning: TR.meaning ?? null,
      works: TR.works ?? null,
      calendar: TR.calendar ?? null
    };
    ui = { ...UI_EN, cardTitle: '{title}', newLabel: 'Yeni', related: 'İlgili paradokslar', shareFrame: 'Bu kareyi paylaş', linkCopied: 'Bağlantı kopyalandı', search: 'Paradokslarda ara', noMatch: 'Eşleşen paradoks yok.', play: '▶ Sessiz filmi oynat', stop: '■ Durdur', motionLabel: '{title}, kısa bir sessiz film olarak: yedi sahne, her birinin ardından bir ara yazı, döngüde.', filmSub: 'yedi sahnede bir paradoks', ...(TR.ui ?? {}) };
    CATS = CATEGORIES.map(([slug, key, blurb]) => ({ slug, key, name: TR.categories?.[slug]?.name ?? key, blurb: TR.categories?.[slug]?.blurb ?? blurb }));
    visible = visibleTr;
  }
}
const catLabel = (key) => CATS.find((c) => c.key === key)?.name ?? key;

// ---------- templates ----------
const pageVisible = (p) => !!p && (PREVIEW || !p.draft);
const nav = () => {
  const items = [
    ...(pageVisible(site.about) ? [[u('/about/'), site.about.title]] : []),
    ...(pageVisible(site.meaning) ? [[u('/meaning/'), site.meaning.nav ?? site.meaning.title]] : []),
    ...(pageVisible(site.versus) ? [[u('/versus/'), site.versus.nav ?? site.versus.title]] : []),
    ...(pageVisible(site.works) ? [[u('/works/'), site.works.nav ?? site.works.title]] : []),
    ...(pageVisible(site.calendar) ? [[u('/calendar/'), site.calendar.title]] : []),
  ];
  return items.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('') + '<!--LANGSWITCH-->';
};

const ogUrl = (name) => existsSync(join(ROOT, 'public', 'og', `${name}.png`)) ? `${SITE_URL}/og/${name}.png` : null;
const footer = () => {
  const links = [
    pageVisible(site.about) ? `<a href="${u('/about/')}">${esc(site.about.title)}</a>` : '',
    SITE_EN.instagram ? `<a href="${esc(SITE_EN.instagram.url)}" rel="noopener">Instagram</a>` : '',
    !PREVIEW && LANG === 'en' ? '<a href="/feed.xml" type="application/rss+xml">RSS</a>' : ''
  ].filter(Boolean).join('');
  return `<footer class="foot"><span>WHAT IS PARADOX? · whatisparadox.com</span>${links ? `<span class="foot-links">${links}</span>` : ''}</footer>`;
};

const layout = ({ title, description, path, body, image, jsonld }) => `<!doctype html>
<html lang="${LANG}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${PREVIEW ? '<meta name="robots" content="noindex, nofollow">' : `<link rel="canonical" href="${SITE_URL}${PFX}${path}">`}<!--HREFLANG-->
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">${(() => {
  const img = image ?? ogUrl('default');
  return img ? `
<meta property="og:image" content="${img}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${img}">` : '';
})()}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="application-name" content="What is Paradox?">
<meta name="apple-mobile-web-app-title" content="What is Paradox?">
<link rel="stylesheet" href="/style.css">${!PREVIEW && LANG === 'en' ? `
<link rel="alternate" type="application/rss+xml" title="WHAT IS PARADOX?" href="/feed.xml">` : ''}${jsonld && !PREVIEW ? `\n${ldJson(jsonld)}` : ''}
</head>
<body>
${PREVIEW ? '<div class="preview">PREVIEW BUILD · drafts visible · not for deploy</div>' : ''}
<header class="top"><a class="brand" href="${u('/')}">WHAT IS PARADOX?</a><nav>${nav()}</nav></header>
<main>
${body}
</main>
${footer()}
<script src="/deck.js" defer></script>
<script src="/random.js" defer></script>
<script src="/filter.js" defer></script>
</body>
</html>
`;

const GLYPH = {
  solved: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.6" fill="currentColor"/></svg>',
  debated: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6 2A4 4 0 0 0 6 10Z" fill="currentColor"/></svg>',
  open: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>'
};
const badgePill = (b) =>
  `<span class="pill pill-${b}" title="${esc(site.badges[b].blurb)}">${GLYPH[b]} ${esc(site.badges[b].label)}</span>`;

const cardRow = (c) =>
  `<li><a href="${u(`/p/${c.slug}/`)}"><span class="row-title">${esc(c.title)}</span> ${badgePill(c.badge)}${
    PREVIEW && c.status !== 'yayında' ? ` <span class="draft">${esc(c.status)}</span>` : ''}</a></li>`;

const DAY = { Tuesday: 0, Thursday: 1, Saturday: 2 };
const slotKey = (c) => {
  const m = /Week (\d+) · (\w+)/.exec(c.slot ?? '');
  return m ? Number(m[1]) * 10 + (DAY[m[2]] ?? 0) : 999;
};
const bySlot = (list) => [...list].sort((a, b) => slotKey(a) - slotKey(b));
// Publication order. A card without a recorded date counts as the newest.
const UNKNOWN_TIME = 8.64e15;
const pubTime = (c) => { const t = Date.parse(PUBLISHED[c.slug] ?? ''); return Number.isNaN(t) ? UNKNOWN_TIME : t; };
const byNewest = (list) => [...list].sort((a, b) => pubTime(b) - pubTime(a) || slotKey(b) - slotKey(a));
const newSlugs = (() => {
  const known = byNewest(visibleEn.filter((c) => PUBLISHED[c.slug])).slice(0, NEW_MAX);
  if (!known.length) return new Set();
  return new Set(known.filter((c) => pubTime(known[0]) - pubTime(c) <= NEW_HOURS * 3600e3).map((c) => c.slug));
})();
if (!PREVIEW) {
  const undated = visibleEn.filter((c) => !PUBLISHED[c.slug]).map((c) => c.slug);
  if (undated.length) console.warn(`warning: no date in content/published.json for: ${undated.join(', ')} (treated as newest)`);
}
const newTag = (c) => (newSlugs.has(c.slug) ? `<span class="new">${esc(ui.newLabel)}</span>` : '');
const thumb = (c) => (c.frames[0]?.svg ?? '')
  .replace(/ id="(art|text)"/g, '')
  .replace(/<g class="meta">[\s\S]*?<\/g>\s*/g, '')
  .replace(/<text[^>]*>(?:\d+ \/ \d+|\+)<\/text>/g, '')
  .replace(/<path d="M\d+,112 L\d+,112"[^>]*\/>/g, '')
  .replace('viewBox="0 0 1080 1080"', 'viewBox="70 100 940 940"');
const cardTile = (c) =>
  `<li data-slug="${c.slug}" data-q="${esc(`${c.title} ${catLabel(c.category)} ${site.badges[c.badge].label}`.toLowerCase())}" data-badge="${c.badge}"><a class="tile" href="${u(`/p/${c.slug}/`)}"><span class="art thumb" aria-hidden="true">${thumb(c)}</span><span class="tile-title">${esc(c.title)}</span><span class="tile-tags">${badgePill(c.badge)}${newTag(c)}${
    PREVIEW && c.status !== 'yayında' ? ` <span class="draft">${esc(c.status)}</span>` : ''}</span></a></li>`;
// Labels for filter.js (the search box is added by script, so pages without JavaScript simply show the full grid).
const filterAttrs = () =>
  ` data-filter data-index="${u('/search.json')}" data-l-search="${esc(ui.search)}" data-l-none="${esc(ui.noMatch)}" data-l-all="${esc(ui.all)}"${
    BADGES.map((b) => ` data-l-${b}="${esc(site.badges[b].label)}"`).join('')}`;
const grid = (list, { newest = false, filter = false } = {}) =>
  `<ul class="grid"${filter ? filterAttrs() : ''}>${(newest ? byNewest(list) : bySlot(list)).map(cardTile).join('')}</ul>`;
const slugList = () => visible.map((c) => c.slug).join(',');
const randomButton = () =>
  visible.length ? `<p class="rand"><a class="btn" href="${u('/random/')}" data-random data-slugs="${slugList()}">${esc(ui.random)}</a></p>` : '';

function frameHtml(f) {
  const n = f.n;
  if (!f.svg) {
    return `<figure class="frame pending" id="frame-${n}"><div class="art"><span>Frame ${n}<br>waiting for Athena</span></div><figcaption>${
      f.text_site ? esc(f.text_site) : '<em>Text waiting for Hermes.</em>'}</figcaption></figure>`;
  }
  return `<figure class="frame" id="frame-${n}"><div class="art" role="img" aria-label="${esc(f.alt)}">${f.svg}</div><figcaption>${esc(f.text_site)}</figcaption></figure>`;
}

// Button labels for deck.js; English is built into the script, so English pages carry no extra attributes.
// Stop-motion file exists only when every frame has art; deck.js offers Play only when data-motion is set.
const hasMotion = (c) => c.frames.length > 1 && c.frames.every((f) => f.svg);
const motionAttrs = (c) => hasMotion(c)
  ? ` data-motion="${u(`/p/${c.slug}/motion.svg`)}" data-l-motion="${esc(ui.motionLabel.replace('{title}', c.title))}"${
    LANG === 'en' ? '' : ` data-l-play="${esc(ui.play)}" data-l-stop="${esc(ui.stop)}"`}`
  : '';
const deckAttrs = () => LANG === 'en' ? '' :
  ` data-l-prev="${esc(ui.prev)}" data-l-next="${esc(ui.next)}" data-l-scroll="${esc(ui.scroll)}" data-l-random="${esc(ui.randomNav)} ⤳" data-l-swipe="${esc(ui.swipe)}" data-l-share="${esc(ui.shareFrame)}" data-l-copied="${esc(ui.linkCopied)}" data-l-prev-aria="${esc(ui.prevAria)}" data-l-next-aria="${esc(ui.nextAria)}"`;

// Related cards: the hand-picked ones that are live (2-3); if fewer than 2 are live, topped up with neighbours from the same category.
function relatedCards(c) {
  const pool = bySlot(visible).filter((v) => v.slug !== c.slug);
  const picked = (RELATED[c.slug] ?? []).map((s) => pool.find((v) => v.slug === s)).filter(Boolean);
  if (picked.length >= 2) return picked.slice(0, 3);
  const same = pool.filter((v) => v.category === c.category && !picked.includes(v));
  const after = same.filter((v) => slotKey(v) > slotKey(c));
  return [...picked, ...after, ...same.filter((v) => !after.includes(v))].slice(0, 3);
}
const relatedBlock = (c) => {
  const list = relatedCards(c);
  return list.length ? `<section class="related"><h2>${esc(ui.related)}</h2><ul class="list">${list.map(cardRow).join('')}</ul></section>` : '';
};

function moreBlock(c) {
  const order = bySlot(visible);
  if (order.length < 2) return '';
  const nxt = order[(order.findIndex((v) => v.slug === c.slug) + 1) % order.length];
  return `<nav class="more" aria-label="${esc(ui.nextParadox)}"><p class="more-label">${esc(ui.nextParadox)}</p><a class="more-next" href="${u(`/p/${nxt.slug}/`)}"><span class="row-title">${esc(nxt.title)}</span> ${badgePill(nxt.badge)}</a><a class="more-rand" href="${u('/random/')}" data-random data-slugs="${slugList()}">${esc(ui.random)}</a></nav>`;
}

function cardPage(c) {
  const sources = c.sources
    .map((s) => `<li>${s.url ? `<a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.title)}</a>` : esc(s.title)}</li>`)
    .join('');
  const body = `<article>
<p class="meta">${badgePill(c.badge)} <a class="cat" href="${u(`/c/${catSlug(c.category)}/`)}">${esc(catLabel(c.category))}</a>${PREVIEW && LANG === 'en' ? ` <span class="draft">${esc(c.status)}</span> <a class="cat" href="/ig/${c.slug}/">Instagram preview</a>` : (PREVIEW ? ` <span class="draft">${esc(c.tr?.status ?? c.status)}</span>` : '')}</p>
<h1>${esc(c.title)}</h1>
<div class="deck" data-deck${deckAttrs()}${motionAttrs(c)}><div class="frames">${c.frames.map(frameHtml).join('')}</div></div>
<aside class="why"><h2>${esc(ui.why)}</h2><p>${c.badge_reason ? esc(c.badge_reason) : `<em>${esc(ui.whyWaiting)}</em>`}</p></aside>
<details class="sources"><summary>${esc(ui.sources)} (${c.sources.length})</summary><ul>${sources}</ul></details>
${relatedBlock(c)}
${moreBlock(c)}
</article>`;
  // Search-friendly title and a description that ends on a sentence or word, never mid-word.
  const lead = LANG === 'en' || TR?.ui?.cardDesc ? ui.cardDesc.replace('{title}', c.title) : '';
  const description = clip(`${lead} ${c.frames[0]?.text_site ?? ''}`) || ui.cardDesc.replace('{title}', c.title);
  const url = `${SITE_URL}${PFX}/p/${c.slug}/`;
  const image = ogUrl(c.slug);
  const published = PUBLISHED[c.slug];
  const org = { '@type': 'Organization', name: 'WHAT IS PARADOX?', url: `${SITE_URL}/` };
  return layout({
    title: `${ui.cardTitle.replace('{title}', c.title)} · WHAT IS PARADOX?`,
    description,
    path: `/p/${c.slug}/`,
    body,
    image,
    jsonld: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article', headline: c.title, description, inLanguage: LANG, url, mainEntityOfPage: url,
          articleSection: catLabel(c.category), author: org, publisher: org,
          ...(image ? { image: [image] } : {}),
          ...(published ? { datePublished: published, dateModified: published } : {})
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'WHAT IS PARADOX?', item: `${SITE_URL}${PFX}/` },
            { '@type': 'ListItem', position: 2, name: catLabel(c.category), item: `${SITE_URL}${PFX}/c/${catSlug(c.category)}/` },
            { '@type': 'ListItem', position: 3, name: c.title, item: url }
          ]
        }
      ]
    }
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
  const used = CATS.filter((x) => visible.some((c) => c.category === x.key));
  if (!used.length) return '';
  const item = (href, label, key) => `<a href="${href}"${current === key ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  return `<nav class="tabs" aria-label="${esc(ui.categories)}">${item(u('/'), ui.all, 'all')}${used.map((x) => item(u(`/c/${x.slug}/`), x.name, x.slug)).join('')}</nav>`;
};

function categoryPage(cat) {
  const list = visible.filter((c) => c.category === cat.key);
  const body = `<h1>${esc(cat.name)}</h1><p class="blurb">${esc(cat.blurb)}</p>${tabs(cat.slug)}${randomButton()}${grid(list)}`;
  return layout({ title: `${cat.name} · WHAT IS PARADOX?`, description: cat.blurb, path: `/c/${cat.slug}/`, body });
}

const newsletterBlock = () => NL_ON && LANG === 'en' && !PREVIEW ? `<section class="nl" aria-labelledby="nl-h"><h2 id="nl-h">${esc(NL.title)}</h2><p>${esc(NL.text)}</p><form action="${esc(NL.action)}" method="post" target="_blank" rel="noopener"><label class="sr" for="nl-email">${esc(NL.label ?? 'Email address')}</label><input id="nl-email" type="email" name="email" required autocomplete="email" placeholder="${esc(NL.placeholder)}"><button class="btn" type="submit">${esc(NL.button)}</button></form>${NL.privacy ? `<p class="nl-note">${esc(NL.privacy)}</p>` : ''}</section>` : '';

function homePage() {
  const body = `<section class="hero"><h1>${esc(site.tagline).replace(/, /, ',<br>')}</h1><p>${esc(site.intro).replace(/\. /, '.<br>')}</p></section>
${visible.length ? '' : `<p class="soon">${esc(ui.soon)}</p>`}
${tabs('all')}
${randomButton()}
${visible.length ? grid(visible, { newest: true, filter: visible.length >= FILTER_MIN }) : ''}
${newsletterBlock()}`;
  return layout({
    title: 'WHAT IS PARADOX?', description: site.tagline, path: '/', body,
    jsonld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'WHAT IS PARADOX?', url: `${SITE_URL}${PFX}/`, description: site.tagline, inLanguage: LANG }
  });
}

function randomPage() {
  const slugs = visible.map((c) => c.slug);
  const link = `<a href="${u(`/p/${slugs[0]}/`)}">${esc(ui.randomLink)}</a>`;
  const body = `<h1>${esc(ui.randomTitle)}</h1><p>${esc(ui.randomBody).replace('{link}', () => link)}</p><div hidden data-slugs="${slugs.join(',')}"${LANG === 'en' ? '' : ` data-prefix="${PFX}"`}></div>`;
  return layout({ title: `${ui.randomTitle} · WHAT IS PARADOX?`, description: ui.randomDesc, path: '/random/', body });
}

function badgePage(b) {
  const list = visible.filter((c) => c.badge === b);
  const body = `<h1>${badgePill(b)}</h1><p class="blurb">${esc(site.badges[b].blurb)}</p>${
    list.length ? grid(list) : `<p class="empty">${esc(ui.empty)}</p>`}`;
  return layout({ title: `${ui.badgeTitle.replace('{label}', site.badges[b].label)} · WHAT IS PARADOX?`, description: site.badges[b].blurb, path: `/${b}/`, body });
}

const seeLink = (s) => {
  const c = s.see && visible.find((v) => v.slug === s.see);
  return c ? `<p class="see"><a href="${u(`/p/${c.slug}/`)}">${esc(c.title)}</a> ${badgePill(c.badge)}</p>` : '';
};
const textSources = (p) => p.sources?.length
  ? `<details class="sources"><summary>${esc(ui.sources)} (${p.sources.length})</summary><ul>${p.sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.title)}</a></li>`).join('')}</ul></details>`
  : '';

function textPage(key, path, extra = '') {
  const p = site[key];
  const body = `<h1>${esc(p.title)}</h1>${PREVIEW && p.draft ? `<p class="draft-note">${esc(p.note)}</p>` : ''}${
    p.paragraphs.map((t) => `<p>${esc(t)}</p>`).join('')}${
    (p.sections || []).map((s) => `<h2>${esc(s.title)}</h2><p>${esc(s.text)}${s.link ? `<a href="${esc(s.link.url)}" rel="noopener">${esc(s.link.label)}</a>` : ''}</p>${seeLink(s)}`).join('')}${extra}${textSources(p)}`;
  return layout({ title: `${p.title} · WHAT IS PARADOX?`, description: p.paragraphs[0], path, body });
}

const calendarExtra = () => {
  const DAY = { Tuesday: 0, Thursday: 1, Saturday: 2 };
  const slotKey = (c) => { const m = /Week (\d+) · (\w+)/.exec(c.slot ?? ''); return m ? Number(m[1]) * 10 + (DAY[m[2]] ?? 9) : 9999; };
  const rows = [...visible].sort((a, b) => slotKey(a) - slotKey(b)).map((c) => `<li><a href="${u(`/p/${c.slug}/`)}">${esc(c.title)}</a> ${badgePill(c.badge)} <span class="cat">${esc(c.slot)}</span></li>`).join('');
  return rows ? `<ul class="list">${rows}</ul>` : '';
};

const notFoundPage = () => {
  const latest = byNewest(visible).slice(0, 6);
  const body = `<h1>Page not found</h1>
<p class="blurb">That page does not exist, but there are plenty of paradoxes. Search for one, try a random one, or start with the newest.</p>
<div data-find data-l-search="${esc(ui.search)}"></div>
${randomButton()}
${latest.length ? `<h2>Newest</h2><ul class="list">${latest.map(cardRow).join('')}</ul>` : ''}
<p><a href="/">Back to the start</a></p>`;
  return layout({ title: 'Not found · WHAT IS PARADOX?', description: 'This page does not exist.', path: '/404.html', body });
};

const css = `html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
:root{--bg:#F6F3EC;--fg:#1E1E1E;--mute:#6a665d;--line:#d8d3c6;--accent:#2F6F73;--accent2:#A8502F;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#1b1a17;--fg:#e8e3d6;--mute:#9a9588;--line:#34322c;--accent:#7FB5B5;--accent2:#D9936F}.art svg,.tile .art svg{filter:brightness(.82)}}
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
.langmenu{position:relative;display:inline-block}.langmenu summary{cursor:pointer;color:var(--mute);list-style:none}.langmenu summary::-webkit-details-marker{display:none}.langmenu summary:hover,.langmenu[open] summary{color:var(--accent)}.langmenu>div{position:absolute;right:0;top:1.6rem;z-index:5;display:flex;flex-direction:column;gap:.15rem;min-width:8rem;padding:.4rem .6rem;background:var(--bg);border:1px solid var(--line);border-radius:.5rem}.lang-item{color:var(--fg);text-decoration:none;padding:.15rem 0}.lang-item[aria-current]{color:var(--accent);font-weight:600}.lang-item.off{color:var(--mute)}.lang-item.off small{font-size:.75em}
.brand{font:700 1.7rem Georgia,"Times New Roman",serif;text-decoration:none;letter-spacing:.08em}
h1{font:700 2rem/1.2 Georgia,"Times New Roman",serif;margin:.3rem 0 .6rem}
h2{font:700 1.1rem Georgia,"Times New Roman",serif;margin:2.5rem 0 .75rem}
.hero h1{font-size:2.4rem}.hero p{color:var(--mute)}
.pill{display:inline-block;border:1px solid var(--accent2);color:var(--accent2);border-radius:999px;padding:.05rem .65rem;font:400 .8rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;white-space:nowrap}
.pill-open{border-style:dashed}
.meta{display:flex;gap:.75rem;align-items:center;color:var(--mute);font-size:.9rem;margin:0}
.frames{display:grid;gap:2.5rem;margin:.75rem 0}
.frame{margin:0}
.art{aspect-ratio:1/1;max-width:min(100%,max(20rem,calc(100svh - 20rem)));margin-inline:0;border:1px solid var(--line);display:grid;place-items:center;overflow:hidden;background:var(--bg)}
.art svg{width:100%;height:100%;display:block}
.pending .art{border-style:dashed;color:var(--mute);text-align:center;font-size:.9rem}
figcaption{margin-top:.75rem}
.why{border-left:3px solid var(--accent);padding:.25rem 0 .25rem 1rem;margin-top:2rem}.why h2{margin-top:0}
.pill svg{width:.72em;height:.72em;vertical-align:-.06em}
.sources{margin-top:2.5rem}.sources summary{font:700 1.1rem Georgia,"Times New Roman",serif;cursor:pointer}
.see{margin:-.4rem 0 0;font-size:.9rem;color:var(--mute)}.see a{color:var(--accent)}
.more{margin-top:2.5rem;padding-top:1.25rem;border-top:1px solid var(--line)}
.more-label{margin:0 0 .4rem;color:var(--mute);font-size:.85rem}
.more-next{display:flex;gap:.75rem;align-items:baseline;flex-wrap:wrap;text-decoration:none;font-size:1.15rem}.more-next:hover .row-title{color:var(--accent)}
.more-rand{display:inline-block;margin-top:.75rem;color:var(--accent);font-size:.9rem}
.sources ul{padding-left:1.1rem;font-size:.9rem;color:var(--mute)}.sources li{margin:.35rem 0}
.deck-bar{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:.75rem;margin:.75rem 0 0;max-width:min(100%,max(20rem,calc(100svh - 20rem)));font:400 .85rem system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.deck-bar button{white-space:nowrap;font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--fg);border-radius:999px;padding:.3rem .7rem;cursor:pointer}
.deck-bar button[disabled]{opacity:.35;cursor:default}.deck-bar button[aria-pressed="true"]{background:var(--fg);color:var(--bg)}
.deck-bar button.is-random{color:var(--bg);background:var(--accent);border-color:var(--accent)}.deck-bar button.is-random:hover{filter:brightness(1.1)}
.deck-bar [data-prev]{justify-self:start}.deck-bar [data-next]{justify-self:end}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.nl{margin:3rem 0 1rem;padding-top:1.5rem;border-top:1px solid var(--line);max-width:34rem}
.nl h2{margin:0 0 .4rem;font-size:1.25rem}
.nl p{margin:.25rem 0 .75rem}
.nl form{display:flex;flex-wrap:wrap;gap:.5rem}
.nl input[type=email]{flex:1 1 14rem;min-width:0;font:inherit;font-size:1rem;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:.45rem 1rem}
.nl input[type=email]:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-color:var(--accent)}
.nl-note{font:400 .8rem system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--mute)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.deck-share{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .75rem;margin:.25rem 0 0;max-width:min(100%,max(20rem,calc(100svh - 20rem)));font:400 .85rem system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.deck-share button{white-space:nowrap;font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:.3rem .8rem;cursor:pointer}
.deck-share button:hover{color:var(--accent);border-color:var(--accent)}
.deck-status{color:var(--mute);overflow-wrap:anywhere}
.deck-share button[aria-pressed="true"]{color:var(--bg);background:var(--fg);border-color:var(--fg)}
.motion-stage{margin:.75rem 0}.motion img{width:100%;height:100%;display:block}
@media (prefers-color-scheme:dark){.motion img{filter:brightness(.82)}}
.deck.is-swipe .frames{display:flex;gap:0;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-x:contain;margin:.75rem 0}
.deck.is-swipe .frames::-webkit-scrollbar{display:none}
.deck.is-swipe .frame{flex:0 0 100%;scroll-snap-align:start;scroll-snap-stop:always}
.deck.is-playing .frames,.deck.is-playing .deck-bar{display:none}
.tabs{display:flex;flex-wrap:wrap;gap:.5rem;margin:1.25rem 0 0;font-size:.85rem}
.tabs a{text-decoration:none;color:var(--mute);border:1px solid var(--line);border-radius:999px;padding:.15rem .75rem}
.tabs a:hover{color:var(--accent);border-color:var(--accent)}
.tabs a[aria-current="page"]{color:var(--bg);background:var(--accent);border-color:var(--accent)}
.grid{list-style:none;padding:0;margin:1.5rem 0 0;display:grid;gap:1.25rem 1rem;grid-template-columns:repeat(auto-fill,minmax(8.25rem,1fr))}
.tile{display:flex;flex-direction:column;gap:.5rem;align-items:flex-start;text-decoration:none;height:100%}
.tile .thumb{width:100%;max-width:none;margin:0;border:0;transition:opacity .15s}
.tile:hover .thumb,.tile:focus-visible .thumb{opacity:.75}
.tile-title{font:700 1.05rem/1.25 Georgia,"Times New Roman",serif;flex:1 1 auto}
.tile-tags{display:flex;flex-wrap:wrap;gap:.35rem;align-items:center}
.new{display:inline-block;font:700 .65rem/1.7 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--accent);border:1px solid var(--accent);border-radius:4px;padding:0 .35rem}
.filter{display:flex;flex-wrap:wrap;gap:.6rem .75rem;align-items:center;margin:1.25rem 0 0}
.filter-q{flex:1 1 12rem;min-width:0;font:inherit;font-size:1rem;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:999px;padding:.4rem .95rem}
.filter-q:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-color:var(--accent)}
.chips{display:flex;flex-wrap:wrap;gap:.4rem}
.chip{font:inherit;font-size:.85rem;color:var(--mute);background:transparent;border:1px solid var(--line);border-radius:999px;padding:.15rem .75rem;cursor:pointer}
.chip:hover{color:var(--accent);border-color:var(--accent)}
.chip[aria-pressed="true"]{color:var(--bg);background:var(--accent);border-color:var(--accent)}
.filter-none{color:var(--mute);margin:1rem 0 0}
.rand{margin:1.25rem 0 0}
button.btn{border:0;cursor:pointer;font:inherit;font-size:.95rem}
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
.foot{max-width:42rem;margin:0 auto;padding:1.5rem 1.25rem 3rem;color:var(--mute);font-size:.8rem;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;justify-content:space-between}
.foot-links{display:flex;gap:1.25rem}.foot a{color:inherit}.foot a:hover{color:var(--accent)}
@media (min-width:52rem){.cols{grid-template-columns:repeat(3,1fr)}main,.top,.foot{max-width:62rem}.frames,article,.hero{max-width:42rem}.grid{grid-template-columns:repeat(auto-fill,minmax(12.5rem,1fr))}}
`;

// Hand-staged scenes for the silent film: content/scenes/<slug>.mjs, default export (lang) => [scene per frame].
const SCENES = {};
const scenesDir = join(ROOT, 'content/scenes');
if (existsSync(scenesDir)) {
  for (const f of readdirSync(scenesDir).filter((f) => f.endsWith('.mjs'))) {
    SCENES[f.slice(0, -4)] = (await import(pathToFileURL(join(scenesDir, f)).href)).default;
  }
}

// ---------- write ----------
rmSync(DIST, { recursive: true, force: true });
const out = (rel, data) => {
  const p = join(DIST, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
};

// Render every language into memory first, so each page can link to its counterpart (language switch + hreflang).
const pages = { en: new Map(), tr: new Map() };
const sitemapPaths = { en: [], tr: [] };
const searchIndex = { en: {}, tr: {} }; // slug -> lower-cased card text, loaded by filter.js on first search
function renderSite() {
  const emit = (rel, html) => pages[LANG].set(rel, html);
  emit('index.html', homePage());
  if (LANG === 'en') emit('404.html', notFoundPage());
  if (visible.length) emit('random/index.html', randomPage());
  for (const b of BADGES) emit(`${b}/index.html`, badgePage(b));
  for (const c of CATS) if (visible.some((v) => v.category === c.key)) emit(`c/${c.slug}/index.html`, categoryPage(c));
  for (const c of visible) emit(`p/${c.slug}/index.html`, cardPage(c));
  for (const c of visible) if (hasMotion(c)) emit(`p/${c.slug}/motion.svg`, filmSvg({
    title: c.title,
    label: ui.motionLabel.replace('{title}', c.title),
    segs: filmSegments({ title: c.title, sub: ui.filmSub, frames: c.frames.map((f, i) => ({ svg: f.svg, text: filmText(join(ROOT, 'content/film'), c.slug, LANG)?.frames?.[i] ?? f.text_ig })), staged: SCENES[c.slug]?.(LANG) ?? [] })
  }));
  for (const c of visible) searchIndex[LANG][c.slug] = [...c.frames.map((f) => f.text_site), c.badge_reason].filter(Boolean).join(' ').replace(/\s+/g, ' ').toLowerCase();
  if (pageVisible(site.meaning)) emit('meaning/index.html', textPage('meaning', '/meaning/'));
  if (pageVisible(site.versus)) emit('versus/index.html', textPage('versus', '/versus/'));
  if (pageVisible(site.works)) emit('works/index.html', textPage('works', '/works/'));
  if (pageVisible(site.about)) emit('about/index.html', textPage('about', '/about/'));
  if (pageVisible(site.calendar)) emit('calendar/index.html', textPage('calendar', '/calendar/', calendarExtra()));
  if (PREVIEW && LANG === 'en') for (const c of visible) emit(`ig/${c.slug}/index.html`, igPage(c));
  sitemapPaths[LANG] = ['/', ...BADGES.map((b) => `/${b}/`),
    ...CATS.filter((c) => visible.some((v) => v.category === c.key)).map((c) => `/c/${c.slug}/`),
    ...(pageVisible(site.meaning) ? ['/meaning/'] : []), ...(pageVisible(site.versus) ? ['/versus/'] : []), ...(pageVisible(site.works) ? ['/works/'] : []), ...(pageVisible(site.about) ? ['/about/'] : []), ...(pageVisible(site.calendar) ? ['/calendar/'] : []),
    ...visible.map((c) => `/p/${c.slug}/`)].map(u);
}
const langs = trActive ? ['en', 'tr'] : ['en'];
for (const lang of langs) { useLang(lang); renderSite(); }

const OTHER = { en: 'tr', tr: 'en' };
const PREFIX = { en: '', tr: '/tr' };
for (const lang of langs) {
  const other = OTHER[lang];
  for (const [rel, html] of pages[lang]) {
    const paired = rel.endsWith('index.html') && pages[other].has(rel);
    const path = '/' + rel.replace(/index\.html$/, '');
    let hreflang = '';
    if (paired && !PREVIEW) {
      hreflang = ['en', 'tr'].map((l) => `\n<link rel="alternate" hreflang="${l}" href="${SITE_URL}${PREFIX[l]}${path}">`).join('') +
        `\n<link rel="alternate" hreflang="x-default" href="${SITE_URL}${path}">`;
    }
    // Language menu: current language marked, the other one linked to its counterpart page (or its home),
    // or shown as "soon" while that language is not published.
    const entry = (l) => {
      if (l === lang) return `<span class="lang-item" aria-current="true">${LANG_NAME[l]}</span>`;
      if (pages[l].size === 0) return `<span class="lang-item off" aria-disabled="true">${LANG_NAME[l]} <small>${lang === 'en' ? 'soon' : 'yakında'}</small></span>`;
      const target = paired ? `${PREFIX[l]}${path}` : `${PREFIX[l]}/`;
      return `<a class="lang-item" href="${target}" hreflang="${l}" lang="${l}">${LANG_NAME[l]}</a>`;
    };
    const switchLink = `<details class="langmenu"><summary>${lang === 'en' ? 'Language' : 'Dil'}</summary><div>${entry('en')}${entry('tr')}</div></details>`;
    out(`${lang === 'en' ? '' : 'tr/'}${rel}`, html.replace('<!--LANGSWITCH-->', () => switchLink).replace('<!--HREFLANG-->', () => hreflang));
  }
}
out('style.css', css);
for (const lang of langs) out(`${lang === 'en' ? '' : 'tr/'}search.json`, JSON.stringify(searchIndex[lang]));

if (PREVIEW) {
  out('robots.txt', 'User-agent: *\nDisallow: /\n');
} else {
  const urls = [...sitemapPaths.en, ...sitemapPaths.tr];
  out('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  const lastmod = (p) => {
    const slug = /\/p\/([^/]+)\/$/.exec(p)?.[1];
    return slug && PUBLISHED[slug] ? `<lastmod>${PUBLISHED[slug].slice(0, 10)}</lastmod>` : '';
  };
  out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map((p) => `  <url><loc>${SITE_URL}${p}</loc>${lastmod(p)}</url>`).join('\n')}\n</urlset>\n`);

  // RSS feed (English): newest 50 cards, newest first.
  const items = byNewest(visibleEn).slice(0, 50).map((c) => {
    const t = PUBLISHED[c.slug];
    const when = t ? new Date(t).toUTCString() : null;
    const desc = clip(`${UI_EN.cardDesc.replace('{title}', c.title)} ${c.frames[0]?.text_site ?? ''}`, 300);
    return `    <item>\n      <title>${esc(c.title)}</title>\n      <link>${SITE_URL}/p/${c.slug}/</link>\n      <guid isPermaLink="true">${SITE_URL}/p/${c.slug}/</guid>${
      when ? `\n      <pubDate>${when}</pubDate>` : ''}\n      <category>${esc(c.category)}</category>\n      <description>${esc(desc)}</description>\n    </item>`;
  }).join('\n');
  const newest = visibleEn.map(pubTime).filter((t) => t < UNKNOWN_TIME);
  out('feed.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>WHAT IS PARADOX?</title>\n    <link>${SITE_URL}/</link>\n    <atom:link href="${SITE_URL}/feed.xml" rel="self" type="application/rss+xml"/>\n    <description>${esc(SITE_EN.tagline)}</description>\n    <language>en</language>${
    newest.length ? `\n    <lastBuildDate>${new Date(Math.max(...newest)).toUTCString()}</lastBuildDate>` : ''}\n${items}\n  </channel>\n</rss>\n`);
}
const pub = join(ROOT, 'public');
if (existsSync(pub)) cpSync(pub, DIST, { recursive: true });
if (nlOrigins().length) {
  const hf = join(DIST, '_headers');
  const cur = readFileSync(hf, 'utf8');
  if (!cur.includes("form-action 'none'")) throw new Error("newsletter enabled but _headers has no form-action 'none' to extend");
  writeFileSync(hf, cur.replace("form-action 'none'", `form-action ${nlOrigins().join(' ')}`));
  console.log(`newsletter form on; CSP form-action: ${nlOrigins().join(' ')}`);
}
console.log(`${DIST.split('/').pop()}/ written`);
