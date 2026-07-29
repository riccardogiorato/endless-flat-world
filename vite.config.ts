import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        labPlayer: resolve(__dirname, 'lab/player/index.html'),
        labChunks: resolve(__dirname, 'lab/chunks/index.html'),
      },
    },
  },
});
