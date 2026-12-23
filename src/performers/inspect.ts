import * as THREE from "three";
import type { PerformerManifest } from "./types";
import type { Issue } from "./validate";
import { deviceProfiles, type DeviceProfileName } from "./profiles";
import { EXPRESSIONS, type Expression } from "./expressions";
import skeleton from "./skeleton.json";

export interface MorphInfo { name: string; /** farthest any point goes, metres */ travel: number; /** where it happens: + is the performer's own left */ side: number; wayY: number }
export interface MeshInfo { name: string; triangles: number; skinned: boolean; uv: boolean; normals: boolean; material: string; morphs: MorphInfo[]; badWeights: number }
export interface TextureInfo { name: string; use: string; width: number; height: number }
export interface ClipInfo { name: string; seconds: number; tracks: number; lost: number }

/** Everything measurable about a file, and what's wrong with it. A clean report is technical, never permission. */
export interface PerformerAssetReport {
  performerId: string;
  profile: DeviceProfileName;
  bytes: number;
  triangles: number;
  meshes: MeshInfo[];
  materials: string[];
  textures: TextureInfo[];
  bones: string[];
  clips: ClipInfo[];
  morphNames: string[];
  mappedExpressions: number;
  /** resting pose, metres */
  bounds: { min: [number, number, number]; max: [number, number, number] };
  issues: Issue[];
}

/**
 * The shared body (skeleton.json, taken from the neutral test performer): each bone's parent and how it's turned at
 * rest. Everyone's movement is played on it, so a bone turned another way would twist the performer. Lengths are free.
 */
const SKELETON = skeleton as unknown as Record<string, [string, number, number, number, number]>;

export function inspectPerformer(root: THREE.Object3D, animations: THREE.AnimationClip[], manifest: PerformerManifest, profile: DeviceProfileName, bytes: number): PerformerAssetReport {
  root.updateMatrixWorld(true);
  const meshes: MeshInfo[] = [], textures = new Map<THREE.Texture, TextureInfo>(), materials = new Set<string>(), bones = new Map<string, THREE.Object3D>(), nodes = new Set<string>(), box = new THREE.Box3();
  root.traverse((o) => {
    nodes.add(o.name);
    if ((o as THREE.Bone).isBone) bones.set(o.name, o);
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isMesh) return;
    const g = mesh.geometry, list = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.Material[];
    for (const m of list) {
      materials.add(m.name || "(no name)");
      for (const [use, v] of Object.entries(m)) if ((v as THREE.Texture | null)?.isTexture) { const t = v as THREE.Texture, i = t.image as { width?: number; height?: number } | null; textures.set(t, { name: t.name, use, width: i?.width ?? 0, height: i?.height ?? 0 }); }
    }
    box.union(new THREE.Box3().setFromObject(mesh, true));
    meshes.push({
      name: mesh.name, triangles: (g.index?.count ?? g.attributes.position.count) / 3, skinned: !!mesh.isSkinnedMesh, uv: !!g.attributes.uv, normals: !!g.attributes.normal,
      material: list.map((m) => m.name || "(no name)").join(", "), morphs: morphsOf(mesh), badWeights: badWeights(g)
    });
  });

  const clips = animations.map((c) => ({ name: c.name, seconds: c.duration, tracks: c.tracks.length, lost: c.tracks.filter((t) => !nodes.has(THREE.PropertyBinding.parseTrackName(t.name).nodeName)).length }));
  const morphNames = [...new Set(meshes.flatMap((m) => m.morphs.map((x) => x.name)))].sort();
  const mapped = mapping(manifest);
  const report: PerformerAssetReport = {
    performerId: manifest.id, profile, bytes, triangles: meshes.reduce((s, m) => s + m.triangles, 0), meshes, materials: [...materials], textures: [...textures.values()], bones: [...bones.keys()], clips, morphNames,
    mappedExpressions: [...mapped.values()].filter((t) => t.every((n) => morphNames.includes(n))).length,
    bounds: { min: box.min.toArray() as [number, number, number], max: box.max.toArray() as [number, number, number] }, issues: []
  };
  report.issues = check(report, manifest, mapped, bones);
  return report;
}

