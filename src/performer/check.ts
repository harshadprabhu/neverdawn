/**
 * Is a delivered head right? Everything that can be measured: size and direction, parts, the 52 expressions (there,
 * moving, on the right side), bones, pictures, and whether the smaller versions still have the same face.
 * Whether it looks like the artist is for the artist's side to say, never for this.
 */
import { EXPRESSIONS, expressionOf, JOINTS, LIMITS, LOOKS, NEEDED, PROFILES, SITE, type Expression, type PerformerManifest, type Profile, type Role } from './contract';

export interface HeadMesh {
  name: string;
  role: Role | null;
  /** at rest, metres, x to the artist's left, y up, z out of the face */
  positions: Float32Array;
  indices: ArrayLike<number>;
  shapes: { raw: string; delta: Float32Array }[];
  /** bones that really hold points; null when the mesh isn't skinned */
  joints: string[] | null;
  /** how far the bones' shares of a point are from adding up to one, at worst */
  weightError: number;
  /** pictures by use: [width, height] */
  pictures: Partial<Record<'color' | 'normal' | 'roughness', [number, number]>>;
}
export interface HeadFile { bytes: number; joints: string[]; meshes: HeadMesh[] }
export interface Finding { level: 'error' | 'warning'; code: string; text: string }

const mm = (m: number) => `${(m * 1000).toFixed(m < 0.01 ? 2 : 0)} mm`;
type V3 = [number, number, number];
function middle(p: Float32Array): V3 {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
  return [0, 1, 2].map((c) => (lo[c] + hi[c]) / 2) as V3;
}

/** where an expression moves a mesh: the farthest any point goes, and the middle of what moves with its direction */
export function motionOf(m: HeadMesh, delta: Float32Array) {
  let most = 0, sum = 0;
  const at: V3 = [0, 0, 0], way: V3 = [0, 0, 0];
  for (let i = 0; i < delta.length; i += 3) {
    const d = Math.hypot(delta[i], delta[i + 1], delta[i + 2]);
    if (!(d >= 0)) return { most: NaN, at, way };
    most = Math.max(most, d);
    sum += d;
    for (let c = 0; c < 3; c++) { at[c] += m.positions[i + c] * d; way[c] += delta[i + c]; }
  }
  if (sum) for (let c = 0; c < 3; c++) { at[c] /= sum; way[c] /= sum; }
  return { most, at, way };
}

/** the middle of the lips: what a kiss moves most */
export function lipsOf(skin: HeadMesh): V3 | null {
  const s = skin.shapes.find((x) => expressionOf(x.raw) === 'mouthPucker');
  if (!s) return null;
  const size = (i: number) => Math.hypot(s.delta[i], s.delta[i + 1], s.delta[i + 2]);
  let most = 0;
  for (let i = 0; i < s.delta.length; i += 3) most = Math.max(most, size(i));
  const at: V3 = [0, 0, 0];
  let sum = 0;
  for (let i = 0; i < s.delta.length; i += 3) if (size(i) > most * 0.6) { sum++; for (let c = 0; c < 3; c++) at[c] += skin.positions[i + c]; }
  return sum ? (at.map((x) => x / sum) as V3) : null;
}

/** how far the points of one face lie from the surface of another: [95 of 100 are nearer than this, the worst] (metres) */
export function driftOf(a: HeadMesh, b: HeadMesh, only: (x: number, y: number, z: number) => boolean = () => true): [number, number] {
  const CELL = 0.008, cells = new Map<string, number[]>(), p = b.positions, q = b.indices;
  const cell = (x: number) => Math.floor(x / CELL);
  for (let t = 0; t < q.length; t += 3) {
    const lo = [0, 0, 0], hi = [0, 0, 0];
    for (let c = 0; c < 3; c++) { const v = [p[q[t] * 3 + c], p[q[t + 1] * 3 + c], p[q[t + 2] * 3 + c]]; lo[c] = cell(Math.min(...v)); hi[c] = cell(Math.max(...v)); }
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const k = `${x},${y},${z}`, list = cells.get(k);
      if (list) list.push(t); else cells.set(k, [t]);
    }
  }
  const dist: number[] = [];
  for (let i = 0; i < a.positions.length; i += 3) {
    const v: V3 = [a.positions[i], a.positions[i + 1], a.positions[i + 2]];
    if (!only(...v)) continue;
    let best = CELL;
    const [x, y, z] = v.map(cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const t of cells.get(`${x + dx},${y + dy},${z + dz}`) ?? []) best = Math.min(best, toTriangle(v, p, q[t] * 3, q[t + 1] * 3, q[t + 2] * 3));
    dist.push(best);
  }
  dist.sort((x, y) => x - y);
  return dist.length ? [dist[Math.floor(dist.length * 0.95)], dist[dist.length - 1]] : [Infinity, Infinity];
}
function toTriangle(v: V3, p: Float32Array, ia: number, ib: number, ic: number) {
  const s = (i: number, j: number) => [p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2]], dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const ab = s(ib, ia), ac = s(ic, ia), ap = [v[0] - p[ia], v[1] - p[ia + 1], v[2] - p[ia + 2]];
  const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac), d20 = dot(ap, ab), d21 = dot(ap, ac), den = d00 * d11 - d01 * d01;
  const far = (x: number, y: number) => Math.hypot(ap[0] - ab[0] * x - ac[0] * y, ap[1] - ab[1] * x - ac[1] * y, ap[2] - ab[2] * x - ac[2] * y);
  if (den > 1e-20) {
    const x = (d11 * d20 - d01 * d21) / den, y = (d00 * d21 - d01 * d20) / den;
    if (x >= 0 && y >= 0 && x + y <= 1) return far(x, y);
  }
  // outside it: the nearest of the three edges
  const on = (n: number, d: number) => (d > 0 ? Math.min(1, Math.max(0, n / d)) : 0);
  const e = on(d20, d00), f = on(d21, d11), g = on(d00 - d01 - d20 + d21, d00 - 2 * d01 + d11);
  return Math.min(far(e, 0), far(0, f), far(1 - g, g));
}

