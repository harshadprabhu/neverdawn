/** Every act plays through every part of a song: nothing breaks, feet stay where they stand, and no joint snaps round. */
import { allTakes } from './takes';
import fs from 'node:fs';
import * as THREE from 'three';
import { BANDS } from '../src/config/bands';
import type { AudioFeatures } from '../src/audio/Analyzer';
import type { Motion } from '../src/engine/motions';
import { readGlb } from '../scripts/performers/read-glb';

const check = (name: string, ok: boolean, info: unknown = '') => { console.log(`life: ${name} ${ok ? 'PASS' : 'FAIL'} ${JSON.stringify(info)}`); if (!ok) process.exitCode = 1; };
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
(globalThis as Record<string, unknown>).document = { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) };
const { Band } = await import('../src/engine/Band');

const bodies = new Map<string, Awaited<ReturnType<typeof readGlb>>['gltf']>();
const load = async (id: string) => { if (!bodies.has(id)) bodies.set(id, (await readGlb(`assets-src/models/bands/${id}.glb`)).gltf); return bodies.get(id)!; };
const motions = new Map(fs.readdirSync('assets-src/models/motions').map((f) => [f.replace('.json', ''), JSON.parse(fs.readFileSync(`assets-src/models/motions/${f}`, 'utf8')) as Motion]));
const STATES = ['groove', 'build', 'drop', 'groove', 'breakdown', 'drop', 'calm'] as const, V = THREE.Vector3, Q = THREE.Quaternion;
const JOINTS = ['Head', 'Spine2', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm'];

/** `secs` of a song; what it measures, if it's asked to */
async function play(act: string, secs: number, fps: number, look: boolean) {
  const spec = BANDS[act], models = new Map([['moves', await load('moves')]]);
  for (const m of spec.members) models.set(m.id, await load(m.id));
  const band = new Band(spec, models, motions, '#fff'), f = { bass: 0.5, lowMid: 0.5, mid: 0.5, high: 0.5, level: 0.6, bpm: 100, energy: 0.7, playing: true, beatCount: -1, spectrum: new Uint8Array(64) } as unknown as AudioFeatures;
  band.give(allTakes());
  const part = secs / STATES.length, was = new Map<string, { feet: THREE.Vector3[]; toes: THREE.Vector3[]; turn: THREE.Quaternion[] }>();
  const low: Record<string, [number, number][]> = {};
  let stood = 0, slid = 0, snap = 0, where = '', broken = '';
  for (let i = 0; i < secs * fps; i++) {
    const t = i / fps, bt = (t * 100) / 60, c = Math.floor(bt), state = STATES[Math.floor(t / part) % STATES.length], l = t % 5, on = l < 3.8;
    Object.assign(f, {
      beat: c !== f.beatCount, beatCount: c, beatPhase: bt - c, beatPulse: Math.exp(-5 * (bt - c)), state, buildUp: state === 'build' ? Math.min(1, (t % part) / (part * 0.6)) : 0, dropPulse: state === 'drop' ? Math.max(0, 1 - (t % part) / 2) : 0,
      song: { timed: true, voice: on ? 0 : -1, turn: 0, lead: 'voice', shape: 1, through: (t * 3) % 1, hold: 0.3, loud: 0.7, belt: state === 'drop' ? 0.8 : 0, up: 0, next: 5 - l, since: on ? 0 : l - 3.8, toPart: 16, hit: (b: number) => (Math.round(b) % 2 ? 0.8 : 0.5) },
    });
    try { band.update(1 / fps, f, t); } catch (e) { return { broken: `${act} at ${t.toFixed(1)} s, ${state}: ${(e as Error).message}`, slid: 0, snap: 0, where }; }
    if (!look && i % fps) continue;
    for (const [n, m] of band.members.entries()) {
      m.group.updateMatrixWorld(true);
      const bone = (b: string) => m.model.getObjectByName(b)!, back = m.group.getWorldQuaternion(new Q()).invert(), key = `${m.spec.id} ${n}`;
      const feet = ['LeftFoot', 'RightFoot'].map((b) => bone(b).getWorldPosition(new V())), toes = ['LeftToeBase', 'RightToeBase'].map((b) => bone(b).getWorldPosition(new V())), turn = JOINTS.map((b) => bone(b).getWorldQuaternion(new Q()).premultiply(back)), w = was.get(key);
      if (!Number.isFinite(feet[0].x + turn[0].x + turn[7].w)) broken ||= `${key} at ${t.toFixed(1)} s`;
      if (look && w && t > 2 && m.spec.role !== 'drums') {
        // (sitting down is meant to slide; a foot counts when its toes are on the floor)
        if (!m.walking && m.spec.role !== 'dancer') toes.forEach((p, k) => (low[key] ??= []).push([Math.max(p.y, w.toes[k].y), Math.hypot(p.x - w.toes[k].x, p.z - w.toes[k].z) * fps]));
        turn.forEach((q, k) => { const a = THREE.MathUtils.radToDeg(q.angleTo(w.turn[k])); if (a > snap) { snap = a; where = `${key} ${JOINTS[k]} at ${t.toFixed(1)} s, ${state}`; } });
      }
      was.set(key, { feet, toes, turn });
    }
  }
  for (const l of Object.values(low)) {
    const floor = l.map((x) => x[0]).sort((x, y) => x - y)[Math.floor(l.length * 0.1)];
    for (const [y, v] of l) if (y < floor + 0.012) { stood++; if (v > 0.4) slid++; }
  }
  return { broken, slid: slid / Math.max(1, stood), snap, where };
}

const bad: string[] = [];
for (const act of Object.keys(BANDS)) { const r = await play(act, 21, 20, false); if (r.broken) bad.push(r.broken); }
check(`all ${Object.keys(BANDS).length} acts get through a song`, !bad.length, bad);
for (const act of ['Eminem', 'Metallica']) {
  const r = await play(act, 49, 60, true);
  check(`${act}: feet stay on the spot they stand on (part of the time they slide)`, r.slid < 0.04, r.slid.toFixed(3));
  check(`${act}: no joint snaps round (degrees in one frame)`, r.snap < 60, `${r.snap.toFixed(0)}: ${r.where}`);
}
