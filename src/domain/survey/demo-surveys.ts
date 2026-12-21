import {
  createEdgeRow,
  createPointRow,
  type EdgeDraftRow,
  type EntryMode,
  type PointDraftRow,
  type SurveyDraft,
} from './draft';
import { createSimpleDraft, type SimpleDraft } from './simple-draft';
import type { LengthUnit } from '../units/units';

/**
 * Original, synthetic demo plots shipped with the app.
 * Real survey plans (which carry names, seals and addresses) never live in the repo.
 */
export interface DemoSurvey {
  id: string;
  title: string;
  description: string;
  build: () => SurveyDraft;
}

interface DemoSpec {
  id: string;
  title: string;
  description: string;
  plotName: string;
  unit: LengthUnit;
  mode: EntryMode;
  /** Values to prefill the simple shape form; omitted fields stay empty. */
  simple?: Partial<SimpleDraft>;
  edges?: Array<[bearing: string, distance: string]>;
  points?: Array<[easting: string, northing: string]>;
  statedArea?: string;
}

const DEMO_SPECS: DemoSpec[] = [
  {
    id: 'rect-m',
    title: 'Starter rectangle',
    description: '50 × 30 m · simple shape entry, try changing the sides',
    plotName: 'Starter rectangle',
    unit: 'm',
    mode: 'simple',
    simple: { shape: 'rectangle', rectWidth: '50', rectDepth: '30' },
    statedArea: '1500',
  },
  {
    id: 'five-sided-m',
    title: 'Five-sided plot',
    description: 'Irregular plot · whole-circle bearings, metres',
    plotName: 'Five-sided plot',
    unit: 'm',
    mode: 'edges',
    edges: [
      ['80°32\'16"', '36.50'],
      ['171°28\'09"', '40.45'],
      ['248°33\'08"', '30.08'],
      ['316°16\'23"', '31.83'],
      ['19°58\'59"', '23.41'],
    ],
    statedArea: '1779.04',
  },
  {
    id: 'us-lot-ft',
    title: 'US corner lot',
    description: 'Quadrant bearings · feet',
    plotName: 'Corner lot',
    unit: 'ft',
    mode: 'edges',
    edges: [
      ['N12°30\'00"E', '125.00'],
      ['S77°45\'00"E', '160.00'],
      ['S12°40\'00"W', '110.00'],
      ['N83°06\'54"W', '160.45'],
    ],
    statedArea: '18780',
  },
  {
    id: 'coords-m',
    title: 'Corner coordinates',
    description: '4 corners · eastings and northings, metres',
    plotName: 'Coordinates plot',
    unit: 'm',
    mode: 'points',
    points: [
      ['0', '0'],
      ['38', '4'],
      ['44', '30'],
      ['6', '36'],
    ],
    statedArea: '1184',
  },
];

function buildDraft(spec: DemoSpec): SurveyDraft {
  const edges: EdgeDraftRow[] = (spec.edges ?? [['', ''], ['', ''], ['', ''], ['', '']]).map(([bearing, distance]) =>
    createEdgeRow(bearing, distance),
  );
  const points: PointDraftRow[] = (spec.points ?? [['', ''], ['', ''], ['', ''], ['', '']]).map(([easting, northing]) =>
    createPointRow(easting, northing),
  );
  return {
    plotName: spec.plotName,
    unit: spec.unit,
    mode: spec.mode,
    simple: { ...createSimpleDraft(), ...spec.simple },
    edges,
    points,
    statedArea: spec.statedArea ?? '',
  };
}

export const DEMO_SURVEYS: DemoSurvey[] = DEMO_SPECS.map((spec) => ({
  id: spec.id,
  title: spec.title,
  description: spec.description,
  build: () => buildDraft(spec),
}));
