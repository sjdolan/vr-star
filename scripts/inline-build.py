#!/usr/bin/env python3
# Inline the vite build into one index.html: python3 scripts/inline-build.py <outdir>
import re, sys, os
d = 'dist'
h = open(f'{d}/index.html').read()
m = re.search(r'<script type="module" crossorigin src="\./(assets/[^"]+)"></script>', h)
js = open(f'{d}/{m.group(1)}').read().replace('</script', '<\\/script')
h = h.replace(m.group(0), '')
h = h.replace('</body>', '<script type="module">' + js + '</script>\n</body>')
os.makedirs(sys.argv[1], exist_ok=True)
open(sys.argv[1] + '/index.html', 'w').write(h)
print('wrote', sys.argv[1] + '/index.html', len(h))
