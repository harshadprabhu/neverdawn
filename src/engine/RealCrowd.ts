/**
 * The realistic crowd, in two tiers:
 *
 *  NEAR  real 3D people (13 different characters) skinned on the GPU from baked bone
 *        textures: two draw calls per character type however many dancers there are.
 *        Each dancer has its own position, facing, size, tempo, phase and choice of clip.
 *  FAR   "impostors": the same characters pre-rendered at load time into a sprite atlas
 *        (front and back views, several dance frames) and drawn as camera-facing cards, so
 *        the field fills to the horizon even on phones.
 *
 * What everyone does follows the music analysis: idle and groove when it's calm, bounce
 * and clap in the groove, clap and wave in a build-up, cheering on a drop, slow waving in
 * a breakdown. Changes cross-fade.
 */
import * as THREE from 'three';
import type { AudioFeatures } from '../audio/Analyzer';
import { bakedVariant, CLIPS, type BakedVariant } from './characters';
import { FOH } from './Grounds';
import { GLSL_FOG, GLSL_POOLS, type Show } from './show';
import { STAGE } from './Stage';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

const NCLIP = CLIPS.length;
// mood ids: 0 calm, 1 groove, 2 build, 3 drop, 4 breakdown
/** how much they jump now (one number for near and far) */
const HOP = { value: 0 };
const moodOf = (s: AudioFeatures['state']) => (s === 'drop' ? 3 : s === 'build' ? 2 : s === 'breakdown' ? 4 : s === 'groove' ? 1 : 0);

const PARS_VERTEX = /* glsl */ `
uniform sampler2D uBoneTex;
uniform int uBones;
uniform int uFrameStart[${NCLIP}];
uniform int uFrameCount[${NCLIP}];
uniform float uClipBeats[${NCLIP}];
uniform float uBeatTime;
uniform int uMoodA; uniform int uMoodB; uniform float uMoodMix; uniform float uWallTime;
uniform int uForceClip; uniform int uForceFrame;
attribute vec4 skinIndex; attribute vec4 skinWeight;
attribute vec4 iPos;   // x, z, facing, scale
attribute vec4 iAnim;  // clip choice hash, phase (beats), tempo, energy bias
varying vec3 vWorldP;
varying float vFacingCam;
// mood 0 is no music (paused, not started): everyone stands and sways. With music nobody idles.
int clipFor(int mood, float h){
  if (mood == 0) return 0;
  if (mood == 1) return h < 0.62 ? 1 : (h < 0.9 ? 2 : 4);
  if (mood == 2) return h < 0.4 ? 1 : (h < 0.78 ? 2 : 4);
  if (mood == 3) return h < 0.5 ? 3 : (h < 0.82 ? 2 : 5);
  return h < 0.45 ? 5 : (h < 0.8 ? 1 : 4);
}
mat4 boneAt(int row, float idx){
  int x = int(idx) * 4;
  return mat4(texelFetch(uBoneTex, ivec2(x, row), 0), texelFetch(uBoneTex, ivec2(x + 1, row), 0),
              texelFetch(uBoneTex, ivec2(x + 2, row), 0), texelFetch(uBoneTex, ivec2(x + 3, row), 0));
}
mat4 skinRow(int row){
  return skinWeight.x * boneAt(row, skinIndex.x) + skinWeight.y * boneAt(row, skinIndex.y)
       + skinWeight.z * boneAt(row, skinIndex.z) + skinWeight.w * boneAt(row, skinIndex.w);
}
mat4 skinFor(int clip){
  if (uForceClip >= 0) return skinRow(uFrameStart[uForceClip] + uForceFrame);
  // baked frames are ~20 per second once stretched to the tempo: blend the two nearest so the
  // dance moves smoothly instead of stepping
  // the idle sway runs on the wall clock: the beat clock stands still while the music is paused
  float clock = clip == 0 ? uWallTime * 2.0 : uBeatTime * iAnim.z;
  float t = fract((clock + iAnim.y) / uClipBeats[clip]);
  int n = uFrameCount[clip];
  float fp = t * float(n);
  int f0 = min(int(fp), n - 1);
  int f1 = f0 + 1 >= n ? 0 : f0 + 1;
  float w = fp - float(f0);
  mat4 a = skinRow(uFrameStart[clip] + f0);
  return w < 0.02 ? a : a * (1.0 - w) + skinRow(uFrameStart[clip] + f1) * w;
}
mat3 crowdRotY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
`;


/** everyone jumping together on the loud parts, the front hardest, some staying down */
const GLSL_HOP = /* glsl */ `float crowdHop(vec2 p){ float r = vh(p, 11.0); return uHop * step(0.22, r) * smoothstep(75.0, 20.0, p.y) * (0.07 + 0.1 * vh(p, 12.0)) * pow(abs(sin(3.14159 * (uBeatTime + 0.14 * (vh(p, 13.0) - 0.5)))), 0.8); }`;

