import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../../../domain/geometry/vec';
import { buildingOpenings, openingWorldCorners } from '../../../domain/vision/facade';
import { buildingRoofGeometry } from '../../../domain/vision/roof';
import { worldToScreen } from '../view';
import { mixHex } from './colors';
import { roofFaceFacesCamera, visibleBuildingFaces, visibleRoofFaces } from './faces';
import {
  cameraDepth,
  cameraPosition,
  createOrbitCamera,
  DEFAULT_CAMERA_ANGLES,
  depthOf,
  fitPerspectiveView,
  MAX_CAMERA_PITCH_DEG,
  MIN_CAMERA_PITCH_DEG,
  normalizeCameraAngles,
  orbitAnglesByDrag,
  projectGround,
  projectedScaleAt,
  projectWorld,
  unprojectGround,
  type CameraAngles,
} from './project';
import {
  buildingShadowPolygon,
  convexHull,
  roofShadowPolygon,
  shadowOffset,
  sunExposure,
} from './shadows';
import { sortFarToNear } from './sort';

const PLOT: Vec2[] = [
  { x: -25, y: -15 },
  { x: 25, y: -15 },
  { x: 25, y: 15 },
  { x: -25, y: 15 },
];

describe('3D orbit projection', () => {
  const camera = createOrbitCamera(PLOT, DEFAULT_CAMERA_ANGLES);

  it('puts east to the right and nearer, and north to the right and farther', () => {
    const target = depthOf(camera, { x: 0, y: 0 });
    const east = projectGround(camera, { x: 10, y: 0 });
    const north = projectGround(camera, { x: 0, y: 10 });
    expect(east.x).toBeGreaterThan(0);
    expect(east.y).toBeLessThan(0);
    expect(north.x).toBeGreaterThan(0);
    expect(north.y).toBeGreaterThan(0);
    expect(depthOf(camera, { x: 10, y: 0 })).toBeLessThan(target);
    expect(depthOf(camera, { x: 0, y: 10 })).toBeGreaterThan(target);
    expect(depthOf(camera, { x: 0, y: 10 })).toBeGreaterThan(depthOf(camera, { x: 10, y: 0 }));
  });

  it('uses true perspective: equal heights shrink with distance', () => {
    const towardCamera = {
      x: 16 * Math.sin((camera.yawDeg * Math.PI) / 180),
      y: -16 * Math.cos((camera.yawDeg * Math.PI) / 180),
    };
    const nearGround = projectGround(camera, towardCamera);
    const nearRaised = projectWorld(camera, { ...towardCamera, z: 3 });
    const away = { x: -towardCamera.x, y: -towardCamera.y };
    const farGround = projectGround(camera, away);
    const farRaised = projectWorld(camera, { ...away, z: 3 });
    const nearHeight = nearRaised.y - nearGround.y;
    const farHeight = farRaised.y - farGround.y;
    expect(nearHeight).toBeGreaterThan(0);
    expect(nearHeight).toBeGreaterThan(farHeight);
    expect(projectedScaleAt(camera, { ...towardCamera, z: 0 })).toBeGreaterThan(
      projectedScaleAt(camera, { ...away, z: 0 }),
    );
  });

  it('round-trips ground points through project and unproject from any orbit angle', () => {
    const angles: CameraAngles[] = [
      DEFAULT_CAMERA_ANGLES,
      { yawDeg: 140, pitchDeg: 55 },
      { yawDeg: 310, pitchDeg: 25 },
    ];
    const points = [
      { x: 0, y: 0 },
      { x: 25, y: 15 },
      { x: -8.5, y: 42.25 },
    ];
    for (const candidate of angles) {
      const orbit = createOrbitCamera(PLOT, candidate);
      for (const point of points) {
        const roundTrip = unprojectGround(orbit, projectGround(orbit, point));
        expect(roundTrip).not.toBeNull();
        expect(roundTrip!.x).toBeCloseTo(point.x, 8);
        expect(roundTrip!.y).toBeCloseTo(point.y, 8);
      }
    }
  });

  it('clamps pitch, wraps yaw and maps orbit drags to angles', () => {
    const clampedLow = normalizeCameraAngles({ yawDeg: -10, pitchDeg: 2 });
    expect(clampedLow.yawDeg).toBeCloseTo(350, 9);
    expect(clampedLow.pitchDeg).toBe(MIN_CAMERA_PITCH_DEG);
    const clampedHigh = normalizeCameraAngles({ yawDeg: 400, pitchDeg: 95 });
    expect(clampedHigh.yawDeg).toBeCloseTo(40, 9);
    expect(clampedHigh.pitchDeg).toBe(MAX_CAMERA_PITCH_DEG);

    const draggedRight = orbitAnglesByDrag(DEFAULT_CAMERA_ANGLES, 20, 0);
    expect(draggedRight.yawDeg).toBeLessThan(DEFAULT_CAMERA_ANGLES.yawDeg);
    expect(draggedRight.pitchDeg).toBe(DEFAULT_CAMERA_ANGLES.pitchDeg);
    const draggedUp = orbitAnglesByDrag(DEFAULT_CAMERA_ANGLES, 0, -20);
    expect(draggedUp.pitchDeg).toBeGreaterThan(DEFAULT_CAMERA_ANGLES.pitchDeg);
    expect(orbitAnglesByDrag(DEFAULT_CAMERA_ANGLES, 0, -100_000).pitchDeg).toBe(
      MAX_CAMERA_PITCH_DEG,
    );
  });

  it('fits the projected plot inside the viewport', () => {
    const transform = fitPerspectiveView(PLOT, camera, 800, 600, 60);
    expect(transform.scale).toBeGreaterThan(0);
    for (const vertex of PLOT) {
      const screen = worldToScreen(transform, projectGround(camera, vertex));
      expect(screen.x).toBeGreaterThanOrEqual(59);
      expect(screen.x).toBeLessThanOrEqual(741);
      expect(screen.y).toBeGreaterThanOrEqual(59);
      expect(screen.y).toBeLessThanOrEqual(541);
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

  it('keeps only the walls turned toward the camera and sorts them far-to-near', () => {
    const camera = createOrbitCamera(square, DEFAULT_CAMERA_ANGLES);
    const faces = visibleBuildingFaces(square, 3, camera);
    expect(faces.map((face) => face.key).sort()).toEqual(['face-0', 'face-1']);
    expect(faces[0]!.depth).toBeGreaterThanOrEqual(faces[1]!.depth);
  });

  it('lifts roof corners to the real height and shades walls by sun exposure', () => {
    const camera = createOrbitCamera(square, DEFAULT_CAMERA_ANGLES);
    const faces = visibleBuildingFaces(square, 3, camera);
    for (const face of faces) {
      expect(face.roofA.z).toBe(3);
      expect(face.roofB.z).toBe(3);
      expect(face.roofA.x).toBe(face.groundA.x);
      expect(face.roofA.y).toBe(face.groundA.y);
      expect(face.roofB.x).toBe(face.groundB.x);
      expect(face.roofB.y).toBe(face.groundB.y);
    }
    const south = faces.find((face) => face.key === 'face-0')!;
    const east = faces.find((face) => face.key === 'face-1')!;
    expect(south.exposure).toBeGreaterThan(east.exposure);
    expect(east.exposure).toBe(0);
  });

  it('shows the opposite walls when the camera orbits to the other side', () => {
    const camera = createOrbitCamera(square, { yawDeg: 215, pitchDeg: 40 });
    const faces = visibleBuildingFaces(square, 3, camera);
    expect(faces.map((face) => face.key).sort()).toEqual(['face-2', 'face-3']);
  });
});

describe('sun shadows', () => {
  it('casts shadows away from the sun in proportion to height', () => {
    expect(shadowOffset(0)).toEqual({ x: 0, y: 0 });
    const one = shadowOffset(1);
    const two = shadowOffset(2);
    expect(one.x).toBeGreaterThan(0);
    expect(one.y).toBeGreaterThan(0);
    expect(two.x).toBeCloseTo(one.x * 2, 9);
    expect(two.y).toBeCloseTo(one.y * 2, 9);
  });

  it('exposes surfaces facing the sun more than surfaces facing away', () => {
    expect(sunExposure({ x: 0, y: 0, z: 1 })).toBeGreaterThan(0.6);
    expect(sunExposure({ x: -1, y: 0, z: 0 })).toBeGreaterThan(0);
    expect(sunExposure({ x: 1, y: 0, z: 0 })).toBe(0);
  });

  it('builds a convex hull shadow extending beyond the footprint', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 8 },
      { x: 0, y: 8 },
    ];
    const hull = convexHull([
      ...square,
      { x: 5, y: 4 },
      { x: 20, y: 20 },
    ]);
    expect(hull.length).toBe(4);
    expect(hull.some((point) => point.x === 5 && point.y === 4)).toBe(false);
    const shadow = buildingShadowPolygon(square, 3);
    expect(shadow.length).toBeGreaterThanOrEqual(4);
    expect(Math.max(...shadow.map((point) => point.x))).toBeGreaterThan(10);
    expect(Math.max(...shadow.map((point) => point.y))).toBeGreaterThan(8);
  });
});

