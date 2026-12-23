export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  level: QualityLevel;
  pixelRatioCap: number;
  crowdCount: number;
  /** share of the crowd drawn with the detailed body mesh (the rest uses the light one) */
  crowdDetailRadius: number;
  /** realistic 3D dancers near you, and sprite dancers filling the field to the horizon */
  nearCrowd: number;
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
  /** size of the stage floor's reflection against the screen, 0 for none */
  mirror: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { level: 'low', pixelRatioCap: 1, crowdCount: 320, crowdDetailRadius: 10, nearCrowd: 220, farCrowd: 3500, bloom: false, bloomResolution: 0.5, beams: 10, lasers: 8, haze: 120, stars: 500, flags: 30, towerLasers: 0, imag: 0, beamFans: 10, laserSheets: 2, phones: 400, crowdModels: 10, msaa: 0, shadows: false, mirror: 0 },
  medium: { level: 'medium', pixelRatioCap: 1.5, crowdCount: 700, crowdDetailRadius: 16, nearCrowd: 600, farCrowd: 9000, bloom: true, bloomResolution: 0.5, beams: 14, lasers: 14, haze: 260, stars: 900, flags: 90, towerLasers: 8, imag: 3, beamFans: 18, laserSheets: 4, phones: 1000, crowdModels: 16, msaa: 0, shadows: true, mirror: 0.4 },
  high: { level: 'high', pixelRatioCap: 2, crowdCount: 1400, crowdDetailRadius: 24, nearCrowd: 1300, farCrowd: 18000, bloom: true, bloomResolution: 0.6, beams: 18, lasers: 20, haze: 420, stars: 1400, flags: 150, towerLasers: 12, imag: 2, beamFans: 24, laserSheets: 6, phones: 1800, crowdModels: 36, msaa: 4, shadows: true, mirror: 0.5 },
  ultra: { level: 'ultra', pixelRatioCap: 2, crowdCount: 2600, crowdDetailRadius: 34, nearCrowd: 2400, farCrowd: 32000, bloom: true, bloomResolution: 0.75, beams: 24, lasers: 26, haze: 650, stars: 2000, flags: 220, towerLasers: 16, imag: 2, beamFans: 30, laserSheets: 8, phones: 3000, crowdModels: 48, msaa: 4, shadows: true, mirror: 0.6 },
};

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
