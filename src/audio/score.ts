/**
 * A song's "score": what the show needs to know to follow the music that's really playing.
 *
 * The music plays inside YouTube's own player, which keeps its audio to itself, so the show can't
 * listen to it. Two public things say enough about a song to follow it anyway:
 *   - the loudness picture (waveform) of the same recording on the act's own SoundCloud: 1800 levels,
 *     first to last second (moved to fit where the video starts the song later). From it come the quiet and loud parts, and often the beat and its accents.
 *   - the times of the sung lines, from LRCLIB (an open database of timed lyrics). The times
 *     are kept, and how the mouth moves on each syllable, never the words.
 * `scripts/songs/build-scores.ts` works these out ahead for the songs each act plays (public/scores).
 */

/** timed lyrics are written to be read, a little before the line is sung: the usual, seconds. Songs differ (-0.35 to 0.45 where measured), so those have their own `late` in sources.json */
export const WRITTEN_EARLY = 0.15;
/** A word is on screen, on the singer's lips and in the sing-along alike, this long after its written time: a hair before it's heard, as lips are. */
export const SEEN_LATE = WRITTEN_EARLY - 0.03;

/** who carries a sung line: the lead voice, a rapped line, or backing vocals */
export const LEAD = 0, RAP = 1, BACKING = 2;

export interface Score {
  /** length of the full track, seconds */
  d: number;
  /** loudness through the track, evenly spaced, 0..99, two characters each (empty: not known, only the tempo is) */
  w: string;
  /** sung lines, flat: start and length in tenths of a second, then who (LEAD, RAP, BACKING). Missing: not known. */
  v?: number[];
  /** how the mouth goes on each sung line: a letter a syllable (see mouthShapes), the lines in v's order */
  m?: string;
  /** when each word of a line is sung, where somebody has timed them: two letters a word, its syllables and the time since the word before (see packWords); a line nobody has timed is empty */
  k?: string;
  /** beat grid, when the loudness picture shows a steady one: tempo and the time a bar starts (or just the tempo) */
  b?: [number, number?];
  /** for a band that speeds up and slows down: the time of every eighth beat from b's bar line, hundredths of a second */
  g?: number[];
  /** how hard each eighth note lands, from the start of the grid: 0..9 (only with a beat grid) */
  a?: string;
  /** choruses, flat: start and end in tenths of a second (the lines that come round again) */
  c?: number[];
  /** the whole track is a solo on this instrument */
  s?: 'guitar' | 'drums' | 'bass' | 'keys';
  /** which LRCLIB entry the line times are from (Sing along asks it for the words); for a video of several songs: each one's entry and start, seconds */
  l?: number | [id: number, start: number][];
}

export interface LyricsHit {
  id?: number;
  duration?: number;
  trackName?: string;
  artistName?: string;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  /** the same lyrics as YAML, some with a time for every word */
  lyricsfile?: string | null;
  hasWordSync?: boolean;
}

const bare = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]|feat\.?.*$|ft\.? .*$| - .*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** a track title as a lyrics search would want it: no "(Live in ...)", "feat." or "[Official ...]" */
export const searchTitle = (title: string) => title.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(feat|ft)\b\.?.*$/i, '').replace(/\s+/g, ' ').trim() || title;

/**
 * How the mouth goes on a syllable, as one letter: its vowel (ah, eh, ee, oh, oo, er, or an unstressed one that is
 * hardly shaped at all), what the mouth does before it, and what it does after it or glides on to.
 */
export const VOWEL = { A: 0, E: 1, I: 2, O: 3, U: 4, R: 5, WEAK: 6 } as const;
/** before: lips shut (m b p), teeth on the lip (f v), lips pushed out (w r), teeth together (s sh ch j), tongue up (t d n l th) */
export const ONSET = { NONE: 0, LIPS: 1, TEETH: 2, ROUND: 3, HISS: 4, TONGUE: 5 } as const;
/** after: the same (hiss counts as tongue), or a vowel that glides to ee (I, my, boy) or to oo (now) */
export const CODA = { NONE: 0, LIPS: 1, TEETH: 2, TONGUE: 3, TO_I: 4, TO_U: 5 } as const;
const LETTERS = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => c !== '"' && c !== '\\').join('') + Array.from({ length: 192 }, (_, i) => String.fromCharCode(0xc0 + i)).join('');
const letter = (vowel: number, onset: number, coda: number) => LETTERS[vowel + 7 * (onset + 6 * coda)];
/** what a letter stands for, as one number: vowel + 7 * (onset + 6 * coda) */
export const mouthCode = (c: string) => LETTERS.indexOf(c);

