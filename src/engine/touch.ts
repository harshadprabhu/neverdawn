/**
 * What goes off where the stage is touched: a burst of confetti, a flame, a burst of light, or (up in the sky) a firework;
 * and what gathers round the finger while it is held. Everything is one draw, moved by the graphics card from its start
 * time, and nothing is drawn when nothing is going off.
 */
import * as THREE from 'three';
import type { Show } from './show';
import { STAGE } from './Stage';
import { softSprite } from './textures';

export type Burst = 'confetti' | 'flame' | 'light';
export interface Spot { at: THREE.Vector3; on: 'stage' | 'wall' | 'crowd' | 'sky' }

const TOP = 15, WIDE = 19;

/** where on the festival a touch lands: the nearest of the stage's floor, its front, the screens behind it and the crowd; or else the sky */
export function spotOf(ray: THREE.Ray): Spot {
  const { origin: o, direction: d } = ray;
  let best = Infinity, spot: Spot | null = null;
  const meet = (t: number, on: Spot['on'], ok: (p: THREE.Vector3) => boolean, lift?: (p: THREE.Vector3) => void) => {
    if (!(t > 0.3) || t >= best) return;
    const at = ray.at(t, new THREE.Vector3());
    if (!ok(at)) return;
    lift?.(at);
    best = t;
    spot = { at, on };
  };
  if (d.y < 0) {
    meet((STAGE.floorY - o.y) / d.y, 'stage', (p) => Math.abs(p.x) < WIDE && p.z < STAGE.frontZ && p.z > STAGE.wallZ);
    // over the heads, not among the feet
    meet((1.5 - o.y) / d.y, 'crowd', (p) => p.z > STAGE.frontZ && p.z < 150 && Math.abs(p.x) < 110, (p) => { p.y = 2.4; });
  }
  if (d.z < 0) {
    meet((STAGE.frontZ - o.z) / d.z, 'stage', (p) => p.y > 0 && p.y <= STAGE.floorY && Math.abs(p.x) < WIDE + 4, (p) => { p.y = STAGE.floorY; p.z -= 0.6; });
    meet((STAGE.wallZ + 0.5 - o.z) / d.z, 'wall', (p) => p.y > STAGE.floorY && p.y < TOP && Math.abs(p.x) < WIDE);
  }
  if (spot) return spot;
  // up there: behind the stage when they look that way, else a good way off
  const away = d.z < -0.2 ? Math.min(140, Math.max(20, (-46 - o.z) / d.z)) : 60, at = ray.at(away, new THREE.Vector3());
  at.y = Math.max(8, at.y);
  return { at, on: 'sky' };
}

/** what comes next there: they take turns. No flames over the crowd's heads, against the screens or in somebody's face */
export function nextBurst(n: number, on: Spot['on'], near: boolean): Burst {
  const all: Burst[] = on === 'stage' && !near ? ['flame', 'confetti', 'light'] : ['confetti', 'light'];
  return all[n % all.length];
}

const KIND: Record<Burst, number> = { confetti: 1, flame: 2, light: 3 }, LASTS: Record<Burst, number> = { confetti: 4.2, flame: 1.5, light: 1.1 };
const SLOTS = 7;

export class Touch {
  readonly group = new THREE.Group();
  private readonly mat: THREE.ShaderMaterial;
  private readonly geo = new THREE.BufferGeometry();
  private readonly sprite = softSprite(64);
  private readonly points: THREE.Points;
  private next = 0;
  private until = 0;
  private lastGlare = -9;
  /** what's round the finger: where, and how much of it (0..1) */
  private readonly hold: THREE.Vector4;
  /** (drawn once behind the doors, so that its shader is there before the first touch) */
  private shown = 0;

