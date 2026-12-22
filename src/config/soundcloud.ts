/**
 * Proof of concept: the show running on SoundCloud's official embedded player (ui/soundcloudPlayer.ts).
 *
 * It opens only with ?soundcloud in the address, and only on a developer's machine or a branch preview,
 * never on the public site: SoundCloud's terms need its written consent before an app may use the widget
 * as its music service (docs/SOUNDCLOUD.md). While it's on, SoundCloud is the only source, because its
 * API terms don't allow mixing it with another service.
 */
import { BANDS } from './bands';
import type { SpotifyArtist } from './spotify';

/** A track, playlist or profile page on SoundCloud, or null for anything else. */
export function soundcloudLink(text: string | null): string | null {
  try {
    const u = new URL(text ?? '');
    if (u.protocol !== 'https:' || !/^(www\.|m\.)?soundcloud\.com$/.test(u.hostname) || u.username || u.port) return null;
    return /^\/[\w-]+(\/[\w-]+){0,2}\/?$/.test(u.pathname) ? `https://soundcloud.com${u.pathname.replace(/\/$/, '')}` : null;
  } catch {
    return null;
  }
}

/** Off, on with the demo music, or on with the visitor's own link (?soundcloud=https://soundcloud.com/…). */
export function soundcloudDemo(where?: { hostname: string; search: string }): { link: string | null } | null {
  if (!where || !/^(localhost|127\.0\.0\.1|[\w-]+\.neverdawn\.pages\.dev)$/.test(where.hostname)) return null;
  const q = new URLSearchParams(where.search).get('soundcloud');
  return q === null ? null : { link: soundcloudLink(q) };
}
export const SOUNDCLOUD = soundcloudDemo(typeof location === 'undefined' ? undefined : location);

/** Tempos the uploader gives in the playlist's own description. Other tracks use the act's tempo, or TAP. */
export const SOUNDCLOUD_BPM: Record<number, number> = { 339496784: 101, 339673195: 91, 339751794: 129 };

/**
 * One act for each kind of show. The music is embeddable by anyone and marked CC BY by its uploader.
 * The acts carry plain names: the musicians are credited in the player, and don't endorse the show.
 */
export const soundcloudActs = (link: string | null): SpotifyArtist[] => {
  const own: [string, string][] = link ? [[link, 'Your SoundCloud link']] : [];
  return [
    { name: 'DJ set', genre: 'Electronic, from SoundCloud', message: 'Neverdawn', bpm: 120,
      look: { body: 'models/acts/garrix.json', accessory: 'none', accent: '#4fd8c4', palette: ['#4fd8c4', '#ffb35c', '#ff5d8f'], hype: 0.8, scratch: 0.4 },
      songs: [...own, ['https://soundcloud.com/nctrnm/sets/homme', 'HOMME (playlist)'], ['https://soundcloud.com/nctrnm/transit', 'Transit'], ['https://soundcloud.com/nctrnm/core', 'Core'], ['https://soundcloud.com/nctrnm/omni', 'Omni']] },
    { name: 'Concert', genre: 'Rock, from SoundCloud', message: 'Neverdawn', bpm: 120, band: BANDS['Imagine Dragons'],
      look: { body: 'dj', accessory: 'none', accent: '#ff8a00', palette: ['#ff8a00', '#1fd1ff', '#ffffff'], hype: 0.8, scratch: 0 },
      songs: [...own, ['https://soundcloud.com/joshwoodward/she-lost-her-wings', 'She Lost Her Wings'], ['https://soundcloud.com/joshwoodward/memory-replaced', 'Memory Replaced'], ['https://soundcloud.com/joshwoodward/bags-of-water', 'Bags of Water'], ['https://soundcloud.com/joshwoodward/california-lullabye', 'California Lullabye']] },
  ];
};
