/**
 * A singing face, for the bands and the DJs: jaw, lips and eyelids of the rigged characters. The bones are measured in the
 * resting pose, so make it before any clip plays.
 */
import * as THREE from 'three';
import type { SongNow } from '../audio/Analyzer';
import { OPEN, ROUND, SPREAD } from '../audio/score';

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class Face {
  private jaw: { bone: THREE.Object3D; rest: THREE.Quaternion; axis: THREE.Vector3 } | null = null;
  private readonly lids: { bone: THREE.Object3D; rest: THREE.Vector3; shut: THREE.Vector3 }[] = [];
  /** jaw, corners out (spread) or in (round), lips pressed shut, lower lip to the teeth: eased, 0..1 */
  private readonly lip = { open: 0, wide: 0, round: 0, shut: 0, bite: 0 };
  /** the face's own right, up and forward, in the frame each mouth bone moves in */
  private readonly mouthBones: Partial<Record<'cL' | 'cR' | 'top' | 'low' | 'lowL' | 'lowR' | 'topL' | 'topR', { bone: THREE.Object3D; rest: THREE.Vector3; x: THREE.Vector3; y: THREE.Vector3; z: THREE.Vector3 }>> = {};

  /** the DJs' faces move by shapes instead of bones (scripts/dj-mouths.mjs) */
  private readonly shapes: THREE.Mesh[] = [];

  constructor(private readonly model: THREE.Object3D, private readonly seed: number) {
    model.updateMatrixWorld(true);
    model.traverse((m) => { if ((m as THREE.Mesh).morphTargetDictionary?.open !== undefined) this.shapes.push(m as THREE.Mesh); });
    if (this.shapes.length) return;
    const o = (n: string) => this.model.getObjectByName(n);
    const jaw = o('Jaw');
    if (jaw) {
      const parentQ = jaw.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.jaw = { bone: jaw, rest: jaw.quaternion.clone(), axis: new THREE.Vector3(1, 0, 0).applyQuaternion(parentQ) };
    }
    const names = { cL: 'LMouthCorner', cR: 'RMouthCorner', top: 'MUpperLip', low: 'MBottomLip', lowL: 'LMouthBottom', lowR: 'RMouthBottom', topL: 'LUpperlip', topR: 'RUpperlip' } as const;
    for (const [k, n] of Object.entries(names) as [keyof typeof names, string][]) {
      const bone = o(`Face_${n}`);
      if (!bone) continue;
      // metres on the face, whatever scale and turn the bone it hangs from has
      const into = bone.parent!.matrixWorld.clone().invert(), axis = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(this.model.matrixWorld);
      const dir = (v: THREE.Vector3) => { const a = new THREE.Vector3().applyMatrix4(into); return v.applyMatrix4(into).sub(a); };
      this.mouthBones[k] = { bone, rest: bone.position.clone(), x: dir(axis(1, 0, 0)), y: dir(axis(0, 1, 0)), z: dir(axis(0, 0, 1)) };
    }
    for (const side of ['L', 'R']) {
      const lid = o(`Face_${side}EyeBlinkTop`), low = o(`Face_${side}EyeBlinkBottom`);
      if (lid && low) this.lids.push({ bone: lid, rest: lid.position.clone(), shut: lid.position.clone().lerp(low.position, 0.75) });
    }
  }

  /** the singer's mouth goes with the words, syllable by syllable (by rhythm alone where they aren't known); everyone blinks */
  update(singing: boolean, song: SongNow | undefined, time: number, dt: number, belt = 0) {
    const n = this.seed;
    const to = { open: 0, wide: 0, round: 0, shut: 0, bite: 0 };
    if (singing && song && song.shape >= 0) {
      const p = song.through, lips = song.shape % 3, before = Math.floor(song.shape / 3);
      // the consonant first, then the vowel opens fast and closes a little towards the next one
      // (a long note stays open right to its end, trembling a little, instead of closing halfway)
      const long = THREE.MathUtils.smoothstep(song.hold, 0.35, 0.6), shake = long * 0.09 * Math.sin(time * 34);
      const vowel = THREE.MathUtils.smoothstep(p, before ? 0.12 : 0, before ? 0.38 : 0.25) * (1 - (0.55 - 0.4 * belt) * THREE.MathUtils.smoothstep(p, 0.55 + 0.33 * long, 1)) * (1 + shake);
      const power = 0.8 + 0.35 * song.loud + 0.45 * belt;
      to.open = vowel * power * (lips === OPEN ? 1 : lips === SPREAD ? 0.5 : 0.62);
      if (lips === SPREAD) to.wide = vowel;
      if (lips === ROUND) to.round = Math.max(0.5, vowel);
      const con = 1 - THREE.MathUtils.smoothstep(p, 0.1, 0.24);
      if (before === 1) to.shut = con;
      if (before === 2) to.bite = con;
    } else if (singing) {
      to.open = 0.15 + 0.8 * Math.max(0, Math.abs(Math.sin(time * 9.3 + Math.sin(time * 2.1) * 2)) * (0.55 + 0.45 * Math.sin(time * 1.7 + 1)));
    }
    const l = this.lip, k = damp(34, dt);
    for (const x of Object.keys(to) as (keyof typeof to)[]) l[x] += (to[x] - l[x]) * k;
    const t = (time + hash(n) * 4) % (2.6 + 2 * hash(n + 1));
    const shut = t < 0.16 ? Math.sin((t / 0.16) * Math.PI) : 0;
    if (this.shapes.length) {
      const by: Record<string, number> = { open: Math.min(0.85, l.open * 0.7) * (1 - l.shut), wide: l.wide * 0.45, round: l.round * 0.9, shut: l.shut, bite: l.bite, blink: shut };
      for (const m of this.shapes) for (const [x, at] of Object.entries(m.morphTargetDictionary!)) m.morphTargetInfluences![at] = by[x] ?? 0;
      return;
    }
    if (this.jaw) this.jaw.bone.quaternion.setFromAxisAngle(this.jaw.axis, 0.34 * l.open * (1 - l.shut)).multiply(this.jaw.rest);
    // (millimetres on a face; x is towards the singer's left)
    const move = (b: keyof Face['mouthBones'], x: number, y: number, z: number) => {
      const m = this.mouthBones[b];
      if (m) m.bone.position.copy(m.rest).addScaledVector(m.x, x / 1000).addScaledVector(m.y, y / 1000).addScaledVector(m.z, z / 1000);
    };
    const side = 6 * l.wide - 9 * l.round, out = 6 * l.round - 1.5 * l.wide, press = 1.6 * l.shut;
    move('cL', side, 1.5 * l.wide, 0.5 * out);
    move('cR', -side, 1.5 * l.wide, 0.5 * out);
    const lift = 1.6 * l.open + 1.2 * l.wide;
    move('top', 0, lift - press, out);
    move('topL', -2.5 * l.round, lift - press, 0.8 * out);
    move('topR', 2.5 * l.round, lift - press, 0.8 * out);
    const low = press + 5 * l.bite;
    move('low', 0, low, out - 3 * l.bite);
    move('lowL', -2.5 * l.round, low, 0.8 * out - 2 * l.bite);
    move('lowR', 2.5 * l.round, low, 0.8 * out - 2 * l.bite);
    for (const x of this.lids) x.bone.position.lerpVectors(x.rest, x.shut, shut);
  }
}
