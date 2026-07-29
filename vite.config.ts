import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * MPA mode only serves /lab/<page>/ (trailing slash); redirect the
 * extensionless form so /lab/player and /lab/chunks work as typed.
 */
function labTrailingSlashRedirect(): Plugin {
  return {
    name: 'lab-trailing-slash-redirect',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // Match the PATHNAME only: req.url carries the query string, and
        // appending '/' to it would corrupt URLs like /lab/chunks?seed=5.
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (/^\/lab\/[^/.\s]+$/.test(url.pathname)) {
          res.writeHead(301, { Location: `${url.pathname}/${url.search}` });
          res.end();
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  // Multi-page app: serve lab/*/index.html for directory paths instead of
  // falling back to the root index.html (SPA mode made /lab/chunks silently
  // load the main page).
  appType: 'mpa',
  plugins: [labTrailingSlashRedirect()],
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
