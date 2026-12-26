// the visitor's hand on the show: what a finger means, where it lands, whom it picks, and what they do about it
import { allTakes } from './takes';
import * as THREE from 'three';
import { BANDS } from '../src/config/bands';
import { AutoPilot } from '../src/audio/AutoPilot';
import { Press } from '../src/engine/press';
import { nextBurst, spotOf, Touch } from '../src/engine/touch';
import { nearestTo } from '../src/engine/pick';
import { FIRST, greetingOf, STAYS, type Greeting } from '../src/engine/hail';
import { fit, nameOf, sizeOf } from '../src/ui/photo';
import { readGlb } from '../scripts/performers/read-glb';
import type { AudioFeatures } from '../src/audio/Analyzer';
import type { Show } from '../src/engine/show';

const check = (name: string, ok: boolean, info: unknown = '') => { console.log(`touch: ${name} ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(info)}`); if (!ok) process.exitCode = 1; };
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
(globalThis as Record<string, unknown>).document = { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) };
const { Band } = await import('../src/engine/Band'), { FOCUS } = await import('../src/engine/Stage');
const { sideOf } = await import('../src/engine/CameraRig');
const V = THREE.Vector3;

// ---- a tap, a hold, a swipe, a pinch
{
  let said: string[] = [];
  const p = new Press({ tap: () => said.push('tap'), hold: () => said.push('hold'), carry: () => said.push('carry'), let: (_x, _y, off) => said.push(off ? 'off' : 'let') });
  const did = (f: () => void) => { said = []; f(); return said.join(' '); };
  check('a tap', did(() => { p.start(1, 50, 50, 0, true); p.move(1, 55, 52); p.tick(100); p.end(1, 160); }) === 'tap', said);
  check('a finger shakes more than a mouse', did(() => { p.start(1, 50, 50, 0, false); p.move(1, 60, 50); p.end(1, 160); }) === '' && did(() => { p.start(1, 50, 50, 0, true); p.move(1, 60, 50); p.end(1, 160); }) === 'tap', said);
  check('a swipe is nothing', did(() => { p.start(1, 50, 50, 0, true); p.move(1, 90, 50); p.tick(900); p.end(1, 950); }) === '', said);
  check('held, carried and let go', did(() => { p.start(1, 50, 50, 0, true); p.tick(500); p.tick(600); p.move(1, 200, 50); p.end(1, 2000); }) === 'hold carry let', said);
  check('a second finger calls it off', did(() => { p.start(1, 50, 50, 0, true); p.tick(500); p.start(2, 90, 90, 600, true); p.end(1, 700); p.end(2, 720); }) === 'hold off' && !p.waiting, said);
  check('a pinch is never a tap', did(() => { p.start(1, 50, 50, 0, true); p.start(2, 90, 90, 30, true); p.end(1, 100); p.end(2, 120); }) === '', said);
  check('a slow frame doesn’t lose a hold', did(() => { p.start(1, 50, 50, 0, true); p.end(1, 800); }) === 'hold let', said);
}

// ---- where it lands
{
  const eye = new V(0, 4.4, 12), on = (x: number, y: number, z: number) => spotOf(new THREE.Ray(eye, new V(x, y, z).sub(eye).normalize())), all = [on(2, 2.2, -15), on(0, 9, -23), on(3, 0, 0), on(0, 60, -40)];
  check('the floor, the screens, the crowd and the sky', all.map((s) => s.on).join(' ') === 'stage wall crowd sky', all.map((s) => s.on));
  check('looking the other way there is sky too', spotOf(new THREE.Ray(eye, new V(0, 0.4, 1).normalize())).on === 'sky');
  const kinds = (o: 'stage' | 'wall' | 'crowd', near: boolean) => new Set([0, 1, 2, 3, 4, 5].map((n) => nextBurst(n, o, near)));
  check('taps take turns', kinds('stage', false).size === 3);
  check('no flames in anybody’s face', !kinds('stage', true).has('flame') && !kinds('crowd', false).has('flame') && !kinds('wall', false).has('flame'));
}

