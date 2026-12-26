/**
 * Hands and forearms, for everyone on stage.
 *  - What a hand can look like (HandPose), measured from each character's own resting hand, and how the fingers get
 *    there: each at its own speed, never quite still.
 *  - The forearm turns with the hand along its whole length (three extra bones a side, as in Unreal's mannequin),
 *    not all at once in the wrist, which would wring the sleeve or tear the skin open.
 *  - A wrist only bends as far as one does; where the hand is tied to something, the elbow gives way instead.
 */
import * as THREE from 'three';
import { turnBone, wander, worldTurn } from './life';

/** relaxed as in the clip, closed round a stick or mic, holding a pick, on the strings, and what a free hand shows */
export type HandPose = 'open' | 'fist' | 'pick' | 'fret' | 'point' | 'relax' | 'flat' | 'two' | 'horns' | 'pinch';
type Joint = { bone: THREE.Object3D; now: THREE.Quaternion; finger: number } & Record<HandPose, THREE.Quaternion>;
export interface HandShape {
  /** the hand's own axes (in the hand bone's frame): which way its fingers point and its palm faces */
  fingers: THREE.Vector3;
  palm: THREE.Vector3;
  /** across the palm, from the little finger to the index finger */
  across: THREE.Vector3;
  /** where the middle of a held mic or stick lies (in the hand bone's frame) */
  grip: THREE.Vector3;
  /** what touches a knob (finger and thumb together) or a platter (the finger pads), there too */
  touch: { pinch: THREE.Vector3; flat: THREE.Vector3 };
  /** every finger and thumb joint, with each pose; `finger`: 0 index .. 3 little, 4 thumb */
  joints: Joint[];
}

/** how a closed hand sits: the held thing's distance along the hand and out from the palm bone, and the finger bends */
const GRIP = { along: 0.86, out: 0.03, fist: [1.2, 1.5, 0.9], pick: [0.5, 0.75, 0.4], fret: [0.3, 1.0, 0.55] };
/** how far each finger is bent at its three joints, and out to the side (towards the index finger), radians */
type Bends = [knuckle: number, middle: number, end: number, out: number][];
const STRAIGHT: Bends[number] = [0.02, 0.08, 0.04, 0], SHUT: Bends[number] = [1.3, 1.55, 0.9, 0];
const SHAPES: Record<'relax' | 'flat' | 'two' | 'horns' | 'pinch', Bends> = {
  relax: [[0.2, 0.32, 0.16, 0.05], [0.32, 0.44, 0.22, 0.01], [0.42, 0.52, 0.26, -0.03], [0.46, 0.5, 0.26, -0.1]],
  flat: [[-0.04, 0.1, 0.05, 0.13], [0.03, 0.12, 0.06, 0.02], [0.05, 0.14, 0.07, -0.08], [0.02, 0.16, 0.08, -0.22]],
  two: [[...STRAIGHT.slice(0, 3), 0.1] as Bends[number], [...STRAIGHT.slice(0, 3), -0.06] as Bends[number], SHUT, SHUT],
  horns: [STRAIGHT, SHUT, SHUT, [0.02, 0.1, 0.05, -0.12]],
  // the tips of thumb and index finger together, the others loose: for picking a word out
  pinch: [[0.72, 0.92, 0.42, 0], [0.42, 0.5, 0.25, -0.02], [0.3, 0.42, 0.22, -0.07], [0.2, 0.36, 0.2, -0.16]],
};

const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _e = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3(), _f = new THREE.Vector3(), _c = new THREE.Vector3();

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
/** rotation taking the axis pair (f, n) to world directions (F, N) */
export function frame(f: THREE.Vector3, n: THREE.Vector3, out: THREE.Matrix4) {
  _y.copy(f).normalize();
  _z.copy(n).addScaledVector(_y, -n.dot(_y)).normalize();
  return out.makeBasis(_x.crossVectors(_y, _z), _y, _z);
}

/** Turn a hand so its fingers point along `fingers` with the palm facing `palm` (world directions). */
export function turnHand(arm: HandShape & { hand: THREE.Object3D }, fingers: THREE.Vector3, palm: THREE.Vector3) {
  frame(arm.fingers, arm.palm, _m1).transpose();
  frame(fingers, palm, _m2).multiply(_m1);
  arm.hand.parent!.getWorldQuaternion(_q1).invert();
  arm.hand.quaternion.copy(_q1.multiply(_q2.setFromRotationMatrix(_m2)));
}