const ONSETS: Record<string, number> = { M: 1, B: 1, P: 1, F: 2, V: 2, W: 3, R: 3, S: 4, Z: 4, SH: 4, ZH: 4, CH: 4, JH: 4, T: 5, D: 5, N: 5, L: 5, TH: 5, DH: 5 };
const VOWELS: Record<string, [vowel: number, glide?: number]> = { AA: [0], AE: [1], AH: [0], AO: [3], AW: [0, 5], AY: [0, 4], EH: [1], ER: [5], EY: [1, 4], IH: [2], IY: [2], OW: [3, 5], OY: [3, 4], UH: [4], UW: [4] };
/** how a word is said (the CMU Pronouncing Dictionary's notation) as mouth letters */
function saidAs(phones: string): string {
  let out = '', on = 0;
  const p = phones.split(' ').filter((x) => /^[A-Z]/.test(x));
  p.forEach((x, i) => {
    const v = VOWELS[x.replace(/\d/, '')];
    if (!v) { const o = ONSETS[x] ?? 0; if (o && (!on || o < on)) on = o; return; }
    // the last consonant before the next vowel belongs to that one; the rest, and the end of the word, to this
    let end = i + 1;
    while (end < p.length && !VOWELS[p[end].replace(/\d/, '')]) end++;
    const mine = p.slice(i + 1, end < p.length ? end - 1 : end).map((c) => ONSETS[c] ?? 0);
    const coda = mine.includes(1) ? CODA.LIPS : mine.includes(2) ? CODA.TEETH : v[1] ?? (mine.some((c) => c > 3) ? CODA.TONGUE : 0);
    out += letter(x.endsWith('0') && /^(AH|IH|ER)/.test(x) ? VOWEL.WEAK : v[0], on, coda);
    on = 0;
    for (let k = i + 1 + mine.length; k < end; k++) on = ONSETS[p[k]] ?? 0;
    // (these consonants are dealt with: the loop would count them again)
    for (let k = i + 1; k < end; k++) p[k] = '-';
  });
  return out;
}
/** a word that isn't in the dictionary, by its spelling: only a guide to the sound, but the lips and teeth show */
function spelledAs(w: string): string {
  let out = '';
  // the e at the end is silent (time, times, loved), but colours the vowel before it
  const long = /[^aeiouy]e[sd]?$/.test(w) && /[aeiouy].*[^aeiouy]e[sd]?$/.test(w) && !/([^aeiouy]l|[td])ed?$|(s|x|z|ch|sh|c|g)es$/.test(w) || /[aeiouy][^aeiouyl]*[td]e$/.test(w);
  const said = (long ? w.replace(/e([sd]?)$/, '$1') : w).replace(/qu/g, 'k').replace(/^y/, 'j').replace(/ph/g, 'f');
  const beats = [...said.matchAll(/([^aeiouy]*)([aeiouy]+)/g)];
  beats.forEach(([, on, v], i) => {
    const last = i === beats.length - 1, after = said.slice(beats[i].index! + on.length + v.length), coda = last ? after : '';
    const vowel = /oo|ew|ui|^u$|^eu/.test(v) ? VOWEL.U : /ou|ow|oa|oe/.test(v) || v === 'o' ? VOWEL.O
      : /^(ee|ea|ie|ei|i)$/.test(v) && !(v === 'i' && last && (long || /^(gh|nd|ld)/.test(after))) || (v === 'y' && beats.length > 1) ? VOWEL.I
      : /^(ey|e|ay|ai)$/.test(v) || (v === 'a' && last && long) ? VOWEL.E : VOWEL.A;
    out += letter(vowel, /[mbp]/.test(on) ? 1 : /[fv]/.test(on) ? 2 : /[wr]/.test(on) ? 3 : /[szcj]|sh/.test(on) ? 4 : /[tdnl]/.test(on) ? 5 : 0, /[mbp]/.test(coda) ? 1 : /[fv]/.test(coda) ? 2 : /[tdnlsz]/.test(coda) ? 3 : 0);
  });
  return out;
}
/** how a singer's mouth goes through a line: a letter a syllable. `how` tells how a word is said, where that's known */
export function mouthShapes(text: string, how?: (word: string) => string | undefined): string {
  const words = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'").match(/[a-z']*[a-z][a-z']*/g);
  if (!words) return Array.from(text.match(/[\p{L}\p{N}]/gu) ?? [], (_, i) => letter([VOWEL.A, VOWEL.I, VOWEL.O][i % 3], [0, 5, 1, 4][i % 4], 0)).join('');
  return words.map((w) => {
    const plain = w.replace(/'/g, '');
    const said = how?.(w) ?? how?.(w.replace(/^'|'$/g, '')) ?? (w.endsWith("in'") ? how?.(w.slice(0, -1) + 'g') : undefined) ?? how?.(plain);
    return said ? saidAs(said) : spelledAs(plain);
  }).join('');
}

type Line = [start: number, end: number, who: number, chorus: boolean, mouth: string, text: string];
/** the timed lines of one lyrics file, in seconds, and whether each is one that comes round again */
export function sungLines(lrc: string, how?: (word: string) => string | undefined): Line[] {
  const rows: { t: number; text: string }[] = [];
  for (const line of lrc.split('\n')) {
    const times = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const text = line.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim();
    for (const m of times) rows.push({ t: +m[1] * 60 + +m[2], text: /[\p{L}\p{N}]/u.test(text) ? text : '' });
  }
  rows.sort((a, b) => a.t - b.t);
  const said = new Map<string, number>();
  for (const r of rows) if (r.text) said.set(bare(r.text), (said.get(bare(r.text)) ?? 0) + 1);
  const out: Line[] = [];
  // the song's own pace, seconds a syllable, from the lines that run on into the next one: a slow song holds its notes
  const shapes = rows.map((r) => (r.text ? mouthShapes(r.text) || LETTERS[0] : ''));
  const paces = rows.flatMap((r, i) => (r.text && rows[i + 1]?.text && rows[i + 1].t - r.t < 9 && shapes[i].length > 2 ? [(rows[i + 1].t - r.t) / shapes[i].length] : [])).sort((a, b) => a - b);
  const pace = paces.length > 5 ? Math.min(0.8, paces[Math.floor(paces.length * 0.45)]) : 0;
  rows.forEach((r, i) => {
    if (!r.text) return;
    const next = i + 1 < rows.length ? rows[i + 1].t : r.t + 6;
    const room = next - r.t;
    if (room < 0.15) return;
    const chars = r.text.replace(/[^\p{L}\p{N}]/gu, '').length;
    // how long the line is sung: by its length at the song's pace, its last note held, up to the next line
    const len = Math.min(room - 0.12, Math.max(0.7, 0.5 + chars * 0.1, shapes[i].length * pace + 0.5));
    const who = /^\(.*\)$/.test(r.text) ? BACKING : chars / room > 11.5 && chars > 16 ? RAP : LEAD;
    out.push([r.t, r.t + len, who, (said.get(bare(r.text)) ?? 0) > 1, (how && mouthShapes(r.text, how)) || shapes[i], r.text]);
  });
  return out;
}

/** A verse has one voice: a slower line among rapped ones is rapped too, a lone fast line among sung ones is sung. A song with only a few fast lines has no rap at all. */
export function steadyVoices(v: number[], c: number[]): number[] {
  const out = v.slice(), part = (t: number) => { for (let k = 0; k < c.length; k += 2) if (t < c[k]) return k * 2; else if (t <= c[k + 1]) return k * 2 + 1; return c.length * 2; };
  const own = Array.from({ length: v.length / 3 }, (_, i) => i).filter((i) => v[i * 3 + 2] !== BACKING);
  if (own.filter((i) => v[i * 3 + 2] === RAP).length < own.length * 0.22) { for (const i of own) out[i * 3 + 2] = LEAD; return out; }
  for (let round = 0; round < 3; round++) {
    const was = out.slice();
    own.forEach((i, k) => {
      const t = v[i * 3], near = own.slice(Math.max(0, k - 3), k + 4).filter((j) => j !== i && part(v[j * 3]) === part(t) && Math.abs(v[j * 3] - t) < 120);
      if (near.length < 3) return;
      const raps = near.filter((j) => was[j * 3 + 2] === RAP).length / near.length;
      if (raps >= 0.5) out[i * 3 + 2] = RAP;
      else if (raps < 0.3) out[i * 3 + 2] = LEAD;
    });
  }
  return out;
}

/** how much later one timing has its lines than another, where most of the lines they share agree, and how many of those do (0..1) */
export function laterThan(a: Line[], b: Line[]): [seconds: number, agree: number] {
  const when = new Map<string, number[]>();
  for (const y of b) { const t = bare(y[5]), l = when.get(t); if (l) l.push(y[0]); else when.set(t, [y[0]]); }
  const gaps = a.flatMap((x) => { const t = bare(x[5]), g = t.length > 5 ? when.get(t) : undefined; return g ? [g.map((y) => x[0] - y)] : []; });
  let best = 0, at = 0;
  for (const g of gaps.flat()) { const n = gaps.filter((l) => l.some((x) => Math.abs(x - g) <= 0.4)).length; if (n > best) { best = n; at = g; } }
  const near = gaps.flat().filter((x) => Math.abs(x - at) <= 0.4).sort((x, y) => x - y);
  return near.length ? [near[near.length >> 1], best / gaps.length] : [0, 0];
}

/** the length a song came out at, from a music shop's list and the lyrics filed for it; the video's own length if it came out at that */
export function releasedAt(shop: { title: string; duration: number }[], lyrics: LyricsHit[], title: string, seconds: number): number {
  const want = bare(title), cut = /remix|live|acoustic/i.exec(title)?.[0].toLowerCase();
  const sold = shop.filter((x) => bare(x.title) === want && (!cut || x.title.toLowerCase().includes(cut))).map((x) => x.duration);
  if (sold.some((d) => Math.abs(d - seconds) <= 4)) return seconds;
  const filed = lyrics.filter((h) => bare(h.trackName ?? '') === want && h.duration && h.syncedLyrics).map((h) => Math.round(h.duration!));
  if (sold[0] && filed.some((d) => Math.abs(d - sold[0]) <= 2)) return sold[0];
  const near = (d: number) => filed.filter((x) => Math.abs(x - d) <= 1).length;
  return filed.length ? filed.reduce((m, d) => (near(d) > near(m) ? d : m)) : sold[0] ?? seconds;
}

/**
 * Of the lyrics found for a track, the timing most of them agree on; null if none is this recording.
 * `released`: the length the record came out at. Music videos often run longer, with a scene before the song, and
 * lyrics filed under a video's length are mostly the record's times copied, so the words would come far too early.
 * There a timing that has the lines later wins; if every one is the record's, `sure` is false.
 */
export function pickLines(hits: LyricsHit[], title: string, artist: string, seconds: number, released = seconds, how?: (word: string) => string | undefined): { v: number[]; c: number[]; m?: string; k?: string; l?: Score['l']; sure?: false } | null {
  const want = bare(title), who = bare(artist);
  const lasting = (long: number, within: number, filed = false) => hits.filter((h) => {
    // (`filed`: also those named after the video, "Act - Song (Official Video)")
    const name = h.trackName ?? '', dash = filed ? name.indexOf(' - ') : -1;
    const n = bare(dash > 0 && bare(name.slice(0, dash)).includes(who) ? name.slice(dash + 3) : name), a = bare(h.artistName ?? '');
    return Math.abs((h.duration ?? 0) - long) <= within && (n === want || n.includes(want) || (n.length > 4 && want.includes(n))) && (!who || a.includes(who) || who.includes(a));
  });
  const read = (l: LyricsHit[]) => l.map((h) => ({ id: h.id, lines: sungLines(h.syncedLyrics ?? '', how) })).filter(({ lines: l }) => l.length > 3 && l[l.length - 1][0] < seconds + 1);
  const same = lasting(seconds, 2.5), extra = seconds - released;
  let files = read(same.length ? same : lasting(seconds, 2.5, true)), sure = true;
  if (extra >= 5) {
    const record = read(lasting(released, 2)).slice(0, 5), end = (l: Line[]) => l[l.length - 1][0];
    // against the record's timing it's closest to: how much later its lines are, how many agree, and its first and last line
    const all = read(lasting(seconds, 3.5, true)).flatMap((f) => {
      const [by] = record.map((r) => ({ by: laterThan(f.lines, r.lines), first: f.lines[0][0] - r.lines[0][0], last: end(f.lines) - end(r.lines) })).sort((x, y) => y.by[1] - x.by[1]);
      return by && by.by[1] >= 0.25 ? [{ f, later: by.by[0], agree: by.by[1] - 0.03 * Math.min(4, Math.abs(by.first - by.by[0])), last: by.last }] : [];
    });
    const fits = all.filter((x) => x.later < extra + 5 && x.last < extra + 5 && x.last > -5);
    const starts = fits.filter((x) => x.later > 1.2), breaks = fits.filter((x) => Math.abs(x.later) <= 1.2 && x.last > 4);
    const cut = all.filter((x) => x.later < -1.2 && x.last < -1.2 && x.agree > 0.35), copies = all.filter((x) => Math.abs(x.later) <= 1.2 && x.last <= 4);
    const own = [starts, breaks, copies.length > cut.length ? [] : cut].find((l) => l.length);
    if (own) { const most = Math.max(...own.map((x) => x.agree)); files = own.filter((x) => x.agree > most - 0.02).map((x) => x.f); }
    else if (copies.length) { files = copies.map((x) => x.f); sure = false; }
  }
  const timed = files.map((f) => f.lines);
  if (!timed.length) return same.some((h) => h.instrumental) ? { v: [], c: [] } : null;
  // the one closest to all the others: a file made for another edit, or sloppily, stands apart
  const off = (a: Line[], b: Line[]) => {
    const d = a.map(([t]) => Math.min(3, ...b.map(([u]) => Math.abs(u - t)))).sort((x, y) => x - y);
    return d[Math.floor(d.length / 2)];
  };
  const cost = timed.map((l) => timed.reduce((n, o) => n + off(l, o) + off(o, l), 0));
  const pick = cost.indexOf(Math.min(...cost)), best = timed[pick], l = files[pick].id;
  // a chorus: a run of repeated lines, eight seconds or more
  const c: number[] = [];
  for (let i = 0; i < best.length; i++) {
    if (!best[i][3]) continue;
    let j = i;
    while (j + 1 < best.length && (best[j + 1][3] || best[j + 2]?.[3]) && best[j + 1][0] - best[j][1] < 6) j++;
    while (!best[j][3]) j--;
    if (j - i >= 2 && best[j][1] - best[i][0] > 8) c.push(Math.round(best[i][0] * 10), Math.round(best[j][1] * 10));
    i = j;
  }
  // when each word is sung, from every file of this song that says so
  const says = [...new Map(hits.filter((h) => { const n = bare(h.trackName ?? ''), a = bare(h.artistName ?? ''); return h.hasWordSync && h.lyricsfile && (n === want || n.includes(want)) && (!who || a.includes(who) || who.includes(a)); }).map((h) => [h.lyricsfile, h])).values()];
  const heard = wordsOfLines(best, says.map((h) => timedWords(h.lyricsfile!)));
  const each = best.map((x) => (x[1] - x[0]) / (x[4].length + 1)).sort((x, y) => x - y), pace = each[each.length >> 1];
  const k = best.map((x, i) => {
    let times = heard[i];
    if (!times) return '';
    const room = (best[i + 1]?.[0] ?? x[0] + 20) - x[0], last = times[times.length - 1], most = room - 0.2;
    if (last > most) { if (most < last * 0.6) return ''; times = times.map((t) => (t * most) / last); }
    const words = x[5].split(/\s+/).filter(Boolean), syllables = words.map((w) => mouthShapes(w, how).length);
    // the line lasts till its last word is out
    x[1] = x[0] + Math.min(room - 0.12, Math.max(times[times.length - 1] + Math.max(0.35, syllables[words.length - 1] * pace + 0.3), 0.5));
    return packWords(times, syllables);
  }).join(' ');
  return { v: steadyVoices(best.flatMap(([s, e, w]) => [Math.round(s * 10), Math.round((e - s) * 10), w]), c), c, m: best.map((x) => x[4]).join(' '), ...(k.trim() ? { k } : {}), ...(l ? { l } : {}), ...(sure ? {} : { sure: false as const }) };
}

// ---- the words of a line ----------------------------------------------------------------------------
const plainOf = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');
export type TimedWord = [word: string, start: number, first: boolean];
/** the words of a lyrics file that has a time for each, seconds, and whether a line begins there */
export function timedWords(yaml: string): TimedWord[] {
  const out: TimedWord[] = [];
  let word = '', first = true;
  for (const row of yaml.split('\n')) {
    const w = /^ {2}- text: (.*)$/.exec(row), t = /^ {4}start_ms: (\d+)/.exec(row);
    if (w) word = plainOf(w[1]);
    else if (t && word) { out.push([word, +t[1] / 1000, first]); word = ''; first = false; }
    else if (/^- /.test(row)) { word = ''; first = true; }
  }
  return out.sort((a, b) => a[1] - b[1]);
}
type Spot = { at: number; times: number[]; split: boolean };
/**
 * Everywhere a line comes in a file that times every word: when its first word is, and each word's time since that one.
 * Files write the words and break the lines each in their own way, so the letters are matched, not the lines
 * (`split`: a line of the file begins inside this one, so somebody heard that word come in).
 */
export function spotsOf(text: string, timed: TimedWord[]): Spot[] {
  const words = text.split(/\s+/).filter(Boolean).map(plainOf), all = words.join('');
  if (!all) return [];
  return timed.flatMap(([w, start], i) => {
    if (w[0] !== all[0]) return [];
    // the letters from here on, and when each begins
    let run = 0, j = i;
    const at: [letters: number, t: number][] = [];
    while (run < all.length && j < timed.length) {
      const next = timed[j][0].slice(0, all.length - run);
      if (!all.startsWith(next, run)) return [];
      at.push([run, timed[j][1]]);
      run += next.length;
      j++;
    }
    if (run < all.length) return [];
    const last = at[at.length - 1][1];
    at.push([run, j < timed.length ? Math.min(timed[j][1], last + 0.6) : last + 0.4]);
    let n = 0, k = 0;
    const times = words.map((x) => {
      while (k + 1 < at.length - 1 && at[k + 1][0] <= n) k++;
      const t = at[k][1] + ((at[k + 1][1] - at[k][1]) * (n - at[k][0])) / Math.max(1, at[k + 1][0] - at[k][0]);
      n += x.length;
      return t - start;
    });
    return [{ at: start, times, split: timed.slice(i + 1, j).some((x) => x[2]) }];
  });
}
/** each line's words, from whichever file has it best: where it's nearest once the file is laid over the song, and best if somebody timed a word inside it. Null: nobody has it. */
export function wordsOfLines(lines: Line[], files: TimedWord[][]): (number[] | null)[] {
  const laid = files.flatMap((timed) => {
    const spots = lines.map((l) => spotsOf(l[5], timed)), gaps = spots.map((p, i) => p.map((x) => x.at - lines[i][0]));
    let best = 0, by = 0;
    for (const g of gaps.flat()) { const n = gaps.filter((l) => l.some((x) => Math.abs(x - g) <= 0.4)).length; if (n > best) { best = n; by = g; } }
    const near = gaps.flat().filter((x) => Math.abs(x - by) <= 0.4).sort((a, b) => a - b);
    return best >= Math.max(3, lines.length * 0.3) ? [{ spots, by: near[near.length >> 1] }] : [];
  });
  return lines.map(([t], i) => {
    let least = Infinity, times: number[] | null = null;
    // (the same line from another verse will do if it isn't timed here)
    for (const f of laid) for (const x of f.spots[i]) {
      const cost = Math.min(5, Math.abs(x.at - t - f.by)) - (x.split ? 0.3 : 0);
      if (cost < least) { least = cost; times = x.times; }
    }
    return times;
  });
}
/** a line's words as two letters each: how many syllables, and the time since the word before in 25ths of a second */
export const packWords = (times: number[], syllables: number[]) => {
  let at = 0; // (what's been written so far, so the rounding doesn't add up)
  return times.map((t, i) => { const gap = Math.max(0, Math.min(LETTERS.length - 1, Math.round(t * 25) - at)); at += gap; return LETTERS[Math.min(20, syllables[i])] + LETTERS[gap]; }).join('');
};
export const unpackWords = (k: string): [syllables: number, start: number][] => {
  let at = 0;
  return Array.from({ length: k.length >> 1 }, (_, i) => [mouthCode(k[i * 2]), (at += mouthCode(k[i * 2 + 1])) / 25]);
};

/** a song's usual time for a syllable, seconds */
export function paceOf(s: Score): number {
  const each = (s.v && s.m ? s.m.split(' ') : []).map((m, i) => s.v![i * 3 + 1] / 10 / (m.length + 1)).sort((a, b) => a - b);
  return each[Math.floor(each.length / 2)] ?? 0.3;
}
/**
 * The time from one syllable to the next in a line nobody has timed word by word, seconds. Learnt from the 37,000 lines that are
 * timed: tried on songs it hadn't seen, half the words are within 0.14 s, and one in ten is more than 0.44 s off (0.17 and 0.57 at the song's
 * plain pace). `own`: how much slower or quicker this song goes than that (ownOf).
 */
const stepOf = (n: number, len: number, pace: number, own: number) => {
  const each = Math.max(0.05, len / n), p = Math.max(0.05, pace);
  return Math.min(0.6, own * Math.exp(-0.494 - 0.259 * Math.log(p) + 0.195 * Math.log(n) + 1.331 * Math.log(each) - 0.206 * Math.min(0, Math.log(each / p))));
};
/** what a song's own timed lines say about the ones that aren't: 1 is as expected */
export function ownOf(s: Score): number {
  if (!s.k || !s.m || !s.v) return 1;
  const k = s.k.split(' '), pace = paceOf(s), all: number[] = [];
  s.m.split(' ').forEach((m, i) => {
    const w = unpackWords(k[i] ?? ''), before = w.slice(0, -1).reduce((a, x) => a + x[0], 0);
    if (before && w.reduce((a, x) => a + x[0], 0) === m.length) all.push(w[w.length - 1][1] / before / stepOf(m.length, s.v![i * 3 + 1] / 10, pace, 1));
  });
  return all.length < 4 ? 1 : Math.max(0.6, Math.min(1.6, all.sort((a, b) => a - b)[all.length >> 1]));
}
/**
 * When each syllable of a sung line starts, seconds into the line, and the line's end. `k`: the line's own word times, where they're known;
 * otherwise as lines like it usually go, and the last one takes the time that's left.
 */
export function syllableTimes(mouth: string, len: number, pace: number, k = '', own = 1): number[] {
  // an unstressed syllable goes by quicker than the one beside it; all of them together take as long as before
  const spread = (c: string, step: number) => {
    const long = Array.from(c, (x) => (mouthCode(x) % 7 === VOWEL.WEAK ? 0.7 : 1.15)), even = c.length / long.reduce((a, b) => a + b, 0);
    let t = 0;
    return long.map((x) => { const at = t; t += x * even * step; return at; });
  };
  const words = unpackWords(k);
  if (words.length && words.reduce((a, w) => a + w[0], 0) === mouth.length) {
    let n = 0;
    const at = words.flatMap(([count, start], i) => {
      const room = Math.max(0.04, (words[i + 1]?.[1] ?? len) - start), own = mouth.slice(n, (n += count));
      return spread(own, Math.min(room / Math.max(1, count), pace * 1.15)).map((t) => start + t);
    });
    return [...at, Math.max(len, at[at.length - 1] + 0.05)];
  }
  const n = mouth.length;
  return [...spread(mouth, n > 1 ? Math.min((0.97 * len) / n, stepOf(n, len, pace, own)) : len), len];
}
/** the words of a sung line and when each is sung, seconds into the line: as timed (`k`), else as the singer's mouth goes through it */
export function wordTimes(text: string, mouth: string, len: number, pace: number, k = '', own = 1): [word: string, start: number, end: number][] {
  const words = text.split(/\s+/).filter(Boolean), timed = unpackWords(k);
  if (timed.length && timed.length === words.length) return words.map((w, i) => [w, timed[i][1], timed[i + 1]?.[1] ?? Math.max(len, timed[i][1] + 0.1)]);
  const at = syllableTimes(mouth || LETTERS[0], len, pace, '', own), last = at.length - 1;
  // (the mouth may count a word's syllables a little differently from its spelling)
  const counts = words.map((w) => mouthShapes(w).length), all = counts.reduce((a, b) => a + b, 0) || 1;
  const when = (n: number) => { const x = (n / all) * last, i = Math.min(last - 1, Math.floor(x)); return at[i] + (at[i + 1] - at[i]) * (x - i); };
  let n = 0;
  return words.map((w, i) => { const from = when(n); n += counts[i]; return [w, from, when(n)]; });
}

export const packLevels = (levels: number[]) => levels.map((x) => String(Math.max(0, Math.min(99, Math.round(x)))).padStart(2, '0')).join('');
export const unpackLevels = (w: string) => Array.from({ length: w.length >> 1 }, (_, i) => +w.slice(i * 2, i * 2 + 2) / 99);

/** SoundCloud's waveform to levels, 0..99 (loudest part of the track = 99) */
export function levelsOf(samples: number[], seconds: number, step = 0.5): number[] {
  const top = [...samples].sort((a, b) => a - b)[Math.floor(samples.length * 0.98)] || 1;
  const n = Math.min(1800, Math.max(8, Math.round(seconds / step)));
  return Array.from({ length: n }, (_, i) => {
    const a = Math.floor((i * samples.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * samples.length) / n));
    let s = 0;
    for (let k = a; k < b; k++) s += samples[k];
    return (99 * s) / (b - a) / top;
  });
}

