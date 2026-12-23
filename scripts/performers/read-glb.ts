import fs from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** Width and height from the first bytes of a PNG, JPEG or WebP. */
export function imageSize(b: Uint8Array): { width: number; height: number } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (i: number) => String.fromCharCode(...b.subarray(i, i + 4));
  if (v.getUint32(0) === 0x89504e47) return { width: v.getUint32(16), height: v.getUint32(20) };
  if (tag(0) === "RIFF" && tag(8) === "WEBP") {
    const kind = tag(12);
    if (kind === "VP8 ") return { width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
    if (kind === "VP8L") { const n = v.getUint32(21, true); return { width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1 }; }
    return { width: (v.getUint32(24, true) & 0xffffff) + 1, height: (v.getUint32(27, true) & 0xffffff) + 1 };
  }
  for (let i = 2; b[0] === 0xff && i < b.length - 9; i += 2 + v.getUint16(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return { width: v.getUint16(i + 7), height: v.getUint16(i + 5) };
  return { width: 0, height: 0 };
}

/** Opens a .glb outside a browser with the very same reader the page uses; only the pictures stay closed (their size is read). */
export async function readGlb(file: string) {
  const bytes = fs.readFileSync(file);
  if (bytes.length < 20 || bytes.toString("latin1", 0, 4) !== "glTF") throw new Error("not a binary glTF (.glb) file");
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register((parser) => ({
    name: "EXT_texture_webp", // (the same name as the reader's own: this one takes its place)
    async loadTexture(index: number) {
      const def = parser.json.textures[index], image = parser.json.images[def.extensions?.EXT_texture_webp?.source ?? def.source];
      const t = new THREE.Texture();
      t.image = image.bufferView === undefined ? { width: 0, height: 0 } : imageSize(new Uint8Array(await parser.getDependency("bufferView", image.bufferView)));
      t.name = image.name ?? "";
      parser.associations.set(t, { textures: index });
      return t;
    }
  }));
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) as ArrayBuffer, "");
  return { gltf, bytes: bytes.length, data: bytes };
}
