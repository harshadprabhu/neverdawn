/**
 * A living face, for the bands and the DJs: the mouth makes the sounds of the words, the brows, cheeks, nose and eyelids
 * show how hard a line is sung, the eyes look around. All of it moves small bones of the rigged characters, which are
 * measured in the resting pose, so make it before any clip plays.
 */
import * as THREE from 'three';
import type { SongNow } from '../audio/Analyzer';
import { CODA, ONSET, VOWEL } from '../audio/score';

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const smooth = THREE.MathUtils.smoothstep;
function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** slow wandering of its own, -1..1 */
const driftOf = (n: number, time: number, r: number, i: number) => Math.sin(time * r + n * 5 + i * 1.7) * Math.sin(time * r * 0.37 + n * 3 + i);

/** what someone's face usually does, 0..1 unless it says otherwise */
export interface Mood {
  /** at rest: -1 a frown, 1 brows raised */
  brow?: number;
  /** a smile between lines (a little of it stays while singing) */
  smile?: number;
  /** how far the face screws up on a line sung or shouted hard */
  grimace?: number;
  /** eyes shut on the long, high notes */
  closed?: number;
  /** eyes half shut */
  lids?: number;
}

/** how far the jaw is down, corners out, lips pushed out: for each vowel */
const VOWELS: Record<number, [open: number, wide: number, round: number]> = {
  [VOWEL.A]: [1, 0.12, 0], [VOWEL.E]: [0.64, 0.55, 0], [VOWEL.I]: [0.34, 0.95, 0], [VOWEL.O]: [0.72, 0, 0.62], [VOWEL.U]: [0.3, 0, 1], [VOWEL.R]: [0.36, 0, 0.5], [VOWEL.WEAK]: [0.36, 0.15, 0.05],
};
/** what crosses a face by itself every few seconds: brows, feeling, a smile, effort, lips pressed together, eyes narrowed (each of them short) */
const MIENS: { brow?: number; soul?: number; smile?: number; strain?: number; press?: number; lids?: number }[] = [
  {}, { brow: 0.75 }, { smile: 0.6, lids: 0.12 }, { strain: 0.34, press: 0.25 }, { soul: 0.6 }, { press: 0.7, brow: -0.2 }, { smile: 0.35, brow: 0.5 }, { lids: 0.3, strain: 0.12 },
];
const REST = { open: 0, wide: 0, round: 0, shut: 0, bite: 0, teeth: 0, tongue: 0 };
type Mouth = typeof REST;
const CONSONANTS: Record<number, Partial<Mouth>> = {
  [ONSET.LIPS]: { shut: 1 }, [ONSET.TEETH]: { open: 0.1, bite: 1 }, [ONSET.ROUND]: { open: 0.2, round: 0.95 }, [ONSET.HISS]: { open: 0.05, wide: 0.45, teeth: 1 }, [ONSET.TONGUE]: { open: 0.24, wide: 0.2, teeth: 0.4, tongue: 1 },
};
const ENDINGS: Record<number, Partial<Mouth>> = {
  [CODA.LIPS]: { shut: 1 }, [CODA.TEETH]: { open: 0.1, bite: 1 }, [CODA.TONGUE]: { open: 0.18, wide: 0.25, teeth: 0.6, tongue: 0.8 }, [CODA.TO_I]: { open: 0.32, wide: 0.85 }, [CODA.TO_U]: { open: 0.34, round: 0.9 },
};
const PARTS = ['LMouthCorner', 'RMouthCorner', 'MUpperLip', 'LUpperlip', 'RUpperlip', 'MBottomLip', 'LMouthBottom', 'RMouthBottom', 'MTongue', 'LInnerEyebrow', 'RInnerEyebrow', 'MMiddleEyebrow', 'LOuterEyebrow', 'ROuterEyebrow',
  'LCheek', 'RCheek', 'LCaninus', 'RCaninus', 'LMasseter', 'RMasseter', 'MNose', 'LEyeBlinkBottom', 'REyeBlinkBottom'] as const;
