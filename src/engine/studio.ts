/**
 * Helpers for the studio props (Blender-built, in models/studio): fold a prop's many parts
 * into one geometry per material, so it can be drawn many times as instances cheaply.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MergedPart { geo: THREE.BufferGeometry; mat: THREE.Material }

/** a copy with plain numbers for position, normal and uv only, and always a list of triangles, so any two can be merged */
function plain(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = src.attributes.position.count;
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2]] as const) {
    const a = src.attributes[k], to = new Float32Array(n * size);
    if (a) for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) to[i * size + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(to, size));
  }
  g.setIndex(new THREE.BufferAttribute(src.index ? Uint32Array.from(src.index.array) : Uint32Array.from({ length: n }, (_, i) => i), 1));
  if (!src.attributes.normal) g.computeVertexNormals();
  for (const x of src.groups) g.addGroup(x.start, x.count, x.materialIndex);
  return g;
}

/** Merge every mesh under `root` (optionally filtered) into one geometry per material, in root space. */
export function mergeByMaterial(root: THREE.Object3D, keep: (m: THREE.Mesh) => boolean = () => true): MergedPart[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !keep(m)) return;
    const mats = ([] as THREE.Material[]).concat(m.material);
    const base = plain(m.geometry);
    base.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    if (mats.length === 1 || !base.groups.length) {
      const list = byMat.get(mats[0]) ?? [];
      list.push(base);
      byMat.set(mats[0], list);
    } else {
      for (const g of base.groups) {
        const part = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(base.attributes)) part.setAttribute(k, a);
        part.setIndex(new THREE.BufferAttribute(base.index!.array.slice(g.start, g.start + g.count), 1));
        const mat = mats[g.materialIndex ?? 0];
        const list = byMat.get(mat) ?? [];
        list.push(part);
        byMat.set(mat, list);
      }
    }
  });
  const out: MergedPart[] = [];
  for (const [mat, list] of byMat) {
    const geo = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    if (geo) out.push({ geo, mat });
  }
  return out;
}

/** Draw merged parts at many placements: one InstancedMesh per material. */
export function instancesOf(parts: MergedPart[], placements: THREE.Matrix4[]): THREE.InstancedMesh[] {
  return parts.map(({ geo, mat }) => {
    const im = new THREE.InstancedMesh(geo, mat, placements.length);
    placements.forEach((p, i) => im.setMatrixAt(i, p));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    return im;
  });
}

export const place = (x: number, y: number, z: number, ry = 0, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));

/**
 * Fold a prop's still parts together: in every group, the plain meshes that share a material become one. `held` are the
 * parts somebody moves or looks up (anything found in it, however deep), which stay as they are.
 */
export function fold(root: THREE.Object3D, held?: unknown) {
  const keep = new Set<unknown>(), look = (v: unknown, deep: number) => {
    if (!v || typeof v !== 'object' || deep > 4 || v === root) return;
    if ((v as THREE.Object3D).isObject3D) { keep.add(v); return; }
    if (Array.isArray(v) || v instanceof Map || v instanceof Set) for (const x of v.values()) look(x, deep + 1);
    else if (Object.getPrototypeOf(v) === Object.prototype) for (const x of Object.values(v)) look(x, deep + 1);
  };
  look(held, 0);
  const groups: THREE.Object3D[] = [];
  root.traverse((o) => groups.push(o));
  for (const g of groups) {
    const same = new Map<string, THREE.Mesh[]>();
    for (const c of g.children) {
      const m = c as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean };
      if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || m.children.length || keep.has(m) || Array.isArray(m.material) || !m.visible || m.renderOrder) continue;
      m.updateMatrix();
      if (m.matrix.determinant() < 0) continue; // (a mirrored part would come out inside out)
      const k = `${m.material.uuid} ${m.castShadow} ${m.receiveShadow}`;
      same.set(k, [...(same.get(k) ?? []), m]);
    }
    for (const list of same.values()) {
      if (list.length < 2) continue;
      const parts = list.map((m) => plain(m.geometry).applyMatrix4(m.matrix));
      const geo = mergeGeometries(parts);
      if (!geo) continue;
      const one = new THREE.Mesh(geo, list[0].material);
      one.castShadow = list[0].castShadow;
      one.receiveShadow = list[0].receiveShadow;
      one.layers.mask = list[0].layers.mask;
      const shared = new Set<THREE.BufferGeometry>();
      for (const m of list) { g.remove(m); shared.add(m.geometry); }
      shared.forEach((x) => x.dispose());
      g.add(one);
    }
  }
  return root;
}

const placed = (o: THREE.Object3D) => THREE.Object3D.prototype.updateMatrixWorld.bind(o);
/** what isn't on show needn't be worked out either: no matrices for a hidden group (they are caught up when it's shown again) */
export function restsWhenHidden(o: THREE.Object3D) {
  const full = placed(o);
  let was = o.visible;
  o.updateMatrixWorld = (force) => {
    if (o.visible) full(force || !was);
    was = o.visible;
  };
}
/** a group in which nothing ever moves: its places are worked out once (again after `wake`) */
export function standsStill(o: THREE.Object3D) {
  const full = placed(o);
  let done = false;
  o.updateMatrixWorld = (force) => { if (!done || force) full(true); done = true; };
  return () => { done = false; };
}