  /** `glow`: how bright, less where the picture blooms anyway */
  constructor(private readonly show: Show, per: number, glow = 1) {
    // the last slot is the finger's own
    const n = (SLOTS + 1) * per, r = new Float32Array(n * 4), slot = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      r.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      // the first of each is its glare: one big soft light in the middle
      slot[i] = Math.floor(i / per) + (i % per ? 0 : 0.5);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.geo.setAttribute('aR', new THREE.BufferAttribute(r, 4));
    this.geo.setAttribute('aSlot', new THREE.BufferAttribute(slot, 1));
    const u = show.u;
    this.hold = new THREE.Vector4(0, 0, 0, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // light adds to the picture, paper covers it: both in one (see the last line of the shader)
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        uTime: u.uTime, uColA: u.uColA, uColB: u.uColB, uColC: u.uColC, uMap: { value: this.sprite }, uScale: { value: 1 }, uHold: { value: this.hold }, uGlow: { value: glow },
        // where and when; what it is, how big, and how bright its glare may be
        uAt: { value: Array.from({ length: SLOTS }, () => new THREE.Vector4(0, 0, 0, -100)) }, uIs: { value: Array.from({ length: SLOTS }, () => new THREE.Vector3(1, 1, 1)) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aR; attribute float aSlot;
        uniform float uTime, uScale, uGlow; uniform vec4 uAt[${SLOTS}]; uniform vec3 uIs[${SLOTS}]; uniform vec4 uHold; uniform vec3 uColA, uColB, uColC;
        varying vec4 vCol; varying vec3 vTurn;
        void main(){
          int s = int(aSlot); bool glare = fract(aSlot) > 0.25;
          vec3 p; float size = 0.0; vCol = vec4(0.0); vTurn = vec3(0.0);
          vec3 stage = aR.w < 0.34 ? uColA : aR.w < 0.67 ? uColB : uColC;
          float a = aR.x * 6.2832;
          if (s >= ${SLOTS}) {
            // round the finger: drawn in from all sides, faster and brighter the longer it is held
            float k = uHold.w;
            float c = fract(uTime * (0.5 + 1.1 * k) * (0.7 + 0.6 * aR.y) + aR.z), in1 = 1.0 - c, r = (0.5 + 2.2 * k) * in1 * in1 + 0.05;
            float turn = a + c * (2.0 + 4.0 * k);
            p = uHold.xyz + vec3(cos(turn) * r, 0.15 + (aR.w * 2.0 - 0.6) * r * 0.8, sin(turn) * r);
            vCol = vec4(mix(stage, vec3(1.0, 0.95, 0.85), c * 0.7) * k * smoothstep(0.0, 0.25, c) * 2.4, 0.0);
            size = 0.05 + 0.06 * k;
            if (glare) { p = uHold.xyz + vec3(0.0, 0.3, 0.0); size = 0.8 + 2.0 * k; vCol = vec4(mix(uColA, vec3(1.0), 0.45) * k * (0.5 + 0.06 * sin(uTime * 9.0)), 0.0); }
            if (k < 0.01) size = 0.0;
          } else {
            vec4 at = uAt[s]; vec3 is = uIs[s]; float t = uTime - at.w, big = is.y;
            if (t >= 0.0 && is.x < 1.5) {
              // confetti: thrown up out of one spot, slowed by the air, then it flutters down
              float T = t - aR.z * 0.06, up = 3.6 + 5.4 * aR.y, out1 = (1.2 + 3.4 * aR.w) * big, d = 1.0 - exp(-T * 2.6);
              p = at.xyz + vec3(cos(a) * out1, up * big, sin(a) * out1) * d / 1.6;
              float fall = max(0.0, T - 0.35);
              p.y -= fall * (0.75 + 0.6 * aR.z) + 0.2 * fall * fall;
              p.x += sin(T * 3.1 + aR.w * 30.0) * 0.22 * min(1.0, T); p.z += cos(T * 2.7 + aR.y * 20.0) * 0.18 * min(1.0, T);
              vec3 paper = aR.z < 0.24 ? uColA : aR.z < 0.48 ? uColC : aR.z < 0.7 ? vec3(1.0, 0.78, 0.25) : vec3(0.95);
              vTurn = vec3(T * (3.0 + 6.0 * aR.y) + a, abs(cos(T * (5.0 + 7.0 * aR.w) + a)), 1.0);
              size = 0.085 * step(0.0, T); vCol = vec4(paper * (0.75 + 0.5 * vTurn.y), smoothstep(${LASTS.confetti.toFixed(1)}, 3.0, t));
            } else if (t >= 0.0 && is.x < 2.5) {
              // a flame: one column of fire, wide at the foot, torn at the top
              float T = t - aR.x * 0.42, L = 0.62 + 0.3 * aR.y;
              if (T > 0.0 && T < L) {
                float k = T / L;
                p = at.xyz + vec3((aR.z - 0.5) * 0.4, 0.05, (aR.w - 0.5) * 0.3) * big;
                p.y += 5.2 * big * (1.0 - exp(-T * 3.6)) * (0.55 + 0.45 * aR.y);
                p.x += sin(T * 10.0 + aR.z * 30.0) * 0.32 * k * big; p.z += cos(T * 8.0 + aR.w * 20.0) * 0.24 * k * big;
                float heat = 1.0 - k;
                size = (0.45 + 0.95 * k) * big;
                vCol = vec4(mix(vec3(1.0, 0.2, 0.02), vec3(1.0, 0.8, 0.4), heat * heat) * heat * smoothstep(0.0, 0.05, T) * 0.55, 0.0);
              }
            } else if (t >= 0.0) {
              // light: a ring that runs out from the spot, and sparks thrown off it
              float d = 1.0 - exp(-t * 4.2), ring = step(aR.y, 0.55);
              vec3 dir = ring > 0.5 ? vec3(cos(a), 0.02, sin(a)) : normalize(vec3(cos(a), 0.25 + 1.3 * aR.z, sin(a)));
              p = at.xyz + vec3(0.0, 0.12, 0.0) + dir * d * big * (ring > 0.5 ? 2.9 : 1.2 + 2.6 * aR.w);
              p.y -= (1.0 - ring) * 1.6 * t * t;
              size = ring > 0.5 ? 0.11 : 0.075;
              vCol = vec4(mix(stage, vec3(1.0), 0.45) * 3.2 * pow(max(0.0, 1.0 - t / ${LASTS.light.toFixed(1)}), 1.6), 0.0);
            }
            if (glare) {
              float g = is.x < 1.5 ? 0.35 : 1.0, fade = exp(-max(0.0, t) * (is.x > 1.5 && is.x < 2.5 ? 3.2 : 6.5));
              vec3 warm = is.x > 1.5 && is.x < 2.5 ? vec3(1.0, 0.5, 0.18) : mix(uColA, vec3(1.0), 0.5);
              p = at.xyz + vec3(0.0, 0.5 * big, 0.0); vTurn = vec3(0.0); size = t >= 0.0 && fade > 0.01 ? 4.6 * big : 0.0; vCol = vec4(warm * g * fade * is.z * 0.6, 0.0);
            }
            if (t < 0.0 || t > ${LASTS.confetti.toFixed(1)}) size = 0.0;
          }
          if (size <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          if (vTurn.z < 0.5) vCol.rgb *= uGlow;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          // (metres to pixels on this lens; far off, a spark is never less than a dot)
          gl_PointSize = max((vTurn.z > 0.5 ? 6.5 : 2.4) * uScale, uScale * 450.0 * projectionMatrix[1][1] * size / max(0.2, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec4 vCol; varying vec3 vTurn;
        void main(){
          if (vTurn.z > 0.5) {
            // a slip of paper, turning over
            vec2 q = gl_PointCoord - 0.5; float c = cos(vTurn.x), s = sin(vTurn.x); q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
            if (abs(q.x) > 0.34 || abs(q.y) > 0.05 + 0.2 * vTurn.y) discard;
            gl_FragColor = vec4(vCol.rgb * vCol.a, vCol.a);
          } else {
            float a = texture2D(uMap, gl_PointCoord).a;
            gl_FragColor = vec4(vCol.rgb * a, 0.0);
          }
        }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
  }

  setScale(s: number) {
    this.mat.uniforms.uScale.value = s;
  }

  fire(at: THREE.Vector3, is: Burst, time: number, size = 1) {
    const i = this.next++ % SLOTS, u = this.mat.uniforms;
    (u.uAt.value as THREE.Vector4[])[i].set(at.x, at.y, at.z, time);
    // (quick taps don't make a strobe: a glare at most three times a second, and hardly any with Reduce flashing on)
    const glare = time - this.lastGlare < 0.34 ? 0 : this.show.reduceFlashing ? 0.2 : 1;
    if (glare) this.lastGlare = time;
    (u.uIs.value as THREE.Vector3[])[i].set(KIND[is], size, glare);
    this.until = Math.max(this.until, time + LASTS[is]);
  }

  /** what's round the finger; 0: nothing */
  gather(at: THREE.Vector3 | null, k: number) {
    if (at) this.hold.set(at.x, at.y, at.z, k);
    else this.hold.w = 0;
  }

  update(time: number) {
    if (this.shown < 3) this.shown++;
    this.points.visible = this.shown < 3 || this.hold.w > 0.01 || time < this.until;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.sprite.dispose();
  }
}
