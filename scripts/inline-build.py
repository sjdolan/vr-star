#!/usr/bin/env python3
# Inline the vite build into one index.html: npx vite build && python3 scripts/inline-build.py <outdir>
import re, sys, os
d = 'dist'
newest = max(os.path.getmtime(os.path.join(r, f)) for r, _, fs in os.walk('src') for f in fs)
if os.path.getmtime(f'{d}/index.html') < newest: sys.exit('dist/ is older than src/: run npx vite build first')
h = open(f'{d}/index.html').read()
m = re.search(r'<script type="module" crossorigin src="\./(assets/[^"]+)"></script>', h)
js = open(f'{d}/{m.group(1)}').read().replace('</script', '<\\/script')
h = h.replace(m.group(0), '')
h = h.replace('</body>', '<script type="module">' + js + '</script>\n</body>')
os.makedirs(sys.argv[1], exist_ok=True)
open(sys.argv[1] + '/index.html', 'w').write(h)
print('wrote', sys.argv[1] + '/index.html', len(h))
