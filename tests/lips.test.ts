// the lips: with the words of the sing-along, wide enough to be seen from the field, and never behind the microphone
import { allTakes } from './takes';
import fs from 'node:fs';
import * as THREE from 'three';
import { BANDS } from '../src/config/bands';
import type { AudioFeatures, SongNow } from '../src/audio/Analyzer';
import { AutoPilot } from '../src/audio/AutoPilot';
import { LEAD, mouthCode, ONSET, ownOf, paceOf, RAP, SEEN_LATE, syllableTimes, unpackWords, VOWEL, wordTimes, type Score } from '../src/audio/score';
import { EXPRESSIONS } from '../src/performers/expressions';
import { MorphFace } from '../src/performers/MorphFace';
import { readGlb } from '../scripts/performers/read-glb';

const check = (name: string, ok: boolean, info: unknown = '') => { console.log(`lips: ${name} ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(info)}`); if (!ok) process.exitCode = 1; };
const books = fs.readdirSync('public/scores').map((n) => [n.replace('.json', ''), JSON.parse(fs.readFileSync(`public/scores/${n}`, 'utf8')) as Record<string, Score>] as const);
const sungIn = (s: Score) => s.v && s.m && s.v.length > 60;

// --- on time -------------------------------------------------------------------------------------------
// two songs of every act, played by a clock that is told four times a second, on a phone that stutters
let words = 0, off = 0, worst = 0, songs = 0;
for (const [, book] of books) for (const s of Object.values(book).filter((s) => sungIn(s) && s.k).slice(0, 2)) {
  songs++;
  const ap = new AutoPilot(), pace = paceOf(s), own = ownOf(s), mouths = s.m!.split(' '), k = s.k!.split(' ');
  ap.setTrack(120);
  ap.setScore(s);
  const from = s.v![0] / 10 - 1, starts: number[] = [];
  for (let i = 0; i < mouths.length; i++) {
    const at = s.v![i * 3] / 10, len = s.v![i * 3 + 1] / 10, timed = unpackWords(k[i] ?? '');
    if (timed.length < 2 || timed.reduce((a, w) => a + w[0], 0) !== mouths[i].length) continue;
    // (when the sing-along lights each word)
    for (const [, a] of wordTimes(timed.map(() => 'la').join(' '), mouths[i], len, pace, k[i], own)) if (a < len - 0.1) starts.push(at + SEEN_LATE + a);
  }
  let t = from, told = -1, w = 0;
  ap.setPlayback(true, t);
  for (let i = 0; t < from + 60; i++) {
    const dt = i % 97 === 0 ? 0.3 : 0.02 + 0.03 * ((i * 7) % 5) / 5;
    t += dt;
    if (t - told > 0.25) { told = t; ap.setPlayback(true, t - dt); }
    const song = ap.update(dt).song!;
    while (w < starts.length && starts[w] < t - dt) w++;
    // the first picture after a word has lit: its syllable began then too
    if (w < starts.length && starts[w] <= t && !(starts[w + 1] <= t)) { const late = Math.abs(song.through * song.hold - (t - starts[w])); words++; worst = Math.max(worst, late); if (song.shape < 0 || late > 0.03) off++; }
  }
}
check('every word starts on the lips as it lights in the sing-along', words > 2000 && off / words < 0.01, `${songs} songs, ${words} words, ${off} off by more than 0.03 s, at most ${worst.toFixed(3)}`);

// a line nobody has timed word by word: as lines that are timed go
const gaps: number[] = [], evenly: number[] = [];
for (const [, book] of books) for (const s of Object.values(book)) if (sungIn(s) && s.k) {
  const pace = paceOf(s), k = s.k.split(' ');
  s.m!.split(' ').forEach((m, i) => {
    const w = unpackWords(k[i] ?? ''), len = s.v![i * 3 + 1] / 10;
    if (w.length < 2 || w.reduce((a, x) => a + x[0], 0) !== m.length) return;
    const guess = syllableTimes(m, len, pace);
    let n = 0;
    for (const [count, at] of w) { if (n) { gaps.push(Math.abs(guess[n] - at)); evenly.push(Math.abs((len * n) / m.length - at)); } n += count; if (n >= m.length) break; }
  });
}
const middle = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
check('words nobody timed are guessed close', gaps.length > 50000 && middle(gaps) < 0.155, `${gaps.length} words, half within ${middle(gaps).toFixed(3)} s (spread evenly: ${middle(evenly).toFixed(3)})`);

