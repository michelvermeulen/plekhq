import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Publié sur https://app.lardoise.pro/ (Cloudflare Pages, à la racine)
// et, pendant la transition, sur https://michelvermeulen.github.io/plekhq/ (BASE_PATH=/plekhq/).
export default defineConfig({
  base: process.env.BASE_PATH || '/',
  build: {
    rollupOptions: {
      input: {
        app: resolve(__dirname, 'index.html'),
        registre: resolve(__dirname, 'registre/index.html'),
      },
    },
  },
});
