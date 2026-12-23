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
