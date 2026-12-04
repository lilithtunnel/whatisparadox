#!/usr/bin/env python3
"""Put the card title into every frame image (svg and svg_ig, frames 1-7 and the engagement frame),
just above the "n / 7" counter, so a single frame can be shared on its own.
Idempotent: frames that already carry the title (class="ttl") are skipped. Run after adding a card:
  python3 scripts/title_frames.py"""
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

changed = 0
for p in sorted(glob.glob(os.path.join(ROOT, 'content', 'cards', '*.json'))):
    d = json.load(open(p, encoding='utf-8'))
    t = d['title']
    parts = d['frames'] + [d['engagement']]
    for f in parts:
        for k in ('svg', 'svg_ig'):
            if k in f:
                f[k] = add(f[k], t)
    new = json.dumps(d, indent=2, ensure_ascii=False) + '\n'
    if new != open(p, encoding='utf-8').read():
        open(p, 'w', encoding='utf-8').write(new); changed += 1
print(changed, 'cards updated')
