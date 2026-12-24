/**
 * Rounder people: every triangle of a body becomes four, and the new points are laid on the curve its normals
 * describe instead of on the flat triangle, so heads, jaws and shoulders lose their corners. Skin weights and
 * the picture go along. The result is kept, as several shows use the same person.
 */
import * as THREE from 'three';

const done = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function smoothed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const known = done.get(g);
  if (known) return known;
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  if (!g.index || !pos || !nor || !uv || !si || !sw || g.getAttribute('tangent')) return g;
  const n = pos.count, idx = g.index.array;
  const P: number[] = [], N: number[] = [], U: number[] = [], J: number[] = [], W: number[] = [];
  const v = new THREE.Vector3();
  // whatever else the points carry (some people have painted colours) is blended too
  const extra = Object.entries(g.attributes).filter(([k]) => !['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)).map(([name, a]) => ({ name, size: a.itemSize, data: Array.from({ length: n * a.itemSize }, (_, i) => a.getComponent(Math.floor(i / a.itemSize), i % a.itemSize)) }));
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i); P.push(v.x, v.y, v.z);
    v.fromBufferAttribute(nor, i).normalize(); N.push(v.x, v.y, v.z);
    U.push(uv.getX(i), uv.getY(i));
    J.push(si.getX(i), si.getY(i), si.getZ(i), si.getW(i));
    W.push(sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i));
  }
  // points that sit together (where the picture has a seam) must bend alike, or a gap opens between them
  const at = new Map<string, number>(), same = new Int32Array(n), bend = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const key = `${P[i * 3].toFixed(5)},${P[i * 3 + 1].toFixed(5)},${P[i * 3 + 2].toFixed(5)}`, first = at.get(key) ?? i;
    if (first === i) at.set(key, i);
    same[i] = first;
    for (let c = 0; c < 3; c++) bend[first * 3 + c] += N[i * 3 + c];
  }
  for (let i = 0; i < n; i++) if (same[i] === i) {
    const l = Math.hypot(bend[i * 3], bend[i * 3 + 1], bend[i * 3 + 2]);
    for (let c = 0; c < 3; c++) bend[i * 3 + c] = l > 0.3 ? bend[i * 3 + c] / l : 0;
  }
  const middle = new Map<number, number>(), bone = new Array<number>(8).fill(0), share = new Array<number>(8).fill(0);
  const mid = (a: number, b: number) => {
    const key = a < b ? a * n + b : b * n + a, old = middle.get(key);
    if (old !== undefined) return old;
    const m = P.length / 3, A = same[a] * 3, B = same[b] * 3;
    let wa = 0, wb = 0;
    for (let c = 0; c < 3; c++) { const d = P[b * 3 + c] - P[a * 3 + c]; wa += d * bend[A + c]; wb -= d * bend[B + c]; }
    for (let c = 0; c < 3; c++) P.push((P[a * 3 + c] + P[b * 3 + c]) / 2 - (wa * bend[A + c] + wb * bend[B + c]) / 8);
    v.set(N[a * 3] + N[b * 3], N[a * 3 + 1] + N[b * 3 + 1], N[a * 3 + 2] + N[b * 3 + 2]).normalize();
    N.push(v.x, v.y, v.z);
    U.push((U[a * 2] + U[b * 2]) / 2, (U[a * 2 + 1] + U[b * 2 + 1]) / 2);
    for (const e of extra) for (let c = 0; c < e.size; c++) e.data.push((e.data[a * e.size + c] + e.data[b * e.size + c]) / 2);
    // the four bones that hold the two points most
    let held = 0;
    for (let k = 0; k < 8; k++) {
      const from = (k < 4 ? a : b) * 4 + (k & 3), w = W[from], j = J[from];
      if (!(w > 0)) continue;
      let i = 0;
      while (i < held && bone[i] !== j) i++;
      if (i === held) { bone[held] = j; share[held++] = w; } else share[i] += w;
    }
    for (let i = 1; i < held; i++) for (let k = i; k > 0 && share[k] > share[k - 1]; k--) { const w = share[k], j = bone[k]; share[k] = share[k - 1]; bone[k] = bone[k - 1]; share[k - 1] = w; bone[k - 1] = j; }
    let all = 0;
    for (let c = 0; c < 4 && c < held; c++) all += share[c];
    for (let c = 0; c < 4; c++) { J.push(c < held ? bone[c] : 0); W.push(c < held ? share[c] / (all || 1) : 0); }
    middle.set(key, m);
    return m;
  };
  const out: number[] = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  r.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  r.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  r.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(J, 4));
  r.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
  for (const e of extra) r.setAttribute(e.name, new THREE.Float32BufferAttribute(e.data, e.size));
  r.setIndex(out);
  done.set(g, r);
  return r;
}

/** the head and the whole body of someone on stage, without corners */
export function roundBody(o: THREE.Object3D) {
  const m = o as THREE.SkinnedMesh;
  if (m.isSkinnedMesh && ['Face', 'Clothes'].includes((m.material as THREE.Material).name)) m.geometry = smoothed(m.geometry);
}