/**
 * Loudness guessed from the sung lines alone, for a song with no loudness picture: verses in the middle,
 * choruses loud, long breaks a little under them, the first and last seconds quiet. 0..99, two a second.
 */
export function levelsFromLines(v: number[], c: number[], seconds: number): number[] {
  const first = v[0] / 10, last = (v[v.length - 3] + v[v.length - 2]) / 10;
  const raw = Array.from({ length: Math.round(seconds * 2) }, (_, i) => {
    const t = i / 2;
    for (let k = 0; k < c.length; k += 2) if (t >= c[k] / 10 && t <= c[k + 1] / 10) return 92;
    if (t < first) return 45 + 25 * (t / Math.max(1, first));
    if (t > last) return Math.max(12, 75 * Math.min(1, (seconds - t) / 12));
    for (let k = 0; k < v.length; k += 3) if (t >= v[k] / 10 && t <= (v[k] + v[k + 1]) / 10 + 3) return 60;
    return 78;
  });
  // no hard steps: a second or two to rise or fall
  return raw.map((_, i) => { const a = raw.slice(Math.max(0, i - 2), i + 3); return a.reduce((n, x) => n + x, 0) / a.length; });
}

/**
 * How much later a video starts its song than the album track does, in seconds: the time between the same
 * sung lines in the two. Null unless most lines agree on it, so the video is that recording throughout.
 */
