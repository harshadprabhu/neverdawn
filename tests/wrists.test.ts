/** Hands: no wrist bends further than a wrist does, nobody raps from behind their own hand, and a DJ's fingertips are on the gear. */
import { allTakes } from './takes';
import fs from 'node:fs';
import * as THREE from 'three';
import { BANDS } from '../src/config/bands';
import { PERFORMERS } from '../src/config/performers';
import type { AudioFeatures } from '../src/audio/Analyzer';
import type { Motion } from '../src/engine/motions';
import { STAGE } from '../src/engine/Stage';
import { turnOf } from '../src/engine/hands';
import { readGlb } from '../scripts/performers/read-glb';

const check = (name: string, ok: boolean, info: unknown = '') => { console.log(`wrists: ${name} ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(info)}`); if (!ok) process.exitCode = 1; };
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
(globalThis as Record<string, unknown>).document = { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) };
const { Band } = await import('../src/engine/Band'), { RealPerformer } = await import('../src/engine/RealPerformer');

const V = THREE.Vector3, Q = THREE.Quaternion, deg = THREE.MathUtils.radToDeg;
const load = async (id: string) => (await readGlb(`assets-src/models/bands/${id}.glb`)).gltf;
const moves = await load('moves'), motions = new Map(fs.readdirSync('assets-src/models/motions').map((f) => [f.replace('.json', ''), JSON.parse(fs.readFileSync(`assets-src/models/motions/${f}`, 'utf8')) as Motion]));
type Arm = InstanceType<typeof Band>['members'][number]['arms']['L'];
/** degrees the wrist is bent up or down, and to the side */
const bent = (a: Pick<Arm, 'fore' | 'hand' | 'fingers' | 'palm' | 'across'>) => {
  const d = a.hand.getWorldPosition(new V()).sub(a.fore.getWorldPosition(new V())).normalize().applyQuaternion(a.hand.getWorldQuaternion(new Q()).invert()), along = d.dot(a.fingers);
  return [Math.abs(deg(Math.atan2(d.dot(a.palm), along))), Math.abs(deg(Math.atan2(d.dot(a.across), Math.hypot(along, d.dot(a.palm)))))];
};
/** What an arm can't do, seen over the whole show: a wrist held at its end, a forearm turned past where it goes, a hand in the belly, a hand that is elsewhere from one frame to the next. */
class Watch {
  private hands = new Map<object, { name: string; n: number; end: number; wrung: number; turns: number; belly: number; at: THREE.Vector3; fast: number }>();
  see(arm: Arm, name: string, group: THREE.Object3D, model: THREE.Object3D, held: boolean) {
    const s = arm.upper.getWorldPosition(new V()), e = arm.fore.getWorldPosition(new V()), h = arm.hand.getWorldPosition(new V()), q = arm.hand.getWorldQuaternion(new Q());
    const palm = h.clone().addScaledVector(arm.fingers.clone().applyQuaternion(q), 0.08), at = group.worldToLocal(palm.clone()), was = this.hands.get(arm);
    const x = was ?? { name, n: 0, end: 0, wrung: 0, turns: 0, belly: 0, at, fast: 0 };
    this.hands.set(arm, x);
    if (was) x.fast = Math.max(x.fast, at.distanceTo(was.at) * FPS);
    x.at = at;
    x.n++;
    const [u, a] = bent(arm);
    if (held && (u > 45 || a > 22)) x.end++;
    const U = e.clone().sub(s).normalize(), F = h.clone().sub(e).normalize();
    if (U.angleTo(F) > 0.45) { x.turns++; if (Math.abs(deg(turnOf(U, F, arm.across.clone().applyQuaternion(q), arm.side))) > 100) x.wrung++; }
    const hips = model.getObjectByName('Hips')!.getWorldPosition(new V()), neck = model.getObjectByName('Neck')!.getWorldPosition(new V()), up = neck.clone().sub(hips), inv = group.getWorldQuaternion(new Q()).invert();
    const inside = (p: THREE.Vector3) => { const o = p.clone().sub(hips), k = THREE.MathUtils.clamp(o.dot(up) / up.lengthSq(), -0.1, 0.92); o.addScaledVector(up, -k).applyQuaternion(inv); return Math.hypot(o.x / 0.16, o.z / 0.115) < 0.95; };
    if (palm.y < neck.y - 0.05 && (inside(h) || inside(palm))) x.belly++;
  }
  tell(who: string) {
    const worst = (f: (x: { n: number; end: number; wrung: number; turns: number; belly: number; fast: number }) => number) => { let m = 0, n = ''; for (const x of this.hands.values()) if (f(x) > m) { m = f(x); n = x.name; } return [m, `${m.toFixed(2)} ${n}`] as const; };
    const end = worst((x) => x.end / x.n), wrung = worst((x) => x.wrung / Math.max(1, x.turns)), belly = worst((x) => x.belly / x.n), fast = worst((x) => x.fast);
    check(`${who}: nobody holds a wrist at its end (part of the time)`, end[0] < 0.2, end[1]);
    check(`${who}: forearms turn as far as forearms do (part of the time past it)`, wrung[0] < 0.05, wrung[1]);
    check(`${who}: no hand in anybody's belly (part of the time)`, belly[0] < 0.06, belly[1]);
    check(`${who}: hands move, they don't jump (m/s)`, fast[0] < 15, fast[1]);
  }
}
const STATES = ['groove', 'build', 'drop', 'groove', 'breakdown', 'drop'] as const, PART = 5, FPS = 30;
const f = { bass: 0.5, lowMid: 0.5, mid: 0.5, high: 0.5, level: 0.6, bpm: 100, energy: 0.7, playing: true, beatCount: -1, spectrum: new Uint8Array(64) } as unknown as AudioFeatures;
const at = (i: number) => {
  const t = i / FPS, bt = (t * 100) / 60, c = Math.floor(bt), state = STATES[Math.floor(t / PART) % STATES.length], in_ = t % PART;
  Object.assign(f, { beat: c !== f.beatCount, beatCount: c, beatPhase: bt - c, beatPulse: Math.exp(-5 * (bt - c)), state, buildUp: state === 'build' ? in_ / PART : 0, dropPulse: state === 'drop' ? Math.max(0, 1 - in_ / 2) : 0,
    song: { timed: true, voice: t % 5 < 3.8 ? 0 : -1, turn: 0, lead: 'voice', shape: 1, through: (t * 3) % 1, hold: 0.3, loud: 0.7, belt: 0, up: 0, next: 5 - (t % 5), since: Math.max(0, (t % 5) - 3.8), toPart: 16, hit: () => 0.6 } });
  return t;
};

