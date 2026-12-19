import { describe, expect, it } from 'vitest';
import { parseBearing } from './bearing';
import { geometryFromCoordinates, solveTraverse, type TraverseEdgeInput } from './traverse';

function edge(bearing: string, distanceM: number): TraverseEdgeInput {
  const parsed = parseBearing(bearing);
  if (!parsed.ok) throw new Error(parsed.error);
  return { bearing: parsed.value, distanceM };
}

const rectangle: TraverseEdgeInput[] = [
  edge('90°00\'00"', 50),
  edge('180°00\'00"', 30),
  edge('270°00\'00"', 50),
  edge('0°00\'00"', 30),
];

describe('solveTraverse', () => {
  it('chains a closed rectangle into exact vertices, area and perimeter', () => {
    const plot = solveTraverse(rectangle);
    expect(plot.vertices).toHaveLength(4);
    expect(plot.vertices[0]).toEqual({ x: 0, y: 0 });
    expect(plot.vertices[1].x).toBeCloseTo(50, 9);
    expect(plot.vertices[1].y).toBeCloseTo(0, 9);
    expect(plot.vertices[2].x).toBeCloseTo(50, 9);
    expect(plot.vertices[2].y).toBeCloseTo(-30, 9);
    expect(plot.areaM2).toBeCloseTo(1500, 9);
    expect(plot.perimeterM).toBeCloseTo(160, 9);
    expect(plot.closure?.errorM).toBeLessThan(1e-9);
    expect(plot.closure?.ratio).toBeNull();
  });

  it('keeps the bearing text and creates one edge per side including the closing side', () => {
    const plot = solveTraverse(rectangle);
    expect(plot.edges).toHaveLength(4);
    expect(plot.edges[0].bearingText).toBe('90°00\'00"');
    expect(plot.edges[3].to).toBe(0);
    expect(plot.edges[3].lengthM).toBe(30);
  });

  it('reports closure error instead of silently correcting it', () => {
    // Third side is 1 m short: the traverse ends 1 m east of the start.
    const leaky = [
      edge('90°00\'00"', 50),
      edge('180°00\'00"', 30),
      edge('270°00\'00"', 49),
      edge('0°00\'00"', 30),
    ];
    const plot = solveTraverse(leaky);
    expect(plot.closure?.errorM).toBeCloseTo(1, 9);
    expect(plot.closure?.ratio).toBeCloseTo(159 / 1, 6);
    // The raw uncorrected polygon is a trapezoid: mean of the two parallel sides × depth.
    expect(plot.areaM2).toBeCloseTo(((50 + 49) / 2) * 30, 9);
    expect(plot.closure?.ratio).not.toBeNull();
  });

  it('solves quadrant bearings identically to whole-circle bearings', () => {
    const quadrant = [
      edge('S45°00\'00"E', 40),
      edge('S45°00\'00"W', 40),
      edge('N45°00\'00"W', 40),
      edge('N45°00\'00"E', 40),
    ];
    const plot = solveTraverse(quadrant);
    // A square rotated 45°: diagonal 40·√2 → area = diagonal² / 2.
    expect(plot.areaM2).toBeCloseTo((40 * Math.SQRT2) ** 2 / 2, 6);
    expect(plot.closure?.ratio).toBeNull();
  });

  it('moves an arbitrary start point back to the origin', () => {
    const plot = solveTraverse(rectangle, { x: 1000, y: -500 });
    expect(plot.vertices[0]).toEqual({ x: 0, y: 0 });
    expect(plot.areaM2).toBeCloseTo(1500, 9);
  });

  it('refuses fewer than three sides', () => {
    expect(() => solveTraverse([edge('90°00\'00"', 10), edge('180°00\'00"', 10)])).toThrow();
  });
});

describe('geometryFromCoordinates', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 38, y: 4 },
    { x: 44, y: 30 },
    { x: 6, y: 36 },
  ];

  it('derives area, perimeter and closing side from corner coordinates', () => {
    const plot = geometryFromCoordinates(points);
    expect(plot.areaM2).toBeCloseTo(1184, 9);
    expect(plot.edges).toHaveLength(4);
    expect(plot.edges[3].to).toBe(0);
    expect(plot.closure).toBeNull();
    const expectedPerimeter =
      Math.hypot(38, 4) + Math.hypot(6, 26) + Math.hypot(-38, 6) + Math.hypot(-6, -36);
    expect(plot.perimeterM).toBeCloseTo(expectedPerimeter, 9);
  });

  it('derives the first side bearing from the vector', () => {
    const plot = geometryFromCoordinates(points);
    const expectedAzimuth = (Math.atan2(38, 4) * 180) / Math.PI;
    expect(plot.edges[0].azimuthDeg).toBeCloseTo(expectedAzimuth, 9);
    expect(plot.edges[0].lengthM).toBeCloseTo(Math.hypot(38, 4), 9);
    expect(plot.edges[0].bearingText).toMatch(/^\d+°\d{2}'\d{2}"$/);
  });

  it('normalises away absolute coordinates so corner A sits at the origin', () => {
    const shifted = points.map((p) => ({ x: p.x + 532600.456, y: p.y + 738500.123 }));
    const plot = geometryFromCoordinates(shifted);
    expect(plot.vertices[0]).toEqual({ x: 0, y: 0 });
    expect(plot.vertices[1].x).toBeCloseTo(38, 9);
    expect(plot.areaM2).toBeCloseTo(1184, 9);
  });

  it('refuses fewer than three corners', () => {
    expect(() => geometryFromCoordinates([{ x: 0, y: 0 }, { x: 1, y: 1 }])).toThrow();
  });
});