const GLSL_VARIETY = /* glsl */ `
float vh(vec2 p, float k){ return fract(sin(dot(p, vec2(12.9898 + k, 78.233 - k))) * 43758.5453); }
vec3 rgb2hsv(vec3 c){ vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); float e = 1.0e-10; return vec3(abs(q.z + (q.w - q.y)/(6.0*d + e)), d/(q.x + e), q.x); }
vec3 hsv2rgb(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
// every dancer gets their own outfit colours: clothing hues are rotated and neutral clothes tinted,
// while skin-like tones are only nudged, so no two neighbours wear the same thing
// (every test here is a soft edge: photo textures are grainy, and a hard cut-off flips pixel by
// pixel, which showed up close as coloured specks on hair and faces)
vec3 crowdOutfit(vec3 c, vec2 id){
  vec3 h = rgb2hsv(c);
  float hueOff = abs(fract(h.x - 0.055 + 0.5) - 0.5);
  float skin = (1.0 - smoothstep(0.055, 0.085, hueOff)) * smoothstep(0.17, 0.27, h.y) * (1.0 - smoothstep(0.78, 0.92, h.y));
  float cloth = (1.0 - skin) * smoothstep(0.18, 0.45, h.z); // very dark: hair, shoes, shadow
  float lum = clamp(h.z * (0.75 + 0.5 * vh(id, 7.0)), 0.0, 1.0);
  vec3 dyed = hsv2rgb(vec3(fract(h.x + vh(id, 3.0)), clamp(h.y * (0.7 + 0.6 * vh(id, 4.0)), 0.0, 1.0), lum));
  vec3 tinted = vh(id, 2.0) < 0.6 ? hsv2rgb(vec3(vh(id, 5.0), 0.35 + 0.4 * vh(id, 6.0), lum)) : c * (lum / max(h.z, 0.001));
  vec3 outfit = mix(tinted, dyed, smoothstep(0.0, 0.65, h.y));
  return mix(c * (0.92 + 0.16 * vh(id, 1.0)), outfit, cloth);
}
vec3 crowdHair(vec2 id){
  float k = vh(id, 9.0);
  if (k < 0.30) return vec3(0.035, 0.03, 0.03);
  if (k < 0.52) return vec3(0.16, 0.09, 0.05);
  if (k < 0.66) return vec3(0.36, 0.22, 0.12);
  if (k < 0.76) return vec3(0.78, 0.62, 0.36);
  if (k < 0.83) return vec3(0.5, 0.16, 0.07);
  if (k < 0.88) return vec3(0.85, 0.85, 0.82);
  if (k < 0.93) return vec3(0.9, 0.35, 0.65);
  if (k < 0.97) return vec3(0.2, 0.45, 0.9);
  return vec3(0.3, 0.8, 0.55);
}
`;

