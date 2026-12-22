/**
 * A live band on the main stage, in place of the DJ: original characters (ara3d, CC0) playing
 * real-looking gear in time with the music. The body comes from motion-captured clips (idle,
 * walk, sit, dance and gestures); the hands are placed with two-bone IK on the strings, frets,
 * drums, keys, decks and mics, so what the hands do follows the beat:
 *   guitar and bass: strumming on eighths or sixteenths, the fretting hand moving up and down the neck
 *   drums: ride and backbeat, crashes on the downbeat of a drop, fills at the end of a phrase, rolls on a build
 *   singers: mic to the mouth while singing, roaming the front, piano, throne or big drum where the band does that
 * When the music is paused everyone stops and stands (or sits) easy.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { AudioFeatures } from '../audio/Analyzer';
import type { BandMember, BandSpec } from '../config/bands';
import type { Show } from './show';
import { FOCUS, makeLedMaterial, STAGE } from './Stage';
import { aimBone, hdMaterial } from './RealPerformer';
import * as K from './bandKit';

const FLOOR = STAGE.floorY;
const RISER_H = 0.5;

type Clip = 'idle' | 'groove' | 'bounce' | 'cheer' | 'clap' | 'wave' | 'point' | 'walk' | 'crouch' | 'sit';
const CLIP_NAMES: Record<Clip, string> = {
  idle: 'Idle', groove: 'Dance (groove)', bounce: 'Dance (party bounce)', cheer: 'Cheer', clap: 'Clap', wave: 'Wave',
  point: 'Point', walk: 'Walk', crouch: 'Crouch idle', sit: 'Sit idle (chair)',
};
/** dance and gesture clips loop on the beat grid; idle, walk, sit and crouch run at their own pace */
const BEAT_LOCKED = new Set<Clip>(['groove', 'bounce', 'clap', 'cheer', 'wave', 'point']);

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const angleTo = (from: number, to: number) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

interface Arm {
  upper: THREE.Bone;
  fore: THREE.Bone;
  hand: THREE.Bone;
  a: number;
  b: number;
  /** +1 = the player's left (+X when facing the crowd), -1 = right */
  side: number;
  w: number;
  target: THREE.Vector3;
  /** a smoothed copy of the target, so hands glide between positions */
  smooth: THREE.Vector3;
  fresh: boolean;
  /** the hand's own axes (in the hand bone's frame): which way its fingers point and its palm faces */
  fingers: THREE.Vector3;
  palm: THREE.Vector3;
  /** every finger joint: open (as posed at rest), closed round a neck, stick or mic, or lightly bent */
  joints: { bone: THREE.Object3D; open: THREE.Quaternion; fist: THREE.Quaternion; pick: THREE.Quaternion }[];
}

const _s = new THREE.Vector3(), _d = new THREE.Vector3(), _pp = new THREE.Vector3(), _e = new THREE.Vector3(), _w = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

