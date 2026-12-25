/**
 * Who moves how. A singer's signature moves are in config/bands.ts; everyone else, and whatever a signature leaves
 * open, is given recordings of real people from here (scripts/people/motions.py): no two people on one stage get the
 * same one, and everyone has several of each kind to go round (a name with ~ is the same recording in a mirror).
 */
import type { BandMember, BandSpec, Moves } from '../config/bands';

export interface MoveSet extends Omit<Moves, 'stand' | 'groove' | 'loud'> {
  stand: string[];
  groove: string[];
  loud: string[];
  /** singing or rapping with the free hand going along, as people do when they tell something */
  talk: string[];
}

const STAND = {
  firm: ['s-strong', 's-idle1', 's-idle2', 's-shift', 's-idle3', 's-quiet', 's-wait2'],
  easy: ['s-shift', 's-wait4', 's-easy', 's-wait3', 's-quiet', 's-wait2', 's-gangly', 's-idle2', 's-still'],
  keys: ['p-keys', 'p-keys2'],
};
const RIDE = {
  // weight on both legs, going with the beat from the floor up
  rock: ['g-box6', 'g-boxer', 's-idle1', 'g-box3', 's-strong', 'g-boxer2', 's-idle2', 'g-box5', 's-idle3'],
  // hips and shoulders
  loose: ['g-salsa7', 'g-club3', 'g-salsa2', 'g-salsa6', 'g-dance2', 'g-salsa5', 'g-salsa4', 'g-club4', 'g-twist', 'g-club1', 'g-dance1'],
  still: ['s-shift', 's-idle2', 's-quiet', 's-strong', 's-idle3', 's-gangly', 's-wait4'],
  keys: ['s-shift', 's-quiet', 'g-salsa7', 's-wait4', 's-easy', 'g-salsa6', 's-gangly', 's-still'],
};
/** when a big band has used up its own kind */
const ANY = { stand: [...new Set([...STAND.firm, ...STAND.easy])], ride: [...new Set([...RIDE.rock, ...RIDE.still, 'g-salsa7', 'g-club3', 'g-dance2', 'g-salsa6'])] };
/** the way of telling it: quietly, hard, or to the last row */
const TALK = {
  calm: ['t-tell', 't-tell3', 't-signals', 't-tell2'],
  hard: ['t-argue', 't-argue3', 't-argue2', 't-direct', 't-argue4'],
  big: ['t-direct2', 't-happy', 't-argue4', 't-direct3', 't-conduct', 't-tell3'],
};
const TEMPER: Record<string, keyof typeof TALK> = {
  'lp-vox': 'hard', 'lp-mc': 'hard', 'ac-vox': 'hard', 'em-vox': 'hard', 'em-hype': 'hard', 'kl-vox': 'hard', 'tp-vox': 'hard',
  'jz-vox': 'calm', 'ns-vox': 'calm', 'bg-vox': 'calm', 'sd-vox': 'calm', 'fc-vox': 'calm',
};
/** bands that dance more than they stomp */
const LOOSE = /^(cp|id|rh)-/;

const hash = (s: string) => {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
};
/** a pool in an order of its own for each person */
const shuffled = (pool: string[], who: string) => [...pool].sort((a, b) => hash(who + a) - hash(who + b));

function poolsOf(m: BandMember, rap: boolean) {
  const loose = rap || LOOSE.test(m.id), firm = !loose && m.role !== 'vocals';
  if (m.role === 'keys') return { stand: STAND.keys, groove: RIDE.keys, loud: RIDE.keys };
  const calm = (m.style ?? 'still') === 'still' && (m.role === 'guitar' || m.role === 'bass');
  const ride = loose ? RIDE.loose : RIDE.rock;
  return { stand: firm ? STAND.firm : STAND.easy, groove: calm ? RIDE.still : ride, loud: calm ? (loose ? RIDE.still : RIDE.rock) : ride };
}

/** everyone's recordings for a line-up, in its order */
export function movesFor(spec: Pick<BandSpec, 'members' | 'rap'>): MoveSet[] {
  const taken = new Set<string>();
  // signatures first: they are nobody else's (and where two have the same one, the second does it in a mirror, a third something else)
  const signed = spec.members.map((m) => {
    const own: Moves = { ...m.moves };
    for (const k of ['stand', 'groove', 'loud'] as const) if (own[k] && taken.has(own[k]!)) own[k] = taken.has(`~${own[k]}`) ? undefined : `~${own[k]}`;
    for (const n of [own.stand, own.groove, own.loud, own.howl]) if (n) taken.add(n);
    return own;
  });
  return spec.members.map((m, i) => {
    const who = `${m.id}${i}`, own = signed[i], pools = poolsOf(m, !!spec.rap), mine = new Set<string>();
    const fill = (first: string | undefined, pool: string[], n: number) => {
      const out = first ? [first] : [], rest = pool === STAND.keys || Object.values(TALK).includes(pool) ? [] : pool === STAND.firm || pool === STAND.easy || pool === RIDE.keys ? ANY.stand : ANY.ride;
      const order = shuffled(pool, who), more = shuffled(rest.filter((x) => !pool.includes(x)), who), names = [order, more].flatMap((l) => [...l, ...l.map((x) => `~${x}`)]);
      out.forEach((x) => mine.add(x));
      // what nobody else here does, then that in a mirror, then another kind's; at worst something they don't do themselves yet
      for (const free of [(x: string) => !taken.has(x), (x: string) => !mine.has(x)])
        for (const name of names) {
          if (out.length >= n) return out;
          if (mine.has(name) || !free(name)) continue;
          out.push(name);
          mine.add(name);
          taken.add(name);
        }
      return out;
    };
    const front = m.role === 'vocals' || m.role === 'mc' || m.role === 'hype', seated = m.role === 'drums', set = m.role === 'dancer';
    return {
      ...own,
      talk: front ? fill(undefined, TALK[TEMPER[m.id] ?? 'big'], m.role === 'vocals' ? 4 : 2) : [],
      stand: seated ? [] : fill(own.stand, pools.stand, front ? 3 : 2),
      // (dancers do the same steps together: that is the show)
      groove: seated || set ? [] : fill(own.groove, pools.groove, 3),
      loud: seated || set ? [] : fill(own.loud, pools.loud, 2),
    };
  });
}

/** a DJ's: small steps, behind the desk */
export function deckMoves(who: string, first?: string): string[] {
  const pool = ['s-shift', 's-idle2', 'g-salsa7', 'p-keys', 's-gangly', 's-hips', 'g-club3', 's-strong', 'p-keys2', 'g-salsa6'];
  return [...(first ? [first] : []), ...shuffled(pool.filter((x) => x !== first).flatMap((x) => [x, `~${x}`]), who).slice(0, 3)];
}

/** what the long recordings (mover.ts) don't have: a howl from the knees, a jump, a kick */
export const extraNames = (sets: MoveSet[]) => [...new Set(sets.flatMap((s) => [s.howl, ...(s.tricks ?? [])]).filter((n): n is string => !!n).map((n) => n.replace('~', '')))];

/** the recordings to fetch for them */
export const motionNames = (sets: MoveSet[]) => [...new Set(sets.flatMap((s) => [s.walk, s.run, s.howl, s.crab, ...(s.tricks ?? []), ...s.stand, ...s.groove, ...s.loud, ...s.talk]).filter((n): n is string => !!n).map((n) => n.replace('~', '')))];
