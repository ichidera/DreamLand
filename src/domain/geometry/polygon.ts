import { distance, subtract, type Vec2 } from './vec';

/** Twice the signed area (positive = counter-clockwise in x-east / y-north space). */
function shoelaceSum(points: Vec2[]): number {
  let sum = 0;
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

export function signedPolygonArea(points: Vec2[]): number {
  if (points.length < 3) return 0;
  return shoelaceSum(points) / 2;
}

export function polygonArea(points: Vec2[]): number {
  return Math.abs(signedPolygonArea(points));
}

/** Perimeter of the closed polygon (includes the closing side). */
export function polygonPerimeter(points: Vec2[]): number {
  const n = points.length;
  if (n < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    total += distance(points[i], points[(i + 1) % n]);
  }
  return total;
}

/** Area-weighted centroid; falls back to the vertex average for degenerate rings. */
export function polygonCentroid(points: Vec2[]): Vec2 {
  const n = points.length;
  if (n === 0) return { x: 0, y: 0 };
  const doubleArea = shoelaceSum(points);
  if (Math.abs(doubleArea) < 1e-12) {
    const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
    return { x: sum.x / n, y: sum.y / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  return { x: cx / (3 * doubleArea), y: cy / (3 * doubleArea) };
}

/** Ray-casting point-in-polygon test. Points exactly on an edge are treated as inside. */
export function pointInPolygon(point: Vec2, polygon: Vec2[]): boolean {
  const n = polygon.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i += 1) {
    if (distancePointToSegment(point, polygon[i], polygon[(i + 1) % n]) < 1e-9) return true;
  }
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    const straddles = a.y > point.y !== b.y > point.y;
    if (straddles) {
      const xAtY = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
      if (point.x < xAtY) inside = !inside;
    }
  }
  return inside;
}

export function distancePointToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = subtract(b, a);
  const lengthSq = ab.x * ab.x + ab.y * ab.y;
  if (lengthSq < 1e-18) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / lengthSq));
  const closest = { x: a.x + ab.x * t, y: a.y + ab.y * t };
  return distance(p, closest);
}

/** Shortest distance from a point to the polygon's boundary edges. */
export function distanceToPolygonBoundary(p: Vec2, polygon: Vec2[]): number {
  const n = polygon.length;
  if (n < 2) return Infinity;
  let best = Infinity;
  for (let i = 0; i < n; i += 1) {
    const d = distancePointToSegment(p, polygon[i], polygon[(i + 1) % n]);
    if (d < best) best = d;
  }
  return best;
}

function orientation(a: Vec2, b: Vec2, c: Vec2): number {
  const value = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (Math.abs(value) < 1e-12) return 0;
  return value > 0 ? 1 : -1;
}

function onSegment(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    Math.min(a.x, b.x) - 1e-12 <= p.x &&
    p.x <= Math.max(a.x, b.x) + 1e-12 &&
    Math.min(a.y, b.y) - 1e-12 <= p.y &&
    p.y <= Math.max(a.y, b.y) + 1e-12
  );
}

export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a, b, c)) return true;
  if (o2 === 0 && onSegment(a, b, d)) return true;
  if (o3 === 0 && onSegment(c, d, a)) return true;
  if (o4 === 0 && onSegment(c, d, b)) return true;
  return false;
}

/**
 * Minimum distance between the boundaries of two simple polygons.
 * Returns 0 when the boundaries touch or cross.
 */
export function minDistanceBetweenPolygonBoundaries(a: Vec2[], b: Vec2[]): number {
  let best = Infinity;
  const na = a.length;
  const nb = b.length;
  if (na === 0 || nb === 0) return Infinity;
  for (let i = 0; i < na; i += 1) {
    const a1 = a[i];
    const a2 = a[(i + 1) % na];
    for (let j = 0; j < nb; j += 1) {
      const b1 = b[j];
      const b2 = b[(j + 1) % nb];
      if (segmentsIntersect(a1, a2, b1, b2)) return 0;
      const d1 = distancePointToSegment(a1, b1, b2);
      if (d1 < best) best = d1;
      const d2 = distancePointToSegment(b1, a1, a2);
      if (d2 < best) best = d2;
    }
  }
  return best;
}