/** one size of a head. `full`: the biggest one, to compare the face with */
export function checkHead(file: HeadFile, profile: Profile, full?: HeadFile): Finding[] {
  const out: Finding[] = [], limit = LIMITS[profile];
  const say = (level: Finding['level'], code: string, text: string) => void out.push({ level, code, text });
  const by = (r: Role) => file.meshes.filter((m) => m.role === r);
  for (const r of NEEDED) if (!by(r).length) say('error', 'part-missing', `there is no mesh called ${r}`);
  for (const m of file.meshes) if (!m.role) say('error', 'part-unknown', `"${m.name}" isn't one of the names agreed on`);
  if (!by('hair').length) say('warning', 'no-hair', 'no hair mesh: right only for someone bald, or hair that is all in the skin');
  if (by('skin').length > 1) say('error', 'skin-split', 'the skin has to be one mesh with one material');
  const skin = by('skin')[0];
  if (!skin) return out;

  // ---- size and direction
  const L = by('eye_L')[0], R = by('eye_R')[0], l = L && middle(L.positions), r = R && middle(R.positions);
  if (l && r) {
    const apart = Math.hypot(l[0] - r[0], l[1] - r[1], l[2] - r[2]);
    if (apart < 0.05 || apart > 0.08) say('error', 'scale', `the eyes are ${mm(apart)} apart (people: 50 to 80 mm): is the file in metres?`);
    else {
      if (l[0] < r[0]) say('error', 'sides', "eye_L is on the artist's right: Left always means the artist's own left (+x)");
      const c = middle(skin.positions);
      if ((l[2] + r[2]) / 2 < c[2] + 0.01) say('error', 'direction', 'the face has to look along +z, with y up');
      if (Math.abs(l[0] + r[0]) > 0.01) say('error', 'centre', `the middle of the eyes is ${mm(Math.abs(l[0] + r[0]) / 2)} off x = 0`);
    }
  }

  // ---- bones
  if (!file.joints.includes('Head')) say('error', 'no-head-joint', "the skeleton we supply isn't in the file: there is no joint called Head");
  if (!skin.joints) say('error', 'skin-loose', "the skin isn't bound to the skeleton: the neck would tear from the body");
  for (const m of file.meshes) {
    const odd = m.joints?.filter((j) => !JOINTS.includes(j)) ?? [];
    if (odd.length) say('error', 'joint-unknown', `"${m.name}" hangs from ${odd.slice(0, 4).join(', ')}: only ${JOINTS.join(', ')} may be used`);
    if (m.weightError > 0.02) say('error', 'weights', `"${m.name}" has points whose bone weights don't add up to 1`);
  }

  // ---- size of it all
  const tris = (m: HeadMesh) => m.indices.length / 3, all = file.meshes.reduce((s, m) => s + tris(m), 0);
  if (tris(skin) > limit.skin) say('error', 'too-heavy', `the skin has ${tris(skin)} triangles, ${profile} allows ${limit.skin}`);
  if (all > limit.all) say('error', 'too-heavy', `${all} triangles in all, ${profile} allows ${limit.all}`);

  // ---- pictures
  for (const use of ['color', 'normal', 'roughness'] as const) {
    const p = skin.pictures[use];
    if (!p) { say('error', 'picture-missing', `the skin has no ${use} picture`); continue; }
    if (Math.max(...p) < limit.texture / 2) say('error', 'picture-small', `the skin's ${use} picture is ${p.join(' x ')}: ${profile} needs at least ${limit.texture / 2}`);
    if (p.some((x) => x & (x - 1))) say('warning', 'picture-size', `the skin's ${use} picture is ${p.join(' x ')}: powers of two are sharper from afar`);
  }
  for (const m of [L, R]) if (m && !m.pictures.color) say('error', 'picture-missing', `"${m.name}" has no colour picture`);

  // ---- expressions: there, moving, and where they should be
  const shapes = new Map<Expression, { m: HeadMesh; delta: Float32Array }[]>();
  for (const m of file.meshes) for (const s of m.shapes) {
    const e = expressionOf(s.raw);
    if (e) shapes.set(e, [...(shapes.get(e) ?? []), { m, delta: s.delta }]);
    else if (m === skin) say('warning', 'shape-extra', `"${s.raw}" isn't one of the 52: it is kept, but nothing uses it yet`);
  }
  const missing = EXPRESSIONS.filter((e) => !shapes.has(e));
  if (missing.length) say('error', 'shape-missing', `${missing.length} of the 52 expressions are missing: ${missing.join(', ')}`);
  const eyes = l && r ? (l[0] + r[0]) / 2 : 0;
  for (const [e, list] of shapes) {
    const moves = list.map((x) => ({ ...motionOf(x.m, x.delta), role: x.m.role }));
    const most = Math.max(...moves.map((x) => x.most));
    if (moves.some((x) => Number.isNaN(x.most))) { say('error', 'shape-broken', `${e} has points that are nowhere (not a number)`); continue; }
    if (most < (LOOKS.test(e) ? 0.0001 : 0.0004)) { say('error', 'shape-still', `${e} moves nothing`); continue; }
    if (most > 0.075) say('error', 'shape-far', `${e} moves a point ${mm(most)}: shapes have to be differences from the resting face`);
    const s = moves.find((x) => x.role === 'skin');
    if (!s || s.most < 0.0004) continue;
    const side = /Left$/.test(e) ? 1 : /Right$/.test(e) ? -1 : 0;
    // (jawLeft and mouthLeft go to a side; the others sit on one)
    if (/^(jaw|mouth)(Left|Right)$/.test(e)) { if (s.way[0] * side < 0) say('error', 'shape-side', `${e} goes to the wrong side`); }
    else if (side && (s.at[0] - eyes) * side < 0.004) say('error', 'shape-side', `${e} moves the wrong half of the face`);
    if (e === 'jawOpen' && s.way[1] > -0.2) say('error', 'shape-wrong', 'jawOpen does not lower the jaw');
  }
  const teeth = by('teeth_lower')[0];
  if (teeth && !teeth.shapes.some((s) => expressionOf(s.raw) === 'jawOpen')) say('error', 'teeth-stay', 'the lower teeth need jawOpen too, or they stay up when the mouth opens');

  // ---- the same face at every size
  const big = full?.meshes.find((m) => m.role === 'skin');
  if (big && l && r) {
    const front = Math.min(l[2], r[2]) - 0.02, low = (l[1] + r[1]) / 2 - 0.13;
    const [usual] = driftOf(big, skin, (_, y, z) => z > front && y > low);
    if (usual > limit.drift) say('error', 'face-drift', `the ${profile} face lies ${mm(usual)} from the full one (${mm(limit.drift)} at most): it would no longer be the same person`);
    const had = new Set(big.shapes.map((s) => expressionOf(s.raw))), has = new Set(skin.shapes.map((s) => expressionOf(s.raw)));
    const lost = [...had].filter((e) => e && !has.has(e));
    if (lost.length) say('error', 'shape-lost', `the ${profile} skin has lost ${lost.join(', ')}`);
  }
  return out;
}

