import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    proxy: { '/api': 'http://127.0.0.1:4173' },
  },
  build: {
    rollupOptions: {
      input: {
        estimator: fileURLToPath(new URL('./index.html', import.meta.url)),
        market: fileURLToPath(new URL('./market.html', import.meta.url)),
      },
    },
  },
});
