/**
 * The realistic DJ: a rigged human (CC0, ara3d) driven by motion-captured clips, with
 * two-bone IK layered on the arm bones so the hands really land on the jog wheels, knobs
 * and faders. What the DJ does follows the music analysis:
 *   groove     → dancing on the decks: jog, scratch, EQ, faders, crossfader
 *   build-up   → filter sweep, then claps above the head
 *   drop       → cheering with both hands up, then back to the decks with one hand up
 *   breakdown  → pointing and waving to the crowd
 * Clips are time-stretched so their loops land on the detected beat.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AudioFeatures } from '../audio/Analyzer';
import type { PerformerConfig } from '../config/performers';
import type { Booth } from './Booth';
import { STAGE } from './Stage';

type Mode = 'decks' | 'cheer' | 'clap' | 'point' | 'wave' | 'idle';
type DeckMove = 'jog' | 'scratch' | 'filter' | 'eqLow' | 'fader' | 'xfader' | 'up';

const CLIP_NAMES: Record<string, string> = {
  idle: 'Idle', groove: 'Dance (groove)', bounce: 'Dance (party bounce)', cheer: 'Cheer', clap: 'Clap', point: 'Point', wave: 'Wave',
};

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

interface Arm {
  upper: THREE.Bone;
  fore: THREE.Bone;
  hand: THREE.Bone;
  a: number;
  b: number;
  side: number; // world x side: -1 = DJ's right (DJ faces +z)
  target: THREE.Vector3;
  weight: number;
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();

/** rotate `bone` (in world space) so that the direction from it to `child` points at `goal` */
function aimBone(bone: THREE.Object3D, child: THREE.Object3D, goal: THREE.Vector3, weight: number) {
  const p = bone.getWorldPosition(_v1);
  const c = child.getWorldPosition(_v2);
  const from = _v3.subVectors(c, p).normalize();
  const to = _v4.subVectors(goal, p).normalize();
  const delta = _q1.setFromUnitVectors(from, to);
  const world = bone.getWorldQuaternion(_q2);
  const target = delta.multiply(world); // new world rotation
  const parentWorld = bone.parent!.getWorldQuaternion(_q3);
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
  private block = -1;
  private dropBeat = -100;
  private lastDrop = 0;
  private readonly arms: Arm[] = [];
  private readonly prevScratch = [0, 0];
  private readonly disposables: { dispose(): void }[] = [];

  constructor(gltf: GLTF, private readonly cfg: PerformerConfig, private readonly booth: Booth) {
    const model = gltf.scene;
    this.group.add(model);
    this.group.position.set(0, STAGE.floorY, STAGE.djZ);
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.frustumCulled = false;
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.envMapIntensity = 0.8;
        this.disposables.push(m.geometry, mat);
        if (mat.map) this.disposables.push(mat.map);
      }
    });
    this.mixer = new THREE.AnimationMixer(model);
    for (const [k, n] of Object.entries(CLIP_NAMES)) {
      const clip = gltf.animations.find((a) => a.name === n);
      if (clip) {
        const a = this.mixer.clipAction(clip);
        a.setLoop(THREE.LoopRepeat, Infinity);
        this.actions[k] = a;
      }
    }
    const bone = (n: string) => model.getObjectByName(n) as THREE.Bone;
    model.updateMatrixWorld(true);
    for (const [side, pre] of [[-1, 'Right'], [1, 'Left']] as const) {
      const upper = bone(`${pre}Arm`), fore = bone(`${pre}ForeArm`), hand = bone(`${pre}Hand`);
      if (!upper || !fore || !hand) continue;
      const a = upper.getWorldPosition(new THREE.Vector3()).distanceTo(fore.getWorldPosition(new THREE.Vector3()));
      const b = fore.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()));
      this.arms.push({ upper, fore, hand, a, b, side, target: new THREE.Vector3(), weight: 0 });
    }
    this.play('bounce', 0);
  }

  private play(name: string, fade = 0.45) {
    const next = this.actions[name] ?? this.actions.groove ?? Object.values(this.actions)[0];
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.current) this.current.crossFadeTo(next, fade, false);
    this.current = next;
  }

  private chooseMoves(f: AudioFeatures, block: number) {
    const r = hash(block + 0.37), r2 = hash(block * 3.1 + 1.7);
    if (f.state === 'build') {
      this.mode = f.buildUp > 0.75 ? 'clap' : 'decks';
      this.moves = f.buildUp > 0.45 ? ['filter', 'up'] : ['filter', 'eqLow'];
    } else if (f.state === 'drop') {
      const since = f.beatCount - this.dropBeat;
      if (since < 8 || r < this.cfg.gestures.hype * 0.4) this.mode = 'cheer';
      else {
        this.mode = 'decks';
        this.moves = r2 < 0.5 ? ['jog', 'up'] : ['up', 'fader'];
      }
    } else if (f.state === 'breakdown') {
      this.mode = r < 0.4 ? 'point' : r < 0.7 ? 'wave' : 'decks';
      this.moves = ['fader', 'filter'];
    } else if (f.state === 'silent') {
      this.mode = 'idle';
    } else {
      this.mode = 'decks';
      const opts: [DeckMove, DeckMove][] = [['jog', 'eqLow'], ['scratch', 'fader'], ['fader', 'scratch'], ['xfader', 'jog'], ['eqLow', 'filter'], ['jog', 'up']];
      this.moves = opts[Math.floor(r * opts.length)];
      if (r2 < this.cfg.gestures.scratch * 0.35) this.moves = block % 2 ? ['scratch', 'eqLow'] : ['jog', 'scratch'];
    }
  }

  update(dt: number, f: AudioFeatures, time: number) {
    const c = this.booth.controls, pts = this.booth.points;
    const beatLen = 60 / Math.max(80, f.bpm || 126);
    const beatT = f.beatCount + f.beatPhase;

    if (f.dropPulse > 0.95 && this.lastDrop <= 0.95) this.dropBeat = f.beatCount;
    this.lastDrop = f.dropPulse;
    const block = Math.floor(f.beatCount / 4);
    if (block !== this.block || (f.beatCount === this.dropBeat && this.mode !== 'cheer')) {
      this.block = block;
      this.chooseMoves(f, block);
    }

    // body clip for the mode; dance clips time-stretched to the tempo
    const base = f.energy > 0.55 ? 'bounce' : 'groove';
    const clipName = this.mode === 'decks' ? base : this.mode;
    this.play(clipName);
    if (this.current) {
      const d = this.current.getClip().duration;
      const beats = Math.max(1, Math.round(d / beatLen));
      this.current.timeScale = d / (beats * beatLen);
    }
    this.mixer.update(dt);
    this.group.updateMatrixWorld(true);

    // ---- IK: hands onto the gear while working the decks --------------------------------
    for (let i = 0; i < this.arms.length; i++) {
      const arm = this.arms[i];
      const ch = arm.side < 0 ? 0 : 1; // DJ's right hand → left deck (-x)
      const move = this.moves[i] ?? 'jog';
      const wantIK = this.mode === 'decks' && move !== 'up' ? 1 : 0;
      arm.weight += (wantIK - arm.weight) * (1 - Math.exp(-dt * 6));
      const t = arm.target;
      switch (move) {
        case 'jog': {
          t.copy(pts.jog[ch]);
          const a = time * 2.2 + i;
          t.x += Math.cos(a) * 0.04;
          t.z += Math.sin(a) * 0.04;
          c.jogNudge[ch] += dt * 0.6 * arm.weight;
          break;
        }
        case 'scratch': {
          t.copy(pts.jog[ch]);
          const sc = Math.sin(beatT * Math.PI * 4) * 0.05;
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
      t.y += 0.05; // wrist sits above the control
      const w = move === 'up' && this.mode === 'decks' ? 1 : arm.weight;
      if (w < 0.01) continue;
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
      const pole = new THREE.Vector3(arm.side * 0.9, -0.7, -0.6);
      const p = pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      const elbow = S.clone().addScaledVector(dir, arm.a * cosA).addScaledVector(p, arm.a * sinA);
      const wrist = S.clone().addScaledVector(dir, d);
      aimBone(arm.upper, arm.fore, elbow, w);
      aimBone(arm.fore, arm.hand, wrist, w);
    }
  }

  dispose() {
    this.mixer.stopAllAction();
    this.disposables.forEach((d) => d.dispose());
  }
}
