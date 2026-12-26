/**
 * A live band on the main stage, in place of the DJ: photo-textured people (Microsoft Rocketbox, MIT) playing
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
import type { AudioFeatures, SongNow } from '../audio/Analyzer';
import type { BandMember, BandSpec, FreeArm, RapFlow, RapHand, StageWay } from '../config/bands';
import { closeLoop, motionClip, type Motion } from './motions';
import { dressHuman, faceOf } from './human';
import { roundBody } from './smooth';
import { fold } from './studio';
import { addTwistBones, bendElbow, easeElbow, elbowOf, looseElbow, forearmOf, frame, limitWrist, link, measureHand, setFingers as poseFingers, TURNS, turnHand, twistForearm, type Elbow, type Forearm, type HandPose, type HandShape } from './hands';
import './skinning';
import { Life, Spring, turnBone, wander, worldTurn, type Now } from './life';
import { movesFor, type MoveSet } from './moves';
import { Mover, Seam, type Act, type Repertoire, type Take } from './mover';
import { repertoires, withTakes } from './repertoire';
import { Brain, type Mate, type Plan, type Senses } from './brain';
import { around, type Spot } from './around';
import { during, FIRST, greetingOf, nods, STAYS, towards, type Greeting, type Hail } from './hail';
import { FOCUS, STAGE } from './Stage';
import { BACKING, LEAD, RAP } from '../audio/score';
import { Face, type Acting } from './Face';
import { ownOf } from '../performers/loader';
import { HIPS, RealPerformer, aimBone, hdMaterial, skinMaterial } from './RealPerformer';
import * as K from './bandKit';

const FLOOR = STAGE.floorY;
const RISER_H = 0.5;

type Clip = 'talk' | 'crab' | 'howl' | 'trick0' | 'trick1' | 'idle' | 'groove' | 'bounce' | 'cheer' | 'wave' | 'walk' | 'run' | 'crouch' | 'sit';
const CLIP_NAMES: Partial<Record<Clip, string>> = {
  idle: 'Idle', groove: 'Dance (groove)|8', bounce: 'Dance (party bounce)|8', cheer: 'Cheer', wave: 'Wave',
  walk: 'Walk', run: 'Run', crouch: 'Crouch idle', sit: 'Sit idle (chair)',
};
/** how fast the captured walk and run really go (m/s), so feet don't slide */
const WALK_SPEED = 1.35, RUN_SPEED = 2.9;
/** hip height of the body the motion file was made on */
/** dance and gesture clips loop on the beat grid; idle, walk, run, sit and crouch go at their own pace */
/** what the recordings can carry them through (the rest is still a clip: sitting, kneeling, a trick) */
const ACT: Partial<Record<Clip, Act>> = { idle: 'stand', groove: 'groove', bounce: 'loud', talk: 'talk', walk: 'go', run: 'go', crab: 'go' };
const BEAT_LOCKED = new Set<Clip>(['groove', 'bounce', 'cheer', 'wave']);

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

interface Limb {
  upper: THREE.Bone;
  fore: THREE.Bone;
  hand: THREE.Bone;
  a: number;
  b: number;
  /** an arm: how its two halves are turned when it hangs */
  rest?: [THREE.Quaternion, THREE.Quaternion];
  /** which way the elbow is out */
  out?: THREE.Vector3;
}

interface Arm extends Limb, HandShape {
  /** +1 = the player's left (+X when facing the crowd), -1 = right */
  side: number;
  w: number;
  target: THREE.Vector3;
  /** a smoothed copy of the target, so hands glide between positions */
  smooth: THREE.Vector3;
  fresh: boolean;
  /** how fast the hand goes, where the shoulder is on the body (in the member's own frame), and how far the hand trails behind the wrist */
  speed: THREE.Vector3;
  root: THREE.Vector3;
  trail: THREE.Vector3;
  /** the collarbone, and how far the shoulder is up now (radians) */
  collar: THREE.Object3D;
  lift: number;
  /** what the hand is doing, where the wrist and the grip were a moment ago (in the member's own frame) and which way the thing in it stood; how much of that is still to be let go of */
  task: string;
  wrist: THREE.Vector3;
  held: THREE.Vector3;
  stood: THREE.Vector3;
  /** how far the change from the clip to the hand's own work has come */
  on: number;
  away: THREE.Vector3;
  aim: THREE.Vector3;
  still: number;
  /** which way the hand is turned (in the member's own frame), eased */
  turned: THREE.Quaternion | null;
  /** how far the elbow has gone round for the wrist's sake, and the forearm that turns with the hand */
  swivel: number;
  forearm: Forearm;
  /** which way the elbow bends */
  elbow: Elbow;
}

const _r = new THREE.Vector3(), _a = new THREE.Vector3(), _s = new THREE.Vector3(), _d = new THREE.Vector3(), _pp = new THREE.Vector3(), _e = new THREE.Vector3(), _w = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** (an arm, or a leg: hip, knee, ankle) */
/**
 * Turn an upper arm to `goal`. From hanging to straight up there is no shortest way round (the sleeve would
 * twist one way or the other by chance): the further it goes, the more it goes by way of `via`, the side.
 */
function aimOver(bone: THREE.Object3D, child: THREE.Object3D, goal: THREE.Vector3, via: THREE.Vector3) {
  const at = bone.getWorldPosition(new THREE.Vector3()), is = child.getWorldPosition(new THREE.Vector3()).sub(at).normalize(), to = goal.clone().sub(at).normalize();
  const over = THREE.MathUtils.smoothstep(is.angleTo(to), 1.2, 2.6);
  const straight = new THREE.Quaternion().setFromUnitVectors(is, to);
  if (over > 0) straight.slerp(new THREE.Quaternion().setFromUnitVectors(via, to).multiply(_q1.setFromUnitVectors(is, via)), over);
  const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(straight);
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(_q1).invert().multiply(world)).normalize();
  bone.updateWorldMatrix(false, true);
}

/** turns `bone` so that its child lies towards `goal` (matrices up to date, and left to whoever asks) */
function pointAt(bone: THREE.Object3D, child: THREE.Object3D, goal: THREE.Vector3) {
  const at = _v.setFromMatrixPosition(bone.matrixWorld), is = _v2.setFromMatrixPosition(child.matrixWorld).sub(at).normalize(), to = _v3.copy(goal).sub(at).normalize();
  const turn = _q1.setFromUnitVectors(is, to).multiply(worldTurn(bone, _q2));
  bone.quaternion.copy(worldTurn(bone.parent!, _q3).invert().multiply(turn)).normalize();
}

/** `via`: an arm (see aimOver); with less than full weight its wrist and elbow are that far on the way from the clip's pose */
function solveArm(arm: Limb, target: THREE.Vector3, pole: THREE.Vector3, weight: number, via?: THREE.Vector3) {
  if (weight < 0.01) return;
  if (via) {
    // (an arm that is only just being taken over has its elbow where the clip has it)
    if (weight < 0.08) arm.out?.set(0, 0, 0);
    if (weight < 0.99) {
      const S = arm.upper.getWorldPosition(new THREE.Vector3()), E = arm.fore.getWorldPosition(new THREE.Vector3()), W = arm.hand.getWorldPosition(new THREE.Vector3());
      const a = W.clone().sub(S).normalize();
      // (a way that would lead through the shoulder goes round by the side)
      const near = new THREE.Line3(W, target).closestPointToPoint(S, true, new THREE.Vector3()).distanceTo(S);
      const round = 0.42 * Math.sin(Math.PI * weight) * (1 - THREE.MathUtils.smoothstep(near, 0.05, 0.4));
      const bend = E.sub(S).addScaledVector(a, -a.dot(E)).normalize();
      target = W.clone().lerp(target, weight).addScaledVector(via, round);
      pole = bend.lerp(pole.clone().normalize(), weight);
    }
    // the more the arm is its own, the less it matters how the clip had it: it always turns up from the same place,
    // or the sleeve would wind round one way or the other whenever the clip's arm passes behind the shoulder
    if (arm.rest) {
      arm.upper.quaternion.slerp(arm.rest[0], weight);
      arm.fore.quaternion.slerp(arm.rest[1], weight);
      arm.upper.updateWorldMatrix(false, true);
    }
    weight = 1;
  }
  const S = arm.upper.getWorldPosition(_s);
  const dir = _d.copy(target).sub(S);
  let d = dir.length();
  const maxD = arm.a + arm.b - 0.003;
  d = THREE.MathUtils.clamp(d, 0.08, maxD);
  dir.normalize();
  const cosA = THREE.MathUtils.clamp((arm.a * arm.a + d * d - arm.b * arm.b) / (2 * arm.a * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const p = _pp.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  if (arm.out) {
    // an elbow swings round to where it should be (with the hand straight in line with it, that can be the other side from one moment to the next)
    const was = _w.copy(arm.out).addScaledVector(dir, -arm.out.dot(dir));
    if (was.lengthSq() > 0.02) {
      was.normalize();
      const turn = Math.atan2(_e.crossVectors(was, p).dot(dir), was.dot(p)), most = 7 * tick;
      if (Math.abs(turn) > most) p.copy(was).applyAxisAngle(dir, Math.sign(turn) * most);
    }
    arm.out.copy(p);
  }
  const elbow = _e.copy(S).addScaledVector(dir, arm.a * cosA).addScaledVector(p, arm.a * sinA);
  const wrist = _w.copy(S).addScaledVector(dir, d);
  if (via) aimOver(arm.upper, arm.fore, elbow, via);
  else aimBone(arm.upper, arm.fore, elbow, weight);
  aimBone(arm.fore, arm.hand, wrist, weight);
}

/** Point an object's +Y axis from `from` towards `to`, placed at `from`. */
function aimY(obj: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  obj.position.copy(from);
  const dir = _v3.subVectors(to, from);
  if (dir.lengthSq() < 1e-8) return;
  obj.quaternion.setFromUnitVectors(_up, dir.normalize());
}

const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();

/** the length of this frame, for hands that open and close */
let tick = 1 / 60, clock = 0;
const setFingers = (arm: Arm, pose: HandPose, vary?: (finger: number) => number, other?: HandPose) => poseFingers(arm, pose, tick, clock, vary, other);

/** how a mic lies in the hand (radians off straight across the palm), and how far its ball is from the fist */
const MIC_LEAN = 0.3, MIC_BALL = 0.1;
/** a drumstick points on from the forearm more than a mic does; held a hand's width from its end */
const STICK_LEAN = 1.05, STICK_GRIP = 0.1, STICK = 0.42;

/** spots on a triangle: its middle, the middles of its sides, and in from its corners */
const BETWEEN = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]];

class Member {
  readonly group = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly mixer: THREE.AnimationMixer;
  private readonly actions: Partial<Record<Clip, THREE.AnimationAction>> = {};
  private cur: THREE.AnimationAction | null = null;
  clip: Clip = 'idle';
  readonly bone: Record<'hips' | 'spine' | 'spine2' | 'neck' | 'head', THREE.Bone>;
  private readonly lips: THREE.Object3D | null;
  private readonly mouthParts: Acting;
  /** singing out loud, and the head going up for a long note: eased, 0..1 */
  belt = 0;
  headUp = 0;
  /** round whatever stands in the way */
  route: ((from: Spot, to: Spot) => Spot) | null = null;
  /** who they are walking round, and on which side */
  past: { of: object; side: number } | null = null;
  /** the way round whoever is in the way */
  dodge: ((to: Spot) => Spot) | null = null;
  private nearest = 99;
  private tired = 0;
  /** the free hand while rapping: eased in and out */
  rap = 0;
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
  /** how far the fretting fingers slant towards the headstock: as the forearm does */
  slant = 0.85;
  /** from the pick to the wrist, along the neck, across the strings and out of the guitar */
  readonly picks = new THREE.Vector3(-0.08, 0.1, 0.05);
  disposables: { dispose(): void }[] = [];

  /** how fast their own walk and run really go (m/s), and which way the sideways one goes */
  private walkSpeed = WALK_SPEED;
  private runSpeed = RUN_SPEED;
  private crabSide = 1;
  /** going sideways, eyes on the crowd */
  strafe = false;
  /** a trick they are in the middle of, and how long it still lasts */
  trick: Clip | null = null;
  trickLeft = 0;

  /** the small things that make them a person: weight, breath, where they look, their own feel for the beat */
  readonly life: Life;
  /** which way the face points, on the head bone */
  private readonly ahead = new THREE.Vector3(0, 0, 1);
  /** several recordings for the same thing, taken in turn; `at`: which one now, `lead`: beats each starts into its loop */
  private readonly sets: Partial<Record<Clip, THREE.AnimationAction[]>> = {};
  private readonly leads = new Map<THREE.AnimationAction, number>();
  private phrase = -1;
  /** the music as they hear it */
  private readonly hears = {} as AudioFeatures;
  /** the line they are on, the beat it began on, and whether the hand tells it along with the recording */
  line = 0;
  lineAt = 0;
  tells = false;
  private onLine = false;
  /** what they want, and why (brain.ts); the drummer and whoever stands at keys or decks has their hands full */
  brain: Brain | null = null;
  plan: Plan | null = null;
  /** the show has a place for them now */
  set = true;
  /** who they have their eyes on */
  watching: string | null = null;
  /** a visitor has picked them, and how they said hello the last time (hail.ts) */
  hail: Hail | null = null;
  greeted: Greeting | null = null;
  /** long recordings to go through instead of loops, once they have come (mover.ts) */
  mover: Mover | null = null;
  private seam: Seam | null = null;
  private carried: THREE.Object3D[] = [];
  /** the mover has the body this frame, and had it in the last one */
  rides = false;
  private rode = false;
  private beatNow = 0;
  private bpmNow = 0;
  /** has to get to the very spot (a fixed mic, a piano) */
  exact = false;
  /** at a keyboard or the decks: they dance on the spot, or their arms wouldn't be where the keys are */
  tied = false;
  /** how fast they are going (m/s) */
  going = 0;
  private readonly lastGoal = new THREE.Vector3();

