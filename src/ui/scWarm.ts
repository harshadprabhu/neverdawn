/*
 * SoundCloud's player is about 1.3 MB of its own code, and it only starts fetching once its frame
 * exists. The show's player frame is made when the stage mounts, after the entrance animation, so
 * on a phone the music used to start 3-4 seconds after the doors opened.
 *
 * Warming starts that work at the Enter tap (or when a pointer reaches the Enter button): it opens
 * the connections, loads the widget API, and loads the act's player once in a hidden, silent frame
 * so the browser has the player's code cached by the time the real one asks for it.
 */
import { soundcloudEmbedUrl, type SpotifyArtist } from '../config/spotify';

const HOSTS = ['https://w.soundcloud.com', 'https://widget.sndcdn.com', 'https://api-widget.soundcloud.com', 'https://i1.sndcdn.com'];
let linked = false;
let api: Promise<void> | null = null;
let warm: HTMLIFrameElement | null = null;
let warmFor = '';
let warmTimer = 0;

/** The SoundCloud widget API script, loaded once and shared with the show. */
export function loadScApi(): Promise<void> {
  if ((window as unknown as { SC?: unknown }).SC) return Promise.resolve();
  return (api ??= new Promise<void>((res, rej) => {
    const el = document.createElement('script');
    el.src = 'https://w.soundcloud.com/player/api.js';
    el.async = true;
    el.onload = () => res();
    el.onerror = () => {
      api = null;
      el.remove();
      rej(new Error('SoundCloud controls could not load'));
    };
    document.head.append(el);
  }));
}

function preconnect() {
  if (linked) return;
  linked = true;
  for (const href of HOSTS) {
    const l = document.createElement('link');
    l.rel = 'preconnect';
    l.href = href;
    l.crossOrigin = 'anonymous';
    document.head.append(l);
  }
}

/** Start fetching SoundCloud's player for this act now, so its music is ready when the show opens. */
export function warmSoundCloud(act?: SpotifyArtist) {
  preconnect();
  void loadScApi().catch(() => undefined);
  if (!act || warmFor === act.soundcloud) return;
  dropWarm();
  warmFor = act.soundcloud;
  const f = document.createElement('iframe');
  // silent: the warm-up never plays; the show's own player does
  f.src = soundcloudEmbedUrl(act).replace('auto_play=true', 'auto_play=false');
  f.title = 'SoundCloud warm-up';
  f.tabIndex = -1;
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
  document.body.append(f);
  warm = f;
  // it has done its job once its code is cached; never let it linger
  warmTimer = window.setTimeout(dropWarm, 20000);
}

/** The show's own player is up: the warm-up frame is no longer needed. */
export function dropWarm() {
  window.clearTimeout(warmTimer);
  warm?.remove();
  warm = null;
  warmFor = '';
}
