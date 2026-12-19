import polygonClipping from 'polygon-clipping';
import { polygonArea } from '../geometry/polygon';
import type { Vec2 } from '../geometry/vec';

type Pair = [number, number];
type Ring = Pair[];
type Polygon = Ring[];
type MultiPolygon = Polygon[];

function toRing(points: Vec2[]): Ring {
  const ring: Ring = points.map((p) => [p.x, p.y]);
  if (points.length > 0) ring.push([points[0].x, points[0].y]);
  return ring;
}

/** Area of a MultiPolygon: outer rings add, holes subtract. */
function multiPolygonArea(multi: MultiPolygon): number {
  let total = 0;
  for (const polygon of multi) {
    polygon.forEach((ring, index) => {
      const points: Vec2[] = ring.map(([x, y]) => ({ x, y }));
      const area = polygonArea(points);
      total += index === 0 ? area : -area;
    });
  }
  return Math.max(total, 0);
}

/** Exact overlap area of two simple polygons (square metres). */
export function intersectionArea(a: Vec2[], b: Vec2[]): number {
  if (a.length < 3 || b.length < 3) return 0;
  try {
    const result = polygonClipping.intersection([toRing(a)], [toRing(b)]);
    return multiPolygonArea(result);
  } catch {
    // Clipping is best-effort on pathological self-intersecting input.
    return 0;
  }
}

/** Area of the union of all footprints, clipped to the plot polygon. */
export function unionInsideArea(plot: Vec2[], footprints: Vec2[][]): number {
  const valid = footprints.filter((points) => points.length >= 3);
  if (plot.length < 3 || valid.length === 0) return 0;
  try {
    const plotPolygon: Polygon = [toRing(plot)];
    let combined: Polygon | MultiPolygon;
    if (valid.length === 1) {
      combined = [toRing(valid[0])];
    } else {
      const [first, ...rest] = valid;
      combined = polygonClipping.union(
        [toRing(first)],
        ...rest.map((points): Polygon => [toRing(points)]),
      );
    }
    return multiPolygonArea(polygonClipping.intersection(plotPolygon, combined));
  } catch {
    return 0;
  }
}
