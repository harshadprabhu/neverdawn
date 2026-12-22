/**
 * SoundCloud's official embedded player, driven through its Widget API
 * (https://developers.soundcloud.com/docs/api/html5-widget).
 *
 * The widget stays in view with its own controls, logo, artwork and links, and it alone fetches and
 * plays the sound: the show gets only the events and track details the API reports. Pressing play,
 * pause or another track inside the widget moves the show just as our own buttons do.
 */
import type { MusicPlayer, PlayerEvents } from './player';
import { soundcloudLink } from '../config/soundcloud';

interface Sound { id: number; title?: string; permalink_url?: string; policy?: string; duration?: number; full_duration?: number; user?: { username?: string } }
interface Heard { soundId: number; currentPosition: number; relativePosition: number }
interface Widget {
  bind(event: string, f: (e: Heard) => void): void;
  load(url: string, o: Record<string, unknown>): void;
  play(): void; pause(): void; seekTo(ms: number): void; skip(i: number): void;
  isPaused(f: (p: boolean) => void): void;
  getSounds(f: (s: Sound[]) => void): void;
  getCurrentSound(f: (s: Sound | null) => void): void;
  getCurrentSoundIndex(f: (i: number) => void): void;
}
type SCApi = { Widget: ((f: HTMLIFrameElement) => Widget) & { Events: Record<string, string> } };
const win = window as unknown as { SC?: SCApi };

let api: Promise<SCApi> | null = null;
export function soundcloudApi(): Promise<SCApi> {
  return (api ??= new Promise<SCApi>((res, rej) => {
    if (win.SC?.Widget) return res(win.SC);
    const el = document.createElement('script');
    const fail = () => { api = null; el.remove(); rej(new Error('SoundCloud could not load')); };
    el.src = 'https://w.soundcloud.com/player/api.js';
    el.async = true;
    el.onload = () => (win.SC?.Widget ? res(win.SC) : fail());
    el.onerror = fail;
    document.head.append(el);
  }));
}

/** SoundCloud's own one-line player, which it draws in a frame 20 px high: play, artist and song, logo. Light text, for our dark stage. */
const LOOK = { auto_play: true, inverse: true };
const embedUrl = (link: string) => `https://w.soundcloud.com/player/?${new URLSearchParams({ url: link, ...Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, String(v)])) })}`;

export class SoundCloudPlayer implements MusicPlayer {
  private widget: Widget | null = null;
  private api: SCApi | null = null;
  private link = '';
  /** counts the loads: what an earlier one still reports is ignored */
  private turn = 0;
  /** this link has loaded and may report */
  private open = false;
  private wanted = true;
  private playing = false;
  private moving = false;
  private sound = 0;
  /** the track whose details have been passed on, and when they were last asked for */
  private named = 0;
  private asked = -Infinity;
  private index = 0;
  private count = 1;
  private length = 0;
  private told = -Infinity;
  private timer = 0;
  private gone = false;

  constructor(private readonly host: HTMLElement, private readonly on: PlayerEvents) {
    soundcloudApi().then((sc) => {
      if (this.gone) return;
      this.api = sc;
      if (this.link) this.start();
    }).catch(() => { if (!this.gone) this.on.onDead(); });
  }

