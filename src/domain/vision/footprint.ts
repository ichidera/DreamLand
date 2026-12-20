import type { Vec2 } from '../geometry/vec';
import type { AreaVisionItem, LineItem, VisionItem } from './types';

/** Circle footprints are approximated by a regular polygon for clipping and area maths. */
export const CIRCLE_SEGMENTS = 64;

/** Footprint outline of an area item in world metres (x = east, y = north), counter-clockwise. */
export function footprintPolygon(item: AreaVisionItem): Vec2[] {
  if (item.shape === 'circle') {
    const radius = item.diameterM / 2;
    const points: Vec2[] = [];
    for (let i = 0; i < CIRCLE_SEGMENTS; i += 1) {
      const angle = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      points.push({ x: item.x + radius * Math.cos(angle), y: item.y + radius * Math.sin(angle) });
    }
    return points;
  }
  const halfWidth = item.widthM / 2;
  const halfDepth = item.depthM / 2;
  const radians = (item.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const local: Vec2[] = [
    { x: -halfWidth, y: -halfDepth },
    { x: halfWidth, y: -halfDepth },
    { x: halfWidth, y: halfDepth },
    { x: -halfWidth, y: halfDepth },
  ];
  return local.map((p) => ({
    x: item.x + p.x * cos - p.y * sin,
    y: item.y + p.x * sin + p.y * cos,
  }));
}

/** null for line items (fences), which do not have an area footprint. */
export function areaFootprint(item: VisionItem): Vec2[] | null {
  return item.shape === 'line' ? null : footprintPolygon(item);
}

/** Endpoints [start, end] of a fence line in world metres. */
export function fenceEndpoints(item: LineItem): [Vec2, Vec2] {
  const half = item.lengthM / 2;
  const radians = (item.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return [
    { x: item.x - cos * half, y: item.y - sin * half },
    { x: item.x + cos * half, y: item.y + sin * half },
  ];
}
