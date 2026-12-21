import { defineConfig } from 'vite';

// three.js is loaded from the jsDelivr CDN through the import map in index.html, so the
// published files are only this project's own code. base './' lets the build run from any path.
export default defineConfig({
  base: './',
  // a fresh id per build, added to model downloads so a browser never mixes an old cached model with new code
  define: { __BUILD_ID__: JSON.stringify(Date.now().toString(36)) },
  build: {
    target: 'es2020',
    sourcemap: false,
    minify: false,
    rollupOptions: {
      external: [/^three($|\/)/],
    },
  },
});
