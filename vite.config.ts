import { defineConfig } from 'vite';

export default defineConfig({
  // Vite handles JSON import attributes, but its bundled esbuild optimizer cannot parse them.
  optimizeDeps: {
    exclude: ['chivalry2-weapons'],
  },
  server: {
    port: 3000,
  },
});
