import { isExpression } from "./expressions";
import { deviceProfiles } from "./profiles";
import { PACKAGE_FORMAT, type MorphTarget, type PerformerManifest } from "./types";

export interface Issue { level: "error" | "warning"; code: string; text: string }

const DATE = /^\d{4}-\d\d-\d\d$/;
const isText = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Checks an unknown performer.json. The manifest is usable only when no issue is an error. */
export function validateManifest(input: unknown): Issue[] {
  const issues: Issue[] = [];
  const need = (ok: unknown, code: string, text: string, level: Issue["level"] = "error") => { if (!ok) issues.push({ level, code, text }); };
  if (!isObject(input)) return [{ level: "error", code: "not-an-object", text: "performer.json has to hold one object." }];
  const m = input as Record<keyof PerformerManifest, unknown>;

  need(m.format === PACKAGE_FORMAT, "format", `format has to be ${PACKAGE_FORMAT} (found ${JSON.stringify(m.format)}).`);
  for (const key of ["id", "displayName", "assetVersion"] as const) need(isText(m[key]), "missing", `${key} is missing.`);
  need(typeof m.isPlaceholder === "boolean", "missing", "isPlaceholder has to be true or false.");

  const files = isObject(m.files) ? Object.entries(m.files) : [];
  need(files.length, "files", "files is empty: at least one quality is needed.");
  for (const [profile, f] of files) {
    need(profile in deviceProfiles, "files", `files.${profile} isn't a device profile (${Object.keys(deviceProfiles).join(", ")}).`);
    const file = isObject(f) ? f : {};
    need(isText(file.file) && !/(^|\/)\.\.(\/|$)|^\/|:\/\//.test(file.file as string), "files", `files.${profile}.file has to be a file inside the package folder.`);
    need(typeof file.bytes === "number" && file.bytes > 0, "files", `files.${profile}.bytes is missing.`);
    need(isText(file.sha256) && /^[0-9a-f]{64}$/.test(file.sha256), "checksum", `files.${profile}.sha256 has to be the file's SHA-256.`);
  }

  if (m.facialMorphs !== "arkit") {
    need(isObject(m.facialMorphs), "morphs", 'facialMorphs has to be "arkit" or a mapping.');
    for (const [name, target] of Object.entries(isObject(m.facialMorphs) ? m.facialMorphs : {})) {
      need(isExpression(name), "morphs", `facialMorphs.${name} isn't one of the 52 expressions.`);
      const list = target as MorphTarget;
      need(isText(list) || (Array.isArray(list) && list.length > 0 && list.every((t) => isObject(t) && isText(t.target) && Number.isFinite(t.weight))), "morphs", `facialMorphs.${name} has to name a morph target, or a list of { target, weight }.`);
    }
  }

  const p = isObject(m.provenance) ? m.provenance : {};
  for (const key of ["madeBy", "sourceLicence"]) need(isText(p[key]), "provenance", `provenance.${key} is missing.`);
  need(DATE.test(String(p.deliveredOn)), "provenance", "provenance.deliveredOn has to be a date (YYYY-MM-DD).");

  const a = isObject(m.approval) ? m.approval : {};
  need(["placeholder", "pending-review", "approved"].includes(a.status as string), "approval", "approval.status has to be placeholder, pending-review or approved.");
  if (m.isPlaceholder === true) need(a.status === "placeholder", "approval", "A placeholder can't be pending or approved.");
  if (m.isPlaceholder === false) {
    need(a.status !== "placeholder", "approval", "An artist's package can't have the status placeholder.");
    const r = isObject(m.rights) ? m.rights : {};
    need(isObject(m.rights), "rights", "rights is missing: an artist's package needs its licence details.");
    if (isObject(m.rights)) {
      need(r.holder === "artist" || r.holder === "estate", "rights", 'rights.holder has to be "artist" or "estate".');
      for (const key of ["grantedBy", "licence"]) need(isText(r[key]), "rights", `rights.${key} is missing.`);
      need(r.allowsBrowserDelivery === true, "rights", "rights.allowsBrowserDelivery has to be true: visitors' browsers download the model.");
      need(r.until === null || DATE.test(String(r.until)), "rights", "rights.until has to be a date (YYYY-MM-DD), or null.");
    }
  }
  if (a.status === "approved") need(isText(a.by) && DATE.test(String(a.on)), "approval", "An approved package has to say who approved it and when.");
  return issues;
}
