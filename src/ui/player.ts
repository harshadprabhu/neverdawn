/**
 * What plays the music, behind the show's own controls: SoundCloud's embedded player (soundcloudPlayer.ts),
 * or YouTube's here, with an act's official videos. YouTube asks that its player stays visible, at least
 * 200 px each way with nothing over it, and may put an advert first: the show waits for the song itself.
 * One YouTube player is kept from the homepage on, so a song starts inside the very tap that asks for it,
 * while the stage is still loading, and the first tap's permission to make sound lasts from song to song.
 */
import STARTS from '../config/starts.json';
import { SPARE, onSoundCloud } from '../config/spotify';
import { soundcloudApi } from './soundcloudPlayer';

export interface PlayerEvents {
  /** the song itself is moving: position and length, seconds (about four times a second) */
  onTime(at: number, length: number): void;
  /** (waiting: it has only run out of data for a moment) */
  onPlaying(on: boolean, waiting?: boolean): void;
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
  /** who hears what happens, for a player that was there before the show */
  listen?(on: PlayerEvents): void;
  destroy(): void;
}

// ---- YouTube -------------------------------------------------------------------------------------
interface YT {
  loadVideoById(o: { videoId: string; startSeconds?: number; suggestedQuality?: string }): void;
  cueVideoById(o: { videoId: string; startSeconds?: number }): void;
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

const UNSTARTED = -1, ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5;
/** a music video that opens with a scene: where the song itself begins, seconds */
const startOf = (id: string) => (STARTS as Record<string, number>)[id] ?? 0;
/** which of these songs an upload belongs to (its own, or one of its spares); -1 when none */
const songOf = (upload: string, songs: string[]) =>
  songs.findIndex((s) => { for (let k: string | undefined = s; k; k = SPARE.get(k)) if (k === upload) return true; return false; });
const QUIET: PlayerEvents = { onTime() {}, onPlaying() {}, onEnded() {}, onBlocked() {}, onNeedsTap() {}, onDead() {} };

export class YouTubePlayer implements MusicPlayer {
  private yt: YT | null = null;
  /** the video it's on, and whether it should be sounding (or only stand ready) */
  private want = '';
  private go = false;
  private poll = 0;
  private last = -1;
  private moving = false;
  private retried = '';
  /** the act's songs, in order: before the show is there, the next one plays if YouTube refuses this one */
  private line: string[] = [];
  /** looks in a row at a song that was asked for but hasn't begun */
  private idle = 0;
  /** uploads refused a moment ago, and when */
  private refused = new Map<string, number>();
  private on = QUIET;
  /** what went wrong before the show was there to hear about it */
  private trouble: 'onNeedsTap' | 'onBlocked' | 'onDead' | null = null;
  /** the show has just taken over a song that was started on the homepage */
  private handed = false;

