// the artists' own performers: who may be shown, what a studio's file has to be, and how their face sings
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { acts } from '../src/performers/acts';
import { SEATS } from '../src/performers/seats';
import { castFor, findLips } from '../src/performers/loader';
import { nearest, profileFor } from '../src/performers/profiles';
import { validateManifest } from '../src/performers/validate';
import { inspectPerformer } from '../src/performers/inspect';
import { EXPRESSIONS } from '../src/performers/expressions';
import { DEFAULT_SHAPES } from '../src/performers/visemes';
import { FaceRig } from '../src/performers/FaceRig';
import { MorphFace } from '../src/performers/MorphFace';
import type { PerformerManifest } from '../src/performers/types';
import type { SongNow } from '../src/audio/Analyzer';
import { ONSET, VOWEL } from '../src/audio/score';
import { BANDS } from '../src/config/bands';
import { heldBack, pack } from '../scripts/performers/pack';
import { readGlb } from '../scripts/performers/read-glb';

const check = (name: string, ok: boolean, info: unknown = '') => { console.log(`performers: ${name} ${ok ? 'PASS' : 'FAIL'} ${ok ? '' : JSON.stringify(info)}`); if (!ok) process.exitCode = 1; };
const DIR = 'assets-src/performers/neutral-test', neutral = JSON.parse(fs.readFileSync(`${DIR}/performer.json`, 'utf8')) as PerformerManifest;
/** a package as a studio would send it, for tests only: the paperwork is made up */
const studio = (id: string): PerformerManifest => ({ ...structuredClone(neutral), id, isPlaceholder: false, rights: { holder: 'artist', grantedBy: 'Test', licence: 'test', allowsBrowserDelivery: true, until: '2099-06-30' }, approval: { status: 'approved', by: 'Test', on: '2026-12-24' } });

// ---- the roster and its places on stage
const members = acts.flatMap((a) => a.members), count = (c: string) => acts.filter((a) => a.category === c).length;
check('10 rock, 11 rap, 11 DJs, 79 named', count('rock') === 10 && count('rap') === 11 && count('dj') === 11 && members.length === 79, members.length);
check('every id once', new Set(members.map((m) => m.id)).size === members.length && new Set(acts.map((a) => a.id)).size === acts.length);
check('nobody is approved by the code', members.every((m) => m.assetStatus === 'pending'));
const bandSeats = new Set(Object.values(BANDS).flatMap((b) => b.members.map((m) => m.id))), djs = new Set(fs.readFileSync('src/config/spotify.ts', 'utf8').match(/dj-\w+(?=\.json)/g));
const lost = members.filter((m) => !SEATS[m.id] || !(bandSeats.has(SEATS[m.id]) || djs.has(SEATS[m.id])));
check('every named member has a place that exists', !lost.length, lost.map((m) => m.id));
check('no place twice, nobody extra', new Set(Object.values(SEATS)).size === members.length && Object.keys(SEATS).length === members.length);
const plays: Record<string, RegExp> = { vocals: /vocal|sing|rap|lead/i, guitar: /guitar/i, bass: /bass/i, drums: /drum/i, keys: /key|synth|piano/i };
const wrong = acts.flatMap((a) => a.members.map((m) => ({ m, seat: Object.values(BANDS).flatMap((b) => b.members).find((x) => x.id === SEATS[m.id]) }))).filter(({ m, seat }) => seat && plays[seat.role] && !plays[seat.role].test(m.stageRole));
check('places match what they play', !wrong.length, wrong.map(({ m, seat }) => `${m.name} (${m.stageRole}) as ${seat!.role}`));

// ---- the paperwork
const errors = (m: unknown) => validateManifest(m).filter((i) => i.level === 'error').map((i) => i.code);
check('a complete package is accepted', !errors(neutral).length && !errors(studio('eminem')).length, errors(studio('eminem')));
check('nonsense is refused', [null, 3, 'x', [], {}, { files: 1, rights: [], facialMorphs: null }].every((x) => errors(x).length > 0));
for (const [name, spoil, code] of [
  ['a file outside the folder', (m) => { m.files['mobile-low']!.file = '../x.glb'; }, 'files'], ['no checksum', (m) => { m.files['mobile-low']!.sha256 = ''; }, 'checksum'],
  ['no licence', (m) => { m.rights = null; }, 'rights'], ['a licence without browsers', (m) => { m.rights!.allowsBrowserDelivery = false; }, 'rights'], ['approval by nobody', (m) => { m.approval.by = null; }, 'approval'],
] as [string, (m: PerformerManifest) => void, string][]) { const m = studio('eminem'); spoil(m); check(`refuses ${name}`, errors(m).includes(code), errors(m)); }