type Part = (typeof PARTS)[number];
type Sided = 'MouthCorner' | 'Upperlip' | 'MouthBottom' | 'InnerEyebrow' | 'OuterEyebrow' | 'Cheek' | 'Caninus' | 'Masseter' | 'EyeBlinkBottom';

/**
 * The sound being sung now: the consonant before (`on`), the vowel, what follows (`off`); each share is 0..1. `swell` and
 * `power`: how far the vowel has opened, how loud it is; `quick`: 1 for a syllable that is over in a moment.
 */
export function soundsOf(song: SongNow, time: number, belt: number) {
  const p = song.through, vowel = song.shape % 7, before = Math.floor(song.shape / 7) % 6, after = Math.floor(song.shape / 42), held = Math.max(0.08, song.hold);
  const on = before ? Math.min(0.28, 0.09 / held) : 0, glide = after === CODA.TO_I || after === CODA.TO_U, off = after ? Math.min(glide ? 0.45 : 0.26, (glide ? 0.22 : 0.09) / held) : 0;
  const a = on ? 1 - smooth(p, on * 0.55, on * 1.5) : 0, z = off ? smooth(p, 1 - off * 1.4, 1 - off * 0.35) * (1 - a) : 0;
  // a long note stays open to its end, trembling a little; a short one closes a bit towards the next
  const long = smooth(held, 0.35, 0.6), power = (vowel === VOWEL.WEAK ? 0.8 : 0.9) + 0.25 * song.loud + 0.45 * belt;
  const swell = smooth(p, 0, before ? 0.3 : 0.16) * (1 - (0.35 - 0.25 * belt) * smooth(p, 0.6 + 0.3 * long, 1)) * (1 + 0.07 * long * Math.sin(time * 34));
  return { vowel, before, after, on: a, off: z, swell, power, quick: 1 - smooth(held, 0.12, 0.35) };
}

/** what a face has to show at this moment; `blink` and `narrow`: how far the lids are down for a blink, and by mood */
export interface Moment { singing: boolean; song: SongNow | undefined; time: number; dt: number; belt: number; blink: number; narrow: number }

/** What a face is doing, whatever it's made of: the bones of the show's own models (Face), or an artist's own expressions (performers/MorphFace). */
export abstract class Acting {
  /** the mouth now, eased */
  protected readonly lip: Mouth = { ...REST };
  /** effort (brows down, eyes narrowed, nose up), feeling (brows up in the middle, eyes shut), smile, brows up: eased */
  /** pleased to see somebody (0..1) */
  glad = 0;
  /** seen from up close (0) or from across the field (1): the lips are played larger, as on any stage */
  far = 0;
  protected readonly mood = { strain: 0, soul: 0, smile: 0, brow: 0, shut: 0 };
  protected readonly gaze = { x: 0, y: 0, toX: 0, toY: 0, until: 0 };
  /** where the body's own eyes go (life.ts): the eyes lead, the head comes after; without it they look about by themselves */
  sees: { x: number; y: number; moved: number } | null = null;
  /** the two halves of a face never move quite alike */
  protected readonly lop: number;
  private blinkAt: number;
  private squint = 0;
  private n = 0;
  /** the expression they have for the moment (MIENS), until when */
  private readonly mien = { is: 0, until: 0 };

  constructor(protected readonly seed: number, private readonly usual: Mood = {}) {
    this.blinkAt = hash(seed) * 3;
    this.lop = (hash(seed + 7) - 0.5) * 0.35;
  }
  protected abstract show(m: Moment): void;
  /** the mouth for the sound being sung: consonant, vowel, then what follows it. Lips and tongue are quick however long the note is */
  private say(song: SongNow, time: number, belt: number): Partial<Mouth> {
    const { vowel, before, after, on: a, off: z, swell, power } = soundsOf(song, time, belt), [open, wide, round] = VOWELS[vowel];
    const c: Partial<Mouth> = CONSONANTS[before] ?? {}, e: Partial<Mouth> = ENDINGS[after] ?? {};
    const mix = (k: keyof Mouth, v: number) => v * (1 - a - z) + (c[k] ?? 0) * a + (e[k] ?? 0) * z;
    return { open: mix('open', open * swell * power), wide: mix('wide', wide * (0.85 + 0.3 * belt)), round: mix('round', round * (1 - 0.35 * belt)), shut: mix('shut', 0), bite: mix('bite', 0), teeth: mix('teeth', 0.35 * belt), tongue: mix('tongue', vowel === VOWEL.I ? 0.4 : 0) };
  }

