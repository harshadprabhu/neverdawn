/**
 * Realistic characters: loading and animation baking.
 *
 * Characters are CC0 MakeHuman-based humans exported with the open-source ara3d tool
 * (motion-captured dance, cheer, clap and wave clips), simplified for the web by
 * tools/crowdify.mjs. See docs/ASSETS.md.
 *
 * Crowd animation is baked into a "bone texture": for every clip and frame we store each
 * bone's skinning matrix, so thousands of dancers can be skinned on the GPU in a handful of
 * draw calls (three.js cannot instance ordinary skinned meshes).
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Stored as JSON-wrapped GLB (see scripts/pack-models.mjs): the page host serves .json, not .glb.
// photo-textured people from Microsoft Rocketbox (MIT licence), men and women alternating
export const CROWD_FILES = Array.from({ length: 40 }, (_, i) => `models/people/p${i}.json`);
export const DJ_FILE = 'models/dj-nova.json';

/** Clip order used everywhere (index = clip id in shaders). */
export const CLIPS = ['Idle', 'Dance (groove)', 'Dance (party bounce)', 'Cheer', 'Clap', 'Wave'] as const;
export const CLIP = { idle: 0, groove: 1, bounce: 2, cheer: 3, clap: 4, wave: 5 };
const BAKE_FPS = 30;

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();

async function fetchGLB(url: string): Promise<ArrayBuffer> {
  const bust = typeof __BUILD_ID__ !== 'undefined' && !url.startsWith('file:') ? `${url.includes('?') ? '&' : '?'}v=${__BUILD_ID__}` : '';
  const res = await fetch(url + bust);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  if (!url.endsWith('.json')) return res.arrayBuffer();
  const { glb } = (await res.json()) as { glb: string };
  const bin = atob(glb);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function loadGLTF(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    p = fetchGLB(url).then((buf) => new Promise<GLTF>((res, rej) => loader.parse(buf, '', res, rej)));
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return p;
}

export interface BakedVariant {
  body: THREE.BufferGeometry;
  hair: THREE.BufferGeometry | null;
  hairMap: THREE.Texture | null;
  /** photo texture of a scanned-style body, when the model has one (else vertex colours) */
  bodyMap: THREE.Texture | null;
  /** beats each loop was cut to (0 = not beat-cut; fit it to the tempo) */
  clipBeats: number[];
  boneTex: THREE.DataTexture;
  boneCount: number;
  frameStart: number[];
  frameCount: number[];
  clipDuration: number[];
  height: number;
  /** a posable copy for impostor rendering */
  gltf: GLTF;
}

/** Bake every clip of a crowd character into a bone-matrix texture. */
export function bakeVariant(gltf: GLTF): BakedVariant {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const meshes: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  if (!meshes.length) throw new Error('no skinned mesh');
  const bodyMesh = meshes.find((m) => !/hair/i.test((m.material as THREE.Material).name)) ?? meshes[0];
  const hairMesh = meshes.find((m) => /hair/i.test((m.material as THREE.Material).name)) ?? null;
  const skeleton = bodyMesh.skeleton;
  const nb = skeleton.bones.length;
  const mixer = new THREE.AnimationMixer(root);

  // a clip named "Dance (groove)|8" loops over exactly eight beats of its own dance
  const byName = (n: string) => gltf.animations.find((a) => a.name === n || a.name.startsWith(n + '|'));
  const clips = CLIPS.map((n) => byName(n) ?? byName('Dance (groove)') ?? gltf.animations[0]);
  const clipBeats = clips.map((c) => +(c.name.split('|')[1] ?? 0));
  const frameStart: number[] = [];
  const frameCount: number[] = [];
  const clipDuration: number[] = [];
  let total = 0;
  for (const c of clips) {
    const n = Math.max(8, Math.min(72, Math.round(c.duration * BAKE_FPS)));
    frameStart.push(total);
    frameCount.push(n);
    clipDuration.push(c.duration);
    total += n;
  }
  const data = new Float32Array(nb * 4 * 4 * total);
  const m = new THREE.Matrix4();
  const meshWorld = bodyMesh.matrixWorld.clone();
  const bindInv = bodyMesh.bindMatrixInverse;
  const bind = bodyMesh.bindMatrix;
  clips.forEach((clip, ci) => {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip);
    action.reset().play();
    for (let f = 0; f < frameCount[ci]; f++) {
      action.time = (f / frameCount[ci]) * clip.duration;
      mixer.update(0);
      root.updateMatrixWorld(true);
      const row = frameStart[ci] + f;
      for (let b = 0; b < nb; b++) {
        // world-space skinning matrix: mesh world × bind⁻¹ × bone world × boneInverse × bind
        m.multiplyMatrices(skeleton.bones[b].matrixWorld, skeleton.boneInverses[b]);
        m.premultiply(bindInv).multiply(bind).premultiply(meshWorld);
        data.set(m.elements, (row * nb + b) * 16);
      }
    }
  });
  mixer.stopAllAction();
  const boneTex = new THREE.DataTexture(data, nb * 4, total, THREE.RGBAFormat, THREE.FloatType);
  boneTex.minFilter = boneTex.magFilter = THREE.NearestFilter;
  boneTex.needsUpdate = true;

  const box = new THREE.Box3().setFromObject(root);
  const hairMat = hairMesh?.material as THREE.MeshStandardMaterial | undefined;
  return {
    body: bodyMesh.geometry,
    hair: hairMesh?.geometry ?? null,
    hairMap: hairMat?.map ?? null,
    bodyMap: (bodyMesh.material as THREE.MeshStandardMaterial).map ?? null,
    clipBeats,
    boneTex,
    boneCount: nb,
    frameStart,
    frameCount,
    clipDuration,
    height: box.max.y - box.min.y,
    gltf,
  };
}
