/** Every performer decides for themselves: no two leads spend a show the same way, nobody is stuck on one idea, and the loud parts are played out front. */
import fs from 'node:fs';
import { BANDS } from '../src/config/bands';
import { SPOTIFY_ARTISTS } from '../src/config/spotify';
import { Brain, DeckBrain, type Mate, type Senses } from '../src/engine/brain';
import { Mover, Take, type Act } from '../src/engine/mover';
import { deckRepertoire, repertoires, takeNames, withTakes } from '../src/engine/repertoire';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${detail}`}`);
  if (!ok) failed++;
};

// ---- three minutes of a song, all of the acts ----------------------------------------------------
const PLAN: [string, number][] = [['groove', 32], ['build', 8], ['drop', 32], ['groove', 32], ['drop', 32], ['breakdown', 16], ['drop', 32]];
const TOTAL = PLAN.reduce((a, x) => a + x[1], 0), BPM = 110, BEAT = 60 / BPM, DT = 1 / 30, ENERGY: Record<string, number> = { groove: 0.6, build: 0.7, drop: 0.95, breakdown: 0.35 };
type One = { id: string; lead: boolean; share: Record<string, number>; path: number; ideas: string[]; front: number; back: number; far: number; still: number };
const show = (name: string): One[] => {
  const spec = BANDS[name];
  const ms = spec.members.map((m) => ({ m, x: m.at[0], z: m.at[1], walking: false, brain: /vocals|mc|hype|guitar|bass/.test(m.role) ? new Brain(m, spec, m.role === 'vocals') : null, time: {} as Record<string, number>, path: 0, zs: { loud: [0, 0], rest: [0, 0] }, far: 0, still: 0, stillest: 0 }));
  const mates: Mate[] = ms.map((o) => ({ id: o.m.id, role: o.m.role, x: o.x, z: o.z, gx: o.x, gz: o.z, brain: o.brain, near: !/drums|keys|dj/.test(o.m.role) }));
  let was = '', since = 0;
  for (let t = 0; t < 180; t += DT) {
    const b = t / BEAT;
    let k = b % TOTAL, i = 0;
    while (k > PLAN[i][1]) k -= PLAN[i++][1];
    const state = PLAN[i][0], inLine = b % 8, now = state !== 'build' && inLine < 6, solo = i === 3 && k > 16;
    if (state !== was) { was = state; since = b; }
    ms.forEach((o, j) => Object.assign(mates[j], { x: o.x, z: o.z, gx: o.brain?.plan.x ?? o.x, gz: o.brain?.plan.z ?? o.z }));
    ms.forEach((o, j) => {
      if (!o.brain) return;
      const sing = /vocals|mc|hype/.test(o.m.role);
      const s: Senses = {
        t, beat: b, bpm: BPM, playing: true, state, energy: ENERGY[state], build: state === 'build' ? k / 8 : 0, sinceDrop: b - since,
        line: sing ? { now: now && !solo, next: solo ? 6 : now ? 0 : (8 - inLine) * BEAT, since: now ? 0 : (inLine - 6) * BEAT, belt: state === 'drop' && inLine > 3 ? 0.8 : 0 } : null,
        x: o.x, z: o.z, walking: o.walking, leader: mates.find((x) => x.role === (solo ? 'guitar' : 'vocals')) ?? null, mates: mates.filter((_, n) => n !== j),
        can: { call: false, wedge: { x: 0.9, z: -11 }, mic: null, tricks: false, jam: false, circles: true },
      };
      o.brain.think(DT, s);
      const p = o.brain.plan, dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
      o.walking = d > 0.2;
      if (o.walking) { const v = Math.min(d, p.pace * DT); o.x += (dx / d) * v; o.z += (dz / d) * v; o.path += v; }
      o.time[p.idea] = (o.time[p.idea] ?? 0) + DT;
      const z = o.zs[state === 'drop' ? 'loud' : 'rest'];
      z[0] += o.z; z[1]++;
      o.far = Math.max(o.far, Math.abs(o.x));
    });
  }
  return ms.filter((o) => o.brain).map((o) => ({ id: o.m.id, lead: o.brain!.lead, share: Object.fromEntries(Object.entries(o.time).map(([k, v]) => [k, v / 180])), path: o.path, ideas: o.brain!.diary.map((d: { idea: string } | string) => (typeof d === 'string' ? d : d.idea)), front: o.zs.loud[0] / o.zs.loud[1], back: o.zs.rest[0] / o.zs.rest[1], far: o.far, still: 0 }));
};
const acts = Object.keys(BANDS), all = acts.flatMap((a) => show(a)), leads = all.filter((o) => o.lead);

