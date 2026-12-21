/**
 * Listening presets. Every value here is applied to real Web Audio nodes in AudioEngine
 * (shelving/peaking EQ, compression, stereo width and an ambience send).
 * These are our own tunings; they are not Dolby, HARMAN or Bose processing.
 */
export type PresetId = 'original' | 'festival' | 'club' | 'deepbass' | 'clear' | 'cinematic';

export interface Preset {
  id: PresetId;
  label: string;
  blurb: string;
  lowShelfHz: number;
  lowDb: number;
  midHz: number;
  midDb: number;
  presenceHz: number;
  presenceDb: number;
  highShelfHz: number;
  highDb: number;
  /** compressor: ratio 1 = off */
  compThreshold: number;
  compRatio: number;
  /** 1 = unchanged stereo image */
  width: number;
  /** ambience (room reverb) send */
  ambience: number;
  /** output trim so presets don't just win by being louder */
  trimDb: number;
}

export const PRESETS: Preset[] = [
  {
    id: 'festival', label: 'Festival', blurb: 'Big bass, wide and energetic',
    lowShelfHz: 90, lowDb: 5, midHz: 450, midDb: -1.5, presenceHz: 3200, presenceDb: 1.5, highShelfHz: 9000, highDb: 3,
    compThreshold: -18, compRatio: 2.5, width: 1.3, ambience: 0.12, trimDb: -3,
  },
  {
    id: 'club', label: 'Club', blurb: 'Punchy and balanced',
    lowShelfHz: 70, lowDb: 3, midHz: 380, midDb: -2.5, presenceHz: 2500, presenceDb: 1, highShelfHz: 10000, highDb: 1.5,
    compThreshold: -20, compRatio: 3.5, width: 1.05, ambience: 0.05, trimDb: -2,
  },
  {
    id: 'deepbass', label: 'Deep Bass', blurb: 'Extra low end',
    lowShelfHz: 75, lowDb: 8, midHz: 300, midDb: -2, presenceHz: 3000, presenceDb: 0, highShelfHz: 9000, highDb: 0,
    compThreshold: -16, compRatio: 2, width: 1, ambience: 0, trimDb: -5,
  },
  {
    id: 'clear', label: 'Crystal Clear', blurb: 'Lighter lows, crisp detail',
    lowShelfHz: 110, lowDb: -2, midHz: 500, midDb: -1, presenceHz: 3500, presenceDb: 3, highShelfHz: 11000, highDb: 4,
    compThreshold: -24, compRatio: 1.6, width: 1.1, ambience: 0, trimDb: -2,
  },
  {
    id: 'cinematic', label: 'Cinematic', blurb: 'Wide with room ambience',
    lowShelfHz: 80, lowDb: 3, midHz: 600, midDb: -1, presenceHz: 3000, presenceDb: 0.5, highShelfHz: 8500, highDb: 2,
    compThreshold: -22, compRatio: 2, width: 1.55, ambience: 0.32, trimDb: -3,
  },
  {
    id: 'original', label: 'Original', blurb: 'No processing',
    lowShelfHz: 90, lowDb: 0, midHz: 500, midDb: 0, presenceHz: 3000, presenceDb: 0, highShelfHz: 9000, highDb: 0,
    compThreshold: 0, compRatio: 1, width: 1, ambience: 0, trimDb: 0,
  },
];

export const presetById = (id: PresetId) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
