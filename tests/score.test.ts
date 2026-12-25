// the show follows the song: section, singer, solos and beat from a track's score
import { readFileSync } from 'node:fs';
import { AutoPilot, VOICE_LATE } from '../src/audio/AutoPilot';
import { beatGrid, loudLines, partsOf, pickLines, releasedAt, sungLines, unpackLevels, BACKING, LEAD, RAP, steadyVoices, CODA, ONSET, VOWEL, mouthCode, mouthShapes, paceOf, syllableTimes, wordTimes, packWords, unpackWords, timedWords, wordsOfLines } from '../src/audio/score';

let bad = 0;
const check = (what: string, ok: boolean, note = '') => { console.log(`score: ${what} ${ok ? 'PASS' : 'FAIL'} ${note}`); if (!ok) bad++; };

// sung lines: times, who, and a line's length never runs into the next one
const lrc = '[00:10.00] la la la la la\n[00:14.00] (la la la)\n[00:16.00] one two three four five six seven eight nine ten eleven\n[00:19.00]\n[01:00.00] la la la la la';
const l = sungLines(lrc);
check('lines, rapped and backing', l.length === 4 && l[0][2] === LEAD && l[1][2] === BACKING && l[2][2] === RAP && l.every((x, i) => i === 0 || x[0] >= l[i - 1][1]));
// only lyrics of this very recording count (length within 2.5 s, same title and artist)
const hit = { trackName: 'Song', artistName: 'Act', duration: 100, syncedLyrics: lrc };
check('other recordings are refused', pickLines([{ ...hit, duration: 140 }, { ...hit, artistName: 'Someone' }], 'Song', 'Act', 100) === null && pickLines([hit], 'Song (Official Audio)', 'Act', 100)?.v.length === 12);
// a video with a scene before the song: the record's times filed under the video's length are not the video's
const verse = (from: number) => Array.from({ length: 12 }, (_, i) => `[${String(Math.floor((from + i * 5) / 60)).padStart(2, '0')}:${((from + i * 5) % 60).toFixed(2).padStart(5, '0')}] a line of words number ${'abcdefghijkl'[i]}${i}`).join('\n');
const of = (id: number, duration: number, from: number) => ({ ...hit, id, duration, syncedLyrics: verse(from) });
const film = [of(1, 100, 2), of(2, 100, 2.1), of(3, 143, 2), of(4, 143, 2), of(5, 143, 45)];
check('a video with an intro gets its own times', pickLines(film, 'Song', 'Act', 143, 100)?.l === 5 && pickLines(film, 'Song', 'Act', 143, 100)?.v[0] === 450);
check('only the record\'s times: not sure', pickLines(film.slice(0, 4), 'Song', 'Act', 143, 100)?.sure === false && pickLines(film.slice(0, 2), 'Song', 'Act', 100, 100)?.sure === undefined);
check('the length it came out at', releasedAt([{ title: 'Song', duration: 100 }], film, 'Song', 143) === 100 && releasedAt([{ title: 'Song', duration: 141 }], film, 'Song', 143) === 143 && releasedAt([], [...film, of(6, 101, 2)], 'Song', 143) === 100);

// the beat is found from the loudness picture alone, and not claimed when there is none
const sec = 200, n = 1800, bpm = 128, at = 0.21;
const clicks = Array.from({ length: n }, (_, i) => { const t = (i * sec) / n, p = ((t - at) / (60 / bpm)) % 1; return 60 + 60 * Math.exp(-(p < 0 ? p + 1 : p) * 4) + 6 * Math.sin(i * 12.9898); });
const g = beatGrid(clicks, sec, 120, false);
check('tempo from the waveform', !!g && Math.abs(g[0] - bpm) < 0.1, String(g));
let seed = 1, fooled = 0;
for (let k = 0; k < 20; k++) if (beatGrid(Array.from({ length: n }, () => ((seed = (seed * 16807) % 2147483647) % 100)), sec, 120, false)) fooled++;
check('no beat in noise', fooled === 0, `${fooled} of 20`);

