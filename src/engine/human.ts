/**
 * The materials of the people made in Blender (scripts/people/human.py): skin the light goes into, wet eyes, hair that
 * shines along the strands, cloth. One mesh each: Face, Skin, Eyes, Hair, HairFace, Clothes.
 */
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MorphFace } from '../performers/MorphFace';
import { findLips } from '../performers/loader';
import type { Mood } from './Face';

export const isHuman = (root: THREE.Object3D) => !!root.getObjectByName('HairFace');

/** light goes a little way in and comes out redder, so shadows on skin have soft, warm edges */
const SKIN_LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
  `vec3 into = vec3(0.24, 0.085, 0.045);
  vec3 soft = clamp((dot(geometryNormal, directLight.direction) + into) / (1.0 + into), 0.0, 1.0);
  reflectedLight.directDiffuse += soft * soft * (3.0 - 2.0 * soft) * directLight.color * diffuseBRDF * (1.0 - F) * 0.8;`);

/** two shines along each hair: a pale one, and a wider one in the hair's own colour that sits lower */
const HAIR_LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment
  .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
    'float wrap = clamp((dot(geometryNormal, directLight.direction) + 0.35) / 1.35, 0.0, 1.0); reflectedLight.directDiffuse += wrap * directLight.color * diffuseBRDF * 0.8;')
  .replace('reflectedLight.directSpecular += irradiance * specularBRDF;',
    `vec3 halfway = normalize(directLight.direction + geometryViewDir);
    float t1 = dot(normalize(hairT + geometryNormal * (hairShift + 0.06)), halfway), t2 = dot(normalize(hairT + geometryNormal * (hairShift - 0.12)), halfway);
    float s1 = pow(sqrt(max(0.0, 1.0 - t1 * t1)), 90.0), s2 = pow(sqrt(max(0.0, 1.0 - t2 * t2)), 18.0);
    reflectedLight.directSpecular += directLight.color * wrap * hairLit * (vec3(0.055) * s1 + material.diffuseColor * 0.35 * s2);`);

function skin(m: THREE.MeshStandardMaterial, face: boolean) {
  m.roughness = 0.5;
  m.normalScale.setScalar(face ? 0.9 : 1);
  m.onBeforeCompile = (sh) => {
    // the body counts as a centimetre further away than it is, so it never shows through the cloth on it (hands excepted)
    if (!face) sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float under;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 deeper = projectionMatrix * vec4(mvPosition.xyz * (1.0 + 0.012 * under / max(0.1, length(mvPosition.xyz))), 1.0);
        gl_Position.z = deeper.z / deeper.w * gl_Position.w;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${face ? `// shiny on the nose, forehead and lips, dry on the cheeks and under a beard or cropped hair
        vec2 at = vMapUv; float across = abs(at.y - 0.569);
        float oily = exp(-across * across / 0.0011) * smoothstep(0.30, 0.40, at.x) * (1.0 - smoothstep(0.66, 0.72, at.x));
        float dark = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
        roughnessFactor = clamp(0.56 - 0.14 * oily, 0.3, 0.9);` : 'roughnessFactor = 0.55;'}`)
      // the inside of the mouth is dark and red, so it shows from the field when it's open
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${face ? 'diffuseColor.rgb *= mix(vec3(0.16, 0.05, 0.05), vec3(1.0), smoothstep(0.12, 0.42, vColor.r));' : ''}`)
      // (no light gets into the mouth from behind)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        float open = smoothstep(0.1, 0.5, vColor.r); material.specularColor *= open; material.specularF90 *= open;`)
      .replace('#include <lights_physical_pars_fragment>', SKIN_LIGHT);
  };
  m.customProgramCacheKey = () => (face ? 'human-face' : 'human-skin');
}

