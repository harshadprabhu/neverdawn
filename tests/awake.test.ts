// the display stays on while music plays, and only then
import { keepAwake } from '../src/ui/awake.ts';
let bad = 0;
const check = (what: string, ok: boolean) => { console.log(`awake: ${what} ${ok ? 'PASS' : 'FAIL'}`); if (!ok) bad++; };
const soon = () => new Promise((r) => setTimeout(r, 5));

let held = 0, asked = 0, refuse = false;
const onRelease = new Set<() => void>();
const nav = { wakeLock: { request: async () => {
  asked++;
  if (refuse) throw new Error('low battery');
  held++;
  const off = new Set<() => void>();
  const h = { released: false, async release() { if (h.released) return; h.released = true; held--; onRelease.delete(h.release); off.forEach((f) => f()); }, addEventListener: (_: string, f: () => void) => void off.add(f) };
  onRelease.add(h.release);
  return h;
} } } as unknown as Navigator;
const seen = new Set<() => void>();
const doc = { visibilityState: 'visible', addEventListener: (_: string, f: () => void) => void seen.add(f), removeEventListener: (_: string, f: () => void) => void seen.delete(f) } as unknown as Document & { visibilityState: string };
const page = async (state: string) => { (doc as { visibilityState: string }).visibilityState = state; if (state === 'hidden') onRelease.forEach((f) => f()); seen.forEach((f) => f()); await soon(); };

const a = keepAwake(nav, doc);
await soon();
check('nothing is held before the music', held === 0 && asked === 0);
a.set(true); a.set(true); await soon();
check('held once while it plays', held === 1 && asked === 1);
await page('hidden');
check('the browser takes it when the page is hidden', held === 0);
await page('visible');
check('and it is asked for again on the way back', held === 1);
a.set(false); await soon();
check('let go on pause', held === 0);
a.set(true); a.set(false); await soon();
check('a quick play and pause leaves nothing held', held === 0);
refuse = true; const n = asked; a.set(true); await soon();
check('a refusal is taken, not repeated', held === 0 && asked === n + 1);
refuse = false; await page('visible');
check('until the page is looked at again', held === 1);
a.stop(); await soon();
check('gone with the show', held === 0 && seen.size === 0);
const none = keepAwake({} as Navigator, doc);
none.set(true); await soon(); none.stop();
check('a browser without it is no problem', true);
if (bad) process.exit(1);
