import type { Vec2 } from '../geometry/vec';
import {
  areaToSqMetres,
  formatEditable,
  fromMetres,
  parseNumberInput,
  sqMetresToArea,
  toMetres,
  type LengthUnit,
} from '../units/units';
import { quadrilateralFromSidesAndArea } from './import/quad-from-area';
import { geometryFromCoordinates, type PlotGeometry } from './traverse';

export type SimpleShape = 'rectangle' | 'quad' | 'draw';
export type ShapeEstimate = 'none' | 'quad' | 'sketch';

export interface DrawDraft {
  /** Corners in grid steps (x east, y north), snapped to whole steps. */
  corners: Vec2[];
  /** Typed length for each side, in display units. Empty until the owner types it. */
  sides: string[];
}

export interface SimpleDraft {
  shape: SimpleShape;
  rectWidth: string;
  rectDepth: string;
  quadSides: [string, string, string, string];
  quadArea: string;
  draw: DrawDraft;
}

export interface SimpleShapeOption {
  id: SimpleShape;
  name: string;
  hint: string;
  example: string;
}

export const SIMPLE_SHAPE_OPTIONS: readonly SimpleShapeOption[] = [
  {
    id: 'rectangle',
    name: 'Rectangle',
    hint: 'You know the length and width of a rectangular plot.',
    example: '50 × 30',
  },
  {
    id: 'quad',
    name: 'Four sides + area',
    hint: 'The plan lists four side lengths and the area, with no bearings.',
    example: 'Sides + area',
  },
  {
    id: 'draw',
    name: 'Draw on a grid',
    hint: 'Sketch the corners on a grid, then type the real length of each side.',
    example: 'Any outline',
  },
];

/** Grid corners live on 0…GRID_MAX_STEPS along each axis, one step per click. */
export const DRAW_GRID_MAX_STEPS = 10;
export const MIN_DRAW_CORNERS = 3;
export const MAX_DRAW_CORNERS = 8;

const SKETCH_SOLVE_ROUNDS = 320;
const SKETCH_LENGTH_TOLERANCE_RATIO = 0.01;
const SKETCH_LENGTH_TOLERANCE_MIN_M = 0.05;
const SKETCH_MIN_PERIMETER = 1e-6;

const SHAPE_ESTIMATE_NOTES: Record<ShapeEstimate, string | null> = {
  none: null,
  quad: 'Estimated shape — not a surveyed boundary. Four sides and an area do not fix the exact corners. Check this outline against your plan before building or setting out.',
  sketch: 'Estimated angles — not a surveyed boundary. The outline follows your grid sketch and the side lengths you type. Check it against your plan before building or setting out.',
};

export function createSimpleDraft(): SimpleDraft {
  return {
    shape: 'rectangle',
    rectWidth: '',
    rectDepth: '',
    quadSides: ['', '', '', ''],
    quadArea: '',
    draw: { corners: [], sides: [] },
  };
}

export function isSimpleDraftPristine(simple: SimpleDraft): boolean {
  const rectBlank = simple.rectWidth.trim() === '' && simple.rectDepth.trim() === '';
  const quadBlank =
    simple.quadArea.trim() === '' && simple.quadSides.every((side) => side.trim() === '');
  const drawBlank = simple.draw.corners.length === 0 && simple.draw.sides.every((side) => side.trim() === '');
  return rectBlank && quadBlank && drawBlank;
}

function convertLengthText(text: string, from: LengthUnit, to: LengthUnit): string {
  const value = parseNumberInput(text);
  if (value === null) return text;
  return formatEditable(fromMetres(toMetres(value, from), to));
}

function convertAreaText(text: string, from: LengthUnit, to: LengthUnit): string {
  const value = parseNumberInput(text);
  if (value === null) return text;
  return formatEditable(sqMetresToArea(areaToSqMetres(value, from), to));
}

export function changeSimpleDraftUnit(simple: SimpleDraft, from: LengthUnit, to: LengthUnit): SimpleDraft {
  if (from === to) return simple;
  return {
    ...simple,
    rectWidth: convertLengthText(simple.rectWidth, from, to),
    rectDepth: convertLengthText(simple.rectDepth, from, to),
    quadSides: simple.quadSides.map((side) => convertLengthText(side, from, to)) as [
      string,
      string,
      string,
      string,
    ],
    quadArea: convertAreaText(simple.quadArea, from, to),
    draw: {
      corners: simple.draw.corners,
      sides: simple.draw.sides.map((side) => convertLengthText(side, from, to)),
    },
  };
}

