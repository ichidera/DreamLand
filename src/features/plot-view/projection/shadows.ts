import type { Vec2 } from '../../../domain/geometry/vec';
import type { RoofGeometry } from '../../../domain/vision/roof';
import type { Vec3 } from './project';

/** Direction toward a fixed southwest sun, high enough to keep shadows readable. */
const RAW_SUN_DIRECTION: Vec3 = { x: -0.55, y: -0.42, z: 0.72 };
const SUN_LENGTH = Math.hypot(
  RAW_SUN_DIRECTION.x,
  RAW_SUN_DIRECTION.y,
  RAW_SUN_DIRECTION.z,
);

export const SUN_DIRECTION: Vec3 = {
  x: RAW_SUN_DIRECTION.x / SUN_LENGTH,
  y: RAW_SUN_DIRECTION.y / SUN_LENGTH,
  z: RAW_SUN_DIRECTION.z / SUN_LENGTH,
};

/** Shortens cast shadows slightly so they read as illustration rather than exact astronomy. */
const SHADOW_LENGTH_SCALE = 0.85;

/** Ground displacement of the shadow cast by a point `heightM` above the ground. */
export function shadowOffset(heightM: number): Vec2 {
  const scale = -heightM * SHADOW_LENGTH_SCALE;
  return {
    x: (SUN_DIRECTION.x / SUN_DIRECTION.z) * scale,
    y: (SUN_DIRECTION.y / SUN_DIRECTION.z) * scale,
  };
}

/** 0 for a surface facing away from the sun, 1 for one facing it directly. */
export function sunExposure(normal: Vec3): number {
  const dot =
    normal.x * SUN_DIRECTION.x + normal.y * SUN_DIRECTION.y + normal.z * SUN_DIRECTION.z;
  return Math.max(0, Math.min(1, dot));
}

function cross(origin: Vec2, a: Vec2, b: Vec2): number {
  return (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
}

/** Counter-clockwise convex hull of a point set (monotone chain). */
export function convexHull(points: Vec2[]): Vec2[] {
  if (points.length <= 2) return [...points];
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const lower: Vec2[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, point) <= 0) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper: Vec2[] = [];
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const point = sorted[index]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, point) <= 0) {
      upper.pop();
    }
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/** Ground shadow of a prism: convex hull of the footprint and its sun-shifted copy. */
export function buildingShadowPolygon(footprint: Vec2[], heightM: number): Vec2[] {
  const offset = shadowOffset(heightM);
  const shifted = footprint.map((point) => ({
    x: point.x + offset.x,
    y: point.y + offset.y,
  }));
  return convexHull([...footprint, ...shifted]);
}

/**
 * Ground shadow of a styled roof: convex hull of the footprint plus the
 * sun-shifted shadows of every roof envelope vertex (eaves, ridge and apex).
 */
export function roofShadowPolygon(
  footprint: Vec2[],
  roof: Pick<RoofGeometry, 'points'>,
): Vec2[] {
  const shifted = roof.points.map((point) => {
    const offset = shadowOffset(point.z);
    return { x: point.x + offset.x, y: point.y + offset.y };
  });
  return convexHull([...footprint, ...shifted]);
}
