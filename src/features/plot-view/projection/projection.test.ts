import { describe, expect, it } from 'vitest';
import { mixHex } from './colors';
import { visibleBuildingFaces } from './faces';
import {
  DEPTH_SQUASH,
  depthOf,
  HEIGHT_SCALE,
  projectGround,
  projectPoint,
  unprojectGround,
} from './project';
import { sortFarToNear } from './sort';

describe('2.5D projection', () => {
  it('puts east to the right and nearer, and north to the right and farther', () => {
    const east = projectGround({ x: 10, y: 0 });
    expect(east.x).toBeGreaterThan(0);
    expect(east.y).toBeLessThan(0);
    const north = projectGround({ x: 0, y: 10 });
    expect(north.x).toBeGreaterThan(0);
    expect(north.y).toBeGreaterThan(0);
    expect(depthOf({ x: 0, y: 10 })).toBeGreaterThan(depthOf({ x: 10, y: 0 }));
  });

  it('squashes the depth axis and lifts points by height without moving them sideways', () => {
    const ground = projectGround({ x: 12, y: -7 });
    const raised = projectPoint({ x: 12, y: -7 }, 3);
    expect(raised.x).toBeCloseTo(ground.x, 9);
    expect(raised.y - ground.y).toBeCloseTo(3 * HEIGHT_SCALE, 9);
    expect(Math.abs(depthOf({ x: 12, y: -7 }) * DEPTH_SQUASH - ground.y)).toBeLessThan(1e-9);
  });

  it('round-trips ground points through project and unproject', () => {
    for (const point of [
      { x: 0, y: 0 },
      { x: 25, y: 15 },
      { x: -8.5, y: 42.25 },
    ]) {
      const roundTrip = unprojectGround(projectGround(point));
      expect(roundTrip.x).toBeCloseTo(point.x, 9);
      expect(roundTrip.y).toBeCloseTo(point.y, 9);
    }
  });
});

describe('sortFarToNear', () => {
  it('orders larger depth first and is stable for ties', () => {
    const items = [
      { id: 'near', depth: -2 },
      { id: 'far', depth: 5 },
      { id: 'tie-a', depth: 1 },
      { id: 'tie-b', depth: 1 },
    ];
    expect(sortFarToNear(items, (item) => item.depth).map((item) => item.id)).toEqual([
      'far',
      'tie-a',
      'tie-b',
      'near',
    ]);
  });
});

describe('visibleBuildingFaces', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 8 },
    { x: 0, y: 8 },
  ];

  it('keeps only the two faces turned toward the viewer', () => {
    const faces = visibleBuildingFaces(square, 3);
    expect(faces.map((face) => face.key).sort()).toEqual(['face-0', 'face-1']);
    expect(faces.map((face) => face.tone).sort()).toEqual([0, 1]);
  });

  it('lifts roof corners by the scaled building height and sorts far-to-near', () => {
    const faces = visibleBuildingFaces(square, 3);
    for (const face of faces) {
      expect(face.roofA.x).toBeCloseTo(face.groundA.x, 9);
      expect(face.roofA.y - face.groundA.y).toBeCloseTo(3 * HEIGHT_SCALE, 9);
      expect(face.roofB.x).toBeCloseTo(face.groundB.x, 9);
      expect(face.roofB.y - face.groundB.y).toBeCloseTo(3 * HEIGHT_SCALE, 9);
    }
    expect(faces[0].depth).toBeGreaterThanOrEqual(faces[1].depth);
  });
});

describe('mixHex', () => {
  it('mixes hex colours and clamps the mix factor', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#123456', '#ffffff', 0)).toBe('#123456');
    expect(mixHex('#123456', '#ffffff', 4)).toBe('#ffffff');
  });
});
