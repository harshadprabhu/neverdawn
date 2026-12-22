/** Guest preferences kept in this browser only (no account needed). */
import type { PresetId } from '../audio/presets';
import { QUALITY, type QualityLevel } from '../config/quality';
import type { CameraMode } from '../engine/CameraRig';

export interface Prefs {
  preset: PresetId;
  volume: number;
  quality: QualityLevel | 'auto';
  reduceFlashing: boolean;
  camera: CameraMode;
  /** true once the visitor picked a view themselves; until then the show opens in Cinema */
  cameraChosen?: boolean;
}

const KEY = 'neverdawn.prefs.v1';
const DEFAULTS: Prefs = {
  preset: 'festival',
  volume: 0.8,
  quality: 'auto',
  reduceFlashing: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  camera: 'cinematic',
};

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p: Prefs = { ...DEFAULTS, ...JSON.parse(raw) };
      // a setting this version doesn't have goes back to the usual one
      if (p.quality !== 'auto' && !(p.quality in QUALITY)) p.quality = 'auto';
      return p;
    }
  } catch {
    /* storage unavailable */
  }
  return { ...DEFAULTS };
}

export function savePrefs(p: Partial<Prefs>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadPrefs(), ...p }));
  } catch {
    /* storage unavailable */
  }
}