  /**
   * The singer's mouth goes with the words, sound by sound (by rhythm alone where they aren't known). `belt`: a line at the
   * top of the voice; `effort`: a player's face in the middle of a solo.
   */
  update(singing: boolean, song: SongNow | undefined, time: number, dt: number, belt = 0, effort = 0) {
    const n = this.seed, u = this.usual;
    const to: Mouth = { ...REST };
    if (singing && song && song.shape >= 0) Object.assign(to, this.say(song, time, belt));
    else if (singing) to.open = 0.15 + 0.8 * Math.max(0, Math.abs(Math.sin(time * 9.3 + Math.sin(time * 2.1) * 2)) * (0.55 + 0.45 * Math.sin(time * 1.7 + 1)));
    // a breath, just before the line
    else if (song?.timed && song.next < 0.45) to.open = 0.26 * smooth(0.45 - song.next, 0, 0.3);
    // nobody's face is empty between two lines, or the same for long
    const now = this.mien;
    if (time > now.until || now.until - time > 8) {
      const i = Math.floor(hash(time * 3.1 + n * 1.9) * (MIENS.length - 1));
      now.is = i >= now.is ? i + 1 : i;
      now.until = time + 1 + 3.2 * hash(time * 1.7 + n);
    }
    const has = MIENS[now.is], much = singing ? 0.45 : 1;
    if (!singing && !to.open) to.shut = (has.press ?? 0) * (1 - effort);
    const l = this.lip, k = damp(38, dt);
    for (const x of Object.keys(l) as (keyof Mouth)[]) l[x] += (to[x] - l[x]) * k;

    // what the rest of the face says
    const up = singing ? song?.up ?? 0 : 0, m = this.mood, hard = u.grimace ?? 0.5;
    const drift = (r: number, i: number) => driftOf(n, time, r, i);
    const accent = singing && song && song.shape >= 0 && song.shape % 7 !== VOWEL.WEAK ? song.loud * (1 - smooth(song.through, 0.1, 0.8)) : 0;
    const want = {
      strain: Math.max(belt * hard * 1.25 * (1 - 0.7 * up), effort, (has.strain ?? 0) * much) * (0.85 + 0.15 * drift(2.3, 1)),
      soul: Math.max(up, singing ? 0.25 * (1 - belt) : 0) * (1 - 0.5 * hard) + 0.15 * drift(0.7, 2) + 0.7 * (has.soul ?? 0) * much * (1 - effort),
      // (someone who usually frowns hardly smiles)
      smile: ((u.smile ?? 0) * (0.75 + 0.25 * drift(0.5, 3)) + (has.smile ?? 0) * (0.35 + 0.65 * (u.smile ?? 0)) * THREE.MathUtils.clamp(1 + 1.4 * (u.brow ?? 0), 0.15, 1)) * (singing ? 0.35 : 1) * (1 - effort),
      brow: (u.brow ?? 0) + 0.5 * accent + 0.25 * drift(0.9, 4) + (has.brow ?? 0) * much * (1 - effort),
      shut: Math.min(1, Math.max(up * (u.closed ?? 0.7) * 1.2, effort * (0.5 + 0.5 * Math.sign(drift(0.6, 6))) * 0.9)),
    };
    if (this.glad > 0) {
      want.smile = Math.max(want.smile, this.glad * (singing ? 0.35 : 0.75) * (0.6 + 0.4 * (u.smile ?? 0.4)));
      want.brow += 0.4 * this.glad;
      want.shut *= 1 - this.glad;
    }
    for (const x of Object.keys(m) as (keyof typeof m)[]) m[x] += (want[x] - m[x]) * damp(x === 'brow' ? 12 : 7, dt);

    // the eyes jump from face to face in the crowd, now and then a blink goes with it
    const g = this.gaze;
    if (this.sees) {
      // (never quite still, even on one face)
      g.toX = this.sees.x + 0.025 * Math.sign(Math.sin(time * 5.1 + n));
      g.toY = this.sees.y + 0.015 * Math.sign(Math.sin(time * 3.7 + n * 2));
      if (time - this.sees.moved < dt * 1.5 && hash(time * 7.7 + n) < 0.45 && time - this.blinkAt > 0.8) this.blinkAt = time;
    } else if (time > g.until || g.until - time > 4) {
      const i = ++this.n + n * 13;
      g.toX = (hash(i) * 2 - 1) * 0.26;
      g.toY = 0.05 - 0.24 * hash(i + 0.3);
      g.until = time + 0.35 + 2.1 * hash(i + 0.6) ** 2;
      if (hash(i + 0.9) < 0.3 && time - this.blinkAt > 0.8) this.blinkAt = time;
    }
    g.x += (g.toX - g.x) * damp(30, dt);
    g.y += (g.toY - g.y) * damp(30, dt);
    if (time - this.blinkAt > 1.8 + 3.4 * hash(Math.floor(this.blinkAt * 9.1) * 1.3 + n) || time < this.blinkAt - 5) this.blinkAt = time;
    this.squint += ((has.lids ?? 0) * much - this.squint) * damp(6, dt);
    const t = time - this.blinkAt, blink = t >= 0 && t < 0.17 ? Math.sin((t / 0.17) * Math.PI) : 0;
    const narrow = Math.min(1, 0.4 * m.strain + 0.2 * m.smile + (u.lids ?? 0) + this.squint - 0.12 * Math.max(0, m.brow));
    this.show({ singing, song, time, dt, belt, blink, narrow });
  }
}

