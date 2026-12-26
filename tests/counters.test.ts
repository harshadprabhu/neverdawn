// the visit counters: only neverdawn.live counts as live, and one browser is one person however often it reloads
let bad = 0;
const check = (what: string, ok: boolean, note = '') => { console.log(`counters: ${what} ${ok ? 'PASS' : 'FAIL'} ${note}`); if (!ok) bad++; };

const kept = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const asked: string[] = [];
const tab = () => Object.assign(globalThis, { sessionStorage: kept(), window: { setInterval: () => 0 }, document: { visibilityState: 'visible', addEventListener() {} } });
Object.assign(globalThis, {
  localStorage: kept(), location: { hostname: 'neverdawn.live' },
  fetch: async (u: string) => { asked.push(u.replace(/^https:\/\/[^/]+\//, '').replace(/\d{6,}/, 'N')); return { ok: true, status: 200, json: async () => ({ value: 7 }) }; },
});
const soon = () => new Promise((r) => setTimeout(r, 5));
const took = () => asked.splice(0).sort().join(', ');

tab();
const one = await import('../src/ui/counters');
check('neverdawn.live counts as live', ['neverdawn.live', 'www.neverdawn.live'].every((h) => one.countsIn(h) === 'neverdawn-live'));
check('previews and the dev server do not', ['claude-tender-babbage-uuv01v.neverdawn.pages.dev', 'neverdawn.pages.dev', 'localhost', '', 'neverdawn.live.example.com'].every((h) => one.countsIn(h) === 'neverdawn-dev'));
let shown: { visits: number | null; online: number | null } | null = null;
one.onCounts((c) => (shown = c));
check('no number before the real one is there', shown!.visits === null && shown!.online === null);
one.startCounters(); await soon();
check('a visit counts once', took() === 'get/neverdawn-live/online-N, hit/neverdawn-live/online-N, hit/neverdawn-live/visits');
check('and shows the number that came back', shown!.visits === 7 && shown!.online === 7);
// the same page opened again in this browser within the minute
const again = '../src/ui/counters.ts?again';
tab();
const two = await import(again) as typeof one;
const minute = Math.floor(Date.now() / 60000);
if (localStorage.getItem('neverdawn-pinged') === String(minute)) {
  two.startCounters(); await soon();
  check('a second tab is not a second person here', !took().includes('hit/neverdawn-live/online'));
} else console.log('counters: the minute turned during the test, nothing to compare PASS');
if (bad) process.exit(1);