export function laterBy(video: { v: number[]; m?: string }, album: { v: number[]; m?: string }): number | null {
  const a = video.m?.split(' ') ?? [], b = album.m?.split(' ') ?? [], gaps: number[][] = [];
  a.forEach((x, i) => { if (x.length > 3) { const g = b.flatMap((y, k) => (x === y ? [(video.v[i * 3] - album.v[k * 3]) / 10] : [])); if (g.length) gaps.push(g); } });
  let best = 0, at = 0;
  for (const g of gaps.flat()) { const n = gaps.filter((l) => l.some((x) => Math.abs(x - g) <= 0.25)).length; if (n > best) { best = n; at = g; } }
  if (best < 6 || best < gaps.length * 0.7) return null;
  const near = gaps.flatMap((l) => l.filter((x) => Math.abs(x - at) <= 0.25)).sort((x, y) => x - y);
  return near[near.length >> 1];
}
/** an album track's loudness picture, laid under a video that starts it `later` seconds in */
export function movedTo(samples: number[], seconds: number, later: number, video: number): number[] {
  const dt = seconds / samples.length, n = Math.round(video / dt);
  return Array.from({ length: n }, (_, i) => samples[Math.floor(((i + 0.5) * video / n - later) / dt)] ?? 0);
}

/**
 * The beat grid, read from the loudness picture: the tempo and offset whose beats line up best with
 * where the level jumps, all through the track. Trusted only when the two halves of the track, taken
 * alone, agree on it. `near` is the tempo listed for the song or usual for the act.
 */