export class Face extends Acting {
  private jaw: { bone: THREE.Object3D; rest: THREE.Quaternion; axis: THREE.Vector3 } | null = null;
  private readonly lids: { bone: THREE.Object3D; rest: THREE.Vector3; shut: THREE.Vector3 }[] = [];
  private readonly eyes: { bone: THREE.Object3D; rest: THREE.Quaternion; x: THREE.Vector3; y: THREE.Vector3 }[] = [];
  /** the bones that slide, each with the face's own right, up and forward in the frame it moves in, a millimetre long */
  private readonly parts: Partial<Record<Part, { bone: THREE.Object3D; rest: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; z: THREE.Vector3 }>> = {};
  private lines: THREE.Vector4 | null = null;

  constructor(private readonly model: THREE.Object3D, seed: number, usual: Mood = {}) {
    super(seed, usual);
    model.updateMatrixWorld(true);
    const o = (n: string) => this.model.getObjectByName(n);
    const axis = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(this.model.matrixWorld);
    const turnFrame = (b: THREE.Object3D) => b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
    const jaw = o('Jaw');
    if (jaw) this.jaw = { bone: jaw, rest: jaw.quaternion.clone(), axis: axis(1, 0, 0).applyQuaternion(turnFrame(jaw)) };
    for (const n of PARTS) {
      const bone = o(`Face_${n}`);
      if (!bone) continue;
      // metres on the face, whatever scale and turn the bone it hangs from has
      const into = bone.parent!.matrixWorld.clone().invert(), zero = new THREE.Vector3().applyMatrix4(into);
      const dir = (v: THREE.Vector3) => v.applyMatrix4(into).sub(zero).multiplyScalar(0.001);
      this.parts[n] = { bone, rest: bone.position.clone(), x: dir(axis(1, 0, 0)), y: dir(axis(0, 1, 0)), z: dir(axis(0, 0, 1)) };
    }
    for (const side of ['L', 'R']) {
      const lid = o(`Face_${side}EyeBlinkTop`), low = o(`Face_${side}EyeBlinkBottom`), eye = o(`Face_${side}Eye`);
      if (lid && low) this.lids.push({ bone: lid, rest: lid.position.clone(), shut: lid.position.clone().lerp(low.position, 0.75) });
      if (eye) this.eyes.push({ bone: eye, rest: eye.quaternion.clone(), x: axis(1, 0, 0).applyQuaternion(turnFrame(eye)), y: axis(0, 1, 0).applyQuaternion(turnFrame(eye)) });
    }
    model.traverse((m) => { const l = ((m as THREE.Mesh).material as THREE.Material | undefined)?.userData?.lines; if (l) this.lines = l.value; });
  }