  constructor(gltf: GLTF, moves: THREE.AnimationClip[], motions: Map<string, Motion>, readonly spec: BandMember, private readonly does?: MoveSet) {
    const human = (this.human = dressHuman(gltf, RealPerformer.anisotropy));
    this.model = cloneSkinned(gltf.scene);
    this.group.add(this.model);
    // an artist's own model stays exactly as it was approved
    const own = ownOf(gltf);
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || own || human) return;
      m.frustumCulled = false;
      roundBody(m);
      let mat = (m.material as THREE.MeshStandardMaterial).clone();
      mat.envMapIntensity = 0.8;
      mat = hdMaterial(mat);
      if (mat.name === 'Face') {
        const bones = (m as THREE.SkinnedMesh).skeleton?.bones.map((x) => x.name) ?? [];
        skinMaterial(mat, [bones.indexOf('Face_LEye'), bones.indexOf('Face_REye')]);
      }
      m.material = mat;
      this.disposables.push(mat);
    });
    if (!own) addTwistBones(this.model, !human && spec.bareArms);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.model.updateMatrixWorld(true);
    const b = (n: string) => this.model.getObjectByName(n) as THREE.Bone;
    // (the arms hang from the neck joint on these bodies: only the head may nod)
    const neck = b('LeftShoulder')?.parent === b('Neck') ? b('Head') : b('Neck');
    this.bone = { hips: b('Hips'), spine: b('Spine'), spine2: b('Spine2') ?? b('Spine1') ?? b('Spine'), neck, head: b('Head') };
    // hands, jaw and eyelids are measured in the resting pose, before any clip plays
    const shapes = { Left: measureHand(b('LeftHand'), 'Left', 1), Right: measureHand(b('RightHand'), 'Right', -1) };
    const front = new THREE.Vector3(0, 0, 1), elbows = { Left: elbowOf(b('LeftArm'), b('LeftForeArm'), b('LeftHand'), 1, front), Right: elbowOf(b('RightArm'), b('RightForeArm'), b('RightHand'), -1, front) };
    const forearms = { Left: forearmOf(b('LeftForeArm'), b('LeftHand'), 1), Right: forearmOf(b('RightForeArm'), b('RightHand'), -1) };
    const seed = spec.at[0] * 3.7 + spec.at[1];
    this.life = new Life(seed);
    this.ahead.applyQuaternion(b('Head').getWorldQuaternion(new THREE.Quaternion()).invert());
    const theirs = own?.wear(this.model, seed, spec.mood, RealPerformer.anisotropy), worn = theirs ?? (human ? faceOf(gltf, this.model, seed, spec.mood) : undefined);
    if (theirs) this.disposables.push(theirs);
    this.mouthParts = worn?.face ?? new Face(this.model, seed, spec.mood);
    this.lips = worn?.lips ?? this.model.getObjectByName('Face_MUpperLip') ?? null;
    // one motion file for everyone: a body with longer or shorter legs scales how high the hips ride
    this.standing = this.bone.hips.position.y;
    const legs = this.standing / HIPS;
    moves.forEach(closeLoop);
    const clips = Math.abs(legs - 1) < 0.004 ? moves : moves.map((c) => {
      const out = c.clone();
      for (const t of out.tracks) if (t.name === 'Hips.position') t.values = t.values.map((v) => v * legs);
      return out;
    });
    for (const [k, n] of Object.entries(CLIP_NAMES) as [Clip, string][]) {
      const clip = clips.find((a) => a.name === n);
      if (clip) {
        const a = this.mixer.clipAction(k === 'crouch' && spec.role !== 'vocals' ? this.halfCrouch(clip, clips) : clip);
        a.setLoop(THREE.LoopRepeat, Infinity);
        this.actions[k] = a;
      }
    }
    this.ownMoves(motions, clips.find((a) => a.name === CLIP_NAMES.idle));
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
    for (const h of [shapes.Left, shapes.Right]) for (const j of h.joints) j.open.copy(j.bone.quaternion);
    const arm = (pre: 'Left' | 'Right', side: number): Arm => {
      const upper = b(`${pre}Arm`), fore = b(`${pre}ForeArm`), hand = b(`${pre}Hand`);
      const a = upper.getWorldPosition(new THREE.Vector3()).distanceTo(fore.getWorldPosition(new THREE.Vector3()));
      const bb = fore.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
      return { upper, fore, hand, a, b: bb, side, w: 0, target: new THREE.Vector3(), smooth: new THREE.Vector3(), fresh: true, collar: b(`${pre}Shoulder`) ?? upper, lift: 0, task: '', rest: [upper.quaternion.clone(), fore.quaternion.clone()], out: new THREE.Vector3(), speed: new THREE.Vector3(), trail: new THREE.Vector3(), root: this.group.worldToLocal(upper.getWorldPosition(new THREE.Vector3())), wrist: new THREE.Vector3(), held: new THREE.Vector3(), stood: new THREE.Vector3(), away: new THREE.Vector3(), aim: new THREE.Vector3(), on: 0, still: 0, turned: null, swivel: 0, forearm: forearms[pre], elbow: elbows[pre], ...shapes[pre] };
    };
    this.arms = { L: arm('Left', 1), R: arm('Right', -1) };
    const hip = b('LeftUpLeg'), knee = b('LeftLeg'), ankle = b('LeftFoot');
    const at = [hip, knee, ankle].map((x) => x.getWorldPosition(new THREE.Vector3()));
    this.waist = b('Spine1') ?? this.bone.spine2;
    this.collars = [b('LeftShoulder') ?? this.arms.L.upper, b('RightShoulder') ?? this.arms.R.upper];
    this.ankle = Math.max(0.05, at[2].y - this.group.getWorldPosition(new THREE.Vector3()).y);
    this.kickLeg = { upper: b('RightUpLeg'), fore: b('RightLeg'), hand: b('RightFoot'), a: at[0].distanceTo(at[1]), b: at[1].distanceTo(at[2]) };
    this.leg = { upper: hip, fore: knee, hand: ankle, a: at[0].distanceTo(at[1]), b: at[1].distanceTo(at[2]) };
    this.feet = [this.leg, this.kickLeg].map((leg) => ({ leg, k: 0, at: new THREE.Vector3(), q: new THREE.Quaternion(), from: new THREE.Vector3(), fromQ: new THREE.Quaternion(), u: 1, want: new THREE.Vector3(), wantQ: new THREE.Quaternion(), toe: new THREE.Vector3(), off: new THREE.Vector3(), spot: new THREE.Vector3(), was: new THREE.Vector3(), up: 0, held: false, late: false }));
    this.toes = [b('LeftToeBase'), b('RightToeBase')];
    this.home = new THREE.Vector3(spec.at[0], 0, spec.at[1]);
    this.pos = this.home.clone();
    this.goal = this.home.clone();
    this.play('idle', 0);
  }

  /** A player's low stance: halfway into the crouch with the back upright, so the guitar stays in their hands. */
  private halfCrouch(crouch: THREE.AnimationClip, clips: THREE.AnimationClip[]) {
    const idle = clips.find((a) => a.name === CLIP_NAMES.idle);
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
    const next = this.actions[c] ?? this.actions.idle!, same = this.clip === c;
    this.clip = this.actions[c] ? c : 'idle';
    if (next === this.cur) return;
    // (one recording into the next of its kind: with time to get there)
    if (same && fade > 0) fade = 0.8;
    const lead = this.leads.get(next) ?? 0;
    if (this.fading > 0 && fade > 0 && this.posed) {
      // still on the way into the last one: from the pose they are in now, not from either clip
      this.mixer.stopAllAction();
      this.blend = { from: this.posed.map(([, , now]) => now.clone()), hips: this.hipsNow.clone(), left: fade, fade };
      next.reset().setEffectiveWeight(1).play();
      next.time = lead * next.getClip().duration;
      this.cur = next;
      this.fading = fade;
      return;
    }
    this.blend = null;
    this.fading = fade;
    next.reset().setEffectiveWeight(1).play();
    next.time = lead * next.getClip().duration;
    if (this.cur && fade > 0) this.cur.crossFadeTo(next, fade, false);
    else if (this.cur) this.cur.stop();
    this.cur = next;
  }

  /**
   * The same music, as this person feels it: a little late, by their own amount. Every phrase (16 beats, each
   * counting from a beat of their own) they go on to the next of their recordings.
   */
  hear(f: AudioFeatures, time: number, tight: number) {
    const h = Object.assign(this.hears, f), beatT = Math.max(0, f.beatCount + f.beatPhase - (f.playing ? this.life.behind(time, f.bpm || 120) * tight : 0));
    h.beatCount = Math.floor(beatT);
    h.beatPhase = beatT - h.beatCount;
    this.beatNow = beatT;
    this.bpmNow = f.playing ? f.bpm || 0 : 0;
    const phrase = Math.floor((beatT + 16 * hash(this.life.seed * 2.9)) / 16);
    if (phrase !== this.phrase) {
      this.phrase = phrase;
      for (const [k, list] of Object.entries(this.sets) as [Clip, THREE.AnimationAction[]][]) if (k !== 'talk' && list.length) this.actions[k] = list[THREE.MathUtils.euclideanModulo(phrase, list.length)];
    }
    return h;
  }
  /** a line of theirs begins (or a long one goes on past two bars): something new to do with it */
  follow(singing: boolean, beatT: number) {
    if ((singing && !this.onLine) || beatT - this.lineAt > 8 || beatT < this.lineAt) {
      this.line++;
      this.lineAt = beatT;
      const list = this.sets.talk;
      this.tells = (!!list?.length || !!this.mover?.has.talk.length) && this.pick('tells', [true, false], this.line);
      if (this.tells && list?.length) this.actions.talk = list![this.line % list!.length];
    }
    this.onLine = singing;
  }
  /** one from a list for as long as `key` stays the same; every one of them comes up before any comes again, and none twice running */
  pick<T>(what: string, list: readonly T[], key: number): T {
    let bag = this.bags.get(what);
    if (!bag || bag.of !== list) this.bags.set(what, (bag = { of: list, key: NaN, left: [], now: 0 }));
    if (bag.key !== key) {
      bag.key = key;
      if (!bag.left.length) {
        bag.left = list.map((_, i) => i).sort((a, b) => hash(a * 3.7 + key * 1.9 + this.life.seed) - hash(b * 3.7 + key * 1.9 + this.life.seed));
        if (list.length > 1 && list[bag.left[0]] === list[bag.now]) bag.left.push(bag.left.shift()!);
      }
      bag.now = bag.left.shift()!;
    }
    return list[bag.now];
  }
  private readonly bags = new Map<string, { of: readonly unknown[]; key: number; left: number[]; now: number }>();

  /** dance clips loop over a whole number of beats, locked to the beat grid */
  sync(f: AudioFeatures, dt: number) {
    const a = this.cur;
    if (!a || this.rides) return;
    if (this.clip === 'walk' || this.clip === 'run') {
      a.timeScale = this.walking ? Math.max(0.5, this.going / (this.clip === 'run' ? this.runSpeed : this.walkSpeed)) : 1;
      return;
    }
    if (this.clip === 'crab') {
      a.timeScale = (Math.max(0.5, this.going) / 1.25) * (Math.sign(this.goal.x - this.pos.x) === this.crabSide ? 1 : -1);
      return;
    }
    if (!BEAT_LOCKED.has(this.clip) || !f.playing) {
      a.timeScale = this.sets[this.clip] ? 0.93 + 0.14 * hash(this.life.seed + 0.7) : 1;
      return;
    }
    const beatLen = 60 / Math.max(60, f.bpm || 120);
    const d = a.getClip().duration;
    const nat = Math.max(1, Math.round(d / beatLen));
    a.timeScale = d / (nat * beatLen);
    const beatT = f.beatCount + f.beatPhase;
    const want = ((((beatT + Math.round((this.leads.get(a) ?? 0) * nat)) % nat) + nat) % nat / nat) * d;
    a.time = Math.max(0, want - dt * a.timeScale);
  }

  /** the recordings are here: from now on they move with these */
  give(has: Repertoire) {
    let s = Math.floor(Math.abs(this.life.seed) * 7919) + 17;
    this.mover = new Mover(has, this.bone.hips.parent ? this.standing : 1, () => ((s = (s * 16807) % 2147483647) / 2147483647));
    this.carried = this.mover.bones.map((n) => this.model.getObjectByName(n)!);
    this.seam = new Seam(this.carried.length);
    this.mover.x = this.pos.x;
    this.mover.z = this.pos.z;
    this.mover.yaw = this.yaw;
  }
  /** one of our own people, built in Blender (human.ts) */
  readonly human: boolean;
  /** points on what they wear (and on their skin), from the hips to the neck, where they are now */
  trunk() {
    const out: number[] = [], low = this.bone.hips.getWorldPosition(new THREE.Vector3()).y - 0.05, high = this.bone.head.getWorldPosition(new THREE.Vector3()).y - 0.02, v = new THREE.Vector3();
    this.model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || (mesh.name !== 'Clothes' && mesh.name !== 'Skin')) return;
      const n = mesh.geometry.attributes.position.count, at = new Float32Array(n * 3), idx = mesh.geometry.index!;
      const add = (x: number, y: number, z: number) => { if (y > low && y < high) out.push(x, y, z); };
      for (let i = 0; i < n; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(at, i * 3);
        add(v.x, v.y, v.z);
      }
      // (between points far apart, as on the light copies, there is cloth as well)
      for (let i = 0; i < idx.count; i += 3) {
        const t = [idx.getX(i) * 3, idx.getX(i + 1) * 3, idx.getX(i + 2) * 3];
        if (t.every((k, e) => Math.hypot(at[k] - at[t[(e + 1) % 3]], at[k + 1] - at[t[(e + 1) % 3] + 1], at[k + 2] - at[t[(e + 1) % 3] + 2]) < 0.03)) continue;
        for (const w of BETWEEN) add(...([0, 1, 2].map((c) => at[t[0] + c] * w[0] + at[t[1] + c] * w[1] + at[t[2] + c] * w[2]) as [number, number, number]));
      }
    });
    return new Float32Array(out);
  }
  /** how high the hips are in the resting pose */
  private standing = HIPS;

  /** how long they have been a step away from where they mean to stand; and shifting over to it on the spot */
  private about = 0;
  private shifts = false;
  /** the recording carries them: over the floor, round, and to a stop */
  private ride(dt: number) {
    const mv = this.mover!, left = Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z), fast = Math.hypot(mv.v.x, mv.v.z);
    // (nobody goes round and round the very spot they mean to stand on: once that near, they stop, and shift over to it)
    this.about = this.walking && this.exact && left < 0.8 ? this.about + dt : 0;
    if (this.about > 0.7 && left < 0.5) this.shifts = true;
    else if (left < 0.1 || left > 0.6) this.shifts = false;
    // (at the mic they lean to it before they take a step)
    this.walking = !this.shifts && (this.walking ? left > (this.exact ? 0.07 : 0.16 + 0.24 * fast) : left > (this.exact ? (this.atIt > 0.5 ? 0.26 : 0.14) : 0.42));
    // no headway for a while: they leave it, and are fine where they are
    if (!this.walking || left < this.nearest - 0.08 || this.goal.distanceToSquared(this.lastGoal) > 0.1) { this.nearest = this.walking ? left : 99; this.tired = 0; }
    else if ((this.tired += dt) > (this.exact ? 4 : 1.8)) { this.tired = 0; if (!this.exact) this.goal.set(this.pos.x, this.goal.y, this.pos.z); }
    const by = (this.walking && this.route?.(this.pos, this.goal)) || this.goal, to = this.walking && this.dodge ? this.dodge(by) : by;
    mv.x = this.pos.x;
    mv.z = this.pos.z;
    mv.yaw = this.yaw;
    mv.update(dt, { act: this.walking ? 'go' : ACT[this.clip] ?? 'stand', to, left, pace: this.exact ? Math.min(this.speed, 0.8 + left) : this.speed, face: this.faceYaw, strafe: this.strafe, keen: !!this.hail || this.tied, exact: this.exact || this.tied, beat: this.beatNow, bpm: this.bpmNow });
    this.pos.set(mv.x, this.pos.y, mv.z);
    this.yaw = mv.yaw;
    this.going = this.walking ? Math.hypot(mv.v.x, mv.v.z) : 0;
    this.lastGoal.copy(this.goal);
  }

  /** walk towards `goal`, turning to face where they go, then to `faceYaw` */
  move(dt: number) {
    this.rides = !!this.mover && this.clip in ACT;
    if (this.rides) {
      this.ride(dt);
      this.group.position.set(this.pos.x, this.baseY + this.lift, this.pos.z);
      this.group.rotation.y = this.yaw;
      this.model.position.y -= this.model.position.y * damp(8, dt);
      this.model.position.z -= this.model.position.z * damp(5, dt);
      return;
    }
    // (whoever is there stays put: no getting up from a crouch for a hand's breadth)
    this.walking = Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) > (!this.mover ? 0.12 : this.exact ? (this.walking ? 0.07 : 0.14) : this.walking ? 0.16 : 0.45);
    const to = (this.walking && this.route?.(this.pos, this.goal)) || this.goal;
    const dx = to.x - this.pos.x, dz = to.z - this.pos.z;
    const dist = Math.max(1e-6, Math.hypot(dx, dz));
    let want = this.faceYaw;
    // nobody is at full speed at once: they turn into it, get going, and slow down before they stop
    const follows = this.goal.distanceToSquared(this.lastGoal) > 1e-6;
    this.lastGoal.copy(this.goal);
    let v = 0;
    if (this.walking) {
      v = this.pace;
      if (this.stride !== 'crab') v *= 0.2 + 0.8 * THREE.MathUtils.smoothstep(Math.cos(angleTo(this.yaw, Math.atan2(dx, dz))), -0.2, 0.8);
      if (!follows) v = Math.min(v, 0.3 + Math.sqrt(6 * Math.max(0, Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) - 0.12)));
    }
    this.going += THREE.MathUtils.clamp(v - this.going, -7 * dt, (this.stride === 'run' ? 7 : 3.5) * dt);
    if (!this.walking) this.going = 0;
    if (this.walking) {
      const step = Math.min(dist, this.going * dt);
      this.pos.x += (dx / dist) * step;
      this.pos.z += (dz / dist) * step;
      if (this.stride !== 'crab') want = Math.atan2(dx, dz);
    }
    this.yaw += angleTo(this.yaw, want) * damp(this.walking ? 7 : 3.5, dt);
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

  /** an arm is taken over from the clip, and given back to it, in 0.35 s: from rest and to rest */
  private weigh(arm: Arm, weight: number, dt: number) {
    arm.on += THREE.MathUtils.clamp(weight - arm.on, -dt / 0.35, dt / 0.35);
    arm.w = THREE.MathUtils.smoothstep(arm.on, 0, 1);
  }

  /** out by an arm's own side, and a little forward */
  private side(arm: Arm) {
    return this.local(0.85 * arm.side, 0, 0.53, new THREE.Vector3()).normalize();
  }

  /** an arm that goes up takes the shoulder with it: with the hand over the head the shoulder has risen some 10 cm */
  private shoulderUp(arm: Arm, to: THREE.Vector3, dt: number) {
    if (arm.collar === arm.upper) return;
    const from = arm.upper.getWorldPosition(new THREE.Vector3()), high = Math.acos(THREE.MathUtils.clamp((from.y - to.y) / Math.max(0.05, from.distanceTo(to)), -1, 1));
    arm.lift += (0.65 * THREE.MathUtils.smoothstep(high, 1.5, 2.7) * arm.w - arm.lift) * damp(10, dt);
    turnBone(arm.collar, this.local(0, 0, 1, from), arm.lift * arm.side);
    arm.collar.updateWorldMatrix(true, true);
  }

  /** a hand that gets something else to do is brought there, it doesn't jump */
  private glide(arm: Arm, task: string, was: THREE.Vector3, at: THREE.Vector3, dt: number) {
    const p = this.group.worldToLocal(at.clone());
    if (task !== arm.task || p.distanceTo(arm.aim) > Math.max(0.12, 8 * dt)) {
      arm.task = task;
      arm.still = arm.w > 0.05 ? 1 : 0;
      arm.away.copy(was).sub(p);
    } else arm.still *= Math.exp(-9 * dt);
    arm.aim.copy(p);
    return this.group.localToWorld(p.addScaledVector(arm.away, arm.still));
  }
  /** remember where the hand is, for that */
  private note(arm: Arm) {
    arm.hand.updateWorldMatrix(true, false);
    this.group.worldToLocal(arm.wrist.setFromMatrixPosition(arm.hand.matrixWorld));
    this.group.worldToLocal(arm.held.copy(arm.grip).applyMatrix4(arm.hand.matrixWorld));
  }

  /** turn a hand: fingers and palm this way, as far as the arm is there */
  palmTo(arm: Arm, fingers: THREE.Vector3, palm: THREE.Vector3, dt: number) {
    const mine = this.group.getWorldQuaternion(new THREE.Quaternion()), is = arm.hand.getWorldQuaternion(new THREE.Quaternion());
    frame(arm.fingers, arm.palm, _m1).transpose();
    const want = mine.clone().invert().multiply(new THREE.Quaternion().setFromRotationMatrix(frame(fingers.normalize(), palm.normalize(), _m2).multiply(_m1)));
    if (arm.turned) arm.turned.rotateTowards(want, Math.min(TURNS * dt, arm.turned.angleTo(want) * damp(26, dt)));
    else arm.turned = want;
    is.slerp(mine.multiply(arm.turned), THREE.MathUtils.smoothstep(arm.w, 0.2, 0.9));
    arm.hand.quaternion.copy(arm.hand.parent!.getWorldQuaternion(_q1).invert().multiply(is));
    easeElbow(arm, arm, this.local(1, 0, 0, _v), dt);
    this.flop(arm);
    limitWrist(arm, 0.72);
  }

  /** move a hand to `target` (smoothed), elbows towards `pole` (member frame) */
  reach(arm: Arm, target: THREE.Vector3, pole: [number, number, number], weight: number, dt: number, rate = 18, task = '') {
    // an arm that was hanging starts from where it hangs
    if (arm.fresh || (weight && arm.w < 0.05)) arm.smooth.copy(arm.hand.getWorldPosition(_v));
    arm.fresh = false;
    this.weigh(arm, weight, dt);
    if (task) target = this.glide(arm, task, arm.wrist, target, dt);
    else arm.task = '';
    // (and no hand is faster than 5 m/s)
    if (rate > 40 || dt <= 0) {
      const go = _v.copy(target).sub(arm.smooth).multiplyScalar(damp(rate, dt));
      arm.smooth.add(go.clampLength(0, 5 * dt));
      arm.speed.set(0, 0, 0);
    } else {
      // a hand has weight: it gets going, goes a little past, and comes back
      const w = rate * 1.7, n = Math.max(1, Math.ceil(dt * 120)), h = Math.min(dt, 0.1) / n;
      for (let i = 0; i < n; i++) {
        arm.speed.addScaledVector(_v.copy(target).sub(arm.smooth).multiplyScalar(w * w).addScaledVector(arm.speed, -1.36 * w), h).clampLength(0, 5);
        arm.smooth.addScaledVector(arm.speed, h);
      }
    }
    this.shoulderUp(arm, arm.smooth, dt);
    solveArm(arm, arm.smooth, this.local(pole[0] * arm.side, pole[1], pole[2], _v2), arm.w, this.side(arm));
    looseElbow(arm, dt);
    if (rate <= 40) {
      arm.trail.lerp(_v.copy(arm.speed), damp(14, dt));
      this.flop(arm);
    }
    this.note(arm);
  }

  /** the hand trails behind the wrist, like the end of a whip */
  private flop(arm: Arm) {
    const fast = arm.trail.length() * arm.w;
    if (fast < 0.05) return;
    const to = _v.copy(arm.fingers).applyQuaternion(arm.hand.getWorldQuaternion(_q1)).normalize(), axis = _v2.crossVectors(to, _v3.copy(arm.trail).normalize().negate()), much = axis.length();
    if (much > 0.05) turnBone(arm.hand, axis.divideScalar(much), Math.min(0.5, 0.16 * fast * much));
  }

  /** the clip for getting about: a walk, or a run when they're in a hurry */
  get stride(): Clip {
    return this.strafe && this.actions.crab ? 'crab' : this.speed > 2 ? 'run' : 'walk';
  }

  /** as fast as asked, as far as their own walk can be hurried */
  private get pace() {
    const s = this.stride;
    return s === 'run' ? this.speed : Math.min(this.speed, (s === 'crab' ? 1.25 : this.walkSpeed) * 1.55);
  }

  /** their own recordings in place of the ones everybody has */
  private ownMoves(motions: Map<string, Motion>, idle?: THREE.AnimationClip) {
    const own = this.does;
    if (!own) return;
    const hips = this.bone.hips.position.y;
    const action = (name?: string) => {
      const m = name ? motions.get(name.replace('~', '')) : undefined;
      return m && { m, a: this.mixer.clipAction(motionClip(m, hips, idle, name![0] === '~')) };
    };
    const put = (as: Clip, name?: string) => {
      const has = action(name);
      if (!has) return;
      const { m, a } = has;
      if (m.kind === 'once') a.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
      else a.setLoop(THREE.LoopRepeat, Infinity);
      this.actions[as] = a;
      if (as === 'walk') this.walkSpeed = m.speed;
      if (as === 'run') this.runSpeed = m.speed;
      if (as === 'crab') this.crabSide = m.side || 1;
    };
    put('walk', own.walk);
    put('run', own.run);
    put('howl', own.howl);
    put('crab', own.crab);
    put('trick0', own.tricks?.[0]);
    put('trick1', own.tricks?.[1]);
    for (const [as, names] of [['idle', own.stand], ['groove', own.groove], ['bounce', own.loud], ['talk', own.talk]] as const) {
      const list = names.map((n) => action(n)?.a).filter((a): a is THREE.AnimationAction => !!a);
      if (!list.length) continue;
      list.forEach((a, i) => {
        a.setLoop(THREE.LoopRepeat, Infinity);
        // (nobody starts at the beginning)
        this.leads.set(a, as === 'talk' ? 0 : hash(this.life.seed * 1.3 + i * 0.77));
      });
      this.sets[as] = list;
      this.actions[as] = list[0];
    }
  }

  get hasTricks() { return !!(this.actions.trick0 ?? this.actions.trick1); }

  /** one of their tricks, if they have any: done once, on the spot */
  startTrick(pick: number) {
    const has = (['trick0', 'trick1'] as Clip[]).filter((c) => this.actions[c]);
    if (!has.length || this.trick) return;
    this.trick = has[Math.floor(Math.abs(pick) * has.length) % has.length];
    this.trickLeft = this.actions[this.trick]!.getClip().duration - 0.15;
  }

  /**
   * Take hold of something: bring the palm to `at` with the thing lying across it along `axis` (towards
   * the thumb side). `lean` turns it from straight across the palm towards the fingers, the way a stick
   * lies. The palm faces `palm`, or whichever way keeps the wrist straight.
   */
  hold(arm: Arm, at: THREE.Vector3, axis: THREE.Vector3, lean: number, palm: THREE.Vector3 | null, pole: [number, number, number], weight: number, dt: number, task = '') {
    this.weigh(arm, weight, dt);
    if (arm.w < 0.01) return;
    if (task) at = this.glide(arm, task, arm.held, at, dt);
    this.shoulderUp(arm, at, dt);
    const inHand = this.heldAxis(arm, lean, new THREE.Vector3());
    const A = axis.clone().normalize(), mine = this.group.getWorldQuaternion(new THREE.Quaternion());
    if (task && arm.still > 0.01) A.lerp(arm.stood.clone().applyQuaternion(mine), arm.still).normalize();
    arm.stood.copy(A).applyQuaternion(mine.invert());
    const F = new THREE.Vector3(), N = new THREE.Vector3(), wrist = new THREE.Vector3();
    const want = new THREE.Quaternion(), clip = arm.hand.getWorldQuaternion(new THREE.Quaternion());
    const elbow = this.local(pole[0] * arm.side, pole[1], pole[2], new THREE.Vector3());
    const start: [THREE.Bone, THREE.Quaternion][] = [arm.upper, arm.fore].map((x) => [x, x.quaternion.clone()]);
    F.copy(at).sub(arm.upper.getWorldPosition(_v));
    for (let pass = 0; pass < (palm ? 1 : 3); pass++) {
      if (palm) N.copy(palm);
      else N.crossVectors(F, A).multiplyScalar(arm.side);
      frame(inHand, arm.palm, _m1).transpose();
      want.setFromRotationMatrix(frame(A, N, _m2).multiply(_m1));
      wrist.copy(arm.grip).applyQuaternion(want).negate().add(at);
      for (const [x, q] of start) x.quaternion.copy(q);
      arm.upper.updateWorldMatrix(true, true);
      solveArm(arm, wrist, elbow, arm.w, this.side(arm));
      arm.upper.updateWorldMatrix(true, true);
      F.copy(arm.hand.getWorldPosition(_v)).sub(arm.fore.getWorldPosition(_v2));
    }
    arm.smooth.copy(wrist);
    arm.fresh = false;
    want.copy(clip.slerp(want, arm.w));
    arm.hand.quaternion.copy(arm.hand.parent!.getWorldQuaternion(_q1).invert().multiply(want));
    easeElbow(arm, arm, this.local(1, 0, 0, _v), dt);
    this.settle(arm, arm.grip);
    this.note(arm);
  }

  /** No wrist bends further than a wrist does: the hand gives, and the arm moves so that `point` (hand's own axes: what holds or touches) stays where it is. */
  settle(arm: Arm, point: THREE.Vector3) {
    link(arm);
    const at = point.clone().applyMatrix4(arm.hand.matrixWorld), q = new THREE.Quaternion(), wrist = new THREE.Vector3(), elbow = new THREE.Vector3();
    for (let pass = 0; pass < 4 && limitWrist(arm); pass++) {
      link(arm);
      if (pass === 3) break;
      worldTurn(arm.hand, q);
      const S = _s.setFromMatrixPosition(arm.upper.matrixWorld);
      wrist.setFromMatrixPosition(arm.hand.matrixWorld).add(at).sub(_v.copy(point).applyMatrix4(arm.hand.matrixWorld));
      // the elbow stays on its own side of the line from shoulder to wrist
      const d = THREE.MathUtils.clamp(_d.subVectors(wrist, S).length(), 0.08, arm.a + arm.b - 0.003), dir = _d.normalize();
      const cos = THREE.MathUtils.clamp((arm.a * arm.a + d * d - arm.b * arm.b) / (2 * arm.a * d), -1, 1);
      elbow.setFromMatrixPosition(arm.fore.matrixWorld).sub(S);
      elbow.addScaledVector(dir, -elbow.dot(dir)).normalize().multiplyScalar(arm.a * Math.sqrt(1 - cos * cos)).addScaledVector(dir, arm.a * cos).add(S);
      pointAt(arm.upper, arm.fore, elbow);
      link(arm);
      pointAt(arm.fore, arm.hand, wrist.copy(S).addScaledVector(dir, d));
      arm.hand.quaternion.copy(worldTurn(arm.fore, _q1).invert().multiply(q));
      link(arm);
    }
    arm.hand.updateWorldMatrix(false, true);
  }

  private heldAxis(arm: Arm, lean: number, out: THREE.Vector3) {
    return out.copy(arm.across).multiplyScalar(Math.cos(lean)).addScaledVector(arm.fingers, Math.sin(lean));
  }

  /** Put a thing in the hand, `up` metres along it from where it's held: it goes wherever the hand goes. (`to`: it turns in the fingers and points there.) */
  carry(arm: Arm, obj: THREE.Object3D, lean: number, up: number, to?: THREE.Vector3) {
    arm.hand.updateWorldMatrix(true, false);
    const q = arm.hand.getWorldQuaternion(_q1);
    const axis = this.heldAxis(arm, lean, _v3).applyQuaternion(q);
    obj.position.copy(arm.grip).applyMatrix4(arm.hand.matrixWorld);
    if (to) axis.copy(to).sub(obj.position).normalize();
    obj.position.addScaledVector(axis, -up);
    obj.quaternion.setFromUnitVectors(_up, axis);
  }

  /** hands flat over keys or decks: palms down, fingers forward */
  lay(arm: Arm, dt: number) {
    turnHand(arm, this.local(-0.12 * arm.side, -0.28, 0.95, _v), this.local(0, -0.95, -0.28, _v2));
    easeElbow(arm, arm, this.local(1, 0, 0, _v), dt);
    this.settle(arm, arm.touch.flat);
    // (one finger down, another up)
    setFingers(arm, 'pick', (finger) => 0.35 + 0.35 * wander(clock * 3.1, finger * 1.7 + arm.side));
  }

  /** When both hands are where they will be: the forearms turn with them. */
  finishArms() {
    const mine = this.group.getWorldQuaternion(new THREE.Quaternion());
    for (const arm of [this.arms.L, this.arms.R]) {
      link(arm);
      limitWrist(arm);
      bendElbow(arm, arm.elbow, mine, tick);
      twistForearm(arm.forearm, arm.hand, tick);
    }
  }

  /**
   * How far aside (metres, to its own side) a gesturing hand has to go, with its wrist at `wrist`, for the face to stay in
   * sight: nobody talks from behind their own hand.
   */
  aside(arm: Arm, wrist: THREE.Vector3): number {
    const c = _v.copy(arm.fingers).multiplyScalar(0.1).applyQuaternion(worldTurn(arm.hand, _q1)).add(wrist).sub(_v2.setFromMatrixPosition(this.bone.head.matrixWorld));
    const x = c.dot(this.local(1, 0, 0, _v2)) * arm.side, z = c.dot(this.local(0, 0, 1, _v2)), smooth = THREE.MathUtils.smoothstep;
    return Math.max(0, 0.25 - x) * smooth(x, -0.4, -0.15) * smooth(z, 0, 0.08) * (1 - smooth(Math.abs(c.y - 0.06), 0.2, 0.34));
  }

  /** where the lips are, and which way the face points */
  mouth(at: THREE.Vector3, facing: THREE.Vector3) {
    const head = this.bone.head.getWorldPosition(_v);
    if (this.lips) {
      this.lips.getWorldPosition(at);
      facing.copy(at).sub(head);
      facing.y -= 0.03;
      facing.normalize();
    } else {
      this.local(0, 0, 1, facing);
      at.copy(head).addScaledVector(facing, 0.1).addScaledVector(_up, 0.02);
    }
  }

  /**
   * The mic at the mouth, from below and the right: its ball in front of the chin, so the lips are seen from the crowd, which looks
   * up at them. Where the fist goes, which way the mic points, and the face's own forward and left.
   */
  micAt() {
    const lips = new THREE.Vector3(), face = new THREE.Vector3();
    this.mouth(lips, face);
    const side = new THREE.Vector3().crossVectors(_up, face).normalize();
    const axis = face.clone().multiplyScalar(-0.62).addScaledVector(_up, 0.7).addScaledVector(side, 0.34).normalize();
    return { at: lips.addScaledVector(face, 0.058).addScaledVector(_up, -0.066).addScaledVector(side, -0.014).addScaledVector(axis, -MIC_BALL), axis, face, side };
  }

  face(singing: boolean, song: SongNow | undefined, time: number, dt: number, effort = 0, eye?: THREE.Vector3) {
    if (eye) this.mouthParts.far = THREE.MathUtils.smoothstep(eye.distanceTo(this.pos), 3, 14);
    this.mouthParts.glad = this.hail ? during(time - this.hail.from, 0.15, STAYS) : 0;
    this.mouthParts.update(singing, song, time, dt, this.belt, effort);
  }

  /** singing out: standing tall, back a little and face up, over the crowd */
  lookUp(a: number) {
    if (a < 0.01) return;
    const axis = this.local(1, 0, 0, new THREE.Vector3());
    turnBone(this.waist, axis, -0.12 * a);
    this.waist.updateWorldMatrix(true, true);
    turnBone(this.bone.neck, axis, -0.34 * a);
    this.group.updateMatrixWorld(true);
  }

  /** every body joint: what the clip gives it, and how it stood once a change of clip was blended in */
  private posed: [THREE.Object3D, THREE.Quaternion, THREE.Quaternion][] | null = null;
  private readonly hipsClip = new THREE.Vector3();
  private readonly hipsNow = new THREE.Vector3();
  /** seconds left of the change into this clip */
  private fading = 0;
  private blend: { from: THREE.Quaternion[]; hips: THREE.Vector3; left: number; fade: number } | null = null;
  /**
   * Advance the clip. three.js doesn't rewrite a joint whose animated value hasn't changed, so what
   * nod() added last frame is taken off first; otherwise the nods pile up until they fold over.
   */
  animate(dt: number) {
    const hips = this.bone.hips;
    if (!this.posed) {
      this.posed = [];
      hips.traverse((b) => {
        if (/^(Hips|Spine\d?|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase))$/.test(b.name)) this.posed!.push([b, b.quaternion.clone(), b.quaternion.clone()]);
      });
      this.hipsClip.copy(hips.position);
    }
    if (this.rides) {
      const mv = this.mover!;
      this.carried.forEach((b, i) => b.quaternion.fromArray(mv.pose, i * 4));
      hips.position.set(mv.hips.x, mv.hips.y, mv.hips.z);
      this.seam!.apply(this.carried, hips, mv.cut || !this.rode, dt, mv.act === 'go' ? 0.1 : 0.17);
      // (up from a crouch or a seat: the feet are wherever they are now)
      if (!this.rode) for (const x of this.feet) { x.held = x.late = false; x.off.set(0, 0, 0); }
      this.rode = true;
      return;
    }
    for (const [b, q] of this.posed) b.quaternion.copy(q);
    hips.position.copy(this.hipsClip);
    this.mixer.update(dt);
    this.fading -= dt;
    this.hipsClip.copy(hips.position);
    const was = this.blend;
    if (was && (was.left -= dt) <= 0) this.blend = null;
    const k = this.blend ? THREE.MathUtils.smoothstep(was!.left / was!.fade, 0, 1) : 0;
    this.posed.forEach(([b, q, now], i) => {
      q.copy(b.quaternion);
      if (k) b.quaternion.slerp(was!.from[i], k);
      now.copy(b.quaternion);
    });
    if (k) hips.position.lerp(was!.hips, k);
    this.hipsNow.copy(hips.position);
    this.seam?.apply(this.carried, hips, this.rode, dt, 0.17);
    this.rode = false;
  }

  private readonly feet: { leg: Limb; k: number; at: THREE.Vector3; q: THREE.Quaternion; from: THREE.Vector3; fromQ: THREE.Quaternion; u: number; want: THREE.Vector3; wantQ: THREE.Quaternion; toe: THREE.Vector3; off: THREE.Vector3; spot: THREE.Vector3; was: THREE.Vector3; up: number; held: boolean; late: boolean }[];
  private readonly toes: (THREE.Object3D | undefined)[];
  private readonly handsAt = [0, 1].map(() => ({ side: 1, w: 0, fwd: 0, up: 0, out: 0, vy: 0, y: 0 }));

  /**
   * The life in the body (life.ts), right after the clip and before the hands and anything else (plant comes after it, and
   * brings every joint's place up to date): `hold` is how much of
   * the head follows their eyes (the rest is the recording's).
   */
  live(dt: number, time: number, now: Omit<Now, 'hands'>, hold: number) {
    [this.arms.L, this.arms.R].forEach((arm, i) => {
      const h = this.handsAt[i], len = arm.a + arm.b;
      h.side = arm.side;
      // (a mic held to the mouth is no gesture)
      h.w = arm.w * (arm.task === 'lips' ? 0.3 : 1);
      h.fwd = (arm.wrist.z - arm.root.z) / len;
      h.up = (arm.wrist.y - arm.root.y) / len;
      h.out = ((arm.wrist.x - arm.root.x) * arm.side) / len;
      if (dt > 0) h.vy += (THREE.MathUtils.clamp((arm.wrist.y - h.y) / dt, -4, 4) - h.vy) * damp(20, dt);
      h.y = arm.wrist.y;
    });
    if (this.hail) {
      now = { ...now, at: towards(this.hail.eye, this.bone.head.getWorldPosition(_v), this.yaw), work: undefined, free: Math.max(now.free, now.free < 0.2 ? 0 : 0.95) };
      hold = Math.max(hold, 0.85);
    }
    // where the clip has the feet, before the hips move over them
    if (this.rides) now = { ...now, stands: false };
    for (const [i, x] of this.feet.entries()) {
      x.toe.setFromMatrixPosition((this.toes[i] ?? x.leg.hand).matrixWorld);
      x.want.setFromMatrixPosition(x.leg.hand.matrixWorld);
      worldTurn(x.leg.hand, x.wantQ);
    }
    this.life.step(dt, time, { ...now, hands: this.handsAt });
    const right = this.local(1, 0, 0, _r), ahead = this.local(0, 0, 1, _a), { hips } = this.bone, over = this.life.shift.x;
    if (Math.abs(over) > 1e-4 || Math.abs(this.life.hips) > 1e-4) {
      const p = hips.getWorldPosition(_v).addScaledVector(right, over);
      // (over one leg the other has to bend, or it wouldn't reach the floor)
      p.y -= 0.35 * Math.abs(over);
      hips.position.copy(hips.parent!.worldToLocal(p));
      turnBone(hips, ahead, this.life.hips);
    }
    this.life.wear({ waist: this.waist, chest: this.bone.spine2, collars: this.collars, head: this.bone.head }, right, ahead, this.ahead, this.yaw, hold);
    this.mouthParts.sees = this.life.eyes;
  }

  /**
   * Feet on the floor stay where they are, whatever the body does over them. When the body has turned or moved too
   * far from one, it steps after it, one foot at a time. `d`: how far the body is let down (the knees bend).
   */
  plant(d: number, on: boolean, dt: number) {
    if (this.rides) return this.grip(d, dt);
    const floor = this.baseY + this.ankle;
    let going = this.feet.some((x) => x.u < 1);
    const off = this.feet.map((x) => (x.k > 0.5 ? Math.max(Math.hypot(x.want.x - x.at.x, x.want.z - x.at.z) / 0.075, x.wantQ.angleTo(x.q) / 0.38) : 0));
    this.feet.forEach((x, i) => {
      x.want.y += d;
      // (a foot the recording itself lifts goes with the recording)
      const hold = on && x.want.y < floor + 0.045;
      if (x.k < 0.03) {
        x.at.copy(x.want);
        x.q.copy(x.wantQ);
        x.u = 1;
      }
      x.k += THREE.MathUtils.clamp((hold ? 1 : 0) - x.k, -dt / 0.14, dt / 0.1);
      if (hold && !going && off[i] > 1 && off[i] >= off[1 - i]) {
        x.u = 0;
        x.from.copy(x.at);
        x.fromQ.copy(x.q);
        going = true;
      }
      if (x.u < 1) {
        x.u = Math.min(1, x.u + dt / (off[i] > 4 ? 0.2 : 0.32));
        const u = x.u * x.u * (3 - 2 * x.u);
        x.at.lerpVectors(x.from, x.want, u);
        x.q.slerpQuaternions(x.fromQ, x.wantQ, u);
        this.life.leg = i ? 1 : -1;
      }
      x.at.y = x.want.y;
      if (x.k <= 0 && d < 0.004) return;
      const k = THREE.MathUtils.smoothstep(x.k, 0, 1), to = x.want.clone().lerp(x.at, k), flat = x.wantQ.clone().slerp(x.q, k);
      if (x.u < 1) to.y += 0.055 * Math.sin(Math.PI * x.u) * k;
      this.setLeg(x.leg, to, flat, i);
    });
    this.group.updateMatrixWorld(true);
  }

  /** a foot the recording has on the floor stays on that very spot, by the toes, until it is lifted again */
  private grip(d: number, dt: number) {
    const mv = this.mover!, let_ = Math.exp(-12 * dt);
    this.feet.forEach((x, i) => {
      x.want.y += d;
      const down = mv.down[i] && this.lift < 0.02;
      // (after a step to catch up it is put down again once it's about there)
      // (nor while it is still on its way there: from one recording into the next, the new one's foot may be down already)
      const v = dt > 0 ? Math.hypot(x.toe.x - x.was.x, x.toe.z - x.was.z) / dt : 0;
      x.was.copy(x.toe);
      if (down && !x.held && v < 0.45 && x.off.length() < (x.late ? 0.03 : 0.2)) {
        x.held = true;
        x.late = false;
        x.spot.set(x.toe.x + x.off.x, 0, x.toe.z + x.off.z);
      } else if (!down) x.held = x.late = false;
      if (x.held) {
        x.off.set(x.spot.x - x.toe.x, 0, x.spot.z - x.toe.z);
        // (too far from under them: they step after it)
        if (x.off.length() > 0.2) { x.held = false; x.late = true; x.off.setLength(0.2); }
      } else x.off.multiplyScalar(let_);
      const far = x.off.length();
      if (far < 0.002 && d < 0.004 && x.up < 0.002) return;
      const to = _v2.copy(x.want).add(x.off).clone();
      // a foot that has to get somewhere else is picked up for it
      x.up += ((!x.held && mv.down[i] ? 0.045 * Math.min(1, Math.max(v / 1.5, far / 0.1)) : 0) - x.up) * (1 - Math.exp(-22 * dt));
      to.y += x.up;
      this.setLeg(x.leg, to, x.wantQ, i);
    });
    this.group.updateMatrixWorld(true);
  }

  /** the ankle there, the foot turned like that; the knee keeps pointing where the recording has it (forward, when the leg is too straight to tell) */
  private setLeg(leg: Limb, to: THREE.Vector3, flat: THREE.Quaternion, i: number) {
    leg.upper.updateWorldMatrix(true, true);
    const at = (b: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld), S = at(leg.upper), line = at(leg.hand).sub(S).normalize(), knee = at(leg.fore).sub(S);
    knee.addScaledVector(line, -knee.dot(line)).addScaledVector(this.local((i ? -1 : 1) * 0.16, 0, 1, _v3), 0.03);
    solveArm(leg, to, knee, 1);
    leg.hand.quaternion.copy(worldTurn(leg.fore, _q1).invert().multiply(flat));
  }

  /** leaned over by `a` radians from the waist, eyes still on the crowd; the chest and head turned by `twist` */
  lean(a: number, twist: number) {
    const axis = this.local(1, 0, 0, new THREE.Vector3());
    turnBone(this.waist, axis, a);
    turnBone(this.waist, _up, twist * 0.62);
    this.waist.updateWorldMatrix(true, true);
    turnBone(this.bone.neck, axis, -a * 0.7);
    turnBone(this.bone.neck, _up, twist * 0.38);
    this.group.updateMatrixWorld(true);
  }

  /** how far they bend to a mic that stands there (forward, left), and how much of that */
  private readonly bent = new THREE.Vector2();
  private atIt = 0;
  /** singing into a mic that stands there: they bend to it, or draw back from it, so the mouth stays at `ball` whatever else the body does */
  toMic(ball: THREE.Vector3 | null, dt: number) {
    this.atIt += ((ball ? 1 : 0) - this.atIt) * damp(5, dt);
    if (this.atIt < 0.01) { this.bent.set(0, 0); return; }
    if (ball) {
      const lips = new THREE.Vector3(), way = new THREE.Vector3(), c = THREE.MathUtils.clamp;
      this.mouth(lips, way);
      const from = this.waist.getWorldPosition(new THREE.Vector3()), up = Math.max(0.25, lips.y - from.y), fwd = this.local(0, 0, 1, new THREE.Vector3());
      const now = lips.clone().sub(from).dot(fwd), d = ball.clone().sub(lips), to = now + d.dot(fwd) - 0.075, r = Math.hypot(now, up);
      // (the neck makes up for part of it, so the waist does a little more)
      const x = c(1.12 * (Math.asin(c(to / r, -0.9, 0.9)) - Math.atan2(now, up)), -0.6, 0.4), y = c(d.dot(this.local(1, 0, 0, way)) / up, -0.35, 0.35), k = damp(16, dt);
      this.bent.x += (x - this.bent.x) * k;
      this.bent.y += (y - this.bent.y) * k;
    }
    this.lean(this.bent.x * this.atIt, 0);
    this.sway(-this.bent.y * this.atIt);
  }

  /** the weight goes from one leg to the other: the chest tips to the side, the head stays level */
  sway(a: number) {
    const axis = this.local(0, 0, 1, new THREE.Vector3());
    turnBone(this.waist, axis, a);
    this.waist.updateWorldMatrix(true, true);
    turnBone(this.bone.neck, axis, -a * 0.8);
    this.group.updateMatrixWorld(true);
  }

  /** shoulders pulled up by these amounts (radians) */
  shrug(l: number, r: number) {
    const axis = this.local(0, 0, 1, new THREE.Vector3());
    turnBone(this.collars[0], axis, l);
    turnBone(this.collars[1], axis, -r);
    this.group.updateMatrixWorld(true);
  }

  /**
   * Knees bent: the body has been let down by `d` metres (lift), the feet stay on the floor. With `step`
   * the feet also work on the eighths, heels in and out with one foot slipping forward at a time.
   */
  knees(d: number, step: number, beatT: number) {
    if (d < 0.004 && step < 0.02) return;
    const t = beatT * 2, up = Math.sin(Math.PI * (t % 1));
    for (const [i, leg] of [this.leg, this.kickLeg].entries()) {
      const side = i ? -1 : 1, mine = Math.floor(t) % 2 === i ? up : 0;
      const flat = leg.hand.getWorldQuaternion(new THREE.Quaternion());
      const to = leg.hand.getWorldPosition(new THREE.Vector3()).addScaledVector(_up, d + 0.035 * mine * step);
      to.add(this.local(side * 0.03 * Math.cos(Math.PI * t) * step, 0, (mine * 0.13 - 0.03) * step, _v3));
      flat.premultiply(_q3.setFromAxisAngle(_up, side * 0.42 * Math.cos(Math.PI * t) * step));
      solveArm(leg, to, this.local(side * (0.16 + 0.3 * step * Math.cos(Math.PI * t)), 0.1, 1, new THREE.Vector3()), 1);
      leg.upper.updateWorldMatrix(false, true);
      leg.hand.quaternion.copy(leg.fore.getWorldQuaternion(_q1).invert().multiply(flat));
    }
    this.group.updateMatrixWorld(true);
  }

  /** nod the head (and a little of the chest) forward by `a` radians */
  nod(a: number) {
    const axis = this.local(1, 0, 0, _v);
    turnBone(this.bone.spine2, axis, a * 0.3);
    turnBone(this.bone.neck, axis, a * 0.7);
  }

  /** one foot up on a wedge, leaning in over the knee; eases in and out. `top` = where the ankle goes */
  footUp(top: THREE.Vector3 | null, sway: number, dt: number) {
    this.up += ((top ? 1 : 0) - this.up) * damp(top ? 5 : 8, dt);
    if (top) this.step.copy(top);
    if (this.up < 0.01) return;
    const { upper, fore, hand } = this.leg, k = this.up;
    const flat = hand.getWorldQuaternion(new THREE.Quaternion());
    const from = hand.getWorldPosition(new THREE.Vector3());
    // the foot rises before it goes forward, so it clears the edge
    const to = from.clone().lerp(this.step, k);
    to.y = from.y + (this.step.y - from.y) * Math.min(1, k * 1.6);
    solveArm(this.leg, to, this.local(0.12, 0.25, 1, new THREE.Vector3()), 1);
    upper.updateWorldMatrix(false, true);
    hand.quaternion.copy(fore.getWorldQuaternion(_q1).invert().multiply(flat));
    const axis = this.local(1, 0, 0, new THREE.Vector3());
    turnBone(this.waist, axis, k * (0.42 + sway));
    // eyes stay on the crowd
    this.waist.updateWorldMatrix(true, true);
    turnBone(this.bone.neck, axis, -k * 0.2);
    this.group.updateMatrixWorld(true);
  }
  private up = 0;
  private readonly step = new THREE.Vector3();
  readonly leg: Limb;
  private readonly collars: THREE.Object3D[];
  /** how far each part of a rapper's own way of standing has come in: knees, footwork, jumping, a bowed head */
  readonly ease = { bend: 0, step: 0, jump: 0, bow: 0, twist: 0, tip: 0, sway: 0 };
  /** the right leg: the foot on the bass drum */
  readonly kickLeg: Limb;
  /** the lowest back joint that doesn't carry the legs (on these bodies the thighs hang from the spine) */
  private readonly waist: THREE.Object3D;
  /** how high the ankle sits above the sole */
  readonly ankle: number;

  dispose() {
    this.mixer.stopAllAction();
    this.disposables.forEach((d) => d.dispose());
  }
}