/** a drumstick, end to end (Band.ts) */
const STICK = 0.42;
for (const act of ['Eminem', 'Metallica', 'Queen', 'Nicki Minaj']) {
  const spec = BANDS[act], models = new Map([['moves', moves]]);
  for (const m of spec.members) models.set(m.id, await load(m.id));
  const band = new Band(spec, models, motions, '#fff');
  band.give(allTakes());
  let up = 0, side = 0, who = '', hid = 0, sung = 0, turned = 0, wrung = '';
  const was = new Map<string, number>(), watch = new Watch();
  let astray = 0, whose = '', strokes = 0, missed = 0, by = 0;
  const tips = new Map<number, number[]>();
  for (let i = 0; i < FPS * PART * STATES.length; i++) {
    const t = at(i);
    band.update(1 / FPS, f, t);
    for (const m of band.members) {
      m.group.updateMatrixWorld(true);
      for (const [k, a] of Object.entries(m.arms)) {
        if (t > 1.5) watch.see(a, `${m.spec.id} ${k}`, m.group, m.model, a.w > 0.95);
        const key = `${m.spec.id} ${k} ${band.members.indexOf(m)}`, tw = deg(a.forearm.last), w = was.get(key);
        // (an arm that is only played from a recording is as it was recorded)
        if (a.w > 0.95) {
          const [u, s] = bent(a);
          if (Math.max(u - 60, s - 24) > Math.max(up - 60, side - 24)) { up = u; side = s; who = `${key} at ${t.toFixed(1)} s, ${f.state}, ${a.task}`; }
          if (w !== undefined && t > 1 && Math.abs(tw - w) > turned) { turned = Math.abs(tw - w); wrung = `${key} at ${t.toFixed(1)} s`; }
        }
        was.set(key, tw);
      }
      if (m.spec.role === 'drums' && t > 2) {
        // where a stick turns back up, there is a drum under its tip (now and then it only dips on its way over)
        const kit = (band as unknown as { kit: { pieces: Record<string, { hit: THREE.Object3D }> } }).kit;
        if (m === (band as unknown as { drummer: unknown }).drummer) m.sticks.forEach((stick, k) => {
          const tip = stick.localToWorld(new V(0, STICK, 0)), near = Math.min(...Object.values(kit.pieces).map((x) => x.hit.getWorldPosition(new V()).distanceTo(tip))), [a = 9, b = 9, d = 9] = tips.get(k) ?? [];
          if (b < a && b < tip.y - 0.004) { strokes++; if (d > 0.09) missed++; else by = Math.max(by, d); }
          tips.set(k, [b, tip.y, near]);
        });
      }
      if ((m.spec.role === 'keys' || m.spec.role === 'dj') && t > 3) {
        const d = Math.hypot(m.pos.x - m.home.x, m.pos.z - m.home.z);
        if (d > astray) { astray = d; whose = m.spec.id; }
      }
      if (m.spec.role !== 'vocals') continue;
      // from the front: the free hand, wrist to fingertips, over the eyes
      const { L } = m.arms;
      const h = m.model.getObjectByName('Head')!.getWorldPosition(new V()), face = new V(0, 0, 1).applyQuaternion(m.group.getWorldQuaternion(new Q())), c = L.fingers.clone().multiplyScalar(0.1).applyQuaternion(L.hand.getWorldQuaternion(new Q())).add(L.hand.getWorldPosition(new V())).sub(h);
      sung++;
      const z = c.dot(face);
      if (z > 0.05 && L.w > 0.5 && Math.hypot(c.x - face.x * z, c.y - 0.1, c.z - face.z * z) < 0.1) hid++;
    }
  }
  check(`${act}: wrists bend as wrists do (degrees up, to the side)`, up < 66 && side < 30, `${up.toFixed(0)}, ${side.toFixed(0)}: ${who}`);
  check(`${act}: no forearm is wrung round (degrees in one frame)`, turned < 75, `${turned.toFixed(0)}: ${wrung}`);
  watch.tell(act);
  if (tips.size) check(`${act}: the sticks land on the drums (strokes, elsewhere, the others at most cm away)`, strokes > 40 && missed / strokes < 0.1, `${strokes}, ${missed}, ${(by * 100).toFixed(0)}`);
  if (whose) check(`${act}: at the keys and the decks they stay where the keys are (m)`, astray < 0.3, `${astray.toFixed(2)} ${whose}`);
  check(`${act}: the singer's eyes are in sight (part of the time a hand is before them)`, hid / sung < 0.03, (hid / sung).toFixed(3));
}