  /** onto the bones (millimetres on a face; x is towards their left) */
  protected show({ time, blink, narrow }: Moment) {
    const { lip: l, mood: m, gaze: g, seed: n, lop } = this;
    const drift = (r: number, i: number) => driftOf(n, time, r, i);
    const put = (b: Part, x: number, y: number, z = 0) => {
      const p = this.parts[b];
      if (p) p.bone.position.copy(p.rest).addScaledVector(p.x, x).addScaledVector(p.y, y).addScaledVector(p.z, z);
    };
    const both = (b: Sided, x: number, y: number, z = 0) => {
      put(`L${b}`, x * (1 + lop), y * (1 + lop), z);
      put(`R${b}`, -x * (1 - lop), y * (1 - lop), z);
    };
    const s = m.strain, open = l.open * (1 - l.shut);
    if (this.jaw) this.jaw.bone.quaternion.setFromAxisAngle(this.jaw.axis, 0.29 * open).multiply(this.jaw.rest);
    const out = 6 * l.round - 1.5 * l.wide, press = 1.7 * l.shut, bare = 1.6 * l.teeth;
    both('MouthCorner', 6 * l.wide - 9 * l.round + 4.5 * m.smile + (3 + 5 * open) * s + 1.5 * open * (1 - l.round), 1.5 * l.wide + 4.5 * m.smile - 1.2 * s * open + 0.5 * drift(0.6, 8), 0.5 * out - 1.5 * m.smile);
    const lift = 1.7 * l.open + 1.2 * l.wide + bare + 2.6 * s - press;
    put('MUpperLip', 0, lift, out);
    both('Upperlip', -2.5 * l.round, lift + 0.8 * s, 0.8 * out);
    const low = press + 5 * l.bite - bare - 2.2 * s * open;
    put('MBottomLip', 0, low, out - 3 * l.bite);
    both('MouthBottom', -2.5 * l.round + 1.2 * s, low, 0.8 * out - 2 * l.bite);
    put('MTongue', 0, 7 * l.tongue, 4 * l.tongue);
    both('Caninus', 1.5 * s, 7 * s + 2.5 * m.smile, 2 * s);
    put('MNose', 0, 2.2 * s, 0);
    both('Cheek', 0.8 * m.smile, 6 * s + 5 * m.smile, 1.5 * s + 1.8 * m.smile);
    both('Masseter', 1.2 * s - 0.8 * open, 0, 0);
    both('InnerEyebrow', -3 * s - 1.2 * m.soul, -8.5 * s + 8 * m.soul + 6 * m.brow, 1.6 * s);
    put('MMiddleEyebrow', 0, -6.5 * s + 3 * m.soul + 4.5 * m.brow, 2 * s);
    both('OuterEyebrow', 0, -2.4 * s - 1.5 * m.soul + 7 * m.brow, 0);
    both('EyeBlinkBottom', 0, 2.4 * Math.max(0, 0.7 * s + 0.35 * m.smile), 0);
    for (const x of this.lids) x.bone.position.lerpVectors(x.rest, x.shut, THREE.MathUtils.clamp(Math.max(blink, m.shut, narrow), -0.15, 1));
    const up1 = Math.max(0, m.brow) + m.soul * 0.8;
    this.lines?.set(s * 1.1 + Math.max(0, -m.brow) * 0.6, up1 * 0.75 * (1 - 0.6 * s), Math.min(1, 0.75 * s + 0.6 * m.smile + 0.3 * open), Math.min(1, 0.8 * s + 0.4 * m.smile + 0.35 * m.shut));
    for (const e of this.eyes) e.bone.quaternion.setFromAxisAngle(e.y, g.x).multiply(_q.setFromAxisAngle(e.x, -g.y)).multiply(e.rest);
  }
}
const _q = new THREE.Quaternion();