const apart = (a: One, b: One) => {
  let d = 0;
  for (const k of new Set([...Object.keys(a.share), ...Object.keys(b.share)])) d += Math.abs((a.share[k] ?? 0) - (b.share[k] ?? 0));
  return d / 2 + Math.abs(Math.log((a.path + 8) / (b.path + 8))) / 4;
};
let twins = '', nearest = 9;
for (const [i, a] of leads.entries()) for (const b of leads.slice(i + 1)) { const d = apart(a, b); if (d < nearest) { nearest = d; twins = `${a.id} and ${b.id} ${d.toFixed(2)}`; } }
check(`no two of the ${leads.length} leads spend a song the same way (closest: ${twins})`, nearest > 0.06, twins);
const same = leads.filter((a) => leads.some((b) => b !== a && a.ideas.slice(0, 12).join() === b.ideas.slice(0, 12).join())).map((o) => o.id);
check('and none of them does the same things in the same order', !same.length, same.join(' '));
const dull = all.filter((o) => new Set(o.ideas).size < 3).map((o) => `${o.id} ${[...new Set(o.ideas)]}`);
check('everyone has at least three things on their mind in a song', !dull.length, dull.join('; '));
const again = JSON.stringify(show(acts[3])) === JSON.stringify(show(acts[3]));
check('the same song twice: the same show (nothing hangs on chance outside)', again);
const paths = leads.map((o) => o.path).sort((a, b) => a - b);
check(`some hardly leave their spot, some cover the whole stage (${paths[0].toFixed(0)} to ${paths[paths.length - 1].toFixed(0)} m)`, paths[0] < 30 && paths[paths.length - 1] > 150);
const out = all.filter((o) => o.far > 9.5).map((o) => o.id);
check('nobody walks off the stage', !out.length, out.join(' '));
const f = leads.reduce((a, o) => a + o.front, 0) / leads.length, r = leads.reduce((a, o) => a + o.back, 0) / leads.length;
check(`the loud parts are played further out front (${(f - r).toFixed(2)} m)`, f > r);

// ---- the DJs -------------------------------------------------------------------------------------
const djs = SPOTIFY_ARTISTS.filter((a) => a.look && !BANDS[a.name]).map((a) => {
  const b = new DeckBrain(a.look.accent, a.look.hype, a.look.scratch, a.look.way?.drop, !!a.look.way?.pads), share: Record<string, number> = {};
  let idle = 0, run = 0, longest = 0, was = '';
  for (let t = 0; t < 180; t += DT) {
    const beat = (t * 126) / 60;
    let k = beat % TOTAL, i = 0;
    while (k > PLAN[i][1]) k -= PLAN[i++][1];
    const p = b.think(DT, { t, beat, bpm: 126, playing: true, state: PLAN[i][0], energy: ENERGY[PLAN[i][0]], build: PLAN[i][0] === 'build' ? k / 8 : 0, sinceDrop: PLAN[i][0] === 'drop' ? k : 99 });
    const key = p.mode === 'decks' ? `decks ${[...p.moves].sort().join()}` : p.mode;
    share[key] = (share[key] ?? 0) + DT / 180;
    if (p.mode === 'idle') idle += DT;
    run = key === was ? run + DT : 0; was = key; longest = Math.max(longest, run);
  }
  return { id: a.name, share, idle, longest, path: 0, lead: true, ideas: [], front: 0, back: 0, far: 0, still: 0 };
});
let close = 9, who = '';
for (const [i, a] of djs.entries()) for (const b of djs.slice(i + 1)) { const d = apart(a, b); if (d < close) { close = d; who = `${a.id} and ${b.id}`; } }
check(`no two DJs work the decks the same way (closest: ${who} ${close.toFixed(2)})`, djs.length > 5 && close > 0.1, `${djs.length} ${who} ${close.toFixed(2)}`);
check('no DJ stands idle while the music plays, or does one thing for 20 seconds', djs.every((d) => d.idle < 0.5 && d.longest < 20), djs.map((d) => `${d.id} ${d.idle.toFixed(1)} ${d.longest.toFixed(1)}`).join('; '));

