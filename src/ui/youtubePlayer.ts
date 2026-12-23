/** YouTube's embedded player as the show's music, here and on a TV (src/tv). */
import type { MusicPlayer, PlayerEvents } from './player';

interface YT {
  loadVideoById(o: { videoId: string; startSeconds?: number; suggestedQuality?: string }): void;
  playVideo(): void; pauseVideo(): void; stopVideo(): void;
  seekTo(s: number, ahead: boolean): void;
  getCurrentTime(): number; getDuration(): number; getPlayerState(): number;
  destroy(): void;
}
type YTApi = { Player: new (el: HTMLElement, o: object) => YT };
const win = window as unknown as { YT?: Partial<YTApi>; onYouTubeIframeAPIReady?: () => void };
let api: Promise<YTApi> | null = null;
export function youtubeApi(): Promise<YTApi> {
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
            if (this.want !== this.first || this.from) this.start();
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
  private from = 0;
  /** paused, perhaps before the player was there to hear it */
  private held = false;
  private retried = '';
  private start() {
    this.yt!.loadVideoById({ videoId: this.want, startSeconds: this.from, suggestedQuality: 'small' });
  }
  /** during an advert the song's own clock stands still, so the show only starts once it moves */
  private look() {
    const t = this.yt?.getCurrentTime?.() ?? 0;
    if (this.held && this.yt?.getPlayerState?.() === PLAYING) this.yt.pauseVideo();
    else if (this.yt?.getPlayerState?.() === PLAYING && t > 0.05 && t !== this.last) {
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
  load(id: string, from = 0) {
    this.want = id;
    this.from = from;
    this.held = false;
    this.retried = '';
    this.moving = false;
    this.last = -1;
    if (this.yt) this.start();
  }
  play() { this.held = false; this.yt?.playVideo(); }
  pause() { this.held = true; this.yt?.pauseVideo(); }
  seek(s: number) { this.yt?.seekTo(s, true); }
  destroy() {
    this.gone = true;
    window.clearInterval(this.poll);
    this.yt?.destroy();
    this.yt = null;
  }
}
