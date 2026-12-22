/**
 * Finds the score (see score.ts) of the track the player has just started: from the ones worked out
 * ahead, or, for a track that came out since, worked out here from SoundCloud's waveform and LRCLIB.
 */
import { beatGrid, levelsOf, packLevels, pickLines, searchTitle, soloOf, type LyricsHit, type Score } from './score';

export interface PlayingTrack { id?: number; title?: string; full_duration?: number; duration?: number; waveform_url?: string }

const books = new Map<string, Promise<Record<string, Score>>>();
const found = new Map<number, Score>();
const slug = (n: string) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const json = async <T>(url: string): Promise<T | null> => {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
};

/** the scores for one act's tracks (small file; fetched once) */
export function loadScores(act: string) {
  let b = books.get(act);
  if (!b) {
    b = json<Record<string, Score>>(`${import.meta.env.BASE_URL}scores/${slug(act)}.json`).then((x) => x ?? {});
    books.set(act, b);
  }
  return b;
}

export async function scoreFor(act: string, bpm: number, t: PlayingTrack): Promise<Score | null> {
  if (!t.id) return null;
  const ready = found.get(t.id) ?? (await loadScores(act))[String(t.id)];
  if (ready) return ready;
  const sec = (t.full_duration || t.duration || 0) / 1000;
  if (!sec || !t.waveform_url) return null;
  const solo = soloOf(t.title ?? '');
  const [wave, hits] = await Promise.all([
    json<{ samples?: number[] }>(t.waveform_url.replace(/\.png$/, '.json')),
    solo || sec > 900 ? null : json<LyricsHit[]>(`https://lrclib.net/api/search?track_name=${encodeURIComponent(searchTitle(t.title ?? ''))}&artist_name=${encodeURIComponent(act)}`),
  ]);
  if (!wave?.samples?.length) return null;
  const s: Score = { d: sec, w: packLevels(levelsOf(wave.samples, sec)) };
  const sung = solo ? { v: [], c: [] } : hits && pickLines(hits, t.title ?? '', act, sec);
  if (sung) Object.assign(s, sung);
  if (solo) s.s = solo;
  const grid = beatGrid(wave.samples, sec, bpm, false);
  if (grid) s.b = grid;
  found.set(t.id, s);
  return s;
}
