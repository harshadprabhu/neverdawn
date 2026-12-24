/**
 * An artist's own performer in place of the show's stand-in: who may be shown is decided when the site is built
 * (scripts/performers/pack.ts), and once more by the date here. The model is never altered: it wears Neverdawn's
 * skeleton, so the same dancing, instruments and microphones fit, and its face plays the song's words with its own
 * expressions. Whatever goes wrong, the stand-in goes on.
 */
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { QualityLevel } from "../config/quality";
import { dropModel, modelBytes, parseModel } from "../engine/characters";
import type { Mood } from "../engine/Face";
import { roundBody } from "../engine/smooth";
import { MorphFace } from "./MorphFace";
import { enrichMaterials } from "./materials";
import { nearest, profileFor } from "./profiles";
import type { Cast, CastEntry } from "./types";

const CAST: Cast = typeof __PERFORMERS__ !== "undefined" ? __PERFORMERS__ : {};
/** ?performer=em-vox puts the neutral test performer in that place; the live site doesn't carry it */
const tried = typeof location !== "undefined" ? (new URLSearchParams(location.search).get("performer") ?? "").split(",") : [];

/** who may stand in this place today, or null: the show's own model. A licence that has run out ends by itself */
export function castFor(id: string, cast = CAST, today = new Date().toISOString().slice(0, 10), test = tried): CastEntry | null {
  const own = cast[id];
  if (own && (!own.until || own.until >= today)) return own;
  return (test.includes(id) && cast.test) || null;
}

/** one artist's loaded model; everyone on stage gets a copy that shares it */
export class OwnPerformer {
  private users = 0;
  /** the middle of the lips, from the Head joint */
  private readonly lips: THREE.Vector3;
  constructor(private readonly entry: CastEntry, root: THREE.Object3D) { this.lips = findLips(root, entry); }

  /** on a fresh copy, in the resting pose, before any clip plays */
  wear(model: THREE.Object3D, seed: number, mood: Mood | undefined, anisotropy: number) {
    this.users++;
    const pictures = new Set<THREE.Texture>();
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false;
      for (const mat of [m.material].flat()) for (const v of Object.values(mat)) if ((v as THREE.Texture | null)?.isTexture) pictures.add(v as THREE.Texture);
    });
    for (const t of pictures) if (t.anisotropy !== anisotropy) { t.anisotropy = anisotropy; t.needsUpdate = true; }
    const lips = new THREE.Object3D();
    lips.name = "Mouth";
    lips.position.copy(this.lips);
    model.getObjectByName("Head")!.add(lips);
    let gone = false;
    return {
      face: new MorphFace(model, this.entry, seed, mood), lips,
      // their large pictures leave the graphics card with them (and go back up if they return)
      dispose: () => {
        if (gone) return;
        gone = true;
        if (--this.users) return;
        for (const t of pictures) t.dispose();
        model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); for (const mat of [m.material].flat()) mat.dispose(); } });
      }
    };
  }
}
export const ownOf = (g: GLTF): OwnPerformer | undefined => g.userData.own as OwnPerformer | undefined;

/** the model for a place on stage, or null when it is the stand-in's. Never throws */
export async function loadOwn(id: string, quality: QualityLevel, front = true): Promise<GLTF | null> {
  const entry = castFor(id);
  if (!entry) return null;
  try {
    const f = entry.files[nearest(entry.files, profileFor(quality, front))!]!, url = `models/performers/${entry.folder}/${f.file}`;
    const bytes = await modelBytes(url, f.sha256.slice(0, 12));
    // the file that was approved is the file that's shown (browsers offer this on https and localhost)
    if (globalThis.crypto?.subtle && (await sha256(bytes)) !== f.sha256) { await dropModel(url, f.sha256.slice(0, 12)); throw new Error("this isn't the approved file (the checksum differs)"); }
    const g = await parseModel(bytes);
    g.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial) m.envMapIntensity = 0.8; });
    if (entry === CAST.test) mannequin(g.scene);
    else if (quality !== "low") enrichMaterials(g.scene);
    g.animations = []; // everyone on this stage moves with the show's own clips
    g.userData.own = new OwnPerformer(entry, g.scene);
    return g;
  } catch (e) {
    console.error(`${id}: their own model could not load, the stand-in goes on.`, e);
    return null;
  }
}
const sha256 = async (b: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join("");

/** The test performer is nobody, and looks it: a plain grey shop-window figure, so no one is taken for a real person. */
function mannequin(root: THREE.Object3D) {
  const grey = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0, envMapIntensity: 0.8 });
  const body = grey("#a9adb3"), clothes = grey("#5b6068");
  root.traverse(roundBody); // (in the same coarse clothes as the stand-ins)
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    const old = m.material as THREE.MeshStandardMaterial, worn = old.name === "Clothes";
    m.material = worn ? clothes : body;
    if (worn) clothes.normalMap = old.normalMap; // (the folds)
    old.map?.dispose();
    old.dispose();
  });
}

/** Where the lips meet: the middle of what a pout moves, brought to the front of it. */
export function findLips(root: THREE.Object3D, entry: Pick<CastEntry, "facialMorphs">): THREE.Vector3 {
  root.updateMatrixWorld(true);
  const head = root.getObjectByName("Head")!, way = entry.facialMorphs === "arkit" ? "mouthPucker" : entry.facialMorphs.mouthPucker, name = typeof way === "string" ? way : way?.[0]?.target;
  const sum = new THREE.Vector3(), p = new THREE.Vector3(), d = new THREE.Vector3();
  let weight = 0, front = -Infinity, best = 0;
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh, i = name === undefined ? undefined : m.morphTargetDictionary?.[name], move = i === undefined ? undefined : m.geometry.morphAttributes.position?.[i], at = m.geometry?.attributes.position;
    if (!move || !at || at.count < best) return; // (the skin is the mesh with the most points)
    best = at.count; weight = 0; front = -Infinity; sum.set(0, 0, 0);
    const far: [THREE.Vector3, number][] = [];
    let most = 0;
    for (let k = 0; k < move.count; k++) {
      d.fromBufferAttribute(move as THREE.BufferAttribute, k);
      if (!m.geometry.morphTargetsRelative) d.sub(p.fromBufferAttribute(at, k));
      const l = d.lengthSq();
      most = Math.max(most, l);
      if (l > 0) far.push([m.getVertexPosition(k, new THREE.Vector3()).applyMatrix4(m.matrixWorld), l]);
    }
    for (const [v, l] of far) if (l > most * 0.25) { sum.addScaledVector(v, l); weight += l; front = Math.max(front, v.z); }
  });
  if (!weight) return head.worldToLocal(head.getWorldPosition(p).add(d.set(0, 0.03, 0.12)));
  return head.worldToLocal(sum.divideScalar(weight).setZ(front));
}