/** A hand's axes and finger poses, measured from the character's resting pose (hand flat, fingers straight). */
export function measureHand(hand: THREE.Bone, pre: string, side: number): HandShape {
  const find = (n: string) => hand.getObjectByName(`${pre}Hand${n}`);
  const inHand = (o: THREE.Object3D) => hand.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
  const mid = find('Middle1'), idx = find('Index1'), pinky = find('Pinky1');
  if (!mid || !idx || !pinky) return { fingers: new THREE.Vector3(0, 1, 0), palm: new THREE.Vector3(0, 0, 1), across: new THREE.Vector3(1, 0, 0), grip: new THREE.Vector3(0, 0.08, 0.03), touch: { pinch: new THREE.Vector3(0, 0.12, 0.05), flat: new THREE.Vector3(0, 0.15, 0.01) }, joints: [] };
  const fingers = inHand(mid).normalize();
  const across = inHand(idx).sub(inHand(pinky));
  across.addScaledVector(fingers, -across.dot(fingers)).normalize();
  const palm = new THREE.Vector3().crossVectors(fingers, across).multiplyScalar(side).normalize();
  const knuckles = inHand(idx).add(inHand(pinky)).multiplyScalar(0.5);
  const grip = knuckles.clone().multiplyScalar(GRIP.along).addScaledVector(palm, GRIP.out);
  const bend = new THREE.Vector3().crossVectors(fingers, palm).normalize(), aside = new THREE.Vector3().crossVectors(fingers, across).normalize();
  const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
  const joints: Joint[] = [], touch = { pinch: grip.clone(), flat: grip.clone() };
  const add = (bone: THREE.Object3D, finger: number) => {
    const q = bone.quaternion, c = () => q.clone();
    joints.push({ bone, finger, now: c(), open: c(), fist: c(), pick: c(), fret: c(), point: c(), relax: c(), flat: c(), two: c(), horns: c(), pinch: c() });
    return joints[joints.length - 1];
  };
  // knuckle, middle and end joint (radians)
  ['Index', 'Middle', 'Ring', 'Pinky'].forEach((name, finger) => {
    for (let k = 0; k < 3; k++) {
      const bone = find(name + (k + 1));
      if (!bone) continue;
      // the bend axis as seen by this joint's parent (it stays put as the finger curls)
      const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      const axis = bend.clone().applyQuaternion(handQ).applyQuaternion(parentQ), out = aside.clone().applyQuaternion(handQ).applyQuaternion(parentQ);
      const j = add(bone, finger);
      for (const pose of ['fist', 'pick', 'fret'] as const) j[pose].premultiply(_q1.setFromAxisAngle(axis, GRIP[pose][k]));
      j.point.premultiply(_q1.setFromAxisAngle(axis, finger === 0 ? 0.1 : GRIP.fist[k]));
      for (const [pose, bends] of Object.entries(SHAPES) as [keyof typeof SHAPES, Bends][]) {
        j[pose].premultiply(_q1.setFromAxisAngle(axis, bends[finger][k]));
        if (!k) j[pose].premultiply(_q1.setFromAxisAngle(out, bends[finger][3]));
      }
    }
  });
  // the thumb closes over what's held (fist), onto the tip of the index finger (pick, pinch), or behind the neck (fret)
  const thumb = [1, 2, 3].map((k) => find('Thumb' + k)).filter((b): b is THREE.Object3D => !!b);
  if (thumb.length === 3) {
    const own = thumb.map((b) => add(b, 4));
    const index3 = find('Index3')!, index2 = find('Index2')!, middle2 = find('Middle2')!;
    const tipOf = (a: THREE.Object3D, b: THREE.Object3D, len: number) => {
      const p = inHand(a), q = inHand(b);
      return q.addScaledVector(q.clone().sub(p).normalize(), len);
    };
    for (const j of joints) j.bone.quaternion.copy(j.flat);
    hand.updateMatrixWorld(true);
    touch.flat.copy(tipOf(middle2, find('Middle3')!, 0.014)).addScaledVector(palm, 0.008);
    for (const pose of ['fist', 'pick', 'fret', 'pinch', 'two', 'horns'] as const) {
      for (const j of joints) j.bone.quaternion.copy(own.includes(j) ? j.open : j[pose]);
      hand.updateMatrixWorld(true);
      if (pose === 'pinch') touch.pinch.copy(tipOf(index2, index3, 0.02)).addScaledVector(palm, 0.006);
      const target = pose === 'fist' ? grip.clone().addScaledVector(palm, 0.02).addScaledVector(fingers, -0.004).addScaledVector(across, 0.03)
        : pose === 'pick' || pose === 'pinch' ? tipOf(index2, index3, 0.02).addScaledVector(fingers, pose === 'pick' ? -0.012 : 0)
        : pose === 'fret' ? knuckles.clone().addScaledVector(palm, 0.058).addScaledVector(fingers, -0.012)
        // (over the fingers that are folded away)
        : inHand(middle2).addScaledVector(palm, 0.016).addScaledVector(across, pose === 'two' ? -0.02 : 0);
      // each joint in turn swings the tip towards the target, no further than a thumb bends
      const limit = [0.95, 0.75, 0.9];
      for (let round = 0; round < 8; round++)
        for (let k = 2; k >= 0; k--) {
          const at = inHand(thumb[k]);
          const tip = tipOf(thumb[1], thumb[2], 0.027).sub(at).normalize(), goal = target.clone().sub(at).normalize();
          const parentQ = thumb[k].parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(handQ);
          const turn = new THREE.Quaternion().setFromUnitVectors(tip.applyQuaternion(parentQ), goal.applyQuaternion(parentQ));
          thumb[k].quaternion.premultiply(turn);
          const off = thumb[k].quaternion.angleTo(own[k].open);
          if (off > limit[k]) thumb[k].quaternion.copy(own[k].open.clone().slerp(thumb[k].quaternion, limit[k] / off));
          hand.updateMatrixWorld(true);
        }
      thumb.forEach((b, k) => own[k][pose].copy(b.quaternion));
      if (pose === 'fist') thumb.forEach((b, k) => own[k].point.copy(b.quaternion));
    }
    // (a loose thumb lies a little in towards the hand)
    own.forEach((j) => j.relax.slerp(j.fist, 0.22));
    for (const j of joints) j.bone.quaternion.copy(j.open);
    hand.updateMatrixWorld(true);
  }
  return { fingers, palm, across, grip, touch, joints };
}