function solveArm(arm: Arm, target: THREE.Vector3, pole: THREE.Vector3, weight: number) {
  if (weight < 0.01) return;
  const S = arm.upper.getWorldPosition(_s);
  const dir = _d.copy(target).sub(S);
  let d = dir.length();
  const maxD = arm.a + arm.b - 0.003;
  d = THREE.MathUtils.clamp(d, 0.08, maxD);
  dir.normalize();
  const cosA = THREE.MathUtils.clamp((arm.a * arm.a + d * d - arm.b * arm.b) / (2 * arm.a * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const p = _pp.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = _e.copy(S).addScaledVector(dir, arm.a * cosA).addScaledVector(p, arm.a * sinA);
  const wrist = _w.copy(S).addScaledVector(dir, d);
  aimBone(arm.upper, arm.fore, elbow, weight);
  aimBone(arm.fore, arm.hand, wrist, weight);
}

/** rotate a bone about a world-space axis (keeps its parent) */
function turnBone(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  if (Math.abs(angle) < 1e-4) return;
  const parentQ = bone.parent!.getWorldQuaternion(_q1);
  const world = _q2.copy(parentQ).multiply(bone.quaternion);
  world.premultiply(_q3.setFromAxisAngle(axis, angle));
  bone.quaternion.copy(parentQ.invert().multiply(world));
}

/** Point an object's +Y axis from `from` towards `to`, placed at `from`. */
function aimY(obj: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  obj.position.copy(from);
  const dir = _v3.subVectors(to, from);
  if (dir.lengthSq() < 1e-8) return;
  obj.quaternion.setFromUnitVectors(_up, dir.normalize());
}

const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
/** rotation taking the axis pair (f, n) to world directions (F, N) */
function frame(f: THREE.Vector3, n: THREE.Vector3, out: THREE.Matrix4) {
  _y.copy(f).normalize();
  _z.copy(n).addScaledVector(_y, -n.dot(_y)).normalize();
  return out.makeBasis(_x.crossVectors(_y, _z), _y, _z);
}

/** Turn a hand so its fingers point along `fingers` with the palm facing `palm` (world directions). */
function turnHand(arm: Arm, fingers: THREE.Vector3, palm: THREE.Vector3) {
  frame(arm.fingers, arm.palm, _m1).transpose();
  frame(fingers, palm, _m2).multiply(_m1);
  arm.hand.parent!.getWorldQuaternion(_q1).invert();
  arm.hand.quaternion.copy(_q1.multiply(_q2.setFromRotationMatrix(_m2)));
}

function setFingers(arm: Arm, pose: 'open' | 'fist' | 'pick') {
  for (const j of arm.joints) j.bone.quaternion.copy(j[pose]);
}

/** A hand's axes and finger poses, measured from the resting character. */
function measureHand(hand: THREE.Bone, pre: string, side: number): Pick<Arm, 'fingers' | 'palm' | 'joints'> {
  const find = (n: string) => hand.getObjectByName(`${pre}Hand${n}`);
  const inHand = (o: THREE.Object3D) => hand.worldToLocal(o.getWorldPosition(new THREE.Vector3()));
  const mid = find('Middle1'), idx = find('Index1'), pinky = find('Pinky1');
  if (!mid || !idx || !pinky) return { fingers: new THREE.Vector3(0, 1, 0), palm: new THREE.Vector3(0, 0, 1), joints: [] };
  const fingers = inHand(mid).normalize();
  const across = inHand(idx).sub(inHand(pinky)).normalize();
  const palm = new THREE.Vector3().crossVectors(fingers, across).multiplyScalar(side).normalize();
  const bend = new THREE.Vector3().crossVectors(fingers, palm).normalize();
  const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
  const joints: Arm['joints'] = [];
  // knuckle, middle and end joint (radians)
  const FIST = [1.0, 1.25, 0.6], PICK = [0.45, 0.7, 0.4];
  for (const name of ['Index', 'Middle', 'Ring', 'Pinky'])
    for (let k = 0; k < 3; k++) {
      const bone = find(name + (k + 1));
      if (!bone) continue;
      // the bend axis as seen by this joint's parent (it stays put as the finger curls)
      const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
      const axis = bend.clone().applyQuaternion(handQ).applyQuaternion(parentQ.invert());
      const open = bone.quaternion.clone();
      const at = (a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a).multiply(open);
      joints.push({ bone, open, fist: at(FIST[k]), pick: at(PICK[k]) });
    }
  return { fingers, palm, joints };
}

class Member {
  readonly group = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly mixer: THREE.AnimationMixer;
  private readonly actions: Partial<Record<Clip, THREE.AnimationAction>> = {};
  private cur: THREE.AnimationAction | null = null;
  clip: Clip = 'idle';
  readonly bone: Record<'hips' | 'spine' | 'spine2' | 'neck' | 'head', THREE.Bone>;
  readonly arms: { L: Arm; R: Arm };
  readonly home: THREE.Vector3;
  readonly pos: THREE.Vector3;
  readonly goal: THREE.Vector3;
  baseY = FLOOR;
  yaw = 0;
  faceYaw = 0;
  speed = 1.4;
  walking = false;
  lift = 0;
  /** hip height when sitting, and head height when standing (measured from the clips) */
  sitHip = 0.5;
  /** how far behind the character's origin the hips are when seated: the model is moved forward by this while sitting, so the hips land on the seat */
  sitBack = 0;
  headH = 1.6;
  guitar: (K.Guitar & { holder: THREE.Object3D; lefty: boolean; kind: 'guitar' | 'bass' }) | null = null;
  handMic: THREE.Group | null = null;
  sticks: THREE.Group[] = [];
  mode = 'idle';
  modeBeat = 0;
  /** the fretting hand's place on the neck, 0 (nut) .. 1 (12th fret) */
  fret = 0.3;
  disposables: { dispose(): void }[] = [];

  constructor(gltf: GLTF, readonly spec: BandMember) {
    this.model = cloneSkinned(gltf.scene);
    this.group.add(this.model);
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      let mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.envMapIntensity = 0.8;
      mat = hdMaterial(mat);
      m.material = mat;
      this.disposables.push(mat);
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const [k, n] of Object.entries(CLIP_NAMES) as [Clip, string][]) {
      const clip = gltf.animations.find((a) => a.name === n);
      if (clip) {
        const a = this.mixer.clipAction(k === 'crouch' && spec.role !== 'vocals' ? this.halfCrouch(clip, gltf) : clip);
        a.setLoop(THREE.LoopRepeat, Infinity);
        this.actions[k] = a;
      }
    }
    const b = (n: string) => this.model.getObjectByName(n) as THREE.Bone;
    this.bone = { hips: b('Hips'), spine: b('Spine'), spine2: b('Spine2') ?? b('Spine1') ?? b('Spine'), neck: b('Neck'), head: b('Head') };
    // measure the seated hip height (and how far behind the origin the seated hips are), and the
    // standing head height, from the clips' first frames
    const sit = this.actions.sit?.getClip();
    if (sit) {
      const rest = this.snapshot();
      this.applyFrame(sit);
      const h = this.bone.hips.getWorldPosition(_v);
      this.sitHip = h.y;
      this.sitBack = -h.z;
      this.restore(rest);
    }
    const idle = this.actions.idle?.getClip();
    if (idle) this.applyFrame(idle);
    this.headH = this.bone.head.getWorldPosition(_v).y;
    const arm = (pre: 'Left' | 'Right', side: number): Arm => {
      const upper = b(`${pre}Arm`), fore = b(`${pre}ForeArm`), hand = b(`${pre}Hand`);
      const a = upper.getWorldPosition(new THREE.Vector3()).distanceTo(fore.getWorldPosition(new THREE.Vector3()));
      const bb = fore.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
      return { upper, fore, hand, a, b: bb, side, w: 0, target: new THREE.Vector3(), smooth: new THREE.Vector3(), fresh: true, ...measureHand(hand, pre, side) };
    };
    this.arms = { L: arm('Left', 1), R: arm('Right', -1) };
    this.home = new THREE.Vector3(spec.at[0], 0, spec.at[1]);
    this.pos = this.home.clone();
    this.goal = this.home.clone();
    this.play('idle', 0);
  }

  /** A player's low stance: halfway into the crouch with the back upright, so the guitar stays in their hands. */
  private halfCrouch(crouch: THREE.AnimationClip, gltf: GLTF) {
    const idle = gltf.animations.find((a) => a.name === CLIP_NAMES.idle);
    if (!idle) return crouch;
    const out = crouch.clone();
    const q = new THREE.Quaternion(), qi = new THREE.Quaternion();
    for (const t of out.tracks) {
      // (a joint that never moves in the idle has no track there: it keeps its resting pose)
      const dot = t.name.lastIndexOf('.');
      const node = this.model.getObjectByName(t.name.slice(0, dot));
      const still = node && (node as unknown as Record<string, { toArray(): number[] }>)[t.name.slice(dot + 1)]?.toArray();
      const from = idle.tracks.find((i) => i.name === t.name)?.values ?? still;
      if (!from) continue;
      const k = /Leg|Foot|Toe|UpLeg|Hips/.test(t.name) ? 0.5 : 0.05;
      const n = t.getValueSize(), v = t.values;
      for (let i = 0; i < v.length; i += n) {
        if (n === 4) q.fromArray(v, i).slerp(qi.fromArray(from as number[], 0), 1 - k).toArray(v, i);
        else for (let c = 0; c < n; c++) v[i + c] = from[c] + (v[i + c] - from[c]) * k;
      }
    }
    // the crouch tips the hips forward: turn the back so the player still stands upright
    const track = (c: THREE.AnimationClip, n: string) => c.tracks.find((t) => t.name === `${n}.quaternion`);
    const hips = track(out, 'Hips'), hipsUp = track(idle, 'Hips'), back = track(out, 'Spine'), backUp = track(idle, 'Spine');
    if (hips && hipsUp && back && backUp) {
      q.fromArray(hips.values, 0).invert().multiply(qi.fromArray(hipsUp.values, 0)).multiply(new THREE.Quaternion().fromArray(backUp.values, 0));
      for (let i = 0; i < back.values.length; i += 4) q.toArray(back.values, i);
    }
    // blending joints doesn't keep the feet where they were: find how far to drop so they stand
    const foot = this.model.getObjectByName('LeftFoot'), foot2 = this.model.getObjectByName('RightFoot');
    if (foot && foot2) {
      const low = () => Math.min(foot.getWorldPosition(_v).y, foot2.getWorldPosition(_v2).y);
      const rest = this.snapshot();
      this.applyFrame(idle);
      const stand = low();
      this.applyFrame(out);
      this.crouchDrop = stand - low();
      this.restore(rest);
    }
    return out;
  }
  private crouchDrop = 0;

  /** Set the bones to a clip's first frame by hand (the mixer is not involved), for measuring. */
  applyFrame(clip: THREE.AnimationClip) {
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf('.');
      const node = this.model.getObjectByName(t.name.slice(0, dot));
      const prop = t.name.slice(dot + 1);
      if (!node) continue;
      const v = t.values;
      if (prop === 'quaternion') node.quaternion.set(v[0], v[1], v[2], v[3]);
      else if (prop === 'position') node.position.set(v[0], v[1], v[2]);
      else if (prop === 'scale') node.scale.set(v[0], v[1], v[2]);
    }
    this.group.updateMatrixWorld(true);
  }

  private snapshot() {
    const out: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] = [];
    this.model.traverse((o) => out.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
    return out;
  }

  private restore(s: ReturnType<Member['snapshot']>) {
    for (const [o, p, q, sc] of s) {
      o.position.copy(p);
      o.quaternion.copy(q);
      o.scale.copy(sc);
    }
    this.group.updateMatrixWorld(true);
  }

  play(c: Clip, fade = 0.35) {
    const next = this.actions[c] ?? this.actions.idle!;
    this.clip = this.actions[c] ? c : 'idle';
    if (next === this.cur) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.cur && fade > 0) this.cur.crossFadeTo(next, fade, false);
    else if (this.cur) this.cur.stop();
    this.cur = next;
  }

  /** dance clips loop over a whole number of beats, locked to the beat grid */
  sync(f: AudioFeatures, dt: number) {
    const a = this.cur;
    if (!a) return;
    if (this.clip === 'walk') {
      a.timeScale = this.walking ? Math.max(0.6, this.speed / 1.35) : 1;
      return;
    }
    if (!BEAT_LOCKED.has(this.clip) || !f.playing) {
      a.timeScale = 1;
      return;
    }
    const beatLen = 60 / Math.max(60, f.bpm || 120);
    const d = a.getClip().duration;
    const nat = Math.max(1, Math.round(d / beatLen));
    a.timeScale = d / (nat * beatLen);
    const beatT = f.beatCount + f.beatPhase;
    const want = ((((beatT % nat) + nat) % nat) / nat) * d;
    a.time = Math.max(0, want - dt * a.timeScale);
  }

  /** walk towards `goal`, turning to face where they go, then to `faceYaw` */
  move(dt: number) {
    const dx = this.goal.x - this.pos.x, dz = this.goal.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    this.walking = dist > 0.12;
    let want = this.faceYaw;
    if (this.walking) {
      const step = Math.min(dist, this.speed * dt);
      this.pos.x += (dx / dist) * step;
      this.pos.z += (dz / dist) * step;
      want = Math.atan2(dx, dz);
    }
    this.yaw += angleTo(this.yaw, want) * damp(this.walking ? 8 : 4, dt);
    this.group.position.set(this.pos.x, this.baseY + this.lift, this.pos.z);
    this.group.rotation.y = this.yaw;
    const shift = this.clip === 'sit' ? this.sitBack : 0;
    this.model.position.z += (shift - this.model.position.z) * (dt > 0 ? damp(5, dt) : 1);
    const drop = this.clip === 'crouch' ? this.crouchDrop : 0;
    this.model.position.y += (drop - this.model.position.y) * (dt > 0 ? damp(8, dt) : 1);
  }

  /** a direction in the member's own frame (x = their left, z = forward) turned into world space */
  local(x: number, y: number, z: number, out = new THREE.Vector3()) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    return out.set(x * c + z * s, y, -x * s + z * c);
  }

  /** move a hand to `target` (smoothed), elbows towards `pole` (member frame) */
  reach(arm: Arm, target: THREE.Vector3, pole: [number, number, number], weight: number, dt: number, rate = 18) {
    arm.w += (weight - arm.w) * damp(8, dt);
    if (arm.fresh) {
      arm.smooth.copy(target);
      arm.fresh = false;
    } else arm.smooth.lerp(target, damp(rate, dt));
    solveArm(arm, arm.smooth, this.local(pole[0] * arm.side, pole[1], pole[2], _v2), arm.w);
  }

  private posed: [THREE.Bone, THREE.Quaternion][] | null = null;
  /**
   * Advance the clip. three.js doesn't rewrite a joint whose animated value hasn't changed, so what
   * nod() added last frame is taken off first; otherwise the nods pile up until they fold over.
   */
  animate(dt: number) {
    this.posed ??= [this.bone.spine2, this.bone.neck].map((b) => [b, b.quaternion.clone()]);
    for (const [b, q] of this.posed) b.quaternion.copy(q);
    this.mixer.update(dt);
    for (const [b, q] of this.posed) q.copy(b.quaternion);
  }

  /** nod the head (and a little of the chest) forward by `a` radians */
  nod(a: number) {
    const axis = this.local(1, 0, 0, _v);
    turnBone(this.bone.spine2, axis, a * 0.3);
    turnBone(this.bone.neck, axis, a * 0.7);
  }

  dispose() {
    this.mixer.stopAllAction();
    this.disposables.forEach((d) => d.dispose());
  }
}

