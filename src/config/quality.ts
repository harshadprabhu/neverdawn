export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  level: QualityLevel;
  pixelRatioCap: number;
  crowdCount: number;
  /** share of the crowd drawn with the detailed body mesh (the rest uses the light one) */
  crowdDetailRadius: number;
  /** realistic 3D dancers near you (the closest ones in full detail), and sprite dancers filling the field to the horizon */
  nearCrowd: number;
  closeCrowd: number;
  farCrowd: number;
  bloom: boolean;
  bloomResolution: number;
  beams: number;
  lasers: number;
  haze: number;
  stars: number;
  flags: number;
  towerLasers: number;
  /** Live camera feed on the side screens: render it every N frames (0 = off). */
  imag: number;
  beamFans: number;
  laserSheets: number;
  phones: number;
  /** how many different crowd people to load (10 to 48; a third are restyled copies) */
  crowdModels: number;
  msaa: number;
  /** the performers cast shadows on the stage */
  shadows: boolean;
  /** redraw those shadows every N frames */
  shadowEvery: number;
  /** size of the stage floor's reflection against the screen, 0 for none */
  mirror: number;
  /** the performers and the lamps are in it too (else the arches and the screen alone, on every other frame) */
  mirrorAll: boolean;
  /** share of the speaker boxes' triangles that is drawn */
  boxes: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', pixelRatioCap: 1, crowdCount: 320, crowdDetailRadius: 10, nearCrowd: 140, closeCrowd: 24, farCrowd: 3500, bloom: false, bloomResolution: 0.5, beams: 10, lasers: 8, haze: 120, stars: 500, flags: 30, towerLasers: 0, imag: 0, beamFans: 10, laserSheets: 2, phones: 400, crowdModels: 10, msaa: 0, shadows: false, shadowEvery: 1, mirror: 0, mirrorAll: true, boxes: 0.12 },
  medium: { level: 'medium', pixelRatioCap: 1.5, crowdCount: 700, crowdDetailRadius: 16, nearCrowd: 480, closeCrowd: 60, farCrowd: 9000, bloom: true, bloomResolution: 0.5, beams: 14, lasers: 14, haze: 260, stars: 900, flags: 90, towerLasers: 8, imag: 3, beamFans: 18, laserSheets: 4, phones: 1000, crowdModels: 16, msaa: 0, shadows: true, shadowEvery: 1, mirror: 0.4, mirrorAll: true, boxes: 0.3 },
  high: { level: 'high', pixelRatioCap: 2, crowdCount: 1400, crowdDetailRadius: 24, nearCrowd: 1300, closeCrowd: 160, farCrowd: 18000, bloom: true, bloomResolution: 0.6, beams: 18, lasers: 20, haze: 420, stars: 1400, flags: 150, towerLasers: 12, imag: 2, beamFans: 24, laserSheets: 6, phones: 1800, crowdModels: 36, msaa: 4, shadows: true, shadowEvery: 1, mirror: 0.5, mirrorAll: true, boxes: 0.5 },
  ultra: { level: 'ultra', pixelRatioCap: 2, crowdCount: 2600, crowdDetailRadius: 34, nearCrowd: 2400, closeCrowd: 320, farCrowd: 32000, bloom: true, bloomResolution: 0.75, beams: 24, lasers: 26, haze: 650, stars: 2000, flags: 220, towerLasers: 16, imag: 2, beamFans: 30, laserSheets: 8, phones: 3000, crowdModels: 48, msaa: 4, shadows: true, shadowEvery: 1, mirror: 0.6, mirrorAll: true, boxes: 1 },
};

/**
 * What a level means on this device. A phone's picture is a hand wide, and its chip has a tenth of a computer's strength:
 * the floor mirrors only the arches and the screen (not the whole band a second time), and what's small on it is drawn simpler.
 */
export function settingsFor(level: QualityLevel, phone = matchMedia('(pointer: coarse)').matches): QualitySettings {
  const q = QUALITY[level];
  if (!phone) return q;
  return { ...q, mirror: q.mirror && 0.25, mirrorAll: false, msaa: 0, shadowEvery: 2, boxes: Math.min(q.boxes, 0.12), imag: q.imag && Math.max(q.imag, 4), nearCrowd: Math.round(q.nearCrowd * 0.7), closeCrowd: Math.round(q.closeCrowd * 0.6), crowdModels: Math.min(q.crowdModels, 12), pixelRatioCap: Math.min(q.pixelRatioCap, 1.5) };
}

export const QUALITY_ORDER: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

/** A sensible first guess; the engine then steps down automatically if frames are slow. */
export function detectQuality(): QualityLevel {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory || 4;
  const tv = /SMART-TV|SmartTV|Tizen|Web0S|webOS|BRAVIA|AFT|CrKey/i.test(navigator.userAgent);
  if (tv) return 'low';
  if (touch && small) return cores >= 8 && mem >= 6 ? 'medium' : 'low';
  if (touch) return 'medium';
  if (cores >= 8 && mem >= 8) return 'high';
  return 'medium';
}