const mapping = (m: PerformerManifest) => new Map<Expression, string[]>(m.facialMorphs === "arkit" ? EXPRESSIONS.map((e) => [e, [e]]) : Object.entries(m.facialMorphs).map(([e, t]) => [e as Expression, typeof t === "string" ? [t] : t.map((x) => x.target)]));

function morphsOf(mesh: THREE.Mesh): MorphInfo[] {
  const g = mesh.geometry, list = g.morphAttributes.position ?? [], p = g.attributes.position, v = new THREE.Vector3(), at = new THREE.Vector3(), out: MorphInfo[] = [];
  // a compressed mesh keeps its size in the bones or the node: one matrix is enough, heads aren't bent at rest
  const skin = mesh as THREE.SkinnedMesh, place = new THREE.Matrix4().copy(mesh.matrixWorld);
  if (skin.isSkinnedMesh && skin.skeleton.bones.length) {
    const b = (g.attributes.skinIndex as THREE.BufferAttribute).getX(0);
    place.copy(skin.skeleton.bones[b].matrixWorld).multiply(skin.skeleton.boneInverses[b]).multiply(skin.bindMatrix);
  }
  const turn = new THREE.Matrix3().setFromMatrix4(place);
  for (const [name, i] of Object.entries(mesh.morphTargetDictionary ?? {})) {
    const d = list[i];
    let travel = 0, sum = 0, side = 0, wayY = 0;
    for (let k = 0; d && k < d.count; k++) {
      v.fromBufferAttribute(d as THREE.BufferAttribute, k);
      if (!g.morphTargetsRelative) v.sub(at.fromBufferAttribute(p, k));
      v.applyMatrix3(turn);
      const l = v.length();
      if (!(l < Infinity)) { travel = NaN; break; }
      if (l < 1e-6) continue;
      at.fromBufferAttribute(p, k).applyMatrix4(place);
      travel = Math.max(travel, l); sum += l; side += at.x * l; wayY += v.y;
    }
    out.push({ name, travel, side: sum ? side / sum : 0, wayY });
  }
  return out;
}
function badWeights(g: THREE.BufferGeometry): number {
  const w = g.attributes.skinWeight;
  let bad = 0;
  for (let i = 0; w && i < w.count; i++) if (Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) > 0.02) bad++;
  return bad;
}