export function beatGrid(samples: number[], seconds: number, near: number, listed: boolean): [number, number] | null {
  const dt = seconds / samples.length;
  if (dt > 0.2) return null; // a long mix: too coarse to see beats
  const rise = samples.map((v, i) => (i ? Math.max(0, v - samples[i - 1]) : 0));
  const wave = (from: number, to: number, bpm: number) => {
    const w = (2 * Math.PI * bpm * dt) / 60;
    let x = 0, y = 0;
    for (let i = from; i < to; i++) { x += rise[i] * Math.cos(w * i); y += rise[i] * Math.sin(w * i); }
    return { power: Math.hypot(x, y), at: (Math.atan2(y, x) / w) * dt };
  };
  // tempos steady for the whole track need steps this fine to stay in time to its end
  const stepBpm = (60 / (seconds * 2)) * 0.5, top = 30 / dt;
  const fit = (from: number, to: number, lo: number, hi: number) => {
    let best = { bpm: 0, power: -1, at: 0 };
    for (let bpm = lo; bpm <= hi; bpm += stepBpm) {
      const r = wave(from, to, bpm);
      if (r.power > best.power) best = { bpm, ...r };
    }
    return best;
  };
  /** no tempo listed: the one whose half notes, beats and eighths all show, near the act's usual tempo */
  const search = () => {
    const grid: number[] = [];
    for (let bpm = 38; bpm < top; bpm += stepBpm) grid.push(wave(0, samples.length, bpm).power);
    const at = (bpm: number) => { const k = Math.round((bpm - 38) / stepBpm); return k >= 1 && k < grid.length - 1 ? Math.max(grid[k - 1], grid[k], grid[k + 1]) : 0; };
    let best = 0, score = -1;
    for (let bpm = 76; bpm <= 176; bpm += stepBpm) {
      const s = (at(bpm) + 0.8 * at(bpm * 2) + 0.6 * at(bpm / 2) - 0.5 * at(bpm * 1.5) - 0.35 * at((bpm * 4) / 3)) * Math.exp(-0.5 * (Math.log2(bpm / near) / 0.6) ** 2);
      if (s > score) { score = s; best = bpm; }
    }
    return fit(0, samples.length, best - 0.3, best + 0.3);
  };
  const n = samples.length, all = listed ? fit(0, n, near * 0.98, near * 1.02) : search();
  const total = rise.reduce((a, b) => a + b, 0) || 1;
  const a = fit(0, n >> 1, all.bpm - 0.6, all.bpm + 0.6), b = fit(n >> 1, n, all.bpm - 0.6, all.bpm + 0.6);
  const beat = 60 / all.bpm;
  // each half's beats, at the middle of the other half's time, against the whole track's
  const drift = (h: { bpm: number; at: number }, t: number) => {
    const phase = (x: { bpm: number; at: number }) => ((t - x.at) / (60 / x.bpm)) % 1;
    const d = Math.abs(phase(h) - phase(all)) % 1;
    return Math.min(d, 1 - d);
  };
  // pure noise scores up to about 0.10 in a free search; around a listed tempo less proof is enough
  if (all.power / total < (listed ? 0.06 : 0.12) || drift(a, seconds * 0.25) > 0.14 || drift(b, seconds * 0.75) > 0.14) return null;
  // (a level is the loudest moment of its slice: on average the beat came half a slice in)
  const at = (((all.at + dt * 0.5) % beat) + beat) % beat;
  return [Math.round(all.bpm * 1000) / 1000, Math.round(at * 1000) / 1000];
}

