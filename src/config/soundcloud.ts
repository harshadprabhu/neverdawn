/**
 * Where the acts' music comes from. The site runs on SoundCloud's official embedded player
 * (ui/soundcloudPlayer.ts); the site's owner has confirmed having SoundCloud's permission
 * (docs/SOUNDCLOUD.md). SoundCloud is then the only source, because its API terms don't allow
 * mixing it with another service: set this to false to go back to YouTube.
 */
export const SOUNDCLOUD: boolean = true;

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
