/**
 * The show on a TV, which runs a copy of it: same act, song, moment and view as this page.
 * On a computer the browser lists the TVs itself, plays the copy and sends its picture and sound over.
 * On an Android phone Google's Cast button does it: the TV opens the show's page (/?tv) and plays it there.
 */
import { CAST_APP, CAST_CHANNEL } from '../config/cast';

export interface Show { act: number; song: number; cam: string; playing: boolean; at: number | null }
export type CastResult = 'on' | 'closed' | 'unsupported';
/** a TV that's on: tell it what plays, or stop it */
interface Tv { tell(s: Show): void; stop(): void }

let live: Tv | null = null, asking = false;

// ---- from this page --------------------------------------------------------------------------------
interface Connection extends EventTarget { state: string; send(m: string): void; terminate(): void }
type Request = new (urls: string[]) => { start(): Promise<Connection> };
/** the browser's own list; null where it has none */
async function browserTv(act: number, ended: () => void): Promise<Tv | null> {
  const PR = (window as unknown as { PresentationRequest?: Request }).PresentationRequest;
  if (!PR) return null;
  const url = new URL(import.meta.env.BASE_URL, location.href);
  url.hash = `tv=${act}`;
  const c = await new PR([url.href]).start();
  c.addEventListener('close', ended);
  c.addEventListener('terminate', ended);
  return { tell: (s) => { if (c.state === 'connected') c.send(JSON.stringify(s)); }, stop: () => c.terminate() };
}

interface CastContext {
  setOptions(o: object): void;
  requestSession(): Promise<unknown>;
  getCurrentSession(): { sendMessage(channel: string, data: unknown): Promise<unknown> } | null;
  endCurrentSession(stop: boolean): void;
  addEventListener(type: string, f: (e: { sessionState: string }) => void): void;
}
const w = window as unknown as {
  cast?: { framework: { CastContext: { getInstance(): CastContext }; CastReceiverContext: { getInstance(): Receiver } } };
  __onGCastApiAvailable?: (ok: boolean) => void;
};
const script = (src: string) => new Promise<void>((res, rej) => {
  document.head.append(Object.assign(document.createElement('script'), { src, onload: () => res(), onerror: rej }));
});
let google: CastContext | null = null, over = () => {};
/** Google's Cast button has to be ready before it's tapped */
export function readyCast() {
  if (!CAST_APP || google || !/Android/.test(navigator.userAgent)) return;
  w.__onGCastApiAvailable = (ok) => {
    if (!ok || !w.cast) return;
    google = w.cast.framework.CastContext.getInstance();
    google.setOptions({ receiverApplicationId: CAST_APP, autoJoinPolicy: 'page_scoped' });
    google.addEventListener('sessionstatechanged', (e) => { if (e.sessionState === 'SESSION_ENDED') over(); });
  };
  script('https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1').catch(() => undefined);
}
async function googleTv(g: CastContext, ended: () => void): Promise<Tv> {
  const problem = await g.requestSession();
  if (problem) throw problem;
  over = ended;
  return { tell: (s) => { void g.getCurrentSession()?.sendMessage(CAST_CHANNEL, s).catch(() => undefined); }, stop: () => g.endCurrentSession(true) };
}

/** Open the list of TVs. `now`: what's on here; `onEnd`: the TV stopped. */
export async function castShow(now: () => Show, onEnd: () => void): Promise<CastResult> {
  if (asking) return 'closed';
  asking = true;
  let timer = 0, tv: Tv | null = null;
  const ended = () => {
    window.clearInterval(timer);
    if (!tv || live !== tv) return;
    live = null;
    onEnd();
  };
  try {
    tv = await (google ? googleTv(google, ended) : browserTv(now().act, ended));
    if (!tv) return 'unsupported';
    const on = (live = tv);
    on.tell(now());
    timer = window.setInterval(() => on.tell(now()), 1000);
    return 'on';
  } catch (e) {
    // the visitor closed the list ('cancel' from Google's)
    return ['cancel', 'NotAllowedError', 'AbortError'].includes(typeof e === 'string' ? e : (e as DOMException).name) ? 'closed' : 'unsupported';
  } finally {
    asking = false;
  }
}
export const casting = () => !!live;
export const stopCasting = () => live?.stop();

// ---- on the TV -------------------------------------------------------------------------------------
interface Receiver {
  addCustomMessageListener(channel: string, f: (e: { data: unknown }) => void): void;
  start(o: object): void;
}
/** when this page is a TV's copy of the show (#tv=21, or /?tv on a Cast device): the act to open with, if known */
export function tvAct(at: { hash: string; search: string } = location): { act: number | null } | null {
  const m = /^#tv(?:=(\d+))?$/.exec(at.hash);
  if (m) return { act: m[1] === undefined ? null : +m[1] };
  return new URLSearchParams(at.search).has('tv') ? { act: null } : null;
}
export const onCastDevice = () => /\bCrKey\b/.test(navigator.userAgent);
let last: Show | null = null, hear: (s: Show) => void = () => {};
const heard = (s: Show) => { last = s; hear(s); };
/** A Cast device must hear from the page it opens within moments, so before the show loads. Resolves to what the phone plays. */
export async function joinCast(): Promise<Show | null> {
  if (!onCastDevice()) return null;
  await script('https://www.gstatic.com/cast/sdk/libs/caf_receiver/v3/cast_receiver_framework.js').catch(() => undefined);
  const r = w.cast?.framework.CastReceiverContext.getInstance();
  if (!r) return null;
  const first = new Promise<Show | null>((res) => {
    r.addCustomMessageListener(CAST_CHANNEL, (e) => { const s = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data) as Show; heard(s); res(s); });
    window.setTimeout(() => res(null), 5000);
  });
  r.start({ disableIdleTimeout: true }); // no video element of its own: don't close it as idle
  return first;
}
/** Hear what the page that sent the show is playing. */
export function followShow(on: (s: Show) => void) {
  hear = on;
  if (last) on(last);
  const receiver = (navigator as unknown as { presentation?: { receiver?: { connectionList: Promise<EventTarget & { connections: Connection[] }> } } }).presentation?.receiver;
  void receiver?.connectionList.then((list) => {
    const listen = (c: Connection) => c.addEventListener('message', (e) => heard(JSON.parse((e as MessageEvent<string>).data) as Show));
    list.connections.forEach(listen);
    list.addEventListener('connectionavailable', (e) => listen((e as Event & { connection: Connection }).connection));
  }).catch(() => undefined);
}
