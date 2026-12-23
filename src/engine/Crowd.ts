/**
 * The simulated audience: hundreds to thousands of distinct dancers in one or two draw calls.
 *
 * One body mesh (built in code from parts) is instanced. Each instance carries its own
 * proportions, skin tone, outfit colours, hairstyle, sleeve length, prop (glow stick / phone),
 * dance style, tempo multiplier, phase offset and energy bias. The vertex shader poses every
 * body part around its joint each frame from the shared music uniforms, so dancing is driven
 * by the analysed beat and energy but no two people move in lockstep.
 *
 * Level of detail: dancers near the visitor's spot use a denser mesh; the rest use a light one.
 * These are simulated background characters; real visitor avatars (phase 3) will be rendered
 * separately and clearly marked.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLSL_FOG, GLSL_POOLS, type Show } from './show';
import { STAGE } from './Stage';

// part ids
const P = { hips: 0, torso: 1, head: 2, hair: 3, uArmL: 4, fArmL: 5, uArmR: 6, fArmR: 7, legL: 8, legR: 9, prop: 10 };
// colour slots
const S = { skin: 0, top: 1, bottom: 2, hair: 3, shoe: 4, sleeveUp: 5, sleeveLow: 6, glow: 7, screen: 8 };

function tag(geo: THREE.BufferGeometry, part: number, slot: number, variant = -1) {
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count;
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1));
  geo.setAttribute('aSlot', new THREE.Float32BufferAttribute(new Float32Array(n).fill(slot), 1));
  geo.setAttribute('aVar', new THREE.Float32BufferAttribute(new Float32Array(n).fill(variant), 1));
  return geo.index ? geo.toNonIndexed() : geo;
}

export function buildBodyGeometry(detail: boolean) {
  const r = detail ? 10 : 6; // radial segments
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, part: number, slot: number, v = -1) => parts.push(tag(g, part, slot, v));
  const cap = (rad: number, len: number) => new THREE.CapsuleGeometry(rad, len, detail ? 3 : 2, r);

  // pelvis
  let g: THREE.BufferGeometry = cap(0.13, 0.08);
  g.scale(1.15, 1, 0.75);
  g.translate(0, 0.95, 0);
  add(g, P.hips, S.bottom);
  // legs + shoes
  for (const [side, part] of [[-1, P.legL], [1, P.legR]] as const) {
    g = cap(0.068, 0.76);
    g.translate(side * 0.1, 0.52, 0);
    add(g, part, S.bottom);
    g = new THREE.BoxGeometry(0.1, 0.07, 0.24);
    g.translate(side * 0.1, 0.035, -0.04);
    add(g, part, S.shoe);
  }
  // torso
  const prof = [[0.13, 0], [0.155, 0.12], [0.165, 0.3], [0.19, 0.42], [0.12, 0.5], [0.045, 0.53]].map(([x, y]) => new THREE.Vector2(x, y));
  g = new THREE.LatheGeometry(prof, detail ? 14 : 8);
  g.scale(1.05, 1, 0.62);
  g.translate(0, 0.98, 0);
  add(g, P.torso, S.top);
  // neck + head
  g = new THREE.CylinderGeometry(0.04, 0.045, 0.09, r);
  g.translate(0, 1.52, 0);
  add(g, P.head, S.skin);
  g = new THREE.SphereGeometry(0.1, detail ? 14 : 8, detail ? 10 : 6);
  g.scale(0.92, 1.1, 1);
  g.translate(0, 1.63, 0);
  add(g, P.head, S.skin);
  // hair variants: 0 short, 1 long, 2 bun, 3 cap, 4 buzz
  const capTop = (rad: number, thetaLen = Math.PI * 0.55) => {
    const s = new THREE.SphereGeometry(rad, detail ? 14 : 8, detail ? 8 : 5, 0, Math.PI * 2, 0, thetaLen);
    s.scale(0.95, 1.12, 1.05);
    s.translate(0, 1.635, 0.006);
    return s;
  };
  add(capTop(0.108), P.hair, S.hair, 0);
  add(capTop(0.11, Math.PI * 0.62), P.hair, S.hair, 1);
  g = new THREE.BoxGeometry(0.19, 0.32, 0.05);
  g.translate(0, 1.5, 0.085);
  add(g, P.hair, S.hair, 1);
  add(capTop(0.108), P.hair, S.hair, 2);
  g = new THREE.SphereGeometry(0.05, 8, 6);
  g.translate(0, 1.74, 0.07);
  add(g, P.hair, S.hair, 2);
  add(capTop(0.112, Math.PI * 0.45), P.hair, S.hair, 3);
  g = new THREE.BoxGeometry(0.17, 0.015, 0.12);
  g.translate(0, 1.69, -0.12);
  add(g, P.hair, S.hair, 3);
  add(capTop(0.102, Math.PI * 0.5), P.hair, S.hair, 4);
  // arms
  for (const [side, up, lo] of [[-1, P.uArmL, P.fArmL], [1, P.uArmR, P.fArmR]] as const) {
    g = cap(0.05, 0.21);
    g.translate(side * 0.2, 1.28, 0);
    add(g, up, S.sleeveUp);
    g = cap(0.043, 0.19);
    g.translate(side * 0.2, 0.995, 0);
    add(g, lo, S.sleeveLow);
    g = new THREE.SphereGeometry(0.046, 8, 6);
    g.scale(0.9, 1.15, 0.7);
    g.translate(side * 0.2, 0.83, 0);
    add(g, lo, S.skin);
  }
  // props in the right hand: 11 glow stick, 12 phone
  g = new THREE.CylinderGeometry(0.013, 0.013, 0.28, 6);
  g.translate(0.2, 0.7, -0.02);
  add(g, P.prop, S.glow, 11);
  g = new THREE.BoxGeometry(0.075, 0.15, 0.012);
  g.translate(0.2, 0.78, -0.05);
  add(g, P.prop, S.screen, 12);

  const merged = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

const VERT = /* glsl */ `
attribute float aPart; attribute float aSlot; attribute float aVar;
attribute vec4 iPos;     // x, z, rotY, height scale
attribute vec4 iShape;   // girth, style, phase, tempo multiplier
attribute vec4 iVariant; // hair, sleeves, prop, energy bias
attribute vec3 iSkin; attribute vec3 iTop; attribute vec3 iBottom; attribute vec3 iHair;
uniform float uBeatTime, uEnergy, uDrop, uBeat, uTime, uBass, uBuild;
uniform vec3 uColA, uColC;
varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying vec3 vEmis;

mat3 rotX(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
mat3 rotY(float a){ float c=cos(a), s=sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
mat3 rotZ(float a){ float c=cos(a), s=sin(a); return mat3(c,s,0., -s,c,0., 0.,0.,1.); }

void main(){
  float part = aPart;
  // hide hairstyles / props this person doesn't have
  float hide = 0.0;
  if (aVar > -0.5) {
    if (aVar < 9.5) hide = step(0.5, abs(aVar - iVariant.x));
    else hide = step(0.5, abs(aVar - 10.0 - iVariant.z));
  }

  float style = iShape.y;
  float tau = uBeatTime * iShape.w + iShape.z;
  float e = clamp(uEnergy * iVariant.w, 0.0, 1.2);
  float pulse = 0.5 + 0.5*cos(6.28318*tau);   // 1 on the beat
  float sw = sin(3.14159*tau);                // slow sway, one cycle per two beats
  float idHash = fract(sin(iPos.x*12.9898 + iPos.y*78.233)*43758.5453);

  float thL = 0.12, thR = 0.12, psL = 0.15, psR = 0.15, bdL = 0.35, bdR = 0.35;
  float lean = 0.03*e, sway = 0.03*sw*e, twist = 0.05*sin(3.14159*tau*0.5 + idHash*6.0)*e;
  float nod = 0.12*e*pulse;
  float bodyY = -0.03*e*pulse;

  if (style < 0.5) {            // pumper
    thR = mix(0.3, 2.55, smoothstep(0.25, 0.8, e)); psR = 0.55; bdR = 0.15 + 0.9*pulse*e;
    thL = 0.2; bdL = 1.0;
  } else if (style < 1.5) {     // swayer
    sway = 0.12*sw*(0.4+e); thL = 0.25 + 0.2*sw; thR = 0.25 - 0.2*sw; bdL = 0.8; bdR = 0.9;
    nod = 0.06*pulse;
  } else if (style < 2.5) {     // jumper
    float up = smoothstep(0.45, 0.85, e);
    thL = mix(0.25, 2.8, up); thR = thL; psL = psR = 0.35; bdL = bdR = 0.25;
    bodyY += 0.3*uDrop*pow(max(0.0, sin(6.28318*tau)), 2.0) + 0.06*e*e*max(0.0, sin(6.28318*tau));
  } else if (style < 3.5) {     // waver: hands up, swaying side to side
    float a = mix(0.6, 2.5, clamp(e*1.4 + 0.25, 0.0, 1.0));
    thL = a + 0.35*sw; thR = a - 0.35*sw; psL = psR = 0.2; bdL = bdR = 0.25; sway = 0.08*sw;
  } else if (style < 4.5) {     // head-nodder, arms folded in front
    nod = 0.32*(0.3+e)*pulse; thL = thR = 0.15; psL = psR = 0.45; bdL = bdR = 1.55; bodyY *= 0.5;
  } else {                      // filming on a phone
    thR = 0.5; psR = 1.55; bdR = 0.55; thL = 0.15; bdL = 0.5; nod = 0.04*pulse;
  }
  // build-ups: everyone leans in and starts clapping-style arm motion near the top
  float bu = uBuild * step(style, 3.5);
  thL = mix(thL, 2.4 + 0.15*pulse, bu*bu*0.8);
  thR = mix(thR, 2.4 + 0.15*pulse, bu*bu*0.8);

  vec3 v = position; vec3 n = normal;
  vec3 W = vec3(0.0, 0.98, 0.0), NK = vec3(0.0, 1.5, 0.0);
  vec3 SL = vec3(-0.2, 1.43, 0.0), SR = vec3(0.2, 1.43, 0.0);
  vec3 EL = vec3(-0.2, 1.135, 0.0), ER = vec3(0.2, 1.135, 0.0);

  bool isFore = (part > 4.5 && part < 5.5) || (part > 6.5 && part < 7.5) || part > 9.5;
  bool isArm = part > 3.5 && part < 7.5 || part > 9.5;
  bool leftArm = part > 3.5 && part < 5.5;
  if (isFore) {
    vec3 E = leftArm ? EL : ER; mat3 m = rotX(leftArm ? bdL : bdR);
    v = m*(v-E)+E; n = m*n;
  }
  if (isArm) {
    vec3 Sh = leftArm ? SL : SR;
    mat3 m = rotZ(leftArm ? -thL : thR) * rotX(leftArm ? psL : psR);
    v = m*(v-Sh)+Sh; n = m*n;
  }
  if (part > 1.5 && part < 3.5) { mat3 m = rotX(-nod); v = m*(v-NK)+NK; n = m*n; }
  if (part > 0.5 && part < 7.5 || part > 9.5) {
    mat3 m = rotY(twist) * rotZ(sway) * rotX(-lean);
    v = m*(v-W)+W; n = m*n;
  }
  if (part > 7.5 && part < 9.5) {
    float side = part < 8.5 ? 1.0 : -1.0;
    mat3 m = rotX(0.12*sw*e*side);
    vec3 H = vec3(0.1*(part<8.5?-1.0:1.0), 0.92, 0.0);
    v = m*(v-H)+H; n = m*n;
  }
  v.y += bodyY;

  // per-person proportions and placement
  v.x *= iShape.x; v.z *= mix(1.0, iShape.x, 0.6);
  v *= iPos.w;
  mat3 ry = rotY(iPos.z);
  v = ry*v; n = ry*n;
  v += vec3(iPos.x, 0.0, iPos.y);
  if (hide > 0.5) v = vec3(0.0, -50.0, 0.0);

  // colours
  float sl = iVariant.y;
  vec3 col = iSkin;
  vEmis = vec3(0.0);
  if (aSlot > 0.5 && aSlot < 1.5) col = iTop;
  else if (aSlot > 1.5 && aSlot < 2.5) col = iBottom;
  else if (aSlot > 2.5 && aSlot < 3.5) col = iHair;
  else if (aSlot > 3.5 && aSlot < 4.5) col = vec3(0.05);
  else if (aSlot > 4.5 && aSlot < 5.5) col = sl > 0.5 ? iTop : iSkin;
  else if (aSlot > 5.5 && aSlot < 6.5) col = sl > 1.5 ? iTop : iSkin;
  else if (aSlot > 6.5 && aSlot < 7.5) { col = vec3(0.0); vEmis = mix(uColA, uColC, idHash) * (2.0 + 2.0*uBeat); }
  else if (aSlot > 7.5) { col = vec3(0.0); vEmis = vec3(1.4, 1.5, 1.8); }
  vCol = col;
  vN = normalize(n);
  vec4 w = modelMatrix * vec4(v, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
uniform vec3 uColA, uColB; uniform float uBass, uBeat, uFlash, uEnergy;
varying vec3 vN; varying vec3 vW; varying vec3 vCol; varying vec3 vEmis;
${GLSL_FOG}
${GLSL_POOLS}
void main(){
  vec3 N = normalize(vN);
  vec3 L = normalize(vec3(0.0, 11.0, -24.0) - vW);
  vec3 V = normalize(cameraPosition - vW);
  float diff = max(dot(N, L), 0.0);
  vec3 stage = mix(uColA, uColB, 0.5 + 0.5*N.x);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.2) * (0.45 + 0.55*max(dot(L, -V), 0.0));
  float top = max(N.y, 0.0);
  vec3 col = vCol * (vec3(0.035, 0.032, 0.05) + stage*diff*(0.35 + 0.7*uBass + 1.2*uFlash) + vec3(0.04)*top);
  col += stage * rim * (0.25 + 0.6*uBeat + 0.3*uEnergy);
  col += vCol * poolLight(vW.xz) * (0.6 + 0.6*top);
  col += vEmis;
  col = applyFog(col * 0.3, length(vW - cameraPosition));
  gl_FragColor = vec4(col, 1.0);
}`;

