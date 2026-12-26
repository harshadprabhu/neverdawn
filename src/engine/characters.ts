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
import { lighter } from './lod';
import { closeLoop } from './motions';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// Stored as JSON-wrapped GLB (see scripts/pack-models.mjs): the page host serves .json, not .glb.
// photo-textured people from Microsoft Rocketbox (MIT licence), men and women alternating
// plus 20 restyled copies of some of them (new clothes, hair, build and height; see assets-src/models/studio/README.md).
// Two people then one restyle, so every quality tier gets a mix.
const RESTYLES: [string, number][] = [['crowd-01', 7], ['crowd-02', 20], ['crowd-03', 37], ['crowd-04', 6], ['crowd-05', 14], ['crowd-07', 32], ['crowd-08', 24], ['crowd-09', 30], ['crowd-10', 18], ['crowd-11', 34], ['crowd-12', 39], ['crowd-13', 0], ['crowd-14', 19], ['crowd-15', 2], ['crowd-16', 3], ['crowd-17', 27], ['crowd-18', 25], ['crowd-19', 15], ['crowd-20', 10], ['crowd-21', 35]];
const ORDER: { file: string; base: number }[] = [];
for (let i = 0, v = 0; i < 40; i++) {
  ORDER.push({ file: `models/people/p${i}.json`, base: i });
  if (i % 2 === 1 && v < RESTYLES.length) {
    const [name, base] = RESTYLES[v++];
    ORDER.push({ file: `models/studio/crowd/${name}.json`, base });
  }
}
export const CROWD_FILES = ORDER.map((o) => o.file);
/** the original person each crowd file is made from (a restyle and its original share a face) */
export const CROWD_BASE = ORDER.map((o) => o.base);
export const DJ_FILE = 'models/studio/djs/studio-dj-01.json';

/** Clip order used everywhere (index = clip id in shaders). */
export const CLIPS = ['Idle', 'Dance (groove)', 'Dance (party bounce)', 'Cheer', 'Clap', 'Wave'] as const;
export const CLIP = { idle: 0, groove: 1, bounce: 2, cheer: 3, clap: 4, wave: 5 };
const BAKE_FPS = 30;

const loader = new GLTFLoader();
// band members are meshopt-compressed (scripts/slim-character.mjs)
loader.setMeshoptDecoder(MeshoptDecoder);
// and decoded off the main thread
if (typeof Worker !== 'undefined') (MeshoptDecoder as unknown as { useWorkers?: (n: number) => void }).useWorkers?.(2);
const cache = new Map<string, Promise<GLTF>>();

const MODEL_CACHE = 'neverdawn-models';

/**
 * Download a model once and keep it in the browser (Cache Storage), keyed by a fingerprint of its
 * bytes: the next visit, or the next time that act is picked, it loads from the device. A model
 * that changes gets a new fingerprint, and the old copy is dropped.
 */