/** how quickly each finger gets where it's going: the little finger last */
const QUICK = [17, 15, 13, 11.5, 15];
/** these hold something: the fingers stay on it */
const HOLDS = new Set<HandPose>(['fist', 'pick', 'fret']);
/**
 * Bring the fingers to a pose. `vary`: how far each finger (0 index .. 3 little, 4 thumb) goes from there towards `other`.
 * `clock`: seconds, for a free hand, which is never flat or still: every finger moves a little by itself.
 */
export function setFingers(arm: { joints: Joint[]; side: number }, pose: HandPose, dt: number, clock: number, vary?: (finger: number) => number, other: HandPose = 'relax') {
  for (const j of arm.joints) {
    _q1.copy(j[pose]);
    if (vary) _q1.slerp(j[other], vary(j.finger));
    if (!HOLDS.has(pose)) _q1.slerp(j.fist, 0.05 + 0.055 * (1 + wander(clock * 0.8, j.finger * 0.37 + arm.side)));
    j.bone.quaternion.copy(j.now.slerp(_q1, 1 - Math.exp(-(HOLDS.has(pose) ? 16 : QUICK[j.finger]) * dt)));
  }
}

// ---- the forearm turns with the hand ----------------------------------------------------------

const SHARE = [1 / 3, 2 / 3, 1];
/** (hair and hats don't) */
function usesBone(g: THREE.BufferGeometry, bones: number[]) {
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (bones.includes(si.getComponent(i, k)) && sw.getComponent(i, k) > 0) return true;
  return false;
}
const spread = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** how thick a bare forearm is, elbow to wrist (metres from its middle) */
const BARE = [0.05, 0.048, 0.044, 0.038, 0.034, 0.031, 0.029, 0.029];
/** A sleeve that has been painted as skin is still as wide as a sleeve: drawn in to an arm's own size. `from`: elbow, `by`: how far along (0..1 at the wrist) a point is. */
function drawIn(pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, points: { i: number; t: number; off: THREE.Vector3 }[], size: number, toMesh: THREE.Matrix4, at: (t: number) => THREE.Vector3) {
  const n = BARE.length, mid = BARE.map(() => new THREE.Vector3()), r = BARE.map(() => 0), many = BARE.map(() => 0), slot = (t: number) => THREE.MathUtils.clamp(Math.round(t * (n - 1)), 0, n - 1);
  for (const p of points) { mid[slot(p.t)].add(p.off); many[slot(p.t)]++; }
  mid.forEach((m, k) => many[k] && m.divideScalar(many[k]));
  for (const p of points) r[slot(p.t)] += p.off.distanceTo(mid[slot(p.t)]) / many[slot(p.t)];
  // (where there happen to be no points, as beside it)
  const k = r.map((x, i) => Math.min(1, (BARE[i] * size) / (x || r[i - 1] || r[i + 1] || 1)));
  for (const { i, t, off } of points) {
    const x = THREE.MathUtils.clamp(t, 0, 1) * (n - 1), a = Math.min(n - 2, Math.floor(x)), u = x - a, c = _c.copy(many[a] ? mid[a] : mid[a + 1]).lerp(many[a + 1] ? mid[a + 1] : mid[a], u);
    const thin = 1 - (1 - (k[a] + (k[a + 1] - k[a]) * u)) * THREE.MathUtils.smoothstep(t, -0.05, 0.22);
    _v.copy(off).sub(c).multiplyScalar(thin).add(c).add(at(t)).applyMatrix4(toMesh);
    pos.setXYZ(i, _v.x, _v.y, _v.z);
  }
}
/** Gives a character extra bones along both halves of each arm and shares its skin out over them. Before any clip plays; once per clone. `bare`: the sleeves are painted as skin. */
export function addTwistBones(model: THREE.Object3D, bare = false) {
  const extra: THREE.Bone[] = [];
  model.traverse((o) => {
    if (!(o as THREE.Bone).isBone || !/^(Left|Right)(Fore)?Arm$/.test(o.name) || o.getObjectByName(`${o.name}Twist0`)) return;
    for (let i = 0; i < SHARE.length; i++) extra.push(Object.assign(new THREE.Bone(), { name: `${o.name}Twist${i}` }));
    o.add(...extra.slice(-SHARE.length));
  });
  if (!extra.length) return;
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const { bones, boneInverses } = m.skeleton, n = bones.length;
    const parts = ['LeftForeArm', 'RightForeArm', 'LeftArm', 'RightArm'].map((s) => bones.findIndex((b) => b.name === s));
    if (parts.some((i) => i < 0) || !usesBone(m.geometry, parts)) return;
    const added = extra.map((b) => [b, boneInverses[bones.indexOf(b.parent as THREE.Bone)]] as const);
    m.bind(new THREE.Skeleton([...bones, ...added.map(([b]) => b)], [...boneInverses, ...added.map(([, i]) => i.clone())]), m.bindMatrix);
    let g = spread.get(m.geometry);
    if (!g) {
      g = m.geometry.clone();
      let pos = g.getAttribute('position');
      const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
      if (bare) {
        // (the points come in whole numbers: they need room for new places)
        const P = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = pos.getComponent(i, c);
        pos = new THREE.BufferAttribute(P, 3);
        g.setAttribute('position', pos);
      }
      const J = new Uint16Array(pos.count * 4), W = new Float32Array(pos.count * 4);
      const along = parts.map((f) => {
        const h = bones.findIndex((b) => b.name === (/Fore/.test(bones[f].name) ? bones[f].name.replace('ForeArm', 'Hand') : bones[f].name.replace('Arm', 'ForeArm'))), at = (i: number) => new THREE.Vector3().setFromMatrixPosition(boneInverses[i].clone().invert());
        const from = at(f), to = at(h).sub(from);
        return { f, from, by: to.divideScalar(to.lengthSq()), first: n + extra.findIndex((b) => b.parent === bones[f]) };
      });
      if (bare) for (const { f, from, by } of along.slice(0, 2)) {
        const len = 1 / by.length(), hand = bones.findIndex((b) => b.name === bones[f].name.replace('ForeArm', 'Hand')), points: Parameters<typeof drawIn>[1] = [];
        for (let i = 0; i < pos.count; i++) {
          let w = 0;
          for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === f || si.getComponent(i, k) === hand) w += sw.getComponent(i, k);
          const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).sub(from), t = p.dot(by);
          if (w > 0.4 && t > -0.05 && t < 1.02) points.push({ i, t, off: p.addScaledVector(by, -t * len * len) });
        }
        // (these models count in units of their own)
        drawIn(pos, points, len / bones[f].getWorldPosition(new THREE.Vector3()).distanceTo(bones[hand].getWorldPosition(_w)), m.bindMatrix.clone().invert(), (t) => _p.copy(by).multiplyScalar(t * len * len).add(from));
      }
      for (let i = 0; i < pos.count; i++) {
        const has: [bone: number, share: number][] = [];
        for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0) has.push([si.getComponent(i, k), sw.getComponent(i, k)]);
        for (const { f, from, by, first } of along) {
          const k = has.findIndex(([b]) => b === f);
          if (k < 0) continue;
          _v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).sub(from);
          // from the elbow, which only bends, to the wrist; and from the shoulder to the elbow
          const u = THREE.MathUtils.clamp((_v.dot(by) - 0.12) / 0.8, 0, 1) * SHARE.length, a = Math.min(SHARE.length - 1, Math.floor(u)), t = u - a, w = has[k][1];
          has.splice(k, 1);
          if (t < 1) has.push([a ? first + a - 1 : f, w * (1 - t)]);
          if (t > 0) has.push([first + a, w * t]);
        }
        has.sort((x, y) => y[1] - x[1]);
        const all = has.slice(0, 4).reduce((s, x) => s + x[1], 0) || 1;
        has.slice(0, 4).forEach(([b, w], k) => { J[i * 4 + k] = b; W[i * 4 + k] = w / all; });
      }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
      spread.set(m.geometry, g);
      spread.set(g, g);
    }
    m.geometry = g;
  });
}

