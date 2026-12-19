import type { Vec2 } from '../geometry/vec';
import { polygonArea, polygonPerimeter } from '../geometry/polygon';
import { formatBearingWholeCircle, normalizeAzimuth, type ParsedBearing } from './bearing';

export interface TraverseEdgeInput {
  bearing: ParsedBearing;
  distanceM: number;
}

export interface PlotEdgeGeometry {
  /** Index of the vertex the side starts at. */
  from: number;
  /** Index of the vertex the side ends at (wraps to 0 for the closing side). */
  to: number;
  azimuthDeg: number;
  lengthM: number;
  /** Bearing notation as it should be shown on the plan. */
  bearingText: string;
}

export interface ClosureInfo {
  errorM: number;
  /** perimeter ÷ closure error (e.g. 29261 → 1:29,261). Null when the traverse closes exactly. */
  ratio: number | null;
}

export interface PlotGeometry {
  /** Closed polygon in metres, x = east, y = north. First corner is always at (0, 0). */
  vertices: Vec2[];
  /** One entry per side, in order, including the closing side. */
  edges: PlotEdgeGeometry[];
  areaM2: number;
  perimeterM: number;
  /** Present only for bearing + distance traverses; null for coordinate lists. */
  closure: ClosureInfo | null;
}

/** Below this, a traverse is treated as exactly closed (half a millimetre). */
export const ZERO_CLOSURE_M = 0.0005;

/** Whole-circle azimuth (clockwise from north) + distance → local east/north vector. */
export function vectorFromBearing(azimuthDeg: number, distanceM: number): Vec2 {
  const radians = (azimuthDeg * Math.PI) / 180;
  return { x: distanceM * Math.sin(radians), y: distanceM * Math.cos(radians) };
}

export function bearingFromVector(dx: number, dy: number): { azimuthDeg: number; lengthM: number } {
  return {
    azimuthDeg: normalizeAzimuth((Math.atan2(dx, dy) * 180) / Math.PI),
    lengthM: Math.hypot(dx, dy),
  };
}

function deriveEdges(vertices: Vec2[]): PlotEdgeGeometry[] {
  const n = vertices.length;
  return vertices.map((start, index) => {
    const end = vertices[(index + 1) % n];
    const { azimuthDeg, lengthM } = bearingFromVector(end.x - start.x, end.y - start.y);
    return {
      from: index,
      to: (index + 1) % n,
      azimuthDeg,
      lengthM,
      bearingText: formatBearingWholeCircle(azimuthDeg),
    };
  });
}

/**
 * Chain bearing + distance sides into a closed polygon.
 * The returned vertices are the raw, uncorrected traverse — closure error is reported, not hidden.
 */
export function solveTraverse(inputs: TraverseEdgeInput[], start: Vec2 = { x: 0, y: 0 }): PlotGeometry {
  if (inputs.length < 3) {
    throw new Error('A traverse needs at least 3 sides');
  }
  const vertices: Vec2[] = [];
  let cursor: Vec2 = { ...start };
  let perimeterM = 0;
  for (const input of inputs) {
    vertices.push({ ...cursor });
    const step = vectorFromBearing(input.bearing.azimuthDeg, input.distanceM);
    cursor = { x: cursor.x + step.x, y: cursor.y + step.y };
    perimeterM += input.distanceM;
  }
  const closureErrorM = Math.hypot(cursor.x - start.x, cursor.y - start.y);
  const origin = vertices[0];
  const normalised = vertices.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y }));
  const edges: PlotEdgeGeometry[] = inputs.map((input, index) => ({
    from: index,
    to: (index + 1) % inputs.length,
    azimuthDeg: input.bearing.azimuthDeg,
    lengthM: input.distanceM,
    bearingText: input.bearing.text,
  }));
  return {
    vertices: normalised,
    edges,
    areaM2: polygonArea(normalised),
    perimeterM,
    closure: {
      errorM: closureErrorM,
      ratio: closureErrorM > ZERO_CLOSURE_M ? perimeterM / closureErrorM : null,
    },
  };
}

/**
 * Build a closed polygon straight from corner coordinates (already converted to metres).
 * The first corner is moved to (0, 0); every side is derived, including the closing side.
 */
export function geometryFromCoordinates(points: Vec2[]): PlotGeometry {
  if (points.length < 3) {
    throw new Error('A plot needs at least 3 corners');
  }
  const origin = points[0];
  const vertices = points.map((p) => ({ x: p.x - origin.x, y: p.y - origin.y }));
  return {
    vertices,
    edges: deriveEdges(vertices),
    areaM2: polygonArea(vertices),
    perimeterM: polygonPerimeter(vertices),
    closure: null,
  };
}
