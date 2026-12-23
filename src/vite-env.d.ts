/// <reference types="vite/client" />

declare const __BUILD_ID__: string;
/** model path (under models/) → fingerprint of its bytes */
declare const __MODEL_HASHES__: Record<string, string>;
/** the artists' own performers that may be shown (scripts/performers/pack.ts) */
declare const __PERFORMERS__: import('./performers/types').Cast;
