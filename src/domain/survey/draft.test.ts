import { describe, expect, it } from 'vitest';
import { SQ_METRES_PER_SQ_FOOT, sqMetresToArea } from '../units/units';
import { DEMO_SURVEYS } from './demo-surveys';
import {
  changeDraftUnit,
  createEdgeRow,
  createEmptyDraft,
  createPointRow,
  evaluateSurveyDraft,
  isPristineDraft,
} from './draft';

function demo(id: string) {
  const survey = DEMO_SURVEYS.find((entry) => entry.id === id);
  if (!survey) throw new Error(`Missing demo ${id}`);
  return survey.build();
}

describe('demo surveys', () => {
  it('the empty draft is pristine', () => {
    expect(isPristineDraft(createEmptyDraft())).toBe(true);
  });

  it('every shipped demo solves to a real plot', () => {
    for (const survey of DEMO_SURVEYS) {
      const evaluation = evaluateSurveyDraft(survey.build());
      expect(evaluation.geometry, survey.id).not.toBeNull();
      expect(evaluation.geometry!.areaM2).toBeGreaterThan(0);
      expect(isPristineDraft(survey.build())).toBe(false);
    }
  });

  it('starter rectangle: 50 × 30 m, simple entry, matches its stated area', () => {
    const evaluation = evaluateSurveyDraft(demo('rect-m'));
    expect(evaluation.geometry!.areaM2).toBeCloseTo(1500, 9);
    expect(evaluation.geometry!.perimeterM).toBeCloseTo(160, 9);
    expect(evaluation.geometry!.closure).toBeNull();
    expect(evaluation.areaDifferenceM2).toBeCloseTo(0, 9);
  });

  it('five-sided plot: whole-circle bearings close tightly and match stated area', () => {
    const evaluation = evaluateSurveyDraft(demo('five-sided-m'));
    const geometry = evaluation.geometry!;
    expect(geometry.areaM2).toBeCloseTo(1779.043, 2);
    expect(geometry.closure!.errorM).toBeLessThan(0.01);
    expect(geometry.closure!.ratio!).toBeGreaterThan(1000);
    expect(Math.abs(evaluation.areaDifferenceM2!)).toBeLessThan(0.01);
  });

  it('US corner lot: quadrant bearings in feet convert to square metres and back', () => {
    const evaluation = evaluateSurveyDraft(demo('us-lot-ft'));
    const geometry = evaluation.geometry!;
    expect(sqMetresToArea(geometry.areaM2, 'ft')).toBeCloseTo(18779.67, 1);
    expect(evaluation.statedAreaM2).toBeGreaterThan(0);
    expect(Math.abs(evaluation.areaDifferencePct!)).toBeLessThan(0.01);
    // 18,780 sq ft stated → converted to square metres.
    expect(evaluation.statedAreaM2!).toBeCloseTo(18780 * SQ_METRES_PER_SQ_FOOT, 6);
  });

  it('corner coordinates demo derives a 1,184 m² plot', () => {
    const evaluation = evaluateSurveyDraft(demo('coords-m'));
    expect(evaluation.geometry!.areaM2).toBeCloseTo(1184, 9);
    expect(evaluation.geometry!.closure).toBeNull();
    expect(evaluation.areaDifferenceM2).toBeCloseTo(0, 9);
  });
});

describe('evaluateSurveyDraft — validation', () => {
  it('reports row-level issues without producing geometry', () => {
    const draft = createEmptyDraft();
    draft.mode = 'edges';
    draft.edges[0] = createEdgeRow('not-a-bearing', '50');
    draft.edges[1] = createEdgeRow('90°00\'00"', '0');
    draft.edges[2] = createEdgeRow('180°00\'00"', '30');
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry).toBeNull();
    expect(evaluation.rowIssues[draft.edges[0].id].bearing).toBeTruthy();
    expect(evaluation.rowIssues[draft.edges[1].id].distance).toBeTruthy();
    expect(evaluation.issues.length).toBeGreaterThan(0);
  });

  it('accepts a plot once every row is valid', () => {
    const draft = createEmptyDraft();
    draft.mode = 'edges';
    draft.edges = [
      createEdgeRow('90 00 00', '10'),
      createEdgeRow('180 00 00', '10'),
      createEdgeRow('270 00 00', '10'),
      createEdgeRow('0 00 00', '10'),
    ];
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry!.areaM2).toBeCloseTo(100, 9);
  });

  it('requires three corners in coordinate mode and converts feet', () => {
    const draft = createEmptyDraft();
    draft.mode = 'points';
    draft.unit = 'ft';
    draft.points = [createPointRow('0', '0'), createPointRow('100', '0'), createPointRow('100', '50')];
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry).not.toBeNull();
    // Right triangle with 100 ft and 50 ft legs → 2,500 sq ft.
    expect(sqMetresToArea(evaluation.geometry!.areaM2, 'ft')).toBeCloseTo(2500, 6);

    draft.points = [createPointRow('0', '0'), createPointRow('100', '0')];
    expect(evaluateSurveyDraft(draft).geometry).toBeNull();
  });

  it('flags a mismatch between computed and stated area', () => {
    const draft = demo('rect-m');
    draft.statedArea = '2000';
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry!.areaM2).toBeCloseTo(1500, 9);
    expect(evaluation.areaDifferenceM2).toBeCloseTo(-500, 9);
    expect(evaluation.areaDifferencePct).toBeCloseTo(-25, 9);
  });

  it('rejects a non-numeric stated area without hiding the geometry', () => {
    const draft = demo('rect-m');
    draft.statedArea = 'lots';
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry).not.toBeNull();
    expect(evaluation.statedAreaM2).toBeNull();
    expect(evaluation.issues.some((issue) => issue.field === 'statedArea')).toBe(true);
  });
});

describe('changeDraftUnit', () => {
  it('keeps the physical plot the same when switching metres → feet → metres', () => {
    const original = demo('five-sided-m');
    const before = evaluateSurveyDraft(original);

    const imperial = changeDraftUnit(original, 'ft');
    expect(imperial.unit).toBe('ft');
    // 36.50 m ≈ 119.75 ft, stated 1,779.04 m² ≈ 19,149.9 sq ft.
    expect(imperial.edges[0].distance).toBe('119.75');
    expect(Number(imperial.statedArea)).toBeCloseTo(19149.9, 0);
    const after = evaluateSurveyDraft(imperial);
    expect(after.geometry!.areaM2).toBeCloseTo(before.geometry!.areaM2, 1);

    const back = changeDraftUnit(imperial, 'm');
    const roundTripped = evaluateSurveyDraft(back);
    expect(roundTripped.geometry!.areaM2).toBeCloseTo(before.geometry!.areaM2, 1);
    expect(Number(back.edges[0].distance)).toBeCloseTo(36.5, 2);
  });

  it('converts corner coordinates and leaves unreadable text untouched', () => {
    const draft = demo('coords-m');
    draft.points[0] = createPointRow('38', 'not-a-number');
    const imperial = changeDraftUnit(draft, 'ft');
    expect(Number(imperial.points[0].easting)).toBeCloseTo(124.67, 2);
    expect(imperial.points[0].northing).toBe('not-a-number');
  });

  it('returns the same draft when the unit does not change', () => {
    const draft = demo('rect-m');
    expect(changeDraftUnit(draft, 'm')).toBe(draft);
  });
});
