/**
 * Writes the resting head of a finished performer as plain numbers (metres, y up, facing +z), for expressions.py.
 *   node scripts/people/dump-head.mjs PERFORMER.glb OUT.json
 */
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const [, , src, out] = process.argv;
await MeshoptDecoder.ready;
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(src);
const mul = (a, b) => { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) for (let k = 0; k < 4; k++) r[c * 4 + l] += a[k * 4 + l] * b[c * 4 + k]; return r; };
const on = (m, p) => [0, 1, 2].map((l) => m[l] * p[0] + m[4 + l] * p[1] + m[8 + l] * p[2] + m[12 + l]);
for (const node of doc.getRoot().listNodes()) {
  const skin = node.getSkin(), prim = node.getMesh()?.listPrimitives().find((p) => p.getMaterial()?.getName() === 'Face');
  if (!skin || !prim) continue;
  const joints = skin.listJoints(), ibm = skin.getInverseBindMatrices();
  const mats = joints.map((j, i) => mul(j.getWorldMatrix(), ibm.getElement(i, [])));
  const at = (n) => prim.getAttribute(n), n = at('POSITION').getCount(), P = [], U = [], B = [];
  for (let i = 0; i < n; i++) {
    const p = at('POSITION').getElement(i, []), j = at('JOINTS_0').getElement(i, []), w = at('WEIGHTS_0').getElement(i, []), q = [0, 0, 0], named = {};
    for (let k = 0; k < 4; k++) if (w[k] > 0) { on(mats[j[k]], p).forEach((x, c) => (q[c] += x * w[k])); named[joints[j[k]].getName()] = +(((named[joints[j[k]].getName()] ?? 0) + w[k]).toFixed(3)); }
    P.push(q.map((x) => +x.toFixed(6)));
    U.push(at('TEXCOORD_0').getElement(i, []).map((x) => +x.toFixed(5)));
    B.push(named);
  }
  const bones = Object.fromEntries(joints.filter((j) => /^(Face_|Jaw|Head|Neck)/.test(j.getName())).map((j) => [j.getName(), j.getWorldTranslation().map((x) => +x.toFixed(5))]));
  writeFileSync(out, JSON.stringify({ P, U, B, I: [...prim.getIndices().getArray()], bones }));
  console.log(out, n, 'points', Object.keys(bones).length, 'bones');
}
