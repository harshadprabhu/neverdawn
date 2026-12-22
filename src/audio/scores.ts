/** The scores (see score.ts) of the songs an act plays, worked out ahead by scripts/songs/build-scores.ts. */
import type { Score } from './score';
import { slug } from '../config/slug';

const books = new Map<string, Promise<Record<string, Score>>>();

/** the scores of one act's songs (a small file, fetched once) */
export function loadScores(act: string) {
  let b = books.get(act);
  if (!b) {
    b = fetch(`${import.meta.env.BASE_URL}scores/${slug(act)}.json`, { signal: AbortSignal.timeout(12000) })
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, Score>>) : {}))
      .catch(() => { books.delete(act); return {}; }); // offline for a moment: ask again with the next song
    books.set(act, b);
  }
  return b;
}
export const scoreFor = async (act: string, song: string): Promise<Score | null> => (await loadScores(act))[song] ?? null;
