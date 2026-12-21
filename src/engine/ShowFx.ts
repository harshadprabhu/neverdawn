/**
 * Big-show lighting effects:
 *  - beam fans: a row of sharp beam fixtures along the stage line and on the tower tops, each
 *    throwing a fan of narrow white shafts that open up, cross over and sweep with the music
 *  - laser sheets: flat planes of laser light that cross above the crowd into a lattice
 *    (always aimed upward, so the lowest edge stays well above head height)
 *  - phone lights: thousands of small lights held up in the crowd, mostly in quiet passages
 *  - LED edge lines: long dotted white lines along the stage front, as on a real festival deck
 * Everything is instanced or a single mesh, and the counts follow the graphics quality level.
 */
import * as THREE from 'three';
import { GLSL_FOG, type Show } from './show';
import { STAGE } from './Stage';
import type { AudioFeatures } from '../audio/Analyzer';

const BEAM_LEN = 150;
const BEAMS_PER_FIXTURE = 7;

type FanPattern = 'up' | 'cross' | 'vee' | 'sweep';
const PATTERNS: FanPattern[] = ['up', 'cross', 'vee', 'sweep'];

interface Fixture {
  pos: THREE.Vector3;
  side: number; // -1 left half, 1 right half
  index: number;
  high: boolean; // on a tower top
}

interface Sheet {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  origin: THREE.Vector3;
  side: number;
  index: number;
}

export class ShowFx {
  readonly group = new THREE.Group();
  private readonly disposables: { dispose(): void }[] = [];
  private readonly fixtures: Fixture[] = [];
  private beams: THREE.InstancedMesh | null = null;
  private readonly sheets: Sheet[] = [];
  private phoneMat: THREE.ShaderMaterial | null = null;
  private stripMat: THREE.ShaderMaterial | null = null;
  private readonly dummy = new THREE.Object3D();
  private readonly dir = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private beamLevel = 0;
  private sheetLevel = 0;
  private phoneLevel = 0;
  private pattern: FanPattern = 'up';
  private patternBeat = 0;

  constructor(private readonly show: Show, opts: { fixtures: number; sheets: number; phones: number }) {
    this.buildBeams(opts.fixtures);
    this.buildSheets(opts.sheets);
    this.buildPhones(opts.phones);
    this.buildStrips();
  }

