/**
 * Where the acts' music comes from: YouTube for every act (false), or SoundCloud's official embedded player
 * (true; docs/SOUNDCLOUD.md), which has only 30 seconds of many songs in some countries.
 */
export const SOUNDCLOUD = false as boolean;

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