// --- wide enough ------------------------------------------------------------------------------------------
const mesh = () => { const m = new THREE.Mesh(new THREE.BufferGeometry()); m.morphTargetDictionary = Object.fromEntries(EXPRESSIONS.map((n, i) => [n, i])); m.morphTargetInfluences = EXPRESSIONS.map(() => 0); return m; };
/** a minute of a song on a face: how far the mouth goes on each syllable, and between them */
const play = (s: Score, fps: number) => {
  const ap = new AutoPilot(), m = mesh(), face = new MorphFace(m, { facialMorphs: 'arkit' }, 3), of = (e: (typeof EXPRESSIONS)[number]) => m.morphTargetInfluences![m.morphTargetDictionary![e]];
  ap.setTrack(120); ap.setScore(s);
  const from = s.v![0] / 10 - 1, opens: number[] = [], shuts: number[] = [], rests: number[] = [], dips: number[] = [];
  ap.setPlayback(true, from);
  let now: { shape: number; hold: number; most: number; least: number; press: number } | null = null, quiet = 0, was = 1;
  for (let i = 0; i < 60 * fps; i++) {
    const song = ap.update(1 / fps).song as SongNow, singing = song.voice === LEAD || song.voice === RAP;
    if (!singing || (now && (song.shape !== now.shape || song.through < was))) {
      if (now && now.hold > 0.11) {
        opens.push(now.most);
        if (Math.floor(now.shape / 7) % 6 === ONSET.LIPS) shuts.push(now.press);
        if (now.shape % 7 !== VOWEL.WEAK) dips.push(now.most - now.least);
      }
      now = null;
    }
    face.update(singing, song, i / fps, 1 / fps, song.belt);
    const open = of('jawOpen') + 0.5 * of('mouthPucker');
    if (singing) { now ??= { shape: song.shape, hold: song.hold, most: 0, least: 9, press: 0 }; now.most = Math.max(now.most, open); now.least = Math.min(now.least, open); now.press = Math.max(now.press, of('mouthPressLeft')); was = song.through; quiet = 0; }
    else if (++quiet > fps * 0.3 && song.next > 0.5) rests.push(open);
  }
  return { opens, shuts, rests, dips };
};
const low = (a: number[], q: number) => a.sort((x, y) => x - y)[Math.floor(a.length * q)] ?? NaN;
for (const [act, fps] of [['eminem', 60], ['eminem', 30], ['linkin-park', 30], ['queen', 60], ['kendrick-lamar', 30]] as const) {
  const book = books.find(([n]) => n === act)![1];
  const { opens, shuts, rests, dips } = play(Object.values(book).filter((s) => sungIn(s) && s.k)[0], fps);
  check(`${act} at ${fps}: every syllable shows`, opens.length > 60 && low(opens, 0.1) > 0.25 && low(opens, 0.5) > 0.45, `${opens.length} syllables, the least tenth ${low(opens, 0.1).toFixed(2)}, half over ${low(opens, 0.5).toFixed(2)}`);
  check(`${act} at ${fps}: it opens and closes, not one long yawn`, low(dips, 0.5) > 0.3, low(dips, 0.5).toFixed(2));
  check(`${act} at ${fps}: lips meet on M, B and P`, !shuts.length || low(shuts, 0.2) > 0.2, `${shuts.length}: ${low(shuts, 0.2).toFixed(2)}`);
  check(`${act} at ${fps}: and rest between lines`, !rests.length || low(rests, 0.95) < 0.1, low(rests, 0.95)?.toFixed(2));
}

