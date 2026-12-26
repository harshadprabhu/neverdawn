/// <reference types="vite/client" />

declare const __BUILD_ID__: string;
/** model path (under models/) → fingerprint of its bytes */
declare const __MODEL_HASHES__: Record<string, string>;
/** the artists' own performers that may be shown (scripts/performers/pack.ts) */
declare const __PERFORMERS__: import('./performers/types').Cast;

/** (three's own types leave this one out) */
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    supported: boolean;
    ready: Promise<void>;
    simplify(indices: Uint32Array, positions: Float32Array, stride: number, target: number, error: number, flags?: ('LockBorder' | 'Prune')[]): [Uint32Array, number];
  };
}
