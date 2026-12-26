import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../geometry/vec';
import { footprintPolygon } from './footprint';
import {
  MAX_ROOF_RISE_M,
  MIN_TINY_FOOTPRINT_M,
  TINY_FOOTPRINT_RISE_FACTOR,
  buildingRoofGeometry,
  roofRiseForSpan,
  type RoofGeometry,
} from './roof';
import { createItem, type RectItem } from './types';

function buildingRect(widthM: number, depthM: number, rotationDeg = 0, x = 0, y = 0): RectItem {
  const base = createItem('building', 'm', { x, y }, 'House');
  if (base.shape !== 'rect') throw new Error('building must be a rectangle');
  return { ...base, widthM, depthM, rotationDeg };
}

function footprint(widthM: number, depthM: number, rotationDeg = 0, x = 0, y = 0): Vec2[] {
  return footprintPolygon(buildingRect(widthM, depthM, rotationDeg, x, y));
}

function planAreaSum(geometry: RoofGeometry): number {
  return geometry.faces.reduce((sum, face) => sum + face.planAreaM2, 0);
}

function expectUnitNormals(geometry: RoofGeometry): void {
  for (const face of geometry.faces) {
    const length = Math.hypot(face.normal.x, face.normal.y, face.normal.z);
    expect(length).toBeCloseTo(1, 9);
    expect(face.surfaceAreaM2).toBeGreaterThan(0);
    expect(Number.isFinite(face.center.x)).toBe(true);
    expect(Number.isFinite(face.center.y)).toBe(true);
    expect(Number.isFinite(face.center.z)).toBe(true);
  }
  for (const point of geometry.points) {
    expect(Number.isFinite(point.x)).toBe(true);
    expect(Number.isFinite(point.y)).toBe(true);
    expect(Number.isFinite(point.z)).toBe(true);
  }
}