describe('mixHex', () => {
  it('mixes hex colours and clamps the mix factor', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#123456', '#ffffff', 0)).toBe('#123456');
    expect(mixHex('#123456', '#ffffff', 4)).toBe('#ffffff');
  });
});

function pointInCCWPolygon(polygon: Vec2[], point: Vec2): boolean {
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index]!;
    const b = polygon[(index + 1) % polygon.length]!;
    const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
    if (cross < -1e-7) return false;
  }
  return true;
}

describe('styled roof faces, culling and shadows', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 8 },
    { x: 0, y: 8 },
  ];

  it('keeps unit normals and culls roof faces across camera angles', () => {
    const roofs = [
      buildingRoofGeometry(square, 3, { roof: 'gable', pitchDeg: 30, ridge: 'long' }),
      buildingRoofGeometry(square, 3, { roof: 'hip', pitchDeg: 25 }),
    ];
    const angles: CameraAngles[] = [
      DEFAULT_CAMERA_ANGLES,
      { yawDeg: 215, pitchDeg: 40 },
      { yawDeg: 95, pitchDeg: 25 },
      { yawDeg: 310, pitchDeg: 70 },
    ];
    for (const roof of roofs) {
      const signatures = new Set<string>();
      for (const anglesValue of angles) {
        const camera = createOrbitCamera(square, anglesValue);
        const visible = visibleRoofFaces(roof.faces, camera);
        const visibleKeys = new Set(visible.map((face) => face.key));
        expect(visible.length).toBeGreaterThan(0);
        signatures.add(visible.map((face) => face.key).sort().join(','));
        for (const face of roof.faces) {
          expect(Math.hypot(face.normal.x, face.normal.y, face.normal.z)).toBeCloseTo(1, 9);
          const expectedVisible = roofFaceFacesCamera(face, camera);
          expect(visibleKeys.has(face.key)).toBe(expectedVisible);
          const eye = cameraPosition(camera);
          const towardEye = {
            x: eye.x - face.center.x,
            y: eye.y - face.center.y,
            z: eye.z - face.center.z,
          };
          const dot =
            face.normal.x * towardEye.x + face.normal.y * towardEye.y + face.normal.z * towardEye.z;
          expect(expectedVisible).toBe(dot > 1e-7);
        }
        for (let index = 1; index < visible.length; index += 1) {
          expect(cameraDepth(camera, visible[index - 1]!.center)).toBeGreaterThanOrEqual(
            cameraDepth(camera, visible[index]!.center) - 1e-9,
          );
        }
      }
      expect(signatures.size).toBeGreaterThan(1);
    }
  });

  it('hides the roof slope turned away from a low camera', () => {
    const roof = buildingRoofGeometry(square, 3, { roof: 'gable', pitchDeg: 30, ridge: 'long' });
    const south = createOrbitCamera(square, { yawDeg: 0, pitchDeg: 10 });
    const north = createOrbitCamera(square, { yawDeg: 180, pitchDeg: 10 });
    expect(visibleRoofFaces(roof.faces, south).map((face) => face.key)).toEqual(['slope-s-minus']);
    expect(visibleRoofFaces(roof.faces, north).map((face) => face.key)).toEqual(['slope-s-plus']);
  });

  it('shades tilted roof normals differently from flat roofs', () => {
    const roof = buildingRoofGeometry(square, 3, { roof: 'gable', pitchDeg: 30, ridge: 'long' });
    const southSlope = roof.faces.find((face) => face.key === 'slope-s-minus')!;
    const northSlope = roof.faces.find((face) => face.key === 'slope-s-plus')!;
    const flatExposure = sunExposure({ x: 0, y: 0, z: 1 });
    expect(sunExposure(southSlope.normal)).toBeGreaterThan(flatExposure);
    expect(flatExposure).toBeGreaterThan(sunExposure(northSlope.normal));
    expect(sunExposure(northSlope.normal)).toBeGreaterThan(0);
    expect(sunExposure(southSlope.normal)).toBeLessThanOrEqual(1);
  });

  it('contains shifted eave and ridge/apex vertices in the roof shadow hull', () => {
    const roofs = [
      buildingRoofGeometry(square, 3, { roof: 'gable', pitchDeg: 30, ridge: 'long' }),
      buildingRoofGeometry(square, 3, { roof: 'hip', pitchDeg: 25 }),
    ];
    for (const roof of roofs) {
      const hull = roofShadowPolygon(square, roof);
      expect(hull.length).toBeGreaterThanOrEqual(4);
      for (const corner of square) {
        expect(pointInCCWPolygon(hull, corner)).toBe(true);
      }
      for (const point of roof.points) {
        const offset = shadowOffset(point.z);
        expect(pointInCCWPolygon(hull, { x: point.x + offset.x, y: point.y + offset.y })).toBe(true);
      }
      const ridgePoint = roof.ridgeLine!.start;
      const ridgeOffset = shadowOffset(ridgePoint.z);
      expect(ridgePoint.z).toBeGreaterThan(3);
      expect(pointInCCWPolygon(hull, { x: ridgePoint.x + ridgeOffset.x, y: ridgePoint.y + ridgeOffset.y })).toBe(
        true,
      );
    }
  });

  it('projects each opening corner separately so perspective changes window edges', () => {
    const footprint = square;
    const openings = buildingOpenings(footprint, 3, true);
    const window = openings.find((opening) => opening.kind === 'window' && opening.wallIndex === 0)!;
    expect(window).toBeDefined();
    const corners = openingWorldCorners(footprint, window);
    const camera = createOrbitCamera(footprint, DEFAULT_CAMERA_ANGLES);
    const projected = corners.map((corner) => projectWorld(camera, corner));
    const heightAtStart = Math.hypot(
      projected[3]!.x - projected[0]!.x,
      projected[3]!.y - projected[0]!.y,
    );
    const heightAtEnd = Math.hypot(projected[2]!.x - projected[1]!.x, projected[2]!.y - projected[1]!.y);
    expect(heightAtStart).toBeGreaterThan(0);
    expect(heightAtEnd).toBeGreaterThan(0);
    expect(Math.abs(heightAtStart - heightAtEnd)).toBeGreaterThan(1e-4);
    const wallSlope = {
      x: projected[1]!.x - projected[0]!.x,
      y: projected[1]!.y - projected[0]!.y,
    };
    const topSlope = {
      x: projected[2]!.x - projected[3]!.x,
      y: projected[2]!.y - projected[3]!.y,
    };
    expect(Math.abs(wallSlope.x * topSlope.y - wallSlope.y * topSlope.x)).toBeGreaterThan(1e-5);
  });
});