const SKIN = ['#f3cfb3', '#e5b38f', '#d09a73', '#b57b55', '#94603f', '#744628', '#57321c', '#3f2416'];
const TOPS = ['#0d0d10', '#f2f2f5', '#15151a', '#1e2a44', '#ff3fb4', '#7b2cff', '#22d3ee', '#a3e635', '#f97316', '#e11d48', '#2b2b33', '#fde047', '#3b82f6', '#111827', '#d4d4d8'];
const BOTTOMS = ['#1b2a4a', '#0e0e12', '#2a3550', '#3b3b42', '#d6cfc0', '#121212', '#4a5568', '#1f2937'];
const HAIR = ['#0b0806', '#2a1a10', '#4a2e1a', '#8a6236', '#d8b46a', '#eae6dd', '#ff4fa8', '#5b7bff', '#131010', '#5a1e14'];

export interface CrowdLayout {
  positions: { x: number; z: number }[];
}

/** Jittered placement: densest near the stage and around the visitor's own spot. */
export function layoutCrowd(count: number, seed = 7): CrowdLayout {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cands: { x: number; z: number; score: number }[] = [];
  const spacing = 0.78;
  const user = STAGE.userSpot;
  for (let z = -7.6; z < 38; z += spacing) {
    const half = 21 + (z + 8) * 0.25;
    for (let x = -half; x <= half; x += spacing) {
      const px = x + (rnd() - 0.5) * spacing * 0.8;
      const pz = z + (rnd() - 0.5) * spacing * 0.8;
      if (Math.hypot(px - user.x, pz - user.z) < 1.05) continue;
      if (Math.hypot(px - STAGE.crowdCam.x, pz - STAGE.crowdCam.z) < 1.25) continue;
      if (Math.hypot(Math.abs(px) - 16, pz - 14) < 1.8) continue;
      const toFront = Math.hypot(px * 0.8, pz + 4) / 42;
      const toUser = Math.hypot(px - user.x, pz - user.z) / 30;
      cands.push({ x: px, z: pz, score: Math.min(toFront, toUser * 1.3) + rnd() * 0.22 });
    }
  }
  cands.sort((a, b) => a.score - b.score);
  return { positions: cands.slice(0, count).map(({ x, z }) => ({ x, z })) };
}

