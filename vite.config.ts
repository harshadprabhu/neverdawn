import { defineConfig } from 'vite';

// three.js is loaded from the jsDelivr CDN through the import map in index.html, so the
// published files are only this project's own code. base './' lets the build run from any path.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    sourcemap: false,
    minify: false,
    rollupOptions: {
      external: [/^three($|\/)/],
    },
  },
});