export interface Forearm { twist: THREE.Object3D[]; rest: THREE.Quaternion; axis: THREE.Vector3; side: number; /** how far it's turned now */ last: number }
/** the extra bones of an arm and how its hand sits at rest (before any clip plays) */
export function forearmOf(fore: THREE.Object3D, hand: THREE.Object3D, side: number): Forearm {
  return { twist: SHARE.map((_, i) => fore.getObjectByName(`${fore.name}Twist${i}`)).filter((b): b is THREE.Object3D => !!b), rest: hand.quaternion.clone().invert(), axis: hand.position.clone().normalize(), side, last: 0 };
}
/** how far a hand is turned about its forearm from where it is at rest (palm down): negative is palm up, on the left */
export function twistOf(x: Forearm, hand: THREE.Object3D): number {
  _q1.copy(hand.quaternion).multiply(x.rest);
  let a = 2 * Math.atan2(_v.set(_q1.x, _q1.y, _q1.z).dot(x.axis), _q1.w);
  // (none is turned as far as half round, and where one comes near that it stays with the way it went)
  const middle = 0, late = 0.7;
  while (a > middle + Math.PI) a -= 2 * Math.PI;
  while (a < middle - Math.PI) a += 2 * Math.PI;
  if (a - x.last > Math.PI && a - 2 * Math.PI > middle - Math.PI - late) a -= 2 * Math.PI;
  else if (x.last - a > Math.PI && a + 2 * Math.PI < middle + Math.PI + late) a += 2 * Math.PI;
  return a;
}
/** Last of all, when the hands are where they'll be. */
export function twistForearm(x: Forearm, hand: THREE.Object3D, dt: number) {
  if (!x.twist.length) return;
  // (at an arm's speed, also when it does have to go round)
  const a = x.last += THREE.MathUtils.clamp(twistOf(x, hand) - x.last, -TURNS * dt, TURNS * dt);
  x.twist.forEach((b, i) => b.quaternion.setFromAxisAngle(x.axis, a * SHARE[i]));
}

