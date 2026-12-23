/**
 * The show on a TV. The TV has neverdawn.live/tv open, which shows a number; typed here, this page sends the
 * TV its picture, and the TV plays the music itself. The show here then goes by the TV's music.
 */
import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { DIGITS, PEER, ROOM, h264First, type FromTv, type ToTv } from '../tv/link';
import type { MusicPlayer, PlayerEvents } from './player';

/** the picture reaches the TV's screen this much after it's drawn here, seconds: draw that much ahead */
const TRIP = 0.1;
const KEY = 'neverdawn.tv';
export const lastTv = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };

export class Tv {
  /** the TV's player, for the show to play its songs on */
  readonly player: (events: PlayerEvents, name: () => [act: string, title: string]) => MusicPlayer;
  private over = false;
  private hear: (m: FromTv) => void = () => {};
  private awake: { release(): Promise<void> } | null = null;
  private constructor(private readonly peer: Peer, private readonly line: DataConnection, private readonly ended: () => void) {
    line.on('data', (m) => { const news = m as FromTv; if (news.on === 'bye') this.close(); else this.hear(news); });
    line.on('close', () => this.close());
    document.addEventListener('visibilitychange', this.seen);
    window.addEventListener('pagehide', this.leave);
    this.seen();
    this.player = (events, name) => {
      let n = 0;
      this.hear = (m) => {
        if (!('n' in m) || m.n !== n) return; // about the song before
        if (m.on === 'time') events.onTime(m.at + TRIP, m.length);
        else if (m.on === 'playing') events.onPlaying(m.yes);
        else if (m.on === 'ended') events.onEnded();
        else if (m.on === 'blocked') events.onBlocked();
        else if (m.on === 'tap') events.onNeedsTap();
        else events.onDead();
      };
      return {
        load: (id, from = 0) => { const [act, title] = name(); this.tell({ do: 'load', n: ++n, id, from, act, title }); },
        play: () => this.tell({ do: 'play' }),
        pause: () => this.tell({ do: 'pause' }),
        seek: (at) => this.tell({ do: 'seek', at }),
        destroy: () => { this.hear = () => {}; if (!this.over) this.tell({ do: 'pause' }); },
      };
    };
  }

  /** `why` it didn't work is a sentence for the visitor */
  static async open(code: string, picture: () => MediaStream, ended: () => void): Promise<Tv> {
    const { Peer } = await import('peerjs').catch(() => { throw new Error('No connection. Check your internet and try again.'); });
    const peer = new Peer(PEER);
    return new Promise<Tv>((done, fail) => {
      const no = (why: string) => { window.clearTimeout(timer); peer.destroy(); fail(new Error(why)); };
      const timer = window.setTimeout(() => no("Couldn't reach the TV. Put this device and the TV on the same Wi-Fi, then try again."), 15000);
      peer.on('error', (e) => no(e.type === 'peer-unavailable' ? 'No TV is showing that number. Check the number on the TV and try again.' : 'No connection. Check your internet and try again.'));
      peer.on('open', () => {
        const line = peer.connect(ROOM + code, { reliable: true, serialization: 'json' });
        line.on('data', function first(m) {
          line.off('data', first);
          if ((m as FromTv).on !== 'ready') return no('That TV is already showing a show.');
          window.clearTimeout(timer);
          peer.removeAllListeners('error');
          peer.on('error', () => undefined); // the two are connected: the meeting point is no longer needed
          const call = peer.call(ROOM + code, picture(), { sdpTransform: h264First });
          const sender = call.peerConnection.getSenders().find((s) => s.track?.kind === 'video');
          const p = sender?.getParameters();
          if (p?.encodings?.length) { p.encodings[0].maxBitrate = 8e6; sender!.setParameters(p).catch(() => undefined); }
          try { localStorage.setItem(KEY, code); } catch { /* storage unavailable */ }
          done(new Tv(peer, line, ended));
        });
      });
    });
  }

  private tell(m: ToTv) { if (this.line.open) void this.line.send(m); }
  /** the words of the song, while Sing along is on */
  words(now: string, next: string, sung: number) { this.tell({ do: 'words', now, next, sung }); }
  /** the picture is drawn here, so this screen has to stay on and in front */
  private seen = () => {
    const here = document.visibilityState === 'visible';
    this.tell({ do: 'away', on: !here });
    if (here) (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').then((l) => { if (this.over) void l.release(); else this.awake = l; }).catch(() => undefined);
  };
  private leave = () => this.tell({ do: 'bye' });

  /** stop showing it on the TV */
  close() {
    if (this.over) return;
    this.over = true;
    this.leave();
    document.removeEventListener('visibilitychange', this.seen);
    window.removeEventListener('pagehide', this.leave);
    void this.awake?.release().catch(() => undefined);
    // give the goodbye a moment to leave
    window.setTimeout(() => this.peer.destroy(), 300);
    this.ended();
  }
}
export { DIGITS };
