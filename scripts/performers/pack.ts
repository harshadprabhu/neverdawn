/**
 * Puts the artists' own performers that may be shown into public/models/performers, and lists them for the page.
 * Part of every build. A package goes in only when its files pass every check, the artist's side has approved it,
 * its licence holds and the roster (src/performers/acts.ts) says approved too. Everyone else keeps the show's own
 * model. The files are copied as they are: what was approved is what's shown.
 *
 * Previews and local builds also get the neutral test performer (?performer=em-vox); the live site (branch main) doesn't.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { acts, type ActConfig } from "../../src/performers/acts";
import { SEATS } from "../../src/performers/seats";
import type { Cast, PerformerManifest } from "../../src/performers/types";
import { checkPackage } from "./check";

/** why someone's package stays out today, or null when it may go in */
export function heldBack(m: PerformerManifest, roster: ActConfig[] = acts, today = new Date().toISOString().slice(0, 10)): string | null {
  const member = roster.flatMap((a) => a.members).find((x) => x.id === m.id);
  if (!member || !SEATS[m.id]) return "isn't a member in src/performers/acts.ts";
  if (m.isPlaceholder) return "is marked as a placeholder";
  if (m.approval.status !== "approved") return "waits for approval by the artist's side";
  if (member.assetStatus !== "approved") return "waits for assetStatus \"approved\" in src/performers/acts.ts";
  if (m.rights?.until && m.rights.until < today) return `has a licence that ended on ${m.rights.until}`;
  return null;
}

export async function pack(src: string, out: string, withTest: boolean, roster: ActConfig[] = acts): Promise<{ cast: Cast; notes: string[] }> {
  const cast: Cast = {}, notes: string[] = [];
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const d of fs.readdirSync(src).filter((x) => fs.existsSync(path.join(src, x, "performer.json"))).sort()) {
    const dir = path.join(src, d), test = d === "neutral-test";
    if (test && !withTest) continue;
    const { manifest: m, issues } = await checkPackage(dir), errors = issues.filter((i) => i.level === "error");
    const why = errors.length ? `has ${errors.length} to fix (npm run performer:check -- ${dir})` : test ? null : heldBack(m, roster);
    if (why) { notes.push(`${d}: left out, it ${why}`); continue; }
    const seat = test ? "test" : SEATS[m.id];
    if (cast[seat]) throw new Error(`two packages for ${m.id}`);
    fs.mkdirSync(path.join(out, seat));
    for (const f of Object.values(m.files)) fs.copyFileSync(path.join(dir, f.file), path.join(out, seat, path.basename(f.file)));
    cast[seat] = { folder: seat, files: Object.fromEntries(Object.entries(m.files).map(([k, f]) => [k, { ...f, file: path.basename(f.file) }])), facialMorphs: m.facialMorphs, visemes: m.visemes, until: m.rights?.until ?? null };
    notes.push(`${d}: in, as ${seat}`);
  }
  fs.writeFileSync(path.join(out, "index.json"), JSON.stringify(cast));
  return { cast, notes };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { cast, notes } = await pack("assets-src/performers", "public/models/performers", process.env.CF_PAGES_BRANCH !== "main");
  for (const n of notes) console.log(n);
  console.log(`${Object.keys(cast).filter((k) => k !== "test").length} artist(s) with their own model`);
}
