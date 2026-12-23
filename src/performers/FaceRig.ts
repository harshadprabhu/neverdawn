import type * as THREE from "three";
import { EXPRESSIONS, type Expression, type Pose } from "./expressions";
import type { FacialMorphProfile } from "./types";

/**
 * Turns a pose in the engine's own words (the 52 expressions) into one artist's own morph targets, through their
 * mapping, on every mesh that has them. An expression the file doesn't have is skipped and listed in `missing`.
 * The resting face is never changed.
 */
export class FaceRig {
  readonly missing: Expression[] = [];
  private readonly routes: { e: Expression; on: number[]; index: number; weight: number }[] = [];

  constructor(root: THREE.Object3D, mapping: "arkit" | FacialMorphProfile) {
    const targets = new Map<string, { on: number[]; index: number }[]>();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      for (const [name, index] of Object.entries(m.morphTargetDictionary ?? {})) if (m.morphTargetInfluences) targets.set(name, [...(targets.get(name) ?? []), { on: m.morphTargetInfluences, index }]);
    });
    for (const e of mapping === "arkit" ? EXPRESSIONS : (Object.keys(mapping) as Expression[])) {
      const to = mapping === "arkit" ? e : mapping[e], list = typeof to === "string" ? [{ target: to, weight: 1 }] : to ?? [];
      if (!list.length || list.some((t) => !targets.has(t.target))) this.missing.push(e);
      for (const { target, weight } of list) for (const t of targets.get(target) ?? []) this.routes.push({ e, ...t, weight });
    }
  }

  /** the whole face at once: what the pose doesn't name goes back to rest */
  set(pose: Pose): void {
    for (const r of this.routes) r.on[r.index] = 0;
    for (const r of this.routes) { const v = pose[r.e] ?? 0; if (v > 0) r.on[r.index] += Math.min(1, v) * r.weight; }
  }
}
