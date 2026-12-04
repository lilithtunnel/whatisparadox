// Checks the bookkeeping files that every live card needs, and can fill the gaps.
//   node scripts/card-status.mjs          report only (exit 1 when something is missing or broken)
//   node scripts/card-status.mjs --fix    stamp missing published.json times (now, Istanbul time) and
//                                         propose related.json entries from the card's own category
// Live = status "yayında". Hand-edit related.json afterwards if the automatic picks are not good.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIX = process.argv.includes('--fix');
const readJson = (f, d) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : d);
const pubFile = join(ROOT, 'content/published.json');
const relFile = join(ROOT, 'content/related.json');
const published = readJson(pubFile, {});
const related = readJson(relFile, {});

const dir = join(ROOT, 'content/cards');
const cards = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
const live = cards.filter((c) => c.status === 'yayında');
const slugs = new Set(cards.map((c) => c.slug));
const liveSlugs = new Set(live.map((c) => c.slug));

const istanbulNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00+03:00`;
};
const slotNo = (c) => { const m = /Week (\d+)/.exec(c.slot ?? ''); return m ? Number(m[1]) : 999; };

const notes = [];
let bad = 0;
const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

for (const c of live) {
  if (!published[c.slug]) {
    bad++;
    if (FIX) { published[c.slug] = istanbulNow(); notes.push(`published.json: ${c.slug} -> ${published[c.slug]}`); }
    else notes.push(`MISSING published.json entry: ${c.slug}`);
  }
  const rel = related[c.slug];
  if (!rel || !rel.length) {
    bad++;
    if (FIX) {
      const pool = live.filter((v) => v.slug !== c.slug);
      const same = pool.filter((v) => v.category === c.category).sort((a, b) => Math.abs(slotNo(a) - slotNo(c)) - Math.abs(slotNo(b) - slotNo(c)));
      const other = pool.filter((v) => v.category !== c.category && v.badge === c.badge);
      related[c.slug] = [...same, ...other].slice(0, 3).map((v) => v.slug);
      notes.push(`related.json: ${c.slug} -> ${related[c.slug].join(', ')} (automatic, please review)`);
    } else notes.push(`MISSING related.json entry: ${c.slug}`);
  } else {
    for (const s of rel) {
      if (!slugs.has(s)) { bad++; notes.push(`related.json: ${c.slug} points to unknown slug "${s}"`); }
      else if (!liveSlugs.has(s)) notes.push(`note: ${c.slug} -> ${s} is not live yet (hidden in production until it is)`);
      if (s === c.slug) { bad++; notes.push(`related.json: ${c.slug} lists itself`); }
    }
    if (rel.length > 3) notes.push(`note: ${c.slug} lists ${rel.length} related cards; only 3 are shown`);
  }
}
for (const k of Object.keys(published)) if (!slugs.has(k)) { bad++; notes.push(`published.json: unknown slug "${k}"`); }
for (const k of Object.keys(related)) if (!slugs.has(k)) { bad++; notes.push(`related.json: unknown slug "${k}"`); }

if (FIX) {
  writeFileSync(pubFile, JSON.stringify(sortKeys(published), null, 2) + '\n');
  writeFileSync(relFile, JSON.stringify(sortKeys(related), null, 2) + '\n');
}
console.log(notes.length ? notes.join('\n') : `ok: ${live.length} live cards, all have published and related entries`);
process.exit(FIX ? 0 : bad ? 1 : 0);
