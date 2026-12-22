// Lists every track each act plays through the SoundCloud player (id, title, length, waveform), as
// scripts/songs/build-scores.ts needs. Run: node list-tracks.cjs out.json < acts.json
// acts.json: [{ "name": ..., "url": ... }]
// Uses only the public Widget API: a list gives the ids, then each track is loaded by itself (skipping
// through a list isn't reliable: a track that can't play here leaves the previous one's details showing).
const { chromium } = require('playwright');
const fs = require('fs');
const acts = JSON.parse(fs.readFileSync(0, 'utf8'));
(async () => {
  const b = await chromium.launch();
  const page = async (url) => {
    const p = await b.newPage();
    await p.setContent(`<iframe id=f src="https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=false"></iframe><script src="https://w.soundcloud.com/player/api.js"></script>`);
    await p.waitForFunction(() => window.SC);
    return p;
  };
  const jobs = [], out = {};
  const run = (list, n, fn) => Promise.all(Array.from({ length: n }, async () => { while (list.length) await fn(list.shift()); }));
  await run([...acts], 5, async ({ name, url }) => {
    try {
      const p = await page(url);
      const ids = await p.evaluate(() => new Promise((res) => { const w = SC.Widget(document.getElementById('f')); w.bind(SC.Widget.Events.READY, () => w.getSounds((s) => res(s.map((x) => x.id)))); }));
      out[name] = ids.map(() => null);
      ids.forEach((id, i) => jobs.push({ name, i, id }));
      await p.close();
    } catch (e) { console.log('FAILED', name, e.message); }
  });
  const pages = await Promise.all(Array.from({ length: 6 }, () => page('https://api.soundcloud.com/tracks/' + jobs[0].id)));
  await Promise.all(pages.map(async (p) => {
    while (jobs.length) {
      const j = jobs.shift();
      const s = await p.evaluate((id) => new Promise((res) => {
        const w = SC.Widget(document.getElementById('f'));
        const t = setTimeout(() => res(null), 9000);
        w.load('https://api.soundcloud.com/tracks/' + id, { auto_play: false, callback: () => w.getCurrentSound((s) => { clearTimeout(t); res(s); }) });
      }), j.id).catch(() => null);
      if (s?.id === j.id) out[j.name][j.i] = { id: s.id, title: s.title, artist: s.publisher_metadata?.artist, ms: s.full_duration || s.duration, policy: s.policy, wave: s.waveform_url };
      else console.log('no details', j.name, j.id);
    }
  }));
  for (const [k, v] of Object.entries(out)) { out[k] = v.filter(Boolean); console.log(k, v.length, out[k].length); }
  fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
  await b.close();
})();
