import type { Vec2 } from '../../../domain/geometry/vec';
import {
  cameraDepth,
  edgeFacesViewer,
  type OrbitCamera,
  type Vec3,
} from './project';
import { sunExposure } from './shadows';

export interface BuildingFace {
  key: string;
  /** Depth of the face midpoint; larger values are drawn first. */
  depth: number;
  groundA: Vec2;
  groundB: Vec2;
  roofA: Vec3;
  roofB: Vec3;
  /** Outward horizontal unit normal. */
  normal: Vec3;
  /** 0-1 how directly the wall faces the sun; drives wall shading. */
  exposure: number;
}

/**
 * Vertical prism faces of a building footprint that face the camera.
 * The footprint must be counter-clockwise (what footprintPolygon returns).
 */
export function visibleBuildingFaces(
  footprint: Vec2[],
  heightM: number,
  camera: OrbitCamera,
): BuildingFace[] {
  const faces: BuildingFace[] = [];
  const n = footprint.length;
  for (let i = 0; i < n; i += 1) {
    const a = footprint[i]!;
    const b = footprint[(i + 1) % n]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (edgeFacesViewer(dx, dy, camera) <= 1e-9) continue;
    const length = Math.hypot(dx, dy) || 1;
    const normal: Vec3 = { x: dy / length, y: -dx / length, z: 0 };
    faces.push({
      key: `face-${i}`,
      depth: cameraDepth(camera, {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        z: heightM / 2,
      }),
      groundA: a,
      groundB: b,
      roofA: { x: a.x, y: a.y, z: heightM },
      roofB: { x: b.x, y: b.y, z: heightM },
      normal,
      exposure: sunExposure(normal),
    });
  }
  return faces.sort((first, second) => second.depth - first.depth);
}
