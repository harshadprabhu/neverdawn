/**
 * What plays the music, behind the show's own controls: SoundCloud's embedded player (soundcloudPlayer.ts),
 * or YouTube's (youtubePlayer.ts), with an act's official videos. YouTube asks that its player stays visible, at least
 * 200 px each way with nothing over it, and may put an advert first: the show waits for the song itself.
 * One player is kept from song to song, so the first tap's permission to make sound lasts.
 */
import { onSoundCloud } from '../config/spotify';
import { soundcloudApi } from './soundcloudPlayer';
import { youtubeApi } from './youtubePlayer';

export { YouTubePlayer } from './youtubePlayer';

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
  /** `from`: seconds into the song to start at */
  load(id: string, from?: number): void;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  /** the next or previous track of the playlist that's on; false when there is none */
  skip?(by: 1 | -1): boolean;
  destroy(): void;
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