// (a web page in place of a model: the file wasn't there yet when it was asked for, as while a new version goes live)
const isPage = (r: Response) => /text\/html/.test(r.headers.get('content-type') ?? '');
async function cachedFetch(url: string, hash?: string): Promise<Response> {
  if (url.startsWith('file:')) return fetch(url);
  const rel = url.replace(/^\.?\//, '').replace(/^models\//, '');
  const hashes = typeof __MODEL_HASHES__ !== 'undefined' ? __MODEL_HASHES__ : {};
  const version = hash ?? hashes[rel] ? `h=${hash ?? hashes[rel]}` : typeof __BUILD_ID__ !== 'undefined' ? `v=${__BUILD_ID__}` : '';
  const full = version ? `${url}${url.includes('?') ? '&' : '?'}${version}` : url;
  if (typeof caches === 'undefined' || !version) return fetch(full);
  try {
    const cache = await caches.open(MODEL_CACHE);
    const hit = await cache.match(full);
    if (hit && !isPage(hit)) return hit;
    if (hit) await cache.delete(full);
    let res = await fetch(full);
    // never keep a page as a model, and ask past the browser's own copy of it
    if (isPage(res)) res = await fetch(full, { cache: 'reload' });
    if (isPage(res)) throw new Error(`${url}: not found`);
    if (res.ok) {
      await cache.put(full, res.clone());
      // forget older copies of the same model
      const base = new URL(url, location.href).href.split('?')[0];
      const now = new URL(full, location.href).href;
      for (const req of await cache.keys()) if (req.url.split('?')[0] === base && req.url !== now) void cache.delete(req);
    }
    return res;
  } catch {
    return fetch(full);
  }
}

/** plain data kept next to the models (cached the same way) */
export async function modelJson<T>(url: string): Promise<T> {
  const res = await cachedFetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

/** a file that isn't packed with the other models, kept in the browser under the fingerprint given */
export async function modelBytes(url: string, hash: string): Promise<ArrayBuffer> {
  const res = await cachedFetch(url, hash);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.arrayBuffer();
}
/** forget the browser's copy of it (it's damaged) */
export async function dropModel(url: string, hash: string) {
  if (typeof caches !== 'undefined') await (await caches.open(MODEL_CACHE)).delete(`${url}?h=${hash}`);
}

async function fetchGLB(url: string): Promise<ArrayBuffer> {
  const res = await cachedFetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  if (!url.endsWith('.json')) return res.arrayBuffer();
  const { glb } = (await res.json()) as { glb: string };
  // the native decoder where there is one (a few ms for a model), else atob
  const native = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
  if (native) return native(glb).buffer as ArrayBuffer;
  const bin = atob(glb);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/*
 * Turning a model into meshes takes a few hundred milliseconds of main-thread time each. Downloads
 * start at once, but the parsing waits for the entrance (the doors' iris) to finish, then runs at
 * most three models at a time with a frame after each, so the page never freezes for long (their
 * textures decode off the main thread meanwhile, which is why a few run side by side).
 */
let parseGate: Promise<unknown> = Promise.resolve();
const PARALLEL = 3;
let parsing = 0;
const waiting: (() => void)[] = [];
const slot = () => (parsing < PARALLEL ? (parsing++, Promise.resolve()) : new Promise<void>((r) => waiting.push(r)));
const release = () => { const next = waiting.shift(); if (next) next(); else parsing--; };
/** Hold model parsing until `until` settles (the entrance animation). */
export function holdParsing(until: Promise<unknown>) {
  parseGate = until.catch(() => undefined);
}
// a frame's breathing room (with a timer too: a hidden tab gets no animation frames)
export const nextFrame = () =>
  new Promise<void>((r) => {
    const t = setTimeout(r, 60);
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(() => { clearTimeout(t); r(); });
  });

/** a downloaded model into meshes, in turn with the others */
export async function parseModel(bytes: ArrayBuffer): Promise<GLTF> {
  await parseGate;
  await slot();
  try {
    return await new Promise<GLTF>((res, rej) => loader.parse(bytes, '', res, rej));
  } finally {
    await nextFrame();
    release();
  }
}

export function loadGLTF(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    p = fetchGLB(url).then(parseModel);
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
  /** the triangles of the person drawn from a few metres away: about a quarter of them */
  lighter: { body: THREE.BufferAttribute | null; hair: THREE.BufferAttribute | null };
  /** a posable copy for impostor rendering */
  gltf: GLTF;
}

const baked = new WeakMap<GLTF, BakedVariant>();
/** A crowd character's baked dances, baked once per model (a quality change reuses them). */
export function bakedVariant(gltf: GLTF): BakedVariant {
  let v = baked.get(gltf);
  if (!v) baked.set(gltf, (v = bakeVariant(gltf)));
  return v;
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
  const clips = CLIPS.map((n) => closeLoop(byName(n) ?? byName('Dance (groove)') ?? gltf.animations[0]));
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
    lighter: { body: lighter(bodyMesh.geometry, 0.24, 0.02), hair: hairMesh && lighter(hairMesh.geometry, 0.5, 0.04) },
    gltf,
  };
}