// ---- who gets onto the site
const agreed = structuredClone(acts); agreed.flatMap((a) => a.members).find((m) => m.id === 'eminem')!.assetStatus = 'approved';
const waiting = studio('eminem'); waiting.approval = { status: 'pending-review', by: null, on: null };
check('needs the package, the roster and the licence to agree', heldBack(studio('eminem'), agreed) === null && !!heldBack(studio('eminem')) && !!heldBack(waiting, agreed) && !!heldBack(studio('eminem'), agreed, '2100-01-01') && !!heldBack(studio('nobody'), agreed) && !!heldBack(neutral, agreed));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'performers-')), src = path.join(tmp, 'in'), log = console.log;
const light = (m: PerformerManifest) => { m.files = { 'mobile-low': m.files['mobile-low'] }; return m; };
const deliver = (folder: string, m: PerformerManifest) => { fs.mkdirSync(path.join(src, folder), { recursive: true }); fs.writeFileSync(path.join(src, folder, 'performer.json'), JSON.stringify(m)); fs.copyFileSync(`${DIR}/mobile-low.glb`, path.join(src, folder, 'mobile-low.glb')); };
deliver('eminem', light(studio('eminem'))); deliver('drake', light(studio('drake'))); deliver('neutral-test', light(structuredClone(neutral)));
const swapped = light(studio('nas')); swapped.files['mobile-low']!.sha256 = 'a'.repeat(64); deliver('nas', swapped);
console.log = () => undefined;
const live = await pack(src, path.join(tmp, 'live'), false, agreed), preview = await pack(src, path.join(tmp, 'preview'), true, agreed);
console.log = log;
check('only the approved artist is packed', Object.keys(live.cast).join() === 'em-vox' && fs.readdirSync(path.join(tmp, 'live')).sort().join() === 'em-vox,index.json', live.notes);
check('the file goes in byte for byte', fs.readFileSync(path.join(tmp, 'live/em-vox/mobile-low.glb')).equals(fs.readFileSync(`${DIR}/mobile-low.glb`)));
check('names on the licence stay off the page', !/Test|grantedBy|licence/.test(fs.readFileSync(path.join(tmp, 'live/index.json'), 'utf8')));
check('the test performer is for previews only', !live.cast.test && !!preview.cast.test);
fs.rmSync(tmp, { recursive: true });
const cast = preview.cast;
check('the page shows them until the licence ends', castFor('em-vox', cast, '2099-06-30', []) === cast['em-vox'] && castFor('em-vox', cast, '2099-07-01', []) === null && castFor('lp-vox', cast, '2027-01-01', []) === null);
check('the test performer only where asked for', castFor('lp-vox', cast, '2027-01-01', ['lp-vox']) === cast.test && castFor('lp-vox', live.cast, '2027-01-01', ['lp-vox']) === null);
check('picture quality picks the file', profileFor('ultra') === 'desktop-high' && profileFor('high', false) === 'mobile-balanced' && profileFor('medium') === 'mobile-balanced' && profileFor('low', false) === 'mobile-low' && nearest({ 'desktop-high': 1 }, 'mobile-low') === 'desktop-high' && nearest({ 'mobile-low': 1 }, 'desktop-high') === 'mobile-low');

// ---- the file itself
const file = `${DIR}/mobile-low.glb`, bytes = fs.statSync(file).size;
const look = async (spoil: (root: THREE.Group, m: PerformerManifest) => void) => { const { gltf } = await readGlb(file), m = structuredClone(neutral); spoil(gltf.scene, m); return inspectPerformer(gltf.scene, gltf.animations, m, 'mobile-low', bytes).issues.filter((i) => i.level === 'error').map((i) => i.code); };
const spoiled: [string, string, (r: THREE.Group, m: PerformerManifest) => void][] = [
  ['a file in centimetres', 'scale', (r) => r.scale.setScalar(100)], ['a missing hand', 'bones', (r) => { r.getObjectByName('LeftHand')!.name = 'hand_l'; }],
  ['an arm turned another way', 'bone-turn', (r) => { r.getObjectByName('LeftForeArm')!.rotateX(0.5); }], ['a mapping to nothing', 'morph-missing', (_, m) => { m.facialMorphs = { jawOpen: 'Mouth_Open' }; }],
  ['left and right swapped', 'morph-side', (r) => r.traverse((o) => { const d = (o as THREE.Mesh).morphTargetDictionary; if (d?.eyeBlinkLeft !== undefined) [d.eyeBlinkLeft, d.eyeBlinkRight] = [d.eyeBlinkRight, d.eyeBlinkLeft]; })],
];
const [clean, ...found] = await Promise.all([look(() => undefined), ...spoiled.map(([, , s]) => look(s))]);
check('the neutral performer is sound', !clean.length, clean);
spoiled.forEach(([name, code], i) => check(`notices ${name}`, found[i].includes(code), found[i]));