export function shapeEstimateFor(simple: SimpleDraft): ShapeEstimate {
  if (simple.shape === 'quad') return 'quad';
  if (simple.shape === 'draw') return 'sketch';
  return 'none';
}

export function shapeEstimateNote(shape: ShapeEstimate): string | null {
  return SHAPE_ESTIMATE_NOTES[shape];
}

export function simpleShapeEstimateNote(simple: SimpleDraft): string | null {
  return shapeEstimateNote(shapeEstimateFor(simple));
}

function positiveNumber(text: string): { empty: boolean; value: number | null } {
  if (text.trim() === '') return { empty: true, value: null };
  const value = parseNumberInput(text);
  return { empty: false, value: value !== null && value > 0 ? value : null };
}

export interface SimpleIssue {
  fieldKey?: string;
  message: string;
}

export interface SimpleEvaluation {
  geometry: PlotGeometry | null;
  issues: SimpleIssue[];
  fieldIssues: Record<string, string>;
  shapeEstimate: ShapeEstimate;
  methodLabel: string;
  /** For four sides + area, the area input doubles as the stated area. */
  requiredAreaM2: number | null;
}

function methodLabelFor(simple: SimpleDraft): string {
  if (simple.shape === 'rectangle') return 'Rectangle sides';
  if (simple.shape === 'quad') return 'Four sides + area (estimated)';
  return 'Grid sketch (estimated)';
}

/**
 * Rebuild a closed polygon near the sketched corner order whose side lengths match
 * the owner's typed lengths. Each edge length is enforced by moving its two endpoints
 * toward or away from each other; the sketch supplies the starting angles.
 */
export function polygonFromSketchAndLengths(
  sketch: Vec2[],
  targetLengthsM: number[],
): { ok: true; points: Vec2[] } | { ok: false; error: string } {
  const count = sketch.length;
  if (count < MIN_DRAW_CORNERS) {
    return { ok: false, error: 'Add at least 3 corners on the grid.' };
  }
  if (targetLengthsM.length !== count) {
    return { ok: false, error: 'Type a length for each side of the sketch.' };
  }
  if (!targetLengthsM.every((length) => Number.isFinite(length) && length > 0)) {
    return { ok: false, error: 'Side lengths must be positive numbers.' };
  }
  const longest = Math.max(...targetLengthsM);
  const total = targetLengthsM.reduce((sum, length) => sum + length, 0);
  if (longest >= total - longest - 1e-9) {
    return {
      ok: false,
      error: 'One side is as long as all the others together, so these lengths cannot close into a shape.',
    };
  }

  const points = sketch.map((point) => ({ x: point.x, y: point.y }));
  let sketchPerimeter = 0;
  for (let index = 0; index < count; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % count];
    sketchPerimeter += Math.hypot(end.x - start.x, end.y - start.y);
  }
  if (sketchPerimeter < SKETCH_MIN_PERIMETER) {
    return { ok: false, error: 'Sketch a larger outline on the grid.' };
  }
  const scale = total / sketchPerimeter;
  for (const point of points) {
    point.x *= scale;
    point.y *= scale;
  }

  for (let round = 0; round < SKETCH_SOLVE_ROUNDS; round += 1) {
    for (let index = 0; index < count; index += 1) {
      const start = points[index];
      const end = points[(index + 1) % count];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = Math.hypot(dx, dy);
      if (length < 1e-12) continue;
      const correction = (length - targetLengthsM[index]) / length / 2;
      start.x += dx * correction;
      start.y += dy * correction;
      end.x -= dx * correction;
      end.y -= dy * correction;
    }
  }

  const tolerance = Math.max(
    SKETCH_LENGTH_TOLERANCE_MIN_M,
    SKETCH_LENGTH_TOLERANCE_RATIO * Math.max(...targetLengthsM),
  );
  for (let index = 0; index < count; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % count];
    const actual = Math.hypot(end.x - start.x, end.y - start.y);
    if (Math.abs(actual - targetLengthsM[index]) > tolerance) {
      return {
        ok: false,
        error: 'These side lengths do not fit the sketched outline. Check the lengths or sketch the corners again.',
      };
    }
  }
  return { ok: true, points };
}