export class Crowd {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;
  private readonly geos: THREE.BufferGeometry[] = [];

  constructor(show: Show, count: number, detailRadius: number) {
    this.material = new THREE.ShaderMaterial({ uniforms: { ...show.u }, vertexShader: VERT, fragmentShader: FRAG });
    const layout = layoutCrowd(count);
    const near: typeof layout.positions = [];
    const far: typeof layout.positions = [];
    for (const p of layout.positions) (Math.hypot(p.x - STAGE.userSpot.x, p.z - STAGE.userSpot.z) < detailRadius ? near : far).push(p);
    let s = 99;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
    const col = new THREE.Color();
    for (const [list, detail] of [[near, true], [far, false]] as const) {
      if (!list.length) continue;
      const body = buildBodyGeometry(detail);
      const geo = new THREE.InstancedBufferGeometry();
      for (const k of Object.keys(body.attributes)) geo.setAttribute(k, body.attributes[k]);
      const n = list.length;
      const iPos = new Float32Array(n * 4), iShape = new Float32Array(n * 4), iVar = new Float32Array(n * 4);
      const iSkin = new Float32Array(n * 3), iTop = new Float32Array(n * 3), iBottom = new Float32Array(n * 3), iHair = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const p = list[i];
        // face the stage, with a little individual angle
        const face = Math.atan2(p.x * 0.6, p.z + 14) * 0.8 + (rnd() - 0.5) * 0.5;
        iPos.set([p.x, p.z, face, 0.9 + rnd() * 0.2], i * 4);
        const r = rnd();
        const style = r < 0.24 ? 0 : r < 0.44 ? 1 : r < 0.64 ? 2 : r < 0.8 ? 3 : r < 0.92 ? 4 : 5;
        const tempo = style === 1 || style === 4 ? (rnd() < 0.3 ? 0.5 : 1) : style === 2 && rnd() < 0.15 ? 2 : 1;
        iShape.set([0.85 + rnd() * 0.35, style, (rnd() - 0.5) * 0.24, tempo], i * 4);
        const prop = style === 5 ? 2 : (style === 3 || style === 0) && rnd() < 0.22 ? 1 : 0;
        const hair = Math.floor(rnd() * 5);
        iVar.set([hair, Math.floor(rnd() * 3), prop, 0.75 + rnd() * 0.5], i * 4);
        col.set(pick(SKIN)).toArray(iSkin, i * 3);
        col.set(pick(TOPS)).toArray(iTop, i * 3);
        col.set(pick(BOTTOMS)).toArray(iBottom, i * 3);
        col.set(pick(HAIR)).toArray(iHair, i * 3);
      }
      geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 4));
      geo.setAttribute('iShape', new THREE.InstancedBufferAttribute(iShape, 4));
      geo.setAttribute('iVariant', new THREE.InstancedBufferAttribute(iVar, 4));
      geo.setAttribute('iSkin', new THREE.InstancedBufferAttribute(iSkin, 3));
      geo.setAttribute('iTop', new THREE.InstancedBufferAttribute(iTop, 3));
      geo.setAttribute('iBottom', new THREE.InstancedBufferAttribute(iBottom, 3));
      geo.setAttribute('iHair', new THREE.InstancedBufferAttribute(iHair, 3));
      geo.instanceCount = n;
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.frustumCulled = false; // instances span the whole floor
      this.group.add(mesh);
      this.geos.push(geo, body);
    }
  }

  update(_dt: number, _f: unknown) {
    /* animated entirely in the shader */
  }

  get count() {
    let n = 0;
    this.group.children.forEach((m) => (n += ((m as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount));
    return n;
  }

  dispose() {
    this.geos.forEach((g) => g.dispose());
    this.material.dispose();
  }
}
