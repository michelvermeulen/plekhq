import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Publié sur https://michelvermeulen.github.io/plekhq/
export default defineConfig({
  base: '/plekhq/',
  build: {
    rollupOptions: {
      input: {
        app: resolve(__dirname, 'index.html'),
        registre: resolve(__dirname, 'registre/index.html'),
      },
    },
  },
});
