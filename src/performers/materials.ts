import * as THREE from "three";

/**
 * Turns the plain materials of a file into ones that behave like skin, eyes and teeth. Only how light is answered
 * changes: never the shape, and never the artist's own pictures. Parts are told by the mesh names of docs/performers/README.md.
 */
export function enrichMaterials(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh, old = mesh.material as THREE.MeshStandardMaterial;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !old.isMeshStandardMaterial) return;
    const part = `${old.name} ${mesh.name}`.toLowerCase();
    if (/skin/.test(part)) mesh.material = replace(old, skin);
    else if (/eye_|eyeball|cornea/.test(part)) mesh.material = replace(old, (m) => { m.roughness = 0.35; m.clearcoat = 1; m.clearcoatRoughness = 0.03; m.envMapIntensity = 1.2; });
    else if (/teeth|gum|tongue/.test(part)) mesh.material = replace(old, (m) => { m.clearcoat = 0.5; m.clearcoatRoughness = 0.2; m.envMapIntensity = 0.25; });
  });
}
function replace(old: THREE.MeshStandardMaterial, edit: (m: THREE.MeshPhysicalMaterial) => void): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(m, old);
  m.defines = { STANDARD: "", PHYSICAL: "" };
  edit(m);
  old.dispose();
  return m;
}
function skin(m: THREE.MeshPhysicalMaterial): void {
  m.sheen = 0.25; m.sheenRoughness = 0.55; m.sheenColor.set(0xffc9b0); // the fine down that catches light from the side
  m.specularIntensity = 0.75;
  m.envMapIntensity = 0.9;
  // Light goes into skin and comes out redder a few millimetres on: past the edge of a shadow it still glows a little.
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_physical_pars_fragment>", THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      "reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );",
      `vec3 bleed = vec3( 0.32, 0.11, 0.06 );
	vec3 soft = clamp( ( dot( geometryNormal, directLight.direction ) + bleed ) / ( 1.0 + bleed ), 0.0, 1.0 );
	reflectedLight.directDiffuse += mix( irradiance, soft * soft * ( 3.0 - 2.0 * soft ) * directLight.color, 0.6 ) * BRDF_Lambert( material.diffuseColor );`));
  };
  m.customProgramCacheKey = () => "skin-1";
}
