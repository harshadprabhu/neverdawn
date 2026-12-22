/**
 * What plays the music, behind the show's own controls. Two kinds, one interface:
 *   - YouTubePlayer: an act's official videos, in YouTube's embedded player. YouTube asks that its player
 *     stays visible, at least 200 px each way with nothing over it, so the video keeps its corner even when
 *     the controls are hidden. YouTube may put an advert first: the show waits for the song itself.
 *   - StreamPlayer: ad-free songs from Audius (audio/audius.ts), in a plain audio element. Nothing to see,
 *     and it can carry on with the screen off, with the phone's own lock-screen controls. The sound goes
 *     through the audio engine, so the show hears it.
 * One element of each kind is kept from song to song, so the first tap's permission to make sound lasts.
 */
import type { AudioEngine } from '../audio/AudioEngine';
import { streamUrl, trending } from '../audio/audius';
import { SOUNDCLOUD } from '../config/soundcloud';
import { soundcloudApi } from './soundcloudPlayer';

export interface PlayerEvents {
  /** the song itself is moving: position and length, seconds (about four times a second) */
  onTime(at: number, length: number): void;
  onPlaying(on: boolean): void;
  onEnded(): void;
  /** this song can't be played here (blocked in the visitor's country, taken down, not embeddable) */
  onBlocked(): void;
  /** the browser won't make sound until the visitor taps */
  onNeedsTap(): void;
  /** the player reports what it's playing now (SoundCloud: each track of a playlist) */
  onTrack?(t: NowPlaying): void;
  /** the player itself didn't load */
  onDead(): void;
}
export interface NowPlaying { id: number; title: string; artist: string; link: string; /** only a short part plays for this visitor */ preview: boolean }
export interface SongInfo { title: string; artist: string; cover?: string }
export interface MusicPlayer {
  load(id: string, info: SongInfo): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /** 0..1, where the page may set it (YouTube keeps its own) */
  volume?(v: number): void;
  /** the next or previous track of the playlist that's on; false when there is none */
  skip?(by: 1 | -1): boolean;
  destroy(): void;
}

// ---- YouTube -------------------------------------------------------------------------------------
interface YT {
  loadVideoById(o: { videoId: string; suggestedQuality?: string }): void;
  playVideo(): void; pauseVideo(): void; stopVideo(): void;
  seekTo(s: number, ahead: boolean): void;
  getCurrentTime(): number; getDuration(): number; getPlayerState(): number;
  destroy(): void;
}
type YTApi = { Player: new (el: HTMLElement, o: object) => YT };
const win = window as unknown as { YT?: Partial<YTApi>; onYouTubeIframeAPIReady?: () => void };
let api: Promise<YTApi> | null = null;
function youtubeApi(): Promise<YTApi> {
  return (api ??= new Promise<YTApi>((res, rej) => {
    if (win.YT?.Player) return res(win.YT as YTApi);
    win.onYouTubeIframeAPIReady = () => res(win.YT as YTApi);
    const el = document.createElement('script');
    el.src = 'https://www.youtube.com/iframe_api';
    el.async = true;
    el.onerror = () => { api = null; el.remove(); rej(new Error('YouTube could not load')); };
    document.head.append(el);
  }));
}

const ENDED = 0, PLAYING = 1, PAUSED = 2;
export class YouTubePlayer implements MusicPlayer {
  private yt: YT | null = null;
  private want = '';
  private poll = 0;
  private last = -1;
  private moving = false;
  private gone = false;

  constructor(host: HTMLElement, private readonly on: PlayerEvents) {
    const spot = document.createElement('div');
    host.replaceChildren(spot);
    youtubeApi().then(({ Player }) => {
      if (this.gone) return;
      const yt = new Player(spot, {
        width: '100%', height: '100%', videoId: this.want,
        playerVars: { autoplay: 1, playsinline: 1, controls: 0, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
        events: {
          onReady: () => {
            if (this.gone) return;
            this.yt = yt;
            if (this.want !== this.first) this.start();
            else yt.playVideo();
            this.poll = window.setInterval(() => this.look(), 250);
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === ENDED && this.moving) { this.stopMoving(); this.on.onEnded(); }
            else if (e.data === PAUSED) this.stopMoving();
          },
          onAutoplayBlocked: () => this.on.onNeedsTap(),
          onError: () => {
            this.stopMoving();
            // YouTube now and then refuses a video once and plays it the next time: ask twice before giving up
            if (this.retried !== this.want) {
              const id = (this.retried = this.want);
              window.setTimeout(() => { if (!this.gone && this.yt && this.want === id) this.start(); }, 500);
            } else this.on.onBlocked();
          },
        },
      });
      this.first = this.want;
    }).catch(() => { if (!this.gone) this.on.onDead(); });
  }
  private first = '';
  private retried = '';
  private start() {
    this.yt!.loadVideoById({ videoId: this.want, suggestedQuality: 'small' });
  }
  /** during an advert the song's own clock stands still, so the show only starts once it moves */
  private look() {
    const t = this.yt?.getCurrentTime?.() ?? 0;
    if (this.yt?.getPlayerState?.() === PLAYING && t > 0.05 && t !== this.last) {
      if (!this.moving) { this.moving = true; this.on.onPlaying(true); }
      this.on.onTime(t, this.yt.getDuration() || 0);
    }
    this.last = t;
  }
  private stopMoving() {
    if (!this.moving) return;
    this.moving = false;
    this.on.onPlaying(false);
  }
  load(id: string) {
    this.want = id;
    this.retried = '';
    this.moving = false;
    this.last = -1;
    if (this.yt) this.start();
  }
  play() { this.yt?.playVideo(); }
  pause() { this.yt?.pauseVideo(); }
  seek(s: number) { this.yt?.seekTo(s, true); }
  destroy() {
    this.gone = true;
    window.clearInterval(this.poll);
    this.yt?.destroy();
    this.yt = null;
  }
}

