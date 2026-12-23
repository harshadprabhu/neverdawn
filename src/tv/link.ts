/**
 * What the TV's page (/tv) and the page that casts to it have in common. They find each other with PeerJS
 * (free, open source, no account) by the number the TV shows; after that the picture and the messages go
 * from one to the other directly (WebRTC), on the same Wi-Fi without leaving the house.
 */
import type { PeerOptions } from 'peerjs';

/** in front of the number, so it can't meet another site's */
export const ROOM = 'nd-screen-v1-';
export const DIGITS = 6;
export const PEER: PeerOptions = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.cloudflare.com:3478' },
      // PeerJS's own relay, for two networks that can't reach each other directly
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
    ],
  },
  ...(import.meta.env.DEV ? (globalThis as { __peer?: PeerOptions }).__peer : undefined), // a local server for tests
};

/** to the TV. `n` counts the songs sent, so that news about the one before is recognised */
export type ToTv =
  | { do: 'load'; n: number; id: string; from: number; act: string; title: string }
  | { do: 'play' | 'pause' | 'bye' }
  | { do: 'seek'; at: number }
  | { do: 'words'; now: string; next: string; sung: number }
  | { do: 'away'; on: boolean };
/** from the TV: what its player does */
export type FromTv =
  | { on: 'ready' | 'busy' | 'bye' }
  | { on: 'time'; n: number; at: number; length: number }
  | { on: 'playing'; n: number; yes: boolean }
  | { on: 'ended' | 'blocked' | 'tap' | 'dead'; n: number };

/** H.264 first: phones encode it and TVs decode it in hardware */
export function h264First(sdp: string): string {
  const ids = [...sdp.matchAll(/^a=rtpmap:(\d+) H264\/90000/gm)].map((m) => m[1]);
  if (!ids.length) return sdp;
  return sdp.replace(/^(m=video \S+ \S+) (.+?)(\r?)$/m, (_, head: string, all: string, end: string) => {
    const rest = all.split(' ');
    return `${head} ${[...ids.filter((i) => rest.includes(i)), ...rest.filter((i) => !ids.includes(i))].join(' ')}${end}`;
  });
}
