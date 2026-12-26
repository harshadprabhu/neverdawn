/**
 * Big-show effects, fired by the music analysis:
 *  - fireworks: shells launched from behind the stage when a drop lands and on every
 *    32nd beat of a drop, bursting into coloured sparks with gravity and fade
 *  - flame jets: columns of fire along the stage front on the downbeats right after a drop
 * All particles are animated on the GPU from launch times; nothing is simulated on the CPU.
 */
import * as THREE from 'three';
import type { AudioFeatures } from '../audio/Analyzer';
import type { Show } from './show';
import { STAGE } from './Stage';
import { softSprite } from './textures';

const SHELLS = 10;
const SPARKS = 260;
const FLAMES = [-18, -13, -8.5, -3, 3, 8.5, 13, 18];
const FLAME_P = 90;

const FOUNTAINS = [-9.5, -6.8, 6.8, 9.5];
const SPARK_P = 260;

export class Pyro {
  readonly group = new THREE.Group();
  private readonly sprite = softSprite();
  private readonly fwMat: THREE.ShaderMaterial;
  private readonly flameMat: THREE.ShaderMaterial;
  private readonly geos: THREE.BufferGeometry[] = [];
  private nextShell = 0;
  private lastDrop = 0;
  private lastFwBeat = -1;
  private lastFlameBeat = -1;
  private dropBeat = -100;
  private readonly shellT = new Float32Array(SHELLS).fill(-100);
  private readonly shellPos: THREE.Vector3[] = Array.from({ length: SHELLS }, () => new THREE.Vector3());
  private readonly shellCol: THREE.Color[] = Array.from({ length: SHELLS }, () => new THREE.Color());
  /** 0..1 warm light from the flames, read by the engine for the stage glow */
  flameGlow = 0;

  private readonly sparkMat: THREE.ShaderMaterial;
  /** a band is on stage */
  band = false;

