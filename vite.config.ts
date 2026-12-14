import { defineConfig } from 'vite';

// No plugins needed: esbuild compiles TSX with the automatic React runtime.
// public/data must stay watched: Vite only serves public files it has seen,
// and the agent creates new reading files while the site is open.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    watch: { ignored: ['**/data/raw/**', '**/.keys/**', '**/.preview/**'] },
  },
});
