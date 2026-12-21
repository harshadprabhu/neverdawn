/**
 * Atmosphere and effects, all GPU-animated:
 *  - haze: large soft sprites drifting through the light, tinted by the stage colours
 *  - CO2 jets: white plumes fired from the stage lip when a drop lands, and on strong
 *    downbeats during a drop
 *  - confetti: launched from the truss on alternate drops
 */
import * as THREE from 'three';
import type { AudioFeatures } from '../audio/Analyzer';
import type { Show } from './show';
import { STAGE } from './Stage';
import { softSprite } from './textures';

const JETS = [-15, -9, -4, 4, 9, 15];

export class Particles {
  readonly group = new THREE.Group();
  private readonly sprite = softSprite();
  private readonly hazeMat: THREE.ShaderMaterial;
  private readonly jetMat: THREE.ShaderMaterial;
  private readonly confMat: THREE.ShaderMaterial;
  private readonly geos: THREE.BufferGeometry[] = [];
  private lastDrop = 0;
  private drops = 0;
  private lastJetBeat = -1;

  constructor(show: Show, hazeCount: number) {
    // ---- haze ------------------------------------------------------------------
    const hp = new Float32Array(hazeCount * 3), hs = new Float32Array(hazeCount);
    for (let i = 0; i < hazeCount; i++) {
      hp[i * 3] = (Math.random() - 0.5) * 64;
      hp[i * 3 + 1] = 0.8 + Math.random() * 15;
      hp[i * 3 + 2] = -22 + Math.random() * 56;
      hs[i] = Math.random();
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(hp, 3));
    hg.setAttribute('aSeed', new THREE.BufferAttribute(hs, 1));
    this.hazeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...show.u, uMap: { value: this.sprite }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime, uScale; varying float vA; varying float vS; varying vec3 vW;
        void main(){
          vec3 p = position;
          p.x += sin(uTime*0.05 + aSeed*20.0)*3.0;
          p.y += sin(uTime*0.07 + aSeed*11.0)*0.8;
          p.z += cos(uTime*0.04 + aSeed*7.0)*2.0;
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          vW = (modelMatrix*vec4(p,1.0)).xyz;
          gl_PointSize = uScale * (900.0 + aSeed*900.0) / -mv.z;
          vS = aSeed;
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec3 uColA, uColB; uniform float uBass, uEnergy, uFlash; varying float vS; varying vec3 vW;
        void main(){
          float a = texture2D(uMap, gl_PointCoord).a;
          float nearStage = smoothstep(30.0, -15.0, vW.z);
          vec3 c = mix(uColA, uColB, vS) * (0.012 + 0.03*uBass*uEnergy + 0.03*uFlash) * (0.4 + nearStage);
          gl_FragColor = vec4(c*a, a);
        }`,
    });
    const haze = new THREE.Points(hg, this.hazeMat);
    haze.frustumCulled = false;
    this.group.add(haze);
    this.geos.push(hg);

    // ---- CO2 jets -------------------------------------------------------------------
    const per = 140;
    const jn = JETS.length * per;
    const jp = new Float32Array(jn * 3), jv = new Float32Array(jn * 4);
    for (let j = 0; j < JETS.length; j++)
      for (let k = 0; k < per; k++) {
        const i = j * per + k;
        jp.set([JETS[j], STAGE.floorY + 0.1, STAGE.frontZ - 0.6], i * 3);
        jv.set([(Math.random() - 0.5) * 1.4, 9 + Math.random() * 5, (Math.random() - 0.5) * 1.4, Math.random() * 0.9], i * 4);
      }
    const jg = new THREE.BufferGeometry();
    jg.setAttribute('position', new THREE.BufferAttribute(jp, 3));
    jg.setAttribute('aVel', new THREE.BufferAttribute(jv, 4));
    this.jetMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: show.u.uTime, uFire: { value: -100 }, uMap: { value: this.sprite }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aVel; uniform float uTime, uFire, uScale; varying float vA;
        void main(){
          float t = uTime - uFire - aVel.w;
          float life = 1.6;
          vec3 p = position;
          if (t < 0.0 || t > life) { vA = 0.0; gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
          float drag = 1.0 - exp(-t*2.2);
          p += vec3(aVel.x*t*2.0, aVel.y*drag/2.2, aVel.z*t*2.0);
          vA = (1.0 - t/life) * smoothstep(0.0, 0.08, t);
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          gl_PointSize = uScale * (200.0 + 900.0*t) / -mv.z;
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying float vA;
        void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA * 0.35; gl_FragColor = vec4(vec3(0.9,0.93,1.0)*a, a); }`,
    });
    const jets = new THREE.Points(jg, this.jetMat);
    jets.frustumCulled = false;
    this.group.add(jets);
    this.geos.push(jg);

