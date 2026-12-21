/**
 * The DJ performer: an original stylised character built in code, animated procedurally.
 *
 * Arms and legs use two-bone inverse kinematics, so hands genuinely land on the jog wheels,
 * knobs and faders of the booth, and feet stay planted while the body bounces. What the DJ
 * does is chosen from the music analysis: deck work in the groove, filter sweeps in a build,
 * both hands up when a drop lands, pointing to the crowd in a breakdown.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { AudioFeatures } from '../audio/Analyzer';
import type { PerformerConfig } from '../config/performers';
import type { Booth } from './Booth';
import { STAGE } from './Stage';

type HandAction = 'jog' | 'scratch' | 'filter' | 'eqLow' | 'fader' | 'xfader' | 'up' | 'point' | 'clap' | 'rest';

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Two-bone IK: returns the joint position (elbow / knee). */
function solveIK(root: THREE.Vector3, target: THREE.Vector3, a: number, b: number, pole: THREE.Vector3, out: THREE.Vector3) {
  const dir = tmpA.copy(target).sub(root);
  let d = dir.length();
  const maxD = a + b - 1e-3;
  if (d > maxD) {
    dir.multiplyScalar(maxD / d);
    target.copy(root).add(dir);
    d = maxD;
  }
  d = Math.max(d, Math.abs(a - b) + 1e-3);
  dir.normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const p = tmpB.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  return out.copy(root).addScaledVector(dir, a * cosA).addScaledVector(p, a * sinA);
}

/** A capsule limb segment that is re-placed between two points every frame. */
class Segment {
  readonly mesh: THREE.Mesh;
  constructor(radius: number, readonly length: number, mat: THREE.Material, radiusEnd = radius) {
    const geo = radiusEnd === radius ? new THREE.CapsuleGeometry(radius, length, 6, 14) : new THREE.CylinderGeometry(radiusEnd, radius, length, 14, 1);
    this.mesh = new THREE.Mesh(geo, mat);
  }
  place(a: THREE.Vector3, b: THREE.Vector3) {
    this.mesh.position.copy(a).add(b).multiplyScalar(0.5);
    tmpQ.setFromUnitVectors(UP, tmpA.copy(b).sub(a).normalize());
    this.mesh.quaternion.copy(tmpQ);
  }
}

export class Performer {
  readonly group = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly upper: Segment[] = [];
  private readonly fore: Segment[] = [];
  private readonly hands: THREE.Mesh[] = [];
  private readonly thigh: Segment[] = [];
  private readonly shin: Segment[] = [];
  private readonly feet: THREE.Mesh[] = [];
  private readonly handPos = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly prevHandX = [0, 0];
  private actions: [HandAction, HandAction] = ['jog', 'eqLow'];
  private block = -1;
  private lean = 0.28;
  private nod = 0;
  private yaw = 0;
  private pointSweep = 0;
  private dropStartBeat = -100;
  private lastDrop = 0;
  private readonly visorMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly UA = 0.3;
  private readonly FA = 0.27;
  private readonly THIGH = 0.45;
  private readonly SHIN = 0.45;

