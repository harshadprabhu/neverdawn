// Works out a score (src/audio/score.ts) for every song in the set and writes public/scores/<act>.json.
//   node --experimental-strip-types scripts/songs/build-scores.ts [act ...]
// Songs: src/config/setlist.json (a song's spare video gets a score too; a twin is the same recording). sources.json has the length of each video and the waveform picture of the
// same recording on the act's own SoundCloud; `parts` the songs of a video that has several (LRCLIB entry, start); `other` is one of another length (a video with an intro), used
// if the sung lines show how much later the video starts it. `late`: how long after the written times this video sings
// its lines, where its captions show it (seconds). `lyrics`: the LRCLIB entry to use, where the rule in score.ts can't tell.
// Also uses LRCLIB (times of sung lines; of the words only the mouth's movements are kept) and Deezer (tempo).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dictionary } from 'cmu-pronouncing-dictionary';
import { accentsOf, barStart, beatGrid, followBeat, laterBy, levelsFromLines, packBeats, levelsOf, movedTo, packLevels, pickLines, releasedAt, searchTitle, WRITTEN_EARLY, type LyricsHit, type Score } from '../../src/audio/score.ts';

const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const songs: Record<string, [string, string][]> = Object.fromEntries(Object.entries(read('../../src/config/setlist.json') as Record<string, [string, string, string?][]>)
  .map(([act, l]) => [act, l.flatMap(([id, title, spare]): [string, string][] => (spare ? [[id, title], [spare, title]] : [[id, title]]))]));
const known: Record<string, Record<string, { d: number; wave?: string; other?: [string, number]; parts?: [id: number, start: number][]; late?: number; lyrics?: number }>> = read('./sources.json');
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
/** how a word is said, so the singers' mouths make its sounds */
const how = (w: string) => (Object.hasOwn(dictionary, w) ? dictionary[w] : undefined);
const q = encodeURIComponent;
const only = process.argv.slice(2);
const out: Record<string, Record<string, Score>> = {};
const jobs = Object.entries(songs).filter(([a]) => !only.length || only.includes(a)).flatMap(([act, l]) => l.map(([id, title]) => ({ act, id, title })));
const count: Record<string, { n: number; loud: number; lines: number; grid: number; live: number; moved: number; tempo: number }> = {};

/** songs whose words may come at the wrong time: the video is longer than the record and only the record's times are known */
const unsure: string[] = [];
const spares = new Set(Object.values(read('../../src/config/setlist.json') as Record<string, [string, string, string?][]>).flat().map(([, , s]) => s));

async function work() {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const { act, id, title } = j, src = known[act][id];
    const c = (count[act] ??= { n: 0, loud: 0, lines: 0, grid: 0, live: 0, moved: 0, tempo: 0 });
    c.n++;
    const sec = src.d, name = searchTitle(title), who = act.replace(/\.+$/, '');
    const [wave, a, b, dz] = await Promise.all([
      src.wave || src.other ? get(src.wave ?? src.other![0]) : null,
      get(`https://lrclib.net/api/search?track_name=${q(name)}&artist_name=${q(who)}`),
      get(`https://lrclib.net/api/search?q=${q(`${who} ${title.replace(/[()[\]]/g, ' ')}`)}`),
      get(`https://api.deezer.com/search?q=${q(`artist:"${who}" track:"${name}"`)}&limit=12`),
    ]);
    const hits = (dz?.data ?? []) as { id: number; duration: number; title: string }[];
    const hit = hits.find((d) => Math.abs(d.duration - sec) <= 3) ?? hits[0];
    const listed = KNOWN[`${act}|${title}`] ?? (hit ? (await get(`https://api.deezer.com/track/${hit.id}`))?.bpm || 0 : 0);
    const found: LyricsHit[] = [...(a ?? []), ...(b ?? [])];
    // a video longer than the record: ask for timings of its own length too (its scene before the song moves the words)
    const released = src.wave || src.late !== undefined ? sec : releasedAt(hits, found, title, sec);
    if (sec - released >= 5) {
      const t = name.replace(/\s+/g, ' '), at = (k: number) => get(`https://lrclib.net/api/get?artist_name=${q(act)}&track_name=${q(t)}&duration=${sec + k}`);
      for (const k of [-1, 0, 1, 2]) { const e = await at(k); if (e?.id) found.push(e); }
      for (const w of ['official video', 'official music video']) found.push(...((await get(`https://lrclib.net/api/search?q=${q(`${act} ${t} ${w}`)}`)) ?? []));
    }
    let sung = pickLines(src.lyrics ? [await get(`https://lrclib.net/api/get/${src.lyrics}`)] : found, title, who, sec, src.lyrics ? sec : released, how);
    if (sung?.sure === false && !spares.has(id)) unsure.push(`${act} | ${title} | +${Math.round(sec - released)}`);
    if (sung) delete sung.sure;
    if (src.parts) {
      // a video that runs through several songs: each one's lines, from where it starts
      const all = await Promise.all(src.parts.map(async ([id, from]) => {
        const e = await get(`https://lrclib.net/api/get/${id}`), l = pickLines([e], e.trackName, who, e.duration, e.duration, how)!;
        return { v: l.v.map((x, i) => (i % 3 ? x : x + Math.round(from * 10))), c: l.c.map((x) => x + Math.round(from * 10)), m: l.m, k: l.k ?? ' '.repeat(l.v.length / 3 - 1) };
      }));
      sung = { v: all.flatMap((x) => x.v), c: all.flatMap((x) => x.c), m: all.map((x) => x.m).join(' '), k: all.map((x) => x.k).join(' '), l: src.parts };
    }
    if (src.late !== undefined && sung?.v.length) {
      const by = Math.round((src.late - WRITTEN_EARLY) * 10);
      sung = { ...sung, v: sung.v.map((x, i) => (i % 3 ? x : Math.max(0, x + by))), c: sung.c.map((x) => Math.max(0, x + by)) };
    }
    let samples: number[] | undefined = wave?.samples;
    if (samples && !src.wave) {
      const album = pickLines([...(a ?? []), ...(b ?? [])], title, who, src.other![1], src.other![1], how);
      const later = sung && album ? laterBy(sung, album) : null;
      samples = later === null ? undefined : movedTo(samples, src.other![1], later, sec);
      if (samples) c.moved++;
    }
    if (!samples && !sung?.v.length && !listed) continue;
    const s: Score = { d: sec, w: samples ? packLevels(levelsOf(samples, sec)) : sung?.v.length ? packLevels(levelsFromLines(sung.v, sung.c, sec)) : '' };
    if (sung) Object.assign(s, sung);
    const grid = samples ? beatGrid(samples, sec, listed || usual[act] || 120, listed > 0) : null;
    if (grid && samples) {
      s.b = [grid[0], barStart(samples, sec, ...grid)];
    } else if (samples) {
      const live = followBeat(samples, sec, listed || usual[act] || 120, listed > 0);
      if (live) { Object.assign(s, packBeats(live.beats, samples, sec)); c.live++; }
    }
    if (s.b && samples) s.a = accentsOf(samples, sec, s);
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
if (unsure.length) console.log(`${unsure.length} videos with only the record's times:\n  ${unsure.join('\n  ')}`);
if (missed) console.log(`${missed} questions went unanswered: run it again`);