function evaluateRectangle(simple: SimpleDraft, unit: LengthUnit): SimpleEvaluation {
  const fieldIssues: Record<string, string> = {};
  const issues: SimpleIssue[] = [];
  const width = positiveNumber(simple.rectWidth);
  const depth = positiveNumber(simple.rectDepth);
  const base: Omit<SimpleEvaluation, 'geometry' | 'issues' | 'fieldIssues'> = {
    shapeEstimate: 'none',
    methodLabel: methodLabelFor(simple),
    requiredAreaM2: null,
  };
  if (width.empty && depth.empty) {
    return { ...base, geometry: null, issues, fieldIssues };
  }
  if (!width.empty && width.value === null) {
    fieldIssues.rectWidth = 'Enter a length greater than 0';
    issues.push({ fieldKey: 'rectWidth', message: 'Enter a length greater than 0' });
  }
  if (!depth.empty && depth.value === null) {
    fieldIssues.rectDepth = 'Enter a width greater than 0';
    issues.push({ fieldKey: 'rectDepth', message: 'Enter a width greater than 0' });
  }
  if (width.empty || depth.empty) {
    issues.push({ fieldKey: 'rect', message: 'Enter both the length and the width of the rectangle.' });
  }
  if (width.value === null || depth.value === null) {
    return { ...base, geometry: null, issues, fieldIssues };
  }
  const widthM = toMetres(width.value, unit);
  const depthM = toMetres(depth.value, unit);
  const geometry = geometryFromCoordinates([
    { x: 0, y: 0 },
    { x: widthM, y: 0 },
    { x: widthM, y: depthM },
    { x: 0, y: depthM },
  ]);
  return { ...base, geometry, issues, fieldIssues };
}

function evaluateQuad(simple: SimpleDraft, unit: LengthUnit): SimpleEvaluation {
  const fieldIssues: Record<string, string> = {};
  const issues: SimpleIssue[] = [];
  const base: Omit<SimpleEvaluation, 'geometry' | 'issues' | 'fieldIssues'> = {
    shapeEstimate: 'quad',
    methodLabel: methodLabelFor(simple),
    requiredAreaM2: null,
  };
  const anyTouched =
    simple.quadArea.trim() !== '' || simple.quadSides.some((side) => side.trim() !== '');
  if (!anyTouched) {
    return { ...base, geometry: null, issues, fieldIssues };
  }
  const sides: number[] = [];
  let allSidesValid = true;
  simple.quadSides.forEach((text, index) => {
    const parsed = positiveNumber(text);
    if (parsed.empty) {
      allSidesValid = false;
      return;
    }
    if (parsed.value === null) {
      const key = `quad-side-${index}`;
      const message = 'Enter a side length greater than 0';
      fieldIssues[key] = message;
      issues.push({ fieldKey: key, message });
      allSidesValid = false;
      return;
    }
    sides.push(toMetres(parsed.value, unit));
  });
  const parsedArea = positiveNumber(simple.quadArea);
  let areaM2: number | null = null;
  if (parsedArea.empty) {
    // Handled by the general missing-values message below.
  } else if (parsedArea.value === null) {
    const message = 'Enter an area greater than 0';
    fieldIssues.quadArea = message;
    issues.push({ fieldKey: 'quadArea', message });
  } else {
    areaM2 = areaToSqMetres(parsedArea.value, unit);
  }

  if (!allSidesValid || sides.length !== 4 || areaM2 === null) {
    if (issues.length === 0) {
      issues.push({
        fieldKey: 'quad',
        message: 'Enter all four side lengths and the area written on your plan.',
      });
    }
    return { ...base, geometry: null, issues, fieldIssues };
  }

  const quad = quadrilateralFromSidesAndArea(sides as [number, number, number, number], areaM2);
  if (!quad.ok) {
    issues.push({ fieldKey: 'quad', message: quad.error });
    return { ...base, geometry: null, issues, fieldIssues };
  }
  const geometry = geometryFromCoordinates(quad.points);
  return {
    ...base,
    geometry,
    issues,
    fieldIssues,
    requiredAreaM2: areaM2,
  };
}

