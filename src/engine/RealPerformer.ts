/**
 * The realistic DJ: a rigged human (docs/ASSETS.md) driven by motion-captured clips, with
 * two-bone IK layered on the arm bones so the hands really land on the jog wheels, knobs
 * and faders. What the DJ does follows the music analysis:
 *   groove     → dancing on the decks: jog, scratch, EQ, faders, crossfader
 *   build-up   → filter sweep, then claps above the head
 *   drop       → cheering with both hands up, then back to the decks with one hand up
 *   breakdown  → pointing and waving to the crowd
 * Clips are time-stretched so their loops land on the detected beat.
 */
import * as THREE from 'three';
import { worldTurn } from './life';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AudioFeatures } from '../audio/Analyzer';
import type { PerformerConfig } from '../config/performers';
import type { ActLook, DeckWay, DropMove } from '../config/spotify';
import { closeLoop, motionClip, type Motion } from './motions';
import { Life, wander } from './life';
import { deckMoves } from './moves';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Booth } from './Booth';
import { Face, type Acting } from './Face';
import { ownOf } from '../performers/loader';
import { DeckBrain } from './brain';
import { during, FIRST, greetingOf, nods, STAYS, towards, type Greeting, type Hail } from './hail';
import { dressHuman, faceOf } from './human';
import { Mover, Seam, type Act, type Take } from './mover';
import { deckRepertoire, withTakes } from './repertoire';
import { roundBody } from './smooth';
import { addTwistBones, bendElbow, easeElbow, elbowOf, forearmOf, limitWrist, measureHand, setFingers, TURNS, turnHand, twistForearm, type Elbow, type Forearm, type HandPose, type HandShape } from './hands';
import './skinning';
import { STAGE } from './Stage';

type Mode = DropMove | 'greet' | 'cheer' | 'clap' | 'point' | 'wave' | 'idle';
type DeckMove = 'pads' | 'jog' | 'scratch' | 'filter' | 'eqLow' | 'fader' | 'xfader' | 'up';

/** hip height of the person the shared motion file was made on */
export const HIPS = 0.895;

const CLIP_NAMES: Record<string, string> = {
  idle: 'Idle', groove: 'Dance (groove)', bounce: 'Dance (party bounce)', cheer: 'Cheer', clap: 'Clap', point: 'Point', wave: 'Wave',
};

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

interface Arm extends HandShape {
  upper: THREE.Bone;
  fore: THREE.Bone;
  hand: THREE.Bone;
  a: number;
  b: number;
  side: number; // world x side: -1 = DJ's right (DJ faces +z)
  target: THREE.Vector3;
  weight: number;
  /** how far the hand is the arm's own work this frame, how far the elbow has gone round for the wrist's sake (hands.ts) */
  w: number;
  swivel: number;
  forearm: Forearm;
  elbow: Elbow;
  /** which way the forearm came in (world), where the hand was to be, and how far it still has to go from there, how fast */
  comes: THREE.Vector3;
  aim: THREE.Vector3;
  lag: THREE.Vector3;
  lagging: THREE.Vector3;
  /** which way the hand is turned, eased (world), and how the clip has the arm */
  turned: THREE.Quaternion | null;
  posed: [THREE.Object3D, THREE.Quaternion][];
  /** what it's doing: the fingers, and from the wrist to what touches the gear (hand's own axes) */
  on: { pose: HandPose; vary?: (finger: number) => number; reach: THREE.Vector3 };
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();

/** rotate `bone` (in world space) so that the direction from it to `child` points at `goal` */
export function aimBone(bone: THREE.Object3D, child: THREE.Object3D, goal: THREE.Vector3, weight: number) {
  // (asking for the child's place brings the bone's up to date as well)
  const c = child.getWorldPosition(_v2);
  const p = _v1.setFromMatrixPosition(bone.matrixWorld);
  const from = _v3.subVectors(c, p).normalize();
  const to = _v4.subVectors(goal, p).normalize();
  const delta = _q1.setFromUnitVectors(from, to);
  const world = worldTurn(bone, _q2);
  const target = delta.multiply(world); // new world rotation
  const parentWorld = worldTurn(bone.parent!, _q3);
  const local = parentWorld.invert().multiply(target);
  bone.quaternion.slerp(local, weight);
  bone.updateMatrixWorld(true);
}

export class RealPerformer {
  readonly group = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: Record<string, THREE.AnimationAction> = {};
  private current: THREE.AnimationAction | null = null;
  private mode: Mode = 'decks';
  private moves: [DeckMove, DeckMove] = ['jog', 'eqLow'];
  private dropBeat = -100;
  private lastDrop = 0;
  private readonly face: Acting;
  private readonly head: { bone: THREE.Object3D; posed: THREE.Quaternion } | null;
  /** the small things that make them a person (life.ts), the joints it works on, and how the clip has those */
  private readonly life: Life;
  private readonly alive: { waist: THREE.Object3D; chest: THREE.Object3D; collars: THREE.Object3D[]; head: THREE.Object3D; hips: THREE.Object3D; face: THREE.Vector3; posed: [THREE.Object3D, THREE.Quaternion][] } | null = null;
  private readonly handsAt: { side: number; w: number; fwd: number; up: number; out: number; vy: number; y: number }[] = [];
  /** their ways of riding the beat, one after the other */
  private rides: THREE.AnimationAction[] = [];
  private readonly brain: DeckBrain;
  private readonly id: string;
  private readonly seed: number;
  private belt = 0;
  private up = 0;
  private readonly arms: Arm[] = [];
  private readonly prevScratch = [0, 0];
  private readonly disposables: { dispose(): void }[] = [];

  private readonly cfg: PerformerConfig;
  /** how this one behaves up there; how far up on the booth they are (0..1), and the microphone some of them shout into */
  private readonly way: DeckWay | undefined;
  private perch = 0;
  private readonly homeZ: number;
  private mic: THREE.Group | null = null;

  /** set by the engine from the GPU, so textures stay sharp at glancing angles */
  static anisotropy = 4;

