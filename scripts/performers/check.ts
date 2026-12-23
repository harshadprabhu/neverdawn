/**
 * Checks a delivered performer package before it goes near the stage.
 *   npm run performer:check -- FOLDER            (a folder with performer.json and its .glb files)
 *   npm run performer:check -- FOLDER --stamp    (also writes each file's size and SHA-256 into performer.json)
 * It never sets an approval: that is for the artist's side, and for you.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { inspectPerformer } from "../../src/performers/inspect";
import type { DeviceProfileName } from "../../src/performers/profiles";
import type { PerformerManifest } from "../../src/performers/types";
import { validateManifest, type Issue } from "../../src/performers/validate";
import { readGlb } from "./read-glb";

export async function checkPackage(dir: string, stamp = false): Promise<{ manifest: PerformerManifest; issues: (Issue & { where: string })[] }> {
  const at = path.join(dir, "performer.json"), manifest = JSON.parse(fs.readFileSync(at, "utf8")) as PerformerManifest;
  if (stamp) {
    for (const f of Object.values(manifest.files ?? {})) { const b = fs.readFileSync(path.join(dir, f.file)); f.bytes = b.length; f.sha256 = createHash("sha256").update(b).digest("hex"); }
    fs.writeFileSync(at, JSON.stringify(manifest, null, 2) + "\n");
  }
  const issues = validateManifest(manifest).map((i) => ({ ...i, where: "performer.json" }));
  if (issues.some((i) => i.level === "error")) return { manifest, issues };
  const lists: Record<string, string[]> = {};
  for (const [profile, f] of Object.entries(manifest.files)) {
    const say = (code: string, text: string) => void issues.push({ level: "error", code, text, where: profile }), file = path.join(dir, f.file);
    if (!fs.existsSync(file)) { say("file-missing", `${f.file} isn't there.`); continue; }
    try {
      const { gltf, bytes, data } = await readGlb(file);
      if (createHash("sha256").update(data).digest("hex") !== f.sha256) say("checksum", `${f.file} isn't the file named in performer.json: the checksum differs.`);
      const r = inspectPerformer(gltf.scene, gltf.animations, manifest, profile as DeviceProfileName, bytes);
      issues.push(...r.issues.map((i) => ({ ...i, where: profile })));
      lists[profile] = r.morphNames;
      console.log(`${profile}: ${r.triangles.toLocaleString("en")} triangles, ${(bytes / 1e6).toFixed(1)} MB, ${r.bones.length} bones, ${r.mappedExpressions}/52 expressions, clips: ${r.clips.map((c) => c.name).join(", ") || "none"}`);
    } catch (e) { say("unreadable", `${f.file} can't be read: ${(e as Error).message}`); }
  }
  // every quality has to have the same face controls
  const all = [...new Set(Object.values(lists).flat())];
  for (const [profile, have] of Object.entries(lists)) { const lost = all.filter((n) => !have.includes(n)); if (lost.length) issues.push({ level: "error", code: "morph-lost", text: `Morph targets that other qualities have: ${lost.join(", ")}.`, where: profile }); }
  return { manifest, issues };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dir = process.argv[2];
  if (!dir || dir.startsWith("--")) { console.error("usage: npm run performer:check -- FOLDER [--stamp]"); process.exit(2); }
  const { manifest, issues } = await checkPackage(dir, process.argv.includes("--stamp"));
  for (const i of issues) console.log(`  ${i.level === "error" ? "FIX " : "look"}  ${i.where}: ${i.text}  [${i.code}]`);
  const errors = issues.filter((i) => i.level === "error").length;
  console.log(errors ? `\n${errors} to fix before "${manifest.displayName ?? manifest.id}" can be used.` : `\nTechnically sound. Approval: ${manifest.approval.status}. This check says nothing about likeness or permission.`);
  process.exit(errors ? 1 : 0);
}