// ---- Audius ----------------------------------------------------------------------------------------
let streamed: HTMLAudioElement | null = null;
const streamEl = () => (streamed ??= Object.assign(new Audio(), { preload: 'auto', crossOrigin: 'anonymous' }));
/** iPhones and iPads stop the audio engine when the screen locks, so there the music plays on its own */
const APPLE_TOUCH = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export class StreamPlayer implements MusicPlayer {
  private readonly el = streamEl();
  /** the show hears this music itself, so it needs no score */
  readonly heard = !APPLE_TOUCH;
  private readonly off: () => void;
  private poll = 0;

  constructor(private readonly on: PlayerEvents, step: (by: 1 | -1) => void, private readonly engine: AudioEngine) {
    const say = { playing: () => on.onPlaying(true), pause: () => { if (!this.el.ended) on.onPlaying(false); }, ended: () => { on.onPlaying(false); on.onEnded(); }, error: () => { if (this.el.getAttribute('src')) { on.onPlaying(false); on.onBlocked(); } } };
    for (const [k, f] of Object.entries(say)) this.el.addEventListener(k, f);
    this.poll = window.setInterval(() => { if (!this.el.paused && this.el.currentTime > 0) this.on.onTime(this.el.currentTime, this.el.duration || 0); }, 250);
    const ms = navigator.mediaSession;
    const keys: [MediaSessionAction, MediaSessionActionHandler][] = [['play', () => this.play()], ['pause', () => this.pause()], ['nexttrack', () => step(1)], ['previoustrack', () => step(-1)], ['seekto', (d) => { const to = (d as { seekTo?: number }).seekTo; if (to !== undefined) this.seek(to); }]];
    keys.forEach(([k, f]) => { try { ms?.setActionHandler(k, f); } catch { /* not offered here */ } });
    this.off = () => {
      for (const [k, f] of Object.entries(say)) this.el.removeEventListener(k, f);
      keys.forEach(([k]) => { try { ms?.setActionHandler(k, null); } catch { /* not offered here */ } });
      if (ms) ms.metadata = null;
    };
  }
  load(id: string, info: SongInfo) {
    this.el.src = streamUrl(id);
    if (this.heard) this.engine.playElement(this.el);
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: info.title, artist: info.artist, album: 'Neverdawn', artwork: info.cover ? [{ src: info.cover, sizes: '480x480' }] : [] });
    this.play();
  }
  play() {
    if (this.heard) void this.engine.resume().catch(() => undefined);
    void this.el.play().catch((e: Error) => { if (e.name === 'NotAllowedError') this.on.onNeedsTap(); });
  }
  pause() { this.el.pause(); }
  seek(s: number) { this.el.currentTime = s; }
  volume(v: number) {
    if (this.heard) this.engine.setVolume(v);
    else this.el.volume = v;
  }
  destroy() {
    window.clearInterval(this.poll);
    this.off();
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
  }
}

// ---- before the show opens -----------------------------------------------------------------------
let linked = false;
/** Start fetching what the first act needs, so its music is ready when the doors open. */
export function warmMusic(free: boolean) {
  if (SOUNDCLOUD) return void soundcloudApi().catch(() => undefined);
  if (free) {
    void trending().catch(() => undefined);
    return;
  }
  if (!linked) {
    linked = true;
    for (const href of ['https://www.youtube.com', 'https://i.ytimg.com', 'https://www.google.com']) {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'preconnect', href }));
    }
  }
  void youtubeApi().catch(() => undefined);
}
/** Call inside the Enter tap: phones let a sound start later only if its player was started by a tap (here, with a moment of silence). */
export function unlockMusic() {
  const el = streamEl();
  if (el.getAttribute('src')) return;
  const b = new Uint8Array(44 + 800).fill(128); // 0.1 s of 8-bit silence at 8 kHz
  const v = new DataView(b.buffer), put = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 836, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); put(36, 'data'); v.setUint32(40, 800, true);
  el.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  void el.play().catch(() => undefined);
}