// a real song: In the End. Quiet piano, the band comes in at 0:18, two voices trade lines
const book = JSON.parse(readFileSync(new URL('../public/scores/linkin-park.json', import.meta.url), 'utf8'));
const setlist = JSON.parse(readFileSync(new URL('../src/config/setlist.json', import.meta.url), 'utf8')) as Record<string, [string, string, string?][]>;
const s = book[setlist['Linkin Park'].find(([, t]) => /^in the end$/i.test(t))![0]];
const parts = partsOf(s), entry = parts.find((p) => p.state === 'drop')!;
check('the band comes in', Math.abs(entry.from - 18) < 1.5, entry.from.toFixed(1));
const ap = new AutoPilot();
ap.setTrack(120);
ap.setPlayback(true, 0);
ap.setScore(s);
ap.update(0.01); // line times are whole tenths: keep the frames off those edges
let wrong = 0, sung = 0, raps = 0, turns = 0, last = '';
for (let i = 0; i < 216 * 30; i++) {
  const f = ap.update(1 / 30), t = ((i + 1) / 30 + 0.01 - VOICE_LATE) * 10;
  let want = -1;
  for (let k = 0; k < s.v.length; k += 3) if (t >= s.v[k] && t < s.v[k] + s.v[k + 1]) want = s.v[k + 2];
  if (Math.abs((f.song!.voice >= 0 ? 1 : 0) - (want >= 0 ? 1 : 0)) > 0) wrong++;
  if (f.song!.voice >= 0) sung++;
  if (f.song!.voice === RAP) raps++;
  if (f.song!.lead !== last) { turns++; last = f.song!.lead; }
}
check('mouths move only while a line is sung', wrong < 60 && sung > 60 * 30 && raps > 20 * 30, `${(sung / 30).toFixed(0)} s sung, ${(raps / 30).toFixed(0)} s rapped, ${wrong} frames off`);
check('the lead does not flicker', turns < 40, `${turns} changes`);
ap.setPlayback(true, 5);
check('nobody sings in the intro', ap.update(1 / 30).song!.voice === -1 && ap.features.state === 'breakdown');

// loud lines: the chorus of In the End is sung out, the verses and the rapped lines are not
const loud = loudLines(s.v, unpackLevels(s.w), s.d, s.m.split(' ')), when = (sec: number) => { for (let i = s.v.length - 3; i >= 0; i -= 3) if (s.v[i] / 10 <= sec) return loud[i / 3]; return 0; };
check('the chorus is sung out, the verse is not', when(60) > 0.9 && when(120) > 0.9 && when(136) > 0.9 && when(38.5) < 0.3 && when(24) === 0 && loud.every((x, i) => s.v[i * 3 + 2] === LEAD || x === 0));
const quiet = [100, 20, 0, 200, 20, 0, 300, 20, 0, 400, 20, 0, 500, 20, 0, 600, 20, 0], flat = new Array(400).fill(0.8);
check('no loud lines where none stands out', loudLines(quiet, flat, 100).every((x) => x === 0));

