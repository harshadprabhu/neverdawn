import type * as THREE from "three";
import { Acting, soundsOf, type Moment, type Mood } from "../engine/Face";
import { CODA, ONSET, VOWEL } from "../audio/score";
import type { Pose } from "./expressions";
import { FaceRig } from "./FaceRig";
import type { CastEntry } from "./types";
import { DEFAULT_SHAPES, type Viseme } from "./visemes";

const VOWELS: Record<number, Viseme> = { [VOWEL.A]: "aa", [VOWEL.E]: "E", [VOWEL.I]: "ih", [VOWEL.O]: "oh", [VOWEL.U]: "ou", [VOWEL.R]: "RR", [VOWEL.WEAK]: "E" };
const BEFORE: Record<number, Viseme> = { [ONSET.LIPS]: "PP", [ONSET.TEETH]: "FF", [ONSET.ROUND]: "ou", [ONSET.HISS]: "SS", [ONSET.TONGUE]: "DD" };
const AFTER: Record<number, Viseme> = { [CODA.LIPS]: "PP", [CODA.TEETH]: "FF", [CODA.TONGUE]: "nn", [CODA.TO_I]: "ih", [CODA.TO_U]: "ou" };

/**
 * An artist's own face, playing the song: the same words, timing and moods as everyone else on stage, shown with
 * their own expressions and, when their package has them, their own mouth shapes.
 */
export class MorphFace extends Acting {
  readonly rig: FaceRig;
  /** the mouth now, eased */
  private readonly mouth: Pose = {};

  constructor(root: THREE.Object3D, private readonly entry: Pick<CastEntry, "facialMorphs" | "visemes">, seed: number, usual: Mood = {}) {
    super(seed, usual);
    this.rig = new FaceRig(root, entry.facialMorphs);
  }

  protected show({ singing, song, time, dt, belt, blink, narrow }: Moment) {
    const say: Pose = {}, { lip, mood: m, gaze } = this;
    const add = (v: Viseme | undefined, k: number) => { if (v && k > 0) for (const [e, x] of Object.entries(this.entry.visemes?.[v] ?? DEFAULT_SHAPES[v])) say[e as keyof Pose] = (say[e as keyof Pose] ?? 0) + x * k; };
    if (singing && song && song.shape >= 0) {
      const s = soundsOf(song, time, belt);
      // (a quick word is over before the mouth has got there: it reaches further, and so does one seen from a long way off)
      add(VOWELS[s.vowel], (1 - s.on - s.off) * s.swell * s.power * (s.vowel === VOWEL.WEAK ? 0.8 : 1) * (1 + 0.3 * s.quick + 0.35 * this.far));
      add(BEFORE[s.before], s.on);
      add(AFTER[s.after], s.off);
    } else add("aa", lip.open); // no words known: by rhythm alone; or a breath before the line
    const k = 1 - Math.exp(-55 * dt);
    for (const e of new Set([...Object.keys(say), ...Object.keys(this.mouth)]) as Set<keyof Pose>) this.mouth[e] = (this.mouth[e] ?? 0) + (Math.min(1, say[e] ?? 0) - (this.mouth[e] ?? 0)) * k;

    const pose: Pose = { ...this.mouth }, open = lip.open * (1 - lip.shut), s = Math.max(0, m.strain);
    const both = (e: string, v: number) => { for (const [side, w] of [["Left", 1 + this.lop], ["Right", 1 - this.lop]] as const) { const key = `${e}${side}` as keyof Pose; pose[key] = (pose[key] ?? 0) + Math.max(0, v * w); } };
    both("browDown", 0.85 * s - 0.7 * Math.min(0, m.brow));
    pose.browInnerUp = Math.max(0, 0.75 * m.soul + 0.4 * m.brow - 0.4 * s);
    both("browOuterUp", 0.6 * m.brow - 0.3 * s);
    both("noseSneer", 0.45 * s);
    both("cheekSquint", 0.5 * s + 0.4 * m.smile);
    both("mouthSmile", 0.55 * m.smile);
    both("mouthStretch", 0.3 * s * open);
    both("mouthUpperUp", 0.25 * s);
    both("eyeSquint", 0.45 * s + 0.2 * m.smile);
    pose.eyeBlinkLeft = pose.eyeBlinkRight = Math.min(1, Math.max(blink, m.shut, narrow, 0));
    // half a radian is as far as an eye turns
    const x = gaze.x * 2, y = gaze.y * 2;
    pose.eyeLookOutLeft = pose.eyeLookInRight = Math.max(0, x);
    pose.eyeLookInLeft = pose.eyeLookOutRight = Math.max(0, -x);
    pose.eyeLookUpLeft = pose.eyeLookUpRight = Math.max(0, y);
    pose.eyeLookDownLeft = pose.eyeLookDownRight = Math.max(0, -y);
    this.rig.set(pose);
  }
}