// ---- a DJ: finger and thumb on the knob, finger pads on the platter
const top = STAGE.floorY + 1, z = STAGE.boothZ - 0.18, two = (x: number, y: number, dz: number) => [new V(-x, top + y, z + dz), new V(x, top + y, z + dz)];
const booth = { controls: { jogNudge: [0, 0], filter: [0, 0], eqLow: [0, 0], fader: [0.8, 0.8], xfader: 0 }, points: { jog: two(0.37, 0.145, -0.07), filter: two(0.065, 0.14, -0.035), eqLow: two(0.065, 0.14, 0.02), fader: two(0.065, 0.135, -0.11), xfader: new V(0, top + 0.135, z - 0.18), top } };
for (const id of ['dj-mello', 'dj-guetta', 'dj-gou']) {
  const g = await load(id);
  if (!g.animations.length) g.animations = moves.animations;
  const dj = new RealPerformer(g, PERFORMERS[0], booth as never, undefined, motions) as unknown as { arms: (Arm & { weight: number; on: { pose: string }; touch: Record<string, THREE.Vector3> })[]; moves: string[]; mode: string; group: THREE.Group; model?: THREE.Object3D; update(dt: number, f: AudioFeatures, t: number): void };
  let up = 0, side = 0, off = 0, sum = 0, n = 0, what = '', since = 0, key = '';
  const watch = new Watch();
  for (let i = 0; i < FPS * PART * STATES.length * 2; i++) {
    const t = at(i);
    dj.update(1 / FPS, f, t);
    dj.group.updateMatrixWorld(true);
    const now = dj.mode + dj.moves;
    since = now === key ? since + 1 / FPS : 0;
    key = now;
    dj.arms.forEach((a, k) => {
      if (t > 1.5) watch.see(a, k ? 'left' : 'right', dj.group, g.scene, a.w > 0.95);
      if (a.weight < 0.98) return;
      const [u, s] = bent(a);
      if (u > up) up = u;
      if (s > side) side = s;
      const kind = dj.moves[k], c = kind === 'jog' || kind === 'scratch' ? booth.points.jog[k] : kind === 'filter' || kind === 'eqLow' ? (booth.points as never as Record<string, THREE.Vector3[]>)[kind][k] : null;
      if (dj.mode !== 'decks' || !c || since < 1) return;
      const d = a.hand.localToWorld(a.touch[a.on.pose === 'flat' ? 'flat' : 'pinch'].clone()).distanceTo(c);
      sum += d;
      n++;
      if (d > off) { off = d; what = `${kind} at ${t.toFixed(1)} s`; }
    });
  }
  check(`${id}: wrists bend as wrists do`, up < 66 && side < 30, `${up.toFixed(0)}, ${side.toFixed(0)}`);
  watch.tell(id);
  // (a hand on a platter goes round with it, 4 cm)
  check(`${id}: fingertips on the gear (cm away: worst, mean)`, n > 50 && off < 0.09 && sum / n < 0.05, `${(off * 100).toFixed(1)}, ${((sum / n) * 100).toFixed(1)}: ${what}, ${n}`);
}
