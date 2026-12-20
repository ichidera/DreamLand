import type { Vec2 } from '../../../domain/geometry/vec';
import { depthOf, edgeFacesViewer, projectGround, projectPoint } from './project';

export interface BuildingFace {
  key: string;
  /** Alternating soft wall tone so adjacent faces read apart. */
  tone: 0 | 1;
  /** Depth of the face midpoint, used to order far-to-near. */
  depth: number;
  groundA: Vec2;
  groundB: Vec2;
  roofA: Vec2;
  roofB: Vec2;
}

/**
 * Vertical prism faces of a building footprint that face the viewer.
 * The footprint must be counter-clockwise (what footprintPolygon returns).
 */
export function visibleBuildingFaces(footprint: Vec2[], heightM: number): BuildingFace[] {
  const faces: BuildingFace[] = [];
  const n = footprint.length;
  for (let i = 0; i < n; i += 1) {
    const a = footprint[i];
    const b = footprint[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (edgeFacesViewer(dx, dy) <= 1e-9) continue;
    faces.push({
      key: `face-${i}`,
      tone: (faces.length % 2) as 0 | 1,
      depth: depthOf({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
      groundA: projectGround(a),
      groundB: projectGround(b),
      roofA: projectPoint(a, heightM),
      roofB: projectPoint(b, heightM),
    });
  }
  return faces.sort((first, second) => second.depth - first.depth);
}
