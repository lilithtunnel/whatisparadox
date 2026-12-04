#!/usr/bin/env python3
"""Build the Turkish frame images (tr.frames[i].svg and .svg_ig, tr.engagement.svg and .svg_ig) from the English ones.
Replaces the title, badge, category, in-art labels (content/tr-art.json, English -> Turkish) and the Instagram caption lines.
Always rebuilt from the English record, so it is safe to rerun:  python3 scripts/tr_art.py"""
import glob, json, os, re, sys
from xml.sax.saxutils import escape, unescape
from PIL import ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ART = json.load(open(os.path.join(ROOT, 'content', 'tr-art.json'), encoding='utf-8'))
SITE = json.load(open(os.path.join(ROOT, 'content', 'site.json'), encoding='utf-8'))['tr']
BADGE = {k: v['label'] for k, v in SITE['badges'].items()}
CAT = {k: v['name'] for k, v in SITE['categories'].items()}
GEL = '/usr/share/fonts/truetype/google-fonts/ofl/gelasio/Gelasio[wght].ttf'
def font(sz, bold=False):
    f = ImageFont.truetype(GEL, sz)
    try: f.set_variation_by_axes([700 if bold else 400])
    except Exception: pass
    return f
F40 = font(40, True)

def title_size(t):
    w = F40.getlength(t)
    return 40 if w <= 780 else max(28, int(40 * 780 / w))

def wrap(text, sz, maxw=940):
    f = font(sz); lines = []; cur = ''
    for w in text.split(' '):
        t = (cur + ' ' + w).strip()
        if f.getlength(t) <= maxw or not cur: cur = t
        else: lines.append(cur); cur = w
    lines.append(cur); return lines

TEXT = re.compile(r'<text ([^>]*)>([^<]*)</text>')
def conv(svg, card, caption=None):
    miss = []
    def rep(m):
        a, t = m.groups()
        if 'class="ttl"' in a:
            a2 = re.sub(r'font-size="[0-9.]+"', f'font-size="{title_size(card["tr"]["title"])}"', a)
            return f'<text {a2}>{escape(card["tr"]["title"])}</text>'
        if 'letter-spacing="1"' in a:
            if 'text-anchor="end"' in a: return f'<text {a}>{escape(CAT[re.sub(r"[^a-z]+", "-", card["category"].lower()).replace("-and-","-").strip("-").replace("chance-statistics","chance-statistics")])}</text>'
            return f'<text {a}>{escape(BADGE[card["badge"]])}</text>'
        if caption is not None and re.search(r'\by="(1[0-9]{3})"', a) and int(re.search(r'\by="(\d+)"', a).group(1)) > 1000:
            return ''  # caption lines are rebuilt below
        if re.fullmatch(r'\d+ / \d+|\+|\d+', t): return m.group(0)
        raw = unescape(t)
        tr = ART.get(t) or ART.get(raw)
        if tr is None:
            if re.search('[A-Za-z]{3}', raw): miss.append(raw)
            return m.group(0)
        sz = re.search(r'font-size="([0-9.]+)"', a)
        if sz and len(tr) > 1.12 * len(raw):
            k = max(0.72, 1.12 * len(raw) / len(tr))
            a = a.replace(sz.group(0), f'font-size="{round(float(sz.group(1)) * k, 1)}"')
        return f'<text {a}>{tr}</text>'
    out = TEXT.sub(rep, svg)
    if caption is not None:
        sz = 36
        lines = wrap(caption, sz)
        while len(lines) > 3 and sz > 28: sz -= 2; lines = wrap(caption, sz)
        n = len(lines)
        els = ''.join(f'<text x="540" y="{1250 - 56 * (n - 1 - i)}" font-size="{sz}" text-anchor="middle" fill="#1E1E1E" stroke="none" >{escape(l)}</text>\n' for i, l in enumerate(lines))
        out = out.replace('</svg>', els + '</svg>') if out.rstrip().endswith('</svg>') else out + els
    return out, miss

allmiss = set(); n = 0
for p in sorted(glob.glob(os.path.join(ROOT, 'content', 'cards', '*.json'))):
    d = json.load(open(p, encoding='utf-8'))
    if 'tr' not in d: continue
    for i, f in enumerate(d['frames']):
        t = d['tr']['frames'][i]
        t['svg'], m1 = conv(f['svg'], d)
        t['svg_ig'], m2 = conv(f['svg_ig'], d, t['text_ig']); allmiss |= set(m1 + m2)
    e, te = d['engagement'], d['tr']['engagement']
    te['svg'], m1 = conv(e['svg'], d)
    te['svg_ig'], m2 = conv(e['svg_ig'], d, te['question']); allmiss |= set(m1 + m2)
    open(p, 'w', encoding='utf-8').write(json.dumps(d, indent=2, ensure_ascii=False) + '\n'); n += 1
print(f'{n} cards, untranslated art strings: {sorted(allmiss)}')