  constructor(private readonly show: Show) {
    // ---- fireworks ---------------------------------------------------------------
    const n = SHELLS * SPARKS;
    const aShell = new Float32Array(n), aDir = new Float32Array(n * 4);
    for (let s = 0; s < SHELLS; s++)
      for (let k = 0; k < SPARKS; k++) {
        const i = s * SPARKS + k;
        aShell[i] = s;
        // even sphere of directions + random speed and life
        const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
        aDir.set([r * Math.cos(th), u, r * Math.sin(th), 0.75 + Math.random() * 0.5], i * 4);
      }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    fg.setAttribute('aShell', new THREE.BufferAttribute(aShell, 1));
    fg.setAttribute('aDir', new THREE.BufferAttribute(aDir, 4));
    this.fwMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: show.u.uTime,
        uShellT: { value: this.shellT },
        uShellPos: { value: this.shellPos },
        uShellCol: { value: this.shellCol },
        uMap: { value: this.sprite },
        uScale: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute float aShell; attribute vec4 aDir;
        uniform float uTime, uScale; uniform float uShellT[${SHELLS}]; uniform vec3 uShellPos[${SHELLS}]; uniform vec3 uShellCol[${SHELLS}];
        varying vec3 vCol; varying float vA;
        void main(){
          int s = int(aShell);
          float t = uTime - uShellT[s];
          vec3 burst = uShellPos[s];
          vec3 launch = vec3(burst.x * 0.6, 0.0, -34.0);
          float rise = 1.3;
          vec3 p; float size; vA = 0.0; vCol = uShellCol[s];
          if (t < 0.0 || t > rise + 3.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          if (t < rise) {
            // the rising shell: only a few sparks draw it as a trail
            float k = t / rise;
            p = mix(launch, burst, 1.0 - (1.0 - k) * (1.0 - k)) - vec3(0.0, aDir.w * 1.5 * (1.0 - k), 0.0);
            vA = step(0.93, fract(aDir.w * 17.0)) * 0.9;
            vCol = vec3(1.0, 0.85, 0.6);
            size = 0.8;
          } else {
            float tb = t - rise;
            float speed = 15.0 * aDir.w;
            p = burst + aDir.xyz * speed * (1.0 - exp(-tb * 2.2)) / 2.2;
            p.y -= 2.2 * tb * tb;
            vA = clamp(1.0 - tb / (2.4 + aDir.w), 0.0, 1.0);
            vA *= 0.75 + 0.25 * sin(tb * 40.0 + aDir.w * 60.0); // crackle
            size = 1.4;
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uScale * size * 260.0 / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying vec3 vCol; varying float vA;
        void main(){ float a = texture2D(uMap, gl_PointCoord).a * vA; gl_FragColor = vec4(vCol * a * 2.5, a); }`,
    });
    const fw = new THREE.Points(fg, this.fwMat);
    fw.frustumCulled = false;
    this.group.add(fw);
    this.geos.push(fg);

    // ---- flame jets -------------------------------------------------------------------
    const m = FLAMES.length * FLAME_P;
    const fp = new Float32Array(m * 3), fr = new Float32Array(m * 4);
    FLAMES.forEach((x, j) => {
      for (let k = 0; k < FLAME_P; k++) {
        const i = j * FLAME_P + k;
        fp.set([x, STAGE.floorY + 0.1, STAGE.frontZ - 0.9], i * 3);
        fr.set([Math.random(), Math.random(), Math.random(), j], i * 4);
      }
    });
    const flg = new THREE.BufferGeometry();
    flg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    flg.setAttribute('aR', new THREE.BufferAttribute(fr, 4));
    this.flameMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: show.u.uTime, uFire: { value: -100 }, uMap: { value: this.sprite }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aR; uniform float uTime, uFire, uScale; varying float vA; varying float vHeat;
        void main(){
          float t = uTime - uFire - aR.x * 0.25;
          float life = 0.9;
          if (t < 0.0 || t > life) { gl_Position = vec4(2.0,2.0,2.0,1.0); gl_PointSize = 0.0; vA = 0.0; return; }
          float k = t / life;
          vec3 p = position;
          p.y += 9.0 * (1.0 - exp(-t * 3.5)) * (0.6 + 0.4 * aR.y);
          p.x += sin(t * 9.0 + aR.z * 30.0) * 0.35 * k;
          p.z += cos(t * 7.0 + aR.y * 20.0) * 0.25 * k;
          vA = (1.0 - k) * smoothstep(0.0, 0.05, t);
          vHeat = 1.0 - k;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uScale * (300.0 + 700.0 * k) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying float vA; varying float vHeat;
        void main(){
          float a = texture2D(uMap, gl_PointCoord).a * vA;
          vec3 c = mix(vec3(1.0, 0.25, 0.03), vec3(1.0, 0.85, 0.45), vHeat * vHeat);
          gl_FragColor = vec4(c * a * 2.2, a);
        }`,
    });
    const fl = new THREE.Points(flg, this.flameMat);
    fl.frustumCulled = false;
    this.group.add(fl);
    this.geos.push(flg);
    this.sparkMat = this.sparks(show);
  }

  /** the machines at the front of the stage that throw up silver sparks */
  private sparks(show: Show) {
    const n = FOUNTAINS.length * SPARK_P, p = new Float32Array(n * 3), r = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      p.set([FOUNTAINS[Math.floor(i / SPARK_P)], STAGE.floorY + 0.1, STAGE.frontZ - 0.7], i * 3);
      r.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aR', new THREE.BufferAttribute(r, 4));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: show.u.uTime, uFire: { value: -100 }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aR; uniform float uTime, uFire, uScale; varying float vA;
        void main(){
          float t = uTime - uFire - aR.x * 2.6, life = 0.75 + 0.35 * aR.y;
          if (t < 0.0 || t > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; return; }
          float a = aR.z * 6.2832, out1 = 0.75 * aR.w;
          vec3 p = position + vec3(cos(a) * out1 * t, (6.6 + 1.6 * aR.y) * t - 4.9 * t * t, sin(a) * out1 * t);
          vA = (1.0 - t / life) * (0.5 + 0.5 * fract(aR.w * 17.0 + uTime * 9.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = max(1.2, uScale * 34.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * 2.6 * vA * max(0.0, 1.0 - d), 1.0); }',
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.geos.push(g);
    return mat;
  }

  setScale(s: number) {
    this.sparkMat.uniforms.uScale.value = s;
    this.fwMat.uniforms.uScale.value = s;
    this.flameMat.uniforms.uScale.value = s;
  }

  /** A volley of shells outside the music's own cues (New Year's midnight). */
  celebrate(time: number, count: number) {
    this.launch(time, count);
  }

  /** One shell that bursts at a place somebody pointed at: it is nearly there already when they do. */
  burstAt(at: THREE.Vector3, time: number) {
    const s = this.nextShell++ % SHELLS, pal = this.show.palette;
    this.shellT[s] = time - 0.95;
    this.shellPos[s].copy(at);
    this.shellCol[s].copy(pal[this.nextShell % 3] ?? new THREE.Color(1, 1, 1)).lerp(new THREE.Color(1, 1, 1), 0.2);
  }

  /** the spark machines at the front of the stage */
  fountains(time: number) {
    if (time - this.sparkMat.uniforms.uFire.value > 1.5) this.sparkMat.uniforms.uFire.value = time;
  }

  private launch(time: number, count: number) {
    const pal = this.show.palette;
    for (let i = 0; i < count; i++) {
      const s = this.nextShell++ % SHELLS;
      this.shellT[s] = time + i * 0.18;
      this.shellPos[s].set((Math.random() - 0.5) * 70, 38 + Math.random() * 22, -30 + Math.random() * 10);
      this.shellCol[s].copy(pal[3 + Math.floor(Math.random() * 5)] ?? pal[0] ?? new THREE.Color(1, 1, 1));
    }
  }

  update(dt: number, f: AudioFeatures, time: number, reduceFlashing: boolean) {
    if (f.dropPulse > 0.95 && this.lastDrop <= 0.95) {
      this.dropBeat = f.beatCount;
      this.launch(time, 6);
    }
    this.lastDrop = f.dropPulse;
    const since = f.beatCount - this.dropBeat;
    if (f.state === 'drop' && f.beat) {
      if (since > 0 && since % 32 === 0 && f.beatCount !== this.lastFwBeat) {
        this.lastFwBeat = f.beatCount;
        this.launch(time, 4);
      }
      // flames on the first eight beats of a drop, every other beat, then on each 16th beat
      if (!reduceFlashing && f.beatCount !== this.lastFlameBeat && ((since >= 0 && since < 8 && since % 2 === 0) || (since > 0 && since % 16 === 0))) {
        this.lastFlameBeat = f.beatCount;
        // a band gets the sparks: flames that close would hide them
        if (this.band) {
          if (time - this.sparkMat.uniforms.uFire.value > 4) this.sparkMat.uniforms.uFire.value = time;
        } else this.flameMat.uniforms.uFire.value = time;
      }
    }
    const ft = time - this.flameMat.uniforms.uFire.value;
    this.flameGlow = ft >= 0 && ft < 1 ? 1 - ft : Math.max(0, this.flameGlow - dt * 2);
  }

  dispose() {
    this.geos.forEach((g) => g.dispose());
    this.fwMat.dispose();
    this.flameMat.dispose();
    this.sparkMat.dispose();
    this.sprite.dispose();
  }
}
