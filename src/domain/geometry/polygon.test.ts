import { describe, expect, it } from 'vitest';
import {
  minDistanceBetweenSegmentAndPolygonBoundary,
  pointInPolygon,
  segmentInsidePolygonFraction,
} from './polygon';
import type { Vec2 } from './vec';

const rectangle: Vec2[] = [
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 30 },
  { x: 0, y: 30 },
];

describe('pointInPolygon', () => {
  it('accepts interior and boundary points and rejects outside points', () => {
    expect(pointInPolygon({ x: 25, y: 15 }, rectangle)).toBe(true);
    expect(pointInPolygon({ x: 0, y: 15 }, rectangle)).toBe(true);
    expect(pointInPolygon({ x: 51, y: 15 }, rectangle)).toBe(false);
  });
});

describe('segmentInsidePolygonFraction', () => {
  it('returns 1 for a segment fully inside', () => {
    expect(segmentInsidePolygonFraction({ x: 10, y: 10 }, { x: 40, y: 10 }, rectangle)).toBeCloseTo(1, 9);
  });

  it('measures the inside portion of a segment crossing one edge', () => {
    expect(segmentInsidePolygonFraction({ x: 40, y: 10 }, { x: 60, y: 10 }, rectangle)).toBeCloseTo(0.5, 9);
  });

  it('returns 0 for a segment fully outside', () => {
    expect(segmentInsidePolygonFraction({ x: -20, y: 10 }, { x: -2, y: 10 }, rectangle)).toBeCloseTo(0, 9);
  });

  it('treats a segment lying along the boundary as inside', () => {
    expect(segmentInsidePolygonFraction({ x: 5, y: 0 }, { x: 25, y: 0 }, rectangle)).toBeCloseTo(1, 9);
  });

  it('handles diagonal segments crossing two edges', () => {
    // From (-10,-10) to (25,15) enters at (0,0) and ends inside at 25,15.
    // Total direction length is 35 along both axes; inside spans from 10 to 35 → 25/35.
    expect(
      segmentInsidePolygonFraction({ x: -10, y: -10 }, { x: 25, y: 25 }, rectangle),
    ).toBeCloseTo(25 / 35, 6);
  });

  it('handles a segment crossing a concave notch', () => {
    const lShape: Vec2[] = [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 30 },
      { x: 0, y: 30 },
    ];
    // Vertical line x = 15 from y=5 to y=15: inside from 5 to 10 only.
    expect(segmentInsidePolygonFraction({ x: 15, y: 5 }, { x: 15, y: 15 }, lShape)).toBeCloseTo(0.5, 9);
  });
});

describe('minDistanceBetweenSegmentAndPolygonBoundary', () => {
  it('measures the shortest gap from an inside segment to an edge', () => {
    expect(
      minDistanceBetweenSegmentAndPolygonBoundary({ x: 10, y: 10 }, { x: 40, y: 10 }, rectangle),
    ).toBeCloseTo(10, 9);
  });

  it('is zero when the segment touches or crosses the boundary', () => {
    expect(
      minDistanceBetweenSegmentAndPolygonBoundary({ x: 5, y: 0 }, { x: 25, y: 0 }, rectangle),
    ).toBe(0);
    expect(
      minDistanceBetweenSegmentAndPolygonBoundary({ x: 40, y: 10 }, { x: 60, y: 10 }, rectangle),
    ).toBe(0);
  });

  it('measures distance for an outside segment without crossing', () => {
    expect(
      minDistanceBetweenSegmentAndPolygonBoundary({ x: -10, y: 10 }, { x: -4, y: 10 }, rectangle),
    ).toBeCloseTo(4, 9);
  });
});
