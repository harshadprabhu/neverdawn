/**
 * Music from Audius (https://audius.co), where artists upload their own songs. Its public API needs no
 * key or login and carries no adverts, and its Open Music License lets music players stream the tracks.
 * What the API asks of us: link its terms and privacy policy (homepage and music panel), and keep
 * nothing it returns beyond the visit, so the lists here live in memory only.
 */
const API = 'https://api.audius.co/v1';
export const AUDIUS_LINKS = {
  site: 'https://audius.co',
  licence: 'https://audius.org/open-music-license.pdf',
  terms: 'https://audius.co/legal/api-terms',
  privacy: 'https://audius.co/legal/privacy-policy',
};

export interface Track {
  id: string;
  title: string;
  artist: string;
  /** seconds */
  length: number;
  /** as measured by Audius; 0 when it isn't known */
  bpm: number;
  /** the track's own page on Audius */
  link: string;
  /** small and large cover, each with the same picture on other servers to fall back on */
  art: { small: string[]; large: string[] };
}

type Artwork = Record<string, string | string[] | undefined> | null | undefined;
interface RawTrack {
  id: string; title: string; duration: number; bpm?: number | null; permalink?: string;
  is_streamable?: boolean; is_stream_gated?: boolean; is_unlisted?: boolean; is_delete?: boolean; is_available?: boolean;
  access?: { stream?: boolean }; artwork?: Artwork; user?: { name?: string };
}

const covers = (a: Artwork, size: string): string[] => {
  const first = a?.[size];
  if (typeof first !== 'string') return [];
  const out = [first];
  for (const host of Array.isArray(a?.mirrors) ? a.mirrors : []) {
    try { out.push(new URL(new URL(first).pathname, host).href); } catch { /* not an address */ }
  }
  return out.filter((u) => u.startsWith('https://'));
};

/** The tracks anyone may play in full, in the order Audius gave them. */
export function readTracks(data: unknown): Track[] {
  const seen = new Set<string>();
  return (Array.isArray(data) ? (data as RawTrack[]) : []).filter((t) => {
    const ok = !!t?.id && !!t.title && t.duration > 0 && t.is_streamable !== false && !t.is_stream_gated && !t.is_unlisted
      && !t.is_delete && t.is_available !== false && t.access?.stream !== false && !seen.has(t.id);
    if (ok) seen.add(t.id);
    return ok;
  }).map((t) => ({
    id: t.id,
    title: t.title.trim(),
    artist: t.user?.name?.trim() || 'Unknown artist',
    length: t.duration,
    bpm: t.bpm && t.bpm > 40 && t.bpm < 260 ? t.bpm : 0,
    link: t.permalink?.startsWith('/') ? AUDIUS_LINKS.site + t.permalink : AUDIUS_LINKS.site,
    art: { small: covers(t.artwork, '150x150'), large: covers(t.artwork, '480x480') },
  }));
}

async function get(path: string, query: Record<string, string>, signal?: AbortSignal): Promise<Track[]> {
  const limit = AbortSignal.timeout(12000);
  const r = await fetch(`${API}${path}?${new URLSearchParams(query)}`, { signal: signal ? (AbortSignal.any?.([signal, limit]) ?? signal) : limit });
  if (!r.ok) throw new Error(`Audius answered ${r.status}`);
  return readTracks(((await r.json()) as { data?: unknown }).data);
}

let top: Promise<Track[]> | null = null;
/** This week's most played; asked for once a visit, and again only if that failed. */
export function trending(): Promise<Track[]> {
  return (top ??= get('/tracks/trending', { time: 'week', limit: '40' }).then((t) => {
    if (!t.length) throw new Error('Audius sent an empty list');
    return t;
  }).catch((e) => { top = null; throw e; }));
}
export const searchTracks = (words: string, signal?: AbortSignal) => get('/tracks/search', { query: words, limit: '40' }, signal);
export const streamUrl = (id: string) => `${API}/tracks/${encodeURIComponent(id)}/stream`;

/** An <img> that tries each copy of a cover in turn, then gives up and leaves the plain tile. */
export function coverImage(urls: string[]): HTMLImageElement {
  const img = Object.assign(document.createElement('img'), { alt: '', loading: 'lazy', decoding: 'async' });
  let i = 0;
  img.addEventListener('error', () => { if (++i < urls.length) img.src = urls[i]; else img.remove(); });
  if (urls.length) img.src = urls[0];
  return img;
}
