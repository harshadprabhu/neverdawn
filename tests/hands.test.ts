// raised arms, the clap over the head, and hands that never jump: the real bodies and clips, without a picture
import { allTakes } from './takes';
import { existsSync, readdirSync, statSync } from 'node:fs';
import * as THREE from 'three';
import { BANDS } from '../src/config/bands';
import { turnOf } from '../src/engine/hands';
import { closeLoop } from '../src/engine/motions';
import { readGlb } from '../scripts/performers/read-glb';
import type { AudioFeatures } from '../src/audio/Analyzer';

const check = (name: string, ok: boolean, info: unknown = '') => { console.log(`hands: ${name} ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(info)}`); if (!ok) process.exitCode = 1; };
// (the few painted textures of the gear have nothing to paint on here)
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
(globalThis as Record<string, unknown>).document = { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) };
const { Band } = await import('../src/engine/Band');

const DIR = 'assets-src/models/bands', load = async (id: string) => (await readGlb(`${DIR}/${id}.glb`)).gltf;
const moves = await load('moves'), body = (await load('em-hype')).scene, V = THREE.Vector3;
const where = (n: string) => body.getObjectByName(n)!.getWorldPosition(new V());
for (const clip of moves.animations) {
  closeLoop(clip);
  const mixer = new THREE.AnimationMixer(body), a = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
  a.clampWhenFinished = true;
  a.play();
  const at = (t: number) => { mixer.setTime(t); body.updateMatrixWorld(true); return ['LeftHand', 'RightHand', 'Head', 'LeftFoot'].map(where); };
  const first = at(0), last = at(clip.duration - 1e-3), gap = Math.max(...first.map((p, i) => p.distanceTo(last[i]) * 100));
  if (gap >= 2) check(`"${clip.name}" ends where it begins`, false, `${gap.toFixed(1)} cm`);
  mixer.stopAllAction();
}
check('every clip that repeats was looked at', moves.animations.length >= 10, moves.animations.length);

