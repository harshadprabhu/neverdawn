/**
 * Helpers for the studio props (Blender-built, in models/studio): fold a prop's many parts
 * into one geometry per material, so it can be drawn many times as instances cheaply.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MergedPart { geo: THREE.BufferGeometry; mat: THREE.Material }

/** Merge every mesh under `root` (optionally filtered) into one geometry per material, in root space. */
export function mergeByMaterial(root: THREE.Object3D, keep: (m: THREE.Mesh) => boolean = () => true): MergedPart[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !keep(m)) return;
    const mats = ([] as THREE.Material[]).concat(m.material);
    const base = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    base.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    for (const k of Object.keys(base.attributes)) if (!['position', 'normal', 'uv'].includes(k)) base.deleteAttribute(k);
    if (!base.attributes.uv) base.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(base.attributes.position.count * 2), 2));
    if (!base.attributes.normal) base.computeVertexNormals();
    if (mats.length === 1 || !base.groups.length) {
      const list = byMat.get(mats[0]) ?? [];
      list.push(base);
      byMat.set(mats[0], list);
    } else {
      for (const g of base.groups) {
        const part = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(base.attributes)) {
          const arr = (a.array as Float32Array).slice(g.start * a.itemSize, (g.start + g.count) * a.itemSize);
          part.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize));
        }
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