  constructor(gltf: GLTF, cfg: PerformerConfig, private readonly booth: Booth, look?: ActLook | null, motions?: Map<string, Motion>) {
    this.way = look?.way;
    this.cfg = look ? { ...cfg, gestures: { ...cfg.gestures, hype: look.hype, scratch: look.scratch } } : cfg;
    // each performer is its own copy, so outfits can be recoloured without touching the shared model
    this.id = look?.accent ?? 'dj';
    this.brain = new DeckBrain(this.id, this.cfg.gestures.hype, this.cfg.gestures.scratch, look?.way?.drop, !!look?.way?.pads);
    const human = dressHuman(gltf, RealPerformer.anisotropy);
    const model = cloneSkinned(gltf.scene) as THREE.Group;
    this.group.add(model);
    this.group.position.set(0, STAGE.floorY, STAGE.djZ);
    // an artist's own model stays exactly as it was approved
    const own = ownOf(gltf);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !own && !human) {
        m.frustumCulled = false;
        roundBody(m);
        let mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.envMapIntensity = 0.8;
        mat = hdMaterial(mat);
        if (mat.name === 'Face') {
          const bones = (m as THREE.SkinnedMesh).skeleton?.bones.map((x) => x.name) ?? [];
          skinMaterial(mat, [bones.indexOf('Face_LEye'), bones.indexOf('Face_REye')]);
        }
        if (look) {
          const n = mat.name.toLowerCase();
          if (look.tee && (n.includes('tee'))) mat.color.set(look.tee);
          if (look.jeans && n.includes('jeans')) mat.color.set(look.jeans);
          if (look.phones && n.includes('headphones')) mat.color.set(look.phones);
        }
        m.material = mat;
        this.disposables.push(mat);
      }
    });
    if (!own) addTwistBones(model);
    // crowd bodies come in different heights: stand them all at about 1.8 m so the hands reach the decks
    this.group.updateMatrixWorld(true);
    if (look && typeof look.body === 'number') {
      const box = new THREE.Box3().setFromObject(model);
      const h = box.max.y - box.min.y;
      if (h > 0.5) model.scale.multiplyScalar(1.8 / h);
      this.group.updateMatrixWorld(true);
    }
    if (look && look.accessory !== 'none' && !own && !human) this.addAccessory(model, look);
    const seed = look ? look.accent.charCodeAt(2) : 1, mood = { ...look?.way?.mood, smile: look?.way?.smile }, theirs = own?.wear(model, seed, mood, RealPerformer.anisotropy), worn = theirs ?? (human ? faceOf(gltf, model, seed, mood) : undefined);
    if (theirs) this.disposables.push(theirs);
    this.seed = seed;
    this.face = worn?.face ?? new Face(model, seed, mood);
    const head = model.getObjectByName('Head');
    this.head = head ? { bone: head, posed: head.quaternion.clone() } : null;
    this.life = new Life(seed * 0.37);
    const [waist, chest, left, right, middle] = ['Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder', 'Hips'].map((n) => model.getObjectByName(n));
    if (head && waist && chest && left && right && middle) {
      model.updateMatrixWorld(true);
      this.alive = { waist, chest, collars: [left, right], head, hips: middle, face: new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).invert()), posed: [waist, chest, left, right].map((b) => [b, b.quaternion.clone()]) };
      this.face.sees = this.life.eyes;
    }
    // hands are measured as they rest, before any clip plays
    model.updateMatrixWorld(true);
    const hands = (['Right', 'Left'] as const).map((pre) => {
      const fore = model.getObjectByName(`${pre}ForeArm`), hand = model.getObjectByName(`${pre}Hand`) as THREE.Bone | undefined, side = pre === 'Left' ? 1 : -1;
      return fore && hand ? { ...measureHand(hand, pre, side), forearm: forearmOf(fore, hand, side), elbow: elbowOf(fore.parent!, fore, hand, side, new THREE.Vector3(0, 0, 1)) } : null;
    });
    this.mixer = new THREE.AnimationMixer(model);
    // (the motion file the bands share: a body with longer or shorter legs scales how high the hips ride)
    const hips = model.getObjectByName('Hips'), legs = hips && (own || human || model.getObjectByName('Face_LEye')) ? hips.position.y / HIPS : 1;
    if (hips) this.standing = hips.position.y;
    for (const [k, n] of Object.entries(CLIP_NAMES)) {
      // "Dance (groove)|8" loops over exactly eight beats
      let clip = gltf.animations.find((a) => a.name.split('|')[0] === n);
      if (!clip) continue;
      closeLoop(clip);
      if (Math.abs(legs - 1) > 0.004) {
        clip = clip.clone();
        for (const t of clip.tracks) if (t.name === 'Hips.position') t.values = t.values.map((v) => v * legs);
      }
      const a = this.mixer.clipAction(clip);
      a.setLoop(THREE.LoopRepeat, Infinity);
      this.actions[k] = a;
    }
    const recorded = (n?: string) => {
      const m = n ? motions?.get(n.replace('~', '')) : undefined;
      return m && hips ? this.mixer.clipAction(motionClip(m, hips.position.y, gltf.animations.find((a) => a.name.split('|')[0] === 'Idle'), n![0] === '~')).setLoop(THREE.LoopRepeat, Infinity) : undefined;
    };
    this.rides = look ? deckMoves(look.accent, look.way?.groove).map(recorded).filter((a): a is THREE.AnimationAction => !!a) : [];
    if (this.rides.length) this.actions.groove = this.rides[0];
    this.actions.bounce = recorded(this.way?.loud) ?? this.actions.bounce;
    if (this.way?.drop.includes('mic')) this.mic = this.makeMic();
    this.actions.point ??= this.actions.wave;
    const bone = (n: string) => model.getObjectByName(n) as THREE.Bone;
    model.updateMatrixWorld(true);
    for (const [side, pre, shape] of [[-1, 'Right', hands[0]], [1, 'Left', hands[1]]] as const) {
      const upper = bone(`${pre}Arm`), fore = bone(`${pre}ForeArm`), hand = bone(`${pre}Hand`);
      if (!upper || !fore || !hand || !shape) continue;
      const a = upper.getWorldPosition(new THREE.Vector3()).distanceTo(fore.getWorldPosition(new THREE.Vector3()));
      const b = fore.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
      this.arms.push({ upper, fore, hand, a, b, side, target: new THREE.Vector3(), weight: 0, w: 0, swivel: 0, comes: new THREE.Vector3(-0.3 * side, 0, 0.95), aim: new THREE.Vector3(), lag: new THREE.Vector3(), lagging: new THREE.Vector3(), turned: null, on: { pose: 'relax', reach: new THREE.Vector3() }, posed: [upper, fore, hand].map((x) => [x, x.quaternion.clone()]), ...shape });
    }
    // shorter arms stand closer to the decks
    if (this.arms.length) this.group.position.z += Math.min(0.14, Math.max(0, 0.54 - this.arms[0].a - this.arms[0].b) * 3);
    this.homeZ = this.group.position.z;
    this.play('bounce', 0);
  }

  private makeMic() {
    const g = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color: '#101012', roughness: 0.5 }), grille = new THREE.MeshStandardMaterial({ color: '#9a9ca2', roughness: 0.35, metalness: 0.8 });
    const stick = new THREE.CylinderGeometry(0.015, 0.011, 0.16, 12), ball = new THREE.SphereGeometry(0.026, 14, 10);
    g.add(new THREE.Mesh(stick, body), new THREE.Mesh(ball, grille));
    g.children[1].position.y = 0.095;
    g.visible = false;
    this.group.add(g);
    this.disposables.push(body, grille, stick, ball);
    return g;
  }

  /** A generic glowing accessory (visor, cap, halo, shades or LED band), fixed to the head bone. */
  private addAccessory(model: THREE.Object3D, look: ActLook) {
    const head = model.getObjectByName('Head');
    const top = model.getObjectByName('HeadTop_End');
    if (!head) return;
    const hp = head.getWorldPosition(new THREE.Vector3());
    const tp = top ? top.getWorldPosition(new THREE.Vector3()) : hp.clone().add(new THREE.Vector3(0, 0.2, 0));
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(look.accent).multiplyScalar(1.6), toneMapped: false });
    const solid = new THREE.MeshStandardMaterial({ color: look.accent, roughness: 0.4, metalness: 0.2, emissive: new THREE.Color(look.accent).multiplyScalar(0.25) });
    const dark = new THREE.MeshStandardMaterial({ color: '#08080a', roughness: 0.15, metalness: 0.6 });
    this.disposables.push(glow, solid, dark);
    const acc = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.x = rx;
      acc.add(m);
      this.disposables.push(geo);
    };
    const fz = 0.085; // the face is a little in front of the head bone
    switch (look.accessory) {
      case 'visor':
        add(new THREE.BoxGeometry(0.2, 0.034, 0.05), glow, 0, -0.115, fz);
        break;
      case 'shades':
        add(new THREE.BoxGeometry(0.068, 0.036, 0.015), dark, -0.038, -0.118, fz + 0.022);
        add(new THREE.BoxGeometry(0.068, 0.036, 0.015), dark, 0.038, -0.118, fz + 0.022);
        add(new THREE.BoxGeometry(0.17, 0.008, 0.012), dark, 0, -0.105, fz + 0.022);
        break;
      case 'cap':
        add(new THREE.CylinderGeometry(0.098, 0.104, 0.07, 20), solid, 0, -0.03, 0.005);
        add(new THREE.BoxGeometry(0.17, 0.012, 0.11), solid, 0, -0.06, fz + 0.04);
        add(new THREE.TorusGeometry(0.101, 0.006, 6, 32), glow, 0, -0.062, 0.005, Math.PI / 2);
        break;
      case 'halo':
        add(new THREE.TorusGeometry(0.15, 0.012, 8, 48), glow, 0, 0.12, 0, Math.PI / 2);
        break;
      case 'band':
        add(new THREE.TorusGeometry(0.1, 0.011, 8, 40), glow, 0, -0.06, 0.005, Math.PI / 2);
        break;
    }
    acc.position.set(hp.x, tp.y, hp.z);
    acc.updateMatrixWorld(true);
    head.attach(acc);
  }

  private play(name: string, fade = 0.45) {
    const next = this.actions[name] ?? this.actions.groove ?? Object.values(this.actions)[0];
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.current) this.current.crossFadeTo(next, fade, false);
    this.current = next;
  }

  /** a visitor picked them: they look up from the decks and answer (hail.ts) */
  greet(eye: THREE.Vector3, time: number) {
    const first = greetingOf(0.7, 0.6, this.greeted, hash(time * 1.3 + this.seed));
    this.greeted = first;
    this.hail = { from: time, until: time + STAYS, first, calls: true, beat: 0, eye };
  }
  private hail: Hail | null = null;
  private greeted: Greeting | null = null;
  /** where the head is (the camera goes there) */
  headAt(out: THREE.Vector3) {
    return this.head ? this.head.bone.getWorldPosition(out) : this.group.getWorldPosition(out).setY(out.y + 1.6);
  }

  /** the long recordings have come: from now on they move with those (mover.ts) */
  give(takes: Map<string, Take>) {
    const has = withTakes(deckRepertoire(this.id), takes), hips = this.alive?.hips;
    if (!has || !hips || this.mover) return;
    let s = Math.floor(Math.abs(this.seed) * 7919) + 17;
    this.mover = new Mover(has, this.standing, () => ((s = (s * 16807) % 2147483647) / 2147483647));
    this.carried = this.mover.bones.map((n) => this.group.getObjectByName(n)!);
    this.seam = new Seam(this.carried.length);
  }
  private mover: Mover | null = null;
  private seam: Seam | null = null;
  private carried: THREE.Object3D[] = [];
  private standing = HIPS;
  private rode = false;

  update(dt: number, f: AudioFeatures, time: number) {
    const c = this.booth.controls, pts = this.booth.points;
    const beatLen = 60 / Math.max(60, f.bpm || 126);
    const beatT = Math.max(0, f.beatCount + f.beatPhase - (f.playing ? this.life.behind(time, f.bpm || 126) : 0));

    if (f.dropPulse > 0.95 && this.lastDrop <= 0.95) this.dropBeat = f.beatCount;
    this.lastDrop = f.dropPulse;
    // what they are after now is up to them (brain.ts)
    const { mode, moves } = this.brain.think(dt, { t: time, beat: beatT, bpm: f.bpm, playing: f.playing, state: f.state, energy: f.energy, build: f.buildUp, sinceDrop: f.beatCount - this.dropBeat });
    this.mode = mode as Mode;
    this.moves = moves as [DeckMove, DeckMove];
    if (this.hail && time > this.hail.until) this.hail = null;
    const hail = this.hail, since = hail ? time - hail.from : 0;
    if (hail) this.mode = 'greet';
    this.face.glad = hail ? during(since, 0.15, STAYS) : 0;

    // body clip for the mode; dance clips time-stretched to the tempo
    // natural pace: groove most of the time, the bigger bounce only when a drop is on
    const base = f.state === 'drop' && f.energy > 0.8 ? 'bounce' : 'groove';
    const free = this.mode === 'booth' || this.mode === 'heart' || this.mode === 'mic' || this.mode === 'wide' || this.mode === 'pump' || this.mode === 'dance' || this.mode === 'greet';
    if (this.rides.length) this.actions.groove = this.rides[Math.floor(Math.max(0, beatT) / 32) % this.rides.length];
    const clipName = this.mode === 'decks' || free ? base : this.mode;
    this.play(clipName);
    if (this.current && this.mode === 'idle') {
      // idle runs at its own pace (the beat clock stands still while paused)
      this.current.timeScale = 1;
    } else if (this.current) {
      const d = this.current.getClip().duration;
      // loop over a whole number of beats, picking the count closest to the clip's own speed,
      // so moves land on the beat without being sped up or slowed down much
      const nat = +this.current.getClip().name.split('|')[1] || Math.max(1, Math.round(d / beatLen));
      const beats = [nat, nat * 2, Math.max(1, Math.round(nat / 2))].reduce((b, n) => (Math.abs(Math.log(d / (n * beatLen))) < Math.abs(Math.log(d / (b * beatLen))) ? n : b), nat);
      this.current.timeScale = d / (beats * beatLen);
      // lock the loop to the beat grid, not just its speed: loop start sits on a beat, so steps
      // land on the kick even after a pause, a seek, a tempo change or a clip switch
      const want = ((((beatT % beats) + beats) % beats) / beats) * d;
      this.current.time = Math.max(0, want - dt * this.current.timeScale);
    }
    // three.js doesn't rewrite a joint that hasn't moved in the clip: last frame's tilt comes off first
    if (this.head) this.head.bone.quaternion.copy(this.head.posed);
    for (const [b, q] of this.alive?.posed ?? []) b.quaternion.copy(q);
    for (const arm of this.arms) for (const [b, q] of arm.posed) b.quaternion.copy(q);
    const rides = !!this.mover && (this.mode === 'decks' || this.mode === 'idle' || free || this.mode === 'point');
    if (rides) {
      // a step this way and that, never far from the decks
      const mv = this.mover!, hips = this.alive!.hips, act: Act = !f.playing || this.brain.heat < 0.3 ? 'stand' : clipName === 'bounce' && this.brain.heat > 0.6 && this.mode !== 'booth' ? 'loud' : 'groove';
      mv.update(dt, { act, to: { x: 0, z: 0 }, left: Math.hypot(mv.x, mv.z), pace: 0.7, face: 0, strafe: false, exact: true, beat: beatT, bpm: f.playing ? f.bpm || 0 : 0 });
      this.carried.forEach((b, i) => b.quaternion.fromArray(mv.pose, i * 4));
      hips.position.set(mv.hips.x, mv.hips.y, mv.hips.z);
      this.seam!.apply(this.carried, hips, mv.cut || !this.rode, dt, 0.18);
    } else {
      this.mixer.update(dt);
      this.seam?.apply(this.carried, this.alive!.hips, this.rode, dt, 0.18);
    }
    this.rode = rides;
    for (const arm of this.arms) for (const [b, q] of arm.posed) q.copy(b.quaternion);
    if (this.head) this.head.posed.copy(this.head.bone.quaternion);
    for (const [b, q] of this.alive?.posed ?? []) q.copy(b.quaternion);
    // a jump on the beat, and up onto the booth and down again
    const pulse = f.playing ? Math.min(1.2, this.life.pulse(beatT)) : 0, jumpy = f.playing && f.state === 'drop' && (free || this.mode === 'cheer');
    this.perch = THREE.MathUtils.clamp(this.perch + (dt / 0.6) * (this.mode === 'booth' ? 1 : -1), 0, 1);
    const climb = THREE.MathUtils.smoothstep(this.perch, 0, 1);
    this.group.position.y = STAGE.floorY + 1.04 * climb + 0.3 * Math.sin(Math.PI * this.perch) + (jumpy ? (this.way?.hop ?? 0) * Math.abs(Math.sin(Math.PI * f.beatPhase)) : 0);
    this.group.position.z = THREE.MathUtils.lerp(this.homeZ, STAGE.boothZ + 0.1, climb);
    if (this.mover) {
      const k = this.rode ? 1 - climb : 0;
      this.group.position.x = THREE.MathUtils.clamp(this.mover.x, -0.3, 0.3) * k;
      this.group.position.z += THREE.MathUtils.clamp(this.mover.z, -0.18, 0.06) * k;
      this.group.rotation.y = this.mover.yaw * k;
    }
    this.group.updateMatrixWorld(true);
    if (this.alive) {
      // down at the decks, and up again to the crowd
      const busy = this.mode === 'decks';
      const at = hail ? towards(hail.eye, this.headAt(_v1), this.group.rotation.y) : undefined;
      this.life.step(dt, time, { at, energy: f.playing ? 0.6 + 0.4 * f.energy : 0.15, stands: false, hands: this.handsAt, next: 9, sings: false, free: free && !hail ? 0.6 : 1, work: busy ? { yaw: 0.3 * wander(time * 0.5, 2), pitch: 0.55, much: f.state === 'drop' ? 0.35 : 0.6 } : undefined });
      this.life.wear(this.alive, _v1.set(1, 0, 0), _v2.set(0, 0, 1), this.alive.face, 0, this.mode === 'cheer' || this.mode === 'wave' || this.mode === 'clap' ? 0.2 : 0.7);
      this.group.updateMatrixWorld(true);
    }
    // they sing along with the words, chin up on the loud lines
    const song = f.playing && f.song?.timed ? f.song : undefined, out = song?.belt ?? 0, up = song?.up ?? 0;
    this.belt += (out - this.belt) * (1 - Math.exp(-dt * (out > this.belt ? 5 : 3)));
    this.up += (up - this.up) * (1 - Math.exp(-dt * (up > this.up ? 7 : 4)));
    this.face.update(!!song && song.voice >= 0, song, time, dt, this.belt);
    // head back up on the booth, going with the beat at the decks
    const tip = -0.3 * this.up - 0.35 * climb + (f.playing && f.state !== 'calm' ? (this.way?.nod ?? 0) * (2 * pulse - 0.6) * (1 - climb) : 0) + (hail ? nods(since) : 0);
    if (this.head && Math.abs(tip) > 0.003) {
      const { bone } = this.head, parent = bone.parent!.getWorldQuaternion(_q1), world = _q2.copy(parent).multiply(bone.quaternion);
      world.premultiply(_q3.setFromAxisAngle(_v1.set(1, 0, 0), tip));
      bone.quaternion.copy(parent.invert().multiply(world));
      bone.updateMatrixWorld(true);
    }

    // ---- IK: hands onto the gear while working the decks --------------------------------
    for (let i = 0; i < this.arms.length; i++) {
      const arm = this.arms[i];
      const ch = arm.side < 0 ? 0 : 1; // DJ's right hand → left deck (-x)
      const move = this.moves[i] ?? 'jog';
      const wantIK = free || this.mode === 'decks' ? 1 : 0;
      arm.weight += THREE.MathUtils.clamp(wantIK - arm.weight, -dt / 0.6, dt / 0.6);
      const t = arm.target;
      if (hail) this.answer(hail, since, arm, beatT, t, pts.jog[ch]);
      else if (free) this.gesture(arm, i, beatT, pulse, t);
      else switch (move) {
        case 'pads': {
          // finger drumming: both hands over the pads, in turn, on the sixteenths
          t.copy(pts.filter[ch]);
          const hit = Math.floor(beatT * 4) % 4;
          t.x += arm.side * 0.02 + 0.03 * (hash(Math.floor(beatT * 2) + i * 7) - 0.5);
          t.z += 0.04 * (hash(Math.floor(beatT * 4) + i * 3) - 0.5);
          t.y += 0.05 * Math.abs(Math.sin(beatT * Math.PI * 2 + (i ? Math.PI / 2 : 0))) * (hit === 3 ? 0.4 : 1);
          break;
        }
        case 'jog': {
          t.copy(pts.jog[ch]);
          const a = time * 1.1 + i;
          t.x += Math.cos(a) * 0.04;
          t.z += Math.sin(a) * 0.04;
          c.jogNudge[ch] += dt * 0.6 * arm.weight;
          break;
        }
        case 'scratch': {
          t.copy(pts.jog[ch]);
          const sc = Math.sin(beatT * Math.PI * 2) * 0.05;
          t.x += sc;
          c.jogNudge[ch] += (sc - this.prevScratch[i]) * 18 * arm.weight;
          this.prevScratch[i] = sc;
          break;
        }
        case 'filter': {
          t.copy(pts.filter[ch]);
          const target = f.state === 'build' ? -1 + 2 * f.buildUp : Math.sin(time * 0.7 + i) * 0.4;
          c.filter[ch] += (target - c.filter[ch]) * (1 - Math.exp(-dt * 3));
          break;
        }
        case 'eqLow': {
          t.copy(pts.eqLow[ch]);
          const target = f.state === 'build' ? -0.9 : Math.sin(beatT * 0.25 + i) * 0.5;
          c.eqLow[ch] += (target - c.eqLow[ch]) * (1 - Math.exp(-dt * 2.5));
          break;
        }
        case 'fader': {
          const v = 0.55 + 0.4 * Math.sin(beatT * Math.PI * 0.25 + i * 2);
          c.fader[ch] += (v - c.fader[ch]) * (1 - Math.exp(-dt * 4));
          t.copy(pts.fader[ch]);
          t.z += (c.fader[ch] - 0.5) * 0.08;
          break;
        }
        case 'xfader': {
          c.xfader = Math.sin(beatT * Math.PI * 0.5) * 0.9;
          t.copy(pts.xfader);
          t.x += c.xfader * 0.04;
          break;
        }
        default: {
          // hand up, pumping on the beat (IK off, animation shows; we lift it ourselves)
          const s = arm.upper.getWorldPosition(new THREE.Vector3());
          t.set(s.x + arm.side * 0.15, s.y + 0.5 + 0.07 * (0.5 + 0.5 * Math.cos(f.beatPhase * Math.PI * 2)), s.z + 0.15);
        }
      }
      const w = arm.w = THREE.MathUtils.smoothstep(arm.weight, 0, 1);
      if (w < 0.01) {
        arm.turned = null;
        arm.lag.setScalar(0);
        arm.lagging.setScalar(0);
        continue;
      }
      const fresh = !arm.turned;
      this.planHand(arm, i, hail ? (this.says === arm ? 'greet' : 'jog') : free ? this.mode : move, beatT, time, dt, t);
      // From one control to the next a hand gets up to speed and slows down again, lifted a little on its way.
      if (!fresh && arm.aim.distanceTo(t) > 0.04) arm.lag.add(arm.aim).sub(t);
      arm.aim.copy(t);
      const k = 13, on = Math.exp(-k * dt), v = _v1.copy(arm.lagging).addScaledVector(arm.lag, k);
      arm.lag.addScaledVector(v, dt).multiplyScalar(on);
      arm.lagging.addScaledVector(v, -k * dt).multiplyScalar(on);
      t.add(arm.lag);
      t.y += 0.03 * arm.lagging.length();
      // two-bone IK in world space
      const S = arm.upper.getWorldPosition(new THREE.Vector3());
      const dir = t.clone().sub(S);
      let d = dir.length();
      const maxD = arm.a + arm.b - 0.002;
      if (d > maxD) {
        dir.setLength(maxD);
        d = maxD;
      }
      dir.normalize();
      const cosA = THREE.MathUtils.clamp((arm.a * arm.a + d * d - arm.b * arm.b) / (2 * arm.a * d), -1, 1);
      const sinA = Math.sqrt(1 - cosA * cosA);
      const pole = new THREE.Vector3(arm.side * 0.9, this.mode === 'heart' ? 0.1 : -0.7, -0.6);
      const p = pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const elbow = S.clone().addScaledVector(dir, arm.a * cosA).addScaledVector(p, arm.a * sinA);
      const wrist = S.clone().addScaledVector(dir, d);
      aimBone(arm.upper, arm.fore, elbow, w);
      aimBone(arm.fore, arm.hand, wrist, w);
      this.shapeHand(arm, time, dt);
    }
    for (const arm of this.arms) {
      // (with the clip's own arms up, open hands)
      if (arm.w < 0.01) setFingers(arm, this.mode === 'cheer' || this.mode === 'wave' || this.mode === 'clap' ? 'flat' : 'relax', dt, time);
      bendElbow(arm, arm.elbow, this.group.getWorldQuaternion(_q3), dt);
      twistForearm(arm.forearm, arm.hand, dt);
      arm.comes.lerp(_v1.setFromMatrixPosition(arm.hand.matrixWorld).sub(_v2.setFromMatrixPosition(arm.fore.matrixWorld)).normalize(), 1 - Math.exp(-12 * dt)).normalize();
    }
    this.holdMic();
    // where the hands got to: the chest goes with them
    this.arms.forEach((arm, i) => {
      const h = (this.handsAt[i] ??= { side: arm.side, w: 0, fwd: 0, up: 0, out: 0, vy: 0, y: 0 }), s = arm.upper.getWorldPosition(_v1), w = arm.hand.getWorldPosition(_v2), len = arm.a + arm.b;
      h.w = arm.weight;
      h.fwd = (w.z - s.z) / len;
      h.up = (w.y - s.y) / len;
      h.out = ((w.x - s.x) * arm.side) / len;
      if (dt > 0) h.vy += (THREE.MathUtils.clamp((w.y - h.y) / dt, -4, 4) - h.vy) * (1 - Math.exp(-20 * dt));
      h.y = w.y;
    });
  }

  /** what the hand is like there: flat on a platter, a knob between finger and thumb, open to the crowd. `t`: what the fingers are to touch; it becomes the place of the wrist */
  private planHand(arm: Arm, i: number, doing: string, beatT: number, time: number, dt: number, t: THREE.Vector3) {
    const s = arm.side, F = _v3.set(-0.12 * s, -0.3, 0.95), P = _v4.set(0, -0.95, -0.3), on = arm.on;
    on.pose = 'relax';
    on.vary = undefined;
    let touch: THREE.Vector3 | null = null;
    // at the gear the hand goes on the way the forearm comes in, a little down from it
    const { comes } = arm, level = Math.max(0.2, Math.hypot(comes.x, comes.z)), rise = Math.atan2(comes.y, level);
    const onwards = (down: number, turn: number) => {
      const p = THREE.MathUtils.clamp(rise - down, -0.75, -0.12), y = Math.atan2(comes.x, Math.max(0.15, comes.z)) + turn;
      F.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
    };
    switch (doing) {
      case 'jog': case 'scratch':
        onwards(0.05, 0);
        on.pose = 'flat';
        touch = arm.touch.flat;
        break;
      case 'filter': case 'eqLow': case 'xfader': case 'fader':
        // (the wrist turns the knob)
        onwards(0.22, doing === 'fader' ? 0 : 0.1 * Math.sin(time * 1.4 + i * 2));
        P.set(-0.25 * s, -0.85, -0.45);
        on.pose = 'pinch';
        touch = arm.touch.pinch;
        break;
      case 'pads': {
        const n = Math.floor(beatT * 4) + i;
        onwards(0.15, 0);
        on.vary = (x) => (x === n % 3 ? 0 : 0.6);
        touch = arm.touch.flat;
        break;
      }
      case 'greet': {
        const h = this.hail!, since = time - h.from, flat = h.first === 'wave' && since < FIRST;
        const S = arm.upper.getWorldPosition(_v1), up = t.y > S.y + 0.2, chest = !up && t.distanceTo(S) < 0.32;
        if (up) {
          F.set((flat ? 0.3 * Math.sin(since * 8.5) : 0.08) * s, 1, 0.12);
          P.set(0, -0.12, 1);
          on.pose = flat ? 'flat' : 'fist';
        } else if (chest) {
          F.set(-s, 0.25, 0.1);
          P.set(0.1 * s, 0, -1);
          on.pose = 'flat';
        } else {
          // the finger on them
          F.copy(h.eye).sub(S).normalize();
          P.set(-0.45 * s, -0.9, 0);
          P.addScaledVector(F, -P.dot(F)).normalize();
          on.pose = 'point';
        }
        break;
      }
      case 'heart':
        F.set(-0.75 * s, -0.55, 0);
        P.set(0, -0.4, 1);
        break;
      case 'mic':
        if (s < 0) {
          // the fist round the mic, its thumb towards the mouth
          const A = this.head!.bone.getWorldPosition(_v1).add(_v2.set(0, 0.03, 0.13)).sub(t).normalize();
          F.copy(t).sub(_v2.setFromMatrixPosition(arm.fore.matrixWorld)).normalize();
          P.crossVectors(F, A).multiplyScalar(s);
          F.crossVectors(A, P).multiplyScalar(s);
          on.pose = 'fist';
          break;
        }
      // falls through
      default:
        if (t.y > arm.upper.getWorldPosition(_v1).y + 0.12) {
          // up in the air, palm to the crowd; now and then a finger to the sky, or a fist
          const pick = hash(Math.floor(beatT / 16) * 1.9 + i + this.life.seed), wide = doing === 'wide' || doing === 'booth';
          F.set((wide ? 0.5 : 0.08) * s, 1, 0.15);
          P.set(0, -0.15, 1);
          on.pose = wide || doing === 'dance' || pick < 0.5 ? 'flat' : pick < 0.75 ? 'point' : 'fist';
        }
    }
    turnHand(arm, F, P);
    const is = arm.hand.getWorldQuaternion(new THREE.Quaternion());
    if (arm.turned) arm.turned.rotateTowards(is, Math.min(TURNS * dt, arm.turned.angleTo(is) * (1 - Math.exp(-20 * dt))));
    else arm.turned = is;
    // the fingertips reach it, not the wrist
    on.reach.lerp(touch ? _v1.copy(touch).multiply(arm.hand.getWorldScale(_v2)) : _v1.set(0, 0, 0), arm.w < 0.05 ? 1 : 1 - Math.exp(-14 * dt));
    t.sub(_v1.copy(on.reach).applyQuaternion(arm.turned));
  }

  /** ... and the hand like that at the end of the arm */
  private shapeHand(arm: Arm, time: number, dt: number) {
    // as far as the arm is there
    const clip = arm.hand.parent!.getWorldQuaternion(_q1).multiply(arm.posed[2][1]).slerp(arm.turned!, THREE.MathUtils.smoothstep(arm.w, 0.1, 0.9));
    arm.hand.quaternion.copy(arm.hand.parent!.getWorldQuaternion(_q2).invert().multiply(clip));
    easeElbow(arm, arm, _v1.set(1, 0, 0), dt);
    limitWrist(arm);
    arm.hand.updateWorldMatrix(true, true);
    setFingers(arm, arm.on.pose, dt, time, arm.on.vary, 'flat');
  }

  /** the hand on the visitor's side says hello, the other one stays on the platter; then both up, for everybody */
  private says: Arm | null = null;
  private answer(h: Hail, since: number, arm: Arm, beatT: number, t: THREE.Vector3, platter: THREE.Vector3) {
    if (since < 0 || !this.says) this.says = this.arms.find((a) => a.side === (h.eye.x >= this.group.position.x ? 1 : -1)) ?? arm;
    if (arm !== this.says || since < 0) return t.copy(platter);
    const s = arm.upper.getWorldPosition(t), to = _v2.copy(h.eye).sub(s).normalize(), out = arm.side;
    if (since < FIRST) {
      if (h.first === 'wave') return t.set(s.x + out * (0.2 + 0.12 * Math.sin(since * 8.5)), s.y + 0.4, s.z + 0.18);
      if (h.first === 'heart' && since < 0.95) return t.set(s.x - out * 0.13, s.y - 0.12, s.z + 0.2);
      if (h.first !== 'up') return t.copy(s).addScaledVector(to, 0.5);
    }
    // everybody: up, on every beat
    return t.set(s.x + out * 0.12, s.y + 0.36 + 0.12 * (0.5 + 0.5 * Math.cos(beatT * Math.PI * 2)), s.z + 0.16);
  }

  /** where a hand goes away from the decks */
  private gesture(arm: Arm, i: number, beatT: number, pulse: number, t: THREE.Vector3) {
    const s = arm.upper.getWorldPosition(t), left = arm.side > 0;
    const at = (x: number, y: number, z: number) => t.set(s.x + arm.side * x, s.y + y, s.z + z);
    switch (this.mode) {
      case 'booth':
        at(0.5, 0.14 + 0.03 * pulse, 0.12);
        break;
      case 'wide':
        at(0.42, 0.34 + 0.03 * Math.sin(beatT * Math.PI * 0.5), 0.14);
        break;
      case 'heart':
        // the wrists meet over the head, the fingers bent down to the middle
        at(-0.11, 0.42 + 0.02 * pulse, 0.12);
        break;
      case 'mic': {
        const h = this.head?.bone.getWorldPosition(_v1);
        if (left) at(0.22, 0.4 + 0.08 * pulse, 0.2);
        else if (h) t.set(h.x - 0.07, h.y - 0.07, h.z + 0.2);
        break;
      }
      case 'dance':
        // both arms loosely up, going from side to side with the hips
        at(0.1 + arm.side * 0.1 * Math.sin(beatT * Math.PI * 0.5), 0.36 + 0.06 * Math.sin(beatT * Math.PI + i * 2), 0.12);
        break;
      default: // a fist up on every beat, the other hand on the booth
        if (left === (Math.floor(beatT / 16) % 2 === 0)) at(0.1, 0.34 + 0.16 * (0.5 + 0.5 * Math.cos(beatT * Math.PI * 2)), 0.16);
        else at(0.12, -0.36, 0.3);
    }
  }

  /** the microphone sits in the right hand, at the mouth */
  private holdMic() {
    if (!this.mic) return;
    const arm = this.arms.find((a) => a.side < 0);
    this.mic.visible = this.mode === 'mic' && !!arm && arm.weight > 0.5;
    if (!this.mic.visible || !arm || !this.head) return;
    const hand = arm.hand.getWorldPosition(_v1), mouth = this.head.bone.getWorldPosition(_v2).add(_v3.set(0, 0.03, 0.13));
    const dir = _v4.subVectors(mouth, hand).normalize();
    this.mic.quaternion.setFromUnitVectors(_v3.set(0, 1, 0), dir);
    this.group.worldToLocal(this.mic.position.copy(mouth).addScaledVector(dir, -0.12));
  }

  dispose() {
    this.mixer.stopAllAction();
    this.group.traverse((o) => (o as THREE.SkinnedMesh).skeleton?.dispose());
    this.disposables.forEach((d) => d.dispose());
  }
}

