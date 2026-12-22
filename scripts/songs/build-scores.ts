// Works out a score (src/audio/score.ts) for every song in the set and writes public/scores/<act>.json.
//   node --experimental-strip-types scripts/songs/build-scores.ts [act ...]
// Songs: src/config/setlist.json. What is known about each: sources.json (length of the video; the
// waveform of the same recording on the act's own SoundCloud, if it has one of that length).
// Also uses LRCLIB (times of sung lines; the words are not kept) and Deezer (tempo). The ad-free
// tracks are measured directly from public/music (needs ffmpeg).
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { beatGrid, levelsFromLines, levelsOf, packLevels, pickLines, searchTitle, type Score } from '../../src/audio/score.ts';

const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const songs: Record<string, [string, string][]> = read('../../src/config/setlist.json');
const known: Record<string, Record<string, { d?: number; wave?: string; bpm?: number }>> = read('./sources.json');
const usual: Record<string, number> = {}, bands = new Set<string>();
for (const m of fs.readFileSync(new URL('../../src/config/spotify.ts', import.meta.url), 'utf8').matchAll(/\{ name: (?:'([^']+)'|"([^"]+)")[\s\S]*?bpm: (\d+)/g)) {
  usual[m[1] ?? m[2]] = +m[3];
  if (m[0].includes('band:')) bands.add(m[1] ?? m[2]);
}
const slug = (n: string) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// answers are kept in $SCORE_CACHE (if set), so a second run only asks for what's missing
const cache = process.env.SCORE_CACHE;
let missed = 0;
const turn: Record<string, Promise<void>> = {};
/** the two song databases refuse a flood: one question at a time to each, spaced out */
const wait = (host: string, ms: number) => (turn[host] = (turn[host] ?? Promise.resolve()).then(() => new Promise((r) => setTimeout(r, ms))));
const get = async (url: string) => {
  const file = cache && `${cache}/${createHash('sha1').update(url).digest('hex')}.json`;
  if (file && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const host = new URL(url).host, keep = (j: unknown) => { if (file) fs.writeFileSync(file, JSON.stringify(j)); return j as any; };
  for (let k = 0; k < 4; k++) {
    await wait(host, host.includes('deezer') ? 110 : host.includes('lrclib') ? 60 : 0);
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'song-score-builder/1.0' }, signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return keep(null);
      const j = r.ok ? await r.json() : null;
      if (j && j.error?.code !== 4) return keep(j); // (4: Deezer asks for a pause)
    } catch { /* try again */ }
    await new Promise((r) => setTimeout(r, 1500 * (k + 1)));
  }
  missed++;
  return null;
};
/** tempos Deezer doesn't list and the waveform alone gets wrong */
const KNOWN: Record<string, number> = {
  'Linkin Park|Numb': 110, "Linkin Park|What I've Done": 120, "Queen|Don't Stop Me Now": 156, 'Avicii|SOS': 100, 'Marshmello|Happier': 100,
};
const q = encodeURIComponent;
const only = process.argv.slice(2);
const out: Record<string, Record<string, Score>> = {};
const jobs = Object.entries(songs).filter(([a]) => !only.length || only.includes(a)).flatMap(([act, l]) => l.map(([id, title]) => ({ act, id, title })));
const count: Record<string, { n: number; loud: number; lines: number; grid: number; tempo: number }> = {};

/** loudness of one of our own files, 40 times a second: everything, and the low end alone (for the beat) */
function measure(id: string) {
  const env = (filter: string) => {
    const r = spawnSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', `public/music/${id}.mp3`, '-ac', '1', '-af', filter, '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 28 });
    const x = new Int16Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length >> 1), out: number[] = [];
    for (let i = 0; i + 200 <= x.length; i += 200) { let s = 0; for (let k = 0; k < 200; k++) s += x[i + k] ** 2; out.push(Math.sqrt(s / 200)); }
    return { out, sec: x.length / 8000 };
  };
  const all = env('anull'), low = env('lowpass=f=140');
  return { all: all.out, low: low.out, sec: all.sec };
}

async function work() {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const { act, id, title } = j, src = known[act]?.[id] ?? {};
    const c = (count[act] ??= { n: 0, loud: 0, lines: 0, grid: 0, tempo: 0 });
    c.n++;
    if (!src.d) {
      const m = measure(id), s: Score = { d: Math.round(m.sec * 10) / 10, w: packLevels(levelsOf(m.all, m.sec)), v: [], c: [] };
      s.b = beatGrid(m.low, m.sec, src.bpm!, true) ?? [src.bpm!];
      (out[act] ??= {})[id] = s;
      c.loud++; c.tempo++; if (s.b.length > 1) c.grid++;
      continue;
    }
    const sec = src.d, name = searchTitle(title), who = act.replace(/\.+$/, '');
    const [wave, a, b, dz] = await Promise.all([
      src.wave ? get(src.wave) : null,
      get(`https://lrclib.net/api/search?track_name=${q(name)}&artist_name=${q(who)}`),
      get(`https://lrclib.net/api/search?q=${q(`${who} ${title.replace(/[()[\]]/g, ' ')}`)}`),
      get(`https://api.deezer.com/search?q=${q(`artist:"${who}" track:"${name}"`)}&limit=12`),
    ]);
    const hits = (dz?.data ?? []) as { id: number; duration: number }[];
    const hit = hits.find((d) => Math.abs(d.duration - sec) <= 3) ?? hits[0];
    const listed = KNOWN[`${act}|${title}`] ?? (hit ? (await get(`https://api.deezer.com/track/${hit.id}`))?.bpm || 0 : 0);
    const sung = pickLines([...(a ?? []), ...(b ?? [])], title, who, sec);
    const samples: number[] | undefined = wave?.samples;
    // without the song's loudness: a band can still follow its sung lines; a DJ show keeps to the phrases
    if (!samples && !(sung?.v.length && bands.has(act)) && !listed) continue;
    const s: Score = { d: sec, w: samples ? packLevels(levelsOf(samples, sec)) : bands.has(act) && sung?.v.length ? packLevels(levelsFromLines(sung.v, sung.c, sec)) : '' };
    if (sung) Object.assign(s, sung);
    const grid = samples ? beatGrid(samples, sec, listed || usual[act] || 120, listed > 0) : null;
    if (grid) s.b = grid;
    else if (listed) s.b = [Math.round(listed * 10) / 10]; // the tempo is known, where its beats fall isn't
    (out[act] ??= {})[id] = s;
    if (samples) c.loud++;
    if (sung?.v.length) c.lines++;
    if (grid) c.grid++;
    if (s.b) c.tempo++;
  }
}
await Promise.all(Array.from({ length: 8 }, work));
fs.mkdirSync('public/scores', { recursive: true });
for (const [act, s] of Object.entries(out)) fs.writeFileSync(`public/scores/${slug(act)}.json`, JSON.stringify(Object.fromEntries(songs[act].filter(([id]) => s[id]).map(([id]) => [id, s[id]]))));
for (const [a, c] of Object.entries(count)) console.log(a.padEnd(22), JSON.stringify(c));
if (missed) console.log(`${missed} questions went unanswered: run it again`);
