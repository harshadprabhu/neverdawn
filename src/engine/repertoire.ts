/**
 * What everybody has to move with (mover.ts): their own way of walking, standing and stopping, and long recordings
 * of things done on the spot. A band shares the second kind, but never a moment of it: each goes through it their own way.
 */
import type { BandMember, BandSpec } from '../config/bands';
import type { Repertoire, Take } from './mover';

export interface Names { go: string[]; stand: string[]; talk: string[]; groove: string[]; loud: string[] }

/** how they walk on a stage, as described where docs/bands/README.md says; the names are the library's (scripts/people/library.py) */
const WALK: Record<string, string> = {
  'lp-vox': 'angry', 'lp-mc': 'shoulders', 'id-vox': 'big', 'qn-vox': 'proud', 'cp-vox': 'elated', 'bs-vox': 'old', 'ac-vox': 'wide', 'ac-lead': 'knees', 'mt-vox': 'heavy',
  'mt-lead': 'shoulders', 'gr-vox': 'rushed', 'gr-lead': 'leanback', 'ff-vox': 'rushed', 'rh-vox': 'loose', 'rh-bass': 'wild', 'em-vox': 'angry', 'em-hype': 'strut', 'jz-vox': 'leanback',
  'kl-vox': 'apart', 'ns-vox': 'strut', 'tp-vox': 'shoulders', 'bg-vox': 'heavy', 'lw-vox': 'wild', 'dr-vox': 'elated', 'sd-vox': 'shuffle', 'nm-vox': 'cross', 'fc-vox': 'leanback',
};
const OTHERS = ['plain', 'pockets', 'stopgo', 'apart', 'shuffle', 'strut', 'wide'];
const TALK = { hard: ['argue3', 'direct1', 'argue4'], calm: ['tell1', 'tell2', 'signals'], big: ['conduct', 'direct2', 'direct1', 'joy'] };
const TEMPER: Record<string, keyof typeof TALK> = {
  'lp-vox': 'hard', 'ac-vox': 'hard', 'mt-vox': 'hard', 'em-vox': 'hard', 'kl-vox': 'hard', 'tp-vox': 'hard', 'fc-vox': 'calm', 'jz-vox': 'calm', 'ns-vox': 'calm', 'bg-vox': 'calm', 'sd-vox': 'calm',
};
/** who dances with the hips and who with the knees */
const RIDE = {
  rock: { groove: ['box2', 'keys1', 'salsa5'], loud: ['box1', 'joy', 'toprock'] },
  loose: { groove: ['salsa5', 'club', 'salsa1'], loud: ['footwork', 'joy', 'toprock'] },
  rap: { groove: ['club2', 'salsa5', 'box2'], loud: ['footwork', 'box3', 'toprock'] },
};
const OWN: Record<string, Partial<Names>> = {
  'gr-vox': { groove: ['lambada', 'salsa1'], loud: ['lambada', 'joy'] }, 'nm-vox': { groove: ['salsa4', 'lambada'], loud: ['salsa2', 'club'] }, 'qn-vox': { loud: ['conduct', 'joy', 'box1'] },
  'rh-vox': { groove: ['goofy1', 'club'], loud: ['footwork', 'goofy2', 'box4'] }, 'cp-vox': { loud: ['joy', 'footwork', 'goofy1'] },
};
/** who stands at something, hands on it: the knees give and the hips go, the feet hardly leave the spot */
const AT_KEYS = { groove: ['keys1', 'club2'], loud: ['club2', 'club'] };
const LOOSE = /^(cp|id|rh)-/;
const WAIT = ['wait2', 'wait5', 'wait4', 'wait3', 'wait1'];

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
};

/** in a line-up's order: the recordings each of them has */
export function repertoires(spec: Pick<BandSpec, 'members' | 'rap'>): Names[] {
  const taken = new Set(spec.members.map((m) => WALK[m.id]).filter(Boolean)), lead = spec.members.find((m) => m.role === 'vocals') ?? spec.members[0];
  const ride = spec.rap ? RIDE.rap : LOOSE.test(lead.id) ? RIDE.loose : RIDE.rock, talk = TALK[TEMPER[lead.id] ?? 'big'], own = OWN[lead.id];
  const waits = [...WAIT].sort((a, b) => hash(lead.id + a) - hash(lead.id + b)).slice(0, 2);
  // (three ways of walking for the rest of a big band are enough: they mostly stay where they are)
  const rest = OTHERS.filter((s) => !taken.has(s)).sort((a, b) => hash(lead.id + a) - hash(lead.id + b)).slice(0, spec.members.length > 5 ? 2 : 1);
  let k = 0;
  return spec.members.map((m: BandMember) => {
    if (m.role === 'drums') return { go: [], stand: [], talk: [], groove: [], loud: [] };
    const walk = WALK[m.id] ?? rest[k++ % rest.length], front = m === lead, calm = (m.role === 'guitar' || m.role === 'bass') && (m.style ?? 'still') === 'still';
    if (m.role === 'keys' || m.role === 'dj' || m.role === 'mc') return { go: [walk], stand: [walk, ...waits], talk: m.role === 'mc' ? talk : [], ...AT_KEYS, ...(m.role === 'mc' ? { loud: ride.loud } : {}) };
    return {
      go: [walk], stand: [walk, ...waits], talk: front || m.role === 'hype' ? talk : [],
      groove: (front && own?.groove) || (calm ? [ride.groove[0], ...waits] : ride.groove), loud: (front && own?.loud) || (calm ? ride.groove : ride.loud),
    };
  });
}

/** a DJ behind the desk */
export const deckRepertoire = (who: string): Names => {
  const walk = OTHERS[Math.floor(hash(who) * OTHERS.length)], pick = (l: string[], n: number) => [...l].sort((a, b) => hash(who + a) - hash(who + b)).slice(0, n);
  return { go: [walk], stand: [walk, ...pick(WAIT, 1)], talk: [], groove: ['keys1', ...pick(['club2', 'lambada', 'club'], 1)], loud: pick(['club', 'club2', 'box2'], 2) };
};

export const takeNames = (all: Names[]) => [...new Set(all.flatMap((n) => Object.values(n).flat() as string[]))];
/** none when their own walk hasn't come */
export function withTakes(n: Names, takes: Map<string, Take>): Repertoire | null {
  const has = (l: string[]) => l.map((x) => takes.get(x)).filter((t): t is Take => !!t);
  const r = { go: has(n.go), stand: has(n.stand), talk: has(n.talk), groove: has(n.groove), loud: has(n.loud) };
  return r.go.length && r.stand.length ? r : null;
}
