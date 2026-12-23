import { describe, expect, it } from 'vitest';
import {
  changeDraftUnit,
  createEmptyDraft,
  evaluateSurveyDraft,
  isPristineDraft,
  type SurveyDraft,
} from './draft';
import {
  addDrawCorner,
  polygonFromSketchAndLengths,
  setDrawSideLength,
  setQuadSideLength,
  shapeEstimateNote,
  simpleShapeEstimateNote,
} from './simple-draft';

function rectDraft(length: string, width: string): SurveyDraft {
  return {
    ...createEmptyDraft(),
    simple: { ...createEmptyDraft().simple, rectWidth: length, rectDepth: width },
  };
}

describe('simple shape entry', () => {
  it('defaults to an empty rectangle and stays pristine until typed', () => {
    const draft = createEmptyDraft();
    expect(draft.mode).toBe('simple');
    expect(draft.simple.shape).toBe('rectangle');
    expect(isPristineDraft(draft)).toBe(true);
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry).toBeNull();
    expect(evaluation.issues).toHaveLength(0);
    expect(evaluation.shapeEstimate).toBe('none');
    expect(evaluation.methodLabel).toBe('Rectangle sides');
  });

  it('draws a rectangle from two side lengths', () => {
    const evaluation = evaluateSurveyDraft(rectDraft('50', '30'));
    expect(evaluation.geometry?.areaM2).toBeCloseTo(1500, 9);
    expect(evaluation.geometry?.perimeterM).toBeCloseTo(160, 9);
    expect(evaluation.shapeEstimate).toBe('none');
    expect(evaluation.issues).toHaveLength(0);
  });

  it('reports missing or invalid rectangle sides inline', () => {
    const onlyLength = evaluateSurveyDraft(rectDraft('50', ''));
    expect(onlyLength.geometry).toBeNull();
    expect(onlyLength.issues.some((issue) => issue.message.includes('both the length and the width'))).toBe(true);

    const badWidth = evaluateSurveyDraft(rectDraft('50', 'zebra'));
    expect(badWidth.simpleIssues.rectDepth).toBeTruthy();
    expect(badWidth.geometry).toBeNull();
  });

  it('keeps the physical size when switching units', () => {
    const metres = rectDraft('50', '30');
    const feet = changeDraftUnit(metres, 'ft');
    const evaluation = evaluateSurveyDraft(feet);
    // Display values are rounded to two decimals in feet, so allow tiny rounding drift.
    expect(evaluation.geometry).not.toBeNull();
    expect(Math.abs(evaluation.geometry!.areaM2 - 1500)).toBeLessThan(1);
  });

  it('uses the sides + area estimator for a four-sided plot and labels it as estimated', () => {
    const base = createEmptyDraft();
    let draft: SurveyDraft = { ...base, simple: { ...base.simple, shape: 'quad' } };
    const sides = ['20', '20', '20', '20'];
    for (let index = 0; index < sides.length; index += 1) {
      draft = { ...draft, simple: setQuadSideLength(draft.simple, index, sides[index]) };
    }
    draft = { ...draft, simple: { ...draft.simple, quadArea: '400' } };
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry?.areaM2).toBeCloseTo(400, 4);
    expect(evaluation.geometry?.perimeterM).toBeCloseTo(80, 4);
    expect(evaluation.shapeEstimate).toBe('quad');
    expect(evaluation.methodLabel).toContain('estimated');
    expect(simpleShapeEstimateNote(draft.simple)).toContain('Estimated shape');
    expect(simpleShapeEstimateNote(draft.simple)).toContain('not a surveyed boundary');
    expect(evaluation.issues).toHaveLength(0);
  });

  it('asks for all four sides and the area when incomplete', () => {
    const base = createEmptyDraft();
    const draft: SurveyDraft = { ...base, simple: { ...base.simple, shape: 'quad', quadSides: ['20', '', '', ''], quadArea: '400' } };
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry).toBeNull();
    expect(evaluation.issues.some((issue) => issue.fieldKey === 'quad')).toBe(true);
    expect(shapeEstimateNote('quad')).not.toBeNull();
  });

  it('fits typed side lengths near a sketched corner order and labels angles as estimated', () => {
    const base = createEmptyDraft();
    let draw = { corners: [] as Array<{ x: number; y: number }>, sides: [] as string[] };
    for (const corner of [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 3 },
      { x: 0, y: 3 },
    ]) {
      draw = addDrawCorner(draw, corner);
    }
    for (const [index, side] of ['40', '30', '40', '30'].entries()) {
      draw = setDrawSideLength(draw, index, side);
    }
    const draft: SurveyDraft = { ...base, simple: { ...base.simple, shape: 'draw', draw } };
    const evaluation = evaluateSurveyDraft(draft);
    expect(evaluation.geometry).not.toBeNull();
    expect(evaluation.geometry?.areaM2).toBeCloseTo(1200, 1);
    const vertices = evaluation.geometry!.vertices;
    const lengths = vertices.map((point, index) => {
      const next = vertices[(index + 1) % vertices.length];
      return Math.hypot(next.x - point.x, next.y - point.y);
    });
    expect(lengths[0]).toBeCloseTo(40, 1);
    expect(lengths[1]).toBeCloseTo(30, 1);
    expect(lengths[2]).toBeCloseTo(40, 1);
    expect(lengths[3]).toBeCloseTo(30, 1);
    expect(evaluation.shapeEstimate).toBe('sketch');
    expect(simpleShapeEstimateNote(draft.simple)).toContain('Estimated angles');
    expect(simpleShapeEstimateNote(draft.simple)).toContain('not a surveyed boundary');
  });

  it('rejects side lengths that cannot close into a shape', () => {
    const result = polygonFromSketchAndLengths(
      [
        { x: 0, y: 0 },
        { x: 3, y: 0 },
        { x: 3, y: 3 },
      ],
      [100, 1, 1],
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('cannot close');
  });

  it('keeps already-typed side lengths when a corner is added', () => {
    let draw = { corners: [] as Array<{ x: number; y: number }>, sides: [] as string[] };
    draw = addDrawCorner(draw, { x: 0, y: 0 });
    draw = addDrawCorner(draw, { x: 4, y: 0 });
    draw = addDrawCorner(draw, { x: 4, y: 3 });
    draw = setDrawSideLength(draw, 0, '10');
    draw = setDrawSideLength(draw, 1, '20');
    draw = setDrawSideLength(draw, 2, '30');
    const withFourth = addDrawCorner(draw, { x: 0, y: 3 });
    expect(withFourth.corners).toHaveLength(4);
    expect(withFourth.sides).toEqual(['10', '20', '', '']);
  });
});