  // ---------------------------------------------------------------------------
  private buildBeams(count: number) {
    if (count <= 0) return;
    // ground row along the stage line, spread wide, plus a few on the tower tops
    const towerTops = [
      [26, 30, -27], [37.5, 42, -31], [51, 34, -28],
    ];
    const ground = Math.max(4, count - 6);
    for (let i = 0; i < ground; i++) {
      const x = -68 + (136 * i) / (ground - 1);
      this.fixtures.push({ pos: new THREE.Vector3(x, Math.abs(x) < 23 ? STAGE.floorY + 0.2 : 0.4, Math.abs(x) < 23 ? STAGE.frontZ - 0.3 : -9.4 - Math.abs(x) * 0.02), side: Math.sign(x) || 1, index: i, high: false });
    }
    for (const [x, y, z] of towerTops)
      for (const side of [-1, 1]) {
        if (this.fixtures.length >= count) break;
        this.fixtures.push({ pos: new THREE.Vector3(side * x, y + 0.5, z), side, index: this.fixtures.length, high: true });
      }

    // a beam = two crossed quads along +z, narrow at the lamp and a little wider far away
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const w0 = 0.07, w1 = 0.9;
    for (let q = 0; q < 2; q++) {
      const b = pos.length / 3;
      for (const [s, z] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        const w = z === 0 ? w0 : w1;
        if (q === 0) pos.push(s * w, 0, z);
        else pos.push(0, s * w, z);
        uv.push(s < 0 ? 0 : 1, z);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vCol;
        void main(){
          vUv = uv;
          #ifdef USE_INSTANCING_COLOR
            vCol = instanceColor;
          #else
            vCol = vec3(1.0);
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vCol;
        void main(){
          float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float core = pow(clamp(across, 0.0, 1.0), 3.0);
          float fade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.4) * (0.35 + 0.65 * smoothstep(0.0, 0.02, vUv.y));
          float a = core * fade;
          gl_FragColor = vec4(vCol * a, a);
        }`,
    });
    const n = this.fixtures.length * BEAMS_PER_FIXTURE;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) mesh.setColorAt(i, this.col.setRGB(0, 0, 0));
    mesh.frustumCulled = false;
    this.beams = mesh;
    this.group.add(mesh);
    this.disposables.push(geo, mat);
  }

  // ---------------------------------------------------------------------------
  private buildSheets(count: number) {
    if (count <= 0) return;
    // one triangle per sheet: the lamp at v=0, the far edge at v=1, u runs across the sheet
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -1, 0, 1, 1, 0, 1], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 0, 0, 1, 1, 1], 2));
    this.disposables.push(geo);
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const k = Math.floor(i / 2);
      const x = side * (8 + k * 14);
      const origin = new THREE.Vector3(x, STAGE.floorY + 1.2, STAGE.frontZ - 0.4);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color('#ff2238') }, uIntensity: { value: 0 }, uTime: this.show.u.uTime },
        vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uIntensity, uTime; varying vec2 vUv;
          void main(){
            // u across the sheet, measured at this distance from the lamp
            // (clamped: right at the lamp the division explodes, and sin() of a huge number can come
            // back above 1 on some GPUs; raised to the 40th power that made pixels a billion times too
            // bright, which overflowed the bloom buffer and blacked or whited out the picture from above)
            float u = clamp(vUv.y > 0.0001 ? (vUv.x - 0.5) / vUv.y + 0.5 : 0.5, -0.5, 1.5);
            float edges = smoothstep(0.03, 0.0, u) + smoothstep(0.97, 1.0, u);
            float scan = pow(clamp(abs(sin(u * 3.14159 * 9.0 + uTime * 0.7)), 0.0, 1.0), 40.0);
            float a = clamp((0.05 + 0.5 * edges + 0.25 * scan) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 0.8) * uIntensity, 0.0, 4.0);
            gl_FragColor = vec4(uColor * a * 2.0, a);
          }`,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.position.copy(origin);
      this.group.add(mesh);
      this.sheets.push({ mesh, mat, origin, side, index: k });
      this.disposables.push(mat);
    }
  }

  // ---------------------------------------------------------------------------
  private buildPhones(count: number) {
    if (count <= 0) return;
    let s = 4242;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const p = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const z = -6 + Math.pow(rnd(), 0.8) * 140;
      const half = 20 + (z + 8) * 0.55;
      p[i * 3] = (rnd() * 2 - 1) * half;
      p[i * 3 + 1] = 2.0 + rnd() * 0.35;
      p[i * 3 + 2] = z;
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...this.show.u, uLevel: { value: 0 }, uPx: { value: 1 }, uBands: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTime, uLevel, uPx, uBands, uBeatTime, uBeat; uniform vec3 uColA, uColB, uColC;
        attribute float aSeed; varying float vA; varying vec3 vW; varying vec3 vC;
        void main(){
          // each phone is up for a while, then down; more of them are up when uLevel is high
          float up = step(aSeed, uLevel) * (0.6 + 0.4 * sin(uTime * (0.3 + aSeed) + aSeed * 40.0));
          // LED wristbands (a show that hands them out): every one lit, colours sweeping through the
          // crowd in waves on the beat
          float wave = fract(uBeatTime * 0.25 - position.z * 0.012 + abs(position.x) * 0.006);
          vec3 band = wave < 0.333 ? uColA : (wave < 0.666 ? uColB : uColC);
          vC = mix(vec3(0.85, 0.9, 1.0), band * 1.3, uBands);
          up = mix(up, 0.75 + 0.25 * uBeat, uBands);
          vec3 p = position + vec3(sin(uTime * 0.7 + aSeed * 30.0) * 0.05, 0.0, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = up;
          vW = p;
          gl_PointSize = clamp(90.0 * uPx / -mv.z, 1.2, 5.0 * uPx);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying vec3 vW; varying vec3 vC;
        ${GLSL_FOG}
        void main(){
          vec2 c = gl_PointCoord - 0.5;
          float a = smoothstep(0.5, 0.1, length(c)) * vA;
          if (a < 0.01) discard;
          vec3 col = applyFog(vC * a * 1.6, length(vW - cameraPosition) * 0.5);
          gl_FragColor = vec4(col, a);
        }`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    this.phoneMat = mat;
    this.group.add(pts);
    this.disposables.push(geo, mat);
  }

  /** LED wristbands for the whole crowd, lit in time with the music (0 = off, 1 = on) */
  wristbands = 0;

  /** Point sprites are sized in device pixels, so they need the renderer's pixel ratio and height. */
  setScale(px: number) {
    if (this.phoneMat) this.phoneMat.uniforms.uPx.value = px;
  }

  // ---------------------------------------------------------------------------
  private buildStrips() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.show.u },
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uBass, uBeat, uEnergy, uFlash;
        varying vec3 vW;
        ${GLSL_FOG}
        void main(){
          float dots = smoothstep(0.5, 0.2, abs(fract(vW.x * 3.0) - 0.5) * 2.0);
          float chase = 0.55 + 0.45 * sin(vW.x * 0.25 - uTime * (2.0 + 4.0 * uEnergy));
          vec3 c = vec3(0.95, 0.97, 1.0) * dots * (0.5 + 0.7 * chase + 0.8 * uBeat * uBass) + vec3(uFlash * 0.3);
          c = applyFog(c * 1.8, length(vW - cameraPosition) * 0.6);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const parts: THREE.BufferGeometry[] = [];
    // a long ground line in front of the whole structure, and a dashed second line in front of it
    const a = new THREE.BoxGeometry(150, 0.07, 0.07);
    a.translate(0, 0.12, -9.2);
    parts.push(a);
    for (let x = -72; x < 72; x += 3.2) {
      if (Math.abs(x) < 24) continue; // the crowd stands there
      const d = new THREE.BoxGeometry(1.1, 0.06, 0.06);
      d.translate(x, 0.1, -7.6);
      parts.push(d);
    }
    // the top edge of the stage deck
    const t = new THREE.BoxGeometry(STAGE.width, 0.06, 0.06);
    t.translate(0, STAGE.floorY + 0.02, STAGE.frontZ + 0.05);
    parts.push(t);
    const geo = mergeAll(parts);
    const mesh = new THREE.Mesh(geo, mat);
    this.stripMat = mat;
    this.group.add(mesh);
    this.disposables.push(geo, mat);
  }

  // ---------------------------------------------------------------------------
  update(dt: number, f: AudioFeatures, time: number, reduceFlashing: boolean) {
    const k = 1 - Math.exp(-dt * 3);
    // change the fan pattern every 16 beats, and on every drop
    if (f.beat && f.beatCount - this.patternBeat >= 16) {
      this.patternBeat = f.beatCount;
      this.pattern = PATTERNS[(PATTERNS.indexOf(this.pattern) + 1 + (f.state === 'drop' ? 1 : 0)) % PATTERNS.length];
    }
    const beamTarget =
      f.state === 'drop' ? 1
      : f.state === 'build' ? 0.55 + 0.4 * f.buildUp
      : f.state === 'groove' ? 0.4
      : f.state === 'breakdown' ? 0.2
      : f.state === 'calm' ? 0.12
      : 0;
    this.beamLevel += (beamTarget - this.beamLevel) * k;
    const sheetTarget = f.state === 'drop' ? 0.9 : f.state === 'build' ? 0.35 : f.state === 'breakdown' ? 0.15 : 0;
    this.sheetLevel += (sheetTarget - this.sheetLevel) * k;
    const phoneTarget = f.state === 'breakdown' ? 0.85 : f.state === 'calm' ? 0.6 : f.state === 'build' ? 0.35 : f.state === 'groove' ? 0.12 : f.state === 'drop' ? 0.08 : 0.3;
    this.phoneLevel += (phoneTarget - this.phoneLevel) * (1 - Math.exp(-dt * 0.8));
    if (this.phoneMat) {
      this.phoneMat.uniforms.uLevel.value = this.phoneLevel;
      const u = this.phoneMat.uniforms.uBands;
      u.value += ((f.playing ? this.wristbands : 0) - u.value) * (1 - Math.exp(-dt * 1.5));
    }

    this.updateBeams(f, time, reduceFlashing);
    this.updateSheets(f, time);
  }

  private updateBeams(f: AudioFeatures, time: number, reduceFlashing: boolean) {
    const mesh = this.beams;
    if (!mesh) return;
    const u = this.show.u;
    // fans hit on every beat: hard in a drop, a lighter pulse in the groove and build
    const strobe =
      f.state === 'drop' ? (reduceFlashing ? 0.85 + 0.15 * f.beatPulse : 0.45 + 0.55 * f.beatPulse)
      : f.state === 'groove' || f.state === 'build' ? 0.7 + 0.3 * f.beatPulse
      : 1;
    const level = this.beamLevel * strobe;
    mesh.visible = level > 0.01;
    if (!mesh.visible) return;
    const white = this.col;
    let n = 0;
    for (const fx of this.fixtures) {
      for (let b = 0; b < BEAMS_PER_FIXTURE; b++) {
        const spread = (b / (BEAMS_PER_FIXTURE - 1)) * 2 - 1; // -1..1 across the fan
        let yaw = 0, pitch = 1.1, fan = 0.45;
        const alt = fx.index % 2 === 0 ? 1 : -1;
        switch (this.pattern) {
          case 'up': // fans open straight up, a little toward the crowd
            pitch = 1.25; fan = 0.55 + 0.15 * Math.sin(time * 0.8);
            break;
          case 'cross': // each half aims across the middle, so the beams criss-cross
            yaw = -fx.side * 0.45; pitch = 0.95; fan = 0.35;
            break;
          case 'vee': // neighbours lean apart, making V shapes along the line
            yaw = alt * 0.5; pitch = 1.05; fan = 0.3;
            break;
          case 'sweep':
            yaw = Math.sin(time * (0.5 + f.energy) + fx.index * 0.25) * 0.6; pitch = 1.0 + 0.2 * Math.sin(time * 0.7); fan = 0.4;
            break;
        }
        if (fx.high) pitch = Math.max(pitch - 0.35, 0.55);
        // beams stay at least 35 degrees above the horizon
        const fanAng = spread * fan;
        const p = Math.max(0.61, pitch - Math.abs(fanAng) * 0.25);
        const y = yaw + fanAng;
        this.dir.set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
        this.dummy.position.copy(fx.pos);
        this.dummy.lookAt(this.tmpTarget(fx.pos, this.dir));
        this.dummy.scale.set(1, 1, BEAM_LEN);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(n, this.dummy.matrix);
        // mostly white shafts, tinted by the palette on alternate fixtures
        white.setRGB(0.85, 0.9, 1.0);
        if (fx.index % 3 === 1) white.lerp(u.uColB.value, 0.45);
        white.multiplyScalar(level * (fx.high ? 0.8 : 0.6));
        mesh.setColorAt(n, white);
        n++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private readonly target = new THREE.Vector3();
  private tmpTarget(o: THREE.Vector3, d: THREE.Vector3) {
    return this.target.copy(o).add(d);
  }

  private updateSheets(f: AudioFeatures, time: number) {
    const red = f.state === 'drop' ? (Math.floor(f.beatCount / 16) % 2 === 0) : f.state !== 'build';
    for (const s of this.sheets) {
      // each sheet leans across the middle and rocks slowly; left and right sheets cross into a lattice
      const lean = -s.side * (0.35 + 0.12 * Math.sin(time * 0.4 + s.index));
      const pitch = 0.32 + 0.16 * (0.5 + 0.5 * Math.sin(time * 0.55 + s.index * 1.3)); // 18..27 degrees up
      this.dir.set(Math.sin(lean) * Math.cos(pitch), Math.sin(pitch), Math.cos(lean) * Math.cos(pitch));
      s.mesh.position.copy(s.origin);
      s.mesh.lookAt(this.tmpTarget(s.origin, this.dir));
      // the sheet's local x is its width; keep it mostly horizontal so its lowest edge stays high
      s.mesh.rotateZ(Math.sin(time * 0.3 + s.index) * 0.12);
      s.mesh.scale.set(55, 1, 130);
      s.mat.uniforms.uIntensity.value = this.sheetLevel * (s.index % 2 === 0 ? 1 : 0.8);
      (s.mat.uniforms.uColor.value as THREE.Color).set(red ? '#ff2238' : '#a8bcff');
      s.mesh.visible = this.sheetLevel > 0.01;
    }
  }

  dispose() {
    this.disposables.forEach((d) => d.dispose());
  }
}

function mergeAll(parts: THREE.BufferGeometry[]) {
  const pos: number[] = [];
  for (const g of parts) {
    const ng = g.index ? g.toNonIndexed() : g;
    const a = ng.getAttribute('position');
    for (let i = 0; i < a.count; i++) pos.push(a.getX(i), a.getY(i), a.getZ(i));
    if (ng !== g) ng.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return out;
}