// every score file is sound: lines in order and inside the song; the words themselves are never stored
import { readdirSync } from 'node:fs';
const known = new Set(Object.values(setlist).flatMap((a) => a.flatMap(([id, , spare]) => (spare ? [id, spare] : [id]))));
let files = 0, songs = 0, broken = 0, timed = 0;
for (const f of readdirSync(new URL('../public/scores/', import.meta.url))) {
  files++;
  const text = readFileSync(new URL('../public/scores/' + f, import.meta.url), 'utf8');
  // apart from the song ids, the packed loudness, the words' packed times and the mouth's shapes (each a known one), no field holds text
  for (const x of Object.values<any>(JSON.parse(text))) if (Object.entries(x).some(([k, y]) => k !== 'w' && k !== 's' && k !== 'm' && k !== 'k' && /[a-z]/i.test(JSON.stringify(y)))) broken++;
  for (const [id, x] of Object.entries<any>(JSON.parse(text))) {
    songs++;
    if (!known.has(id)) broken++;
    if (Array.from(x.m ?? '').some((c: any) => c !== ' ' && mouthCode(c) < 0) || (x.m && x.m.split(' ').length !== x.v.length / 3)) broken++;
    const v: number[] = x.v ?? [];
    // the words' times: a string a line, two known letters a word, inside the line
    if (x.k) {
      timed++;
      const k: string[] = x.k.split(' ');
      if (k.length !== v.length / 3 || k.some((l, i) => l.length % 2 || Array.from(l).some((c) => mouthCode(c) < 0) || unpackWords(l).some(([, at], j, all) => at > v[i * 3 + 1] / 10 + 0.1 || (j > 0 && at < all[j - 1][1])))) broken++;
    }
    for (let i = 3; i < v.length; i += 3) if (v[i] < v[i - 3]) broken++;
    if (v.length && v[v.length - 3] / 10 > x.d + 1) broken++;
  }
}
const says = (w: string, phones?: string) => Array.from(mouthShapes(w, () => phones), (c) => { const k = mouthCode(c); return [k % 7, Math.floor(k / 7) % 6, Math.floor(k / 42)]; });
check('a word is said, not spelled', JSON.stringify(says('time', 'T AY1 M')) === JSON.stringify([[VOWEL.A, ONSET.TONGUE, CODA.LIPS]]) && JSON.stringify(says('forever', 'F ER0 EH1 V ER0')) === JSON.stringify([[VOWEL.WEAK, ONSET.TEETH, 0], [VOWEL.E, 0, 0], [VOWEL.WEAK, ONSET.TEETH, 0]]) && says('boom')[0][1] === ONSET.LIPS, JSON.stringify([says('time', 'T AY1 M'), says('forever', 'F ER0 EH1 V ER0'), says('boom')]));
check('score files', songs > 250 && files === 32 && broken === 0 && timed > 600, `${songs} songs in ${files} files, ${timed} with the time of every word, ${broken} broken`);
{
  const line = (kinds: string) => Array.from(kinds).flatMap((k, i) => [i * 20, 18, 'LRb'.indexOf(k)]), as = (v: number[]) => v.filter((_, i) => i % 3 === 2).map((k) => 'LRb'[k]).join('');
  check('a verse keeps one voice', as(steadyVoices(line('RRRLRRLRLLLLLL'), [150, 280])) === 'RRRRRRRRLLLLLL' && as(steadyVoices(line('LLLLRLLLLbLL'), [])) === 'LLLLLLLLLbLL');
  // sing along: the words light up one after another, from the line's start to its end, with the singer's lips
  const words = 'one winter evening, under the (quiet) 24 stars - again', mouth = mouthShapes(words), w = wordTimes(words, mouth, 4, 0.3);
  check('words follow one another through the line', w.map((x) => x[0]).join(' ') === words && w[0][1] === 0 && Math.abs(w[w.length - 1][2] - 4) < 1e-9 && w.every((x, i) => x[2] >= x[1] && (i === 0 || Math.abs(x[1] - w[i - 1][2]) < 1e-9)), w.map((x) => x[1].toFixed(1)).join(' '));
  const plain = 'one winter evening under the stars', t = syllableTimes(mouthShapes(plain), 3, 0.3), p1 = wordTimes(plain, mouthShapes(plain), 3, 0.3);
  check('a word starts on its own syllable', [0, 1, 3].every((syllable, i) => Math.abs(p1[i][1] - t[syllable]) < 1e-9) && paceOf(s) > 0.1 && paceOf(s) < 1);
  // where somebody timed each word, the words go by those times, however that file breaks its lines and spells its words
  const yaml = (rows: [string, number][][]) => `version: '1.0'\nlines:\n${rows.map((l) => `- text: x\n  start_ms: ${l[0][1]}\n  words:\n${l.map(([w, t]) => `  - text: ${w}\n    start_ms: ${t}\n`).join('')}`).join('')}`;
  const file = timedWords(yaml([[['Under', 10500], ['the', 10700]], [['quiet', 12500], ['stars', 13000]], [["'No'", 15500], ['more', 15900]], [['one', 20500], ['last', 21500], ['time', 21700]]]));
  const lines = sungLines('[00:10.00] under the quiet stars\n[00:15.00] No, more...\n[00:20.00] one last time\n[00:26.00] somebody else sings');
  const heard = wordsOfLines(lines, [file]);
  check('the words of a line are found in a file that times them', JSON.stringify(heard.map((x) => x && x.map((t) => Math.round(t * 10)))) === '[[0,2,20,25],[0,4],[0,10,12],null]', JSON.stringify(heard));
  const packed = packWords(heard[0]!, ['under', 'the', 'quiet', 'stars'].map((w) => mouthShapes(w).length)), kw = wordTimes('under the quiet stars', '', 3.2, 0.3, packed), m6 = mouthShapes('under the quiet stars'), sy = syllableTimes(m6, 3.2, 0.3, packed);
  check('and light up, and are mouthed, at those times', kw.map((x) => x[1].toFixed(1)).join() === '0.0,0.2,2.0,2.5' && kw[3][2] === 3.2 && sy.length === m6.length + 1 && [0, 0.2, 2, 2.5].every((t) => sy.some((x) => Math.abs(x - t) < 0.03)) && sy.every((t, i) => !i || t > sy[i - 1]), sy.map((t) => t.toFixed(2)).join(' '));
  // the head goes up for held loud notes, never on the quiet lines
  const p = new AutoPilot(); p.setTrack(120); p.setPlayback(true, 0); p.setScore(s);
  let quietUp = 0, high = 0;
  for (let i = 0; i < 216 * 30; i++) { const x = p.update(1 / 30).song!; if (x.belt < 0.2 && x.up > 0.12) quietUp++; if (x.up > 0.4) high++; }
  check('the head is up on long loud notes only', quietUp < 15 && high > 60, `${(high / 30).toFixed(0)} s up, ${quietUp} quiet frames`);
}
if (bad) process.exit(1);
