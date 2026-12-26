/**
 * Visit and "here now" counters for a static site, with no server of our own: the free Abacus
 * counting service (abacus.jasoncameron.dev, no account or key). Visits: one hit per browser
 * session. Here now: every open browser pings a counter named after the current minute, once a
 * minute; the people here now are the pings in the last complete minute (or this one, if more).
 * Only neverdawn.live counts under the live name: the dev server and Cloudflare's previews of
 * other branches count under their own, so testing never touches the live numbers.
 */
const API = 'https://abacus.jasoncameron.dev';
/** which set of numbers a page counts in, by the address it's opened at */
export const countsIn = (host: string) => (/^(www\.)?neverdawn\.live$/.test(host) ? 'neverdawn-live' : 'neverdawn-dev');
const NS = countsIn(typeof location === 'undefined' ? '' : location.hostname);
const MIN = 60_000;
const PINGED = 'neverdawn-pinged';

export interface Counts { visits: number | null; online: number | null }

let counts: Counts = { visits: null, online: null };
const listeners = new Set<(c: Counts) => void>();
let started = false;
let lastMinute = -1;

async function call(kind: 'hit' | 'get', key: string): Promise<number | null> {
  try {
    const r = await fetch(`${API}/${kind}/${NS}/${key}`, { cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (r.status === 404) return 0; // nobody has counted this one yet
    if (!r.ok) return null;
    const j = (await r.json()) as { value?: number };
    return typeof j.value === 'number' ? j.value : null;
  } catch {
    return null;
  }
}

function emit(next: Partial<Counts>) {
  counts = { ...counts, ...next };
  listeners.forEach((l) => l(counts));
}

async function presence() {
  const m = Math.floor(Date.now() / MIN);
  if (m !== lastMinute && document.visibilityState === 'visible') {
    lastMinute = m;
    // one ping a minute for each browser, however often the page is opened or reloaded in it
    let pinged = false;
    try {
      pinged = Number(localStorage.getItem(PINGED)) === m;
      if (!pinged) localStorage.setItem(PINGED, String(m));
    } catch { /* storage unavailable */ }
    const [now, before] = await Promise.all([call(pinged ? 'get' : 'hit', `online-${m}`), call('get', `online-${m - 1}`)]);
    if (now !== null || before !== null) emit({ online: Math.max(1, now ?? 0, before ?? 0) });
  }
}

/** Count this visit and start the presence ping (once per page load). */
export function startCounters() {
  if (started || typeof fetch === 'undefined') return;
  started = true;
  const first = !sessionStorage.getItem('neverdawn-counted');
  void call(first ? 'hit' : 'get', 'visits').then((v) => {
    if (v !== null) {
      if (first) sessionStorage.setItem('neverdawn-counted', '1');
      emit({ visits: Math.max(v, 1) });
    }
  });
  void presence();
  // a check every 10 s, a ping only when the minute turns (with a little spread so tabs don't all
  // fire on the same second); a hidden tab doesn't ping, so it drops out of "here now"
  window.setInterval(() => void presence(), 10_000 + Math.random() * 2000);
  document.addEventListener('visibilitychange', () => void presence());
}

export function onCounts(fn: (c: Counts) => void): () => void {
  listeners.add(fn);
  fn(counts);
  return () => listeners.delete(fn);
}