/** the paper side. `today`: YYYY-MM-DD */
export function checkManifest(m: Partial<PerformerManifest>, today: string): Finding[] {
  const out: Finding[] = [], r: Partial<PerformerManifest['rights']> = m.rights ?? {};
  const need = (ok: unknown, code: string, text: string) => { if (!ok) out.push({ level: 'error', code, text }); };
  need(m.id && /^[a-z0-9-]+$/.test(m.id), 'manifest', 'id is missing (small letters, digits and dashes)');
  need(m.artist, 'manifest', 'artist is missing');
  for (const p of PROFILES) need(m.files?.[p], 'manifest', `files.${p} is missing`);
  need(m.expressions === 'artist', 'template', "the expressions have to be the artist's own, not a shared set");
  need(r.holder === 'artist' || r.holder === 'estate', 'rights', 'rights.holder has to be "artist" or "estate"');
  need(r.grantedBy, 'rights', 'rights.grantedBy is missing: who signed');
  need(r.licence, 'rights', 'rights.licence is missing: where the signed paper is kept');
  need(r.covers?.includes(SITE), 'rights', `rights.covers doesn't name ${SITE}`);
  need(r.browserDelivery === true, 'rights', "rights.browserDelivery: the licence has to allow the model to be sent to visitors' browsers");
  need(r.madeBy, 'rights', 'rights.madeBy is missing: the studio');
  need(r.until === null || /^\d{4}-\d\d-\d\d$/.test(r.until ?? ''), 'rights', 'rights.until has to be a date (YYYY-MM-DD), or null for no end');
  need(!r.until || r.until >= today, 'expired', `the licence ended on ${r.until}`);
  return out;
}
/** what still keeps a right and licensed head off the site */
export function waitingFor(m: Partial<PerformerManifest>): string[] {
  const ok = (a?: { by: string; on: string }) => !!a?.by && /^\d{4}-\d\d-\d\d$/.test(a.on ?? '');
  return [ok(m.approval?.likeness) ? '' : "the artist's side to approve the likeness", ok(m.approval?.live) ? '' : 'your approval to go live'].filter(Boolean);
}
