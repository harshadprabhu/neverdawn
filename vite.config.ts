import { defineConfig } from 'vite';
import fs from 'node:fs';

const BUILD_ID = Date.now().toString(36);
// fingerprints of the packed models (written by scripts/pack-models.mjs)
let MODEL_HASHES: Record<string, string> = {};
try {
  MODEL_HASHES = JSON.parse(fs.readFileSync('public/models/manifest.json', 'utf8'));
} catch {
  // not packed yet: models fall back to the build id
}

// the artists' own performers that may be shown (written by scripts/performers/pack.ts)
let PERFORMERS = {};
try {
  PERFORMERS = JSON.parse(fs.readFileSync('public/models/performers/index.json', 'utf8'));
} catch {
  // none packed: everyone keeps the show's own model
}

// three.js is loaded from the jsDelivr CDN through the import map in index.html, so the
// published files are only this project's own code. base './' lets the build run from any path.
export default defineConfig({
  base: './',
  // a fresh id per build, added to model downloads so a browser never mixes an old cached model with new code
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID), __MODEL_HASHES__: JSON.stringify(MODEL_HASHES), __PERFORMERS__: JSON.stringify(PERFORMERS) },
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
    minify: true,
    // the poster face goes into the stylesheet (see styles.css), everything else stays a file
    assetsInlineLimit: (file) => file.endsWith('big-shoulders-900.woff2'),
    rollupOptions: {
      external: [/^three($|\/)/],
    },
  },
});