/**
 * Where bars start: of the four beats a bar could start on, the one where the loudness most often
 * changes for good (verses, choruses and breaks begin on a "one"). If none stands out, the first beat.
 * Returns the time of the last bar line at or before the start of the track (0 or less).
 */
export function barStart(samples: number[], seconds: number, bpm: number, at: number): number {
  const dt = seconds / samples.length, beat = 60 / bpm;
  const sum = [0];
  for (const x of samples) sum.push(sum[sum.length - 1] + x);
  const mean = (a: number, b: number) => { const i = Math.max(0, Math.round(a / dt)), j = Math.min(samples.length, Math.max(i + 1, Math.round(b / dt))); return i < j ? (sum[j] - sum[i]) / (j - i) : 0; };
  const step: number[] = [];
  for (let t = at; t < seconds; t += beat) step.push(Math.abs(mean(t, t + 8 * beat) - mean(t - 8 * beat, t)));
  // the clearest changes only: a beat that beats its neighbours
  const votes = [0, 0, 0, 0];
  for (let i = 8; i < step.length - 8; i++) if (step[i] === Math.max(...step.slice(i - 6, i + 7))) votes[i % 4] += step[i];
  const order = [0, 1, 2, 3].sort((a, b) => votes[b] - votes[a]);
  const one = votes[order[0]] > 1.35 * votes[order[1]] ? order[0] : 0;
  const t = at + one * beat;
  return Math.round((t - (t > 0.001 ? Math.ceil(t / (4 * beat) - 1e-6) : 0) * 4 * beat) * 1000) / 1000;
}

/**
 * The beat of a band playing without a click: the tempo breathes, so one steady grid doesn't fit. In
 * windows of twelve seconds the beat's place is read from the loudness picture, and the likeliest path
 * through the whole song is kept, one that only bends as much as players do. Trusted only if it stands
 * well clear of what the same song gives at tempos it isn't played in.
 * Returns the tempo and the time of every beat, or null.
 */