// ---- wrists -------------------------------------------------------------------------------------

/** the fastest a hand turns, radians a second */
export const TURNS = 16;
/** a wrist bends this far, up and down and to either side (radians) */
const BENDS = 0.92, SIDEWAYS = 0.4, ROUND = 1.6;
/** A hand goes no further than its wrist and its forearm do (`ease`: a hand that holds nothing goes only so far of that). Did it have to give? */
export function limitWrist(arm: { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; side: number } & HandShape, ease = 1): boolean {
  const { fore, hand } = arm, h: HandShape = arm;
  let gave = false;
  // round the forearm, from a handshake: palm down or palm up and no further (a straight arm turns in the shoulder as well)
  const E = _p.setFromMatrixPosition(fore.matrixWorld), U = _h1.setFromMatrixPosition(arm.upper.matrixWorld).sub(E).negate().normalize(), F = _h2.setFromMatrixPosition(hand.matrixWorld).sub(E).normalize();
  const free = 1.5 * (1 - THREE.MathUtils.smoothstep(Math.sqrt(Math.max(0, 1 - U.dot(F) ** 2)), 0.1, 0.5)), t = turnOf(U, F, _v.copy(h.across).applyQuaternion(worldTurn(hand, _q1)), arm.side), over = Math.abs(t) - ROUND - free;
  if (over > 1e-3) {
    // (what is over by most of the way round is nearer the other way)
    turnBone(hand, F, -arm.side * Math.sign(t) * over);
    hand.updateMatrix();
    hand.matrixWorld.multiplyMatrices(hand.parent!.matrixWorld, hand.matrix);
    gave = true;
  }
  worldTurn(hand, _q1);
  worldTurn(fore, _q2);
  // the forearm as the hand sees it: which way it comes in, in the hand's own frame
  const at = _u.copy(hand.position).normalize().applyQuaternion(_q2).applyQuaternion(_q3.copy(_q1).invert());
  const along = at.dot(h.fingers), up = Math.atan2(at.dot(h.palm), along), aside = Math.atan2(at.dot(h.across), Math.hypot(along, at.dot(h.palm)));
  const u = THREE.MathUtils.clamp(up, -BENDS * ease, BENDS * ease), s = THREE.MathUtils.clamp(aside, -SIDEWAYS * ease, SIDEWAYS * ease);
  if (Math.abs(u - up) + Math.abs(s - aside) < 1e-3) return gave;
  const want = _w.copy(h.fingers).multiplyScalar(Math.cos(s) * Math.cos(u)).addScaledVector(h.palm, Math.cos(s) * Math.sin(u)).addScaledVector(h.across, Math.sin(s));
  // turn the hand so that the forearm comes in along `want`
  hand.quaternion.multiply(_q3.setFromUnitVectors(want, at));
  return true;
}

