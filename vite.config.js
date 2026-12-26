import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';

// Playing without internet: writes dist/sw.js, which knows every built file and its hash (src/offline/sw.js).
function offlineCopy() {
  const sha = (x) => createHash('sha256').update(x).digest('hex');
  return {
    name: 'offline-copy', apply: 'build',
    writeBundle({ dir }) {
      const names = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
        .map((f) => join(f.parentPath, f.name).slice(dir.length + 1).replaceAll('\\', '/')).filter((f) => f !== 'sw.js').sort();
      const files = JSON.stringify(Object.fromEntries(names.map((f) => [f, sha(readFileSync(join(dir, f)))])));
      const code = readFileSync(new URL('./src/offline/sw.js', import.meta.url), 'utf8');
      writeFileSync(join(dir, 'sw.js'), code.replace('__FILES__', () => files).replace('__VERSION__', sha(files + code).slice(0, 12)));
    },
  };
}

// base './' makes every file path relative, so the game works from
// https://sjdolan.github.io/vr-star/ (a sub-folder on GitHub Pages).
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
  plugins: [offlineCopy()],
});