export function followBeat(samples: number[], seconds: number, near: number, listed: boolean): { bpm: number; beats: number[] } | null {
  const dt = seconds / samples.length, HOP = 3, WIN = 6, BINS = 48, BEND = 5;
  if (dt > 0.2) return null;
  const rise = samples.map((v, i) => (i ? Math.max(0, v - samples[i - 1]) : 0));
  const hops = Math.floor(seconds / HOP) + 1;
  const path = (bpm: number, keep: boolean) => {
    const w = (2 * Math.PI * bpm) / 60, back: Int8Array[] = [];
    let score = new Float64Array(BINS), total = 0;
    for (let h = 0; h < hops; h++) {
      let x = 0, y = 0, n = 1e-6;
      for (let i = Math.max(1, Math.ceil((h * HOP - WIN) / dt)); i < Math.min(samples.length, (h * HOP + WIN) / dt); i++) {
        const u = Math.cos(((i * dt - h * HOP) / WIN) * (Math.PI / 2)), r = rise[i] * u * u;
        x += r * Math.cos(w * (i + 0.5) * dt); y += r * Math.sin(w * (i + 0.5) * dt); n += r;
      }
      const next = new Float64Array(BINS), from = new Int8Array(BINS);
      for (let k = 0; k < BINS; k++) {
        let best = -Infinity, at = 0;
        for (let d = h ? -BEND : 0; d <= (h ? BEND : 0); d++) {
          const s = score[(k - d + BINS) % BINS] - 0.006 * d * d;
          if (s > best) { best = s; at = d; }
        }
        const a = (2 * Math.PI * k) / BINS;
        next[k] = best + (x * Math.cos(a) + y * Math.sin(a)) / n;
        from[k] = at;
      }
      score = next;
      if (keep) back.push(from);
    }
    let k = 0;
    for (let j = 1; j < BINS; j++) if (score[j] > score[k]) k = j;
    total = score[k] / hops;
    // the phase at each window, unwound into one line
    const phase: number[] = [];
    if (keep) { let p = k; for (let h = hops - 1; h >= 0; h--) { phase.unshift(p); p -= back[h][((p % BINS) + BINS) % BINS]; } }
    return { total, phase: phase.map((p) => p / BINS) };
  };
  const tries: number[] = [];
  if (listed) for (let r = 0.97; r <= 1.031; r += 0.01) tries.push(near * r);
  else for (let bpm = Math.max(70, near * 0.72); bpm <= Math.min(185, near * 1.4); bpm *= 1.012) tries.push(bpm);
  let bpm = 0, best = -Infinity;
  for (const b of tries) { const s = path(b, false).total * Math.exp(-0.5 * (Math.log2(b / near) / 0.7) ** 2); if (s > best) { best = s; bpm = b; } }
  const p = path(bpm, true);
  // at tempos the song isn't in, the path only finds what chance offers
  const chance = [0.79, 0.84, 0.89, 1.13, 1.19, 1.27].map((r) => path(bpm * r, false).total).sort((a, b) => a - b);
  if (p.total < (listed ? 1.42 : 1.6) * chance[3] || p.total < chance[5] * 1.08) return null;
  // beats so far at time t: steady ones, less the wander
  const count = (t: number) => { const x = Math.min(hops - 1.001, Math.max(0, t / HOP)), i = Math.floor(x); return (t * bpm) / 60 - (p.phase[i] + (p.phase[Math.min(hops - 1, i + 1)] - p.phase[i]) * (x - i)); };
  const beats: number[] = [];
  for (let n = Math.ceil(count(0)), t = 0; t < seconds; n++) {
    while (t < seconds && count(t) < n) t += 0.005;
    if (t < seconds) beats.push(t);
  }
  return { bpm: (60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]), beats };
}

/** a list of beats as a bar line at or before the start, and the time of every eighth beat from there (hundredths) */
export function packBeats(beats: number[], samples: number[], seconds: number): { b: [number, number]; g: number[] } {
  // which beat is the bar's first: judged as if the tempo were steady, with the picture drawn to fit
  const bpm = (60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]), len = 60 / bpm, PER = 8;
  const even: number[] = [];
  for (let i = 0; i < beats.length - 1; i++) for (let k = 0; k < PER; k++) even.push(samples[Math.min(samples.length - 1, Math.floor(((beats[i] + ((beats[i + 1] - beats[i]) * k) / PER) / seconds) * samples.length))]);
  const one = Math.round(barStart(even, (beats.length - 1) * len, bpm, 0) / len); // 0, -1, -2 or -3
  const at = (n: number) => (n < 0 ? beats[0] + n * len : n < beats.length ? beats[n] : beats[beats.length - 1] + (n - beats.length + 1) * len);
  const from = beats[0] > 0.001 && one === 0 ? -4 : one;
  const g: number[] = [];
  for (let n = from; ; n += 8) { g.push(Math.round(at(n) * 100)); if (at(n) >= seconds) break; }
  return { b: [Math.round(bpm * 100) / 100, g[0] / 100], g };
}

/** the time of beat n of a score's grid, and the beat (with its fraction) at time t */
export const beatTime = (s: Pick<Score, 'b' | 'g'>, n: number) => {
  if (!s.g || s.g.length < 2) return (s.b?.[1] ?? 0) + (n * 60) / s.b![0];
  const i = Math.max(0, Math.min(s.g.length - 2, Math.floor(n / 8)));
  return (s.g[i] + ((s.g[i + 1] - s.g[i]) * (n - i * 8)) / 8) / 100;
};
export const beatAt = (s: Pick<Score, 'b' | 'g'>, t: number) => {
  if (!s.g || s.g.length < 2) return ((t - (s.b?.[1] ?? 0)) * s.b![0]) / 60;
  let lo = 0, hi = s.g.length - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s.g[m] <= t * 100) lo = m; else hi = m - 1; }
  return 8 * (lo + (t * 100 - s.g[lo]) / (s.g[lo + 1] - s.g[lo]));
};

/** How hard each eighth note lands, 0..9: the jump in loudness there, against the song's own strong ones. */
export function accentsOf(samples: number[], seconds: number, grid: Pick<Score, 'b' | 'g'>): string {
  const dt = seconds / samples.length, jump: number[] = [];
  for (let n = 0, t = beatTime(grid, 0); t < seconds; t = beatTime(grid, ++n / 2)) {
    // (a level is the loudest moment of its slice: a hit at t shows in the slice that holds it, or the next)
    const i = Math.floor(t / dt), r = (k: number) => Math.max(0, (samples[k] ?? 0) - Math.min(samples[k - 1] ?? 0, samples[k - 2] ?? samples[k - 1] ?? 0));
    jump.push(i < 0 ? 0 : Math.max(r(i), r(i + 1)));
  }
  const top = [...jump].sort((a, b) => a - b)[Math.floor(jump.length * 0.95)] || 1;
  return jump.map((x) => Math.min(9, Math.round((9 * x) / top))).join('');
}

