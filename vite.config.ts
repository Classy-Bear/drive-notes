import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base path so builds work on any GitHub Pages repo URL (e.g. /drive-notes/)
// as well as custom domains or local preview.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
