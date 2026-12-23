import type { Pose } from "./expressions";

export const VISEMES = ["sil", "PP", "FF", "TH", "DD", "kk", "CH", "SS", "nn", "RR", "aa", "E", "ih", "oh", "ou"] as const;
export type Viseme = (typeof VISEMES)[number];
export type VisemeShapes = Partial<Record<Viseme, Pose>>;

const both = (name: string, v: number) => ({ [`${name}Left`]: v, [`${name}Right`]: v }) as Pose;
/** A plain starting point. An artist's package can bring their own mouth shapes (`visemes` in performer.json). */
export const DEFAULT_SHAPES: Record<Viseme, Pose> = {
  sil: {},
  PP: { mouthClose: 0.12, jawOpen: 0.08, mouthRollLower: 0.35, mouthRollUpper: 0.3, ...both("mouthPress", 0.45) },
  FF: { jawOpen: 0.1, mouthRollLower: 0.55, ...both("mouthUpperUp", 0.28) },
  TH: { jawOpen: 0.2, tongueOut: 0.35, ...both("mouthLowerDown", 0.2) },
  DD: { jawOpen: 0.18, ...both("mouthLowerDown", 0.3), ...both("mouthUpperUp", 0.12) },
  kk: { jawOpen: 0.24, ...both("mouthStretch", 0.12), ...both("mouthLowerDown", 0.15) },
  CH: { jawOpen: 0.14, mouthFunnel: 0.55, mouthPucker: 0.2 },
  SS: { jawOpen: 0.06, ...both("mouthStretch", 0.3), ...both("mouthLowerDown", 0.35), ...both("mouthUpperUp", 0.18) },
  nn: { jawOpen: 0.16, ...both("mouthLowerDown", 0.2) },
  RR: { jawOpen: 0.16, mouthFunnel: 0.35, mouthPucker: 0.3 },
  aa: { jawOpen: 0.62, ...both("mouthLowerDown", 0.35), ...both("mouthUpperUp", 0.2) },
  E: { jawOpen: 0.34, ...both("mouthStretch", 0.35), ...both("mouthSmile", 0.15), ...both("mouthLowerDown", 0.25) },
  ih: { jawOpen: 0.24, ...both("mouthStretch", 0.25), ...both("mouthSmile", 0.2), ...both("mouthLowerDown", 0.2) },
  oh: { jawOpen: 0.45, mouthFunnel: 0.5, mouthPucker: 0.25 },
  ou: { jawOpen: 0.2, mouthPucker: 0.7, mouthFunnel: 0.3 }
};
