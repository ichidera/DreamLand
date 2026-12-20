import { describe, expect, it } from 'vitest';
import { polygonArea, polygonPerimeter } from '../../geometry/polygon';
import { distance } from '../../geometry/vec';
import { quadrilateralFromSidesAndArea } from './quad-from-area';
import type { SurveyReading } from './reading';
import { readingToDraft } from './reading-to-draft';

const reading = (patch: Partial<SurveyReading> = {}): SurveyReading => ({
  surveyTitle: 'Plan shewing property',
  units: 'm',
  statedArea: 1538.323,
  sides: [
    { label: 'AB', distance: 50.65, bearing: '42°49\'' },
    { label: 'BC', distance: 30.1, bearing: '131°03\'' },
  ],
  trees: [],
  boundaryBox: { minX: null, minY: null, maxX: null, maxY: null },
  notes: [],
  ...patch,
});

describe('readingToDraft', () => {
  it('maps units, stated area and sides into an editable draft', () => {
    const { draft } = readingToDraft(reading());
    expect(draft.unit).toBe('m');
    expect(draft.mode).toBe('edges');
    expect(draft.statedArea).toBe('1538.323');
    expect(draft.edges.map((e) => e.distance)).toEqual(['50.65', '30.1']);
  });

  it('leaves unreadable values blank and flags them instead of guessing', () => {
    const { draft, flags } = readingToDraft(
      reading({ sides: [{ label: 'AB', distance: null, bearing: '' }], notes: ['Scan is blurry on the lower edge.'] }),
    );
    expect(draft.edges[0]?.distance).toBe('');
    expect(flags.some((f) => f.includes('AB') && f.includes('distance'))).toBe(true);
    expect(flags.some((f) => f.includes('blurry'))).toBe(true);
    expect(flags.some((f) => f.includes('Fewer than three'))).toBe(true);
  });

  it('keeps a stated area blank when the plan prints none', () => {
    expect(readingToDraft(reading({ statedArea: null })).draft.statedArea).toBe('');
  });
});

describe('readingToDraft without bearings', () => {
  const lagos = reading({
    sides: [50.65, 30.1, 51.21, 30.32].map((distance, i) => ({ label: `Side ${i + 1}`, distance, bearing: '' })),
  });

  it('offers an estimated corner-point shape and says it is estimated', () => {
    const { draft, flags } = readingToDraft(lagos);
    expect(draft.mode).toBe('points');
    expect(draft.points).toHaveLength(4);
    expect(flags.some((f) => f.includes('ESTIMATED'))).toBe(true);
  });

  it('works in feet too', () => {
    const sides = [166.17, 98.75, 168.01, 99.47].map((distance, i) => ({ label: `Side ${i + 1}`, distance, bearing: '' }));
    const feet = reading({ units: 'ft', statedArea: 16558.4, sides });
    expect(readingToDraft(feet).draft.mode).toBe('points');
  });
});

describe('quadrilateralFromSidesAndArea', () => {
  it('rebuilds a four-sided plot from lengths and stated area (Lagos-style, no bearings)', () => {
    const result = quadrilateralFromSidesAndArea([50.65, 30.1, 51.21, 30.32], 1538.323);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(polygonArea(result.points)).toBeCloseTo(1538.323, 2);
    const p = result.points;
    expect(distance(p[0]!, p[1]!)).toBeCloseTo(50.65, 6);
    expect(distance(p[1]!, p[2]!)).toBeCloseTo(30.1, 6);
    expect(distance(p[2]!, p[3]!)).toBeCloseTo(51.21, 6);
    expect(distance(p[3]!, p[0]!)).toBeCloseTo(30.32, 6);
    expect(polygonPerimeter(p)).toBeCloseTo(162.28, 2);
  });

  it('refuses an area these sides cannot enclose', () => {
    const result = quadrilateralFromSidesAndArea([50.65, 30.1, 51.21, 30.32], 99999);
    expect(result.ok).toBe(false);
  });

  it('refuses sides that cannot close', () => {
    expect(quadrilateralFromSidesAndArea([1, 1, 1, 10], 1).ok).toBe(false);
  });
});
