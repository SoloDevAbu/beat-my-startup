import { phaserParts } from '@bms/game/phaser-parts';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** The start of each engine, by the kind of game. `mountAny` in `src/play-game.ts` loads them. */
const ENGINES = {
  boss: '/packages/game/src/index.ts',
  merge: '/packages/game/src/merge/index.ts',
};

/**
 * Writes the names of the engine files into the page. For a game, the server turns them into preloads,
 * see `apps/api/src/preloads.ts`.
 */
const engineNames: Plugin = {
  name: 'engine-names',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle }) {
      if (!bundle) return;
      const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
      const entry = chunks.find((chunk) => chunk.isEntry);
      const filesOf = (source: string) => {
        const chunk = chunks.find(({ facadeModuleId }) => facadeModuleId?.endsWith(source));
        // Without this, a renamed file would only make the site slower, and nobody would notice.
        if (!chunk) throw new Error(`No file was built for ${source}`);
        return [chunk.fileName, ...chunk.imports]
          .filter((name) => name !== entry?.fileName)
          .map((name) => `/${name}`);
      };
      const engines = { boss: filesOf(ENGINES.boss), merge: filesOf(ENGINES.merge) };
      return html.replace('</head>', `  <!--engines ${JSON.stringify(engines)}-->\n  </head>`);
    },
  },
};

export default defineConfig({
  plugins: [react(), phaserParts(), engineNames],
  server: {
    port: 5173,
    strictPort: true,
    // The API must see the address in the browser, because login checks and links use it.
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: false },
      '/my-data': { target: 'http://localhost:8787', changeOrigin: false },
    },
  },
});