// ---- quick taps are no strobe
{
  const u = { value: new THREE.Color() }, show = { u: { uTime: { value: 0 }, uColA: u, uColB: u, uColC: u }, reduceFlashing: false } as unknown as Show, t = new Touch(show, 8);
  const is = ((t as unknown as { mat: THREE.ShaderMaterial }).mat.uniforms.uIs.value as THREE.Vector3[]), glares = () => is.reduce((n, v) => n + (v.z > 0.5 ? 1 : 0), 0);
  is.forEach((v) => (v.z = 0));
  for (let i = 0; i < 7; i++) t.fire(new V(), 'light', 5 + i / 7);
  check('seven taps in a second glare at most three times', glares() <= 3 && glares() > 0, glares());
  show.reduceFlashing = true;
  for (let i = 0; i < 7; i++) t.fire(new V(), 'light', 9 + i);
  check('and not at all with Reduce flashing on', glares() === 0, glares());
  for (let i = 0; i < 5; i++) t.update(7);
  check('nothing is drawn once it is over', (t.update(99), !(t as unknown as { points: THREE.Points }).points.visible));
}

// ---- whom it means
{
  const cam = new THREE.PerspectiveCamera(40, 412 / 800, 0.1, 500), size = { w: 412, h: 800 }, who = (x: number, z: number) => ({ top: new V(x, 3.2, z), foot: new V(x, 1.55, z) });
  cam.position.set(0, 3, 14);
  cam.lookAt(0, 2.4, -6);
  cam.updateMatrixWorld();
  const all = [who(-2, -5), who(2, -5), who(2.1, -9)], at = (p: THREE.Vector3) => p.clone().project(cam), hit = (p: THREE.Vector3, dx = 0) => { const q = at(p); return nearestTo(q.x + dx, q.y, all, cam, size, true); };
  check('on them', hit(new V(-2, 2.4, -5)) === 0 && hit(new V(2, 2.6, -5)) === 1);
  check('a thumb is allowed to miss a little', hit(new V(-2, 2.4, -5), 0.05) === 0);
  check('but beside them is the stage', hit(new V(0, 1.6, -5)) === -1 && nearestTo(0, 0.8, all, cam, size, true) === -1);
  check('the one in front stands in front', hit(new V(2.1, 2.5, -9)) === 1);
  check('nobody behind the camera', nearestTo(0, 0, [who(0, 30)], cam, size, true) === -1);
  const a = sideOf({ x: 0, z: 0 }, { x: 0, z: 20 }, 2.6, [{ x: 0, z: 1.5 }]);
  check('the camera goes round whoever is in the way', Math.abs(a) > 0.25 && Math.abs(a) < 1.05, a.toFixed(2));
  check('straight in when nobody is', Math.abs(sideOf({ x: 0, z: 0 }, { x: 0, z: 20 }, 2.6, [])) < 0.01);
}

// ---- never the same hello twice running
{
  let last: Greeting | null = null, twice = 0;
  const seen = new Set<Greeting>();
  for (let i = 0; i < 200; i++) { const g = greetingOf(0.6, 0.6, last, (i * 0.618) % 1); if (g === last) twice++; seen.add((last = g)); }
  check('hellos take turns', !twice && seen.size === 4, [...seen]);
}

// ---- held: the show builds up, whatever the song is doing
{
  const pilot = new AutoPilot();
  const at = (s: number) => { pilot.setPlayback(true, s); return pilot.update(1 / 60); };
  at(20);
  pilot.swell = 0.7;
  const f = { ...at(20.02) };
  pilot.swell = 0;
  const g = { ...at(20.04) };
  check('a hold builds up', f.state === 'build' && Math.abs(f.buildUp - 0.7) < 1e-6, [f.state, f.buildUp]);
  check('and the song goes on after it', g.state !== 'build' || g.buildUp !== 0.7, [g.state, g.buildUp]);
}

// ---- the photo
check('a photo stands up or lies down as the phone does', sizeOf(412, 800, true).h === 1600 && sizeOf(412, 800, true).w === 900 && sizeOf(1280, 720, false).w === 1920, sizeOf(800, 412, true));
check('and has a name to find it by', nameOf({ artist: 'Beyoncé', song: 'Halo / Live!' }) === 'neverdawn-beyonce-halo-live.jpg' && nameOf({ artist: 'Queen', song: '' }) === 'neverdawn-queen.jpg', nameOf({ artist: 'Beyoncé', song: 'Halo / Live!' }));
check('long names get smaller, not cut', fit(1800, 900, 132, 20) === 50 && fit(200, 900, 132, 60) === 132);