/** brings only an arm's own three joints up to date: with the fingers and all it would be ten times the work, and nobody looks at those before the picture is drawn */
export function link(arm: { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D }) {
  for (const o of [arm.upper, arm.fore, arm.hand]) {
    o.updateMatrix();
    o.matrixWorld.multiplyMatrices(o.parent!.matrixWorld, o.matrix);
  }
}

/**
 * An elbow is a hinge: it bends one way only, towards its pit. The arms here are aimed by turning each half the shortest way,
 * which leaves that to chance; this is where the two halves are turned about themselves so that the elbow bends as it should,
 * and what the hand is turned beyond that goes into the forearm.
 */
export interface Elbow {
  /** in each half's own frame: along it, and to the side of the pit */
  u: THREE.Vector3; f: THREE.Vector3; pu: THREE.Vector3; pf: THREE.Vector3;
  /** where the pit faces now (seen from the body), and how far the upper arm is turned for it */
  pit: THREE.Vector3; roll: number; set: boolean;
  twist: THREE.Object3D[];
  side: number;
}
/** measured from the resting pose: arms out, palms down, pits to the front (`front`, world) */
export function elbowOf(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, side: number, front: THREE.Vector3): Elbow {
  const u = fore.position.clone().normalize(), f = hand.position.clone().normalize();
  const pit = (bone: THREE.Object3D, along: THREE.Vector3) => { const p = front.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert()); return p.addScaledVector(along, -p.dot(along)).normalize(); };
  return { u, f, pu: pit(upper, u), pf: pit(fore, f), pit: new THREE.Vector3(), roll: 0, set: false, side, twist: SHARE.map((_, i) => upper.getObjectByName(`${upper.name}Twist${i}`)).filter((b): b is THREE.Object3D => !!b) };
}
const _h1 = new THREE.Vector3(), _h2 = new THREE.Vector3(), _h3 = new THREE.Vector3(), _h4 = new THREE.Vector3(), _h5 = new THREE.Vector3(), _hq = new THREE.Quaternion(), _hb = new THREE.Quaternion();
/** how far it is from `a` to `b` round `axis` (radians) */
const round = (axis: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(_h5.crossVectors(a, b).dot(axis), a.dot(b) - a.dot(axis) * b.dot(axis));
/**
 * How far a hand is turned about the forearm from a handshake: 90 degrees palm down (more than that no arm does), -90 palm up.
 * `U`, `F`: along the upper arm and the forearm; `A`: from little finger to index finger.
 */
export function turnOf(U: THREE.Vector3, F: THREE.Vector3, A: THREE.Vector3, side: number) {
  return side * round(F, _h4.copy(F).multiplyScalar(U.dot(F)).sub(U), A);
}
/** When the hand is where it will be, `body`: how the player stands (world). */
export function bendElbow(arm: { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D } & HandShape, e: Elbow, body: THREE.Quaternion, dt: number) {
  arm.upper.parent!.updateWorldMatrix(true, false);
  link(arm);
  const E = _p.setFromMatrixPosition(arm.fore.matrixWorld), U = _h1.setFromMatrixPosition(arm.upper.matrixWorld).sub(E).negate().normalize(), F = _h2.setFromMatrixPosition(arm.hand.matrixWorld).sub(E).normalize();
  // the pit is on the side the upper arm comes from; of a straight arm nobody can tell, so there it stays as it was
  const pit = _h3.copy(F).multiplyScalar(U.dot(F)).sub(U), sure = THREE.MathUtils.smoothstep(pit.length(), 0.1, 0.4);
  const is = worldTurn(arm.fore, _hq), was = _u;
  if (e.set) was.copy(e.pit).applyQuaternion(body);
  else was.copy(e.pf).applyQuaternion(is);
  was.addScaledVector(F, -was.dot(F));
  if (was.lengthSq() < 0.01) was.copy(e.pf).applyQuaternion(is);
  was.normalize();
  let by = sure > 0 ? round(F, was, pit) * (dt > 0 && e.set ? 1 - Math.pow(1 - sure, 60 * dt) : 1) : 0;
  // ... unless the hand is turned further than a forearm goes: then the whole arm turns with it
  const over = round(F, was, _v.copy(arm.across).applyQuaternion(worldTurn(arm.hand, _hb))) - by;
  if (sure < 1 && Math.abs(over) > 1.4) by += (over - Math.sign(over) * 1.4) * (1 - sure);
  if (e.set && dt > 0) by = THREE.MathUtils.clamp(by, -TURNS * dt, TURNS * dt);
  was.applyAxisAngle(F, by);
  e.pit.copy(was).applyQuaternion(_hb.copy(body).invert());
  const turn = round(F, _v.copy(e.pf).applyQuaternion(is), was);
  arm.fore.quaternion.multiply(_hb.setFromAxisAngle(e.f, turn));
  arm.hand.quaternion.premultiply(_hb.setFromAxisAngle(e.f, -turn));
  // the upper arm: nothing at the shoulder, all of it at the elbow
  const up = _v.crossVectors(_e.crossVectors(F, was), U).normalize();
  let roll = round(U, _w.copy(e.pu).applyQuaternion(worldTurn(arm.upper, _hb)), up);
  if (e.set) {
    roll += 2 * Math.PI * Math.round((e.roll - roll) / (2 * Math.PI));
    // (nobody is wound up)
    if (Math.abs(roll) > 3.6) roll -= 2 * Math.PI * Math.sign(roll);
  }
  e.roll += e.set && dt > 0 ? THREE.MathUtils.clamp(roll - e.roll, -TURNS * dt, TURNS * dt) : roll - e.roll;
  e.set = true;
  e.twist.forEach((b, i) => b.quaternion.setFromAxisAngle(e.u, e.roll * SHARE[i]));
  link(arm);
}

export interface Swivel { upper: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; side: number; w: number; swivel: number; /** looseElbow's share of this frame; whether the elbow was eased last frame */ given?: number; eased?: boolean }

/** an arm that lets go of something keeps its elbow where that had it, and lets it sink back (easeElbow, coming after this, takes over) */
export function looseElbow(arm: Swivel, dt: number) {
  arm.given = 0;
  if (!arm.eased) arm.swivel *= Math.exp(-6 * dt);
  arm.eased = false;
  if (arm.w < 0.02 || Math.abs(arm.swivel) < 0.01) return;
  arm.given = arm.swivel * arm.w;
  swing(arm, arm.given);
}
/** the elbow round the line from shoulder to wrist; the hand stays as it was */
function swing(arm: Swivel, a: number) {
  arm.upper.parent!.updateWorldMatrix(true, false);
  link(arm);
  const u = _u.setFromMatrixPosition(arm.hand.matrixWorld).sub(_p.setFromMatrixPosition(arm.upper.matrixWorld));
  if (u.length() < 0.05) return;
  worldTurn(arm.hand, _q4);
  turnBone(arm.upper, u.normalize(), a);
  arm.hand.quaternion.copy(worldTurn(arm.fore, _q2).invert().multiply(_q4));
  link(arm);
}
/**
 * Hand and shoulder stay where they are; the elbow goes round between them to where the wrist is straightest, out of the
 * ribs and not over the shoulder. `right`: the body's own left-to-right (towards its left), world.
 */
export function easeElbow(arm: Swivel, h: HandShape, left: THREE.Vector3, dt: number) {
  if (arm.w < 0.02) return;
  if (arm.given) swing(arm, -arm.given);
  arm.given = 0;
  arm.eased = true;
  arm.upper.parent!.updateWorldMatrix(true, false);
  link(arm);
  const S = _p.setFromMatrixPosition(arm.upper.matrixWorld), E = _e.setFromMatrixPosition(arm.fore.matrixWorld), W = _w.setFromMatrixPosition(arm.hand.matrixWorld);
  const u = _u.subVectors(W, S), reach = u.length();
  if (reach < 0.05) return;
  u.divideScalar(reach);
  worldTurn(arm.hand, _q4);
  const F = _f.copy(h.fingers).applyQuaternion(_q4), A = _h1.copy(h.across).applyQuaternion(_q4);
  E.sub(S);
  const on = E.dot(u);
  E.addScaledVector(u, -on);
  if (E.lengthSq() < 1e-4) return;
  const across = _c.crossVectors(u, E);
  let best = 0, least = Infinity;
  for (let k = -9; k <= 9; k++) {
    const a = k * 0.15;
    _v.copy(E).multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a)).addScaledVector(u, on);
    const out = _v.dot(left) * arm.side, high = _v.y;
    const bent = Math.acos(THREE.MathUtils.clamp((F.dot(W) - F.dot(S) - F.dot(_v)) / Math.sqrt(_v.distanceToSquared(_q0.subVectors(W, S))), -1, 1));
    // (nor is a hand turned further about the forearm than it goes, some 80 degrees either way)
    const turned = Math.abs(turnOf(_h2.copy(_v).normalize(), _h3.copy(_q0).sub(_v).normalize(), A, arm.side));
    const cost = 2.2 * Math.max(0, bent - 0.3) ** 2 + 1.6 * Math.max(0, turned - 1.2) ** 2 + 0.22 * a * a + 30 * Math.max(0, 0.03 - out) ** 2 + 14 * Math.max(0, high) ** 2 + 0.6 * (a - arm.swivel) ** 2;
    if (cost < least) { least = cost; best = a; }
  }
  arm.swivel += (best - arm.swivel) * (1 - Math.exp(-7 * dt));
  const a = arm.swivel * arm.w;
  if (Math.abs(a) < 1e-3) return;
  turnBone(arm.upper, u, a);
  // the hand stays as it was
  arm.hand.quaternion.copy(worldTurn(arm.fore, _q2).invert().multiply(_q4));
  link(arm);
}
const _q0 = new THREE.Vector3();