// ---- the face
const { gltf } = await readGlb(file), root = gltf.scene, entry = { facialMorphs: 'arkit' as const };
const lips = findLips(root, entry), head = root.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3()), at = root.getObjectByName('Head')!.localToWorld(lips.clone()).sub(head);
check('the microphone finds the lips', Math.abs(at.x) < 0.006 && at.y > 0 && at.y < 0.06 && at.z > 0.08 && at.z < 0.14, at.toArray());
const mesh = (...names: string[]) => { const m = new THREE.Mesh(new THREE.BufferGeometry()); m.morphTargetDictionary = Object.fromEntries(names.map((n, i) => [n, i])); m.morphTargetInfluences = names.map(() => 0); return m; };
const both = new THREE.Group(), skin = mesh('Open', 'Lips'), teeth = mesh('Open'); both.add(skin, teeth);
const rig = new FaceRig(both, { jawOpen: [{ target: 'Open', weight: 0.9 }, { target: 'Lips', weight: 0.5 }], mouthPucker: 'Kiss' });
rig.set({ jawOpen: 1, mouthPucker: 1, tongueOut: 1 });
check("an artist's own names, on every mesh", rig.missing.join() === 'mouthPucker' && skin.morphTargetInfluences!.join() === '0.9,0.5' && teeth.morphTargetInfluences![0] === 0.9, skin.morphTargetInfluences);
rig.set({ jawOpen: NaN }); check('broken numbers leave the face at rest', skin.morphTargetInfluences!.every((x) => x === 0));
const sound = (vowel: number, before: number, through: number, more: Partial<SongNow> = {}) => ({ timed: true, voice: 0, shape: vowel + 7 * before, through, hold: 0.4, loud: 0.5, belt: 0, up: 0, next: 9, ...more }) as SongNow;
/** the face after a third of a second of one sound */
const sing = (song: SongNow | undefined, visemes?: PerformerManifest['visemes'], belt = 0) => { const m = mesh(...EXPRESSIONS), f = new MorphFace(m, { ...entry, visemes }, 3); for (let t = 0; t < 20; t++) f.update(!!song, song, 5 + t / 60, 1 / 60, belt); return (e: (typeof EXPRESSIONS)[number]) => m.morphTargetInfluences![m.morphTargetDictionary![e]]; };
const m = sing(sound(VOWEL.A, ONSET.LIPS, 0.02)), a = sing(sound(VOWEL.A, ONSET.LIPS, 0.6)), u = sing(sound(VOWEL.U, 0, 0.5)), rest = sing(undefined), own = sing(sound(VOWEL.A, 0, 0.6), { aa: { jawOpen: 0.2 } });
check('lips meet on M and open on AH', m('mouthPressLeft') > 0.35 && m('jawOpen') < 0.15 && a('jawOpen') > 0.4 && a('mouthPressLeft') < 0.05, [m('mouthPressLeft'), m('jawOpen'), a('jawOpen')]);
check('lips go round on OO', u('mouthPucker') > 0.4 && u('jawOpen') < 0.3, u('mouthPucker'));
check('the mouth rests between lines', rest('jawOpen') < 0.02, rest('jawOpen'));
check('an artist can bring their own mouth shapes', own('jawOpen') > 0.1 && own('jawOpen') < 0.25 && own('mouthLowerDownLeft') < 0.02, own('jawOpen'));
check('shouting opens wider and brings the brows down', sing(sound(VOWEL.A, 0, 0.6), undefined, 1)('jawOpen') > a('jawOpen') && sing(sound(VOWEL.A, 0, 0.6), undefined, 1)('browDownLeft') > 0.1);
check('every mouth shape is made of the 52', Object.values(DEFAULT_SHAPES).every((s) => Object.keys(s).every((e) => (EXPRESSIONS as readonly string[]).includes(e))));
