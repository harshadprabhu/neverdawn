import { defineConfig } from 'vite';

const BUILD_ID = Date.now().toString(36);

// three.js is loaded from the jsDelivr CDN through the import map in index.html, so the
// published files are only this project's own code. base './' lets the build run from any path.
export default defineConfig({
  base: './',
  // a fresh id per build, added to model downloads so a browser never mixes an old cached model with new code
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [
    {
      // version.json lets an open page notice that a newer build is live and reload once
      name: 'build-version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
      },
    },
  ],
  build: {
    target: 'es2020',
    sourcemap: false,
    minify: false,
    rollupOptions: {
      external: [/^three($|\/)/],
    },
  },
});