/**
 * A face up close: light goes a little way into skin and comes out redder, so shadows on it have soft,
 * warm edges; it's shinier on the nose and forehead than the cheeks and has pores; and the eyes, which
 * share its picture, are wet. `eyes` are the two eye bones' numbers: what they move is an eye. The skin folds where a
 * face does when it moves: `userData.lines` is how much (frowning, brows raised, cheeks folding, eyes narrowed), set by Face.
 */
export function skinMaterial(m: THREE.MeshStandardMaterial, eyes: [number, number]) {
  m.roughness = 0.5;
  m.userData.lines = { value: new THREE.Vector4() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLines = m.userData.lines;
    sh.uniforms.uEyes = { value: new THREE.Vector2(...eyes) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uEyes; varying float vEye;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        vEye = 0.0;
        #ifdef USE_SKINNING
          vec4 isEye = step(abs(skinIndex - uEyes.x), vec4(0.5)) + step(abs(skinIndex - uEyes.y), vec4(0.5));
          vEye = dot(isEye, skinWeight);
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vEye;
        uniform vec4 uLines;
        float crease(float d, float w){ return exp(-(d*d)/(w*w)); }
        float within(float x, float a, float b, float s){ return smoothstep(a-s, a+s, x) * (1.0 - smoothstep(b-s, b+s, x)); }
        // every head has its picture laid out the same way: nose down the middle, x the way out from it
        float folds(vec2 uv){
          float x = abs(uv.x - 0.5), y = uv.y, side = uv.x < 0.5 ? 0.0 : 1.0;
          float frown = 0.8 * crease(x - 0.012 + 0.09*(y-0.245) - 0.0015*side, 0.0036) * within(y, 0.232, 0.258, 0.013)
                      + 0.7 * crease(y - 0.268 + 0.4*x, 0.0028) * (1.0 - smoothstep(0.008, 0.02, x));
          float bow = y + 1.2*x*x + 0.0025*sin(uv.x*70.0);
          float brow = (crease(bow - 0.158, 0.0032) * 0.7 + crease(bow - 0.180, 0.0035) + crease(bow - 0.203, 0.003) * 0.6) * (1.0 - smoothstep(0.05, 0.09, x));
          float t = clamp((y - 0.338) / 0.075, 0.0, 1.0);
          float cheek = crease(x - mix(0.041, 0.069, sqrt(t)), 0.0045) * within(y, 0.344, 0.412, 0.014);
          float feet = (crease(y - 0.283 - (x-0.1)*0.1, 0.0022) + crease(y - 0.274 + (x-0.1)*0.45, 0.0022) + crease(y - 0.293 - (x-0.1)*0.6, 0.0022)) * within(x, 0.102, 0.122, 0.006)
                     + 0.8 * crease(y - 0.304 - 3.0*(x-0.07)*(0.07-x), 0.003) * within(x, 0.045, 0.092, 0.012);
          return dot(vec4(frown, brow, cheek, feet), uLines);
        }
        float skinHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float skinNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(skinHash(i), skinHash(i+vec2(1,0)), f.x), mix(skinHash(i+vec2(0,1)), skinHash(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float eye = smoothstep(0.75, 0.95, vEye);
        #ifdef USE_MAP
          // pores: only where they are wider than a pixel
          float seen = 1.0 - smoothstep(0.25, 0.9, fwidth(vMapUv.x) * 900.0);
          float pore = seen > 0.0 ? skinNoise(vMapUv * 900.0) * 0.6 + skinNoise(vMapUv * 430.0) * 0.4 : 0.5;
          roughnessFactor += (pore - 0.5) * 0.3 * seen;
          diffuseColor.rgb *= 1.0 + (pore - 0.5) * 0.1 * seen * (1.0 - eye);
          // inside the mouth it is dark, and the teeth are whiter than their picture
          float mouth = step(vMapUv.x, 0.205) * step(0.597, vMapUv.y) * (1.0 - step(0.5, eye));
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)), tooth = mouth * smoothstep(0.1, 0.24, lum);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * vec3(0.5, 0.36, 0.36), vec3(0.93, 0.88, 0.8) * min(1.0, lum * 2.3), tooth), mouth);
          roughnessFactor = mix(roughnessFactor, mix(0.9, 0.35, tooth), mouth);
          // brows a little darker, so what they do can be read from the crowd
          float bx = abs(vMapUv.x - 0.5), hair = within(bx, 0.022, 0.112, 0.008) * within(vMapUv.y, 0.236, 0.262, 0.008);
          float dark = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
          diffuseColor.rgb *= mix(1.0, mix(0.42, 1.0, smoothstep(0.16, 0.42, dark)), hair);
          // cropped hair is part of the picture: it doesn't shine like skin
          float crop = (1.0 - smoothstep(0.1, 0.24, dark)) * (1.0 - mouth) * (1.0 - eye) * max(smoothstep(0.13, 0.17, bx), 1.0 - smoothstep(0.13, 0.17, vMapUv.y));
          roughnessFactor = mix(roughnessFactor, 0.95, crop);
          float fold = folds(vMapUv) * (1.0 - mouth) * (1.0 - eye);
          diffuseColor.rgb *= 1.0 - clamp(fold, 0.0, 1.0) * vec3(0.42, 0.55, 0.58);
        #endif
        roughnessFactor = mix(roughnessFactor, 0.06, eye);`)
      .replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
        `vec3 into = vec3(0.2, 0.075, 0.045) * (1.0 - smoothstep(0.75, 0.95, vEye));
        vec3 soft = clamp((dot(geometryNormal, directLight.direction) + into) / (1.0 + into), 0.0, 1.0);
        reflectedLight.directDiffuse += soft * soft * (3.0 - 2.0 * soft) * directLight.color * diffuseBRDF * (1.0 - F) * 0.92;`));
  };
  m.customProgramCacheKey = () => 'skin';
  return m;
}

/**
 * Lift the exported materials toward a filmed look: soft-sheen skin instead of matte plastic,
 * glossy eyes, anti-aliased hair cards and sharper textures.
 */
export function hdMaterial(src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const n = src.name.toLowerCase();
  const sharpen = (m: THREE.MeshStandardMaterial) => {
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) { t.anisotropy = RealPerformer.anisotropy; t.needsUpdate = true; }
  };
  if (n === 'skin' || n.startsWith('skin')) {
    const p = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(p, src);
    p.name = src.name;
    p.roughness = n === 'skin' ? 0.52 : 0.6;
    p.sheen = 0.35;
    p.sheenRoughness = 0.55;
    p.sheenColor = new THREE.Color('#ffb59a');
    p.specularIntensity = 0.45;
    p.envMapIntensity = 0.7;
    src.dispose();
    sharpen(p);
    return p;
  }
  if (n.includes('eye') && !n.includes('brow') && !n.includes('lash')) {
    const p = new THREE.MeshPhysicalMaterial();
    THREE.MeshStandardMaterial.prototype.copy.call(p, src);
    p.name = src.name;
    p.roughness = 0.08;
    p.clearcoat = 1;
    p.clearcoatRoughness = 0.04;
    src.dispose();
    sharpen(p);
    return p;
  }
  if (n.includes('hair') || n.includes('brow') || n.includes('lash')) {
    src.alphaTest = 0.4;
    src.transparent = false;
    src.side = THREE.DoubleSide;
    src.alphaToCoverage = true;
    src.roughness = 0.55;
  }
  sharpen(src);
  return src;
}
