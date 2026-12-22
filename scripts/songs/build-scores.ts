// Works out a score (src/audio/score.ts) for every track the acts play and writes public/scores/<act>.json.
//   node scripts/songs/list-tracks.cjs tracks.json
//   node --experimental-strip-types scripts/songs/build-scores.ts tracks.json
// Sources: SoundCloud's waveform, LRCLIB (times of sung lines; the words are not kept), Deezer (tempo).
import fs from 'node:fs';
import { beatGrid, levelsOf, packLevels, pickLines, searchTitle, soloOf, type Score } from '../../src/audio/score.ts';

interface Track { id: number; title: string; artist?: string; user?: string; ms: number; wave: string }
const acts: Record<string, Track[]> = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const usual: Record<string, number> = {};
for (const m of fs.readFileSync(new URL('../../src/config/spotify.ts', import.meta.url), 'utf8').matchAll(/\{ name: (?:'([^']+)'|"([^"]+)")[\s\S]*?bpm: (\d+)/g)) usual[m[1] ?? m[2]] = +m[3];
export const slug = (n: string) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const get = async (url: string) => {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'song-score-builder/1.0' }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch { /* try again */ }
    await new Promise((r) => setTimeout(r, 800 * (k + 1)));
  }
  return null;
};
/** tempos Deezer doesn't list and the waveform alone gets wrong */
const KNOWN: Record<string, number> = {
  'Linkin Park|Numb': 110, "Linkin Park|What I've Done": 120, "Queen|Don't Stop Me Now": 156, 'Avicii|SOS': 100, 'Marshmello|Happier': 100,
};
const q = encodeURIComponent;
const out: Record<string, Record<string, Score>> = {};
const jobs = Object.entries(acts).flatMap(([act, ts]) => ts.map((t) => ({ act, t })));
const report: string[] = [];
async function work() {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const { act, t } = j, sec = t.ms / 1000, name = searchTitle(t.title), band = act;
    const mix = sec > 900;
    const [wave, a, b, dz] = await Promise.all([
      get(t.wave),
      mix ? null : get(`https://lrclib.net/api/search?track_name=${q(name)}&artist_name=${q(band)}`),
      mix ? null : get(`https://lrclib.net/api/search?q=${q(`${band} ${t.title.replace(/[()[\]]/g, ' ')}`)}`),
      mix ? null : get(`https://api.deezer.com/search?q=${q(`artist:"${band}" track:"${name}"`)}&limit=12`),
    ]);
    if (!wave?.samples) { report.push(`NO WAVEFORM ${act}: ${t.title}`); continue; }
    const hit = (dz?.data ?? []).find((d: { duration: number }) => Math.abs(d.duration - sec) <= 3);
    const listed = KNOWN[`${act}|${t.title}`] ?? (hit ? (await get(`https://api.deezer.com/track/${hit.id}`))?.bpm || 0 : 0);
    const s: Score = { d: Math.round(sec * 10) / 10, w: packLevels(levelsOf(wave.samples, sec)) };
    const solo = soloOf(t.title);
    const sung = solo ? { v: [], c: [] } : pickLines([...(a ?? []), ...(b ?? [])], t.title, band, sec);
    const v = sung?.v;
    if (sung) Object.assign(s, sung);
    if (solo) s.s = solo;
    const grid = beatGrid(wave.samples, sec, listed || usual[act] || 120, listed > 0);
    if (grid) s.b = grid;
    else if (listed) s.b = [listed]; // the tempo is known, where its beats fall isn't
    (out[act] ??= {})[t.id] = s;
    report.push(`${act} | ${t.title.slice(0, 50)} | lines ${v ? v.length / 3 : '-'} rap ${v ? v.filter((x, i) => i % 3 === 2 && x === 1).length : '-'} first ${v?.length ? v[0] / 10 : '-'} | listed ${listed} grid ${grid ?? '-'}`);
  }
}
await Promise.all(Array.from({ length: 10 }, work));
fs.mkdirSync('public/scores', { recursive: true });
for (const [act, s] of Object.entries(out)) fs.writeFileSync(`public/scores/${slug(act)}.json`, JSON.stringify(s));
console.log(report.sort().join('\n'));
