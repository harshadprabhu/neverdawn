/**
 * Performer configurations. Every performer is an ORIGINAL fictional artist: no real DJ's
 * name, likeness, outfit or trademark stage design is used. Real artists can only be added
 * later with their written authorisation and licensed assets.
 *
 * Phase 1 ships one fully built performer. The shape of this config is what later
 * performers will fill in (model, wardrobe, gesture library, lighting, visuals, crowd energy).
 */
export type GestureStyle = 'technical' | 'showman' | 'minimal';

export interface PerformerConfig {
  id: string;
  name: string;
  genre: string;
  tagline: string;
  description: string;
  palette: { primary: string; secondary: string; accent: string; beam: string[] };
  wardrobe: {
    skin: string;
    hair: string;
    hairStyle: 'undercut' | 'buzz' | 'long';
    jacket: string;
    jacketTrim: string;
    pants: string;
    shoes: string;
    visor: string;
  };
  gestures: {
    style: GestureStyle;
    /** 0..1 how often the performer leaves the decks to hype the crowd */
    hype: number;
    /** 0..1 how much they scratch / work the jog wheels */
    scratch: number;
    headNod: number;
  };
  crowdProfile: { baseEnergy: number; jumpiness: number };
  ledText: string;
  bpm: number;
}

export const PERFORMERS: PerformerConfig[] = [
  {
    id: 'nova-vex',
    name: 'NEVERDAWN',
    genre: 'Melodic techno',
    tagline: 'Rolling basslines, bright arps, big drops',
    description:
      'An original fictional headliner created for this festival. Tight technical mixing on the decks, then both hands in the air when the drop lands.',
    palette: {
      primary: '#7b2cff',
      secondary: '#1f6bff',
      accent: '#ff2fb3',
      beam: ['#4f7dff', '#9a4dff', '#ff3fbf', '#38e8ff', '#ffffff'],
    },
    wardrobe: {
      skin: '#6e4330',
      hair: '#17110d',
      hairStyle: 'long',
      jacket: '#f1f0f5',
      jacketTrim: '#d4a93a',
      pants: '#e9e8ee',
      shoes: '#e9e9f2',
      visor: '#3ff2ff',
    },
    gestures: { style: 'technical', hype: 0.55, scratch: 0.5, headNod: 0.8 },
    crowdProfile: { baseEnergy: 0.55, jumpiness: 0.8 },
    ledText: 'NEVERDAWN',
    bpm: 126,
  },
];
