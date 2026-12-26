/**
 * The top of the stage: a dark, polished floor that mirrors the performers, the arches and the screen,
 * with the light pools and the shadows of whoever stands on it. The mirror draws only those few things
 * (layer MIRRORED), small, and only while the floor is close; the low quality level has the glow alone.
 */
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { Show } from './show';
import { STAGE } from './Stage';

export const MIRRORED = 3;
export const mirrored = (o: THREE.Object3D) => o.traverse((c) => c.layers.enable(MIRRORED));

const FEET = 12;
const D = STAGE.frontZ - STAGE.backZ - 0.2;

const vertexShader = /* glsl */ `
  uniform mat4 textureMatrix; varying vec4 vR; varying vec3 vW;
  void main(){ vR = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const fragmentShader = /* glsl */ `
  uniform sampler2D tDiffuse; uniform float uMirror, uBass, uEnergy, uFlash, uTime, uSpot; uniform vec3 uColA, uColB, uColC, uStar; uniform vec4 uFeet[${FEET}];
  varying vec4 vR; varying vec3 vW;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
  void main(){
    float worn = n(vW.xz * 1.3) * 0.6 + n(vW.xz * 7.0) * 0.4;
    vec3 v = normalize(cameraPosition - vW);
    float edge = pow(1.0 - clamp(v.y, 0.0, 1.0), 2.5);
    vec3 col = vec3(0.006, 0.006, 0.009) * (0.7 + 0.6 * worn);
    // the arches' and lamps' colour lying on the floor
    float side = vW.x / ${(STAGE.width / 2).toFixed(1)};
    col += mix(uColA, uColB, 0.5 + 0.5 * side) * (0.012 + 0.05 * uBass * (0.4 + uEnergy) + 0.08 * uFlash) * smoothstep(${STAGE.frontZ.toFixed(1)}, ${STAGE.backZ.toFixed(1)}, vW.z);
    // the follow spot's pool
    float r = length((vW.xz - uStar.xz) * vec2(1.0, 0.85));
    col += vec3(1.0, 0.93, 0.84) * uSpot * (0.16 * smoothstep(1.5, 0.9, r) + 0.05 * smoothstep(3.4, 0.6, r)) * (0.75 + 0.35 * worn);
    if (uMirror > 0.0) {
      // a polished floor, not a mirror: the picture spreads downwards the further it is from the feet
      vec2 uv = vR.xy / vR.w; vec3 m = vec3(0.0); float k = 0.0;
      for (int i = 0; i < 6; i++) { float t = float(i) / 5.0, w = 1.0 - 0.6 * t; m += min(texture2D(tDiffuse, uv + vec2((worn - 0.5) * 0.006, -0.03 * t * t + (worn - 0.5) * 0.004)).rgb, vec3(2.0)) * w; k += w; }
      col += m / k * uMirror * (0.16 + 0.5 * edge) * (0.75 + 0.4 * worn);
    }
    // feet: dark where they stand
    float dark = 0.0;
    for (int i = 0; i < ${FEET}; i++) if (uFeet[i].w > 0.0) { float d = length(vW.xz - uFeet[i].xy) / uFeet[i].z; dark = max(dark, uFeet[i].w * smoothstep(1.0, 0.1, d)); }
    col *= 1.0 - 0.85 * dark;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export class StageFloor {
  readonly group = new THREE.Group();
  /** it still has its reflection */
  rich = false;
  private readonly plane: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial> | null = null;
  private readonly smoke: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private readonly feet = Array.from({ length: FEET }, () => new THREE.Vector4());
  private readonly star = new THREE.Vector3(0, 0, -100);

  /** `mirror`: size of the reflection against the screen, 0 for none; `eye`: the camera the visitor looks through; `every`: drawn again every so many frames */
  constructor(show: Show, mirror: number, shadows: boolean, private readonly eye: THREE.Camera, every = 1) {
    let turn = 0;
    const geo = new THREE.PlaneGeometry(STAGE.width - 0.3, D);
    const own = { uMirror: { value: 0 }, uSpot: { value: 0 }, uStar: { value: this.star }, uFeet: { value: this.feet } };
    if (mirror) {
      const r = new Reflector(geo, { textureWidth: 512, textureHeight: 256, multisample: 0, clipBias: 0.002, shader: { name: 'StageFloor', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } }, vertexShader, fragmentShader } });
      const cameraFor = r.getReflectionCamera.bind(r);
      r.getReflectionCamera = (c) => { const m = cameraFor(c); m.layers.set(MIRRORED); return m; };
      this.mat = r.material as THREE.ShaderMaterial;
      Object.assign(this.mat.uniforms, show.u, own);
      const size = new THREE.Vector2(), draw = r.onBeforeRender;
      r.onBeforeRender = (renderer, scene, camera, ...rest) => {
        // the side screens' own cameras and far views do without
        const near = this.rich && camera === this.eye && camera.position.distanceTo(r.position) < 42;
        if (camera === this.eye) this.mat.uniforms.uMirror.value = near ? 1 : 0;
        if (!near || ++turn % every) return;
        renderer.getDrawingBufferSize(size).multiplyScalar(mirror).round();
        const t = r.getRenderTarget();
        if (t.width !== size.x || t.height !== size.y) t.setSize(size.x, size.y);
        draw.call(r, renderer, scene, camera, ...rest);
      };
      this.plane = r;
      this.rich = true;
    } else {
      this.mat = new THREE.ShaderMaterial({ uniforms: { ...show.u, ...own, tDiffuse: { value: null }, textureMatrix: { value: new THREE.Matrix4() } }, vertexShader, fragmentShader });
      this.plane = new THREE.Mesh(geo, this.mat);
    }
    this.plane.rotation.x = -Math.PI / 2;
    this.plane.position.set(0, STAGE.floorY + 0.012, (STAGE.frontZ + STAGE.backZ) / 2);
    this.group.add(this.plane);
    if (mirror) this.smoke = this.lowSmoke(show);
    if (shadows) {
      this.shade = new THREE.Mesh(geo, new THREE.ShadowMaterial({ opacity: 0.6 }));
      this.shade.receiveShadow = true;
      this.shade.rotation.x = -Math.PI / 2;
      this.shade.position.copy(this.plane.position).y += 0.006;
      this.group.add(this.shade);
    }
  }

  /** a slow device: the reflection and the shadows are left out */
  lighten() {
    this.rich = false;
    this.mat.uniforms.uMirror.value = 0;
    if (this.shade) this.shade.visible = false;
  }

  /** smoke lying low over the stage, drifting, taking the lamps' colours */
  private lowSmoke(show: Show) {
    const n = 36, p = new Float32Array(n * 3), r = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      p.set([(Math.random() - 0.5) * 36, STAGE.floorY + 0.12 + Math.random() * 0.3, STAGE.backZ + 1 + Math.random() * (D - 1.5)], i * 3);
      r[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aR', new THREE.BufferAttribute(r, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...show.u, uPx: { value: 500 } },
      vertexShader: `attribute float aR; uniform float uTime, uPx; varying float vR; varying vec3 vP;
        void main(){ vec3 p = position; p.x += sin(uTime * 0.13 + aR * 40.0) * 2.2; p.z += cos(uTime * 0.1 + aR * 23.0) * 0.6; vR = aR; vP = p;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = min(uPx * (1.5 + 1.1 * aR) / -mv.z, uPx * 0.7); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColA, uColB; uniform float uBass, uEnergy, uFlash, uTime; varying float vR; varying vec3 vP;
        void main(){ vec2 q = (gl_PointCoord - 0.5) * vec2(1.0, 2.1); float d = length(q) * 2.0; float a = smoothstep(1.0, 0.0, d); a *= a * (0.75 + 0.25 * sin(uTime * 0.4 + vR * 30.0 + q.x * 7.0));
          vec3 c = mix(uColA, uColB, 0.5 + 0.5 * vP.x / 18.0) * (0.22 + 0.3 * uBass * uEnergy + 0.4 * uFlash) + 0.035;
          gl_FragColor = vec4(c, a * (0.1 + 0.12 * uEnergy)); }`,
    });
    const s = new THREE.Points(g, m), size = new THREE.Vector2();
    s.frustumCulled = false;
    s.onBeforeRender = (renderer) => { m.uniforms.uPx.value = renderer.getDrawingBufferSize(size).y; m.uniformsNeedUpdate = true; };
    this.group.add(s);
    return s;
  }

  /** `at`: where each performer stands; `star`: whoever the follow spot is on */
  update(at: readonly THREE.Vector3[], star: THREE.Vector3 | null, spot: number) {
    for (let i = 0; i < FEET; i++) { const p = at[i]; this.feet[i].set(p?.x ?? 0, p?.z ?? 0, 0.55, p && p.y < STAGE.floorY + 0.3 ? 0.8 : 0); }
    if (star) this.star.copy(star);
    this.mat.uniforms.uSpot.value = star ? spot : 0;
  }

  dispose() {
    this.smoke?.geometry.dispose();
    this.smoke?.material.dispose();
    this.plane.geometry.dispose();
    (this.plane as Partial<Reflector>).getRenderTarget?.().dispose();
    this.mat.dispose();
    this.shade?.material.dispose();
  }
}
