/**
 * Christmas snow: soft flakes falling in a box that travels with the camera, so every view
 * (crowd, eagle, drone shots) is inside the snowfall. One draw call, all motion on the GPU.
 */
import * as THREE from 'three';
import { softSprite } from './textures';

const BOX = new THREE.Vector3(52, 30, 52);

export class Snow {
  readonly points: THREE.Points;
  private readonly mat: THREE.ShaderMaterial;
  private readonly geo = new THREE.BufferGeometry();
  private readonly sprite = softSprite();

  constructor(count: number) {
    const p = new Float32Array(count * 3), s = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      p[i * 3] = Math.random() * BOX.x;
      p[i * 3 + 1] = Math.random() * BOX.y;
      p[i * 3 + 2] = Math.random() * BOX.z;
      s[i] = Math.random();
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.geo.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: BOX }, uMap: { value: this.sprite }, uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTime, uScale; uniform vec3 uCam, uBox; varying float vA;
        void main(){
          vec3 p = position;
          p.y -= uTime * (0.9 + aSeed * 0.9);
          p.x += sin(uTime * 0.6 + aSeed * 40.0) * 0.9 + uTime * 0.25;
          p.z += cos(uTime * 0.5 + aSeed * 23.0) * 0.6;
          // wrap into a box centred on the camera (a little above it, so it falls past the lens)
          vec3 o = uCam - uBox * vec3(0.5, 0.35, 0.5);
          p = o + mod(p - o, uBox);
          p.y = max(p.y, 0.05);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          gl_PointSize = uScale * (70.0 + aSeed * 60.0) / max(d, 0.5);
          vA = smoothstep(0.4, 2.0, d) * (1.0 - smoothstep(18.0, 26.0, d)) * (0.55 + 0.45 * aSeed);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; varying float vA;
        void main(){
          float a = texture2D(uMap, gl_PointCoord).a * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(0.92, 0.95, 1.0) * 1.15, a * 0.85);
        }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  setScale(s: number) {
    this.mat.uniforms.uScale.value = s;
  }

  update(time: number, camera: THREE.Camera) {
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uCam.value.copy(camera.position);
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.sprite.dispose();
  }
}
