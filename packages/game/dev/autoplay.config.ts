import { defineConfig } from 'vite';
import { phaserParts } from '../phaser-parts.ts';

/** Builds `autoplay.ts` as one file, `dist/autoplay.js`, for the browser tests. */
export default defineConfig({
  plugins: [phaserParts()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: 'dist',
    // One file, also with all the pictures.
    rolldownOptions: { output: { codeSplitting: false } },
    lib: { entry: 'dev/autoplay.ts', formats: ['es'], fileName: 'autoplay' },
  },
});
