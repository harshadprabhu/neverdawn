/**
 * Everyone's own way of moving: short recordings of real people (scripts/people/motions.py), made into clips
 * for the performers' skeleton.
 */
import * as THREE from 'three';
import { modelJson } from './characters';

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

/** `legs`: hip height against the body it was recorded for; `idle`: gives the joints a recording doesn't have (the fingers) */
export function motionClip(m: Motion, hips: number, idle?: THREE.AnimationClip) {
  const n = m.bones.length, q = shorts(m.q), p = shorts(m.p), legs = hips / m.hips;
  const tracks: THREE.KeyframeTrack[] = m.bones.map((b, i) => {
    const v = new Float32Array(m.times.length * 4);
    for (let t = 0; t < m.times.length; t++) for (let c = 0; c < 4; c++) v[t * 4 + c] = q[(t * n + i) * 4 + c] / 32767;
    return new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, m.times, v);
  });
  tracks.push(new THREE.VectorKeyframeTrack('Hips.position', m.times, Float32Array.from(p, (x) => (x / 1000) * legs)));
  const have = new Set(tracks.map((t) => t.name));
  for (const t of idle?.tracks ?? []) {
    if (have.has(t.name) || /Toe|position/.test(t.name)) continue;
    tracks.push(new THREE.QuaternionKeyframeTrack(t.name, [0], t.values.slice(0, 4)));
  }
  return new THREE.AnimationClip(m.name, m.seconds, tracks);
}

let all: Promise<Map<string, Motion>> | null = null;
/** the recordings, fetched once; without them everyone moves the usual way */
export function loadMotions(): Promise<Map<string, Motion>> {
  return (all ??= modelJson<Motion[]>('models/motions.json').then((list) => new Map(list.map((m) => [m.name, m])), (e) => {
    console.warn(e);
    all = null;
    return new Map();
  }));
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
