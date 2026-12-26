/**
 * Shared "show state": one set of uniforms every shader reads, updated once per frame from
 * the audio analysis. Keeping them in one place means the LED walls, beams, crowd and floor
 * all move from the same numbers.
 */
import * as THREE from 'three';
import type { AudioFeatures } from '../audio/Analyzer';
import type { PerformerConfig } from '../config/performers';

export const MAX_POOLS = 20;

export interface ShowUniforms {
  uTime: { value: number };
  uBass: { value: number };
  uMid: { value: number };
  uHigh: { value: number };
  uLevel: { value: number };
  uBeat: { value: number };
  uPhase: { value: number };
  uBeatTime: { value: number };
  uEnergy: { value: number };
  uDrop: { value: number };
  uBuild: { value: number };
  uColA: { value: THREE.Color };
  uColB: { value: THREE.Color };
  uColC: { value: THREE.Color };
  uSpec: { value: THREE.DataTexture };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
  /** light pools where beams hit: xyz = x, z, radius ; w = intensity */
  uPools: { value: THREE.Vector4[] };
  uPoolCol: { value: THREE.Color[] };
  uFlash: { value: number };
}

export class Show {
  readonly u: ShowUniforms;
  private readonly specData = new Uint8Array(64 * 4);
  /** palette for the current performer */
  palette: THREE.Color[] = [];
  private paletteIndex = 0;
  private lastBeatCount = 0;
  beatTime = 0;
  /** flash limiter: never more than ~3 flashes per second (photosensitivity guideline) */
  private lastFlash = -1;
  reduceFlashing = false;

  constructor() {
    const tex = new THREE.DataTexture(this.specData, 64, 1, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.u = {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uHigh: { value: 0 },
      uLevel: { value: 0 },
      uBeat: { value: 0 },
      uPhase: { value: 0 },
      uBeatTime: { value: 0 },
      uEnergy: { value: 0 },
      uDrop: { value: 0 },
      uBuild: { value: 0 },
      uColA: { value: new THREE.Color('#7b2cff') },
      uColB: { value: new THREE.Color('#1f6bff') },
      uColC: { value: new THREE.Color('#ff2fb3') },
      uSpec: { value: tex },
      uFogColor: { value: new THREE.Color('#05040b') },
      uFogDensity: { value: 0.0095 },
      uPools: { value: Array.from({ length: MAX_POOLS }, () => new THREE.Vector4(0, 0, 1, 0)) },
      uPoolCol: { value: Array.from({ length: MAX_POOLS }, () => new THREE.Color(0, 0, 0)) },
      uFlash: { value: 0 },
    };
  }

  /** Stage colours for an act: three main colours, plus white for the beams. */
  setColors(a: string, b: string, c: string) {
    this.palette = [a, b, c, a, b, c, '#ffffff'].map((x) => new THREE.Color(x));
    this.u.uColA.value.copy(this.palette[0]);
    this.u.uColB.value.copy(this.palette[1]);
    this.u.uColC.value.copy(this.palette[2]);
  }

  setPerformer(p: PerformerConfig) {
    this.palette = [p.palette.primary, p.palette.secondary, p.palette.accent, ...p.palette.beam].map((c) => new THREE.Color(c));
    this.u.uColA.value.copy(this.palette[0]);
    this.u.uColB.value.copy(this.palette[1]);
    this.u.uColC.value.copy(this.palette[2]);
  }

  update(dt: number, f: AudioFeatures, time: number) {
    const u = this.u;
    u.uTime.value = time;
    u.uBass.value = f.bass;
    u.uMid.value = f.mid;
    u.uHigh.value = f.high;
    u.uLevel.value = f.level;
    u.uBeat.value = f.beatPulse;
    u.uPhase.value = f.beatPhase;
    this.beatTime = f.beatCount + f.beatPhase;
    u.uBeatTime.value = this.beatTime;
    u.uEnergy.value = f.energy;
    u.uDrop.value = f.dropPulse;
    u.uBuild.value = f.buildUp;

    for (let i = 0; i < 64; i++) this.specData[i * 4] = f.spectrum[i];
    u.uSpec.value.needsUpdate = true;

    // Palette rotation: every 8 detected beats, faster in a drop
    const step = f.state === 'drop' ? 4 : 8;
    // (a new track or a seek restarts the beat count: start counting again from there)
    if (f.beatCount < this.lastBeatCount) this.lastBeatCount = f.beatCount;
    if (f.beat && f.beatCount - this.lastBeatCount >= step) {
      this.lastBeatCount = f.beatCount;
      this.paletteIndex = (this.paletteIndex + 1) % 3;
    }
    const pa = this.palette[this.paletteIndex % 3];
    const pb = this.palette[(this.paletteIndex + 1) % 3];
    const pc = this.palette[(this.paletteIndex + 2) % 3];
    if (pa) {
      const k = 1 - Math.exp(-dt * 2.5);
      u.uColA.value.lerp(pa, k);
      u.uColB.value.lerp(pb, k);
      u.uColC.value.lerp(pc, k);
    }

    // Flash on strong beats in a drop, rate-limited (≤ 3 per second; see `flashed`)
    if (f.beat && f.state === 'drop' && !this.reduceFlashing && time - this.lastFlash > 0.34) {
      u.uFlash.value = 0.6 + 0.4 * f.dropPulse;
      this.lastFlash = time;
    }
    u.uFlash.value *= Math.exp(-dt * 10);
  }

  /** something else has just lit everything up: the next beat leaves it at that, so the two never add up to a white screen */
  flashed(time: number) {
    this.lastFlash = time + 0.2;
  }
}

/** GLSL helpers shared by shaders. */
export const GLSL_FOG = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
vec3 applyFog(vec3 col, float dist) {
  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  return mix(col, uFogColor, clamp(f, 0.0, 1.0));
}
`;

export const GLSL_POOLS = /* glsl */ `
uniform vec4 uPools[${MAX_POOLS}];
uniform vec3 uPoolCol[${MAX_POOLS}];
vec3 poolLight(vec2 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < ${MAX_POOLS}; i++) {
    vec4 pl = uPools[i];
    if (pl.w <= 0.001) continue;
    float d = length(p - pl.xy) / pl.z;
    float k = smoothstep(1.0, 0.0, d);
    acc += uPoolCol[i] * pl.w * k * k;
  }
  return acc;
}
`;
