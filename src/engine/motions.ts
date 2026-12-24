/**
 * Everyone's own way of moving: short recordings of real people (scripts/people/motions.py), made into clips
 * for the performers' skeleton.
 */
import * as THREE from 'three';
import { modelJson } from './characters';
import skeleton from '../performers/skeleton.json';

export interface Motion {
  name: string;
  kind: 'walk' | 'side' | 'loop' | 'once';
  seconds: number;
  /** how fast the walk really goes (m/s), and to which side a sideways one goes (1: their left) */
  speed: number;
  side: number;
  /** hip height of the body it was put on */
  hips: number;
  bones: string[];
  times: number[];
  q: string;
  p: string;
}

const shorts = (s: string) => {
  const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  return new Int16Array(b.buffer);
};

const read = new WeakMap<Motion, { q: Float32Array; p: Float32Array }>();
function numbers(m: Motion) {
  let r = read.get(m);
  if (!r) read.set(m, (r = { q: Float32Array.from(shorts(m.q), (x) => x / 32767), p: Float32Array.from(shorts(m.p), (x) => x / 1000) }));
  return r;
}

const swap = (b: string) => (b.startsWith('Left') ? `Right${b.slice(4)}` : b.startsWith('Right') ? `Left${b.slice(5)}` : b);
const REST = skeleton as unknown as Record<string, [string, number, number, number, number]>;
/** how a joint is turned at rest, seen from outside the body */
const restOf = (b: string) => new THREE.Quaternion(...(REST[b].slice(1) as [number, number, number, number])).normalize();
/** the same movement seen in a mirror: what the left side did, the right side does */
function inMirror(m: Motion, q: Float32Array) {
  const n = m.bones.length, out = new Float32Array(q.length), rest = m.bones.map(restOf), at = new Map(m.bones.map((b, i) => [b, i]));
  const is = m.bones.map(() => new THREE.Quaternion()), was = m.bones.map(() => new THREE.Quaternion()), a = new THREE.Quaternion();
  const up = m.bones.map((b) => at.get(REST[b][0]) ?? -1), other = m.bones.map((b) => at.get(swap(b))!), back = rest.map((r) => r.clone().invert());
  // (the hips hang on nothing, and every other joint of a recording has its parent in it, earlier in the list)
  const above = new THREE.Quaternion();
  for (let t = 0; t < m.times.length; t++) {
    for (let i = 0; i < n; i++) {
      a.fromArray(q, (t * n + i) * 4);
      is[i].copy(up[i] < 0 ? above : is[up[i]]).multiply(a);
    }
    for (let i = 0; i < n; i++) {
      // how far that joint has turned from rest, reflected, on this side's joint
      a.copy(is[other[i]]).multiply(back[other[i]]);
      was[i].set(a.x, -a.y, -a.z, a.w).multiply(rest[i]);
      a.copy(up[i] < 0 ? above : was[up[i]]).invert().multiply(was[i]);
      const k = (t * n + i) * 4;
      if (t && a.x * out[k - n * 4] + a.y * out[k - n * 4 + 1] + a.z * out[k - n * 4 + 2] + a.w * out[k - n * 4 + 3] < 0) a.set(-a.x, -a.y, -a.z, -a.w);
      a.toArray(out, k);
    }
  }
  return out;
}

/** `hips`: how high theirs are; `idle`: gives the joints a recording doesn't have (the fingers); `mirror`: left and right changed over */
export function motionClip(m: Motion, hips: number, idle?: THREE.AnimationClip, mirror = false) {
  const n = m.bones.length, { q: as, p } = numbers(m), q = mirror ? inMirror(m, as) : as, legs = hips / m.hips;
  const tracks: THREE.KeyframeTrack[] = m.bones.map((b, i) => {
    const v = new Float32Array(m.times.length * 4);
    for (let t = 0; t < m.times.length; t++) for (let c = 0; c < 4; c++) v[t * 4 + c] = q[(t * n + i) * 4 + c];
    return new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, m.times, v);
  });
  tracks.push(new THREE.VectorKeyframeTrack('Hips.position', m.times, p.map((x, i) => x * legs * (mirror && i % 3 === 0 ? -1 : 1))));
  const have = new Set(tracks.map((t) => t.name));
  for (const t of idle?.tracks ?? []) {
    if (have.has(t.name) || /Toe|position/.test(t.name)) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(t.name, [0], t.values.slice(0, 4)));
  }
  return new THREE.AnimationClip(m.name, m.seconds, tracks);
}

const all = new Map<string, Motion>(), asked = new Map<string, Promise<void>>();
/** the recordings by these names, each fetched once; whoever's are missing moves the usual way */
export async function loadMotions(names: string[]): Promise<Map<string, Motion>> {
  await Promise.all(names.map((n) => {
    if (!asked.has(n)) asked.set(n, modelJson<Motion>(`models/motions/${n}.json`).then((m) => void all.set(n, m), (e) => { console.warn(e); asked.delete(n); }));
    return asked.get(n);
  }));
  return all;
}

const closed = new WeakSet<THREE.AnimationClip>();
/**
 * A clip that is played over and over has to end where it begins, or every repeat is a jump. Some of the
 * library's don't (after "Cheer" the hands are 90 cm from where they started): the last part is led back.
 */
export function closeLoop(clip: THREE.AnimationClip) {
  if (closed.has(clip)) return clip;
  closed.add(clip);
  const end = clip.duration, lead = Math.min(0.6, end * 0.25), from = end - lead, steps = Math.ceil(lead * 30);
  const a = new THREE.Quaternion(), b = new THREE.Quaternion();
  for (const t of clip.tracks) {
    const n = t.getValueSize(), at = (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant(), first = Array.from(at.evaluate(0) as ArrayLike<number>), last = Array.from(at.evaluate(end) as ArrayLike<number>);
    if (n === 4 ? a.fromArray(first).angleTo(b.fromArray(last)) < 0.01 : first.every((x, i) => Math.abs(x - last[i]) < 0.002)) continue;
    const keep = Array.from(t.times).filter((s) => s < from).length;
    const times = Array.from(t.times.slice(0, keep)), values = Array.from(t.values.slice(0, keep * n));
    a.fromArray(first);
    for (let i = 0; i <= steps; i++) {
      const s = from + (lead * i) / steps, k = THREE.MathUtils.smoothstep(i / steps, 0, 1), v = Array.from(at.evaluate(s) as ArrayLike<number>);
      times.push(s);
      values.push(...(n === 4 ? b.fromArray(v).slerp(a, k).toArray() : v.map((x, c) => x + (first[c] - x) * k)));
    }
    t.times = new Float32Array(times);
    t.values = new Float32Array(values);
  }
  return clip;
}
