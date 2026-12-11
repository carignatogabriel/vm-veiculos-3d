import { defineConfig } from 'vite';

// base relativa: o site funciona em qualquer endereço (localhost, GitHub Pages em /nome-do-repo/, etc.)
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 900 },
});