function crowdMaterial(base: THREE.MeshStandardMaterial, show: Show, v: BakedVariant, key: string, kind: 'body' | 'hair' = 'body') {
  const mat = base;
  const extra = {
    uBoneTex: { value: v.boneTex },
    uBones: { value: v.boneCount },
    uFrameStart: { value: v.frameStart },
    uFrameCount: { value: v.frameCount },
    uClipBeats: { value: v.clipDuration.map(() => 2) },
    uMoodA: { value: 1 },
    uMoodB: { value: 1 },
    uMoodMix: { value: 0 },
    uWallTime: { value: 0 },
    uForceClip: { value: -1 },
    uForceFrame: { value: 0 },
    uBake: { value: 0 },
  };
  mat.userData.u = extra;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, extra, {
      uHop: HOP,
      uBeatTime: show.u.uBeatTime, uBass: show.u.uBass, uBeat: show.u.uBeat, uEnergy: show.u.uEnergy, uFlash: show.u.uFlash,
      uColA: show.u.uColA, uColB: show.u.uColB, uPools: show.u.uPools, uPoolCol: show.u.uPoolCol,
      uFogColor: show.u.uFogColor, uFogDensity: show.u.uFogDensity,
    });
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', PARS_VERTEX + GLSL_VARIETY + '\nuniform float uHop;\n' + GLSL_HOP + '\nvarying vec3 vHairTint;\nvarying vec2 vCrowdId;\nuniform float uBake;\nvoid main() {')
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        int clipA = clipFor(uMoodA, iAnim.x);
        mat4 crowdSkin = skinFor(clipA);
        if (uMoodMix > 0.001 && uForceClip < 0) {
          int clipB = clipFor(uMoodB, iAnim.x);
          if (clipB != clipA) crowdSkin = crowdSkin * (1.0 - uMoodMix) + skinFor(clipB) * uMoodMix;
        }
        mat3 crowdRot = crowdRotY(iPos.z);
        objectNormal = crowdRot * normalize(mat3(crowdSkin) * objectNormal);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed = (crowdSkin * vec4(transformed, 1.0)).xyz;
        transformed = crowdRot * (transformed * iPos.w) + vec3(iPos.x, uBake < 0.5 ? crowdHop(iPos.xy) : 0.0, iPos.y);
        // a camera moving through the crowd (changing views, zooming out from your spot) would see
        // the inside of whoever it passes through: leave that person out while it's in their space
        if (uBake < 0.5 && cameraPosition.y < 2.4 * iPos.w && distance(cameraPosition.xz, iPos.xy) < 0.62) transformed = vec3(iPos.x, -50.0, iPos.y);
        vWorldP = transformed;
        vHairTint = crowdHair(iPos.xy);
        vCrowdId = iPos.xy;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        #ifdef USE_COLOR
        if (uBake < 0.5) vColor.rgb = crowdOutfit(vColor.rgb, iPos.xy);
        #endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        'void main() {',
        `uniform float uBass, uBeat, uEnergy, uFlash, uBake; uniform vec3 uColA, uColB; varying vec3 vWorldP; varying vec3 vHairTint; varying vec2 vCrowdId;
        ${GLSL_VARIETY}
        ${GLSL_POOLS}
        ${GLSL_FOG}
        void main() {`,
      )
      .replace(
        '#include <map_fragment>',
        kind === 'hair'
          ? `#include <map_fragment>
        if (uBake < 0.5) { float hl = dot(diffuseColor.rgb, vec3(0.333)); diffuseColor.rgb = vHairTint * (0.45 + 1.1 * hl); }`
          : `#include <map_fragment>
        #ifdef USE_MAP
        if (uBake < 0.5) diffuseColor.rgb = crowdOutfit(diffuseColor.rgb, vCrowdId);
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (uBake < 0.5) {
          vec3 toStage = normalize(vec3(0.0, 9.0, -24.0) - vWorldP);
          vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float face = max(dot(nW, toStage), 0.0);
          vec3 stageCol = mix(uColA, uColB, 0.5 + 0.5 * nW.x);
          float rim = pow(clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5);
          totalEmissiveRadiance += diffuseColor.rgb * (stageCol * face * (0.18 + 0.55 * uBass * uEnergy + 0.8 * uFlash) + poolLight(vWorldP.xz) * 0.9);
          totalEmissiveRadiance += stageCol * rim * (0.12 + 0.35 * uBeat);
          // light from above (sky glow, beams overhead), so heads and shoulders seen from a drone or
          // crane match the sprite crowd around them instead of reading as a dark patch
          totalEmissiveRadiance += diffuseColor.rgb * (0.1 + max(nW.y, 0.0) * (0.22 + stageCol * (0.25 + 0.4 * uBass * uEnergy)));
        }`,
      )
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        if (uBake < 0.5) gl_FragColor.rgb = applyFog(gl_FragColor.rgb, length(vWorldP - cameraPosition));`,
      );
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

interface Tier {
  variant: BakedVariant;
  meshes: THREE.Mesh[];
  mats: THREE.MeshStandardMaterial[];
  /** instance data, rewritten when the camera picks new 3D people */
  iPos: THREE.InstancedBufferAttribute;
  iAnim: THREE.InstancedBufferAttribute;
  cap: number;
  /** the same person with a quarter of the triangles, for those not right in front of you */
  light: { meshes: THREE.Mesh[]; iPos: THREE.InstancedBufferAttribute; iAnim: THREE.InstancedBufferAttribute };
}

export interface CrowdSlot {
  x: number;
  z: number;
}

/** Jittered field of positions: dense up front, widening and thinning toward the horizon. */
export function layoutField(seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const slots: (CrowdSlot & { d: number })[] = [];
  const user = STAGE.userSpot;
  for (let z = -7.6; z < 150; ) {
    // (shoulder to shoulder along the barrier)
    const sp = z < -4.6 ? 0.56 : z < 40 ? 0.72 : z < 80 ? 0.9 : 1.15;
    const half = 22 + Math.max(0, z + 8) * 0.55;
    for (let x = -half; x <= half; x += sp) {
      const px = x + (rnd() - 0.5) * sp * 0.75;
      const pz = z + (rnd() - 0.5) * sp * 0.75;
      if (Math.hypot(px - user.x, pz - user.z) < 1.0) continue;
      if (Math.hypot(px - STAGE.crowdCam.x, pz - STAGE.crowdCam.z) < 1.25) continue;
      if (Math.hypot(Math.abs(px) - 16, pz - 14) < 1.8) continue;
      // keep clear of the sound desk tower
      if (Math.abs(px - FOH.x) < FOH.w / 2 + 1 && Math.abs(pz - FOH.z) < FOH.d / 2 + 1) continue;
      // fewer people in the far corners, so the edge of the crowd is ragged, not square
      const edge = Math.abs(px) / half;
      if (rnd() < edge * edge * 0.6) continue;
      slots.push({ x: px, z: pz, d: Math.hypot(px - user.x, (pz - user.z) * 0.9) });
    }
    z += sp;
  }
  return slots;
}

export class RealCrowd {
  readonly group = new THREE.Group();
  private readonly tiers: Tier[] = [];
  private farMesh: THREE.Mesh | null = null;
  private farMat: THREE.ShaderMaterial | null = null;
  private atlas: THREE.WebGLRenderTarget | null = null;
  private readonly disposables: { dispose(): void }[] = [];
  private moodA = 1;
  private moodB = 1;
  private mix = 0;
  private wall = 0;
  /** a mood the show asks for (the crowd answering a singer's call), instead of the music's */
  override: number | null = null;
  nearCount = 0;
  farCount = 0;

  constructor(
    private readonly show: Show,
    gltfs: GLTF[],
    renderer: THREE.WebGLRenderer,
    nearMax: number,
    farMax: number,
    /** which original body each model shares a face with (same number = keep apart) */
    private readonly groups: number[] = gltfs.map((_, i) => i),
    /** leave the far crowd's sprite atlas for finish(), which draws it a few poses per frame */
    deferImpostors = false,
    /** how many of the 3D people are drawn in full detail: the closest */
    private readonly close = nearMax,
  ) {
    const variants = gltfs.map((g) => bakedVariant(g));
    const slots = layoutField(11).sort((a, b) => a.d - b.d).slice(0, nearMax + farMax);
    const N = slots.length;
    this.nearMax = Math.min(nearMax, N);
    this.people = this.nearCount = this.nearMax;
    this.farCount = N - this.nearMax;

    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const facing = (x: number, z: number) => Math.PI + Math.atan2(x * 0.55, z + 16) * 0.85 + (rnd() - 0.5) * 0.45;

    // Every spot in the field gets one person (body, facing, size, dance phase). Which spots are
    // drawn as full 3D people and which as sprite cards follows the camera (see setView): the
    // people nearest the lens are always real 3D, wherever the camera is.
    const pick = assignDistinct(slots, variants.length, rnd, 3.2, groups);
    this.slotX = new Float32Array(N);
    this.slotZ = new Float32Array(N);
    this.slotVariant = new Uint16Array(N);
    this.slotPos = new Float32Array(N * 4);
    this.slotAnim = new Float32Array(N * 4);
    const counts = new Array<number>(variants.length).fill(0);
    slots.forEach((p, i) => {
      this.slotX[i] = p.x;
      this.slotZ[i] = p.z;
      this.slotVariant[i] = pick[i];
      counts[pick[i]]++;
      this.slotPos.set([p.x, p.z, facing(p.x, p.z), 0.88 + rnd() * 0.2], i * 4);
      this.slotAnim.set([rnd(), Math.floor(rnd() * 8) + (rnd() - 0.5) * 0.12, 1, 0.8 + rnd() * 0.4], i * 4);
    });
    this.isNear = new Uint8Array(N);

    // ---- near tier: real people, one instanced draw per body (and its hair) ----------------
    variants.forEach((v) => {
      const cap = Math.min(counts[this.tiers.length], this.nearMax);
      const each = () => new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap) * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const iPos = each(), iAnim = each(), light = { meshes: [] as THREE.Mesh[], iPos: each(), iAnim: each() };
      if (v.bodyMap) { v.bodyMap.anisotropy = 8; v.bodyMap.needsUpdate = true; }
      const tier: Tier = { variant: v, meshes: [], mats: [], iPos, iAnim, cap, light };
      const parts: [THREE.BufferGeometry | null, 'body' | 'hair'][] = [[v.body, 'body'], [v.hair, 'hair']];
      for (const [src, kind] of parts) {
        if (!src) continue;
        const people = (index: THREE.BufferAttribute | null, at: THREE.InstancedBufferAttribute, how: THREE.InstancedBufferAttribute) => {
          const geo = new THREE.InstancedBufferGeometry();
          geo.index = index;
          for (const k of Object.keys(src.attributes)) geo.setAttribute(k, src.attributes[k]);
          geo.setAttribute('iPos', at);
          geo.setAttribute('iAnim', how);
          geo.instanceCount = 0;
          this.disposables.push(geo);
          return geo;
        };
        const geo = people(src.index, iPos, iAnim);
        const base =
          kind === 'body'
            ? v.bodyMap
              ? new THREE.MeshStandardMaterial({ map: v.bodyMap, roughness: 0.72, metalness: 0, envMapIntensity: 0.6 })
              : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, envMapIntensity: 0.6 })
            : new THREE.MeshStandardMaterial({ map: v.hairMap, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.4 });
        const mat = crowdMaterial(base, show, v, `crowd-${kind}${kind === 'body' && v.bodyMap ? '-tex' : ''}`, kind);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        this.group.add(mesh);
        tier.meshes.push(mesh);
        tier.mats.push(mat);
        this.disposables.push(mat);
        if (this.close < this.nearMax) {
          const far = new THREE.Mesh(people(v.lighter[kind] ?? src.index, light.iPos, light.iAnim), mat);
          far.frustumCulled = false;
          this.group.add(far);
          light.meshes.push(far);
        }
      }
      this.tiers.push(tier);
      this.disposables.push(v.boneTex);
    });

    // ---- far tier: impostor cards for every spot (hidden where a 3D person stands) ----------
    // start with the view from your own spot in the crowd
    this.startScore = (i) => slots[i].d;
    if (N > this.nearMax) {
      if (deferImpostors) this.pendingImpostors = () => this.impostorSteps(renderer, rnd);
      else for (const it = this.impostorSteps(renderer, rnd); !it.next().done; );
    }
    this.assignNear(this.startScore);
  }

  private readonly startScore: (i: number) => number;
  private pendingImpostors: (() => Generator<Promise<unknown> | void>) | null = null;

  /**
   * Draw the far crowd's sprite atlas (hundreds of small renders) a few poses at a time, giving a
   * frame back every few milliseconds, so the show keeps moving while the crowd gets ready.
   */
  async finish(nextFrame: () => Promise<void>) {
    const steps = this.pendingImpostors?.();
    this.pendingImpostors = null;
    if (!steps) return;
    // a few milliseconds of drawing per frame: quick devices finish sooner, slow ones never stall
    for (let t = performance.now(); ; ) {
      const step = steps.next();
      if (step.done) break;
      if (step.value) {
        await step.value; // shaders compiling in the background
        t = performance.now();
      } else if (performance.now() - t > 6) {
        await nextFrame();
        t = performance.now();
      }
    }
    this.assignNear(this.startScore);
  }

  private readonly nearMax: number;
  /** how many 3D people there are now (see thin) */
  private people = 0;
  /** a slow device: only this share of the 3D people; sprite cards stand in for the rest */
  thin(share: number) {
    this.people = Math.round(this.nearMax * share);
    this.lastFov = 0; // (picked again on the next look)
  }
  private readonly slotX: Float32Array;
  private readonly slotZ: Float32Array;
  private readonly slotVariant: Uint16Array;
  /** per spot: x, z, facing, scale (the same values both tiers draw with) */
  private readonly slotPos: Float32Array;
  private readonly slotAnim: Float32Array;
  private readonly isNear: Uint8Array;
  private farPos: THREE.InstancedBufferAttribute | null = null;
  private viewT = 1e9;
  private readonly lastCam = new THREE.Vector3(1e9, 0, 0);
  private readonly lastDir = new THREE.Vector3();
  private lastFov = 0;
  private order: Uint32Array | null = null;
  private score: Float32Array | null = null;

  /** Make the given spots (the nearMax with the lowest score) the 3D people; the rest are cards. */
  private assignNear(scoreOf: (i: number) => number) {
    const N = this.slotX.length;
    if (!this.order || this.order.length !== N) {
      this.order = new Uint32Array(N);
      this.score = new Float32Array(N);
    }
    const order = this.order, score = this.score!;
    for (let i = 0; i < N; i++) { order[i] = i; score[i] = scoreOf(i); }
    order.sort((a, b) => score[a] - score[b]);
    this.isNear.fill(0);
    const full = new Array<number>(this.tiers.length).fill(0), light = full.slice();
    const lod = this.close < this.nearMax;
    for (let k = 0; k < this.people; k++) {
      const i = order[k];
      const v = this.slotVariant[i];
      const near = !lod || k < this.close, fill = near ? full : light, t = near ? this.tiers[v] : this.tiers[v].light;
      if (fill[v] >= this.tiers[v].cap) continue; // (can't happen: capacity covers every spot of that body)
      this.isNear[i] = 1;
      (t.iPos.array as Float32Array).set(this.slotPos.subarray(i * 4, i * 4 + 4), fill[v] * 4);
      (t.iAnim.array as Float32Array).set(this.slotAnim.subarray(i * 4, i * 4 + 4), fill[v] * 4);
      fill[v]++;
    }
    const drawn = (t: { meshes: THREE.Mesh[]; iPos: THREE.BufferAttribute; iAnim: THREE.BufferAttribute }, n: number) => {
      t.iPos.needsUpdate = true;
      t.iAnim.needsUpdate = true;
      for (const m of t.meshes) {
        (m.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
        m.visible = n > 0;
      }
    };
    this.tiers.forEach((t, v) => { drawn(t, full[v]); drawn(t.light, light[v]); });
    if (this.farPos) {
      const fp = this.farPos.array as Float32Array;
      for (let i = 0; i < N; i++) fp[i * 4 + 3] = this.isNear[i] ? 0 : this.slotPos[i * 4 + 3];
      this.farPos.needsUpdate = true;
    }
  }

  /**
   * Re-pick the 3D people for this camera: the spots nearest the lens among those in view (and
   * everyone within a few metres, so nobody next to you is ever a flat card when you turn).
   * Runs at most a few times a second, and only when the camera has really moved, turned or zoomed.
   */
  setView(camera: THREE.PerspectiveCamera, dt: number) {
    this.viewT += dt;
    const cam = camera.position;
    const dir = camera.getWorldDirection(this.tmpV);
    const moved = cam.distanceTo(this.lastCam) > 3 || dir.angleTo(this.lastDir) > 0.12 || Math.abs(camera.fov - this.lastFov) > 4;
    if (!moved || this.viewT < 0.3) return;
    this.viewT = 0;
    this.lastCam.copy(cam);
    this.lastDir.copy(dir);
    this.lastFov = camera.fov;
    const half = THREE.MathUtils.degToRad(camera.fov) / 2;
    const tanV = Math.tan(half) * 1.25, tanH = tanV * camera.aspect;
    const cx = cam.x, cy = cam.y, cz = cam.z;
    const fx = dir.x, fy = dir.y, fz = dir.z;
    // camera right and up, for a quick in-view test
    const rx = -fz, rz = fx, rl = Math.hypot(rx, rz) || 1;
    const ux = -fy * fx * 1, uy = fx * fx + fz * fz, uz = -fy * fz;
    const ul = Math.hypot(ux, uy, uz) || 1;
    this.assignNear((i) => {
      const dx = this.slotX[i] - cx, dy = 1.0 - cy, dz = this.slotZ[i] - cz;
      const d = Math.hypot(dx, dy, dz);
      if (d < 7) return d;
      const along = dx * fx + dy * fy + dz * fz;
      if (along <= 0) return d + 1e4;
      const side = Math.abs((dx * rx + dz * rz) / rl) / along;
      const up = Math.abs((dx * ux + dy * uy + dz * uz) / ul) / along;
      return side < tanH + 0.05 && up < tanV + 0.05 ? d : d + 1e4;
    });
  }
  private readonly tmpV = new THREE.Vector3();

  /** Render every character type into a sprite atlas, then draw far dancers as cards. */
  private *impostorSteps(renderer: THREE.WebGLRenderer, rnd: () => number): Generator<Promise<unknown> | void> {
    // one frame per beat over an 8-beat loop; the card shader blends neighbouring frames
    const FR = 8; // frames per clip
    const LOOP_BEATS = 8;
    const CLIPSET = [1, 3]; // own groove dance and cheer (drop)
    const tilesPerVariant = FR * CLIPSET.length * 2;
    // far dancers are recoloured per person anyway, so up to 24 body types is plenty; fewer types
    // leaves room for sharper tiles. The atlas stays within about 4096 x 4096, or 2048 x 2048 for the
    // lighter crowds (phones), where the far people are only a few dozen pixels tall anyway.
    const nv = Math.min(this.tiers.length, 24);
    const maxTex = Math.min(this.nearMax <= 600 ? 2048 : 4096, renderer.capabilities.maxTextureSize);
    const tiles = nv * tilesPerVariant;
    // the tallest tile (a multiple of 16, at most 320 px) whose atlas fits the budget
    let TH = Math.min(320, Math.floor(Math.sqrt((maxTex * maxTex * 2) / tiles) / 16) * 16);
    let cols = 0, rows = 0;
    for (; TH >= 64; TH -= 16) {
      cols = Math.floor(maxTex / (TH / 2));
      rows = Math.ceil(tiles / cols);
      if (rows * TH <= maxTex) break;
    }
    const TW = TH / 2;
    cols = Math.min(cols, tiles);
    rows = Math.ceil(tiles / cols);
    // Every pose is drawn straight into its place in the atlas. (It used to be drawn into a small
    // multisampled tile and copied over: hundreds of switches to a huge multisampled atlas, which
    // phone graphics chips handle very slowly, and ~256 MB of graphics memory. Mipmaps smooth the
    // edges once a far person is drawn small.)
    const atlas = new THREE.WebGLRenderTarget(cols * TW, rows * TH);
    atlas.texture.generateMipmaps = true;
    atlas.texture.minFilter = THREE.LinearMipmapLinearFilter;
    atlas.texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    this.atlas = atlas;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#bcb8ff', '#201830', 2.2));
    const key = new THREE.DirectionalLight('#ffffff', 2.2);
    key.position.set(0.3, 1, 1);
    scene.add(key);
    const rimL = new THREE.DirectionalLight('#8a6bff', 1.6);
    rimL.position.set(0, 0.5, -1);
    scene.add(rimL);
    const cam = new THREE.OrthographicCamera(-0.5, 0.5, 1.98, -0.02, -5, 5);
    let prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    let prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    // between batches the show renders its own frames: hand its render target and clear colour back
    const pause = () => {
      atlas.scissorTest = false;
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
    };
    const resume = () => {
      prevTarget = renderer.getRenderTarget();
      renderer.getClearColor(prevClear);
      prevAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
    };
    // mipmaps are built once, after the last pose, rather than after every one
    atlas.texture.generateMipmaps = false;
    atlas.scissorTest = false;
    renderer.setRenderTarget(atlas);
    renderer.clear();
    // build the crowd's shaders for this lighting off the main thread first (else the first pose
    // builds them on the spot, freezing the show on a phone for a second or more)
    {
      const pre: THREE.Mesh[] = [];
      for (const tier of this.tiers.slice(0, nv)) for (const m of tier.meshes) pre.push(new THREE.Mesh(m.geometry, m.material));
      scene.add(...pre);
      const ready = renderer.compileAsync(scene, cam).catch(() => undefined);
      scene.remove(...pre);
      pause();
      yield ready;
      resume();
    }
    const totalTiles = nv * tilesPerVariant;
    let drawn = 0;

    for (const [vi, tier] of this.tiers.slice(0, nv).entries()) {
      // a single posed instance of this character
      const posers: THREE.Mesh[] = tier.meshes.map((m) => {
        const g = (m.geometry as THREE.InstancedBufferGeometry).clone() as THREE.InstancedBufferGeometry;
        g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 1]), 4));
        g.setAttribute('iAnim', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 1, 1]), 4));
        g.instanceCount = 1;
        const mesh = new THREE.Mesh(g, m.material);
        mesh.frustumCulled = false;
        scene.add(mesh);
        return mesh;
      });
      let t = 0;
      for (let c = 0; c < CLIPSET.length; c++)
        for (let f = 0; f < FR; f++)
          for (let view = 0; view < 2; view++) {
            const tile = vi * tilesPerVariant + t++;
            const tx = (tile % cols) * TW, ty = (rows - 1 - Math.floor(tile / cols)) * TH;
            const clip = CLIPSET[c];
            for (const mat of tier.mats) {
              mat.userData.u.uForceClip.value = clip;
              mat.userData.u.uForceFrame.value = Math.min(tier.variant.frameCount[clip] - 1, Math.round((f / FR) * tier.variant.frameCount[clip]));
              mat.userData.u.uBake.value = 1;
            }
            // view 0 = seen from behind (character faces away), 1 = from the front
            for (const p of posers) (p.geometry as THREE.InstancedBufferGeometry).attributes.iPos.setX(0, 0);
            for (const p of posers) {
              const a = (p.geometry as THREE.InstancedBufferGeometry).attributes.iPos as THREE.InstancedBufferAttribute;
              a.setZ(0, view === 0 ? Math.PI : 0);
              a.needsUpdate = true;
            }
            if (++drawn === totalTiles) atlas.texture.generateMipmaps = true; // built after the last pose
            atlas.viewport.set(tx, ty, TW, TH);
            atlas.scissor.set(tx, ty, TW, TH);
            atlas.scissorTest = true;
            renderer.setRenderTarget(atlas);
            renderer.clear();
            renderer.render(scene, cam);
            if (drawn < totalTiles) {
              pause();
              yield;
              resume();
            }
          }
      for (const mat of tier.mats) {
        mat.userData.u.uForceClip.value = -1;
        mat.userData.u.uBake.value = 0;
      }
      posers.forEach((p) => {
        scene.remove(p);
        p.geometry.dispose();
      });
    }
    atlas.scissorTest = false;
    atlas.viewport.set(0, 0, atlas.width, atlas.height);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);

    // cards
    const n = this.slotX.length;
    const quad = new THREE.PlaneGeometry(1, 2);
    quad.translate(0, 1, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    const iPos = new Float32Array(this.slotPos), iAnim = new Float32Array(n * 4);
    // the same person as their 3D self where that body has a sprite; others get a sprite body of
    // their own, kept apart from look-alikes
    const spots = Array.from({ length: n }, (_, i) => ({ x: this.slotX[i], z: this.slotZ[i] }));
    const farPick = assignDistinct(spots, nv, rnd, 4, this.groups.slice(0, nv));
    for (let i = 0; i < n; i++) {
      const v = this.slotVariant[i];
      iAnim.set([v < nv ? v : farPick[i], this.slotAnim[i * 4 + 1], 1, rnd()], i * 4);
    }
    this.farPos = new THREE.InstancedBufferAttribute(iPos, 4);
    this.farPos.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.farPos);
    geo.setAttribute('iAnim', new THREE.InstancedBufferAttribute(iAnim, 4));
    geo.instanceCount = n;
    this.farMat = new THREE.ShaderMaterial({
      uniforms: { uHop: HOP,
        ...this.show.u,
        uAtlas: { value: atlas.texture },
        uGrid: { value: new THREE.Vector2(cols, rows) },
        uTilesPerVariant: { value: tilesPerVariant },
        uFR: { value: FR },
        uLoop: { value: LOOP_BEATS },
        uDropMix: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 iPos; attribute vec4 iAnim;
        uniform vec2 uGrid; uniform float uTilesPerVariant, uFR, uLoop, uBeatTime, uDropMix;
        varying vec2 vUv; varying vec2 vUv2; varying float vBlend; varying vec3 vW; varying vec2 vId;
        uniform float uHop;
        ${GLSL_VARIETY}
        ${GLSL_HOP}
        vec2 tileUv(float tile){
          vec2 cell = vec2(mod(tile, uGrid.x), uGrid.y - 1.0 - floor(tile / uGrid.x));
          return (cell + uv) / uGrid;
        }
        void main(){
          vId = iPos.xy;
          // a 3D person stands here right now: no card
          if (iPos.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vUv2 = vec2(0.0); vBlend = 0.0; vW = vec3(0.0); vId = vec2(0.0); return; }
          vec3 c = vec3(iPos.x, crowdHop(iPos.xy), iPos.y);
          vec3 toCam3 = normalize(cameraPosition - (c + vec3(0.0, 1.0, 0.0)));
          vec3 toCam = toCam3; toCam.y = 0.0; toCam = normalize(toCam + vec3(1e-5, 0.0, 0.0));
          vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
          // seen from above, lean the card back toward the camera (pivoting on the feet), so the
          // crowd doesn't turn into thin slivers under a drone or crane shot
          vec3 upFace = normalize(cross(toCam3, right));
          vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), upFace, smoothstep(0.25, 0.9, toCam3.y) * 0.75));
          vec3 p = c + right * position.x * iPos.w + up * position.y * iPos.w;
          // front view if the camera is in front of the dancer
          vec3 fwd = vec3(sin(iPos.z), 0.0, cos(iPos.z));
          float view = dot(fwd, toCam) > 0.0 ? 1.0 : 0.0;
          float clip = step(0.5, uDropMix + (iAnim.w - 0.5) * 0.6);
          // frame k is the pose on beat k of the loop; blend toward the next one between beats
          float fp = fract((uBeatTime * iAnim.z + iAnim.y) / uLoop) * uFR;
          float f0 = floor(fp);
          float f1 = mod(f0 + 1.0, uFR);
          float base = iAnim.x * uTilesPerVariant + clip * uFR * 2.0 + view;
          vUv = tileUv(base + f0 * 2.0);
          vUv2 = tileUv(base + f1 * 2.0);
          vBlend = smoothstep(0.0, 1.0, fp - f0);
          vec4 w = modelMatrix * vec4(p, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas; uniform vec3 uColA, uColB; uniform float uBass, uEnergy, uFlash, uBeat;
        varying vec2 vUv; varying vec2 vUv2; varying float vBlend; varying vec3 vW; varying vec2 vId;
        ${GLSL_VARIETY}
        ${GLSL_FOG}
        ${GLSL_POOLS}
        void main(){
          vec4 t = mix(texture2D(uAtlas, vUv), texture2D(uAtlas, vUv2), vBlend);
          if (t.a < 0.4) discard;
          t.rgb /= max(t.a, 0.001); // the atlas edge pixels are blended with the clear colour
          t.rgb = crowdOutfit(t.rgb, vId);
          vec3 stage = mix(uColA, uColB, 0.5 + 0.5 * sin(vW.x * 0.05));
          // night: the light comes from the stage, and thins out towards the back
          float lit = 0.5 + 0.5 * exp(-max(vW.z + 6.0, 0.0) / 42.0);
          vec3 col = t.rgb * lit * (0.33 + stage * (0.5 + 0.6 * uBass * uEnergy + 0.6 * uFlash)) + t.rgb * poolLight(vW.xz) * 0.8;
          col = applyFog(col, length(vW - cameraPosition));
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.farMesh = new THREE.Mesh(geo, this.farMat);
    this.farMesh.frustumCulled = false;
    this.group.add(this.farMesh);
    this.disposables.push(geo, quad, this.farMat, atlas);
  }

  update(dt: number, f: AudioFeatures) {
    // clip lengths follow the tempo: each loop spans a whole number of beats
    const beat = 60 / Math.max(80, f.bpm || 126);
    this.wall += dt;
    // mood cross-fades: no music → everyone idles; with music the calmest mood is still a groove
    HOP.value += ((f.playing && (f.state === 'drop' || (f.song?.belt ?? 0) > 0.6) ? 1 : 0) - HOP.value) * (1 - Math.exp(-dt * 2.5));
    const want = f.playing ? (this.override ?? Math.max(1, moodOf(f.state))) : 0;
    if (this.mix === 0 && want !== this.moodA) {
      this.moodB = want;
      this.mix = 0.0001;
    }
    if (this.mix > 0) {
      this.mix = Math.min(1, this.mix + dt / 1.2);
      if (this.mix >= 1) {
        this.moodA = this.moodB;
        this.mix = 0;
      }
    }
    for (const t of this.tiers) {
      // dances were cut to whole beats of their own, so steps land on the grid at their natural
      // speed: take the beat count (or twice it) whose speed is closest to how it was danced
      const beats = t.variant.clipDuration.map((d, i) => {
        const own = t.variant.clipBeats[i];
        if (!own) return Math.max(1, Math.round(d / beat));
        const a = own, b = own * 2, half = own / 2;
        return [half, a, b].reduce((best, n) => (Math.abs(Math.log(d / (n * beat))) < Math.abs(Math.log(d / (best * beat))) ? n : best), a);
      });
      for (const m of t.mats) {
        const u = m.userData.u;
        u.uClipBeats.value = beats;
        u.uMoodA.value = this.moodA;
        u.uMoodB.value = this.moodB;
        u.uMoodMix.value = this.mix;
        u.uWallTime.value = this.wall;
      }
    }
    if (this.farMat) {
      const target = f.state === 'drop' ? 1 : 0;
      const d = this.farMat.uniforms.uDropMix;
      d.value += (target - d.value) * (1 - Math.exp(-dt * 2));
    }
  }

  get count() {
    return this.nearCount + this.farCount;
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}

/** Pick a body for every slot so that nobody stands near someone with the same body. */
export function assignDistinct(slots: CrowdSlot[], kinds: number, rnd: () => number, radius: number, groups?: number[]): number[] {
  const g = (k: number) => (groups ? groups[k] : k);
  const out = new Array<number>(slots.length);
  const cell = radius;
  const grid = new Map<string, number[]>();
  const keyOf = (x: number, z: number) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  const used = new Array<number>(kinds).fill(0);
  slots.forEach((p, i) => {
    const near = new Set<number>();
    const cx = Math.floor(p.x / cell), cz = Math.floor(p.z / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++)
        for (const j of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
          const q = slots[j];
          if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < radius * radius) near.add(g(out[j]));
        }
    let best = -1;
    for (let t = 0; t < 24 && best < 0; t++) {
      const k = Math.floor(rnd() * kinds);
      if (!near.has(g(k))) best = k;
    }
    if (best < 0) {
      best = 0;
      for (let k = 1; k < kinds; k++) if (!near.has(g(k)) && used[k] < used[best]) best = k;
    }
    out[i] = best;
    used[best]++;
    const key = keyOf(p.x, p.z);
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
  });
  return out;
}