    // ---- confetti ---------------------------------------------------------------------
    const cn = 900;
    const cp = new Float32Array(cn * 3), cv = new Float32Array(cn * 4);
    for (let i = 0; i < cn; i++) {
      cp.set([(Math.random() - 0.5) * 36, 15.5, -11 + Math.random() * 3], i * 3);
      cv.set([(Math.random() - 0.5) * 6, 2 + Math.random() * 5, 4 + Math.random() * 9, Math.random()], i * 4);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.BufferAttribute(cp, 3));
    cg.setAttribute('aVel', new THREE.BufferAttribute(cv, 4));
    this.confMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...show.u, uFire: { value: -100 }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aVel; uniform float uTime, uFire, uScale; varying float vA; varying float vS;
        void main(){
          float t = uTime - uFire;
          vS = aVel.w;
          if (t < 0.0 || t > 14.0) { vA = 0.0; gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; return; }
          float burst = 1.0 - exp(-t*1.8);
          vec3 p = position + vec3(aVel.x, aVel.y, aVel.z) * burst / 1.8;
          p.y -= max(0.0, t - 0.6) * (0.9 + aVel.w*0.6);
          p.x += sin(t*2.0 + aVel.w*30.0)*0.5;
          p.y = max(p.y, 0.05);
          vA = smoothstep(14.0, 10.0, t);
          vec4 mv = modelViewMatrix*vec4(p,1.0);
          gl_PointSize = uScale * 55.0 / -mv.z * (0.6 + 0.4*abs(sin(t*6.0 + aVel.w*40.0)));
          gl_Position = projectionMatrix*mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColA, uColB, uColC; varying float vA; varying float vS;
        void main(){
          vec3 c = vS < 0.33 ? uColA : vS < 0.66 ? uColC : vec3(1.0);
          gl_FragColor = vec4(c*1.4, vA);
        }`,
    });
    const conf = new THREE.Points(cg, this.confMat);
    conf.frustumCulled = false;
    this.group.add(conf);
    this.geos.push(cg);
  }

  /** pixel ratio / viewport height compensation for point sizes */
  setScale(s: number) {
    this.hazeMat.uniforms.uScale.value = s;
    this.jetMat.uniforms.uScale.value = s;
    this.confMat.uniforms.uScale.value = s;
  }

  update(f: AudioFeatures, time: number) {
    // a drop landing fires the jets; on alternate drops, confetti too
    if (f.dropPulse > 0.95 && this.lastDrop <= 0.95) {
      this.jetMat.uniforms.uFire.value = time;
      this.drops++;
      if (this.drops % 2 === 0) this.confMat.uniforms.uFire.value = time;
    }
    this.lastDrop = f.dropPulse;
    // during a drop, extra blasts on every 16th detected beat
    if (f.state === 'drop' && f.beat && f.beatCount % 16 === 0 && f.beatCount !== this.lastJetBeat && time - this.jetMat.uniforms.uFire.value > 3) {
      this.lastJetBeat = f.beatCount;
      this.jetMat.uniforms.uFire.value = time;
    }
  }

  dispose() {
    this.geos.forEach((g) => g.dispose());
    this.hazeMat.dispose();
    this.jetMat.dispose();
    this.confMat.dispose();
    this.sprite.dispose();
  }
}
