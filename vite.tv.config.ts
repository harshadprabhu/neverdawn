import { defineConfig } from 'vite';

// the TV's page (/tv), built on its own after the site: TV browsers are often years old, so in older JavaScript
export default defineConfig({
  base: './',
  publicDir: false,
  build: { target: ['chrome63', 'safari12'], emptyOutDir: false, modulePreload: false, sourcemap: false, rollupOptions: { input: 'tv.html' } },
});
