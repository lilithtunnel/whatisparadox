#!/usr/bin/env python3
"""Render share images (1200x630) into public/og/: one per published card plus default.png.
Needs Python + playwright (Chromium). Run after adding or retitling a card:  python3 scripts/og.py
build.mjs picks up public/og/<slug>.png automatically (og:image); missing file = no image tag."""
import json, re, glob, os, html
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'og'); os.makedirs(OUT, exist_ok=True)
BADGE = {'solved': 'Solved', 'debated': 'Debated', 'open': 'Open'}
GLYPH = {
  'solved': '<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.6" fill="currentColor"/></svg>',
  'debated': '<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6 2A4 4 0 0 0 6 10Z" fill="currentColor"/></svg>',
  'open': '<svg viewBox="0 0 12 12"><circle cx="6" cy="6" r="4" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>'}
CSS = '''*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;background:#F6F3EC;color:#1E1E1E;font-family:Georgia,Gelasio,"Times New Roman",serif;display:flex;align-items:center}
.art{width:560px;height:560px;margin-left:60px;flex:none}.art svg{width:100%;height:100%;display:block}
.txt{margin-left:64px;margin-right:60px;display:flex;flex-direction:column;height:520px;justify-content:space-between}
.brand{font-weight:700;letter-spacing:.14em;font-size:26px}
h1{font-size:68px;line-height:1.1;margin:0;text-wrap:balance}
.pill{align-self:flex-start;display:inline-flex;align-items:center;gap:12px;border:3px solid #A8502F;color:#A8502F;border-radius:999px;padding:6px 26px;font:400 30px system-ui,"DejaVu Sans",sans-serif}
.pill svg{width:26px;height:26px}.open{border-style:dashed}
.def{flex-direction:column;justify-content:center;align-items:center;text-align:center}.def .brand{font-size:64px}.def p{font-size:40px;margin:28px 0 0;color:#6a665d}'''

def thumb(svg):
    svg = re.sub(r' id="(art|text)"', '', svg)
    svg = re.sub(r'<g class="meta">[\s\S]*?</g>\s*', '', svg)
    svg = re.sub(r'<text[^>]*>(?:\d+ / \d+|\+)</text>', '', svg)
    svg = re.sub(r'<path d="M\d+,112 L\d+,112"[^>]*/>', '', svg)
    return svg.replace('viewBox="0 0 1080 1080"', 'viewBox="70 100 940 940"')

def card_html(c):
    b = c['badge']
    return (f'<style>{CSS}</style><div class="art">{thumb(c["frames"][0]["svg"])}</div><div class="txt">'
            f'<div class="brand">WHAT IS PARADOX?</div><h1>{html.escape(c["title"])}</h1>'
            f'<div class="pill {b}">{GLYPH[b]}{BADGE[b]}</div></div>')

default = (f'<style>{CSS}body{{justify-content:center}}</style><div class="def" style="display:flex">'
           '<div class="brand">WHAT IS PARADOX?</div><p>Every paradox, explained simply.</p></div>')

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={'width': 1200, 'height': 630})
    jobs = [('default', default)]
    for f in sorted(glob.glob(os.path.join(ROOT, 'content', 'cards', '*.json'))):
        c = json.load(open(f))
        if c.get('status') == 'yayında': jobs.append((c['slug'], card_html(c)))
    for name, body in jobs:
        pg.set_content(f'<!doctype html><meta charset="utf-8">{body}'); pg.screenshot(path=os.path.join(OUT, name + '.png'))
    br.close()
print(f'{len(jobs)} images -> public/og/')
