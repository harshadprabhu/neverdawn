/**
 * What a performer package has to hold, for every artist alike: one head in three sizes with the artist's own
 * expressions, separate eyes, teeth and tongue, their hair and beard, and the paper that allows its use.
 * The studio's version of this, in words: docs/performers/README.md. The checks: check.ts.
 */

/** the 52 expressions face capture and MetaHuman use (Left is the artist's own left) */
const SIDED = ['eyeBlink', 'eyeLookDown', 'eyeLookIn', 'eyeLookOut', 'eyeLookUp', 'eyeSquint', 'eyeWide', 'mouthSmile', 'mouthFrown', 'mouthDimple', 'mouthStretch', 'mouthPress', 'mouthLowerDown', 'mouthUpperUp', 'browDown', 'browOuterUp', 'cheekSquint', 'noseSneer'] as const;
const WHOLE = ['jawForward', 'jawLeft', 'jawRight', 'jawOpen', 'mouthClose', 'mouthFunnel', 'mouthPucker', 'mouthLeft', 'mouthRight', 'mouthRollLower', 'mouthRollUpper', 'mouthShrugLower', 'mouthShrugUpper', 'browInnerUp', 'cheekPuff', 'tongueOut'] as const;
export type Expression = `${(typeof SIDED)[number]}${'Left' | 'Right'}` | (typeof WHOLE)[number];
export const EXPRESSIONS: readonly Expression[] = [...SIDED.flatMap((n) => [`${n}Left`, `${n}Right`] as Expression[]), ...WHOLE];
/** these turn the eyeball, which is a mesh of its own here: only the lids have to follow */
export const LOOKS = /^eyeLook/;

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const KNOWN = new Map(EXPRESSIONS.map((e) => [plain(e), e]));
const LONGEST = [...KNOWN.keys()].sort((a, b) => b.length - a.length);
/** the usual spellings of a name (`eyeBlink_L`, `head.eyeBlinkLeft`), and halves of a whole one (`browInnerUp_L`) */
export function expressionOf(raw: string): Expression | null {
  const s = plain(raw.split(/[.:|]/).pop() ?? raw);
  for (const t of [s, s.replace(/l$/, 'left').replace(/r$/, 'right')]) {
    const hit = KNOWN.get(t) ?? KNOWN.get(LONGEST.find((k) => t.endsWith(k)) ?? '');
    if (hit) return hit;
  }
  return KNOWN.get(s.replace(/(left|right|l|r)$/, '')) ?? null;
}

/** what a mesh is, by how its name begins */
export const ROLES = ['skin', 'eye_L', 'eye_R', 'teeth_upper', 'teeth_lower', 'tongue', 'brows', 'lashes', 'hair', 'beard', 'accessory'] as const;
export type Role = (typeof ROLES)[number];
export const NEEDED: readonly Role[] = ['skin', 'eye_L', 'eye_R', 'teeth_upper', 'teeth_lower', 'tongue'];
export function roleOf(name: string): Role | null {
  const s = plain(name);
  return ROLES.find((r) => s.startsWith(plain(r))) ?? null;
}

export const PROFILES = ['full', 'mobile', 'far'] as const;
export type Profile = (typeof PROFILES)[number];
/** the most each size may cost: triangles of the skin and of everything together, the skin's picture (pixels), the packed file (bytes), and how far the face may be from the full one (metres, 95 of 100 points) */
export const LIMITS: Record<Profile, { skin: number; all: number; texture: number; bytes: number; drift: number }> = {
  full: { skin: 30_000, all: 90_000, texture: 4096, bytes: 8_000_000, drift: 0 },
  mobile: { skin: 12_000, all: 35_000, texture: 2048, bytes: 3_000_000, drift: 0.0008 },
  far: { skin: 4_000, all: 9_000, texture: 1024, bytes: 1_000_000, drift: 0.002 },
};

/** the bones of ours a head may hang from */
export const JOINTS = ['Head', 'Neck', 'Spine2', 'LeftShoulder', 'RightShoulder'];

export interface PerformerManifest {
  /** who on stage wears it: the member's id in bands.ts, or the DJ's in spotify.ts */
  id: string;
  artist: string;
  files: Record<Profile, string>;
  /** 'artist': captured or sculpted from the artist. Anything else is refused: a shared set makes every face move the same */
  expressions: 'artist' | 'template';
  /** parts of the stand-in's outfit that stay on (material names: Chain, Phones …); its face, hair, beard and hat always go */
  keep?: string[];
  rights: {
    holder: 'artist' | 'estate';
    grantedBy: string;
    /** where the signed paper is kept: a reference, never the paper itself */
    licence: string;
    /** sites it covers */
    covers: string[];
    /** the holder knows every visitor's browser downloads the model */
    browserDelivery: boolean;
    /** last day, or null for no end */
    until: string | null;
    madeBy: string;
  };
  approval: {
    /** the artist's side says it is them */
    likeness?: { by: string; on: string };
    /** Neverdawn's owner says it may go live */
    live?: { by: string; on: string };
  };
}

/** what the site knows of a head that may be shown (written by scripts/performers/pack.ts) */
export interface RosterEntry {
  artist: string;
  files: Record<Profile, string>;
  until: string | null;
  keep: string[];
  /** the middle of the lips, from the Head joint (metres) */
  mouth: [number, number, number];
}
export const SITE = 'neverdawn.live';