// ---- what they do about it: the real bodies
const load = async (id: string) => (await readGlb(`assets-src/models/bands/${id}.glb`)).gltf, moves = await load('moves');
async function meet(act: string, role: string, playing = true) {
  const spec = { ...BANDS[act], members: BANDS[act].members.filter((m) => m.role === role || m.role === 'vocals') };
  const band = new Band(spec, new Map([['moves', moves], ...(await Promise.all(spec.members.map(async (m) => [m.id, await load(m.id)] as const)))]), new Map(), '#fff');
  band.give(allTakes());
  const m = band.members.find((x) => x.spec.role === role)!, bpm = 120, f = { bass: 0.5, lowMid: 0.5, mid: 0.5, high: 0.5, level: 0.6, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0, bpm, energy: 0.6, dropPulse: 0, buildUp: 0, state: 'groove', playing, spectrum: new Uint8Array(64) } as AudioFeatures;
  const START = 8, eye = new V(), at = (n: string) => m.model.getObjectByName(n)!.getWorldPosition(new V()), was = new Map<string, THREE.Vector3>(), out = { sees: 0, jump: 0, jumpAt: '', high: 0, mic: 9, after: 0, turned: 0, on: 0 };
  // (which way the face is, in the head's own bone: straight ahead as the body was made)
  m.group.updateMatrixWorld(true);
  const ahead = new V(0, 0, 1).applyQuaternion(m.group.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(m.model.getObjectByName('Head')!.getWorldQuaternion(new THREE.Quaternion()).invert());
  let turn = 0, n = 0, off = 0;
  for (let i = 0; i < 60 * (START + STAYS + 2); i++) {
    const t = i / 60, bt = (t * bpm) / 60, c = Math.floor(bt);
    Object.assign(f, { beat: c !== f.beatCount, beatCount: c, beatPhase: bt - c, beatPulse: Math.exp(-5 * (bt - c)) });
    // (the visitor stands in front of them and a little to the side)
    const head = at('Head');
    eye.set(head.x + 1.2, head.y, head.z + 2.4);
    if (i === 60 * START) { turn = FOCUS.turn; band.greet(m, eye, t); }
    band.update(1 / 60, f, t);
    m.group.updateMatrixWorld(true);
    const s = t - START;
    if (s > 1 && s < STAYS - 0.6) {
      n++;
      // the way the face looks: out of the head, along its own front
      const h = m.model.getObjectByName('Head')!, q = h.getWorldQuaternion(new THREE.Quaternion()), a = ahead.clone().applyQuaternion(q).angleTo(eye.clone().sub(at('Head')));
      off += a;
      if (a < 0.6) out.sees++;
      if (FOCUS.turn > turn) out.on++;
    }
    for (const k of ['LeftHand', 'RightHand']) {
      const p = m.group.worldToLocal(at(k)), w = was.get(k);
      if (w && s > -1 && p.distanceTo(w) > out.jump) { out.jump = p.distanceTo(w); out.jumpAt = `${k} ${s.toFixed(2)}`; }
      was.set(k, p);
      if (s > 0 && s < STAYS) out.high = Math.max(out.high, at(k).y - at('Head').y);
    }
    if (s > STAYS + 0.1 && m.hail) out.after++;
  }
  return { ...out, sees: out.sees / n, off: off / n, on: out.on / n, first: m.greeted, m };
}
const jobs = await Promise.all([meet('Eminem', 'vocals'), meet('Linkin Park', 'guitar'), meet('Linkin Park', 'drums'), meet('Eminem', 'keys'), meet('Eminem', 'vocals', false)]), names = ['the rapper', 'the guitarist', 'the drummer', 'the keys', 'the rapper, music off'];
jobs.forEach((r, i) => {
  check(`${names[i]} finds the visitor with the eyes`, r.sees > 0.8, [r.sees.toFixed(2), r.off.toFixed(2)]);
  check(`${names[i]}: the show turns to them`, r.on > 0.99, r.on);
  check(`${names[i]}: no hand jumps (cm in a frame)`, r.jump < (names[i] === 'the drummer' ? 0.6 : 0.25), `${(r.jump * 100).toFixed(0)} ${r.jumpAt}`);
  check(`${names[i]} goes back to the show`, !r.after, r.after);
});
check('a hand goes up to say hello', jobs.slice(0, 4).every((r) => r.high > (r.first === 'heart' ? -0.6 : -0.45)), jobs.map((r) => `${r.first} ${r.high.toFixed(2)}`));
check('there is time for the crowd as well', FIRST < STAYS - 2);
