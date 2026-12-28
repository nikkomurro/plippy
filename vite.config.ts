import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('src/client', import.meta.url));

export default defineConfig({
  root,
  build: {
    outDir: fileURLToPath(new URL('dist/client', import.meta.url)),
    emptyOutDir: true,
    // The Content-Security-Policy allows no inline files and no inline scripts.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: ['index.html', 'guide.html', 'privacy.html', '404.html'].map(
        (page) => `${root}/${page}`,
      ),
    },
  },
});
