/**
 * Seasonal themes, read from the visitor's own clock and time zone, every year:
 *  - Christmas, from Christmas Eve (24 December) to 30 December: snow over the festival and the
 *    homepage, a Merry Christmas greeting on the stage screens.
 *  - New Year, 31 December to 2 January: on New Year's Eve a countdown to local midnight, the
 *    last ten seconds counted out on the stage screens, then fireworks and Happy New Year while
 *    the DJ keeps playing. The first two days of January keep the greeting.
 *
 * Preview without waiting for the date (no effect on anyone else's visit):
 *   ?season=christmas | newyear | none
 *   ?nye=30    pretend local midnight on New Year's Eve is 30 seconds away
 */
export type Season = 'christmas' | 'newyear' | null;

const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const forced = params.get('season');
const nyeIn = params.has('nye') ? Math.max(0, Number(params.get('nye')) || 0) : null;

/** First moment of next year, local time. */
function nextNewYear(d: Date): Date {
  return new Date(d.getFullYear() + 1, 0, 1, 0, 0, 0, 0);
}

// with ?nye, run the clock offset so midnight lands that many seconds after the page opened
const offset = nyeIn === null ? 0 : nextNewYear(new Date()).getTime() - Date.now() - nyeIn * 1000;

/** The visitor's local time (shifted only for a ?nye preview). */
export function seasonNow(): Date {
  return new Date(Date.now() + offset);
}

export function seasonAt(d: Date): Season {
  const m = d.getMonth(), day = d.getDate();
  if (m === 11 && day >= 24 && day <= 30) return 'christmas';
  if ((m === 11 && day === 31) || (m === 0 && day <= 2)) return 'newyear';
  return null;
}

export function currentSeason(): Season {
  if (forced === 'christmas' || forced === 'newyear') return forced;
  if (forced === 'none') return null;
  if (nyeIn !== null) return 'newyear';
  return seasonAt(seasonNow());
}

/** On New Year's Eve: milliseconds to local midnight and the year that starts then. Otherwise null. */
export function newYearCountdown(d = seasonNow()): { ms: number; year: number } | null {
  if (d.getMonth() !== 11 || d.getDate() !== 31) return null;
  const ny = nextNewYear(d);
  return { ms: ny.getTime() - d.getTime(), year: ny.getFullYear() };
}

/** In the first days of January (local), the year just begun. Otherwise null. */
export function newYearJustBegun(d = seasonNow()): number | null {
  return d.getMonth() === 0 && d.getDate() <= 2 ? d.getFullYear() : null;
}
