/**
 * Lens depth of field from the main render's own depth buffer: things far from the focus
 * distance soften like on a real camera. Used on close shots, on capable devices only.
 */
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export class LensPass extends Pass {
  readonly uniforms = {
    tColor: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uNear: { value: 0.1 },
    uFar: { value: 900 },
    uFocus: { value: 10 },
    uAmount: { value: 0 },
    uTexel: { value: new THREE.Vector2(1, 1) },
  };
  private readonly quad: FullScreenQuad;
  private readonly material: THREE.ShaderMaterial;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth; uniform float uNear, uFar, uFocus, uAmount; uniform vec2 uTexel;
        varying vec2 vUv;
        float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
        float coc(vec2 uv){ float z = lin(texture2D(tDepth, uv).x); return clamp(abs(z - uFocus) / max(z, 0.5) * 2.2, 0.0, 1.0) * uAmount; }
        void main(){
          vec4 base = texture2D(tColor, vUv);
          float c = coc(vUv);
          if (c < 0.02) { gl_FragColor = base; return; }
          vec3 acc = base.rgb; float w = 1.0;
          float r = c * 7.0;
          for (int i = 0; i < 16; i++) {
            float a = float(i) * 2.39996;
            float rr = sqrt(float(i) + 0.5) / 4.0 * r;
            vec2 uv = vUv + vec2(cos(a), sin(a)) * rr * uTexel;
            float cs = coc(uv);
            float k = smoothstep(0.0, 0.2, cs); // in-focus neighbours don't bleed into the blur
            acc += texture2D(tColor, uv).rgb * k; w += k;
          }
          gl_FragColor = vec4(acc / w, base.a);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    this.uniforms.tColor.value = readBuffer.texture;
    this.uniforms.tDepth.value = readBuffer.depthTexture;
    this.uniforms.uNear.value = this.camera.near;
    this.uniforms.uFar.value = this.camera.far;
    this.uniforms.uTexel.value.set(1 / readBuffer.width, 1 / readBuffer.height);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}