  constructor(private readonly cfg: PerformerConfig, private readonly booth: Booth) {
    const w = cfg.wardrobe;
    const skin = new THREE.MeshStandardMaterial({ color: w.skin, roughness: 0.55, metalness: 0 });
    const jacket = new THREE.MeshStandardMaterial({ color: w.jacket, roughness: 0.45, metalness: 0.25 });
    const pants = new THREE.MeshStandardMaterial({ color: w.pants, roughness: 0.7 });
    const shoes = new THREE.MeshStandardMaterial({ color: w.shoes, roughness: 0.5 });
    const hair = new THREE.MeshStandardMaterial({ color: w.hair, roughness: 0.6, metalness: 0.1 });
    const dark = new THREE.MeshStandardMaterial({ color: '#08080a', roughness: 0.4, metalness: 0.5 });
    this.trimMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: w.jacketTrim, emissiveIntensity: 2.2 });
    this.visorMat = new THREE.MeshStandardMaterial({ color: '#000', emissive: w.visor, emissiveIntensity: 2.5, metalness: 0.9, roughness: 0.1 });
    this.disposables.push(skin, jacket, pants, shoes, hair, dark, this.trimMat, this.visorMat);

    const g = this.group;
    g.position.set(0, STAGE.floorY, STAGE.djZ);

    // hips / pelvis
    this.hips.position.set(0, 0.95, 0);
    const pelvis = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.2, 0.22, 3, 0.07), pants);
    pelvis.position.y = 0.02;
    this.hips.add(pelvis);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.014, 6, 32), dark);
    belt.rotation.x = Math.PI / 2;
    belt.scale.z = 0.7;
    belt.position.y = 0.1;
    belt.scale.set(1.08, 0.72, 1);
    this.hips.add(belt);
    g.add(this.hips);

    // torso: lathe profile of a fitted tech jacket
    this.spine.position.set(0, 0.1, 0);
    this.hips.add(this.spine);
    const prof: THREE.Vector2[] = [
      [0.15, 0], [0.165, 0.08], [0.17, 0.2], [0.19, 0.32], [0.205, 0.4], [0.19, 0.46], [0.12, 0.5], [0.06, 0.52],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const torsoGeo = new THREE.LatheGeometry(prof, 28);
    torsoGeo.scale(1.05, 1, 0.66);
    const torso = new THREE.Mesh(torsoGeo, jacket);
    this.spine.add(torso);
    // zipper and chest trim lines
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.44, 0.006), this.trimMat);
    zip.position.set(0, 0.24, 0.128);
    this.spine.add(zip);
    for (const s of [-1, 1]) {
      const tr = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.14), this.trimMat);
      tr.position.set(s * 0.19, 0.38, 0.02);
      tr.rotation.y = s * 0.2;
      this.spine.add(tr);
    }
    // collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.07, 20, 1, true), jacket);
    collar.position.y = 0.53;
    this.spine.add(collar);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 12), skin);
    neck.position.y = 0.56;
    this.spine.add(neck);

    // head
    this.head.position.set(0, 0.6, 0.0);
    this.spine.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 28, 20), skin);
    skull.scale.set(0.9, 1.08, 1.0);
    skull.position.y = 0.1;
    this.head.add(skull);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 12), skin);
    jaw.scale.set(1, 0.8, 1.05);
    jaw.position.set(0, 0.045, 0.015);
    this.head.add(jaw);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.035, 8), skin);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.085, 0.1);
    this.head.add(nose);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), skin);
      ear.scale.set(0.5, 1, 0.8);
      ear.position.set(s * 0.09, 0.1, 0);
      this.head.add(ear);
    }
    // visor glasses: a curved band across the eyes
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.104, 0.032, 32, 1, true, -1.1, 2.2), this.visorMat);
    visor.position.set(0, 0.115, 0.004);
    this.head.add(visor);
    // hair: undercut — volume on top swept back, shaved sides
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.104, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), hair);
    top.scale.set(0.92, 1.25, 1.12);
    top.position.set(0, 0.125, -0.005);
    top.rotation.x = -0.15;
    this.head.add(top);
    const quiff = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), hair);
    quiff.scale.set(1.2, 0.7, 1.4);
    quiff.position.set(0, 0.215, 0.03);
    quiff.rotation.x = 0.4;
    this.head.add(quiff);
    // headphones resting around the neck
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 8, 32, Math.PI), dark);
    band.position.set(0, -0.02, -0.01);
    band.rotation.set(-0.35, 0, 0);
    this.head.add(band);
    for (const s of [-1, 1]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 20), dark);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(s * 0.115, -0.03, 0.03);
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.004, 6, 20), this.trimMat);
      glow.rotation.y = Math.PI / 2;
      glow.position.set(s * 0.134, -0.03, 0.03);
      this.head.add(cup, glow);
    }

    // limbs (placed in group-local space each frame)
    for (let i = 0; i < 2; i++) {
      const ua = new Segment(0.052, this.UA, jacket);
      const fa = new Segment(0.044, this.FA, jacket);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.02, 14, 1, true), this.trimMat);
      stripe.position.y = -0.08;
      fa.mesh.add(stripe);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.03, 14), dark);
      cuff.position.y = this.FA / 2 - 0.01;
      fa.mesh.add(cuff);
      const hand = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.035, 0.1, 2, 0.016), skin);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.035, 4, 8), skin);
      thumb.position.set(i === 0 ? 0.04 : -0.04, 0.0, 0.0);
      thumb.rotation.z = Math.PI / 2;
      hand.add(thumb);
      this.upper.push(ua);
      this.fore.push(fa);
      this.hands.push(hand);
      g.add(ua.mesh, fa.mesh, hand);
      const th = new Segment(0.075, this.THIGH, pants, 0.065);
      const sh = new Segment(0.06, this.SHIN, pants, 0.05);
      const foot = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.08, 0.27, 2, 0.03), shoes);
      foot.position.set(i === 0 ? -0.13 : 0.13, 0.04, 0.03);
      foot.rotation.y = i === 0 ? 0.12 : -0.12;
      this.thigh.push(th);
      this.shin.push(sh);
      this.feet.push(foot);
      g.add(th.mesh, sh.mesh, foot);
    }
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) this.disposables.push((o as THREE.Mesh).geometry);
    });
    for (let i = 0; i < 2; i++) this.handPos[i].set(i === 0 ? -0.3 : 0.3, 1.0, 0.3);
  }

  /** world → performer-local */
  private local(v: THREE.Vector3, out: THREE.Vector3) {
    return this.group.worldToLocal(out.copy(v));
  }

  private chooseActions(f: AudioFeatures, block: number) {
    const r = hash(block + 0.37);
    const r2 = hash(block * 3.1 + 1.7);
    const sincedrop = f.beatCount - this.dropStartBeat;
    const g = this.cfg.gestures;
    let a: [HandAction, HandAction];
    if (f.state === 'drop') {
      if (sincedrop < 8) a = ['up', 'up'];
      else if (r < g.hype * 0.5) a = ['up', 'up'];
      else if (r < 0.65) a = r2 < 0.5 ? ['up', 'jog'] : ['jog', 'up'];
      else a = r2 < 0.5 ? ['fader', 'jog'] : ['jog', 'eqLow'];
    } else if (f.state === 'build') {
      if (f.buildUp > 0.8) a = ['clap', 'clap'];
      else if (f.buildUp > 0.5) a = r < 0.5 ? ['filter', 'up'] : ['up', 'filter'];
      else a = ['filter', 'eqLow'];
    } else if (f.state === 'breakdown') {
      a = r < 0.5 ? ['point', 'fader'] : ['fader', 'point'];
      if (r2 < 0.3) a = ['filter', 'rest'];
    } else if (f.state === 'silent') {
      a = ['rest', 'rest'];
    } else {
      const opts: [HandAction, HandAction][] = [
        ['jog', 'eqLow'],
        ['scratch', 'fader'],
        ['fader', 'scratch'],
        ['xfader', 'jog'],
        ['eqLow', 'filter'],
        ['jog', 'up'],
      ];
      const scratchBias = g.scratch;
      let idx = Math.floor(r * opts.length);
      if (r2 < scratchBias * 0.4) idx = 1 + (block % 2);
      a = opts[idx];
    }
    this.actions = a;
  }

  update(dt: number, f: AudioFeatures, time: number) {
    const c = this.booth.controls;
    const pts = this.booth.points;
    const beatT = f.beatCount + f.beatPhase;
    const pulse = 0.5 + 0.5 * Math.cos(f.beatPhase * Math.PI * 2); // 1 on the beat
    const e = Math.max(0.15, f.energy);

    if (f.dropPulse > 0.95 && this.lastDrop <= 0.95) this.dropStartBeat = f.beatCount;
    this.lastDrop = f.dropPulse;

    // new gesture every 4 beats (or immediately when a drop lands)
    const block = Math.floor(f.beatCount / 4);
    if (block !== this.block || (f.beatCount === this.dropStartBeat && this.actions[0] !== 'up')) {
      this.block = block;
      this.chooseActions(f, block);
    }

    // ---- body -------------------------------------------------------------
    const handsUp = this.actions[0] === 'up' || this.actions[0] === 'clap' || this.actions[1] === 'up' || this.actions[1] === 'clap';
    const targetLean = this.actions.every((x) => x === 'up' || x === 'clap') ? 0.04 : handsUp ? 0.16 : 0.3;
    this.lean += (targetLean - this.lean) * (1 - Math.exp(-dt * 4));
    const bounce = -0.035 * e * pulse - (f.state === 'drop' ? 0.03 * f.beatPulse : 0);
    this.hips.position.y = 0.95 + bounce;
    this.hips.rotation.y = 0.06 * Math.sin(beatT * Math.PI * 0.5);
    this.spine.rotation.x = this.lean + 0.04 * pulse * e;
    this.spine.rotation.z = 0.05 * Math.sin(beatT * Math.PI) * e;
    // head nod lags the beat slightly, like a real nod
    const nodTarget = this.cfg.gestures.headNod * (0.1 + 0.28 * e) * Math.max(0, Math.cos((f.beatPhase - 0.08) * Math.PI * 2));
    this.nod += (nodTarget - this.nod) * (1 - Math.exp(-dt * 18));
    this.head.rotation.x = -this.lean * 0.5 + this.nod;
    // look where the hands are working, or out at the crowd
    let yawT = 0;
    if (this.actions.includes('point')) yawT = this.pointSweep * 0.6;
    else if (this.actions[0] === 'jog' || this.actions[0] === 'scratch') yawT = 0.25;
    else if (this.actions[1] === 'jog' || this.actions[1] === 'scratch') yawT = -0.25;
    this.yaw += (yawT - this.yaw) * (1 - Math.exp(-dt * 3));
    this.head.rotation.y = this.yaw;
    this.visorMat.emissiveIntensity = 1.8 + f.beatPulse * 2.5;
    this.trimMat.emissiveIntensity = 1.5 + f.bass * 2;

    this.group.updateMatrixWorld(true);

    // ---- hands --------------------------------------------------------------
    const shoulderW = [new THREE.Vector3(-0.205, 0.455, 0), new THREE.Vector3(0.205, 0.455, 0)].map((v) => this.spine.localToWorld(v));
    const shoulderL = shoulderW.map((v) => this.local(v, new THREE.Vector3()));
    this.pointSweep = Math.sin(time * 0.6);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1; // -x is the DJ's right hand (facing +z)
      const act = this.actions[i];
      const s = shoulderL[i];
      const tgt = new THREE.Vector3();
      const ch = i; // hand i works deck/channel i
      switch (act) {
        case 'jog': {
          this.local(pts.jog[ch], tgt);
          const a = time * 2.2 + i;
          tgt.x += Math.cos(a) * 0.045;
          tgt.z += Math.sin(a) * 0.045;
          c.jogNudge[ch] += dt * 0.6;
          break;
        }
        case 'scratch': {
          this.local(pts.jog[ch], tgt);
          // scratch on sixteenth notes, locked to the beat phase
          const sc = Math.sin(beatT * Math.PI * 2 * 2) * 0.05;
          tgt.x += 0.03 + sc;
          const dx = sc - this.prevHandX[i];
          this.prevHandX[i] = sc;
          c.jogNudge[ch] += dx * 18;
          break;
        }
        case 'filter': {
          this.local(pts.filter[ch], tgt);
          tgt.y += 0.02;
          const target = f.state === 'build' ? -1 + 2 * f.buildUp : Math.sin(time * 0.7 + i) * 0.4;
          c.filter[ch] += (target - c.filter[ch]) * (1 - Math.exp(-dt * 3));
          tgt.x += c.filter[ch] * 0.006;
          break;
        }
        case 'eqLow': {
          this.local(pts.eqLow[ch], tgt);
          tgt.y += 0.02;
          const target = f.state === 'build' ? -0.9 : Math.sin(beatT * 0.25 + i) * 0.5;
          c.eqLow[ch] += (target - c.eqLow[ch]) * (1 - Math.exp(-dt * 2.5));
          break;
        }
        case 'fader': {
          const v = 0.55 + 0.4 * Math.sin(beatT * Math.PI * 0.25 + i * 2);
          c.fader[ch] += (v - c.fader[ch]) * (1 - Math.exp(-dt * 4));
          this.local(pts.fader[ch], tgt);
          tgt.z += (c.fader[ch] - 0.5) * 0.08;
          tgt.y += 0.015;
          break;
        }
        case 'xfader': {
          c.xfader = Math.sin(beatT * Math.PI * 0.5) * 0.9;
          this.local(pts.xfader, tgt);
          tgt.x += c.xfader * 0.04;
          tgt.y += 0.015;
          break;
        }
        case 'up': {
          // fist pump: arm overhead, punching on the beat
          tgt.set(s.x + side * 0.12, s.y + 0.5 + 0.08 * pulse * e, s.z + 0.12);
          break;
        }
        case 'clap': {
          const open = 0.5 - 0.5 * Math.cos(f.beatPhase * Math.PI * 2); // 0 on the beat (hands together)
          tgt.set(side * (0.02 + 0.18 * open), s.y + 0.42, s.z + 0.18);
          break;
        }
        case 'point': {
          const sw = this.pointSweep * 0.7;
          tgt.set(s.x + Math.sin(sw) * 0.55 * 0.9 + side * 0.05, s.y + 0.2, s.z + Math.cos(sw) * 0.55);
          break;
        }
        default:
          tgt.set(s.x + side * 0.05, s.y - 0.5, s.z + 0.12);
      }
      // ease hands toward their targets (fast enough to hit beats, never teleporting)
      const hp = this.handPos[i];
      hp.lerp(tgt, 1 - Math.exp(-dt * (act === 'scratch' || act === 'clap' ? 30 : 11)));

      const pole = new THREE.Vector3(side * 0.9, -0.6, -0.5);
      const hand = hp.clone();
      const elbow = solveIK(s, hand, this.UA, this.FA + 0.04, pole, new THREE.Vector3());
      const wrist = hand.clone().sub(elbow).setLength(this.FA).add(elbow);
      this.upper[i].place(s, elbow);
      this.fore[i].place(elbow, wrist);
      const hm = this.hands[i];
      hm.position.copy(wrist).add(hand.clone().sub(elbow).setLength(0.035));
      // palm faces down onto the gear, or forward when raised
      const fwd = hand.clone().sub(elbow).normalize();
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), fwd, act === 'up' || act === 'clap' || act === 'point' ? new THREE.Vector3(0, 0, 1) : UP);
      hm.quaternion.setFromRotationMatrix(m);
      hm.rotateX(Math.PI);
    }

    // ---- legs: feet planted, knees bend as the hips drop ---------------------
    for (let i = 0; i < 2; i++) {
      const hipW = this.hips.localToWorld(new THREE.Vector3(i === 0 ? -0.1 : 0.1, -0.05, 0));
      const hip = this.local(hipW, new THREE.Vector3());
      const ankle = new THREE.Vector3(i === 0 ? -0.13 : 0.13, 0.08, 0.0);
      const knee = solveIK(hip, ankle, this.THIGH, this.SHIN, new THREE.Vector3(0, 0, 1), new THREE.Vector3());
      this.thigh[i].place(hip, knee);
      this.shin[i].place(knee, ankle);
    }
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}