export class Band {
  readonly group = new THREE.Group();
  readonly members: Member[] = [];
  private readonly mats = K.makeKitMaterials();
  private readonly keep: Set<THREE.Material>;
  private readonly disposables: { dispose(): void }[] = [];
  private kit: K.DrumKit | null = null;
  private drummer: Member | null = null;
  private piano: (K.KeysRig & { seat: THREE.Vector3; facing: number }) | null = null;
  private throne: THREE.Vector3 | null = null;
  private bigDrum: (K.BigDrum & { spot: THREE.Vector3 }) | null = null;
  private mallets: THREE.Group[] = [];
  private readonly keys = new Map<Member, K.KeysRig>();
  private desk: (K.DjDesk & { member: Member }) | null = null;
  private readonly micSpots: THREE.Vector3[] = [];
  private readonly backingSpots = new Map<Member, THREE.Vector3>();
  private confetti: K.Confetti | null = null;
  private lastConfetti = -100;
  private lastDrop = 0;
  private dropBeat = -100;
  private block = -1;
  private wasPlaying = false;
  private readonly cubes: THREE.ShaderMaterial[] = [];
  private readonly vocalist: Member | null;
  /** the crowd answers the singer (call and response): a crowd mood to show, or null */
  crowdMood: number | null = null;

  constructor(readonly spec: BandSpec, models: Map<string, GLTF>, show: Show, accent: string) {
    this.keep = new Set(Object.values(this.mats) as THREE.Material[]);
    this.mats.glow.color.set(accent);
    for (const s of spec.members) {
      const g = models.get(s.id);
      if (!g) continue;
      const m = new Member(g, s);
      this.members.push(m);
      this.group.add(m.group);
    }
    this.vocalist = this.members.find((m) => m.spec.role === 'vocals') ?? null;
    this.buildGear(show);
  }

