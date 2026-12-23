import type { Expression } from "./expressions";
import type { VisemeShapes } from "./visemes";
import type { DeviceProfileName } from "./profiles";

/** Version of the package format below. Raise it when a field changes meaning. */
export const PACKAGE_FORMAT = 1;

export type ApprovalStatus = "placeholder" | "pending-review" | "approved";

/** Which of the artist's own morph targets make one semantic expression, and how strongly. */
export type MorphTarget = string | { target: string; weight: number }[];
export type FacialMorphProfile = Partial<Record<Expression, MorphTarget>>;

export interface PackageFile {
  /** Next to the manifest, e.g. "desktop-high.glb". */
  file: string;
  bytes: number;
  sha256: string;
}

export interface Provenance {
  /** The studio that made the head. */
  madeBy: string;
  deliveredOn: string;
  sourceLicence: string;
}

/** Filled in by people. Nothing in this project writes to it. */
export interface Rights {
  holder: "artist" | "estate";
  grantedBy: string;
  /** Where the signed licence is kept. */
  licence: string;
  allowsBrowserDelivery: boolean;
  /** YYYY-MM-DD, or null for no end date. */
  until: string | null;
}
export interface Approval {
  status: ApprovalStatus;
  /** Who on the artist's or estate's side approved the likeness, and when. */
  by: string | null;
  on: string | null;
}

/** performer.json: everything about one artist's package. One per artist, never shared. */
export interface PerformerManifest {
  format: typeof PACKAGE_FORMAT;
  /** The member's id in src/performers/acts.ts, or the id of a technical fixture. */
  id: string;
  displayName: string;
  description: string;
  assetVersion: string;
  /** Never use a placeholder as an actual artist likeness. */
  isPlaceholder: boolean;
  files: Partial<Record<DeviceProfileName, PackageFile>>;
  /** "arkit": the file already uses the 52 ARKit names. Otherwise this artist's own mapping. */
  facialMorphs: "arkit" | FacialMorphProfile;
  /** This artist's own mouth shapes for speech; the plain ones in visemes.ts fill any gap. */
  visemes?: VisemeShapes;
  /** Clip names in the file, by what the stage asks for. */
  animations: Partial<Record<StageMotion, string>>;
  provenance: Provenance;
  rights: Rights | null;
  approval: Approval;
}
export type StageMotion = "idle" | "perform" | "cheer";

/**
 * What the page knows of a performer that may be shown (written by scripts/performers/pack.ts). The names on the
 * licence and the approval stay out of it.
 */
export interface CastEntry {
  /** folder under models/performers */
  folder: string;
  files: PerformerManifest["files"];
  facialMorphs: PerformerManifest["facialMorphs"];
  visemes?: VisemeShapes;
  /** last day of the licence, or null */
  until: string | null;
}
/** by who they are on stage (see seats.ts); "test" is the neutral test performer, never there on the live site */
export type Cast = Partial<Record<string, CastEntry>>;
