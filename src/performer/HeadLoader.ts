/**
 * Puts an artist's own head on a performer. The face is never touched: no rescaling, no rounding, no shared
 * expressions. It hangs from the body's own Neck and Head bones, so the dancing stays the same for everyone.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { QualityLevel } from '../config/quality';
import { loadGLTF } from '../engine/characters';
import { expressionOf, roleOf, type Expression, type Profile, type Role, type RosterEntry } from './contract';
import roster from './roster.json';

export interface LoadedHead { gltf: GLTF; keep: string[]; mouth: [number, number, number] | null }

/** the stand-in's own head and what sits on it (material names); clothes and jewellery stay */
const HEADWEAR = ['Face', 'Locks', 'Hair', 'Beard', 'Hat', 'Peak', 'Band', 'Spikes', 'Helmet', 'Frame', 'Lens', 'Phones'];

export const profileFor = (q: QualityLevel): Profile => (q === 'low' || q === 'medium' ? 'mobile' : 'full');

/** may this head be shown today? (a licence that has run out takes it off the stage by itself) */
export const allowed = (e: Pick<RosterEntry, 'until'> | undefined, today = new Date().toISOString().slice(0, 10)) => !!e && (!e.until || e.until >= today);

/** the head for someone on stage, or null: then the stand-in keeps theirs. Never throws, a show doesn't stop for it */
export async function loadHead(id: string, quality: QualityLevel): Promise<LoadedHead | null> {
  try {
    const e = (roster as unknown as Record<string, RosterEntry>)[id];
    if (allowed(e)) return { gltf: await loadGLTF(`models/performers/${id}/${e.files[profileFor(quality)]}`), keep: e.keep, mouth: e.mouth };
    // on the developer's machine only: ?head=em-vox tries a head that isn't approved yet (em-vox:other-folder for another's)
    if (import.meta.env.DEV) {
      const [who, folder = who] = (new URLSearchParams(location.search).get('head') ?? '').split(':');
      if (who === id) {
        const at = `/assets-src/performers/${folder}/`, m = await (await fetch(`${at}performer.json`)).json();
        return { gltf: await loadGLTF(at + m.files[profileFor(quality)]), keep: m.keep ?? [], mouth: null };
      }
    }
  } catch (err) {
    console.error(`the head for ${id} could not load, the stand-in stays`, err);
  }
  return null;
}

export class Head {
  readonly parts: { role: Role; mesh: THREE.Mesh }[] = [];
  /** turn these to look around: they sit in the middle of each eyeball */
  readonly eyes: { L: THREE.Object3D | null; R: THREE.Object3D | null } = { L: null, R: null };
  /** between the lips, for the microphone */
  readonly mouth = new THREE.Object3D();
  private readonly shapes = new Map<Expression, { on: number[]; i: number }[]>();
  private readonly own: { dispose(): void }[] = [];

  /** `model`: a performer in the resting pose, before any clip plays */
  constructor(model: THREE.Object3D, head: LoadedHead) {
    model.updateMatrixWorld(true);
    const file = head.gltf.scene;
    file.updateMatrixWorld(true);
    const theirs = file.getObjectByName('Head'), ours = model.getObjectByName('Head');
    if (!theirs || !ours) throw new Error('no Head joint');
    // the one thing that's fitted: the head is carried, unturned and unscaled, to where this body's neck ends
    const from = new THREE.Vector3().setFromMatrixPosition(theirs.matrixWorld), to = new THREE.Vector3().setFromMatrixPosition(ours.matrixWorld);
    const carry = new THREE.Matrix4().makeTranslation(to.sub(from));

    const gone: THREE.Object3D[] = [];
    model.traverse((o) => {
      const name = ((o as THREE.Mesh).material as THREE.Material | undefined)?.name;
      if (name && HEADWEAR.includes(name) && !head.keep.includes(name)) gone.push(o);
    });
    for (const o of gone) o.removeFromParent();

    file.traverse((o) => {
      const src = o as THREE.SkinnedMesh;
      if (!src.isMesh) return;
      // (a mesh with several materials arrives as a group that has the name)
      const role = roleOf(src.name) ?? roleOf(src.parent?.name ?? '');
      if (!role) return;
      const mat = (src.material as THREE.Material).clone();
      this.own.push(mat);
      const rest = src.isSkinnedMesh ? src.skeleton.bones[0].matrixWorld.clone().multiply(src.skeleton.boneInverses[0]).multiply(src.bindMatrix) : src.matrixWorld.clone();
      rest.premultiply(carry);
      let mesh: THREE.Mesh;
      if (src.isSkinnedMesh && !role.startsWith('eye_')) {
        const bones = src.skeleton.bones.map((b) => {
          for (let x: THREE.Object3D | null = b; x; x = x.parent) { const same = model.getObjectByName(x.name); if ((same as THREE.Bone | undefined)?.isBone) return same as THREE.Bone; }
          return ours as THREE.Bone;
        });
        const skinned = new THREE.SkinnedMesh(src.geometry, mat), skeleton = new THREE.Skeleton(bones, bones.map((b) => b.matrixWorld.clone().invert()));
        model.add(skinned);
        skinned.updateMatrixWorld(true);
        skinned.bind(skeleton, rest);
        this.own.push(skeleton);
        mesh = skinned;
      } else {
        // stiff: carried by the head; an eye turns around its own middle
        mesh = new THREE.Mesh(src.geometry, mat);
        const holder = new THREE.Object3D();
        ours.add(holder);
        const at = new THREE.Matrix4();
        if (role.startsWith('eye_')) {
          src.geometry.computeBoundingBox();
          at.setPosition(src.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(rest));
          this.eyes[role === 'eye_L' ? 'L' : 'R'] ??= holder;
        }
        ours.matrixWorld.clone().invert().multiply(at).decompose(holder.position, holder.quaternion, holder.scale);
        holder.add(mesh);
        at.invert().multiply(rest).decompose(mesh.position, mesh.quaternion, mesh.scale);
      }
      mesh.name = role;
      mesh.frustumCulled = false;
      if (src.morphTargetInfluences && src.morphTargetDictionary) {
        mesh.morphTargetDictionary = src.morphTargetDictionary;
        mesh.morphTargetInfluences = src.morphTargetInfluences.map(() => 0);
        for (const [raw, i] of Object.entries(src.morphTargetDictionary)) {
          const e = expressionOf(raw);
          if (e) this.shapes.set(e, [...(this.shapes.get(e) ?? []), { on: mesh.morphTargetInfluences, i }]);
        }
      }
      this.parts.push({ role, mesh });
    });
    const m = head.mouth ?? [0, 0.03, 0.12];
    this.mouth.name = 'Mouth';
    ours.add(this.mouth);
    ours.worldToLocal(this.mouth.position.set(to.x + from.x + m[0], to.y + from.y + m[1], to.z + from.z + m[2]));
    model.updateMatrixWorld(true);
  }

  has(e: Expression) { return this.shapes.has(e); }

  /** one of the 52, 0 to 1, on every part that has it */
  set(e: Expression, amount: number) {
    for (const s of this.shapes.get(e) ?? []) s.on[s.i] = amount;
  }

  dispose() { for (const x of this.own) x.dispose(); }
}