function hair(m: THREE.MeshStandardMaterial) {
  m.alphaTest = 0.35;
  m.transparent = false;
  m.side = THREE.DoubleSide;
  m.alphaToCoverage = true;
  m.roughness = 0.6;
  m.envMapIntensity = 0.35;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvec3 hairT; float hairShift; float hairLit;')
      // from far away a strip keeps as much hair as it has up close
      .replace('#include <alphatest_fragment>', `vec2 texel = vMapUv * vec2(textureSize(map, 0)); vec2 ddx = dFdx(texel), ddy = dFdy(texel);
        diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy)))) * 0.28;
        #include <alphatest_fragment>`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // the strips are shaded as the round head of hair they make up, whichever side is seen
        normal *= faceDirection; nonPerturbedNormal = normal;
        vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition); vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
        hairT = normalize((py * ux.x - px * uy.x) * sign(ux.x * uy.y - ux.y * uy.x) + 1e-6);
        hairShift = (texture2D(map, vMapUv, 1.0).g / max(0.02, texture2D(map, vMapUv, 6.0).g) - 1.0) * 0.12;
        hairLit = smoothstep(0.35, 0.9, vColor.r);`)
      .replace('#include <lights_physical_pars_fragment>', HAIR_LIGHT);
  };
  m.customProgramCacheKey = () => 'human-hair';
}

/** which of the skin can have cloth over it: all but the hands, and the neck only a little */
function markUnder(mesh: THREE.SkinnedMesh) {
  const g = mesh.geometry, at = g.attributes.skinIndex, by = g.attributes.skinWeight, much = mesh.skeleton.bones.map((b) => (/Hand/.test(b.name) ? 0 : /Neck|Head/.test(b.name) ? 0.35 : 1));
  const under = new Float32Array(at.count);
  for (let i = 0; i < at.count; i++) for (let k = 0; k < 4; k++) under[i] += by.getComponent(i, k) * (much[at.getComponent(i, k)] ?? 0);
  g.setAttribute('under', new THREE.BufferAttribute(under, 1));
}

/** dress one loaded person; every copy shares these */
export function humanMaterials(root: THREE.Object3D, anisotropy = 4) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let m = mesh.material as THREE.MeshStandardMaterial;
    m.envMapIntensity = 0.8;
    if (m.name === 'Face' || m.name === 'Skin') {
      skin(m, m.name === 'Face');
      if (m.name === 'Skin') markUnder(mesh as THREE.SkinnedMesh);
    } else if (m.name.startsWith('Hair')) hair(m);
    else if (m.name === 'Eyes') {
      const p = new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(p, m);
      p.name = m.name;
      p.roughness = 0.35;
      p.clearcoat = 1;
      p.clearcoatRoughness = 0.03;
      // (the teeth and the tongue are in the right half of the picture: wet, but no glass over them)
      p.onBeforeCompile = (sh) => {
        // (their shade was taken with the mouth shut: in an open one the teeth catch the light, the tongue lies in the dark)
        sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `vec3 bare = diffuseColor.rgb;
          #include <color_fragment>
          vec3 inside = bare * mix(vec3(0.2, 0.1, 0.1) * (0.35 + 0.65 * smoothstep(0.0, 0.4, vColor.r)), vec3(0.62), smoothstep(0.28, 0.46, bare.g));
          diffuseColor.rgb = mix(inside, diffuseColor.rgb, step(vMapUv.x, 0.5));`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          float isEye = step(vMapUv.x, 0.5); material.clearcoat *= isEye; float wet = mix(vColor.r * vColor.r, 1.0, isEye); material.specularColor *= wet; material.specularF90 *= wet;`);
      };
      p.customProgramCacheKey = () => 'human-eyes';
      mesh.material = m = p;
    } else {
      if (!m.roughnessMap) m.roughness = 0.86;
      // (white cloth in the middle of a spotlight still has its folds)
      m.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          diffuseColor.rgb *= mix(1.0, 0.62, smoothstep(0.3, 0.9, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))));`);
      };
      m.customProgramCacheKey = () => 'human-cloth';
    }
    for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = anisotropy;
  });
}

const ARKIT = { facialMorphs: 'arkit' as const };

/** made ready once, when it has loaded: everyone on stage gets a copy that shares pictures and materials */
export function dressHuman(gltf: GLTF, anisotropy: number) {
  if (gltf.userData.lips || !isHuman(gltf.scene)) return isHuman(gltf.scene);
  humanMaterials(gltf.scene, anisotropy);
  gltf.userData.lips = findLips(gltf.scene, ARKIT);
  return true;
}
/** a copy's own face, and where its lips are */
export function faceOf(gltf: GLTF, copy: THREE.Object3D, seed: number, mood: Mood | undefined) {
  copy.traverse((o) => { o.frustumCulled = false; });
  const lips = new THREE.Object3D();
  lips.position.copy(gltf.userData.lips as THREE.Vector3);
  copy.getObjectByName('Head')!.add(lips);
  return { face: new MorphFace(copy, ARKIT, seed, mood), lips };
}