const spec = { ...BANDS.Eminem, members: BANDS.Eminem.members.filter((m) => m.id !== 'em-dj') };
const models = new Map([['moves', moves], ...(await Promise.all(spec.members.map(async (m) => [m.id, await load(m.id)] as const)))]);
const band = new Band(spec, models, new Map(), '#fff');
band.give(allTakes());
const f = { bass: 0.5, lowMid: 0.5, mid: 0.5, high: 0.5, level: 0.6, beat: false, beatPulse: 0, beatPhase: 0, beatCount: 0, bpm: 90, energy: 0.7, dropPulse: 0, buildUp: 0, state: 'groove', playing: true, spectrum: new Uint8Array(64) } as AudioFeatures;
const states = ['groove', 'build', 'drop', 'groove', 'breakdown', 'build', 'drop', 'calm'] as const, last = new Map<string, THREE.Vector3>();
let jump = 0, who = '', near = 9, facing = 1, upright = 1, thumb = 1, turn = 0, rise = -9, claps = 0;
for (let i = 0; i < 60 * 48; i++) {
  const t = i / 60, bt = t * 1.5, c = Math.floor(bt), k = Math.floor(t / 6) % 8;
  Object.assign(f, { beat: c !== f.beatCount, beatCount: c, beatPhase: bt - c, beatPulse: Math.exp(-5 * (bt - c)), state: states[k], buildUp: states[k] === 'build' ? Math.min(1, (t % 6) / 4) : 0, dropPulse: states[k] === 'drop' ? Math.max(0, 1 - (t % 6) / 2) : 0 });
  band.update(1 / 60, f, t);
  for (const m of band.members) {
    m.group.updateMatrixWorld(true);
    const at = (n: string) => m.model.getObjectByName(n)!.getWorldPosition(new V());
    for (const h of ['LeftHand', 'RightHand']) {
      const p = m.group.worldToLocal(at(h)), key = `${m.spec.id} ${h}`, was = last.get(key);
      if (was && t > 1 && m.spec.role !== 'drums' && p.distanceTo(was) > jump) { jump = p.distanceTo(was); who = `${key} at ${t.toFixed(1)} s, ${f.state}`; }
      last.set(key, p);
    }
    const { L, R } = m.arms;
    if (R.task === 'clap' && R.w === 1 && L.w === 1 && L.still < 0.05) {
      claps++;
      const palm = (a: typeof L) => a.palm.clone().transformDirection(a.hand.matrixWorld), grip = (a: typeof L) => a.grip.clone().applyMatrix4(a.hand.matrixWorld);
      near = Math.min(near, grip(L).distanceTo(grip(R)));
      const across = at('RightHand').sub(at('LeftHand')).normalize();
      facing = Math.min(facing, palm(L).dot(across));
      // arms up and palms together, the thumb points back over the head: so does the mic in that hand, and it never hangs down from it
      const mic = new V(0, 1, 0).applyQuaternion(m.handMic!.getWorldQuaternion(new THREE.Quaternion())), side = R.side, q = R.hand.getWorldQuaternion(new THREE.Quaternion());
      upright = Math.min(upright, mic.y);
      thumb = Math.min(thumb, mic.dot(R.across.clone().applyQuaternion(q)));
      const e = at('RightForeArm');
      turn = Math.max(turn, Math.abs(turnOf(e.clone().sub(at('RightArm')).normalize(), at('RightHand').sub(e).normalize(), R.across.clone().applyQuaternion(q), side)) * (180 / Math.PI));
      rise = Math.max(rise, at('LeftArm').y - at('Neck').y);
    }
  }
}
check('nobody’s hand jumps (cm in one frame; a drummer’s strokes aside)', jump < 0.25, `${(jump * 100).toFixed(0)}: ${who}`);
check('they clap in a build-up', claps > 100, claps);
check('the hands meet (cm)', near < 0.09, (near * 100).toFixed(1));
check('the free palm faces the other hand', facing > 0.5, facing.toFixed(2));
check('the mic lies across the fist, over the thumb, and doesn’t hang from it', upright > -0.1 && thumb > 0.6, `${upright.toFixed(2)}, ${thumb.toFixed(2)}`);
check('and a forearm can turn that way (degrees from a handshake)', turn < 100, turn.toFixed(0));
check('the shoulders come up with the arms (cm from the neck; hanging they are 9 below)', rise > -0.03, (rise * 100).toFixed(1));

// ---- bodies keep their volume where they bend (skinning.ts rewrites pieces of three.js: a new version of it must not undo that silently)
const C = THREE.ShaderChunk as Record<string, string>, ends = (s: string) => (s.match(/#if/g) ?? []).length === (s.match(/#endif/g) ?? []).length;
check('three.js bends bodies our way', /void addBone\(/.test(C.skinning_pars_vertex) && /addBone\( boneMatW, skinWeight.w/.test(C.skinbase_vertex) && /turned\( boneTurn/.test(C.skinnormal_vertex) && /turned\( boneTurn/.test(C.skinning_vertex));
check('and the pieces are whole', ['skinning_pars_vertex', 'skinbase_vertex', 'skinnormal_vertex', 'skinning_vertex'].every((k) => ends(C[k])));
let coarse = 0;
// (our own people's clothes have their folds in a picture, and need fewer points for the outline)
for (const m of band.members) m.model.traverse((o) => { const x = o as THREE.SkinnedMesh; if (x.isSkinnedMesh && (x.material as THREE.Material).name === 'Clothes' && x.geometry.attributes.position.count < (m.human ? 2400 : 6000)) coarse++; });
check('nobody’s clothes keep their corners', coarse === 0, coarse);
// everyone has a light copy for phones, and it is lighter
const size = (f: string) => (existsSync(f) ? statSync(f).size : Infinity), dir = 'assets-src/models/bands';
const all = readdirSync(dir).filter((f) => f.endsWith('.glb') && f !== 'moves.glb'), heavy = all.filter((f) => size(`${dir}/lite/${f}`) > 0.8 * size(`${dir}/${f}`));
check('everyone has a light copy for phones', all.length > 80 && !heavy.length, heavy);