// --- in sight ------------------------------------------------------------------------------------------------
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
(globalThis as Record<string, unknown>).document = { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) };
const { Band } = await import('../src/engine/Band');
const load = async (id: string) => (await readGlb(`assets-src/models/bands/${id}.glb`)).gltf, moves = await load('moves');
for (const act of ['Eminem', 'Metallica', 'Foo Fighters', 'Nicki Minaj'] as const) {
  const spec = { ...BANDS[act], members: BANDS[act].members.filter((m) => m.role === 'vocals') };
  const band = new Band(spec, new Map([['moves', moves], ...(await Promise.all(spec.members.map(async (m) => [m.id, await load(m.id)] as const)))]), new Map(), '#fff');
  band.give(allTakes());
  const inside = band as unknown as { stands: { s: { root: THREE.Group; ball: THREE.Vector3 } }[] }, who = band.members[0], V = THREE.Vector3;
  const song = { timed: true, voice: 0, turn: 0, next: 9, since: -1, lead: 'voice', loud: 0.6, belt: 0.3, up: 0, shape: mouthCode('A'), through: 0.5, hold: 0.3, toPart: 99, hit: () => 0.5 } as unknown as SongNow;
  const f = { bass: 0.5, lowMid: 0.5, mid: 0.5, high: 0.5, level: 0.6, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0, bpm: 90, energy: 0.7, dropPulse: 0, buildUp: 0, state: 'groove', playing: true, spectrum: new Uint8Array(64), song } as AudioFeatures;
  let seen = 0, near = 0, n = 0, far = 0;
  const lips = new V(), face = new V();
  for (let i = 0; i < 60 * 40; i++) {
    const t = i / 60, bt = t * 1.5, c = Math.floor(bt);
    song.belt = Math.floor(t / 8) % 2 ? 0.8 : 0.1;
    Object.assign(f, { beat: c !== f.beatCount, beatCount: c, beatPhase: bt - c, beatPulse: Math.exp(-5 * (bt - c)) });
    band.update(1 / 60, f, t);
    if (t < 8 || i % 3) continue;
    band.group.updateMatrixWorld(true);
    who.mouth(lips, face);
    // (turned to the crowd: from behind there is nothing to see anyway)
    if (face.z < 0.6) continue;
    const ball = who.handMic ? who.handMic.localToWorld(new V(0, 0.1, 0)) : inside.stands.map(({ s }) => s.root.localToWorld(s.ball.clone())).sort((a, b) => a.distanceTo(lips) - b.distanceTo(lips))[0];
    const to = new V(lips.x * 0.5, 2.6, -4).sub(lips).normalize(), o = ball.sub(lips), along = o.dot(to), d = o.length();
    if (!who.handMic && d > 0.5) continue; // (on the way to the stand)
    n++;
    far = Math.max(far, d);
    if (along < 0 || Math.sqrt(Math.max(0, d * d - along * along)) > 0.036) seen++;
    if (d < 0.17) near++;
  }
  check(`${act}: the crowd sees the lips past the mic`, n > 150 && seen / n > 0.9, `${((100 * seen) / n).toFixed(0)}% of ${n}`);
  check(`${act}: and the mic is at the mouth`, near / n > 0.85, `${((100 * near) / n).toFixed(0)}%, at most ${(far * 100).toFixed(0)} cm away`);
}

// two minutes of real songs, everybody on stage: whenever the lead sings, there is a mic at the mouth
{
  const act = 'Foo Fighters', spec = BANDS[act], band = new Band(spec, new Map([['moves', moves], ...(await Promise.all(spec.members.map(async (m) => [m.id, await load(m.id)] as const)))]), new Map(), '#fff');
  band.give(allTakes());
  const inside = band as unknown as { stands: { s: { root: THREE.Group; ball: THREE.Vector3 } }[]; vocalist: (typeof band.members)[0]; sings(m: unknown, line: number): boolean }, v = inside.vocalist, lips = new THREE.Vector3(), face = new THREE.Vector3();
  let time = 0, n = 0, there = 0;
  for (const s of Object.values(books.find(([n]) => n === 'foo-fighters')![1]).filter((s) => sungIn(s)).slice(0, 2)) {
    const ap = new AutoPilot();
    ap.setTrack(120); ap.setScore(s); ap.setPlayback(true, 0);
    for (let i = 0; i < 30 * 70; i++) {
      const f = ap.update(1 / 30);
      band.update(1 / 30, f, (time += 1 / 30));
      if (!inside.sings(v, f.song!.voice)) continue;
      v.mouth(lips, face);
      n++;
      if (inside.stands.some(({ s }) => s.root.localToWorld(s.ball.clone()).distanceTo(lips) < 0.18)) there++;
    }
  }
  check('a singer on guitar is at the mic for every line', n > 900 && there / n > 0.95, `${((100 * there) / n).toFixed(0)}% of ${(n / 30).toFixed(0)} s sung`);
}
