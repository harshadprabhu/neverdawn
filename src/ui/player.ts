/**
 * What plays the music, behind the show's own controls: SoundCloud's embedded player (soundcloudPlayer.ts),
 * or YouTube's here, with an act's official videos. YouTube asks that its player stays visible, at least
 * 200 px each way with nothing over it, and may put an advert first: the show waits for the song itself.
 * One player is kept from song to song, so the first tap's permission to make sound lasts.
 */
import { onSoundCloud } from '../config/spotify';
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
export interface MusicPlayer {
  load(id: string): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /** the next or previous track of the playlist that's on; false when there is none */
  skip?(by: 1 | -1): boolean;
  /** quiet here while a TV plays the sound */
  mute?(on: boolean): void;
  destroy(): void;
}

// ---- YouTube -------------------------------------------------------------------------------------
interface YT {
  loadVideoById(o: { videoId: string; suggestedQuality?: string }): void;
  playVideo(): void; pauseVideo(): void; stopVideo(): void; mute(): void; unMute(): void;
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
  private quiet = false;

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
            if (this.quiet) yt.mute();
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
  mute(on: boolean) { this.quiet = on; if (on) this.yt?.mute(); else this.yt?.unMute(); }
  destroy() {
    this.gone = true;
    window.clearInterval(this.poll);
    this.yt?.destroy();
    this.yt = null;
  }
}

// ---- before the show opens -----------------------------------------------------------------------
let linked = false;
/** Start fetching what the first act needs, so its music is ready when the doors open. */
export function warmMusic(first: string) {
  if (onSoundCloud(first)) return void soundcloudApi().catch(() => undefined);
  if (!linked) {
    linked = true;
    for (const href of ['https://www.youtube.com', 'https://i.ytimg.com', 'https://www.google.com']) {
      document.head.append(Object.assign(document.createElement('link'), { rel: 'preconnect', href }));
    }
  }
  void youtubeApi().catch(() => undefined);
}