/** the free hand of a rapper with no style of their own set */
const USUAL: Pick<StageWay, 'soft' | 'loud'> = { soft: ['none', 'offer', 'none'], loud: ['both', 'wide', 'fist'] };
const HYPE = ['pump', 'none', 'point', 'sway', 'on', 'none'] as const;
const RAP_HANDS: RapHand[] = ['chop', 'bounce', 'over', 'sweep'];

/** the dancers' figure now (0..4): a new one every two bars */
const danceFigure = (beatT: number) => Math.floor(hash(Math.floor(beatT / 8) * 2.3 + 0.7) * 5);
/** a figure is hit on the beat and held */
const snapTo = (beatT: number) => 1 - Math.pow(1 - Math.min(1, (beatT % 1) * 2.6), 3);

/** where one hand is in the dancers' figure (i: 0 left, 1 right) */
function figureHand(m: Member, arm: Arm, i: number, beatT: number) {
  const figure = danceFigure(beatT), snap = snapTo(beatT), odd = Math.floor(beatT) % 2, ph = beatT % 1;
  const up = _up, fwd = m.local(0, 0, 1), out = m.local(i ? -1 : 1, 0, 0), mine = odd === i;
  const p = arm.upper.getWorldPosition(new THREE.Vector3());
  if (figure === 0) { // punching forward, left and right in turn
    p.addScaledVector(fwd, mine ? 0.16 + 0.36 * snap : 0.5 - 0.34 * snap).addScaledVector(up, mine ? 0.02 : -0.16).addScaledVector(out, 0.03);
  } else if (figure === 1) { // both up over the head, then down by the hips
    const h = odd ? 1 - snap : snap;
    p.addScaledVector(up, -0.34 + 0.84 * h).addScaledVector(fwd, 0.2).addScaledVector(out, 0.16);
  } else if (figure === 2) { // arms crossed on the chest, then thrown open
    const o = odd ? snap : 1 - snap;
    p.addScaledVector(fwd, 0.3 - 0.12 * o).addScaledVector(up, -0.14 + 0.12 * o).addScaledVector(out, -0.22 + 0.62 * o);
  } else if (figure === 3) { // one hand up to the crowd, pumping
    if (i) p.addScaledVector(up, 0.4 + 0.12 * Math.cos(ph * Math.PI * 2)).addScaledVector(fwd, 0.2).addScaledVector(out, 0.06);
    else p.addScaledVector(up, -0.36).addScaledVector(fwd, 0.16).addScaledVector(out, 0.14);
  } else { // both arms swung to one side and the other
    const s = (odd ? 1 : -1) * (snap * 2 - 1) * (i ? -1 : 1);
    p.addScaledVector(fwd, 0.36).addScaledVector(up, -0.06).addScaledVector(out, 0.1 + 0.24 * s);
  }
  return p;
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
  /** the top of the singer's monitor wedge, where a foot can go */
  private wedge: THREE.Vector3 | null = null;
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
  private readonly vocalist: Member | null;
  private leader: Member | null = null;
  private leadFor = 0;
  /** who is with a visitor now: the spot, the screens and the cameras go to them */
  private guest: Member | null = null;
  /** where each of them stands (the floor darkens under their feet) */
  readonly standing: THREE.Vector3[] = [];
  /** the crowd answers the singer (call and response): a crowd mood to show, or null */
  crowdMood: number | null = null;

  constructor(readonly spec: BandSpec, models: Map<string, GLTF>, motions: Map<string, Motion>, accent: string) {
    this.keep = new Set(Object.values(this.mats) as THREE.Material[]);
    this.mats.glow.color.set(accent);
    const moves = models.get('moves')?.animations ?? [];
    const own = movesFor(spec);
    for (const [i, s] of spec.members.entries()) {
      const g = models.get(s.id);
      if (!g) continue;
      const m = new Member(g, moves, motions, s, own[i]);
      this.members.push(m);
      this.group.add(m.group);
    }
    this.vocalist = this.members.find((m) => m.spec.role === 'vocals') ?? null;
    for (const m of this.members) if (/vocals|mc|hype|guitar|bass/.test(m.spec.role)) m.brain = new Brain(m.spec, spec, m === this.vocalist);
    this.buildGear();
  }

  private buildGear() {
    const { mats, spec } = this;
    // (each thing's still parts are folded into a few; `held` is what the band moves or plays on it)
    const put = (o: THREE.Object3D, x: number, y: number, z: number, yaw = 0, held?: unknown) => {
      fold(o, held);
      o.position.set(x, y, z);
      o.rotation.y = yaw;
      this.group.add(o);
      return o;
    };
    const micStand = (x: number, z: number, yaw: number, ball: THREE.Vector3) => {
      const s = K.makeMicStand(mats, ball);
      put(s.root, x, FLOOR, z, yaw, s.parts);
      this.stands.push({ s, usual: ball.clone() });
    };
    // drum riser and kit
    if (this.members.some((m) => m.spec.role === 'drums')) put(K.makeRiser(5.2, 3.4, RISER_H, mats), 0, FLOOR, -19.7);
    if (spec.lamps) {
      put(K.makeRiser(8.4, 0.9, RISER_H / 2, mats), 0, FLOOR, -17.55);
      const lamps = K.makeLamps([[8.2, 0.13, -17.085], [5, 0.37, -17.985]]);
      put(lamps.obj, 0, FLOOR, 0);
      this.disposables.push(lamps);
    }
    for (const m of this.members) {
      const r = m.spec.role;
      const [x, z] = m.spec.at;
      const fwd = m.local(0, 0, 1);
      if (r === 'drums') {
        m.baseY = FLOOR + RISER_H;
        this.drummer = m;
        this.kit = K.makeDrumKit(m.sitHip, '#1d1e26', mats);
        put(this.kit.root, x, FLOOR + RISER_H, z, 0, this.kit);
        for (let i = 0; i < 2; i++) {
          const st = K.makeStick(STICK, mats);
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
        const spot = new THREE.Vector3(x, 0, z + 0.62);
        micStand(spot.x, spot.z, 0, new THREE.Vector3(0, m.headH - 0.1, -0.1));
        this.backingSpots.set(m, spot);
        this.things.push({ x: spot.x, z: spot.z, r: 0.14 });
      }
      if (r === 'keys' || r === 'mc') {
        const rig = K.makeKeyboard(0.98, mats);
        const yaw = Math.atan2(-x * 0.25, 1);
        put(rig.root, x, FLOOR, z, yaw, rig);
        m.faceYaw = yaw;
        m.yaw = yaw;
        this.keys.set(m, rig);
        if (r === 'mc') micStand(x + Math.cos(yaw) * 0.72 + Math.sin(yaw) * 0.4, z + Math.cos(yaw) * 0.4 - Math.sin(yaw) * 0.72, yaw, new THREE.Vector3(-0.72, m.headH - 0.1, -0.1));
      }
      if (r === 'dj') {
        const desk = K.makeDjDesk(mats);
        // turned a little towards the middle, the DJ with it
        m.faceYaw = m.yaw = Math.atan2(-x * 0.06, 1);
        put(desk.root, x, FLOOR, z, m.yaw, desk);
        m.baseY = FLOOR + desk.riser;
        this.desk = { ...desk, member: m };
      }
      if (r === 'vocals' || r === 'mc' || r === 'hype') {
        if (!(r === 'vocals' && m.spec.guitar)) {
          m.handMic = K.makeHandMic(mats, spec.stickMic && r === 'vocals');
          this.group.add(m.handMic);
        }
      }
      if ((r === 'vocals' || r === 'guitar' || r === 'bass') && m.pos.z > -16.5) {
        // a monitor wedge at the front member's feet, facing them
        const wx = x + fwd.x * 0.9, wz = z + 0.95;
        put(K.makeWedge(mats), wx, FLOOR, wz, 0);
        this.things.push({ x: wx, z: wz, r: 0.38 });
        if (r === 'vocals' && !m.spec.guitar) this.wedge = new THREE.Vector3(wx, FLOOR + 0.34, wz);
      }
      m.move(0);
    }
    for (const m of this.members) m.dodge = (to) => this.dodge(m, to);
    const v = this.vocalist;
    if (v && spec.throne) {
      this.throne = new THREE.Vector3(v.spec.at[0], 0, v.spec.at[1]);
      put(K.makeThrone(v.sitHip - 0.1, mats), this.throne.x, FLOOR, this.throne.z - 0.05);
      v.play('sit', 0);
    }
    if (v && spec.piano) {
      const [px, pz] = spec.piano.at;
      const rig = K.makePiano(v.sitHip - 0.1, v.sitHip + 0.25, mats);
      put(rig.root, px, FLOOR, pz, spec.piano.facing, rig);
      const at = spec.piano.facing, s = Math.sin(at), c = Math.cos(at);
      micStand(px + s * 0.4 + c * 0.86, pz + c * 0.4 - s * 0.86, at, new THREE.Vector3(-0.86, v.sitHip + 0.68, -0.1));
      this.piano = { ...rig, seat: new THREE.Vector3(px, 0, pz), facing: spec.piano.facing };
      const { seat, facing } = this.piano;
      for (const m of this.members) m.route = (from, to) => around(from, to, seat, facing);
    }
    if (v && spec.bigDrum) {
      const [bx, bz] = spec.bigDrum;
      const d = K.makeBigDrum(mats);
      put(d.root, bx, FLOOR, bz, 0, d);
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
        micStand(x, z + 0.46, 0, new THREE.Vector3(0, v.headH - 0.1, -0.1));
        this.things.push({ x, z: z + 0.42, r: 0.14 });
        this.micSpots.push(new THREE.Vector3(x, 0, z));
      }
    }
    if (spec.confetti) {
      this.confetti = new K.Confetti();
      this.group.add(this.confetti.mesh);
    }
  }

  private giveGuitar(m: Member, kind: 'guitar' | 'bass') {
    const g = K.makeGuitar(kind, m.spec.finish ?? '#121216', this.mats);
    fold(g.root, g);
    m.group.updateMatrixWorld(true);
    const hips = m.bone.hips.getWorldPosition(new THREE.Vector3());
    const placed = new THREE.Group();
    placed.add(g.root);
    // hung from the strap: body in front of the hips, the neck rising towards the player's left
    const right = m.local(-1, 0, 0), fwd = m.local(0, 0, 1);
    placed.position.copy(hips).addScaledVector(right, kind === 'bass' ? 0.19 : 0.12).addScaledVector(fwd, kind === 'bass' ? 0.185 : 0.19);
    placed.position.y += kind === 'bass' ? 0.02 : 0.07;
    placed.rotation.set(-0.1, m.yaw - (kind === 'bass' ? 0.1 : 0.24), kind === 'bass' ? 0.44 : 0.46, 'YXZ');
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
    // the strap: from the upper horn over the shoulder, across the back and round to the end of the body
    const p = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const sg = m.spec.lefty ? -1 : 1;
    const from = (o: THREE.Object3D, l: number, up2: number, f: number) => p(o).addScaledVector(right, -l * sg).addScaledVector(_up, up2).addScaledVector(fwd, f);
    const neck = m.bone.neck === m.bone.head ? m.bone.head.parent! : m.bone.neck, chest = m.bone.spine2;
    const strap = K.makeStrap(
      [p(g.horn), from(chest, 0.1, 0.02, 0.165), from(neck, 0.105, -0.055, 0.1), from(neck, 0.115, 0.005, -0.015), from(neck, 0.07, -0.07, -0.125), from(chest, -0.02, 0.02, -0.17), from(chest, -0.13, -0.16, -0.14), from(m.bone.hips, -0.2, 0.12, -0.03), p(g.tail)],
      [fwd, fwd, _up.clone().add(fwd), _up, fwd.clone().negate().add(_up), fwd.clone().negate(), fwd.clone().negate().addScaledVector(right, 0.6 * sg), right.clone().multiplyScalar(sg), right.clone().multiplyScalar(sg)].map((v) => v.clone()),
      // (both its ends are on the guitar)
      [1, 0.25, 0, 0, 0, 0, 0.4, 1, 1], m.bone.spine, m.bone.spine2, this.mats, m.human ? m.trunk() : undefined,
    );
    this.group.add(strap);
    m.bone.spine.attach(holder);
    m.guitar = { ...g, holder, lefty: !!m.spec.lefty, kind };
    m.disposables.push({ dispose: () => { K.disposeTree(holder, this.keep); K.disposeTree(strap, this.keep); } });
  }

  // ---------------------------------------------------------------------------------------------

  /** where the visitor looks from */
  readonly eye = new THREE.Vector3(0, 3, 12);
  update(dt: number, f: AudioFeatures, time: number) {
    tick = dt;
    clock = time;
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

    // whoever the music puts out front leads: the others make room, the cameras follow
    const lead = this.leaderNow(f);
    this.leadFor += dt;
    if (lead !== this.leader && (!this.leader || !f.playing || this.leadFor > 3.5 || (this.leader.spec.role !== 'mc' && lead?.spec.role !== 'mc'))) {
      this.leader = lead;
      this.leadFor = 0;
      FOCUS.turn++;
    }

    for (const [i, m] of this.members.entries()) {
      (this.standing[i] ??= new THREE.Vector3()).copy(m.group.position);
      // (a walk back to a stand is timed as they go)
      if (changed || m.exact || !m.set) m.set = this.staged(m, f, block);
      if (!m.set && m.brain) this.mind(m, f, dt, time);
      else m.plan = null;
      if (m.hail) this.attend(m, time);
      if (m.walking) this.stepAround(m, dt);
      // (the players are tighter than the rest, and the drummer is the beat)
      const role = m.spec.role, h = m.hear(f, time, role === 'drums' ? 0 : role === 'guitar' || role === 'bass' || role === 'keys' || role === 'dancer' ? 0.4 : 1), beatT = h.beatCount + h.beatPhase;
      switch (role) {
        case 'drums': this.drums(m, h, dt, beatT, time); break;
        case 'guitar': case 'bass': this.strings(m, h, dt, beatT, time); break;
        case 'keys': this.keysPlayer(m, h, dt, beatT, time); break;
        case 'dj': this.dj(m, h, dt, beatT, time); break;
        case 'vocals': case 'mc': case 'hype': this.singer(m, h, dt, beatT, time); break;
        case 'dancer': this.dancer(m, h, dt, beatT, time); break;
      }
      m.finishArms();
      if (m.spec.role !== 'vocals' && m.spec.role !== 'mc' && m.spec.role !== 'hype') {
        // a player's face goes with the playing: most of all in their own solo
        const solo = m === this.leader && this.leadFor > 0, hit = m.spec.role === 'drums' && f.state === 'drop' ? 0.55 : 0;
        const song = f.playing && f.song?.timed ? f.song : undefined, along = !!song && this.along(m, song);
        m.face(along, along ? song : undefined, time, dt, along ? 0 : f.playing ? Math.max(solo ? 0.85 : 0, hit, f.state === 'drop' ? 0.25 : f.state === 'groove' ? 0.1 : 0) : 0, this.eye);
      }
    }
    this.setStands(dt);
    // cymbals and the big drum shake after a hit
    if (this.kit) for (const p of Object.values(this.kit.pieces)) {
      p.wobble *= Math.exp(-dt * 7);
      if (p.cymbal) p.obj.rotation.z = Math.sin(time * 30) * 0.06 * p.wobble;
      else p.obj.scale.setScalar(1 + 0.025 * p.wobble);
    }
    if (this.desk) for (const [i, p] of this.desk.platters.entries()) p.rotation.y -= dt * (f.playing ? 3.5 : 0) * (i ? 1 : 1.02);
    this.confetti?.update(dt, time);
    // the stage cameras follow whoever leads
    const star = this.guest ?? this.leader ?? this.vocalist;
    if (star) {
      FOCUS.band = true;
      FOCUS.plays = star.spec.role === 'drums' ? 'drums' : star.guitar && star !== this.vocalist ? 'strings' : '';
      star.bone.head.getWorldPosition(FOCUS.head);
      (star.guitar?.lefty ? star.arms.L : star.arms.R).hand.getWorldPosition(FOCUS.hands);
      // a singer's hand may hang by their side: their close-up is the face and the mic
      if (!star.guitar && (star.spec.role === 'vocals' || star.spec.role === 'mc')) FOCUS.hands.lerp(FOCUS.head, 0.8);
    }
  }

  /** a visitor has picked one of them */
  greet(m: Member, eye: THREE.Vector3, time: number) {
    const T = m.brain?.temper, sings = m === this.vocalist || m.spec.role === 'mc' || m.spec.role === 'hype';
    m.greeted = greetingOf(T?.warmth ?? 0.6, T?.fire ?? 0.5, m.greeted, hash(time * 1.7 + m.life.seed));
    m.hail = { from: time, until: time + STAYS, first: m.greeted, calls: sings, beat: NaN, eye };
    m.trick = null;
    if (this.guest !== m) FOCUS.turn++;
    if (this.guest && this.guest !== m) this.guest.hail = null;
    this.guest = m;
  }

  /** ... and stops for them, turned their way (unless they have a place to be: at the drums, at a mic of their own) */
  private attend(m: Member, time: number) {
    const h = m.hail!;
    if (time > h.until) {
      m.hail = null;
      if (this.guest === m) {
        this.guest = null;
        FOCUS.turn++;
      }
      return;
    }
    if (!m.brain || m.set || m.exact || m.mode === 'kneel') return;
    m.goal.set(m.pos.x, 0, m.pos.z);
    m.strafe = false;
    m.faceYaw = THREE.MathUtils.clamp(Math.atan2(h.eye.x - m.pos.x, h.eye.z - m.pos.z), -1.15, 1.15) * 0.8;
  }

  /** somebody on the stage worth a glance, for a while: whoever leads, or one of the others in turn */
  private mateOf(m: Member, time: number) {
    const n = this.members.length, k = Math.floor(time / 6 + hash(m.life.seed) * 5);
    const o = m.watching ? this.members.find((x) => x.spec.id === m.watching) : this.leader && this.leader !== m && k % 3 ? this.leader : this.members[Math.floor(hash(k * 1.7 + m.life.seed) * n) % n];
    if (!o || o === m) return undefined;
    const dx = o.pos.x - m.pos.x, dz = o.pos.z - m.pos.z, yaw = angleTo(m.yaw, Math.atan2(dx, dz));
    return Math.abs(yaw) < 1.7 ? { yaw, pitch: -Math.atan2(o.baseY - m.baseY, Math.hypot(dx, dz)) * 0.8 } : undefined;
  }

  /** who the song puts out front: the voice that has the line, or the player with the solo */
  private leaderNow(f: AudioFeatures): Member | null {
    const has = (role: string) => this.members.find((m) => m.spec.role === role) ?? null;
    switch (f.playing ? f.song?.lead : 'voice') {
      case 'rap': return has('mc') ?? this.vocalist;
      case 'guitar': return has('guitar') ?? this.vocalist;
      case 'bass': return has('bass') ?? this.vocalist;
      case 'drums': return has('drums') ?? this.vocalist;
      case 'keys': return has('keys') ?? has('guitar') ?? this.vocalist;
      default: return this.vocalist;
    }
  }

  /** a player at the backing mic, ready to sing */
  private atMic(m: Member) {
    const b = this.backingSpots.get(m);
    return !!b && !m.walking && Math.hypot(m.pos.x - b.x, m.pos.z - b.z + 0.42) < 0.35;
  }
  /** at a backing mic they sing the backing lines, and the loud ones along with the lead */
  private along(m: Member, song: SongNow) { return this.atMic(m) && (song.voice === BACKING || (song.voice === LEAD && song.belt > 0.45)); }
  /** does this sung line belong to this singer? (lead voice, rapped, backing: the lead sings that too when nobody else is there for it) */
  private sings(m: Member, line: number) {
    if (line < 0) return false;
    if (m.spec.role === 'mc') return line !== LEAD;
    if (m.spec.role === 'hype') return line === BACKING;
    if (line === BACKING) return !this.members.some((o) => o.spec.role === 'mc' || o.spec.role === 'hype' || this.atMic(o));
    return line === LEAD || (line === RAP && !this.members.some((o) => o.spec.role === 'mc'));
  }

  /** the long recordings have come: everybody who has some goes on with those */
  give(takes: Map<string, Take>) {
    repertoires(this.spec).forEach((names, i) => {
      const has = withTakes(names, takes), m = this.members[i];
      if (has && !m.mover) m.give(has);
    });
    const movers = this.members.map((m) => m.mover).filter((x): x is Mover => !!x), first = this.members.find((m) => m.spec.role === 'dancer')?.mover;
    for (const m of this.members) if (m.mover) {
      m.mover.others = movers;
      // (dancers do the same steps together: that is the show)
      if (m.spec.role === 'dancer' && m.mover !== first) m.mover.follows = first ?? null;
    }
  }

  /** walking players go round each other, not through */
  private stepAround(m: Member, dt: number) {
    for (const o of this.members) {
      if (o === m || Math.abs(o.baseY - m.baseY) > 0.1) continue;
      // somebody already stands where they were going: they stop beside them (at a mic of their own, the other one makes room)
      const at = o.walking ? o.goal : o.pos, gx = m.goal.x - at.x, gz = m.goal.z - at.z, g = Math.hypot(gx, gz);
      const first = !o.walking || o.exact || o.goal.distanceToSquared(o.pos) < m.goal.distanceToSquared(m.pos);
      if (g < 0.85 && first && !m.exact) {
        const fx = m.pos.x - at.x, fz = m.pos.z - at.z, f = Math.hypot(fx, fz) || 1;
        m.goal.set(at.x + (fx / f) * 1.0, m.goal.y, Math.min(-11.2, at.z + (fz / f) * 1.0));
      } else if (g < 0.8 && m.exact && !o.exact && o.brain && !o.walking) o.goal.set(m.goal.x + (Math.sign(o.pos.x - m.goal.x) || 1) * 1.25, o.goal.y, o.pos.z);
      // shoulder to shoulder at the very closest
      const dx = m.pos.x - o.pos.x, dz = m.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.62 || d < 1e-3) continue;
      m.pos.x += (dx / d) * (0.62 - d) * damp(7, dt);
      m.pos.z += (dz / d) * (0.62 - d) * damp(7, dt);
    }
    m.pos.z = Math.min(m.pos.z, -11.2);
  }

  /** things on the floor nobody walks through: the monitors, the mic stands */
  private readonly things: { x: number; z: number; r: number }[] = [];

  /** on the way to `to`: round whoever (or whatever) is in the way, on the side with more room, and on that side till they are past */
  private dodge(m: Member, to: Spot): Spot {
    const tx = to.x - m.pos.x, tz = to.z - m.pos.z, far = Math.hypot(tx, tz);
    if (far < 0.35) return to;
    let near = Math.min(2.1, far), hit: object | null = null, hx = 0, hz = 0, off = 0, wide = 0;
    const look = (o: object, x: number, z: number, room: number) => {
      const ox = x - m.pos.x, oz = z - m.pos.z, along = (ox * tx + oz * tz) / far, side = (ox * tz - oz * tx) / far;
      if (along < 0.02 || along > near || Math.abs(side) > room) return;
      near = along; hit = o; hx = x; hz = z; off = side; wide = room;
    };
    for (const o of this.members) if (o !== m && Math.abs(o.baseY - m.baseY) < 0.1) look(o, o.pos.x + (o.mover && o.walking ? o.mover.v.x * 0.35 : 0), o.pos.z + (o.mover && o.walking ? o.mover.v.z * 0.35 : 0), 0.8);
    for (const o of this.things) if (Math.hypot(o.x - to.x, o.z - to.z) > o.r + 0.55) look(o, o.x, o.z, o.r + 0.3);
    if (!hit) { m.past = null; return to; }
    const nx = tz / far, nz = -tx / far;
    // (head on: the crowd's side, as long as there is stage left)
    const crowd = nz > 0 ? 1 : -1, side = m.past?.of === hit ? m.past.side : Math.abs(off) > 0.2 ? -Math.sign(off) : hz + nz * crowd * wide > -11.3 ? -crowd : crowd;
    m.past = { of: hit, side };
    return { x: hx + nx * side * (wide + 0.2), z: Math.min(-11.25, hz + nz * side * (wide + 0.2)) };
  }

  private readonly stands: { s: K.MicStand; usual: THREE.Vector3 }[] = [];
  /** the grille of the mic on a stand in front of them, if there is one */
  private micBy(m: Member) {
    let best: THREE.Vector3 | null = null, near = 0.55;
    for (const { s } of this.stands) {
      const at = s.root.localToWorld(s.ball.clone()), far = Math.hypot(at.x - m.pos.x, at.z - m.pos.z);
      if (far < near) { near = far; best = at; }
    }
    return best;
  }
  /**
   * The mics on stands are as high as whoever is at them holds their head while they play (that goes slowly: nobody sees the stand
   * move), and never go through a face.
   */
  private setStands(dt: number) {
    const lips = new THREE.Vector3(), face = new THREE.Vector3(), c = THREE.MathUtils.clamp;
    for (const { s, usual } of this.stands) for (const m of this.members) {
      if (Math.hypot(m.pos.x - s.root.position.x, m.pos.z - s.root.position.z) > 1.1) continue;
      m.mouth(lips, face);
      s.root.worldToLocal(lips);
      const b = s.ball, x = lips.x - usual.x, z = lips.z - usual.z, far = Math.abs(usual.x) > 0.3;
      if (Math.abs(x) > 0.3 || z > 0.12 || z < -0.4) continue;
      b.y += (lips.y - 0.08 - b.y) * damp(1.2, dt);
      // (one with an arm is pulled to where they sit; any gives way to a face that comes too near)
      b.z = Math.max(b.z + (usual.z + (far ? c(z + 0.07, -0.14, 0.14) : 0) - b.z) * damp(3, dt), Math.min(lips.z + 0.045, usual.z + 0.16));
      if (far) b.x += (usual.x + c(x, -0.12, 0.12) - b.x) * damp(1.2, dt);
      s.set();
      break;
    }
  }

  /** which of the mic stands the singer is at */
  private micNow = 0;
  /**
   * What the show itself asks of someone, whatever they feel like: the throne, the piano, the mic stand a guitar-playing
   * singer has to be at, the dancers' formation. True when it does; otherwise they decide for themselves (brain.ts).
   */
  private staged(m: Member, f: AudioFeatures, block: number): boolean {
    const st = f.state, playing = f.playing, home = m.home, role = m.spec.role;
    m.exact = false;
    if (role === 'drums' || role === 'dj' || role === 'keys') {
      m.faceYaw = Math.atan2(-home.x * (role === 'keys' ? 0.25 : 0.12), 1);
      return true;
    }
    if (role === 'dancer') {
      // the formation shifts together every two bars, and closes in behind the front on the loud parts
      m.speed = 1.5;
      m.faceYaw = 0;
      if (!playing) m.goal.copy(m.pos);
      else m.goal.set(home.x * (st === 'drop' ? 0.86 : 1) + [0, 0.7, 0, -0.7][Math.floor(block / 2) % 4], 0, home.z + (st === 'drop' ? 0.5 : 0));
      return true;
    }
    if (role === 'guitar' || role === 'bass' || role === 'hype') return false;
    const v = m, song = f.song?.timed ? f.song : null;
    if (!playing) {
      v.goal.copy(v.pos);
      v.mode = this.throne && m === this.vocalist ? 'throne' : 'roam';
      return true;
    }
    if (role === 'mc') {
      const sinceDrop = f.beatCount - this.dropBeat, atFront = song ? m === this.leader || (song.turn === RAP && song.next < 4) : (st === 'groove' || st === 'drop') && (hash(block * 1.7 + m.spec.at[0] * 3.1) < 0.75 || sinceDrop < 8);
      if (atFront) return false;
      v.mode = 'keys';
      v.speed = 1.4;
      v.exact = true;
      v.faceYaw = Math.atan2(-home.x * 0.25, 1);
      v.goal.copy(home);
      return true;
    }
    if (this.throne) {
      v.mode = 'throne';
      v.goal.copy(this.throne);
      return true;
    }
    v.speed = 1.4;
    if (this.bigDrum && st === 'drop' && !(song && (song.voice >= 0 || song.next < 5))) {
      v.mode = 'bigdrum';
      v.exact = true;
      v.goal.copy(this.bigDrum.spot);
      return true;
    }
    if (this.piano && (st === 'calm' || (st === 'breakdown' && !this.spec.callAndResponse) || (st === 'groove' && hash(Math.floor(block / 4) * 1.7 + 0.3) < 0.2))) {
      v.mode = 'piano';
      v.exact = true;
      v.goal.copy(this.piano.seat);
      return true;
    }
    if (this.micSpots.length) {
      // a singer on guitar sings at a mic stand; what they do when there's nothing to sing is up to them
      // (and back in time for the next line without having to run)
      const spot = this.micSpots[Math.min(this.micNow, this.micSpots.length - 1)], free = song ? song.voice < 0 && song.next > 3.5 + Math.hypot(spot.x - v.pos.x, spot.z - v.pos.z) / 1.3 : st === 'drop' && !this.spec.mics && hash(block * 1.7) < 0.35;
      if (free) return false;
      v.mode = 'stand';
      v.exact = true;
      v.faceYaw = 0;
      // back in time for the line
      // (another stand only when there's time to walk over before the next words; never in the middle of a line)
      const next = this.spec.mics ? Math.floor(hash(Math.floor(block / 4) + 0.5) * this.micSpots.length) : 0, other = this.micSpots[next];
      if (!song || (song.voice < 0 && song.next > 1.2 + Math.hypot(other.x - v.pos.x, other.z - v.pos.z) / 1.7)) this.micNow = next;
      const at = this.micSpots[Math.min(this.micNow, this.micSpots.length - 1)];
      v.goal.set(at.x, 0, at.z);
      v.speed = song && song.voice < 0 ? THREE.MathUtils.clamp(v.pos.distanceTo(v.goal) / Math.max(0.8, song.next - 0.8), this.spec.stage?.speed ?? 1.3, 3) : (this.spec.stage?.speed ?? 1.4);
      return true;
    }
    // (the rapper and the dancers are one picture on the loud parts)
    if (m === this.vocalist && this.spec.flow?.walk === 'formation' && st === 'drop') {
      v.mode = 'roam';
      v.speed = this.spec.flow.speed;
      v.goal.set([0, 0.7, 0, -0.7][Math.floor(block / 2) % 4] * this.spec.flow.wide, 0, -11.8);
      v.faceYaw = 0;
      return true;
    }
    return false;
  }

  /** what each of them sees and hears */
  private readonly people: Mate[] = [];
  private sees(m: Member, f: AudioFeatures, time: number): Senses {
    if (!this.people.length) for (const o of this.members) this.people.push({ id: o.spec.id, role: o.spec.role, x: 0, z: 0, gx: 0, gz: 0, brain: o.brain, near: false });
    this.members.forEach((o, i) => { const p = this.people[i]; p.x = o.pos.x; p.z = o.pos.z; p.gx = o.goal.x; p.gz = o.goal.z; p.near = Math.abs(o.baseY - m.baseY) < 0.1 && o.mode !== 'keys'; });
    const song = f.song?.timed ? f.song : null, who = this.members.indexOf(m), sing = m.spec.role === 'vocals' || m.spec.role === 'mc' || m.spec.role === 'hype', next = song && this.sings(m, song.turn);
    return {
      t: time, beat: f.beatCount + f.beatPhase, bpm: f.bpm, playing: f.playing, state: f.state, energy: f.energy, build: f.state === 'build' ? f.buildUp : 0, sinceDrop: f.beatCount - this.dropBeat,
      line: song && sing ? { now: this.sings(m, song.voice), next: next ? song.next : song.next + 5, since: song.since, belt: next ? song.belt : 0 } : null,
      x: m.pos.x, z: m.pos.z, walking: m.walking, leader: this.leader ? this.people[this.members.indexOf(this.leader)] : null, mates: this.people.filter((_, i) => i !== who),
      can: {
        call: m === this.vocalist && !!this.spec.callAndResponse, wedge: m === this.vocalist && this.wedge ? { x: this.wedge.x - 0.1, z: this.wedge.z - 0.42 } : null,
        mic: m.spec.backing && this.backingSpots.has(m) ? { x: this.backingSpots.get(m)!.x, z: this.backingSpots.get(m)!.z - 0.42 } : null,
        tricks: m.hasTricks, jam: !!this.spec.jams, circles: m === this.vocalist,
      },
    };
  }

  /** they make up their mind, and set out */
  private mind(m: Member, f: AudioFeatures, dt: number, time: number) {
    const b = m.brain!;
    b.think(dt, this.sees(m, f, time));
    const p = b.plan, player = m.spec.role === 'guitar' || m.spec.role === 'bass';
    if (p.idea === 'call') {
      const how = this.spec.callAndResponse;
      m.goal.set(how === 'sections' ? [-3.6, 0, 3.6, 0][Math.floor(f.beatCount / 8) % 4] : how === 'run' ? (Math.floor(f.beatCount / 16) % 2 ? 4.2 : -4.2) : how === 'still' || how === 'nod' ? m.home.x : 0, 0, how === 'still' || how === 'nod' ? Math.max(m.home.z, -12.2) : -11.6);
    }
    const turn = p.face ? Math.atan2(p.face.x - m.pos.x, p.face.z - m.pos.z) : Math.atan2(-m.pos.x * (player ? 0.1 : 0.05), 1);
    // (they keep half an eye on the crowd, unless it's the drummer they go to)
    m.faceYaw = p.idea === 'drummer' || p.idea === 'lock' ? THREE.MathUtils.clamp(turn, -2.5, 2.5) : THREE.MathUtils.clamp(turn, -1.15, 1.15);
    m.watching = p.watch;
    if (p === m.plan) return;
    m.plan = p;
    if (p.idea === 'trick') m.startTrick(b.temper.fire * 7.3 + p.since);
    m.mode = player ? (p.idea === 'front' ? 'front' : p.idea === 'duck' ? 'duck' : p.idea === 'lock' && this.spec.jams ? 'jam' : 'play') : p.idea === 'foot' ? 'footup' : p.idea === 'kneel' ? 'kneel' : p.idea === 'call' ? 'call' : p.idea === 'aside' ? 'aside' : 'roam';
    m.speed = p.pace;
    m.strafe = p.strafe;
    m.exact = p.idea === 'foot' || p.idea === 'backing';
    if (p.idea !== 'call') m.goal.set(p.x, 0, p.z);
  }

  // ---- singers --------------------------------------------------------------------------------

  private singer(m: Member, f: AudioFeatures, dt: number, beatT: number, time: number) {
    const st = f.state;
    const playing = f.playing;
    const sinceDrop = f.beatCount - this.dropBeat;
    m.lift = 0;
    const flow = m === this.vocalist ? this.spec.flow : undefined;
    // a loud line: they stop where they are, face the crowd and sing it out
    const out = playing && f.song?.timed && this.sings(m, f.song.turn) ? f.song.belt : 0;
    m.belt += (out - m.belt) * damp(out > m.belt ? 5 : 3, dt);
    if (out > 0.35 && m.walking && (m.mode === 'footup' || m.mode === 'call' || m.mode === 'kneel')) m.mode = 'roam';
    const high = out ? f.song!.up : 0;
    m.headUp += (high - m.headUp) * damp(high > m.headUp ? 7 : 4, dt);
    const way = m === this.vocalist ? this.spec.stage : undefined;
    // (some keep moving through it)
    const planted = out > 0.35 && !(way?.sings === 'moving' && m.walking && !way.foot) && (m.mode === 'roam' || m.mode === 'aside' || m.mode === 'kneel') && !(flow && m.mode === 'roam');
    if (planted) {
      // a step or two up to the edge of the stage for it
      m.strafe = false;
      m.goal.set(m.pos.x, 0, m.pos.z < -12.05 && !flow ? Math.min(-11.9, m.pos.z + 0.45) : m.pos.z);
      if (!flow) m.speed = 1.2;
      m.faceYaw = Math.atan2(-m.pos.x * 0.06, 1);
    }
    const pulse = m.life.pulse(beatT, f.song?.timed ? f.song.hit : undefined);
    const own = flow && playing && m.mode === 'roam' ? flow : undefined, quiet = !f.song?.timed || (f.song.voice < 0 && f.song.next > 1.5);
    const E = m.ease;
    let circling = false;
    const micNow = !!f.song?.timed && (this.sings(m, f.song.voice) || (this.sings(m, f.song.turn) && f.song.next < 0.35));
    m.follow(micNow, beatT);
    if (flow) {
      const loud = st === 'drop', part = hash(Math.floor(beatT / 16) * 3.3 + 0.2);
      // running round in circles, hopping as they go
      circling = !!own && m.plan?.idea === 'circles' && !m.hail;
      if (circling) {
        const a = beatT * 1.25;
        m.goal.set(1.5 * Math.cos(a), 0, -12.7 + 0.95 * Math.sin(a));
        m.speed = 2.6;
      }
      const to = (k: 'bend' | 'step' | 'jump' | 'bow', on: boolean, rate = 4) => (E[k] += ((on ? 1 : 0) - E[k]) * damp(rate, dt));
      to('bend', !!own && !m.walking);
      to('jump', !!own?.jump && loud && (circling || (!m.walking && part > 0.35)));
      to('step', !!own?.breaks?.includes('footwork') && quiet && !m.walking && (loud || st === 'groove'));
      to('bow', playing && m.mode === 'kneel' && !m.walking && quiet, 2);
      // down on the beat, up between them
      const dip = ((flow.low ?? 0) + (flow.dip ?? 0) * pulse) * E.bend * (1 - E.jump) + 0.04 * E.step;
      m.lift = (flow.jump ?? 0) * E.jump * Math.abs(Math.sin(Math.PI * f.beatPhase)) - dip;
      // the footwork carries them slowly sideways
      if (E.step > 0.5) {
        m.pos.x = THREE.MathUtils.clamp(m.pos.x + (Math.floor(beatT / 4) % 2 ? -0.32 : 0.32) * dt, -6, 6);
        m.goal.copy(m.pos);
      }
    }
    else {
      // loose knees: they give on the beat, and bend into a loud line
      E.bend += ((playing && !m.walking && !m.guitar && (m.mode === 'roam' || m.mode === 'aside') ? 1 : 0) - E.bend) * damp(5, dt);
      m.lift = -E.bend * (0.018 * pulse + 0.075 * m.belt * (1 - m.headUp));
      if (way && playing && m.mode === 'roam' && !m.trick) {
        // round and round on the loud parts, and hopping along
        circling = m.plan?.idea === 'circles' && !out && !m.hail;
        if (circling) {
          const a = beatT * 1.15;
          m.goal.set(1.8 * Math.cos(a), 0, -12.7 + 0.95 * Math.sin(a));
          m.speed = 2.7;
        }
        if (way.hop && st === 'drop') m.lift += way.hop * Math.abs(Math.sin(Math.PI * f.beatPhase)) * (m.walking || !micNow ? 1 : 0.4);
      }
      if (m.trick) {
        m.goal.copy(m.pos);
        m.trickLeft -= dt;
        if (m.trickLeft <= 0 || !playing || micNow) m.trick = null;
      }
    }
    m.move(dt);
    const arrived = !m.walking;
    let clip: Clip = 'idle';
    // the mic is up for their own lines, a moment before and after, and through a short breath
    const song = f.song?.timed ? f.song : null;
    const hype = m.spec.role === 'hype';
    // the hype man also doubles the end of some lines: the second half of the bar
    const doubles = hype && !!song && song.voice >= 0 && beatT % 4 > 2 && hash(Math.floor(beatT / 4) * 1.9 + m.home.x) < 0.38;
    const mine = !!song && (this.sings(m, song.voice) || doubles);
    const micUp = !!song && (mine || (this.sings(m, song.turn) && song.voice < 0 && (song.next < 1 || song.since < 0.6 || song.next + song.since < 3)));
    let micToMouth = playing && (song ? micUp : st !== 'breakdown');
    let leftIK: THREE.Vector3 | null = null;
    let rightIK: THREE.Vector3 | null = null;
    let rightPole: [number, number, number] = [0.6, -1, 0.25];
    /** both hands on keys */
    let onKeys = false;
    let leftFist = false;
    let leftPole: [number, number, number] = [0.6, -1, 0.1], leftPose: HandPose = 'relax', round = false;
    // what the free hand shows is part of how each of them talks: a new choice with every line
    const shows = hash(m.line * 1.31 + m.life.seed * 0.7), metal = (this.spec.headbang ?? 0) > 0.6;
    /** clapping overhead to get the crowd going: the hands meet on the beat */
    let clapping = false;
    const mallets = m === this.vocalist && m.mode === 'bigdrum' && arrived;
    const fwd = m.local(0, 0, 1), up = _up, left = m.local(1, 0, 0), L0 = left;
    const shoulder = (a: Arm) => a.upper.getWorldPosition(new THREE.Vector3());

    switch (m.mode) {
      case 'throne': {
        clip = 'sit';
        m.faceYaw = 0;
        leftFist = true;
        if (playing && (st === 'drop' || st === 'groove')) {
          // seated: fist pumping over the head on the beat
          const sh = shoulder(m.arms.L);
          leftIK = sh.addScaledVector(up, 0.42 + 0.1 * pulse).addScaledVector(fwd, 0.18).addScaledVector(m.local(1, 0, 0), 0.12);
        } else if (playing && st === 'breakdown') {
          const sh = shoulder(m.arms.L);
          leftIK = sh.addScaledVector(up, 0.4).addScaledVector(m.local(1, 0, 0), 0.25 * Math.sin(beatT * Math.PI * 0.5)).addScaledVector(fwd, 0.2);
        }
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
          onKeys = true;
        } else clip = m.stride;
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
        } else clip = m.stride;
        break;
      }
      case 'call': {
        // call and response: sing a line, then hold the mic out to the crowd for theirs
        const bar = Math.floor(f.beatCount / 4);
        const crowdTurn = song ? !micUp && song.since < 9 : bar % 2 === 1;
        const how = this.spec.callAndResponse;
        clip = arrived ? 'idle' : m.stride;
        m.faceYaw = how === 'sections' || how === 'run' ? m.pos.x * 0.11 : 0;
        const slow = Math.sin((beatT * Math.PI) / 2), shR = shoulder(m.arms.R), shL = shoulder(m.arms.L);
        // over their heads to the crowd, or only let down
        const micOut = (reach: number, high: number) => { rightIK = shR.addScaledVector(fwd, reach).addScaledVector(up, high); };
        micToMouth = !crowdTurn && (!song || micUp);
        if (crowdTurn) this.crowdMood = how === 'wave' ? 4 : 3;
        switch (how) {
          case 'ayoh':
            if (crowdTurn) {
              micOut(0.24, -0.3);
              leftIK = shL.addScaledVector(fwd, 0.44).addScaledVector(up, 0.1).addScaledVector(left, 0.3 * slow);
            } else {
              m.headUp += (1 - m.headUp) * damp(9, dt);
              leftFist = true;
              leftIK = shL.addScaledVector(up, 0.54).addScaledVector(fwd, 0.1).addScaledVector(left, 0.12);
            }
            break;
          case 'wave':
            if (crowdTurn) micOut(0.45, 0.12);
            leftIK = shL.addScaledVector(up, 0.47).addScaledVector(fwd, 0.1).addScaledVector(left, 0.08 + 0.3 * slow);
            break;
          case 'hands': {
            // from the waist to over the head, and again
            const rise = 0.5 - 0.5 * Math.cos((beatT * Math.PI) / 2);
            if (crowdTurn) micOut(0.3, -0.2);
            leftIK = shL.addScaledVector(up, -0.2 + 0.68 * rise).addScaledVector(fwd, 0.36 - 0.18 * rise).addScaledVector(left, 0.18);
            break;
          }
          case 'sections':
            leftPose = 'point';
            if (crowdTurn) micOut(0.5, 0.05);
            leftIK = shL.addScaledVector(fwd, 0.5).addScaledVector(up, 0.12 + 0.04 * pulse).addScaledVector(left, 0.12);
            break;
          case 'bounce':
            if (crowdTurn) micOut(0.4, 0.2);
            if (arrived && crowdTurn) m.lift = 0.09 * Math.abs(Math.sin(beatT * Math.PI));
            leftIK = shL.addScaledVector(up, 0.3 + 0.22 * pulse).addScaledVector(fwd, 0.36 - 0.12 * pulse).addScaledVector(left, 0.08);
            break;
          case 'run':
            if (crowdTurn) micOut(0.42, 0.34);
            leftIK = shL.addScaledVector(left, 0.44).addScaledVector(up, 0.24 + 0.05 * pulse).addScaledVector(fwd, 0.14);
            break;
          case 'nod':
            if (crowdTurn) micOut(0.28, -0.24);
            leftIK = shL.addScaledVector(fwd, 0.38).addScaledVector(up, -0.16 + 0.03 * pulse).addScaledVector(left, 0.2);
            break;
          case 'still':
            if (crowdTurn) micOut(0.24, -0.32);
            break;
          default:
            // out over the front row, the other hand asking for more
            if (crowdTurn) micOut(0.55, 0.12);
            leftIK = crowdTurn ? shL.addScaledVector(fwd, 0.4 - 0.12 * pulse).addScaledVector(up, 0.04 + 0.16 * pulse).addScaledVector(left, 0.14) : shL.addScaledVector(fwd, 0.35).addScaledVector(up, 0.18).addScaledVector(left, 0.25);
        }
        break;
      }
      case 'stand': {
        clip = arrived ? 'idle' : m.stride;
        m.faceYaw = 0;
        micToMouth = false;
        break;
      }
      case 'kneel': {
        clip = arrived ? 'crouch' : m.stride;
        m.faceYaw = 0;
        break;
      }
      case 'footup': {
        clip = arrived ? 'idle' : m.stride;
        m.faceYaw = 0;
        break;
      }
      case 'keys': {
        clip = 'idle';
        micToMouth = false;
        break;
      }
      default: {
        if (m.trick) clip = m.trick;
        else if (!arrived) {
          clip = m.stride;
          // (hands over the head in a build-up, on the move as well)
          clapping = !!m.brain && !m.guitar && st === 'build' && f.buildUp > 0.6 && !micUp && m.speed < 2 && (!way || !!way.clap) && m.brain.temper.warmth > 0.45;
        } else if (planted || (way && m.belt > 0.4)) clip = m.headUp < 0.5 && m.spec.moves?.howl ? 'howl' : 'idle';
        else if (!playing || st === 'calm') clip = 'idle';
        else if (m.mode === 'aside') clip = way && !m.spec.moves?.groove ? 'idle' : st === 'drop' && (!way || m.spec.moves?.loud) ? 'bounce' : 'groove';
        else if (m.brain && m.mover && !(own && (E.step > 0.1 || E.jump > 0.3))) {
          // the body goes as they feel; a line is sung standing, unless they are the kind who can't
          const b = m.brain, sung = micUp && b.temper.fire < 0.8 && !hype;
          clip = own?.still || (sung && b.body !== 'loud') || b.plan.idea === 'breathe' ? 'idle' : b.body === 'stand' ? 'idle' : b.body === 'groove' || micUp ? 'groove' : 'bounce';
          clapping = st === 'build' && f.buildUp > 0.6 && !micUp && (!way || !!way.clap) && b.temper.warmth > 0.45;
        }
        // riding the beat with the knees, not dancing (a jump or the footwork starts from standing, too)
        else if (own && (own.still || E.step > 0.1 || E.jump > 0.3 || (micUp && st !== 'drop'))) clip = 'idle';
        else if (way && !m.spec.moves?.groove && (micUp || st !== 'drop')) {
          clip = 'idle';
          clapping = st === 'build' && f.buildUp > 0.6 && !micUp && !!way.clap;
        } else if (st === 'groove') clip = 'groove';
        else if (st === 'build') {
          clip = 'groove';
          clapping = f.buildUp > 0.6 && !micUp && (!way || !!way.clap) && (m === this.vocalist || hash(m.life.seed + Math.floor(beatT / 32)) < 0.55);
        } else if (st === 'drop') clip = sinceDrop < 6 && !micUp && !way ? 'cheer' : 'bounce';
        else if (st === 'breakdown' && way) clip = 'idle';
        else if (st === 'breakdown') {
          clip = micUp || hash(Math.floor(f.beatCount / 8)) < 0.5 ? 'idle' : 'wave';
          // an arm out over the crowd, swaying with the song
          if (clip === 'idle') leftIK = shoulder(m.arms.L).addScaledVector(fwd, 0.42).addScaledVector(up, 0.24).addScaledVector(left, 0.12 + 0.12 * Math.sin(beatT * Math.PI * 0.5));
        }
      }
    }
    // telling it: the body and the free hand go along the way they do when people talk
    const telling = m.tells && playing && arrived && !circling && !clapping && !m.trick && !m.guitar && (clip === 'idle' || clip === 'groove') && (m.mode === 'roam' || m.mode === 'aside') && (micUp || (!song && micToMouth)) && E.step < 0.1 && E.jump < 0.3 && m.headUp < 0.5;
    if (telling) clip = 'talk';
    if (!playing && m.mode !== 'throne' && !(m.mode === 'piano' && arrived)) clip = m.walking ? m.stride : 'idle';
    // with a visitor: no jumping about, and the hands are free for them
    const hail = m.hail, since = hail ? time - hail.from : 0;
    if (hail) {
      clapping = false;
      if (clip === 'cheer' || clip === 'bounce' || clip === 'howl' || clip === 'talk' || clip === 'wave' || (clip === 'groove' && flow) || since < FIRST) clip = m.walking ? m.stride : 'idle';
    }
    // (not all of them jump up together)
    if (clip === 'cheer' && m !== this.vocalist && hash(this.dropBeat * 0.7 + m.life.seed) < 0.5) clip = 'bounce';
    if (clip === 'cheer' || clapping) micToMouth = false;
    m.play(clip);
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    const seated = clip === 'sit' || clip === 'crouch', stands = arrived && !seated && !m.trick && m.lift <= 0.004, fixed = m.mode === 'stand' || m.mode === 'piano' || m.mode === 'keys';
    m.live(dt, time, {
      energy: playing ? 0.55 + 0.45 * f.energy : 0.15, stands: stands && (clip === 'idle' || clip === 'howl') && E.step < 0.05, sings: micNow && !!song && song.voice >= 0, next: song && this.sings(m, song.turn) ? song.next : 9,
      work: m.guitar || m.mode === 'piano' || m.mode === 'keys' ? { yaw: 0.2, pitch: 0.55, much: micUp ? 0.12 : 0.4 } : undefined, mate: micNow ? undefined : this.mateOf(m, time),
      free: (fixed && micUp ? 0.12 : micNow ? 0.7 : 1) * (1 - 0.7 * m.headUp),
    }, m.trick || clip === 'cheer' ? 0 : clip === 'talk' ? 0.35 : clip === 'howl' || clip === 'crouch' ? 0.3 : 0.7);
    if (playing && clip !== 'walk' && clip !== 'run' && clip !== 'sit') m.nod((this.spec.headbang ?? 0.3) * 0.25 * pulse * (st === 'drop' ? 1 : 0.4) * (1 - 0.8 * m.belt));
    // (at a fixed mic they can only lift the chin: the lips stay on it)
    m.lookUp(m.headUp * (m.mode === 'stand' || m.mode === 'piano' || m.mode === 'keys' ? 0.35 : 1));
    // on the move the chest and head stay with the crowd
    const twist = (own || way) && m.stride !== 'crab' && m.walking && !circling && m.speed < 2.2 ? THREE.MathUtils.clamp(angleTo(m.yaw, 0), -1.2, 1.2) * (way ? 1 : 0.8) : 0;
    E.twist += (twist - E.twist) * damp(6, dt);
    if (flow) {
      m.lean((own?.hunch ?? 0) * (1 - 0.7 * m.headUp) + 0.3 * E.bow, E.twist);
      if (E.bow > 0.02) m.nod(0.5 * E.bow);
      if (own && clip !== 'cheer') m.nod(0.11 * (own.nod ?? 1) * pulse * (st === 'calm' ? 0.4 : 1) * (1 - m.headUp));
      if (own?.hands.includes('elbows')) m.shrug(0.13 * pulse, 0.13 * (1 - pulse));
      if (E.step > 0.02) m.knees(Math.max(0, -m.lift), E.step, beatT);
    } else {
      // the whole body sings: down over the mic on a loud line, opening up and back on a high one
      const up = playing && arrived && !seated && clip !== 'cheer' && !clapping;
      E.tip += ((up ? m.belt * (0.24 * (way?.lean ?? 1) * (clip === 'howl' ? 0.2 : 1) * (1 - m.headUp) - 0.14 * (way?.arch ?? 1) * m.headUp) + (mine ? 0.04 : 0) + (way?.hunch ?? 0) * (1 - m.headUp) : 0) - E.tip) * damp(6, dt);
      m.lean(E.tip, way ? E.twist : 0);
    }
    m.plant(E.step > 0.02 || seated || m.trick ? 0 : Math.max(0, -m.lift), stands && E.step < 0.02, dt);
    E.sway += ((playing && arrived && clip === 'idle' && m.mode !== 'footup' ? 1 : 0) - E.sway) * damp(3, dt);
    if (E.sway > 0.02 && !m.rides) m.sway(0.02 * E.sway * (1 - 0.6 * m.belt) * Math.sin((beatT * Math.PI) / 2 + m.home.x));
    m.toMic(playing && arrived && micUp && !m.trick && (m.mode === 'stand' || m.mode === 'piano' || m.mode === 'keys') ? this.micBy(m) : null, dt);

    const foot = m.mode === 'footup' && arrived && playing && !!this.wedge;
    m.footUp(foot ? _v3.copy(this.wedge!).add(_v2.set(0, m.ankle, -0.02)) : null, 0.05 * pulse, dt);
    // the free arm rests on the raised knee
    if (foot) leftIK = m.leg.fore.getWorldPosition(new THREE.Vector3()).addScaledVector(up, 0.11).addScaledVector(fwd, 0.02);

    // the guitar-playing singer
    if (m.guitar) this.playGuitar(m, f, dt, beatT, playing);
    // keys station (second vocalist)
    const rig = this.keys.get(m);
    m.tied = !!rig && m.mode === 'keys' && arrived;
    if (rig && m.tied) {
      const press = playing ? 0.01 * Math.max(0, Math.cos(f.beatPhase * Math.PI * 4)) : 0;
      leftIK = this.keyPoint(rig, 0.2 + 0.1 * hash(Math.floor(beatT / 4)), press);
      rightIK = this.keyPoint(rig, 0.62 + 0.2 * hash(Math.floor(beatT)), press);
      rightPole = [0.8, -0.7, -0.6];
      onKeys = true;
    }
    // rapping: the free hand talks along, down on the beat
    const raps = this.spec.rap ? m === this.vocalist : m.spec.role === 'mc' && song?.turn === RAP;
    const rapping = playing && !!song && raps && !onKeys && !m.guitar && !foot && (m.mode === 'roam' || m.mode === 'aside') && this.sings(m, song.turn) && (song.voice >= 0 || song.next + song.since < 2);
    m.rap += ((rapping && clip !== 'talk' ? 1 : 0) - m.rap) * damp(7, dt);
    let palm: [THREE.Vector3, THREE.Vector3] | null = null, rightPalm: [THREE.Vector3, THREE.Vector3] | null = null;
    // (directions from the chest, which may be turned away from the way they walk)
    const chest = m.yaw + E.twist * 0.62;
    const dir = (x: number, y: number, z: number) => new THREE.Vector3(x * Math.cos(chest) + z * Math.sin(chest), y, z * Math.cos(chest) - x * Math.sin(chest));
    if (m.rap > 0.05) {
      const every = flow?.change ?? 8, hands = flow?.hands ?? RAP_HANDS;
      // (a new line, a new move; a long line changes it on the way)
      const move = m.pick('rap', hands, m.line * 64 + Math.floor((beatT - m.lineAt) / every));
      const ph = f.beatPhase, half = (ph * 2) % 1, size = flow?.size ?? 1;
      // the hand rises after a beat and drops fast onto the next one
      const lift = (p: number) => Math.pow(Math.sin(Math.PI * Math.pow(p, 1.5)), 0.9), side = Math.sin((beatT * Math.PI) / 2);
      const hand = shoulder(m.arms.L), F = dir(0, 0, 1), L = dir(1, 0, 0);
      // (the hand is still on its way down when the song is changed: there is no song for a moment)
      const hard = (0.7 + 0.5 * (song ? song.hit(Math.ceil(beatT)) : 0.5)) * size * (0.65 + 0.35 * m.life.strength(Math.ceil(beatT)));
      const at = (fwdBy: number, upBy: number, leftBy: number) => hand.addScaledVector(F, fwdBy).addScaledVector(up, upBy).addScaledVector(L, leftBy);
      switch (move) {
        case 'chop': { // edge of the hand down, out in front
          const l = flow?.fast ? lift(half) * (ph < 0.5 ? 0.65 : 1) : lift(ph);
          at(0.4, -0.16 + 0.24 * l * hard, -0.04);
          palm = [dir(-0.1, 0.25 + 0.5 * l, 1), dir(-1, 0, 0)];
          leftPose = 'flat';
          break;
        }
        case 'bounce': // palm down, bouncing on the beat and lightly between, out to the side
          at(0.3, -0.08 + 0.13 * lift(half) * (ph < 0.5 ? 0.6 : 1) * hard, 0.2 + 0.1 * side);
          palm = [dir(0.35, 0.05, 1), dir(0, -1, 0.1)];
          leftPose = shows < 0.3 ? 'two' : 'flat';
          break;
        case 'over': // out to the crowd, over their heads, pushed forward on the beat
          at(0.36 + 0.13 * size * (1 - lift(ph)), 0.13 + 0.07 * lift(ph), 0.08 + 0.12 * side);
          palm = [dir(0.1, 0.25, 1), dir(-0.3, -0.9, 0.2)];
          leftPose = shows < 0.25 ? 'two' : 'flat';
          break;
        case 'sweep': // open hand turned up, sweeping across the bar as if laying the line out
          at(0.36, -0.2 + 0.08 * lift(ph), 0.1 - 0.24 * size * Math.cos((beatT * Math.PI) / 2));
          palm = [dir(0.2, 0.2, 1), dir(-0.35, 0.95, 0)];
          leftPose = 'flat';
          break;
        case 'point': // a finger at the crowd, stabbing on the beat
          at(0.36 + 0.14 * size * (1 - lift(ph)), 0.02 + 0.1 * lift(ph) * hard, 0.06 + 0.14 * side);
          palm = [dir(0.05 + 0.2 * side, 0.02 + 0.25 * lift(ph), 1), dir(-0.75, -0.65, 0)];
          leftPose = shows < 0.25 ? 'two' : 'point';
          break;
        case 'raise': // up over the head, asking for everyone's hands
          at(0.16, 0.36 + 0.13 * size * (1 - lift(ph)), 0.12 + 0.05 * side);
          palm = [dir(0.05, 1, 0.1), dir(-0.1, 0, 1)];
          leftPose = shows < 0.35 ? 'two' : 'flat';
          break;
        case 'low': // small, down by the belt
          at(0.24, -0.3 + 0.1 * lift(ph) * hard, 0.12 + 0.05 * side);
          palm = [dir(-0.05, -0.05, 1), dir(-0.4, -0.9, 0)];
          break;
        case 'elbows': // the elbow out, the hand by the chest, rolling with the shoulders
          at(0.25, -0.17 + 0.07 * lift(ph) * hard, -0.08 + 0.07 * side);
          palm = [dir(-0.75, 0.25, 0.6), dir(-0.2, -0.95, -0.2)];
          leftPose = shows < 0.4 ? 'two' : 'relax';
          leftPole = [1, 0.1 + 0.25 * pulse, 0.1];
          break;
        case 'snap': { // one hard, held shape on each beat, like a machine
          const k = Math.floor(beatT) % 4, hit = 1 - Math.pow(1 - Math.min(1, ph * 3.2), 3);
          const shape = [[0.42, -0.12, 0.02], [0.3, 0.16, 0.2], [0.42, -0.12, 0.26], [0.24, -0.3, 0.1]];
          const a = shape[(k + 3) % 4], b = shape[k];
          at(a[0] + (b[0] - a[0]) * hit, a[1] + (b[1] - a[1]) * hit, a[2] + (b[2] - a[2]) * hit);
          leftPose = (['flat', 'fist', 'flat', 'point'] as const)[k];
          palm = k === 1 ? [dir(0, 0.8, 0.5), dir(-1, 0, 0)] : [dir(0, 0.1, 1), dir(k ? 0 : -1, k ? -1 : 0, 0)];
        }
      }
      leftIK = hand;
      // and the shoulders go with it
      m.nod((0.05 + 0.09 * (1 - lift(ph))) * m.rap * (flow ? 0.6 : 1));
    } else if (own && arrived && quiet && !micUp && clip !== 'cheer' && !clapping) {
      // not rapping: their own thing in the breaks
      const turn = hash(Math.floor(beatT / 8) * 1.7 + 0.6), ph = f.beatPhase;
      if (own.breaks?.includes('brush') && turn < 0.4) {
        // brushing off the shoulder, once a beat
        const off = Math.pow(Math.max(0, 1 - ph * 2.2), 2);
        leftIK = shoulder(m.arms.R).addScaledVector(up, 0.09 - 0.03 * (1 - off)).addScaledVector(dir(0, 0, 1), 0.07).addScaledVector(dir(1, 0, 0), 0.05 - 0.13 * (1 - off));
        palm = [dir(-0.9, 0.15, -0.15), dir(0, -1, 0.1)];
        leftPole = [0.3, -0.3, 1];
      } else if (own.breaks?.includes('routine')) {
        // the same figure as the dancers behind, with the free hand
        leftIK = figureHand(m, m.arms.L, 0, beatT);
        if (danceFigure(beatT) === 0 || danceFigure(beatT) === 3) leftPose = 'fist';
      }
    }
    // a singer's free arm, a new thing to do every two bars; between lines it simply hangs
    if (!flow && !leftIK && clip !== 'talk' && !m.guitar && !onKeys && !foot && !clapping && clip !== 'cheer' && micUp && m.rap < 0.05 && (m.mode === 'roam' || m.mode === 'aside')) {
      const pick = (way ?? USUAL)[m.belt > 0.3 ? 'loud' : 'soft'], sh = shoulder(m.arms.L);
      const does: FreeArm = m.pick(m.belt > 0.3 ? 'loud' : 'soft', pick, m.line);
      if (does === 'both') {
        // both hands around the mic
        round = true;
        const { at, face, side } = m.micAt();
        leftIK = at.addScaledVector(side, 0.092).addScaledVector(up, -0.012);
        palm = [side.multiplyScalar(-1).addScaledVector(up, 0.35), face.clone().multiplyScalar(-1)];
        leftPole = [0.9, -0.75, 0.2];
        leftPose = 'fist';
      } else if (does === 'wide') {
        // the arm thrown wide open
        leftIK = sh.addScaledVector(L0, 0.46).addScaledVector(up, 0.02 + 0.22 * m.headUp + 0.03 * pulse).addScaledVector(fwd, 0.2);
        palm = [dir(0.85, 0.3, 0.35), dir(-0.2, 0.5, 0.85)];
        leftPose = 'flat';
      } else if (does === 'raise') {
        // straight up over the head
        leftIK = sh.addScaledVector(up, 0.5 + 0.04 * pulse).addScaledVector(fwd, 0.08).addScaledVector(L0, 0.08);
        leftPose = metal && shows < 0.6 ? 'horns' : shows < 0.75 ? 'fist' : 'flat';
      } else if (does === 'fist') {
        // a fist, pulled down on the beat
        leftIK = sh.addScaledVector(fwd, 0.3).addScaledVector(up, 0.12 - 0.16 * pulse).addScaledVector(L0, 0.1);
        leftPose = 'fist';
      } else if (does === 'offer') {
        // an open hand held out with the words
        leftIK = sh.addScaledVector(fwd, 0.34).addScaledVector(up, -0.2 + 0.05 * Math.sin(beatT * Math.PI * 0.5)).addScaledVector(L0, 0.14);
        palm = [dir(0.25, 0.2, 1), dir(-0.3, 0.95, 0)];
        leftPose = shows < 0.3 ? 'pinch' : 'flat';
      }
    }
    // both arms over the head, the hands joined in the shape of a heart, for the crowd
    if (flow?.breaks?.includes('heart') && playing && arrived && quiet && !micUp && m.mode === 'call' && hash(Math.floor(beatT / 8) * 2.9 + 0.3) < 0.5) {
      const top = m.bone.head.getWorldPosition(new THREE.Vector3()).addScaledVector(up, 0.34).addScaledVector(fwd, 0.08);
      round = true;
      leftIK = top.clone().addScaledVector(left, 0.05);
      rightIK = top.clone().addScaledVector(left, -0.09);
      palm = [dir(-0.75, -0.55, 0), dir(0, -0.4, 1)];
      leftPole = [1, 0.25, 0.1];
      rightPole = [1, 0.25, 0.1];
    }
    // the hype men keep the crowd's hands up, each their own way and not all the time: pumping, swaying, pointing them out, waving them on, or just riding it
    if (hype && playing && !clapping && clip !== 'cheer' && clip !== 'talk' && (st === 'groove' || st === 'drop' || st === 'build')) {
      const does = m.pick('hype', HYPE, Math.floor((beatT + 8 * hash(m.life.seed)) / 8)), S = shoulder(m.arms.L);
      leftPose = does === 'pump' && shows < 0.5 ? 'fist' : 'flat';
      if (does === 'pump') leftIK = S.addScaledVector(up, 0.38 + 0.14 * pulse).addScaledVector(fwd, 0.17).addScaledVector(left, 0.1);
      else if (does === 'sway') leftIK = S.addScaledVector(up, 0.45).addScaledVector(fwd, 0.17).addScaledVector(left, 0.05 + 0.24 * Math.sin((beatT * Math.PI) / 2));
      else if (does === 'point') {
        leftIK = S.addScaledVector(fwd, 0.46 + 0.05 * pulse).addScaledVector(up, 0.05 + 0.08 * pulse).addScaledVector(left, 0.22 * wander(time * 0.8, m.life.seed));
        leftPose = 'point';
      } else if (does === 'on') {
        // come on, louder: an open hand going up from the waist
        const rise = 0.5 - 0.5 * Math.cos(beatT * Math.PI);
        leftIK = S.addScaledVector(up, -0.24 + 0.4 * rise).addScaledVector(fwd, 0.36).addScaledVector(left, 0.16);
        palm = [dir(0.2, 0.3 + 0.5 * rise, 1), dir(-0.2, 1, -0.2)];
      }
    }
    if (hail) m.nod(nods(since));
    // hello to whoever picked them; then (the ones with a mic) the whole crowd: louder, and it is theirs to sing
    if (hail && since > 0 && !m.guitar && !onKeys && !mallets && !m.walking) {
      const S = shoulder(m.arms.L), to = _v3.copy(hail.eye).sub(S).normalize();
      round = false;
      leftPole = [0.6, -1, 0.1];
      if (since < FIRST || !hail.calls) {
        const does = since > 2 * FIRST ? 'up' : hail.first === 'heart' && since > 1 ? 'point' : hail.first;
        if (does === 'wave') {
          const w = Math.sin(since * 8.5);
          leftIK = S.addScaledVector(up, 0.42).addScaledVector(L0, 0.17 + 0.12 * w).addScaledVector(fwd, 0.16);
          palm = [up.clone().addScaledVector(L0, 0.35 * w), to.clone()];
          leftPose = 'flat';
        } else if (does === 'heart') {
          leftIK = S.addScaledVector(L0, -0.12).addScaledVector(up, -0.13).addScaledVector(fwd, 0.21);
          palm = [dir(-1, 0.25, 0.1), dir(0, 0, -1)];
          leftPose = 'flat';
        } else if (does === 'up') {
          leftIK = S.addScaledVector(up, 0.4 + 0.12 * pulse).addScaledVector(fwd, 0.15).addScaledVector(L0, 0.1);
          leftPose = metal ? 'horns' : 'fist';
        } else {
          leftIK = S.addScaledVector(to, 0.5 + 0.03 * pulse);
          palm = [to.clone(), dir(-0.45, -0.9, 0)];
          leftPose = 'point';
        }
      } else {
        if (playing) this.crowdMood = 3;
        if (playing && !micUp && !micNow && m.handMic) {
          micToMouth = false;
          rightIK = shoulder(m.arms.R).addScaledVector(fwd, 0.5).addScaledVector(up, 0.14);
        }
        const rise = playing ? 0.5 - 0.5 * Math.cos(beatT * Math.PI) : 0.5 - 0.5 * Math.cos(since * 5);
        leftIK = S.addScaledVector(up, -0.2 + 0.5 * rise).addScaledVector(fwd, 0.34 - 0.08 * rise).addScaledVector(L0, 0.18);
        palm = [dir(0.25, 0.3 + 0.6 * rise, 1), dir(-0.3, 1, -0.2)];
        leftPose = 'flat';
      }
    }
    // a hand that tells the line along (the recording has none of the fingers): open, picking a word out, counting off..
    if (clip === 'talk' && !leftIK) {
      const says = hash(Math.floor(beatT / 2) * 0.73 + m.life.seed);
      leftPose = says < 0.36 ? 'flat' : says < 0.52 ? 'pinch' : says < 0.64 ? 'point' : 'relax';
    }
    // whatever it does, it doesn't hide the face
    if (!m.guitar && !onKeys && !foot && !clapping && !mallets && !round && playing) {
      const at = leftIK ?? m.arms.L.hand.getWorldPosition(new THREE.Vector3()), by = m.aside(m.arms.L, at);
      if (by > 0.015) leftIK = at.addScaledVector(L0, by).addScaledVector(up, -0.3 * by);
    }
    const hasMic = !!m.handMic && !mallets && !onKeys && !(m.mode === 'piano' && arrived);
    // the mouth moves whenever they're singing: into the hand mic, a stand or the piano's mic
    const singing = playing && (song ? mine : !(hype && hash(Math.floor(beatT / 4) * 1.9 + m.home.x) > 0.3) && !clapping && clip !== 'cheer' && st !== 'breakdown' && (m === this.vocalist || micToMouth));
    m.face(singing, song ?? undefined, time, dt, 0, this.eye);
    if (clapping && !m.guitar) {
      // hands meet over the head on the beat: palm on palm, or the free palm against the fist with the mic
      const apart = 0.3 * Math.abs(Math.sin(f.beatPhase * Math.PI));
      const top = m.bone.head.getWorldPosition(new THREE.Vector3()).addScaledVector(up, 0.31).addScaledVector(fwd, 0.15);
      const fingers = (side: number) => up.clone().addScaledVector(left, -0.3 * side).addScaledVector(fwd, 0.12).normalize();
      const wrist = (side: number, by: number) => top.clone().addScaledVector(left, side * (apart / 2 + by)).addScaledVector(fingers(side), -0.085);
      palm = [fingers(1), left.clone().negate()];
      leftIK = wrist(1, 0.045);
      leftPole = rightPole = [1, -0.1, 0.35];
      rightIK = hasMic ? top.clone().addScaledVector(left, -apart / 2 - 0.02) : wrist(-1, 0.02);
      if (!hasMic) rightPalm = [fingers(-1), left.clone()];
    }
    // (a singer with a guitar has both hands on it already)
    if (!m.guitar) {
      if (mallets && this.bigDrum) {
        for (const [i, arm] of [m.arms.R, m.arms.L].entries()) {
          const at = i === 0 ? rightIK! : leftIK!;
          setFingers(arm, 'fist');
          const to = this.bigDrum.hits[i].getWorldPosition(new THREE.Vector3()).addScaledVector(up, 0.05).sub(at);
          m.hold(arm, at, to, 0.55, new THREE.Vector3(0, -1, 0), rightPole, 1, dt);
          m.carry(arm, this.mallets[i], 0.55, 0.08);
        }
      } else {
        if (hasMic && micToMouth && !rightIK) {
          const { at, axis } = m.micAt();
          m.hold(m.arms.R, at, axis, MIC_LEAN, null, [0.55, -1, 0.1], 1, dt, 'lips');
        } else if (hasMic && rightIK && !clapping) {
          // held out to the crowd for their line
          m.hold(m.arms.R, rightIK, fwd.clone().multiplyScalar(0.75).addScaledVector(up, 0.66), MIC_LEAN, null, rightPole, 1, dt, 'out');
        } else if (hasMic && clapping) {
          // (the arm is up, so the fist is too, and the mic lies across it, pointing back)
          m.hold(m.arms.R, rightIK!, up.clone().multiplyScalar(0.3).addScaledVector(fwd, -0.95), MIC_LEAN, left, rightPole, 1, dt, 'clap');
        } else {
          m.reach(m.arms.R, rightIK ?? m.arms.R.smooth, rightPole, rightIK ? 1 : 0, dt, clapping ? 60 : 14, clapping ? 'clap' : '');
          if (rightPalm) m.palmTo(m.arms.R, ...rightPalm, dt);
          if (onKeys) m.lay(m.arms.R, dt);
        }
        // a hand up over the shoulder shows the crowd its palm, unless it has something else to do
        if (leftIK && !palm && !onKeys && !foot && leftIK.y > shoulder(m.arms.L).y + 0.25) palm = [up.clone().addScaledVector(fwd, 0.15), fwd.clone()];
        m.reach(m.arms.L, leftIK ?? m.arms.L.smooth, leftPole, leftIK ? 1 : 0, dt, clapping ? 60 : palm ? 32 : 14, clapping ? 'clap' : '');
        if (palm) m.palmTo(m.arms.L, ...palm, dt);
        else m.arms.L.turned = null;
        if (onKeys) m.lay(m.arms.L, dt);
        else setFingers(m.arms.L, leftFist ? 'fist' : leftPose);
        if (!onKeys) setFingers(m.arms.R, hasMic ? 'fist' : 'relax');
      }
    }
    if (m.handMic) {
      m.handMic.visible = hasMic;
      // it lies in the palm, so it goes wherever the hand goes
      m.carry(m.arms.R, m.handMic, MIC_LEAN, 0);
    }
    if (m === this.vocalist) for (const x of this.mallets) x.visible = mallets;
  }

  /** a point on the keys, 0 = lowest .. 1 = highest, pressed down by `press` */
  private keyPoint(rig: K.KeysRig, t: number, press: number) {
    const a = rig.low.getWorldPosition(new THREE.Vector3());
    const b = rig.high.getWorldPosition(new THREE.Vector3());
    const p = a.lerp(b, THREE.MathUtils.clamp(t, 0, 1));
    // wrist above and behind the fingers
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.root.getWorldQuaternion(new THREE.Quaternion()));
    return p.addScaledVector(dir, 0.15).add(new THREE.Vector3(0, 0.055 - press, 0));
  }

  // ---- dancers --------------------------------------------------------------------------------

  /** every dancer does the same steps at the same time: a new figure every two bars */
  private dancer(m: Member, f: AudioFeatures, dt: number, beatT: number, time: number) {
    const st = f.state, playing = f.playing;
    m.lift = 0;
    m.move(dt);
    const figure = danceFigure(beatT);
    const loud = st === 'drop', on = playing && (loud || st === 'groove' || st === 'build');
    m.play(!playing ? (m.walking ? m.stride : 'idle') : loud || figure === 3 ? 'bounce' : 'groove');
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    m.live(dt, time, { energy: on ? 0.8 : 0.3, stands: !on && !m.walking, sings: false, next: 9, free: on ? 0.25 : 1 }, on ? 0.35 : 0.6);
    m.plant(0, !on && !m.walking, dt);
    if (on) m.nod(0.1 * (1 - snapTo(beatT)) * m.life.strength(beatT) + (figure === 2 ? 0.12 : 0));
    for (const [i, arm] of [m.arms.L, m.arms.R].entries()) {
      if (m.hail && !i && time > m.hail.from) {
        this.wave(m, arm, m.hail, time, dt);
        continue;
      }
      arm.turned = null;
      m.reach(arm, figureHand(m, arm, i, beatT), [0.6, -1, 0.1], on ? 1 : 0, dt, 26);
      setFingers(arm, figure === 0 || figure === 3 ? 'fist' : on ? 'flat' : 'relax');
    }
  }

  /** a hand that has nothing to play waves to the visitor */
  private wave(m: Member, arm: Arm, h: Hail, time: number, dt: number) {
    const w = Math.sin((time - h.from) * 8.5), out = m.local(arm.side, 0, 0, new THREE.Vector3()), S = arm.upper.getWorldPosition(new THREE.Vector3()), to = h.eye.clone().sub(S).normalize();
    m.reach(arm, S.addScaledVector(_up, 0.4).addScaledVector(out, 0.17 + 0.11 * w).addScaledVector(m.local(0, 0, 1), 0.17), [0.6, -1, 0.1], 1, dt, 26);
    m.palmTo(arm, _up.clone().addScaledVector(out, 0.35 * w), to, dt);
    setFingers(arm, 'flat');
  }

  // ---- guitar and bass --------------------------------------------------------------------------

  private strings(m: Member, f: AudioFeatures, dt: number, beatT: number, time: number) {
    const st = f.state, playing = f.playing, hb0 = this.spec.headbang ?? 0.3;
    const style = m.spec.style ?? 'still';
    const pulse = m.life.pulse(beatT, f.song?.timed ? f.song.hit : undefined);
    m.lift = 0;
    if (playing && style === 'jumpy' && st === 'drop') m.lift = 0.24 * Math.abs(Math.sin(Math.PI * f.beatPhase));
    else if (playing && m.mode === 'duck') m.lift = 0.04 * Math.abs(Math.sin(Math.PI * beatT * 2));
    // the knees give on the beat, more of it when it's loud
    else if (playing && !m.walking) m.lift = -(st === 'drop' ? 0.045 : st === 'calm' || st === 'breakdown' ? 0.012 : 0.028) * pulse * (style === 'still' ? 0.7 : 1);
    m.move(dt);
    let clip: Clip = 'idle';
    if (m.walking && m.mode !== 'duck') clip = m.stride;
    else if (m.mode === 'duck' || (style === 'low' && playing && (st === 'drop' || st === 'groove'))) clip = 'crouch';
    // on the groove the legs and hips dance while the hands play
    else if (playing && m.brain && m.mover) clip = m.brain.body === 'stand' ? 'idle' : m.brain.body === 'loud' && style !== 'still' ? 'bounce' : 'groove';
    else if (playing && m.mode !== 'jam' && (st === 'groove' || st === 'drop')) clip = st === 'drop' && style !== 'still' ? 'bounce' : 'groove';
    if (!playing) clip = m.walking ? m.stride : 'idle';
    if (m.hail && clip === 'bounce') clip = 'groove';
    m.play(clip);
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    const stands = !m.walking && clip !== 'crouch' && m.lift <= 0.004, lead = playing && m === this.leader;
    m.live(dt, time, {
      energy: playing ? 0.5 + 0.4 * f.energy : 0.15, stands: stands && clip === 'idle', sings: false, next: 9, free: m.mode === 'duck' ? 0.4 : 1, mate: this.mateOf(m, time),
      work: playing ? { yaw: (m.guitar?.lefty ? -1 : 1) * 0.42, pitch: 0.55, much: lead ? 0.6 : style === 'still' ? 0.42 : 0.28 } : undefined,
    }, clip === 'crouch' ? 0.4 : 0.75);
    m.plant(clip === 'crouch' ? 0 : Math.max(0, -m.lift), stands, dt);
    if (playing) {
      const hb = hb0;
      const amount = st === 'drop' ? 1 : st === 'groove' ? 0.45 : st === 'build' ? 0.3 : 0.12;
      m.nod(m.mode === 'front' ? 0.16 + 0.08 * Math.sin(beatT * 0.8) : hb * 0.42 * amount * pulse * (m.hail ? 0.3 : 1));
    }
    if (m.hail) m.nod(nods(time - m.hail.from));
    // the body plays, too: leaning back with a solo, down over the strings when it's heavy, the weight going from leg to leg
    const E = m.ease, solo = playing && m === this.leader, loose = style === 'still' ? 0.4 : 1;
    E.tip += ((!playing || clip === 'crouch' ? 0 : solo ? -0.13 - 0.05 * Math.sin((beatT * Math.PI) / 4) : st === 'drop' ? 0.05 + 0.13 * hb0 : 0.03) * loose - E.tip) * damp(4, dt);
    if (clip !== 'crouch') m.lean(E.tip + (playing && st === 'drop' ? 0.05 * hb0 * pulse * loose : 0), 0);
    E.sway += ((playing && !m.walking && clip === 'idle' ? loose : 0) - E.sway) * damp(3, dt);
    if (E.sway > 0.02) m.sway(0.03 * E.sway * Math.sin((beatT * Math.PI) / 2 + m.home.x));
    m.toMic(playing && !m.trick && f.song?.timed && this.atMic(m) && (this.along(m, f.song) || (f.song.voice < 0 && f.song.next < 0.7)) ? this.micBy(m) : null, dt);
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
    const solo = f.song ? m === this.leader && f.song.lead === g.kind : (m.spec.style === 'runner' || m.spec.style === 'roam') && st === 'drop';
    const step = solo ? Math.floor(beatT) : Math.floor(beatT / 4);
    // a bass neck is long: stay in the half nearer the body, so the arm is bent and not stretched
    const spot = solo ? 0.7 + 0.3 * hash(step * 1.3) : 0.35 + 0.4 * hash(step * 0.7 + m.home.x);
    const want = bass ? 0.45 + 0.5 * spot : spot;
    if (playing) m.fret += (want - m.fret) * damp(10, dt);
    const nut = g.nut.getWorldPosition(new THREE.Vector3());
    const tw = g.twelfth.getWorldPosition(new THREE.Vector3());
    const fretArm = g.lefty ? m.arms.R : m.arms.L;
    const shoulder = fretArm.upper.getWorldPosition(new THREE.Vector3());
    const reachable = (fretArm.a + fretArm.b) * 0.96;
    // The neck lies in the palm: the hand comes from under it, fingers slanting on towards the headstock, and they curl up onto the
    // strings. (That way, measured over all players, the wrist is straightest and the forearm turned least.) The wrist is where that leaves it.
    const fingers = gz.clone().multiplyScalar(0.993).addScaledVector(gy, 0.12).addScaledVector(gx, m.slant).normalize(), palm = gy.clone().multiplyScalar(0.993).addScaledVector(gz, -0.12);
    palm.addScaledVector(fingers, -palm.dot(fingers)).normalize();
    const size = fretArm.hand.getWorldScale(new THREE.Vector3()).x, back = fingers.clone().multiplyScalar(-size * fretArm.grip.dot(fretArm.fingers)).addScaledVector(palm, -size * fretArm.grip.dot(fretArm.palm));
    back.addScaledVector(gy, -0.012);
    const fretP = new THREE.Vector3();
    // a shorter arm on a long neck plays nearer the body, instead of stopping short of the strings
    for (let at = m.fret; at < 1.7; at += 0.04) {
      fretP.lerpVectors(nut, tw, at).add(back);
      if (fretP.distanceTo(shoulder) <= reachable) break;
    }
    // strumming: eighths (sixteenths when it's heavy), bass plucks quarters or eighths
    const rate = !playing || (f.song && st === 'calm') ? 0 : solo ? 4 : bass ? (st === 'drop' ? 2 : 1) : st === 'drop' ? ((this.spec.headbang ?? 0) > 0.7 ? 4 : 2) : st === 'breakdown' || st === 'calm' ? 1 : 2;
    // (a lead line is picked fast and small; quiet parts are played softly)
    const amp = (bass ? 0.025 : solo ? 0.022 : 0.055) * (f.song ? (0.35 + 0.65 * f.song.loud) * (0.7 + 0.6 * f.song.hit(beatT)) : 1);
    const osc = rate ? Math.sin(beatT * rate * Math.PI) * amp : 0;
    // (the pick is on the strings; how far behind it the wrist is depends on how the arm comes down, and is put right as they play)
    const pickAt = g.strum.getWorldPosition(new THREE.Vector3()).addScaledVector(gz, 0.012).addScaledVector(gy, 0.004 + osc), P = m.picks;
    const strumP = pickAt.clone().addScaledVector(gx, P.x).addScaledVector(gy, P.y).addScaledVector(gz, P.z);
    const strumArm = g.lefty ? m.arms.L : m.arms.R;
    // for a visitor the picking hand goes up over the head, to them, and comes down on the strings with the beat
    const high = m.hail ? during(clock - m.hail.from, 1.35, 2.75, 0.42) : 0;
    if (high) {
      const S = strumArm.upper.getWorldPosition(new THREE.Vector3()), side = m.local(strumArm.side, 0, 0, new THREE.Vector3());
      // (round by the side, not through the guitar)
      strumP.lerp(S.addScaledVector(_up, 0.44).addScaledVector(side, 0.16).addScaledVector(m.local(0, 0, 1), 0.2), high).addScaledVector(side, 0.3 * high * (1 - high) * 4 * 0.35);
    }
    // (both stay locked to the guitar, however the player jumps: only the chord changes are eased)
    m.reach(fretArm, fretP, [0.5, -1, -0.15], 1, dt, 1e4);
    m.reach(strumArm, strumP, [0.9, -0.5, -0.55], 1, dt, 1e4);
    // fingers curl up round the neck onto the strings; the other hand hangs over them, palm in
    const count = Math.floor(beatT * Math.max(1, rate)), left = m.local(1, 0, 0);
    turnHand(fretArm, fingers, palm);
    easeElbow(fretArm, fretArm, left, dt);
    m.settle(fretArm, fretArm.grip);
    const comes = _v.setFromMatrixPosition(fretArm.hand.matrixWorld).sub(_v2.setFromMatrixPosition(fretArm.fore.matrixWorld)), under = 0.993 * comes.dot(gz) + 0.12 * comes.dot(gy);
    m.slant += (THREE.MathUtils.clamp(comes.dot(gx) / Math.max(0.05, under), 0.3, 1.9) - m.slant) * damp(5, dt);
    // each chord has its own fingers down, a lead line and a bass one after the other
    setFingers(fretArm, 'fret', (x) => x > 3 ? 0 : bass || solo ? (x === Math.floor(hash((solo ? count : step) * 1.7 + m.home.x) * 4) ? 0 : 0.34) : 0.42 * hash(step * 2.3 + x * 5.1), 'flat');
    // the strumming comes from the wrist: the hand goes with the stroke, in line with the forearm as far as it can be
    const F = _r.setFromMatrixPosition(strumArm.hand.matrixWorld).sub(_a.setFromMatrixPosition(strumArm.fore.matrixWorld)).normalize();
    F.addScaledVector(gz, -F.dot(gz)).addScaledVector(gx, 0.1).addScaledVector(gy, -0.3 + (bass ? 1 : 5) * osc);
    if (high) F.lerp(_up, high);
    turnHand(strumArm, F, _v2.copy(gz).negate().lerp(_a.copy(gz), high));
    easeElbow(strumArm, strumArm, left, dt);
    if (high < 0.5) m.settle(strumArm, strumArm.touch.pinch);
    if (!high) {
      const off = pickAt.sub(_v.copy(strumArm.touch.pinch).applyMatrix4(strumArm.hand.matrixWorld)), k = damp(9, dt);
      P.x = THREE.MathUtils.clamp(P.x + off.dot(gx) * k, -0.18, 0.06);
      P.y = THREE.MathUtils.clamp(P.y + off.dot(gy) * k, -0.02, 0.2);
      P.z = THREE.MathUtils.clamp(P.z + off.dot(gz) * k, 0.02, 0.12);
    }
    // a pick between thumb and first finger, the others open; a bass is plucked with two fingers in turn
    if (bass) setFingers(strumArm, 'pick', (x) => (rate && x < 2 ? (x === count % 2 ? 0 : 0.5) : x > 3 ? 0.15 : 0.25), 'flat');
    else setFingers(strumArm, 'pick', (x) => [0, 0.22, 0.42, 0.55, 0][x], 'flat');
  }

  // ---- drums ------------------------------------------------------------------------------------

  private drums(m: Member, f: AudioFeatures, dt: number, beatT: number, time: number) {
    const kit = this.kit!;
    const st = f.state, playing = f.playing;
    m.lift = 0;
    m.faceYaw = 0;
    m.move(dt);
    m.play('sit');
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    m.live(dt, time, { energy: playing ? 0.6 + 0.4 * f.energy : 0.15, stands: false, sings: false, next: 9, free: 0.9, mate: this.mateOf(m, time), work: playing ? { yaw: 0.15 * wander(time * 0.7, m.life.seed), pitch: 0.4, much: 0.4 } : undefined }, 0.75);
    m.group.updateMatrixWorld(true);
    const beat = f.beatCount, song = f.song;
    const bar = Math.floor(beat / 4);
    const inBar = beat % 4;
    // which drum each hand plays right now, and how often (strokes per beat)
    type Piece = keyof K.DrumKit['pieces'];
    let rPiece: Piece = 'ride', lPiece: Piece = 'snare';
    let rRate = 2, lRate = 0.5, lOff = 1;
    const drumSolo = f.song?.lead === 'drums';
    // no drums in the quiet parts of a song: the hands wait over the kit
    const hail = m.hail, since = hail ? time - hail.from : 0;
    // for a visitor: a fill of a whole bar, all the way round, and a crash at the end of it
    if (hail && playing && Number.isNaN(hail.beat) && since > 0.5) hail.beat = beat + 1;
    const fill = hail && playing ? beat - hail.beat : NaN;
    const rest = !(fill >= 0 && fill <= 4) && !!f.song && !drumSolo && (st === 'breakdown' || st === 'calm') && f.song.loud < 0.3;
    if (!playing || rest) {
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
      if (st === 'drop' && inBar === 0 && (!song || bar % 4 === 0 || beat - this.dropBeat < 2)) {
        // the crash hangs on their left
        lPiece = 'crash';
        lRate = 1;
        lOff = 0;
      }
      if (drumSolo || (song && song.toPart < 32 ? song.toPart <= 2 : bar % 4 === 3 && inBar === 3)) {
        // a fill into the song's next part (or on the last beat of every fourth bar): down the toms
        const k = Math.floor(f.beatPhase * 4);
        const order: Piece[] = ['tom1', 'tom2', 'floor', 'floor'];
        rPiece = order[k];
        lPiece = order[Math.max(0, k - 1)];
        rRate = lRate = 4;
        lOff = 0.125;
      }
    }
    if (fill >= 0 && fill < 4) {
      [rPiece, lPiece] = ([['snare', 'snare'], ['tom1', 'snare'], ['tom2', 'tom1'], ['floor', 'tom2']] as [Piece, Piece][])[fill];
      rRate = lRate = 2;
      lOff = 0.25;
    } else if (fill === 4) {
      rPiece = 'ride';
      lPiece = 'crash';
      rRate = lRate = 1;
      lOff = 0;
    }
    if (rPiece === 'hihat') rPiece = 'ride'; // the hi-hat is on the left: the right hand stays on the ride side
    for (const [arm, piece, rate, off, stick] of [
      [m.arms.R, rPiece, rRate, 0, m.sticks[0]],
      [m.arms.L, lPiece, lRate, lOff, m.sticks[1]],
    ] as [Arm, Piece, number, number, THREE.Group][]) {
      const p = kit.pieces[piece];
      const hit = p.hit.getWorldPosition(new THREE.Vector3());
      let lift = 0.12;
      // the hand glides from drum to drum; the stroke itself comes down right on time
      const base = arm.target;
      if (arm.fresh) base.copy(hit);
      arm.fresh = false;
      base.lerp(hit, dt > 0 ? damp(26, dt) : 1);
      if (rate > 0) {
        const t = (beatT - off) * rate;
        const ph = t - Math.floor(t);
        // up after the last hit, down fast onto the next: the harder that one lands in the song, the higher the stick
        const force = song ? 0.6 + 0.8 * song.hit((Math.floor(t) + 1) / rate + off) : 1;
        lift = Math.pow(Math.sin(Math.PI * Math.pow(ph, 1.35)), 0.8) * Math.min(0.28, 0.08 + 0.1 / rate) * force;
        if (ph < 0.08) p.wobble = 1;
      }
      // The forearm goes from the hanging elbow towards the drum, and the stick on from there, a little inwards: so the two sticks
      // meet over a drum while the hands stay apart. The hand is a stick's length short of it, and the stick swings up from the hand.
      const elbow = arm.upper.getWorldPosition(new THREE.Vector3()).addScaledVector(m.local(arm.side, 0, 0, _v), 0.1);
      const to = base.clone().addScaledVector(m.local(arm.side, 0, 0, _v), 0.035), way = to.clone().sub(elbow).setY(0).normalize().applyAxisAngle(_up, arm.side > 0 ? -0.28 : 0.5);
      const long = STICK - STICK_GRIP, down = 0.16, swing = Math.min(1.05, lift * 3.4) - down;
      const at = to.clone().addScaledVector(way, -long * Math.cos(down)).addScaledVector(_up, 0.01 + long * Math.sin(down) + lift * 0.3);
      const tip = at.clone().addScaledVector(way, long * Math.cos(swing)).addScaledVector(_up, long * Math.sin(swing));
      setFingers(arm, 'fist');
      const palm = m.local(-0.4 * arm.side, -1, 0, new THREE.Vector3());
      // ... and then the stick pointed at them; between songs it goes up in the air
      const aims = !hail || arm !== m.arms.R ? 0 : playing ? during(beat + f.beatPhase - hail.beat, 4.6, 7.4, 0.45) : during(since, 0.4, STAYS - 0.4);
      if (aims > 0) {
        const S = arm.upper.getWorldPosition(new THREE.Vector3()), to = hail!.eye.clone().sub(S).normalize(), out = m.local(arm.side, 0, 0, new THREE.Vector3());
        const way = playing ? to.clone().addScaledVector(_up, 0.25) : _up.clone().addScaledVector(out, 0.1 + 0.25 * Math.sin(since * 9));
        const there = playing ? S.addScaledVector(to, 0.42) : S.addScaledVector(_up, 0.36).addScaledVector(out, 0.14).addScaledVector(m.local(0, 0, 1), 0.16);
        at.lerp(there, aims);
        tip.lerp(there.clone().addScaledVector(way.normalize(), 0.4), aims);
        if (!playing) palm.lerp(out.negate(), aims);
      }
      m.hold(arm, at, tip.clone().sub(at), STICK_LEAN, palm, [0.45, -1, -0.3], 1, dt);
      m.carry(arm, stick, STICK_LEAN, STICK_GRIP, tip);
    }
    // the foot on the bass drum: the first and third beat of a bar, and any eighth between that lands hard
    if (playing && !rest && st !== 'calm') {
      const e = beatT * 2, next = Math.floor(e) + 1, ph = e - Math.floor(e);
      const kicks = (n: number) => n % 4 === 0 || (!!song && n % 4 !== 2 && song.hit(n / 2) > 0.7);
      const foot = _v3.copy(m.kickLeg.hand.getWorldPosition(_v2));
      const up = kicks(next) ? 0.075 * Math.pow(Math.sin(Math.PI * Math.pow(ph, 1.6)), 0.9) : 0;
      if (kicks(next - 1) && ph < 0.16) kit.pieces.kick.wobble = 1;
      if (up > 0.002) {
        const flat = m.kickLeg.hand.getWorldQuaternion(new THREE.Quaternion());
        solveArm(m.kickLeg, foot.addScaledVector(_up, up), m.local(0, 0.6, 1, new THREE.Vector3()), 1);
        m.kickLeg.upper.updateWorldMatrix(false, true);
        m.kickLeg.hand.quaternion.copy(m.kickLeg.fore.getWorldQuaternion(_q1).invert().multiply(flat));
      }
    }
    if (hail) m.nod(nods(since));
    if (playing) m.nod((hail && since < 1.6 ? 0.03 : st === 'drop' ? 0.2 : 0.12) * m.life.pulse(beatT, song?.timed ? song.hit : undefined));
  }

  // ---- keys and decks -----------------------------------------------------------------------------

  private keysPlayer(m: Member, f: AudioFeatures, dt: number, beatT: number, time: number) {
    m.tied = true;
    const rig = this.keys.get(m)!;
    const pulse = f.playing ? m.life.pulse(beatT, f.song?.timed ? f.song.hit : undefined) : 0;
    m.lift = -0.022 * pulse * (f.state === 'drop' ? 1.5 : 1);
    m.move(dt);
    m.play(f.playing && f.state !== 'calm' && f.state !== 'breakdown' ? 'groove' : 'idle');
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    m.live(dt, time, { energy: f.playing ? 0.5 + 0.3 * f.energy : 0.15, stands: true, sings: false, next: 9, free: 1, mate: this.mateOf(m, time), work: f.playing ? { yaw: 0.1, pitch: 0.6, much: 0.5 } : undefined }, 0.75);
    m.plant(-m.lift, true, dt);
    const press = f.playing ? 0.01 * Math.max(0, Math.cos(f.beatPhase * Math.PI * 2)) : 0;
    const chord = Math.floor(beatT / 4);
    m.reach(m.arms.L, this.keyPoint(rig, 0.15 + 0.15 * hash(chord + m.home.x), press), [0.8, -0.7, -0.6], 1, dt, 10);
    const run = f.playing && f.state !== 'calm' ? 0.04 * Math.sin(beatT * Math.PI) : 0;
    const hail = m.hail, waves = !!hail && time - hail.from > 0.35 && time - hail.from < 2.6;
    if (hail) m.nod(nods(time - hail.from));
    if (waves) this.wave(m, m.arms.R, hail!, time, dt);
    else m.reach(m.arms.R, this.keyPoint(rig, 0.6 + 0.25 * hash(chord * 1.9 + m.home.x) + run, press), [0.8, -0.7, -0.6], 1, dt, 12);
    m.lay(m.arms.L, dt);
    if (!waves) {
      m.arms.R.turned = null;
      m.lay(m.arms.R, dt);
    }
    if (f.playing) m.nod(0.13 * pulse * (hail ? 0.4 : 1));
  }

  private dj(m: Member, f: AudioFeatures, dt: number, beatT: number, time: number) {
    const desk = this.desk!;
    m.tied = true;
    m.lift = 0;
    m.move(dt);
    const sinceDrop = f.beatCount - this.dropBeat;
    const cheer = f.playing && f.state === 'drop' && sinceDrop < 4 && !m.hail;
    m.play(cheer ? 'cheer' : f.playing && f.state !== 'calm' ? 'groove' : 'idle');
    m.sync(f, dt);
    m.animate(dt);
    m.group.updateMatrixWorld(true);
    m.live(dt, time, { energy: f.playing ? 0.6 + 0.3 * f.energy : 0.15, stands: false, sings: false, next: 9, free: 1, mate: this.mateOf(m, time), work: { yaw: 0, pitch: 0.55, much: f.playing ? 0.45 : 0.2 } }, cheer ? 0 : 0.7);
    m.plant(0, true, dt);
    if (f.playing && !cheer) m.nod(0.14 * m.life.pulse(beatT, f.song?.timed ? f.song.hit : undefined));
    const hail = m.hail, hello = hail && time - hail.from > 0.2 && time - hail.from < 3.6 ? (hail.eye.x > m.pos.x ? m.arms.L : m.arms.R) : null;
    if (hail) m.nod(nods(time - hail.from));
    for (const [i, arm] of [m.arms.R, m.arms.L].entries()) {
      if (arm === hello) {
        this.wave(m, arm, hail!, time, dt);
        continue;
      }
      arm.turned = null;
      const p = desk.decks[i].getWorldPosition(new THREE.Vector3());
      const scratch = f.playing && (Math.floor(beatT / 8) + i) % 2 === 0 ? Math.sin(beatT * Math.PI * 2) * 0.05 : Math.sin(time + i) * 0.01;
      p.add(m.local(scratch, 0.05, -0.13));
      m.reach(arm, p, [0.8, -0.7, -0.6], cheer ? 0 : 1, dt, 20);
      if (cheer) setFingers(arm, 'flat');
      else m.lay(arm, dt);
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
