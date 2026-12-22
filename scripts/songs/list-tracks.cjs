// Looks up every song in the set (src/config/spotify.ts) through the SoundCloud player: length, waveform
// and whether it plays in full. Run: node scripts/songs/list-tracks.cjs tracks.json
// Uses only the public Widget API. Songs that are only 30-second previews are listed as PREVIEW: swap them.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const config = fs.readFileSync(path.join(__dirname, '../../src/config/spotify.ts'), 'utf8');
const unquote = (t) => t.slice(1, -1).replace(/\\'/g, "'");
const Q = `'(?:[^'\\\\]|\\\\.)*'|"[^"]*"`;
const jobs = [], out = {};
for (const m of config.matchAll(new RegExp(`\\{ name: (${Q})[\\s\\S]*?songs: \\[(.*?)\\] \\}`, 'g'))) {
  const act = unquote(m[1]);
  out[act] = [];
  for (const t of m[2].matchAll(new RegExp(`\\[(\\d+), (${Q})`, 'g'))) jobs.push({ act, i: out[act].push(null) - 1, id: +t[1], title: unquote(t[2]) });
}
(async () => {
  const b = await chromium.launch();
  await Promise.all(Array.from({ length: 6 }, async () => {
    const p = await b.newPage();
    await p.setContent(`<iframe id=f src="https://w.soundcloud.com/player/?url=${encodeURIComponent('https://api.soundcloud.com/tracks/' + jobs[0].id)}&auto_play=false"></iframe><script src="https://w.soundcloud.com/player/api.js"></script>`);
    await p.waitForFunction(() => window.SC);
    await p.evaluate(() => new Promise((r) => { SC.Widget(document.getElementById('f')).bind(SC.Widget.Events.READY, r); setTimeout(r, 6000); }));
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const s = await p.evaluate((id) => new Promise((res) => {
        const w = SC.Widget(document.getElementById('f'));
        const t = setTimeout(() => res(null), 9000);
        w.load('https://api.soundcloud.com/tracks/' + id, { auto_play: false, callback: () => w.getCurrentSound((s) => { clearTimeout(t); res(s); }) });
      }), j.id).catch(() => null);
      if (s?.id !== j.id) { console.log('NO DETAILS', j.act, j.title); continue; }
      const full = s.policy !== 'SNIP' && Math.abs((s.full_duration || s.duration) - s.duration) < 5000;
      console.log(full ? 'full   ' : 'PREVIEW', j.act, '|', j.title, '|', Math.round(s.duration / 1000) + ' s');
      out[j.act][j.i] = { id: s.id, title: j.title, ms: s.full_duration || s.duration, policy: s.policy, wave: s.waveform_url };
    }
  }));
  for (const k in out) out[k] = out[k].filter(Boolean);
  fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
  await b.close();
})();
