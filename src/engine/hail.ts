/**
 * Somebody in the crowd has picked one of them out (a tap on the performer). What that one does about it: they find
 * the visitor with their eyes and nod, and then each in their own way. A hand that has something to play goes on playing.
 */
import * as THREE from 'three';

/** what the free hand says first */
export type Greeting = 'point' | 'wave' | 'heart' | 'up';

export interface Hail {
  from: number;
  until: number;
  first: Greeting;
  /** then they get the whole crowd going */
  calls: boolean;
  /** the beat the drummer's fill starts on (not known until the drummer gets there) */
  beat: number;
  /** where the visitor's eyes are (the camera's own place, so it stays true as it moves) */
  eye: THREE.Vector3;
}

/** how long they are with the visitor, and how much of it is just for them */
export const STAYS = 4.6, FIRST = 1.9;

/** a warm one waves or lays a hand on the heart, a fierce one points or puts a fist up: never twice the same in a row */
export function greetingOf(warmth: number, fire: number, before: Greeting | null, pick: number): Greeting {
  const all: [Greeting, number][] = [['point', 0.5 + 0.5 * fire], ['wave', 0.15 + 0.85 * warmth], ['heart', 0.75 * warmth], ['up', 0.1 + 0.8 * fire]];
  const left = all.filter(([g]) => g !== before), sum = left.reduce((s, [, w]) => s + w, 0);
  let at = pick * sum;
  for (const [g, w] of left) if ((at -= w) < 0) return g;
  return left[left.length - 1][0];
}

/** how much of something there is that lasts from `a` to `b` seconds: in and out in a third of a second */
export const during = (t: number, a: number, b: number, ease = 0.33) => THREE.MathUtils.smoothstep(t, a, a + ease) * (1 - THREE.MathUtils.smoothstep(t, b - ease, b));

/** two nods to them, one after the other (radians, chin down) */
export const nods = (t: number) => (t > 0.45 && t < 1.55 ? 0.2 * Math.max(0, Math.sin(((t - 0.45) / 0.55) * Math.PI * 2)) : 0);

/** where they have to look, against the way their body faces (radians; down is positive) */
export function towards(eye: THREE.Vector3, head: THREE.Vector3, yaw: number) {
  const dx = eye.x - head.x, dz = eye.z - head.z, a = Math.atan2(dx, dz) - yaw;
  return { yaw: THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.25, 1.25), pitch: THREE.MathUtils.clamp(-Math.atan2(eye.y - head.y, Math.hypot(dx, dz)), -0.6, 0.6) };
}
