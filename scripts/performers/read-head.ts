/** opens a head (.glb) and measures it the way check.ts wants it: at rest, in metres */
import fs from 'node:fs';
import { NodeIO, type Document, type Node, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { roleOf } from '../../src/performer/contract';
import type { HeadFile, HeadMesh } from '../../src/performer/check';

type M4 = number[];
const mul = (a: M4, b: M4) => { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let l = 0; l < 4; l++) for (let k = 0; k < 4; k++) r[c * 4 + l] += a[k * 4 + l] * b[c * 4 + k]; return r; };
export async function io() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}
export async function readHead(path: string): Promise<HeadFile> {
  return measure(await (await io()).read(path), fs.statSync(path).size);
}
export function measure(doc: Document, bytes: number): HeadFile {
  const meshes: HeadMesh[] = [], joints = new Set<string>();
  for (const s of doc.getRoot().listSkins()) for (const j of s.listJoints()) joints.add(j.getName());
  for (const node of doc.getRoot().listNodes()) for (const prim of node.getMesh()?.listPrimitives() ?? []) meshes.push(read(node, prim));
  return { bytes, joints: [...joints], meshes };
}
function read(node: Node, prim: Primitive): HeadMesh {
  const skin = node.getSkin(), pos = prim.getAttribute('POSITION')!, n = pos.getCount();
  const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
  const world = node.getWorldMatrix() as M4;
  const mats = skin?.listJoints().map((j, i) => mul(j.getWorldMatrix() as M4, skin.getInverseBindMatrices()!.getElement(i, []) as M4));
  const targets = prim.listTargets(), names = (node.getMesh()!.getExtras().targetNames as string[] | undefined) ?? [];
  const shapes = targets.map((t, i) => ({ raw: names[i] ?? t.getName() ?? `shape ${i}`, delta: new Float32Array(n * 3), at: t.getAttribute('POSITION') }));
  const positions = new Float32Array(n * 3), held = new Set<string>();
  let weightError = 0;
  const p: number[] = [], j: number[] = [], w: number[] = [], d: number[] = [];
  for (let i = 0; i < n; i++) {
    pos.getElement(i, p);
    let m = world;
    if (mats && J && W) {
      J.getElement(i, j); W.getElement(i, w);
      m = new Array(16).fill(0);
      let sum = 0;
      for (let k = 0; k < 4; k++) if (w[k] > 0) { sum += w[k]; if (w[k] > 0.01) held.add(skin!.listJoints()[j[k]].getName()); for (let x = 0; x < 16; x++) m[x] += mats[j[k]][x] * w[k]; }
      weightError = Math.max(weightError, Math.abs(sum - 1));
      if (sum > 0) m = m.map((x) => x / sum);
    }
    for (let c = 0; c < 3; c++) positions[i * 3 + c] = m[c] * p[0] + m[4 + c] * p[1] + m[8 + c] * p[2] + m[12 + c];
    for (const s of shapes) if (s.at) { s.at.getElement(i, d); for (let c = 0; c < 3; c++) s.delta[i * 3 + c] = m[c] * d[0] + m[4 + c] * d[1] + m[8 + c] * d[2]; }
  }
  const mat = prim.getMaterial(), size = (t: { getSize(): number[] | null } | null | undefined) => (t?.getSize() as [number, number] | null | undefined) ?? undefined;
  return {
    name: node.getName(), role: roleOf(node.getName()) ?? roleOf(node.getMesh()!.getName()), positions,
    indices: prim.getIndices()?.getArray() ?? Uint32Array.from({ length: n }, (_, i) => i),
    shapes: shapes.map(({ raw, delta }) => ({ raw, delta })), joints: skin ? [...held] : null, weightError,
    pictures: { color: size(mat?.getBaseColorTexture()), normal: size(mat?.getNormalTexture()), roughness: size(mat?.getMetallicRoughnessTexture()) },
  };
}
/** where the Head joint is at rest */
export function headJoint(doc: Document): [number, number, number] {
  const j = doc.getRoot().listNodes().find((x) => x.getName() === 'Head');
  return (j?.getWorldTranslation() ?? [0, 0, 0]) as [number, number, number];
}
