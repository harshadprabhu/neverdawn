/**
 * The same model with fewer triangles, for people and boxes further away. Worked out once as a model arrives (a few
 * milliseconds): only the list of triangles is new, the points and pictures are shared with the full one.
 */
import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

let ready = false;
/** wait for this once, before the first lighter() */
export const lodReady: Promise<void> = MeshoptSimplifier.supported ? MeshoptSimplifier.ready.then(() => { ready = true; }, () => undefined) : Promise.resolve();

/**
 * The triangles of `geo` brought down to about `share` of them, never moving the surface more than `off` of the model's size.
 * A browser that can't work it out gets the full list.
 */
export function lighter(geo: THREE.BufferGeometry, share: number, off = 0.02): THREE.BufferAttribute | null {
  const at = geo.attributes.position, index = geo.index;
  if (!ready || !index || index.count < 300) return index;
  const p = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) { p[i * 3] = at.getX(i); p[i * 3 + 1] = at.getY(i); p[i * 3 + 2] = at.getZ(i); }
  const want = Math.floor((index.count * share) / 3) * 3;
  const [less] = MeshoptSimplifier.simplify(new Uint32Array(index.array), p, 3, want, off, ['Prune']);
  if (!less.length || less.length >= index.count) return index;
  return new THREE.BufferAttribute(at.count < 65536 ? new Uint16Array(less) : less, 1);
}