  load(link: string) {
    this.link = link;
    this.stop();
    this.open = false;
    this.wanted = true;
    this.sound = this.named = this.index = this.length = 0;
    this.count = 1;
    if (this.api) this.start();
  }
  private start() {
    const turn = ++this.turn;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => { if (turn === this.turn && !this.open) this.on.onDead(); }, 15000);
    if (this.widget) return this.widget.load(this.link, { ...LOOK, callback: () => this.ready(turn) });
    const f = document.createElement('iframe');
    f.title = 'SoundCloud player';
    f.allow = 'autoplay; encrypted-media';
    f.height = '20';
    f.style.height = '20px';
    f.src = embedUrl(this.link);
    this.host.replaceChildren(f);
    const { Widget } = this.api!, E = Widget.Events, w = (this.widget = Widget(f));
    const hear = (event: string, act: (e: Heard) => void) => w.bind(event, (e) => { if (this.open && !this.gone) act(e); });
    // a link picked while the first was still loading takes its place here
    w.bind(E.READY, () => { if (turn === this.turn) this.ready(turn); });
    w.bind(E.ERROR, () => { if (!this.gone) { this.stop(); window.clearTimeout(this.timer); this.on.onBlocked(); } });
    hear(E.PLAY, (e) => { this.playing = true; this.track(e.soundId); });
    hear(E.PLAY_PROGRESS, (e) => this.progress(e));
    hear(E.PAUSE, () => this.stop());
    hear(E.SEEK, (e) => this.at(e));
    // inside a playlist the widget goes on by itself
    hear(E.FINISH, () => { this.stop(); if (this.index >= this.count - 1) this.on.onEnded(); });
  }
  private ready(turn: number) {
    if (this.gone || turn !== this.turn || this.open) return;
    this.open = true;
    window.clearTimeout(this.timer);
    this.widget!.getSounds((s) => {
      if (turn !== this.turn || this.gone) return;
      this.count = Math.max(1, s.length);
      // BLOCK: the label doesn't offer it in the visitor's country, so SoundCloud won't play it
      const can = s.findIndex((x) => x.policy !== 'BLOCK');
      if (can < 0) return this.on.onBlocked();
      if (can > 0) this.widget!.skip(can);
    });
    if (this.wanted) this.widget!.play();
    this.timer = window.setTimeout(() => {
      if (this.moving || !this.wanted) return;
      this.widget?.isPaused((p) => { if (p && !this.moving && turn === this.turn && !this.gone) this.on.onNeedsTap(); });
    }, 3000);
  }
  /** another track came on: from our buttons, from the playlist, or picked inside the widget */
  private track(id: number) {
    if (id !== this.sound) { this.sound = id; this.length = 0; this.asked = -Infinity; }
    // on a busy phone the answer can come late, still about the track before: ask again until it's this one
    if (this.named === id || performance.now() - this.asked < 1000) return;
    this.asked = performance.now();
    this.widget!.getCurrentSoundIndex((i) => { if (id === this.sound) this.index = i; });
    this.widget!.getCurrentSound((s) => {
      if (this.gone || !s || s.id !== this.sound || this.named === s.id) return;
      this.named = s.id;
      this.on.onTrack?.({ id: s.id, title: s.title ?? '', artist: s.user?.username ?? 'SoundCloud', link: soundcloudLink(s.permalink_url ?? null) ?? this.link, preview: !!s.full_duration && !!s.duration && s.full_duration - s.duration > 2000 });
    });
  }
  /** the show moves only once the sound does, not while it's still loading */
  private progress(e: Heard) {
    if (!this.playing || e.currentPosition <= 0) return;
    this.track(e.soundId);
    if (!this.moving) { this.moving = true; this.told = -Infinity; this.on.onPlaying(true); }
    // the widget reports on every frame; four times a second is plenty
    if (performance.now() - this.told > 240) this.at(e);
  }
  private at(e: Heard) {
    this.told = performance.now();
    if (e.relativePosition > 0) this.length = e.currentPosition / e.relativePosition / 1000;
    this.on.onTime(e.currentPosition / 1000, this.length);
  }
  private stop() {
    this.playing = false;
    if (!this.moving) return;
    this.moving = false;
    this.on.onPlaying(false);
  }

  play() { this.wanted = true; if (this.open) this.widget?.play(); }
  pause() { this.wanted = false; if (this.open) this.widget?.pause(); }
  seek(s: number) { if (this.open) this.widget?.seekTo(s * 1000); }
  skip(by: 1 | -1) {
    const to = this.index + by;
    if (!this.open || to < 0 || to >= this.count) return false;
    this.wanted = true;
    this.widget!.skip(to);
    return true;
  }
  destroy() {
    this.gone = true;
    window.clearTimeout(this.timer);
    this.widget = null;
    this.host.replaceChildren();
  }
}
