"""Builds src/assets/fonts/dojo-glyphs.woff2: the few non-Latin glyphs the game shows (kanji like
死 危 剣 心 道 場, symbols ◆ ◐ → ≈, macron vowels), subset from Noto Serif JP Bold (SIL OFL 1.1, see
OFL-NotoSerifJP.txt). Inlined into the single HTML file so nothing renders as a missing-glyph box on
machines without Japanese fonts. tests/run-node.mjs fails if the game uses a glyph not listed here.

Run:  cd /tmp && npm pack @fontsource/noto-serif-jp && tar xzf fontsource-noto-serif-jp-*.tgz
      python tools/fonts/make_glyph_font.py /tmp/package      (needs: pip install fonttools brotli)
"""
import sys, json, os
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger
import base64
SRC = sys.argv[1] if len(sys.argv) > 1 else 'package'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'src', 'assets', 'fonts')
groups = {
  'japanese': '剣危場心死道',  # Latin punctuation (· – — °) and Ō ō stay with the text fonts: every system has them
  '107': '→', '58': '≈', '97': '◆', '57': '◐',
}
parts = []
for k, chars in groups.items():
    f = TTFont(f'{SRC}/files/noto-serif-jp-{k}-700-normal.woff2')
    f.flavor = None
    opt = subset.Options(); opt.layout_features = []; opt.name_IDs = ['*']; opt.notdef_outline = True; opt.hinting = False
    sub = subset.Subsetter(opt); sub.populate(text=chars); sub.subset(f)
    p = f'/tmp/dojo-glyph-part-{k}.ttf'; f.save(p); parts.append(p)
m = Merger().merge(parts)
m.flavor = 'woff2'
m.save(os.path.join(OUT, 'dojo-glyphs.woff2'))
cm = TTFont(os.path.join(OUT, 'dojo-glyphs.woff2')).getBestCmap()
glyphs = ''.join(chr(c) for c in sorted(cm) if c > 127)
json.dump({'glyphs': glyphs}, open(os.path.join(OUT, 'dojo-glyphs.json'), 'w'), ensure_ascii=False)
print('glyphs:', glyphs)
