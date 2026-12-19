import { boundingBox, type Vec2 } from '../../domain/geometry/vec';

/**
 * Maps world metres (x east, y north) to screen pixels (y down).
 *   screenX = originX + x · scale
 *   screenY = originY − y · scale
 */
export interface ViewTransform {
  /** pixels per metre */
  scale: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export function fitView(points: Vec2[], width: number, height: number, padding = 64): ViewTransform {
  const box = boundingBox(points);
  const usableWidth = Math.max(width - padding * 2, 40);
  const usableHeight = Math.max(height - padding * 2, 40);
  const boxWidth = Math.max(box.width, 1e-6);
  const boxHeight = Math.max(box.height, 1e-6);
  const scale = Math.min(usableWidth / boxWidth, usableHeight / boxHeight);
  const centreX = box.minX + box.width / 2;
  const centreY = box.minY + box.height / 2;
  return {
    scale,
    originX: width / 2 - centreX * scale,
    originY: height / 2 + centreY * scale,
    width,
    height,
  };
}

export function translateView(transform: ViewTransform, dx: number, dy: number): ViewTransform {
  return { ...transform, originX: transform.originX + dx, originY: transform.originY + dy };
}

export function worldToScreen(transform: ViewTransform, point: Vec2): Vec2 {
  return {
    x: transform.originX + point.x * transform.scale,
    y: transform.originY - point.y * transform.scale,
  };
}

export function screenToWorld(transform: ViewTransform, point: Vec2): Vec2 {
  return {
    x: (point.x - transform.originX) / transform.scale,
    y: (transform.originY - point.y) / transform.scale,
  };
}