function evaluateDraw(simple: SimpleDraft, unit: LengthUnit): SimpleEvaluation {
  const fieldIssues: Record<string, string> = {};
  const issues: SimpleIssue[] = [];
  const corners = simple.draw.corners;
  const base: Omit<SimpleEvaluation, 'geometry' | 'issues' | 'fieldIssues'> = {
    shapeEstimate: 'sketch',
    methodLabel: methodLabelFor(simple),
    requiredAreaM2: null,
  };
  if (corners.length < MIN_DRAW_CORNERS) {
    if (corners.length > 0) {
      issues.push({ fieldKey: 'draw', message: 'Add at least 3 corners on the grid.' });
    }
    return { ...base, geometry: null, issues, fieldIssues };
  }

  const lengthsM: number[] = [];
  let allSidesValid = true;
  for (let index = 0; index < corners.length; index += 1) {
    const text = simple.draw.sides[index] ?? '';
    const parsed = positiveNumber(text);
    if (parsed.empty) {
      allSidesValid = false;
      continue;
    }
    if (parsed.value === null) {
      const key = `draw-side-${index}`;
      const message = 'Enter a side length greater than 0';
      fieldIssues[key] = message;
      issues.push({ fieldKey: key, message });
      allSidesValid = false;
      continue;
    }
    lengthsM.push(toMetres(parsed.value, unit));
  }
  if (!allSidesValid || lengthsM.length !== corners.length) {
    if (issues.length === 0) {
      issues.push({
        fieldKey: 'draw',
        message: `Type the length of each side (${corners.length} sides) to draw the plot to scale.`,
      });
    }
    return { ...base, geometry: null, issues, fieldIssues };
  }

  const solved = polygonFromSketchAndLengths(corners, lengthsM);
  if (!solved.ok) {
    issues.push({ fieldKey: 'draw', message: solved.error });
    return { ...base, geometry: null, issues, fieldIssues };
  }
  const geometry = geometryFromCoordinates(solved.points);
  return { ...base, geometry, issues, fieldIssues };
}

export function evaluateSimpleDraft(simple: SimpleDraft, unit: LengthUnit): SimpleEvaluation {
  if (simple.shape === 'rectangle') return evaluateRectangle(simple, unit);
  if (simple.shape === 'quad') return evaluateQuad(simple, unit);
  return evaluateDraw(simple, unit);
}

/** Keep already-typed consecutive side lengths when adding a sketched corner. */
export function addDrawCorner(draw: DrawDraft, corner: Vec2): DrawDraft {
  const corners = draw.corners;
  if (corners.length >= MAX_DRAW_CORNERS) return draw;
  if (corners.some((existing) => existing.x === corner.x && existing.y === corner.y)) return draw;
  const oldCount = corners.length;
  const newCount = oldCount + 1;
  let sides: string[];
  if (oldCount < 3) {
    sides = Array.from({ length: newCount >= MIN_DRAW_CORNERS ? newCount : 0 }, () => '');
  } else {
    // The old closing edge is replaced by two new edges ending at the new corner.
    sides = [...draw.sides.slice(0, oldCount - 1), '', ''];
  }
  return { corners: [...corners, { x: corner.x, y: corner.y }], sides };
}

export function removeLastDrawCorner(draw: DrawDraft): DrawDraft {
  if (draw.corners.length === 0) return draw;
  const corners = draw.corners.slice(0, -1);
  if (corners.length < MIN_DRAW_CORNERS) {
    return { corners, sides: [] };
  }
  return {
    corners,
    sides: [...draw.sides.slice(0, corners.length - 1), ''],
  };
}

export function clearDrawDraft(draw: DrawDraft): DrawDraft {
  if (draw.corners.length === 0 && draw.sides.length === 0) return draw;
  return { corners: [], sides: [] };
}

export function setDrawSideLength(draw: DrawDraft, index: number, value: string): DrawDraft {
  if (index < 0 || index >= draw.corners.length) return draw;
  const sides = Array.from({ length: draw.corners.length }, (_, sideIndex) =>
    sideIndex === index ? value : draw.sides[sideIndex] ?? '',
  );
  return { ...draw, sides };
}

export function setQuadSideLength(simple: SimpleDraft, index: number, value: string): SimpleDraft {
  const quadSides = simple.quadSides.map((side, sideIndex) => (sideIndex === index ? value : side)) as [
    string,
    string,
    string,
    string,
  ];
  return { ...simple, quadSides };
}