  private buildGear(show: Show) {
    const { mats, spec } = this;
    const put = (o: THREE.Object3D, x: number, y: number, z: number, yaw = 0) => {
      o.position.set(x, y, z);
      o.rotation.y = yaw;
      this.group.add(o);
      return o;
    };
    // drum riser and kit
    put(K.makeRiser(5.2, 3.4, RISER_H, mats), 0, FLOOR, -19.7);
    for (const m of this.members) {
      const r = m.spec.role;
      const [x, z] = m.spec.at;
      const fwd = m.local(0, 0, 1);
      if (r === 'drums') {
        m.baseY = FLOOR + RISER_H;
        this.drummer = m;
        this.kit = K.makeDrumKit(m.sitHip, '#1d1e26', mats);
        put(this.kit.root, x, FLOOR + RISER_H, z);
        for (let i = 0; i < 2; i++) {
          const st = K.makeStick(0.42, mats);
          this.disposables.push(st);
          m.sticks.push(st.obj);
          this.group.add(st.obj);
        }
        m.play('sit', 0);
      }
      if (r === 'guitar' || r === 'bass' || m.spec.guitar) this.giveGuitar(m, r === 'bass' ? 'bass' : 'guitar');
      if (r === 'guitar' || r === 'bass') {
        put(K.makeAmp(r === 'bass' ? 'bass' : 'guitar', mats), x - Math.sign(x || 1) * 0.3, FLOOR, z - 2.4);
      }
      if (m.spec.backing) {
        const stand = K.makeMicStand(m.headH + 0.02, mats);
        const spot = new THREE.Vector3(x, 0, z + 0.62);
        put(stand, spot.x, FLOOR, spot.z, Math.PI);
        this.backingSpots.set(m, spot);
      }
      if (r === 'keys' || r === 'mc') {
        const rig = K.makeKeyboard(0.98, mats);
        const yaw = Math.atan2(-x * 0.25, 1);
        put(rig.root, x, FLOOR, z, yaw);
        m.faceYaw = yaw;
        m.yaw = yaw;
        this.keys.set(m, rig);
        if (r === 'mc') put(K.makeMicStand(m.headH + 0.02, mats), x + 0.05, FLOOR, z + 0.18, Math.PI + yaw);
      }
      if (r === 'dj') {
        const desk = K.makeDjDesk(mats);
        put(desk.root, x, FLOOR, z);
        m.baseY = FLOOR + desk.riser;
        this.desk = { ...desk, member: m };
      }
      if (r === 'vocals' || r === 'mc') {
        if (!(r === 'vocals' && (m.spec.guitar || spec.throne))) {
          m.handMic = K.makeHandMic(mats, spec.stickMic && r === 'vocals');
          this.group.add(m.handMic);
        }
      }
      if (r !== 'drums' && r !== 'dj' && r !== 'keys' && r !== 'mc' && (m.pos.z > -16.5)) {
        // a monitor wedge at the front member's feet, facing them
        put(K.makeWedge(mats), x + fwd.x * 0.9, FLOOR, z + 0.95, 0);
      }
      m.move(0);
    }
    const v = this.vocalist;
    if (v && spec.throne) {
      this.throne = new THREE.Vector3(v.spec.at[0], 0, v.spec.at[1]);
      put(K.makeThrone(v.sitHip - 0.1, mats), this.throne.x, FLOOR, this.throne.z - 0.05);
      v.play('sit', 0);
    }
    if (v && spec.piano) {
      const [px, pz] = spec.piano.at;
      const rig = K.makePiano(v.sitHip - 0.1, v.sitHip + 0.25, mats);
      put(rig.root, px, FLOOR, pz, spec.piano.facing);
      put(K.makeMicStand(v.sitHip + 0.75, mats), px + Math.sin(spec.piano.facing) * 0.55 + Math.cos(spec.piano.facing) * 0.45, FLOOR, pz + Math.cos(spec.piano.facing) * 0.55 - Math.sin(spec.piano.facing) * 0.45, spec.piano.facing + Math.PI);
      this.piano = { ...rig, seat: new THREE.Vector3(px, 0, pz), facing: spec.piano.facing };
    }
    if (v && spec.bigDrum) {
      const [bx, bz] = spec.bigDrum;
      const d = K.makeBigDrum(mats);
      put(d.root, bx, FLOOR, bz);
      this.bigDrum = { ...d, spot: new THREE.Vector3(bx, 0, bz) };
      for (let i = 0; i < 2; i++) {
        const st = K.makeStick(0.45, mats, true);
        this.disposables.push(st);
        st.obj.visible = false;
        this.mallets.push(st.obj);
        this.group.add(st.obj);
      }
    }
    if (v) {
      const spots: [number, number][] = spec.mics ?? (v.spec.guitar ? [v.spec.at] : []);
      for (const [x, z] of spots) {
        put(K.makeMicStand(v.headH + 0.02, mats), x, FLOOR, z + 0.42, Math.PI);
        this.micSpots.push(new THREE.Vector3(x, 0, z));
      }
    }
    if (spec.hangingCubes) {
      for (const sx of [-1, 1]) {
        const mat = makeLedMaterial(show, { cols: 72, rows: 52, aspect: 3.6 / 2.6, brightness: 1.1 });
        this.cubes.push(mat);
        this.disposables.push(mat);
        const shellMat = mats.black;
        const box = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.6, 3.6), [mat, mat, shellMat, shellMat, mat, mat]);
        box.position.set(6.5 * sx, 10.3, -15.6);
        box.rotation.y = 0.35 * sx;
        this.group.add(box);
        for (const cx of [-1.4, 1.4]) {
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.5, 4), mats.chrome);
          cable.position.set(6.5 * sx + cx, 12.35, -15.6);
          this.group.add(cable);
        }
      }
    }
    if (spec.confetti) {
      this.confetti = new K.Confetti();
      this.group.add(this.confetti.mesh);
    }
  }

  private giveGuitar(m: Member, kind: 'guitar' | 'bass') {
    const g = K.makeGuitar(kind, m.spec.finish ?? '#121216', this.mats);
    m.group.updateMatrixWorld(true);
    const hips = m.bone.hips.getWorldPosition(new THREE.Vector3());
    const placed = new THREE.Group();
    placed.add(g.root);
    // hung from the strap: body in front of the hips, the neck rising towards the player's left
    const right = m.local(-1, 0, 0), fwd = m.local(0, 0, 1);
    placed.position.copy(hips).addScaledVector(right, kind === 'bass' ? 0.08 : 0.1).addScaledVector(fwd, 0.2);
    placed.position.y += kind === 'bass' ? 0.02 : 0.07;
    placed.rotation.set(-0.1, m.yaw - 0.32, kind === 'bass' ? 0.36 : 0.46, 'YXZ');
    let holder: THREE.Object3D = placed;
    if (m.spec.lefty) {
      // a left-handed player: the same guitar, mirrored (neck to the player's right)
      const mirror = new THREE.Group();
      mirror.position.copy(m.group.position);
      mirror.rotation.y = m.yaw;
      const inner = new THREE.Group();
      inner.scale.x = -1;
      mirror.add(inner);
      placed.position.sub(m.group.position).applyAxisAngle(_up, -m.yaw);
      placed.rotation.y -= m.yaw;
      inner.add(placed);
      holder = mirror;
    }
    this.group.add(holder);
    holder.updateMatrixWorld(true);
    m.bone.spine.attach(holder);
    m.guitar = { ...g, holder, lefty: !!m.spec.lefty, kind };
    m.disposables.push({ dispose: () => K.disposeTree(holder, this.keep) });
  }

  // ---------------------------------------------------------------------------------------------

  update(dt: number, f: AudioFeatures, time: number) {
    const beatT = f.beatCount + f.beatPhase;
    if (f.dropPulse > 0.95 && this.lastDrop <= 0.95) {
      this.dropBeat = f.beatCount;
      if (this.confetti && time - this.lastConfetti > 30) {
        this.confetti.fire();
        this.lastConfetti = time;
      }
    }
    this.lastDrop = f.dropPulse;
    const block = Math.floor(f.beatCount / 4);
    const changed = f.playing !== this.wasPlaying || block !== this.block;
    this.wasPlaying = f.playing;
    this.block = block;
    this.crowdMood = null;

    for (const m of this.members) {
      if (changed) this.decide(m, f, block);
      if (m.walking) this.stepAround(m, dt);
      switch (m.spec.role) {
        case 'drums': this.drums(m, f, dt, beatT); break;
        case 'guitar': case 'bass': this.strings(m, f, dt, beatT); break;
        case 'keys': this.keysPlayer(m, f, dt, beatT); break;
        case 'dj': this.dj(m, f, dt, beatT, time); break;
        case 'vocals': case 'mc': this.singer(m, f, dt, beatT); break;
      }
    }
    // cymbals and the big drum shake after a hit
    if (this.kit) for (const p of Object.values(this.kit.pieces)) {
      p.wobble *= Math.exp(-dt * 7);
      if (p.cymbal) p.obj.rotation.z = Math.sin(time * 30) * 0.06 * p.wobble;
    }
    if (this.desk) for (const [i, p] of this.desk.platters.entries()) p.rotation.y -= dt * (f.playing ? 3.5 : 0) * (i ? 1 : 1.02);
    this.confetti?.update(dt, time);
    // the stage cameras follow the singer
    if (this.vocalist) {
      this.vocalist.bone.head.getWorldPosition(FOCUS.head);
      this.vocalist.arms.R.hand.getWorldPosition(FOCUS.hands);
    }
  }

  /** walking players go round each other, not through */
  private stepAround(m: Member, dt: number) {
    for (const o of this.members) {
      if (o === m || Math.abs(o.baseY - m.baseY) > 0.1) continue;
      const dx = m.pos.x - o.pos.x, dz = m.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d > 1.1 || d < 1e-3) continue;
      // pass on the crowd's side, where there's room
      m.pos.x += (dx / d) * (1.1 - d) * damp(6, dt);
      m.pos.z += ((dz / d) * 0.5 + 0.9) * (1.1 - d) * damp(6, dt);
      // and never closer than this, however fast they run
      const close = Math.max(0, 0.85 - d);
      m.pos.x += (dx / d) * close;
      m.pos.z += (dz / d) * close;
    }
    m.pos.z = Math.min(m.pos.z, -11.2);
  }

  /** what each member does for the next four beats */
  private decide(m: Member, f: AudioFeatures, block: number) {
    const r = hash(block * 1.7 + m.spec.at[0] * 3.1);
    const st = f.state;
    const playing = f.playing;
    const style = m.spec.style ?? 'still';
    const home = m.home;
    m.faceYaw = Math.atan2(-m.home.x * 0.12, 1);
    if (m.spec.role === 'keys' || m.spec.role === 'mc') m.faceYaw = Math.atan2(-m.home.x * 0.25, 1);
    if (m.spec.role === 'drums' || m.spec.role === 'dj' || m.spec.role === 'keys') return;
    if (m.spec.role === 'guitar' || m.spec.role === 'bass') {
      m.speed = style === 'runner' ? 2.8 : 1.4;
      m.mode = 'play';
      if (!playing) {
        m.goal.copy(m.pos);
        return;
      }
      if (this.spec.jams && st === 'breakdown') {
        m.goal.copy(home);
        m.faceYaw = Math.atan2(0 - home.x, -20 - home.z);
        m.mode = 'jam';
      } else if (m.spec.backing && st === 'drop') {
        const spot = this.backingSpots.get(m)!;
        m.goal.set(spot.x, 0, spot.z - 0.42);
      } else if (style === 'runner' && (st === 'groove' || st === 'drop')) {
        if (r < 0.75) m.goal.set(-7.5 + 15 * hash(block * 9.1 + 2), 0, -13.3 + 1.8 * hash(block * 3.3 + 1));
        m.mode = st === 'drop' && r < 0.3 ? 'duck' : 'play';
        if (m.mode === 'duck') m.speed = 0.9;
      } else if (style === 'roam' && st === 'drop' && r < 0.5) {
        m.goal.set(home.x + (hash(block + 5) - 0.5) * 4, 0, home.z + (hash(block + 7) - 0.5) * 1.6);
      } else if (style === 'roam' || style === 'runner' || m.spec.backing) {
        if (st !== 'drop' || r > 0.7) m.goal.copy(home);
      }
      return;
    }
    // singers
    const v = m;
    v.mode = 'roam';
    v.speed = style === 'runner' ? 2.6 : 1.4;
    const sinceDrop = f.beatCount - this.dropBeat;
    if (!playing) {
      v.goal.copy(v.pos);
      v.mode = this.throne && m === this.vocalist ? 'throne' : v.mode;
      return;
    }
    if (m.spec.role === 'mc') {
      const atFront = (st === 'groove' || st === 'drop') && (r < 0.75 || sinceDrop < 8);
      v.mode = atFront ? 'roam' : 'keys';
      if (atFront) v.goal.set(-2.8 + (hash(block + 3) - 0.5) * 2.5, 0, -12.5 + (hash(block + 4) - 0.5) * 0.8);
      else v.goal.copy(home);
      return;
    }
    if (this.throne) {
      v.mode = 'throne';
      v.goal.copy(this.throne);
      return;
    }
    if (this.bigDrum && st === 'drop') {
      v.mode = 'bigdrum';
      v.goal.copy(this.bigDrum.spot);
      return;
    }
    if (this.piano && (st === 'calm' || (st === 'breakdown' && !this.spec.callAndResponse) || (st === 'groove' && r < 0.2))) {
      v.mode = 'piano';
      v.goal.copy(this.piano.seat);
      return;
    }
    if (this.spec.callAndResponse && (st === 'breakdown' || st === 'calm')) {
      v.mode = 'call';
      v.goal.set(0, 0, -11.6);
      return;
    }
    if (this.micSpots.length) {
      // singer on guitar: sings at a mic stand, moves between the stands every few bars
      const roamAway = !this.spec.mics && st === 'drop' && r < 0.35;
      if (roamAway) {
        v.mode = 'roam';
        v.goal.set((hash(block + 11) - 0.5) * 9, 0, -11.6);
      } else {
        v.mode = 'stand';
        const k = this.spec.mics ? Math.floor(hash(Math.floor(block / 4) + 0.5) * this.micSpots.length) : 0;
        const spot = this.micSpots[k];
        v.goal.set(spot.x, 0, spot.z);
      }
      return;
    }
    if (st === 'breakdown' && r < 0.3) {
      v.mode = 'kneel';
      v.goal.set(v.pos.x, 0, -11.3);
      return;
    }
    const moveChance = st === 'drop' ? 0.85 : st === 'groove' ? 0.55 : st === 'build' ? 0.3 : 0.15;
    if (r < moveChance) {
      const wide = style === 'runner' ? 8 : 5.5;
      let x = (hash(block * 2.3 + 1) * 2 - 1) * wide;
      // keep clear of the players next to the singer
      for (const o of this.members) if (o !== m && Math.abs(o.goal.x - x) < 1.1 && o.goal.z > -13.6) x += x < o.goal.x ? -1.2 : 1.2;
      v.goal.set(THREE.MathUtils.clamp(x, -wide, wide), 0, -12.6 + hash(block + 9) * 1.3);
    }
  }

  // ---- singers --------------------------------------------------------------------------------

  private singer(m: Member, f: AudioFeatures, dt: number, beatT: number) {
    const st = f.state;
    const playing = f.playing;
    const sinceDrop = f.beatCount - this.dropBeat;
    m.lift = 0;
    m.move(dt);
    const arrived = !m.walking;
    const pulse = 0.5 + 0.5 * Math.cos(f.beatPhase * Math.PI * 2);
    let clip: Clip = 'idle';
    let micToMouth = playing && st !== 'breakdown';
    let leftIK: THREE.Vector3 | null = null;
    let rightIK: THREE.Vector3 | null = null;
    let rightPole: [number, number, number] = [0.6, -1, 0.25];
    const mallets = m === this.vocalist && m.mode === 'bigdrum' && arrived;
    const head = m.bone.head.getWorldPosition(new THREE.Vector3());
    const fwd = m.local(0, 0, 1), up = _up;
    const mouth = head.clone().addScaledVector(fwd, 0.1).addScaledVector(up, 0.02);

    switch (m.mode) {
      case 'throne': {
        clip = 'sit';
        m.faceYaw = 0;
        if (playing && (st === 'drop' || st === 'groove')) {
          // seated: fist pumping over the head on the beat
          const sh = m.arms.L.upper.getWorldPosition(new THREE.Vector3());
          leftIK = sh.addScaledVector(up, 0.42 + 0.1 * pulse).addScaledVector(fwd, 0.18).addScaledVector(m.local(1, 0, 0), 0.12);
        } else if (playing && st === 'breakdown') {
          const sh = m.arms.L.upper.getWorldPosition(new THREE.Vector3());
          leftIK = sh.addScaledVector(up, 0.4).addScaledVector(m.local(1, 0, 0), 0.25 * Math.sin(beatT * Math.PI * 0.5)).addScaledVector(fwd, 0.2);
        }
        micToMouth = playing && st !== 'breakdown';
        break;
      }
      case 'piano': {
        if (arrived && this.piano) {
          clip = 'sit';
          m.faceYaw = this.piano.facing;
          micToMouth = false;
          const chord = Math.floor(beatT / 4);
          const press = playing ? 0.012 * Math.max(0, Math.cos(f.beatPhase * Math.PI * 2)) : 0;
          leftIK = this.keyPoint(this.piano, 0.18 + 0.12 * hash(chord), press);
          rightIK = this.keyPoint(this.piano, 0.58 + 0.25 * hash(chord + 0.5) + 0.04 * Math.sin(beatT * Math.PI), press);
          rightPole = [0.8, -0.7, -0.6];
        } else clip = 'walk';
        break;
      }
      case 'bigdrum': {
        if (arrived && this.bigDrum) {
          clip = 'idle';
          m.faceYaw = 0;
          micToMouth = false;
          // both mallets, alternating on the beat (eighths when it's loudest)
          const rate = f.energy > 0.85 ? 2 : 1;
          const t = beatT * rate;
          const ph = t - Math.floor(t);
          const hand = Math.floor(t) % 2;
          for (let i = 0; i < 2; i++) {
            const hit = this.bigDrum.hits[i].getWorldPosition(new THREE.Vector3());
            const lift = i === hand ? Math.sin(Math.PI * ph) * 0.45 : 0.3;
            const p = hit.addScaledVector(fwd, -0.38).addScaledVector(up, 0.1 + lift);
            if (i === 0) rightIK = p;
            else leftIK = p;
          }
          if (ph < 0.08) this.bigDrum.obj.position.y = 1.0 - 0.01;
          else this.bigDrum.obj.position.y = 1.0;
        } else clip = 'walk';
        break;
      }
      case 'call': {
        // call and response: sing a line, then hold the mic out to the crowd for theirs
        const bar = Math.floor(f.beatCount / 4);
        const crowdTurn = bar % 2 === 1;
        clip = 'idle';
        m.faceYaw = 0;
        if (crowdTurn) {
          const sh = m.arms.R.upper.getWorldPosition(new THREE.Vector3());
          rightIK = sh.addScaledVector(fwd, 0.55).addScaledVector(up, 0.25);
          micToMouth = false;
          const shl = m.arms.L.upper.getWorldPosition(new THREE.Vector3());
          leftIK = shl.addScaledVector(up, 0.5).addScaledVector(m.local(1, 0, 0), 0.15);
          this.crowdMood = 3;
        } else {
          micToMouth = true;
          const shl = m.arms.L.upper.getWorldPosition(new THREE.Vector3());
          leftIK = shl.addScaledVector(fwd, 0.35).addScaledVector(up, 0.18).addScaledVector(m.local(1, 0, 0), 0.25);
        }
        break;
      }
      case 'stand': {
        clip = 'idle';
        m.faceYaw = 0;
        micToMouth = false;
        break;
      }
      case 'kneel': {
        clip = arrived ? 'crouch' : 'walk';
        m.faceYaw = 0;
        break;
      }
      case 'keys': {
        clip = 'idle';
        micToMouth = false;
        break;
      }
      default: {
        if (!arrived) clip = 'walk';
        else if (!playing || st === 'calm') clip = 'idle';
        else if (st === 'groove') clip = 'groove';
        else if (st === 'build') clip = f.buildUp > 0.6 ? 'clap' : 'groove';
        else if (st === 'drop') clip = sinceDrop < 6 ? 'cheer' : 'bounce';
        else if (st === 'breakdown') clip = hash(Math.floor(f.beatCount / 8)) < 0.5 ? 'point' : 'wave';
      }
    }
    if (!playing && m.mode !== 'throne' && !(m.mode === 'piano' && arrived)) clip = m.walking ? 'walk' : 'idle';
    if (clip === 'cheer' || clip === 'clap') micToMouth = false;
    m.play(clip);
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    if (playing && clip !== 'walk' && clip !== 'sit') m.nod((this.spec.headbang ?? 0.3) * 0.25 * pulse * (st === 'drop' ? 1 : 0.4));

    // the guitar-playing singer
    if (m.guitar) this.playGuitar(m, f, dt, beatT, playing);
    // keys station (second vocalist)
    const rig = this.keys.get(m);
    if (rig && m.mode === 'keys' && arrived) {
      const press = playing ? 0.01 * Math.max(0, Math.cos(f.beatPhase * Math.PI * 4)) : 0;
      leftIK = this.keyPoint(rig, 0.2 + 0.1 * hash(Math.floor(beatT / 4)), press);
      rightIK = this.keyPoint(rig, 0.62 + 0.2 * hash(Math.floor(beatT)), press);
      rightPole = [0.8, -0.7, -0.6];
    }
    if (micToMouth && m.handMic && !rightIK) rightIK = mouth.clone().addScaledVector(fwd, 0.05).addScaledVector(up, -0.13);
    // (a singer with a guitar has both hands on it already)
    if (!m.guitar) {
      m.reach(m.arms.R, rightIK ?? m.arms.R.smooth, rightPole, rightIK ? 1 : 0, dt, 14);
      m.reach(m.arms.L, leftIK ?? m.arms.L.smooth, [0.6, -1, 0.1], leftIK ? 1 : 0, dt, 14);
    }

    // hand mic follows the right hand, pointing at the mouth (or out at the crowd)
    if (m.handMic) {
      m.handMic.visible = !mallets && m.mode !== 'piano' && !(m.mode === 'keys' && arrived);
      setFingers(m.arms.R, m.handMic.visible ? 'fist' : 'open');
      const hand = m.arms.R.hand.getWorldPosition(new THREE.Vector3());
      const fore = m.arms.R.fore.getWorldPosition(new THREE.Vector3());
      const along = hand.clone().sub(fore).normalize();
      const at = hand.clone().addScaledVector(along, 0.06);
      const aim = micToMouth ? mouth : at.clone().add(along.clone().multiplyScalar(0.5)).addScaledVector(up, 0.25);
      aimY(m.handMic, at, aim);
    }
    if (this.mallets.length && m === this.vocalist) {
      for (const [i, arm] of [m.arms.R, m.arms.L].entries()) {
        const st2 = this.mallets[i];
        st2.visible = mallets;
        if (mallets) setFingers(arm, 'fist');
        else if (!m.handMic || arm !== m.arms.R) setFingers(arm, 'open');
        if (!mallets || !this.bigDrum) continue;
        const hand = arm.hand.getWorldPosition(new THREE.Vector3());
        aimY(st2, hand, this.bigDrum.hits[i].getWorldPosition(new THREE.Vector3()).addScaledVector(_up, 0.05));
      }
    }
  }

  /** a point on the keys, 0 = lowest .. 1 = highest, pressed down by `press` */
  private keyPoint(rig: K.KeysRig, t: number, press: number) {
    const a = rig.low.getWorldPosition(new THREE.Vector3());
    const b = rig.high.getWorldPosition(new THREE.Vector3());
    const p = a.lerp(b, THREE.MathUtils.clamp(t, 0, 1));
    // wrist above and behind the fingers
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion()));
    return p.addScaledVector(dir, 0.08).add(new THREE.Vector3(0, 0.07 - press, 0));
  }

  // ---- guitar and bass --------------------------------------------------------------------------

  private strings(m: Member, f: AudioFeatures, dt: number, beatT: number) {
    const st = f.state, playing = f.playing;
    const style = m.spec.style ?? 'still';
    const pulse = 0.5 + 0.5 * Math.cos(f.beatPhase * Math.PI * 2);
    m.lift = 0;
    if (playing && style === 'jumpy' && st === 'drop') m.lift = 0.24 * Math.abs(Math.sin(Math.PI * f.beatPhase));
    else if (playing && m.mode === 'duck') m.lift = 0.04 * Math.abs(Math.sin(Math.PI * beatT * 2));
    else if (playing) m.lift = -0.02 * pulse;
    m.move(dt);
    let clip: Clip = 'idle';
    if (m.walking && m.mode !== 'duck') clip = 'walk';
    else if (m.mode === 'duck' || (style === 'low' && playing && (st === 'drop' || st === 'groove'))) clip = 'crouch';
    if (!playing) clip = m.walking ? 'walk' : 'idle';
    m.play(clip);
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    if (playing) {
      const hb = this.spec.headbang ?? 0.3;
      const amount = st === 'drop' ? 1 : st === 'groove' ? 0.45 : st === 'build' ? 0.3 : 0.12;
      m.nod(hb * 0.42 * amount * pulse);
    }
    this.playGuitar(m, f, dt, beatT, playing);
  }

  private playGuitar(m: Member, f: AudioFeatures, dt: number, beatT: number, playing: boolean) {
    const g = m.guitar;
    if (!g) return;
    const st = f.state;
    const bass = g.kind === 'bass';
    // the guitar's own directions, read off its matrix (a left-handed one is mirrored): along the
    // neck towards the headstock, up across the strings, and out of the face
    const gx = new THREE.Vector3(), gy = new THREE.Vector3(), gz = new THREE.Vector3();
    g.root.updateWorldMatrix(true, false);
    g.root.matrixWorld.extractBasis(gx, gy, gz);
    gx.normalize(); gy.normalize(); gz.normalize();
    // the fretting hand moves to a new chord each bar; lead players solo up the neck on a drop
    const solo = (m.spec.style === 'runner' || m.spec.style === 'roam') && st === 'drop';
    const step = solo ? Math.floor(beatT) : Math.floor(beatT / 4);
    // a bass neck is long: stay in the half nearer the body, so the arm is bent and not stretched
    const spot = solo ? 0.7 + 0.3 * hash(step * 1.3) : 0.35 + 0.4 * hash(step * 0.7 + m.home.x);
    const want = bass ? 0.6 + 0.4 * spot : spot;
    if (playing) m.fret += (want - m.fret) * damp(10, dt);
    const nut = g.nut.getWorldPosition(new THREE.Vector3());
    const tw = g.twelfth.getWorldPosition(new THREE.Vector3());
    // the wrist sits below and behind the neck; the hand comes forward under it
    const fretArm = g.lefty ? m.arms.R : m.arms.L;
    const shoulder = fretArm.upper.getWorldPosition(new THREE.Vector3());
    const reachable = (fretArm.a + fretArm.b) * 0.96;
    const fretP = new THREE.Vector3();
    // a shorter arm on a long neck plays nearer the body, instead of stopping short of the strings
    for (let at = m.fret; at < 1.7; at += 0.04) {
      fretP.lerpVectors(nut, tw, at).addScaledVector(gy, -0.075).addScaledVector(gz, -0.085);
      if (fretP.distanceTo(shoulder) <= reachable) break;
    }
    // strumming: eighths (sixteenths when it's heavy), bass plucks quarters or eighths
    const rate = !playing ? 0 : bass ? (st === 'drop' ? 2 : 1) : st === 'drop' ? ((this.spec.headbang ?? 0) > 0.7 ? 4 : 2) : st === 'breakdown' || st === 'calm' ? 1 : 2;
    const amp = bass ? 0.025 : 0.055;
    const osc = rate ? Math.sin(beatT * rate * Math.PI) * amp : 0;
    const strumP = g.strum.getWorldPosition(new THREE.Vector3()).addScaledVector(gz, 0.055).addScaledVector(gy, 0.05 + osc).addScaledVector(gx, -0.06);
    const strumArm = g.lefty ? m.arms.L : m.arms.R;
    // (both stay locked to the guitar, however the player jumps: only the chord changes are eased)
    m.reach(fretArm, fretP, [0.5, -1, -0.15], 1, dt, 1e4);
    m.reach(strumArm, strumP, [0.9, -0.5, -0.55], 1, dt, 1e4);
    // fingers curl up round the neck onto the strings; the other hand hangs over them, palm in
    turnHand(fretArm, _v.copy(gz).multiplyScalar(0.85).addScaledVector(gy, 0.4).addScaledVector(gx, 0.15), _v2.copy(gy).addScaledVector(gz, -0.3));
    setFingers(fretArm, 'fist');
    turnHand(strumArm, _v.copy(gx).multiplyScalar(0.75).addScaledVector(gy, -0.6), _v2.copy(gz).negate());
    setFingers(strumArm, 'pick');
  }

  // ---- drums ------------------------------------------------------------------------------------

  private drums(m: Member, f: AudioFeatures, dt: number, beatT: number) {
    const kit = this.kit!;
    const st = f.state, playing = f.playing;
    m.lift = 0;
    m.faceYaw = 0;
    m.move(dt);
    m.play('sit');
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    const beat = f.beatCount;
    const bar = Math.floor(beat / 4);
    const inBar = beat % 4;
    // which drum each hand plays right now, and how often (strokes per beat)
    type Piece = keyof K.DrumKit['pieces'];
    let rPiece: Piece = 'ride', lPiece: Piece = 'snare';
    let rRate = 2, lRate = 0.5, lOff = 1;
    if (!playing) {
      rRate = 0;
      lRate = 0;
      rPiece = 'floor';
    } else if (st === 'calm') {
      rPiece = 'hihat';
      rRate = 1;
      lRate = 0;
    } else if (st === 'breakdown') {
      rPiece = 'ride';
      rRate = 1;
      lRate = 0.5;
    } else if (st === 'build') {
      // snare roll that speeds up through the build
      rPiece = 'snare';
      lPiece = 'snare';
      rRate = lRate = f.buildUp > 0.66 ? 4 : f.buildUp > 0.33 ? 2 : 1;
      lOff = 0.5 / rRate;
    } else {
      rPiece = st === 'drop' ? 'ride' : 'hihat';
      if (st === 'drop' && inBar === 0) rPiece = 'crash';
      if (bar % 4 === 3 && inBar === 3) {
        // a fill on the last beat of every fourth bar: down the toms
        const k = Math.floor(f.beatPhase * 4);
        const order: Piece[] = ['tom1', 'tom2', 'floor', 'floor'];
        rPiece = order[k];
        lPiece = order[Math.max(0, k - 1)];
        rRate = lRate = 4;
        lOff = 0.125;
      }
    }
    if (rPiece === 'hihat') rPiece = 'ride'; // the hi-hat is on the left: the right hand stays on the ride side
    const fwd = m.local(0, 0, 1);
    for (const [arm, piece, rate, off, stick] of [
      [m.arms.R, rPiece, rRate, 0, m.sticks[0]],
      [m.arms.L, lPiece, lRate, lOff, m.sticks[1]],
    ] as [Arm, Piece, number, number, THREE.Group][]) {
      setFingers(arm, 'fist');
      const p = kit.pieces[piece];
      const hit = p.hit.getWorldPosition(new THREE.Vector3());
      let lift = 0.12;
      if (rate > 0) {
        const t = (beatT - off) * rate;
        const ph = t - Math.floor(t);
        lift = Math.pow(Math.sin(Math.PI * ph), 0.8) * Math.min(0.28, 0.08 + 0.1 / rate);
        if (ph < 0.08) p.wobble = 1;
      }
      const toward = _v.subVectors(hit, m.group.position).setY(0).normalize();
      const wrist = hit.clone().addScaledVector(toward, -0.3).addScaledVector(_up, 0.1 + lift);
      m.reach(arm, wrist, [1, -0.6, -0.35], 1, dt, 30);
      const hand = arm.hand.getWorldPosition(new THREE.Vector3());
      aimY(stick, hand, hit.clone().addScaledVector(_up, lift * 0.8 + 0.02));
    }
    if (playing) m.nod(0.1 * (0.5 + 0.5 * Math.cos(f.beatPhase * Math.PI * 2)));
    void fwd;
  }

  // ---- keys and decks -----------------------------------------------------------------------------

  private keysPlayer(m: Member, f: AudioFeatures, dt: number, beatT: number) {
    const rig = this.keys.get(m)!;
    m.lift = 0;
    m.move(dt);
    m.play('idle');
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    const press = f.playing ? 0.01 * Math.max(0, Math.cos(f.beatPhase * Math.PI * 2)) : 0;
    const chord = Math.floor(beatT / 4);
    m.reach(m.arms.L, this.keyPoint(rig, 0.15 + 0.15 * hash(chord + m.home.x), press), [0.8, -0.7, -0.6], 1, dt, 10);
    const run = f.playing && f.state !== 'calm' ? 0.04 * Math.sin(beatT * Math.PI) : 0;
    m.reach(m.arms.R, this.keyPoint(rig, 0.6 + 0.25 * hash(chord * 1.9 + m.home.x) + run, press), [0.8, -0.7, -0.6], 1, dt, 12);
    if (f.playing) m.nod(0.08 * (0.5 + 0.5 * Math.cos(f.beatPhase * Math.PI * 2)));
  }

  private dj(m: Member, f: AudioFeatures, dt: number, beatT: number, time: number) {
    const desk = this.desk!;
    m.lift = 0;
    m.faceYaw = Math.atan2(-m.home.x * 0.15, 1);
    m.move(dt);
    const sinceDrop = f.beatCount - this.dropBeat;
    const cheer = f.playing && f.state === 'drop' && sinceDrop < 4;
    m.play(cheer ? 'cheer' : f.playing && f.state !== 'calm' ? 'groove' : 'idle');
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    for (const [i, arm] of [m.arms.R, m.arms.L].entries()) {
      const p = desk.decks[i].getWorldPosition(new THREE.Vector3());
      const scratch = f.playing && (Math.floor(beatT / 8) + i) % 2 === 0 ? Math.sin(beatT * Math.PI * 2) * 0.05 : Math.sin(time + i) * 0.01;
      p.x += scratch;
      p.y += 0.07;
      p.z -= 0.06;
      m.reach(arm, p, [0.8, -0.7, -0.6], cheer ? 0 : 1, dt, 20);
    }
  }

  dispose() {
    for (const m of this.members) m.dispose();
    K.disposeTree(this.group, this.keep);
    this.disposables.forEach((d) => d.dispose());
    for (const mat of this.keep) mat.dispose();
    this.confetti?.dispose();
    FOCUS.reset();
  }
}