  constructor(host: HTMLElement) {
    const spot = document.createElement('div');
    host.replaceChildren(spot);
    youtubeApi().then(({ Player }) => {
      const first = this.want, going = this.go;
      const yt = new Player(spot, {
        width: '100%', height: '100%', videoId: first,
        playerVars: { autoplay: going ? 1 : 0, start: Math.round(startOf(first)), playsinline: 1, controls: 0, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
        events: {
          onReady: () => {
            this.yt = yt;
            if (this.want !== first) this.start();
            else if (this.go) yt.playVideo();
          },
          onStateChange: (e: { data: number }) => {
            if (!this.go) return;
            if (e.data === ENDED && this.moving) { this.stopMoving(); this.on.onEnded(); }
            // (waiting for data is a pause too: nothing on stage may run ahead of the song)
            else if (e.data === PAUSED || e.data === BUFFERING) this.stopMoving(e.data === BUFFERING);
          },
          onAutoplayBlocked: () => { if (this.go) this.fail('onNeedsTap'); },
          onError: () => {
            this.stopMoving();
            this.refused.set(this.want, Date.now());
            // the song's next upload, at once (also while it only stands by, so that Enter has one that plays)
            if (!this.go) { const next = this.pick(this.want); if (next !== this.want) this.cue(next); return; }
            // YouTube now and then refuses a video once and plays it the next time: ask twice before giving up on the last
            if (!SPARE.has(this.want) && this.retried !== this.want) {
              const id = (this.retried = this.want);
              window.setTimeout(() => { if (this.go && this.yt && this.want === id) this.start(); }, 500);
            } else this.fail('onBlocked');
          },
        },
      });
    }).catch(() => { forget(this); this.fail('onDead'); });
  }
  private fail(what: NonNullable<YouTubePlayer['trouble']>) {
    this.trouble = what;
    this.on[what]();
    // nobody there yet: the song's other upload at once, then the act's next songs
    if (what !== 'onBlocked' || this.on !== QUIET) return;
    const next = SPARE.get(this.want) ?? this.line[songOf(this.want, this.line) + 1];
    if (next) this.load(this.pick(next));
  }
  private start() {
    const o = { videoId: this.want, startSeconds: startOf(this.want) };
    if (this.go) this.yt!.loadVideoById({ ...o, suggestedQuality: 'small' });
    else this.yt!.cueVideoById(o);
  }
  /** during an advert the song's own clock stands still, so the show only starts once it moves */
  private look() {
    const t = this.yt?.getCurrentTime?.() ?? 0;
    // asked to play and still standing there: ask again now and then (it's no trouble to an advert)
    const state = this.yt?.getPlayerState?.();
    this.idle = !this.trouble && (state === UNSTARTED || state === CUED) ? this.idle + 1 : 0;
    if (this.idle && this.idle % 10 === 0) this.yt!.playVideo();
    if (this.yt?.getPlayerState?.() === PLAYING && t > 0.05 && t !== this.last) {
      this.trouble = null;
      this.refused.delete(this.want); // (it was refused once, and plays now: the show mustn't ask for another)
      if (!this.moving) { this.moving = true; this.on.onPlaying(true); }
      this.on.onTime(t, this.yt.getDuration() || 0);
    }
    this.last = t;
  }
  private stopMoving(waiting = false) {
    if (!this.moving) return;
    this.moving = false;
    this.on.onPlaying(false, waiting);
  }
  /** which of a song's uploads to play: the first one that wasn't refused in the last few minutes */
  pick(id: string): string {
    if (this.go && this.on === QUIET && songOf(this.want, [id]) >= 0) return this.want; // (on already when the show opens: it goes on)
    for (let k: string | undefined = id; k; k = SPARE.get(k)) if (Date.now() - (this.refused.get(k) ?? -Infinity) > 300000) return k;
    return id;
  }
  /** start an act's set inside the visitor's tap; if one of its songs is on already, it plays on */
  startSet(songs: string[]) {
    if (this.go && songOf(this.want, songs) >= 0) return;
    this.line = songs.slice(0, 6);
    this.load(this.pick(songs[0]));
  }
  /** the video that's sounding, or about to */
  get playing() { return this.go ? this.want : ''; }
  /** stand ready with a song, silent, so a tap on Enter starts it at once */
  cue(id: string) {
    if (this.go || this.want === id) return;
    this.want = id;
    if (this.yt) this.start();
  }
  /** from now on the show hears what happens; a song that's already on plays on */
  listen(on: PlayerEvents) {
    this.on = on;
    this.moving = false;
    this.last = -1;
    this.handed = this.go;
  }
  load(id: string) {
    const handed = this.handed && this.want === id;
    this.handed = false;
    if (handed) { if (this.trouble) this.on[this.trouble](); return; }
    const ready = this.want === id && !this.go;
    this.want = id;
    this.go = true;
    this.retried = '';
    this.trouble = null;
    this.idle = 0;
    this.moving = false;
    this.last = -1;
    this.poll ||= window.setInterval(() => this.look(), 250);
    if (!this.yt) return; // it starts as soon as the player is there
    if (ready) this.yt.playVideo();
    else this.start();
  }
  play() { this.yt?.playVideo(); }
  pause() { this.yt?.pauseVideo(); }
  seek(s: number) { this.yt?.seekTo(s, true); }
  /** silence, and nobody to tell; the player itself stays for the next show */
  destroy() {
    this.on = QUIET;
    this.go = this.moving = this.handed = false;
    this.want = '';
    this.line = [];
    this.trouble = null;
    window.clearInterval(this.poll);
    this.poll = 0;
    this.yt?.stopVideo();
  }
}

/** the page's one YouTube player. It sits outside the homepage and the show (moving it from one to the other would start it afresh) */
let kept: YouTubePlayer | null = null;
const forget = (p: YouTubePlayer) => { if (kept === p) kept = null; };
export function youtubePlayer(): YouTubePlayer {
  if (kept) return kept;
  document.querySelector('.yt-host')?.remove();
  return (kept = new YouTubePlayer(document.body.appendChild(Object.assign(document.createElement('div'), { className: 'yt-host' }))));
}

// ---- before the show opens -----------------------------------------------------------------------
/** Have an act's song standing by, so it starts the moment it's asked for. */
export function warmMusic(song: string) {
  if (onSoundCloud(song)) return void soundcloudApi().catch(() => undefined);
  const p = youtubePlayer();
  p.cue(p.pick(song));
}
/** Start an act's music now, inside the visitor's tap: the show joins in once it's there. */
export function startMusic(songs: string[]) {
  if (onSoundCloud(songs[0])) return void soundcloudApi().catch(() => undefined);
  youtubePlayer().startSet(songs.filter((s) => !onSoundCloud(s)));
}
/** Which of an act's songs is on already (the show opens with that one). */
export const songOn = (songs: string[]) => Math.max(0, kept?.playing ? songOf(kept.playing, songs) : 0);
/** No show after all. */
export const stopMusic = () => kept?.destroy();
