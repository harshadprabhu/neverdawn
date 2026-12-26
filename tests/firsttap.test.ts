// before the page's code has arrived: the first name tapped is the act that plays, whatever is tapped after it
import { readFileSync } from 'node:fs';
import { homeMarkup } from '../src/ui/homeMarkup.ts';
import { SPOTIFY_ARTISTS } from '../src/config/spotify.ts';
let bad = 0;
const check = (what: string, ok: boolean) => { console.log(`firsttap: ${what} ${ok ? 'PASS' : 'FAIL'}`); if (!ok) bad++; };

const html = readFileSync('index.html', 'utf8');
const code = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('ndEarly'))!;
const el = (data: Record<string, string>, attrs: Record<string, string> = {}) => {
  const classes = new Set<string>();
  const e: any = { dataset: data, hidden: false, attrs, classList: { add: (c: string) => classes.add(c), has: (c: string) => classes.has(c) }, setAttribute: (k: string, v: unknown) => (attrs[k] = String(v)), closest: (q: string) => (q === '.home' ? home : q.split(',').some((s) => Object.keys(data).some((k) => s.startsWith(`[data-${k}`))) ? e : null) };
  return e;
};
const home = el({});
const load = (stored: string | null) => {
  const names = SPOTIFY_ARTISTS.map((_, i) => el({ dj: String(i) })), enter = el({ enter: '' }), bills = ['dj', 'rock', 'rap'].map((b) => el({ bill: b })), kinds = ['dj', 'rock', 'rap'].map((k) => el({ kind: k }));
  let tap: (e: any) => void = () => undefined;
  const w: any = {};
  const d = { querySelectorAll: (q: string) => (q.includes('bill') ? bills : kinds), querySelector: (q: string) => bills.find((b) => q.includes(`"${b.dataset.bill}"`)) ?? null };
  const kept = new Map<string, string>(stored ? [['neverdawn.kind.v2', stored]] : []);
  new Function('document', 'window', 'addEventListener', 'localStorage', code)(d, w, (_: string, f: typeof tap) => (tap = f), { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  return { w, names, enter, bills, kinds, kept, press: (e: any) => { let stopped = false; tap({ target: e, preventDefault: () => (stopped = true) }); return stopped; } };
};
const at = (n: string) => SPOTIFY_ARTISTS.findIndex((a) => a.name === n);

let p = load(null);
check('a tap on Eminem is kept', p.press(p.names[at('Eminem')]) && p.w.ndEarly === String(at('Eminem')));
p.press(p.names[at('Nas')]); p.press(p.enter);
check('tapping Nas or Enter after it changes nothing', p.w.ndEarly === String(at('Eminem')));
check('and the name shows it was taken', p.names[at('Eminem')].classList.has('is-picked') && !p.names[at('Nas')].classList.has('is-picked'));
p = load(null);
p.press(p.kinds[2]);
check('Rap shows the rap list at once', p.bills.map((b) => b.hidden).join() === 'true,true,false' && p.kept.get('neverdawn.kind.v2') === 'rap' && !p.w.ndEarly);
p = load('rock'); p.w.ndKind();
check('the kind chosen last time is the one shown', p.bills.map((b) => b.hidden).join() === 'true,false,true');
p = load(null); p.w.ndReady = true;
check("once the code is there it's left to it", !p.press(p.names[0]) && !p.w.ndEarly);
check('it remembers the kind where the code looks for it', readFileSync('src/ui/category.ts', 'utf8').includes("'neverdawn.kind.v2'"));
const page = homeMarkup();
check('one list is on show from the first moment', (page.match(/data-bill="\w+"(?! hidden)/g) ?? []).length === 1);
if (bad) process.exit(1);
