/**
 * A song's "score": what the show needs to know to follow the music that's really playing.
 *
 * The YouTube player keeps its audio to itself, so the show can't listen to it. Two public things
 * say enough about a song to follow it anyway:
 *   - the loudness picture (waveform) of the same recording on the act's own SoundCloud: 1800 levels,
 *     first to last second. From it come the quiet and loud parts, and often the beat.
 *   - the times of the sung lines, from LRCLIB (an open database of timed lyrics). Only the times are
 *     kept, never the words.
 * `scripts/songs/build-scores.ts` works these out ahead for the songs each act plays (public/scores).
 * The ad-free tracks are the site's own files, so theirs are measured from the music itself.
 */

/** who carries a sung line: the lead voice, a rapped line, or backing vocals */
export const LEAD = 0, RAP = 1, BACKING = 2;

export interface Score {
  /** length of the full track, seconds */
  d: number;
  /** loudness through the track, evenly spaced, 0..99, two characters each (empty: not known, only the tempo is) */
  w: string;
  /** sung lines, flat: start and length in tenths of a second, then who (LEAD, RAP, BACKING). Missing: not known. */
  v?: number[];
  /** beat grid, when the loudness picture shows a steady one: tempo and the time of a beat (or just the tempo) */
  b?: [number, number?];
  /** choruses, flat: start and end in tenths of a second (the lines that come round again) */
  c?: number[];
  /** the whole track is a solo on this instrument */
  s?: 'guitar' | 'drums' | 'bass' | 'keys';
}

export interface LyricsHit {
  duration?: number;
  trackName?: string;
  artistName?: string;
  instrumental?: boolean;
  syncedLyrics?: string | null;
}

const bare = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)|\[.*?\]|feat\.?.*$|ft\.? .*$| - .*$/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** a track title as a lyrics search would want it: no "(Live in ...)", "feat." or "[Official ...]" */
export const searchTitle = (title: string) => title.replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(feat|ft)\b\.?.*$/i, '').replace(/\s+/g, ' ').trim() || title;

type Line = [start: number, end: number, who: number, chorus: boolean];
/** the timed lines of one lyrics file, in seconds, and whether each is one that comes round again */
export function sungLines(lrc: string): Line[] {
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
  rows.forEach((r, i) => {
    if (!r.text) return;
    const next = i + 1 < rows.length ? rows[i + 1].t : r.t + 6;
    const room = next - r.t;
    if (room < 0.15) return;
    const chars = r.text.replace(/[^\p{L}\p{N}]/gu, '').length;
    // how long the line is sung: by its length at a singing pace, up to the next line
    const len = Math.min(room - 0.08, Math.max(0.7, 0.5 + chars * 0.1));
    const who = /^\(.*\)$/.test(r.text) ? BACKING : chars / room > 11.5 && chars > 16 ? RAP : LEAD;
    out.push([r.t, r.t + len, who, (said.get(bare(r.text)) ?? 0) > 1]);
  });
  return out;
}

/** Of the lyrics found for a track, the timing most of them agree on; null if none is this recording. */
export function pickLines(hits: LyricsHit[], title: string, artist: string, seconds: number): { v: number[]; c: number[] } | null {
  const want = bare(title), who = bare(artist);
  const same = hits.filter((h) => {
    const n = bare(h.trackName ?? ''), a = bare(h.artistName ?? '');
    return Math.abs((h.duration ?? 0) - seconds) <= 2.5 && (n === want || n.includes(want) || (n.length > 4 && want.includes(n))) && (!who || a.includes(who) || who.includes(a));
  });
  const timed = same.map((h) => sungLines(h.syncedLyrics ?? '')).filter((l) => l.length > 3 && l[l.length - 1][0] < seconds + 1);
  if (!timed.length) return same.some((h) => h.instrumental) ? { v: [], c: [] } : null;
  // the one closest to all the others: a file made for another edit, or sloppily, stands apart
  const off = (a: Line[], b: Line[]) => {
    const d = a.map(([t]) => Math.min(3, ...b.map(([u]) => Math.abs(u - t)))).sort((x, y) => x - y);
    return d[Math.floor(d.length / 2)];
  };
  const cost = timed.map((l) => timed.reduce((n, o) => n + off(l, o) + off(o, l), 0));
  const best = timed[cost.indexOf(Math.min(...cost))];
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
  return { v: best.flatMap(([s, e, w]) => [Math.round(s * 10), Math.round((e - s) * 10), w]), c };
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
