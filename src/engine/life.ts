/**
 * What makes a body look alive, on top of whatever clip it plays: nobody is exactly on the beat, or hits two beats
 * equally hard; the weight goes from leg to leg; the chest goes with the hands and settles a moment later; the eyes
 * find someone, the head follows and then the shoulders; and they breathe, most visibly just before a line.
 * Everything is driven through springs, so nothing starts, stops or turns at once.
 */
import * as THREE from 'three';

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** a slow wander between -1 and 1 that never repeats */
export const wander = (t: number, seed: number) => (Math.sin(t + seed * 6.3) + Math.sin(t * 1.618 + seed * 11.7) * 0.7 + Math.sin(t * 0.414 + seed * 3.1) * 0.8) / 2.5;

export class Spring {
  x = 0;
  v = 0;
  /** `hz`: how quick, `rest`: 1 settles without going past, less goes past and comes back */
  constructor(private readonly hz: number, private readonly rest: number) {}
  to(target: number, dt: number, hz = this.hz) {
    const w = Math.PI * 2 * hz, n = Math.max(1, Math.ceil(dt * 120)), h = Math.min(dt, 0.1) / n;
    for (let i = 0; i < n; i++) {
      this.v += (w * w * (target - this.x) - 2 * this.rest * w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v = new THREE.Vector3();
/** how something is turned in the world, from the joints themselves: bringing the matrices of everything above it up to date each time costs ten times as much */
export function worldTurn(o: THREE.Object3D, out: THREE.Quaternion) {
  out.copy(o.quaternion);
  for (let p = o.parent; p; p = p.parent) out.premultiply(p.quaternion);
  return out;
}
/** rotate a bone about a world-space axis (keeps its parent) */
export function turnBone(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  if (Math.abs(angle) < 1e-4) return;
  const parentQ = worldTurn(bone.parent!, _q1);
  const world = _q2.copy(parentQ).multiply(bone.quaternion);
  // (an axis a little longer or shorter than one would leave a joint that is no longer a pure turn: everything after it goes askew)
  world.premultiply(_q3.setFromAxisAngle(axis, angle).normalize());
  bone.quaternion.copy(parentQ.invert().multiply(world)).normalize();
}

/** a hand's place from its shoulder, in arm's lengths (forward, up, out), how far it is the hand's own work (not the clip's), and how fast it goes up (m/s) */
export interface HandAt { side: number; w: number; fwd: number; up: number; out: number; vy: number }

export interface Now {
  /** 0..1: how much of this there is (none of it in a pause but breathing and looking) */
  energy: number;
  /** standing with both feet on the floor: the weight can be shifted */
  stands: boolean;
  hands: HandAt[];
  /** seconds until they sing, and whether they do now */
  next: number;
  sings: boolean;
  /** where there is something to look at: the hands' own work, and somebody else on the stage (radians from straight ahead; down is positive) */
  work?: { yaw: number; pitch: number; much: number };
  mate?: { yaw: number; pitch: number };
  /** somebody they are with now: the eyes stay there */
  at?: { yaw: number; pitch: number };
  /** how freely the head may turn: 1 altogether, 0 not at all (the lips stay on a fixed mic) */
  free: number;
}

export class Life {
  /** metres the hips are over to their left, and which leg carries them */
  readonly shift = new Spring(0.75, 0.9);
  private readonly hip = new Spring(0.75, 0.8);
  private readonly turn = new Spring(1.5, 0.55);
  private readonly tilt = new Spring(1.4, 0.55);
  private readonly bow = new Spring(2.2, 0.5);
  private readonly air = new Spring(1.1, 0.9);
  private readonly yaw = new Spring(1.25, 0.82);
  private readonly pitch = new Spring(1.25, 0.82);
  private readonly cock = new Spring(0.8, 0.8);
  private readonly chest = new Spring(0.6, 0.95);
  /** where the eyes go, from where the head points now (radians, up is positive) */
  readonly eyes = { x: 0, y: 0, moved: 0 };
  leg = 1;
  private legUntil = 0;
  private look = { yaw: 0, pitch: 0.12, cock: 0, until: -1 };
  private n = 0;
  private blown = 0;
  /** how much of the head follows the eyes, as it goes from one thing to the next */
  private held = 0;
  private lent = 1;

  constructor(readonly seed: number) {}

  /** the beat as they feel it: a little behind, and never by the same amount (beats) */
  behind(time: number, bpm: number) {
    return ((0.008 + 0.032 * hash(this.seed * 5.1) + 0.011 * wander(time * 0.55, this.seed)) * bpm) / 60;
  }
  /** how hard they take this beat (about 1), and how far they are into it: quickly down onto it, slowly up again (1 on the beat) */
  strength(beatT: number, hit?: (beat: number) => number) {
    const k = Math.floor(beatT + 0.3);
    return (k % 2 ? 1.08 : 0.86) * (0.68 + 0.6 * hash(k * 1.37 + this.seed)) * (hit ? 0.72 + 0.56 * hit(k) : 1);
  }
  pulse(beatT: number, hit?: (beat: number) => number) {
    const p = (((beatT + 0.3) % 1) + 1) % 1, s = THREE.MathUtils.smoothstep;
    return this.strength(beatT, hit) * s(p, 0, 0.34) * (1 - s(p, 0.34, 1));
  }

  /** work out this moment */
  step(dt: number, time: number, now: Now) {
    const E = now.energy, s = this.seed;
    this.lent = 1 - Math.exp(-5 * dt);
    // ---- weight
    if (time > this.legUntil || this.legUntil - time > 20) {
      const i = ++this.n + s * 17;
      this.leg = -this.leg;
      this.legUntil = time + (1.6 + 5.5 * hash(i)) * (1.25 - 0.5 * E);
    }
    const on = now.stands ? 1 : 0;
    this.shift.to(on * (this.leg * (0.022 + 0.014 * hash(s + 2)) + 0.007 * wander(time * 0.9, s + 1)), dt);
    this.hip.to(on * this.leg * (0.03 + 0.025 * hash(s + 3)), dt);
    // ---- the chest goes with the hands
    let turn = 0, tilt = 0, bow = 0;
    for (const h of now.hands) {
      const reach = h.w * Math.max(0, h.fwd - 0.4), high = h.w * Math.max(0, h.up);
      turn -= h.side * (0.34 * reach - 0.1 * h.w * Math.max(0, h.out - 0.35));
      tilt += h.side * (0.2 * high + 0.07 * h.w * Math.max(0, h.out - 0.4));
      bow += 0.1 * reach - 0.07 * high - 0.028 * h.w * THREE.MathUtils.clamp(h.vy, -2.5, 2.5);
    }
    this.turn.to(turn + 0.025 * wander(time * 0.7, s + 4), dt);
    this.tilt.to(tilt + 0.012 * wander(time * 0.8, s + 5), dt);
    this.bow.to(bow + 0.012 * wander(time * 0.6, s + 6), dt);
    // ---- breath: in just before a line, out along it; else slowly in and out
    this.blown = now.sings ? Math.min(1, this.blown + dt * 0.3) : Math.max(0, this.blown - dt * 1.5);
    const rest = 0.45 + (0.35 + 0.25 * E) * Math.sin(time * (1.5 + 0.9 * E) + s * 9);
    this.air.to(now.next < 0.6 && !now.sings ? 1.35 : now.sings ? 0.9 - this.blown : rest, dt, now.next < 0.6 ? 1.6 : 1.1);
    // ---- the eyes find someone, then the head goes there, then the shoulders
    const L = this.look;
    if (now.at) {
      if (Math.abs(L.yaw - now.at.yaw) + Math.abs(L.pitch - now.at.pitch) > 0.2) this.eyes.moved = time;
      Object.assign(L, now.at, { until: time + 0.4, cock: 0.05 * Math.sign(now.at.yaw) });
    }
    if (time > L.until || L.until - time > 12) {
      const i = ++this.n * 1.7 + s * 23, r = hash(i), w = now.work?.much ?? 0, mate = now.mate ? 0.2 : 0;
      L.until = time + 0.8 + (now.sings ? 2 : 3.2) * hash(i + 0.31) ** 1.4;
      L.cock = (hash(i + 0.53) - 0.5) * 0.2;
      if (now.work && r < w) {
        L.yaw = now.work.yaw + (hash(i + 0.7) - 0.5) * 0.12;
        L.pitch = now.work.pitch;
      } else if (now.mate && r < w + mate) {
        L.yaw = THREE.MathUtils.clamp(now.mate.yaw, -1.05, 1.05);
        L.pitch = now.mate.pitch;
        L.until = time + 0.7 + 1.3 * hash(i + 0.41);
      } else {
        // a face in the crowd: mostly near the middle, now and then far out to a side, sometimes the front row
        const x = hash(i + 0.7) * 2 - 1;
        L.yaw = 0.85 * x * Math.abs(x) ** 0.6;
        L.pitch = 0.03 + 0.27 * hash(i + 0.9) ** 2;
      }
      this.eyes.moved = time;
    }
    const yaw = L.yaw * now.free, pitch = L.pitch * (0.35 + 0.65 * now.free);
    this.yaw.to(yaw * 0.86, dt);
    this.pitch.to(pitch, dt);
    this.cock.to(L.cock * now.free - 0.4 * this.tilt.x, dt);
    this.chest.to(yaw * 0.24, dt);
    this.eyes.x = THREE.MathUtils.clamp(yaw - this.yaw.x, -0.42, 0.42);
    this.eyes.y = THREE.MathUtils.clamp(this.pitch.x - pitch, -0.25, 0.25);
  }

  /**
   * Put it on the back, the collarbones and the head. `right` and `ahead`: the body's own axes in the world (the axis
   * from ear to ear, towards their left, and the way they face); `face`: the way the face points on the head bone;
   * `turned`: how far they are turned from straight ahead; `hold`: how much of the head is ours (the rest is the clip's).
   */
  wear(b: { waist: THREE.Object3D; chest: THREE.Object3D; collars: THREE.Object3D[]; head: THREE.Object3D }, right: THREE.Vector3, ahead: THREE.Vector3, face: THREE.Vector3, turned: number, hold: number) {
    const up = _up;
    this.held += (hold - this.held) * this.lent;
    // the hips tip to the side the weight is on; the back brings the shoulders level again, and a little past it
    turnBone(b.waist, ahead, this.tilt.x * 0.5 - this.hip.x * 1.35);
    turnBone(b.waist, right, this.bow.x * 0.5);
    turnBone(b.waist, up, (this.turn.x + this.chest.x) * 0.5);
    turnBone(b.chest, ahead, this.tilt.x * 0.5);
    turnBone(b.chest, right, this.bow.x * 0.5 - 0.035 * this.air.x);
    turnBone(b.chest, up, (this.turn.x + this.chest.x) * 0.5);
    turnBone(b.collars[0], ahead, 0.035 * this.air.x);
    turnBone(b.collars[1], ahead, -0.035 * this.air.x);
    // the head: most of the way to where they look, from wherever the clip has it
    const is = _v.copy(face).applyQuaternion(worldTurn(b.head, _q3)).normalize();
    let yaw = Math.atan2(is.x, is.z) - turned;
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    const pitch = -Math.asin(THREE.MathUtils.clamp(is.y, -1, 1));
    turnBone(b.head, up, THREE.MathUtils.clamp((this.yaw.x - yaw) * this.held, -1.1, 1.1));
    turnBone(b.head, right, THREE.MathUtils.clamp((this.pitch.x - pitch) * this.held, -0.7, 0.7));
    turnBone(b.head, ahead, this.cock.x);
  }
  /** how far the hips are tipped (radians, the left side up) */
  get hips() { return this.hip.x; }
}
const _up = new THREE.Vector3(0, 1, 0);