export const soloOf = (title: string): Score['s'] => {
  const m = /\b(guitar|drum|drums|bass|keyboard|piano|slash|brian|kirk)\b[^(]*\bsolo\b/i.exec(title);
  if (!m) return undefined;
  const k = m[1].toLowerCase();
  return k.startsWith('drum') ? 'drums' : k === 'bass' ? 'bass' : k === 'keyboard' || k === 'piano' ? 'keys' : 'guitar';
};

export type Section = 'calm' | 'groove' | 'build' | 'drop' | 'breakdown';
export interface Part { from: number; to: number; state: Section }

/**
 * The song's own parts, from its loudness: quiet stretches, the lift out of them, and the loud parts
 * they open into. (A modern master is loud nearly all through, so everything is judged against the
 * song itself, not against a fixed level.)
 */
export function partsOf(s: Score): Part[] {
  const lv = unpackLevels(s.w), n = lv.length, dt = s.d / n;
  const mean = (a: number, b: number) => {
    const i = Math.max(0, Math.round(a / dt)), j = Math.min(n, Math.max(i + 1, Math.round(b / dt)));
    let x = 0;
    for (let k = i; k < j; k++) x += lv[k];
    return i < n ? x / (j - i) : 0;
  };
  const sorted = [...lv].sort((a, b) => a - b);
  const hi = sorted[Math.floor(n * 0.9)], lo = Math.min(sorted[Math.floor(n * 0.1)], hi - 0.12);
  const rel = (x: number) => Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  // mark each second, then join seconds of the same kind
  const secs = Math.ceil(s.d), kind: Section[] = [];
  const rise: number[] = [];
  for (let t = 0; t < secs; t++) {
    const now = rel(mean(t - 1, t + 2));
    rise.push(rel(mean(t, t + 5)) - rel(mean(t - 5, t)));
    kind.push(mean(t - 1, t + 2) < 0.12 ? 'calm' : now < 0.42 ? 'breakdown' : 'groove');
  }
  const lifts: number[] = [];
  for (let t = 2; t < secs - 6; t++) {
    if (rise[t] < 0.26 || rel(mean(t, t + 5)) < 0.6) continue;
    if (rise[t] < Math.max(...rise.slice(Math.max(0, t - 4), t + 5))) continue;
    if (!lifts.length || t - lifts[lifts.length - 1] > 10) lifts.push(t);
  }
  for (const t of lifts) {
    for (let k = t; k < Math.min(secs, t + 28) && kind[k] === 'groove'; k++) kind[k] = 'drop';
    for (let k = Math.max(0, t - 5); k < t; k++) if (kind[k] !== 'calm') kind[k] = 'build';
  }
  // choruses are the big moments of a song that's loud all through
  const c = s.c ?? [];
  if (c.length && c.reduce((x, y, i) => x + (i % 2 ? y : -y), 0) / 10 < s.d * 0.55)
    for (let i = 0; i < c.length; i += 2) for (let t = Math.round(c[i] / 10); t < Math.min(secs, c[i + 1] / 10, c[i] / 10 + 32); t++) if (kind[t] === 'groove') kind[t] = 'drop';
  const parts: Part[] = [];
  kind.forEach((k, t) => {
    const last = parts[parts.length - 1];
    if (last && (last.state === k || (k !== 'build' && k !== 'drop' && last.state !== 'build' && kind[t + 1] === last.state))) last.to = t + 1;
    else parts.push({ from: t, to: t + 1, state: k });
  });
  // the exact moment a loud part comes in: the steepest step nearby
  for (let i = 1; i < parts.length; i++) {
    if (parts[i].state !== 'drop') continue;
    let at = parts[i].from, best = -1;
    for (let t = parts[i].from - 1.5; t <= parts[i].from + 1.5; t += dt) {
      const d = mean(t, t + 1) - mean(t - 1, t);
      if (d > best) { best = d; at = t; }
    }
    parts[i].from = parts[i - 1].to = Math.max(parts[i - 1].from, at);
  }
  return parts;
}

/**
 * How loud each sung line is, 0..1, against the song's other sung lines: the quiet verse stays near 0, a big
 * chorus near 1. Many records are mastered to one steady level, so a line of the chorus (it comes back later
 * in the song, `mouths` alike) counts as sung out too, unless the music is quiet there. Rapped and backing
 * lines stay at 0.
 */
export function loudLines(v: number[], levels: number[], seconds: number, mouths: string[] = []): number[] {
  const at = (t: number) => Math.max(0, Math.min(levels.length - 1, Math.floor((t / 10 / seconds) * levels.length)));
  const mean: number[] = [];
  for (let i = 0; i < v.length; i += 3) {
    const a = at(v[i]), b = Math.max(a + 1, at(v[i] + v[i + 1]) + 1), part = levels.slice(a, b);
    mean.push(part.reduce((x, y) => x + y, 0) / part.length);
  }
  const lead = mean.filter((_, i) => v[i * 3 + 2] === LEAD).sort((a, b) => a - b);
  if (lead.length < 4) return mean.map(() => 0);
  const lo = lead[Math.floor(lead.length * 0.15)], hi = lead[Math.min(lead.length - 1, Math.floor(lead.length * 0.9))];
  const steady = hi - lo < 0.08;
  const back = mouths.map((x, i) => x.length > 2 && mouths.some((m, k) => m === x && Math.abs(v[k * 3] - v[i * 3]) > 150));
  // (a single line that returns is no chorus)
  const again = (i: number) => back[i] && (!!back[i - 1] || !!back[i + 1]);
  const out = mean.map((m, i) => {
    if (v[i * 3 + 2] !== LEAD) return 0;
    const n = steady ? (m > lo - 0.08 ? 0.5 : 0) : (m - lo) / (hi - lo);
    const x = Math.max(0, Math.min(1, (n + (again(i) ? 0.38 : 0) - 0.55) / 0.35));
    return x * x * (3 - 2 * x);
  });
  // one line between two loud ones is part of the same passage
  return out.map((x, i) => (i && i < out.length - 1 && v[i * 3 + 2] === LEAD && v[i * 3 + 3] - v[i * 3 - 3] < 160 ? Math.max(x, Math.min(out[i - 1], out[i + 1])) : x));
}