function check(r: PerformerAssetReport, manifest: PerformerManifest, mapped: Map<Expression, string[]>, bones: Map<string, THREE.Object3D>): Issue[] {
  const out: Issue[] = [], budget = deviceProfiles[r.profile].budget;
  const say = (level: Issue["level"], code: string, text: string) => void out.push({ level, code, text });
  const mm = (x: number) => `${(x * 1000).toFixed(x < 0.01 ? 2 : 0)} mm`;
  if (!r.meshes.length) { say("error", "no-mesh", "There are no meshes in the file."); return out; }

  // weight
  if (r.triangles > budget.triangles) say("error", "too-many-triangles", `${r.triangles} triangles; ${r.profile} allows ${budget.triangles}.`);
  if (r.bytes > budget.bytes) say("error", "too-big", `${(r.bytes / 1e6).toFixed(1)} MB; ${r.profile} allows ${budget.bytes / 1e6} MB.`);
  for (const t of r.textures) {
    if (Math.max(t.width, t.height) > budget.texture) say("error", "texture-big", `Texture ${t.use} is ${t.width} × ${t.height}; ${r.profile} allows ${budget.texture}.`);
    if ([t.width, t.height].some((x) => x & (x - 1))) say("warning", "texture-size", `Texture ${t.use} is ${t.width} × ${t.height}: powers of two stay sharper from afar.`);
  }

  // size, place and direction, standing at rest
  const { min, max } = r.bounds, tall = max[1] - min[1];
  if (tall < 1.2 || tall > 2.4) say("error", "scale", `The performer is ${tall.toFixed(2)} m tall: is the file in metres?`);
  if (Math.abs(min[1]) > 0.06) say("error", "ground", `The feet are ${mm(Math.abs(min[1]))} ${min[1] > 0 ? "above" : "below"} the ground (y = 0).`);
  if (Math.abs(min[0] + max[0]) / 2 > 0.1) say("warning", "centre", "The performer doesn't stand on x = 0.");

  // skeleton
  if (!r.meshes.some((m) => m.skinned)) say("error", "no-skin", "Nothing is bound to a skeleton: the performer can't move.");
  const missing = Object.keys(SKELETON).filter((n) => !bones.has(n)), turned: string[] = [];
  if (missing.length) say("error", "bones", `Bones missing: ${missing.join(", ")}.`);
  for (const [name, [parent, ...rest]] of Object.entries(SKELETON)) {
    const bone = bones.get(name);
    if (!bone || missing.includes(parent)) continue;
    if (parent && bone.parent?.name !== parent) say("error", "bone-order", `${name} has to hang from ${parent}.`);
    const angle = THREE.MathUtils.radToDeg(bone.getWorldQuaternion(new THREE.Quaternion()).angleTo(new THREE.Quaternion(...rest).normalize()));
    if (angle > 5) turned.push(`${name} ${angle.toFixed(0)}°`);
  }
  if (turned.length) say("error", "bone-turn", `Bones turned another way at rest than in the shared skeleton: ${turned.join(", ")}.`);
  for (const m of r.meshes) {
    if (!m.uv) say("error", "no-uv", `"${m.name}" has no UVs.`);
    if (!m.normals) say("warning", "no-normals", `"${m.name}" has no normals.`);
    if (m.badWeights) say("error", "weights", `"${m.name}": the bone weights of ${m.badWeights} points don't add up to 1.`);
  }
  if (!r.materials.some((m) => /skin/i.test(m))) say("warning", "materials", 'No material is called "skin": the skin will be lit like plastic.');

  // face
  const morphs = r.meshes.flatMap((m) => m.morphs), feet = new Map<string, MorphInfo>();
  for (const m of morphs) { const had = feet.get(m.name); if (!had || m.travel > had.travel || Number.isNaN(m.travel)) feet.set(m.name, m); }
  const lost = [...mapped].filter(([, names]) => names.some((n) => !feet.has(n))).map(([e]) => e);
  if (lost.length) say("error", "morph-missing", `Mapped expressions without a morph target: ${lost.join(", ")}.`);
  const without = EXPRESSIONS.filter((e) => !mapped.has(e));
  if (without.length) say("warning", "morph-unmapped", `${without.length} of the 52 expressions aren't mapped: ${without.join(", ")}.`);
  for (const [e, names] of mapped) for (const n of names) {
    const m = feet.get(n);
    if (!m) continue;
    if (Number.isNaN(m.travel)) say("error", "morph-broken", `"${n}" has points that aren't numbers.`);
    else if (m.travel < 0.0001) say("error", "morph-still", `"${n}" moves nothing.`);
    else if (m.travel > 0.08) say("error", "morph-far", `"${n}" moves a point ${mm(m.travel)}.`);
    else if (names.length === 1 && !/^(jaw|mouth)(Left|Right)$/.test(e)) {
      const side = e.endsWith("Left") ? 1 : e.endsWith("Right") ? -1 : 0;
      if (side && m.side * side < 0.002) say("error", "morph-side", `"${n}" (${e}) moves the wrong half of the face: Left is the performer's own left.`);
      if (e === "jawOpen" && m.wayY >= 0) say("error", "morph-wrong", `"${n}" (jawOpen) doesn't lower the jaw.`);
    }
  }

  // clips
  for (const [motion, name] of Object.entries(manifest.animations ?? {})) if (!r.clips.some((c) => c.name === name)) say("error", "clip-missing", `The clip "${name}" for "${motion}" isn't in the file.`);
  for (const c of r.clips) {
    if (!(c.seconds > 0.1)) say("error", "clip-empty", `The clip "${c.name}" lasts ${c.seconds.toFixed(2)} s.`);
    if (c.lost) say("error", "clip-lost", `${c.lost} tracks of "${c.name}" move something that isn't in the file.`);
  }
  return out;
}
