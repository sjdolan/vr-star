import { defineConfig } from 'vite';

// base './' makes every file path relative, so the game works from
// https://sjdolan.github.io/vr-star/ (a sub-folder on GitHub Pages).
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1200 },
});
