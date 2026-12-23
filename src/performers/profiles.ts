import type { QualityLevel } from "../config/quality";

export type DeviceProfileName = "desktop-high" | "mobile-balanced" | "mobile-low";
export interface DeviceProfile { /** The most one performer may weigh. */ budget: { triangles: number; texture: number; bytes: number } }

export const deviceProfiles: Record<DeviceProfileName, DeviceProfile> = {
  "desktop-high": { budget: { triangles: 120_000, texture: 4096, bytes: 16_000_000 } },
  "mobile-balanced": { budget: { triangles: 45_000, texture: 2048, bytes: 6_000_000 } },
  "mobile-low": { budget: { triangles: 30_000, texture: 1024, bytes: 2_500_000 } }
};
/** Heaviest first. */
export const PROFILE_ORDER: DeviceProfileName[] = ["desktop-high", "mobile-balanced", "mobile-low"];

/** The file for the show's picture quality. Whoever stands behind the front line gets the next lighter one. */
export function profileFor(quality: QualityLevel, front = true): DeviceProfileName {
  const at = quality === "low" ? 2 : quality === "medium" ? 1 : 0;
  return PROFILE_ORDER[Math.min(2, at + (front ? 0 : 1))];
}
/** That file, or the next lighter one, or failing that a heavier one. */
export function nearest(files: Partial<Record<DeviceProfileName, unknown>>, wanted: DeviceProfileName): DeviceProfileName | null {
  const at = PROFILE_ORDER.indexOf(wanted);
  return [...PROFILE_ORDER.slice(at), ...PROFILE_ORDER.slice(0, at).reverse()].find((p) => files[p]) ?? null;
}