// ---- how they move: long recordings, gone through as they need them -------------------------------
const DIR = 'assets-src/models/takes/', have = new Set(fs.readdirSync(DIR).map((n) => n.replace('.json', '')));
const wanted = new Set([...Object.values(BANDS).flatMap((b) => takeNames(repertoires(b))), ...djs.flatMap((_, i) => takeNames([deckRepertoire(SPOTIFY_ARTISTS.filter((a) => a.look && !BANDS[a.name])[i].look.accent)]))]);
const missing = [...wanted].filter((n) => !have.has(n)), spare = [...have].filter((n) => !wanted.has(n));
check(`every recording they ask for is there (${wanted.size})`, !missing.length, missing.join(' '));
check('and none that nobody uses', !spare.length, spare.join(' '));
const heavy = Object.entries(BANDS).map(([a, b]) => [a, takeNames(repertoires(b)).reduce((n, x) => n + fs.statSync(`${DIR}${x}.json`).size, 0) / 1e6] as const).sort((a, b) => b[1] - a[1])[0];
check(`no act has more than 3 MB of them (${heavy[0]} ${heavy[1].toFixed(1)} MB)`, heavy[1] < 3);

const takes = new Map([...have].map((n) => [n, new Take(JSON.parse(fs.readFileSync(`${DIR}${n}.json`, 'utf8')))] as const));
const slow: string[] = [], lost: string[] = [], spin: string[] = [], jump: string[] = [], slide: string[] = [];
const leadNames = Object.values(BANDS).flatMap((b) => repertoires(b).map((n, i) => ({ id: b.members[i].id, role: b.members[i].role, n }))).filter((x) => x.role === 'vocals' || x.role === 'guitar');
for (const { id, n } of leadNames) {
  const rep = withTakes(n, takes);
  if (!rep) { lost.push(id); continue; }
  let s = 11;
  const m = new Mover(rep, 0.95, () => (s = (s * 16807) % 2147483647) / 2147483647);
  let turn = 0, leap = 0, planted = 0, gone = 0;
  for (const [k, [x, z]] of ([[3, -1], [-3, 0.5], [0, 0], [0.8, 1]] as const).entries()) {
    let t = 0, act: Act = 'go', wait = 0;
    while (t < 12 && wait < 2) {
      const left = Math.hypot(x - m.x, z - m.z), was = { x: m.x, z: m.z, yaw: m.yaw }, at = m.cur.at, take = m.cur.take;
      if (act === 'go' && left < 0.3 + 0.25 * Math.hypot(m.v.x, m.v.z)) act = (['stand', 'groove', 'loud'] as Act[])[k % 3];
      if (act !== 'go') wait += 1 / 60;
      m.update(1 / 60, { act, to: { x, z }, left, pace: 1.3, face: 0, strafe: false, exact: false, beat: t * 2, bpm: 120 });
      const dy = Math.atan2(Math.sin(m.yaw - was.yaw), Math.cos(m.yaw - was.yaw)) * 60;
      turn = Math.max(turn, Math.abs(dy));
      leap = Math.max(leap, Math.hypot(m.x - was.x, m.z - was.z) * 60);
      // the foot they stand on stays where it is (seen at the ankle, which goes on moving a little as the heel comes up)
      if (!m.cut && take === m.cur.take && m.cur.at > at) {
        const q0 = Math.floor(at), q1 = Math.floor(m.cur.at), fs2 = take.feet;
        for (let i = 0; i < 2; i++) if (m.down[i] && take.on[q0] & (i + 1) && take.on[Math.min(take.n - 1, q1 + 1)] & (i + 1)) {
          const g = (a: number, o: number) => { const b = Math.floor(a), f = a - b; return (fs2[b * 6 + i * 3 + o] * (1 - f) + fs2[Math.min(take.n - 1, b + 1) * 6 + i * 3 + o] * f) * 0.95 / take.file.legs; };
          const w = (a: number, p: { x: number; z: number; yaw: number }) => { const X = g(a, 0), Z = g(a, 2) + 0.13; return [p.x + X * Math.cos(p.yaw) + Z * Math.sin(p.yaw), p.z - X * Math.sin(p.yaw) + Z * Math.cos(p.yaw)]; };
          const a = w(at, was), b = w(m.cur.at, m);
          gone += Math.hypot(a[0] - b[0], a[1] - b[1]);
          planted += 1 / 60;
        }
      }
      t += 1 / 60;
    }
    if (act === 'go') slow.push(`${id} to ${x},${z}`);
  }
  if (turn > 7) spin.push(`${id} ${turn.toFixed(1)}`);
  if (leap > 5.5) jump.push(`${id} ${leap.toFixed(1)}`);
  if (gone / planted > 0.42) slide.push(`${id} ${(gone / planted).toFixed(2)}`);
}
check('everyone out front has recordings of their own', !lost.length, lost.join(' '));
check('they get where they mean to go', slow.length <= 2, slow.join('; '));
check('nobody spins like a top', !spin.length, spin.join('; '));
check('nobody is thrown across the stage', !jump.length, jump.join('; '));
check('the foot they stand on stays put', !slide.length, slide.join('; '));

