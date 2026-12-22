/** Which kind of act the visitor picked (DJs or bands): remembered in this browser, so only that kind downloads. */
import { CATEGORIES, SPOTIFY_ARTISTS, categoryOf, type Category } from '../config/spotify';

const KEY = 'neverdawn.kind';
const PICK = 'neverdawn-dj';

export function loadCategory(): Category {
  try {
    const k = localStorage.getItem(KEY);
    return CATEGORIES.find((c) => c.id === k)?.id ?? 'free';
  } catch {
    return 'free';
  }
}

export function saveCategory(c: Category) {
  try {
    localStorage.setItem(KEY, c);
  } catch {
    /* storage unavailable */
  }
}

/** Every act of one kind, as indexes into the full lineup. */
export const indexesIn = (c: Category) => SPOTIFY_ARTISTS.map((_, i) => i).filter((i) => categoryOf(SPOTIFY_ARTISTS[i]) === c);

/** The act the visitor chose, or a random one of the kind they chose (kept for the visit). */
export function pickAct(): number {
  const kept = sessionStorage.getItem(PICK);
  const i = kept === null ? NaN : Number(kept);
  if (Number.isInteger(i) && SPOTIFY_ARTISTS[i]) return i;
  const all = indexesIn(loadCategory());
  // ad-free opens with the visitor's own choice of music, not a random house act
  const open = all.find((k) => SPOTIFY_ARTISTS[k].audius);
  if (open !== undefined) return open;
  const pick = all[Math.floor(Math.random() * all.length)];
  sessionStorage.setItem(PICK, String(pick));
  return pick;
}

/** Choose an act by name; the kind follows it. */
export function chooseAct(i: number) {
  sessionStorage.setItem(PICK, String(i));
  saveCategory(categoryOf(SPOTIFY_ARTISTS[i]));
}

/** Choose a kind; an act of the other kind picked earlier is forgotten. */
export function chooseCategory(c: Category) {
  saveCategory(c);
  const kept = sessionStorage.getItem(PICK);
  if (kept !== null && SPOTIFY_ARTISTS[+kept] && categoryOf(SPOTIFY_ARTISTS[+kept]) !== c) sessionStorage.removeItem(PICK);
}

/** The next or previous act of the same kind. */
export function stepAct(from: number, step: number): number {
  const all = indexesIn(categoryOf(SPOTIFY_ARTISTS[from]));
  return all[(all.indexOf(from) + step + all.length) % all.length];
}
