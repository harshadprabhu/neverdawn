/**
 * The show on a TV. The browser opens its own list of Cast devices, loads a second copy of the show and sends
 * its picture and sound to the TV. The copy plays what this page plays: same act, song, moment and view.
 * Chrome on Android opens that list only for apps registered with Google Cast, so there start() refuses.
 */
export interface Show { act: number; song: number; cam: string; playing: boolean; at: number | null }

interface Connection extends EventTarget { state: string; send(m: string): void; terminate(): void }
interface Connections extends EventTarget { connections: Connection[] }
type Request = new (urls: string[]) => { start(): Promise<Connection> };

let live: Connection | null = null, asking = false;

export type CastResult = 'on' | 'closed' | 'unsupported';
/** Open the device list. `now`: what's on here; `onEnd`: the TV stopped. */
export async function castShow(now: () => Show, onEnd: () => void): Promise<CastResult> {
  const PR = (window as unknown as { PresentationRequest?: Request }).PresentationRequest;
  if (!PR) return 'unsupported';
  if (asking) return 'closed';
  asking = true;
  try {
    const url = new URL(import.meta.env.BASE_URL, location.href);
    url.hash = `tv=${now().act}`;
    const tv = await new PR([url.href]).start();
    live = tv;
    const tell = () => { if (tv.state === 'connected') tv.send(JSON.stringify(now())); };
    const timer = window.setInterval(tell, 1000);
    const end = () => {
      window.clearInterval(timer);
      if (live !== tv) return;
      live = null;
      onEnd();
    };
    tv.addEventListener('connect', tell);
    tv.addEventListener('close', end);
    tv.addEventListener('terminate', end);
    return 'on';
  } catch (e) {
    // NotAllowedError: the visitor closed the list
    return (e as DOMException).name === 'NotAllowedError' || (e as DOMException).name === 'AbortError' ? 'closed' : 'unsupported';
  } finally {
    asking = false;
  }
}
export const casting = () => !!live;
export const stopCasting = () => live?.terminate();

/** On the TV: hear what the page that sent the show is playing. */
export function followShow(on: (s: Show) => void) {
  const receiver = (navigator as unknown as { presentation?: { receiver?: { connectionList: Promise<Connections> } } }).presentation?.receiver;
  void receiver?.connectionList.then((list) => {
    const hear = (c: Connection) => c.addEventListener('message', (e) => on(JSON.parse((e as MessageEvent<string>).data) as Show));
    list.connections.forEach(hear);
    list.addEventListener('connectionavailable', (e) => hear((e as Event & { connection: Connection }).connection));
  }).catch(() => undefined);
}
/** the act a TV was asked to open with (#tv=21), or null when this isn't a TV's copy */
export const tvAct = (hash = location.hash) => { const m = /^#tv(?:=(\d+))?$/.exec(hash); return m ? { act: m[1] === undefined ? null : +m[1] } : null; };