// turning round on the spot: about the foot they stand on, not about their middle
let drag = 0, turned = 0;
for (const { n } of leadNames.slice(0, 12)) {
  const rep = withTakes(n, takes)!;
  let s = 5;
  const m = new Mover(rep, 0.95, () => (s = (s * 16807) % 2147483647) / 2147483647);
  for (let t = 0; t < 12; t += 1 / 60) {
    const face = Math.floor(t / 2) % 2 ? 1.3 : -1.3, was = { x: m.x, z: m.z, yaw: m.yaw }, at = m.cur.at, take = m.cur.take;
    m.update(1 / 60, { act: 'stand', to: { x: m.x, z: m.z }, left: 0, pace: 1, face, strafe: false, exact: false, beat: t * 2, bpm: 120 });
    const q = Math.floor(at) * 6, f = take.feet, l = m.down[0] ? (m.down[1] ? 0.5 : 1) : 0;
    if (m.cut || take !== m.cur.take || m.cur.at < at || !(m.down[0] || m.down[1])) continue;
    const k = 0.95 / take.file.legs, X = (f[q] * l + f[q + 3] * (1 - l)) * k, Z = (f[q + 2] * l + f[q + 5] * (1 - l)) * k + 0.13, w = (p: { x: number; z: number; yaw: number }) => [p.x + X * Math.cos(p.yaw) + Z * Math.sin(p.yaw), p.z - X * Math.sin(p.yaw) + Z * Math.cos(p.yaw)], a = w(was), b = w(m);
    drag += Math.hypot(a[0] - b[0], a[1] - b[1]);
    turned += Math.abs(m.yaw - was.yaw);
  }
}
check('whoever turns round does it about the feet they stand on', turned > 10 && drag / turned < 0.11, (drag / turned).toFixed(3));

if (failed) process.exit(1);