describe('buildingRoofGeometry', () => {
  it('keeps a flat roof as one top face at eave height', () => {
    const geometry = buildingRoofGeometry(footprint(10, 8), 3, undefined);
    expect(geometry.roof).toBe('flat');
    expect(geometry.riseM).toBe(0);
    expect(geometry.topHeightM).toBe(3);
    expect(geometry.faces).toHaveLength(1);
    expect(geometry.faces[0]!.kind).toBe('flat');
    expect(geometry.faces[0]!.normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(geometry.faces[0]!.planAreaM2).toBeCloseTo(80, 9);
    expect(geometry.points).toHaveLength(4);
    expect(geometry.ridgeLine).toBeNull();
    expectUnitNormals(geometry);
  });

  it('builds a gable roof with two slopes and two vertical gable triangles', () => {
    const geometry = buildingRoofGeometry(footprint(10, 8), 3, {
      roof: 'gable',
      pitchDeg: 30,
      ridge: 'long',
    });
    expect(geometry.riseM).toBeCloseTo(4 * Math.tan((30 * Math.PI) / 180), 9);
    expect(geometry.topHeightM).toBeCloseTo(3 + geometry.riseM, 9);
    expect(geometry.faces.filter((face) => face.kind === 'slope')).toHaveLength(2);
    expect(geometry.faces.filter((face) => face.kind === 'gable')).toHaveLength(2);
    expect(planAreaSum(geometry)).toBeCloseTo(80, 9);
    for (const gable of geometry.faces.filter((face) => face.kind === 'gable')) {
      expect(Math.abs(gable.normal.z)).toBeLessThan(1e-9);
      expect(gable.planAreaM2).toBe(0);
    }
    for (const slope of geometry.faces.filter((face) => face.kind === 'slope')) {
      expect(slope.normal.z).toBeCloseTo(Math.cos((30 * Math.PI) / 180), 9);
    }
    expect(geometry.ridgeLine).not.toBeNull();
    const ridgeStart = geometry.ridgeLine!.start;
    const ridgeEnd = geometry.ridgeLine!.end;
    expect(Math.hypot(ridgeEnd.x - ridgeStart.x, ridgeEnd.y - ridgeStart.y)).toBeCloseTo(10, 9);
    expect(ridgeStart.z).toBeCloseTo(geometry.topHeightM, 9);
    expect(ridgeEnd.z).toBeCloseTo(geometry.topHeightM, 9);
    expectUnitNormals(geometry);
  });

  it('lets a short gable ridge span the depth and widen the roof rise', () => {
    const geometry = buildingRoofGeometry(footprint(10, 8), 3, {
      roof: 'gable',
      pitchDeg: 30,
      ridge: 'short',
    });
    expect(geometry.riseM).toBeCloseTo(5 * Math.tan((30 * Math.PI) / 180), 9);
    expect(planAreaSum(geometry)).toBeCloseTo(80, 9);
    const ridgeStart = geometry.ridgeLine!.start;
    const ridgeEnd = geometry.ridgeLine!.end;
    expect(Math.hypot(ridgeEnd.x - ridgeStart.x, ridgeEnd.y - ridgeStart.y)).toBeCloseTo(8, 9);
    const ridgeDx = Math.abs(ridgeEnd.x - ridgeStart.x);
    const ridgeDy = Math.abs(ridgeEnd.y - ridgeStart.y);
    expect(ridgeDy).toBeGreaterThan(ridgeDx);
    expectUnitNormals(geometry);
  });

  it('rotates the ridge and sloped faces with the building footprint', () => {
    const rotationDeg = 37;
    const geometry = buildingRoofGeometry(footprint(10, 8, rotationDeg, 5, 6), 3, {
      roof: 'gable',
      pitchDeg: 30,
      ridge: 'long',
    });
    const delta = {
      x: geometry.ridgeLine!.end.x - geometry.ridgeLine!.start.x,
      y: geometry.ridgeLine!.end.y - geometry.ridgeLine!.start.y,
    };
    const radians = (rotationDeg * Math.PI) / 180;
    expect(delta.x).toBeCloseTo(10 * Math.cos(radians), 9);
    expect(delta.y).toBeCloseTo(10 * Math.sin(radians), 9);
    const ridgeMid = {
      x: (geometry.ridgeLine!.start.x + geometry.ridgeLine!.end.x) / 2,
      y: (geometry.ridgeLine!.start.y + geometry.ridgeLine!.end.y) / 2,
    };
    expect(ridgeMid.x).toBeCloseTo(5, 9);
    expect(ridgeMid.y).toBeCloseTo(6, 9);
    expectUnitNormals(geometry);
  });

  it('builds a hip roof from trapezoids and end triangles along the long axis', () => {
    const geometry = buildingRoofGeometry(footprint(12, 8), 3, {
      roof: 'hip',
      pitchDeg: 25,
    });
    expect(geometry.faces).toHaveLength(4);
    expect(geometry.faces.every((face) => face.kind === 'slope')).toBe(true);
    expect(geometry.faces.map((face) => face.vertices.length).sort((a, b) => a - b)).toEqual([3, 3, 4, 4]);
    expect(geometry.riseM).toBeCloseTo(4 * Math.tan((25 * Math.PI) / 180), 9);
    expect(planAreaSum(geometry)).toBeCloseTo(96, 9);
    const ridgeLength = Math.hypot(
      geometry.ridgeLine!.end.x - geometry.ridgeLine!.start.x,
      geometry.ridgeLine!.end.y - geometry.ridgeLine!.start.y,
    );
    expect(ridgeLength).toBeCloseTo(4, 9);
    expect(geometry.ridgeLine!.start.z).toBeCloseTo(geometry.topHeightM, 9);
    expect(geometry.ridgeLine!.end.z).toBeCloseTo(geometry.topHeightM, 9);
    expectUnitNormals(geometry);
  });

  it('follows depth when the footprint is longer than it is wide', () => {
    const geometry = buildingRoofGeometry(footprint(8, 12), 3, {
      roof: 'hip',
      pitchDeg: 25,
    });
    expect(planAreaSum(geometry)).toBeCloseTo(96, 9);
    expect(geometry.riseM).toBeCloseTo(4 * Math.tan((25 * Math.PI) / 180), 9);
    const ridgeDx = Math.abs(geometry.ridgeLine!.end.x - geometry.ridgeLine!.start.x);
    const ridgeDy = Math.abs(geometry.ridgeLine!.end.y - geometry.ridgeLine!.start.y);
    expect(ridgeDy).toBeCloseTo(4, 9);
    expect(ridgeDx).toBeCloseTo(0, 9);
    expectUnitNormals(geometry);
  });

  it('turns a square hip roof into a safe central apex with no division by zero', () => {
    const geometry = buildingRoofGeometry(footprint(10, 10, 12, 4, -2), 3, {
      roof: 'hip',
      pitchDeg: 25,
    });
    expect(geometry.faces).toHaveLength(4);
    expect(geometry.faces.every((face) => face.vertices.length === 3)).toBe(true);
    expect(planAreaSum(geometry)).toBeCloseTo(100, 9);
    expect(geometry.riseM).toBeCloseTo(5 * Math.tan((25 * Math.PI) / 180), 9);
    expect(geometry.ridgeLine).not.toBeNull();
    expect(geometry.ridgeLine!.start).toEqual(geometry.ridgeLine!.end);
    expect(geometry.ridgeLine!.start.x).toBeCloseTo(4, 9);
    expect(geometry.ridgeLine!.start.y).toBeCloseTo(-2, 9);
    expect(geometry.ridgeLine!.start.z).toBeCloseTo(geometry.topHeightM, 9);
    expect(Number.isFinite(geometry.topHeightM)).toBe(true);
    expectUnitNormals(geometry);
  });

  it('clamps pitch to the supported range and sanitises default style values', () => {
    const steep = buildingRoofGeometry(footprint(10, 8), 3, {
      roof: 'gable',
      pitchDeg: 90,
      ridge: 'long',
    });
    expect(steep.pitchDeg).toBe(45);
    expect(steep.riseM).toBeCloseTo(4 * Math.tan((45 * Math.PI) / 180), 9);

    const shallow = buildingRoofGeometry(footprint(10, 8), 3, {
      roof: 'hip',
      pitchDeg: -20,
    });
    expect(shallow.pitchDeg).toBe(10);
    expect(shallow.riseM).toBeCloseTo(4 * Math.tan((10 * Math.PI) / 180), 9);
  });

  it('clamps tiny footprints and huge spans without breaking the geometry', () => {
    expect(MIN_TINY_FOOTPRINT_M).toBe(2);
    const tinyRise = roofRiseForSpan(1, 45);
    expect(tinyRise).toBeGreaterThan(0);
    expect(tinyRise).toBeLessThanOrEqual(1 * TINY_FOOTPRINT_RISE_FACTOR + 1e-9);

    const tiny = buildingRoofGeometry(footprint(1, 1.5), 3, {
      roof: 'gable',
      pitchDeg: 45,
      ridge: 'long',
    });
    expect(tiny.riseM).toBeLessThanOrEqual(1 * TINY_FOOTPRINT_RISE_FACTOR + 1e-9);
    expectUnitNormals(tiny);

    const huge = buildingRoofGeometry(footprint(140, 30), 3, {
      roof: 'gable',
      pitchDeg: 35,
      ridge: 'long',
    });
    expect(huge.riseM).toBeLessThanOrEqual(MAX_ROOF_RISE_M + 1e-9);
    expect(huge.riseM).toBeCloseTo(MAX_ROOF_RISE_M, 9);
    expect(huge.topHeightM).toBeCloseTo(3 + MAX_ROOF_RISE_M, 9);
    expectUnitNormals(huge);
  });

  it('returns an empty safe geometry for a malformed footprint', () => {
    const geometry = buildingRoofGeometry([], 3, { roof: 'hip', pitchDeg: 25 });
    expect(geometry.faces).toEqual([]);
    expect(geometry.points).toEqual([]);
    expect(geometry.footprintAreaM2).toBe(0);
    expect(Number.isFinite(geometry.topHeightM)).toBe(true);
  });
});
