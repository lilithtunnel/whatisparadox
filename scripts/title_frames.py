#!/usr/bin/env python3
"""Put the card title, badge (top left) and category (top right) into every frame image (svg and svg_ig, frames 1-7 and the engagement frame),
just above the "n / 7" counter, so a single frame can be shared on its own.
Idempotent: frames that already carry the title (class="ttl") are skipped. Run after adding a card:
  python3 scripts/title_frames.py
Title sits above the counter; badge and category share the counter's row (class="meta", dropped from thumbnails)."""
import glob, json, os, re
from xml.sax.saxutils import escape

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
FONT = "Georgia, Gelasio, &apos;Times New Roman&apos;, &apos;Liberation Serif&apos;, serif"
MAXW = 780
try:
    from PIL import ImageFont
    _F = ImageFont.truetype('/usr/share/fonts/truetype/google-fonts/ofl/gelasio/Gelasio[wght].ttf', 40)
    try: _F.set_variation_by_axes([700])
    except Exception: pass
except Exception:
    _F = None

def size_for(title):
    w = _F.getlength(title) if _F else 0.56 * 40 * len(title)
    return 40 if w <= MAXW else max(28, int(40 * MAXW / w))

COUNTER = re.compile(r'(<text x="540" y="122"[^>]*>(?:\d+ / \d+|\+)</text>)')

def add(svg, title):
    if not svg or 'class="ttl"' in svg:
        return svg
    el = (f'<text class="ttl" x="540" y="78" font-size="{size_for(title)}" font-weight="700" text-anchor="middle" '
          f'fill="#1E1E1E" stroke="none" font-family="{FONT}">{escape(title)}</text>\n')
    return COUNTER.sub(lambda m: el + m.group(1), svg, count=1)

BADGE = {'solved': 'Solved', 'debated': 'Debated', 'open': 'Open'}
def glyph(b):
    ring = '<circle cx="100" cy="113" r="8" fill="none" stroke="#1E1E1E" stroke-width="2.5"/>'
    if b == 'solved': return '<circle cx="100" cy="113" r="8.5" fill="#1E1E1E" stroke="none"/>'
    if b == 'debated': return ring + '<path d="M100,105 A8,8 0 0 0 100,121 Z" fill="#1E1E1E" stroke="none"/>'
    return ring

def add_meta(svg, badge, category):
    if not svg or 'class="meta"' in svg:
        return svg
    st = f'font-size="26" fill="#1E1E1E" stroke="none" letter-spacing="1" font-family="{FONT}"'
    g = (f'<g class="meta">{glyph(badge)}<text x="118" y="122" {st}>{BADGE[badge]}</text>'
         f'<text x="990" y="122" text-anchor="end" {st}>{escape(category)}</text></g>\n')
    return COUNTER.sub(lambda m: g + m.group(1), svg, count=1)

changed = 0
for p in sorted(glob.glob(os.path.join(ROOT, 'content', 'cards', '*.json'))):
    d = json.load(open(p, encoding='utf-8'))
    t = d['title']
    parts = d['frames'] + [d['engagement']]
    for f in parts:
        for k in ('svg', 'svg_ig'):
            if k in f:
                f[k] = add_meta(add(f[k], t), d['badge'], d['category'])
    new = json.dumps(d, indent=2, ensure_ascii=False) + '\n'
    if new != open(p, encoding='utf-8').read():
        open(p, 'w', encoding='utf-8').write(new); changed += 1
print(changed, 'cards updated')
