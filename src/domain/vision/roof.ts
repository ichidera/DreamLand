import { polygonCentroid, signedPolygonArea } from '../geometry/polygon';
import type { Vec2, Vec3 } from '../geometry/vec';
import {
  clampRoofPitch,
  defaultPitchForRoof,
  resolveBuildingStyle,
  type BuildingStyle,
  type RidgeDirection,
  type RoofType,
} from './building-style';

export const MIN_TINY_FOOTPRINT_M = 2;
/** Keeps very wide barn-style footprints from producing cartoonishly tall roofs. */
export const MAX_ROOF_RISE_M = 6;
/** Tiny footprints get a slightly gentler rise than the raw pitch would give. */
export const TINY_FOOTPRINT_RISE_FACTOR = 0.35;
const EPSILON = 1e-9;

export type RoofFaceKind = 'slope' | 'gable' | 'flat';

export interface RoofFace {
  key: string;
  kind: RoofFaceKind;
  /** Outward-facing polygon vertices in world metres. */
  vertices: Vec3[];
  /** Outward unit normal, safe for shading and camera culling. */
  normal: Vec3;
  center: Vec3;
  /** Roof surface area in 3D (m²). */
  surfaceAreaM2: number;
  /** Area this face covers when projected onto the ground (m²). */
  planAreaM2: number;
}

export interface RidgeLine {
  start: Vec3;
  end: Vec3;
}

export interface RoofGeometry {
  roof: RoofType;
  pitchDeg: number;
  eaveHeightM: number;
  riseM: number;
  topHeightM: number;
  faces: RoofFace[];
  /** Unique roof envelope vertices, including eave corners and ridge/apex points. */
  points: Vec3[];
  /** Ridge endpoints for gable/hip roofs; both endpoints coincide at a hip apex. */
  ridgeLine: RidgeLine | null;
  footprintAreaM2: number;
}

interface RectFrame {
  center: Vec2;
  u: Vec2;
  v: Vec2;
  halfWidthM: number;
  halfDepthM: number;
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale3(a: Vec3, factor: number): Vec3 {
  return { x: a.x * factor, y: a.y * factor, z: a.z * factor };
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function normalize3(a: Vec3): Vec3 {
  const length = Math.hypot(a.x, a.y, a.z);
  if (length <= EPSILON) return { x: 0, y: 0, z: 1 };
  return { x: a.x / length, y: a.y / length, z: a.z / length };
}

/**
 * Height gain at the ridge/apex above the eaves for a roof spanning `spanM`
 * across the slope. Clamps tiny (< 2 m) and very wide spans so the
 * illustration stays sensible; typical house spans use the exact formula.
 */
export function roofRiseForSpan(spanM: number, pitchDeg: number): number {
  if (!Number.isFinite(spanM) || spanM <= 0 || !Number.isFinite(pitchDeg)) return 0;
  const pitchRad = (clampRoofPitch(pitchDeg) * Math.PI) / 180;
  let rise = (spanM / 2) * Math.tan(pitchRad);
  if (spanM < MIN_TINY_FOOTPRINT_M) {
    rise = Math.min(rise, spanM * TINY_FOOTPRINT_RISE_FACTOR);
  }
  return Math.max(0, Math.min(rise, MAX_ROOF_RISE_M));
}

function rectangleFrame(footprint: Vec2[]): RectFrame | null {
  if (footprint.length !== 4) return null;
  if (footprint.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;
  // Work counter-clockwise so u × v points up; preserve start corner as given.
  const ordered = signedPolygonArea(footprint) < 0 ? [...footprint].reverse() : footprint;
  const first = ordered[0]!;
  const second = ordered[1]!;
  const third = ordered[2]!;
  const widthM = Math.hypot(second.x - first.x, second.y - first.y);
  const depthM = Math.hypot(third.x - second.x, third.y - second.y);
  if (widthM <= EPSILON || depthM <= EPSILON) return null;
  const u: Vec2 = { x: (second.x - first.x) / widthM, y: (second.y - first.y) / widthM };
  const v: Vec2 = { x: -u.y, y: u.x };
  return {
    center: polygonCentroid(ordered),
    u,
    v,
    halfWidthM: widthM / 2,
    halfDepthM: depthM / 2,
  };
}

/** Newell normal + polygon area for a 3D planar polygon. */
function polygonNormalAndArea(vertices: Vec3[]): { normal: Vec3; areaM2: number } {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let index = 0; index < vertices.length; index += 1) {
    const a = vertices[index]!;
    const b = vertices[(index + 1) % vertices.length]!;
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  const magnitude = Math.hypot(nx, ny, nz);
  if (magnitude <= EPSILON) return { normal: { x: 0, y: 0, z: 1 }, areaM2: 0 };
  return {
    normal: { x: nx / magnitude, y: ny / magnitude, z: nz / magnitude },
    areaM2: magnitude / 2,
  };
}

function makeFace(
  key: string,
  kind: RoofFaceKind,
  rawVertices: Vec3[],
  outwardHint: Vec3,
): RoofFace {
  const raw = polygonNormalAndArea(rawVertices);
  const hint = normalize3(outwardHint);
  let vertices = [...rawVertices];
  let normal = raw.normal;
  if (raw.areaM2 <= EPSILON) {
    normal = hint;
  } else if (dot3(normal, hint) < 0) {
    vertices = [...vertices].reverse();
    normal = scale3(normal, -1);
  }
  const center = scale3(
    vertices.reduce((sum, point) => add3(sum, point), { x: 0, y: 0, z: 0 }),
    1 / vertices.length,
  );
  const projected = vertices.map((point) => ({ x: point.x, y: point.y }));
  const rawPlanArea = Math.abs(signedPolygonArea(projected));
  return {
    key,
    kind,
    vertices,
    normal: normalize3(normal),
    center,
    surfaceAreaM2: raw.areaM2,
    planAreaM2: rawPlanArea <= EPSILON ? 0 : rawPlanArea,
  };
}

function uniquePoints(points: Vec3[]): Vec3[] {
  const seen = new Set<string>();
  const unique: Vec3[] = [];
  for (const point of points) {
    const key = `${point.x.toFixed(6)},${point.y.toFixed(6)},${point.z.toFixed(6)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(point);
  }
  return unique;
}

function localPoint(frame: RectFrame, r: Vec2, s: Vec2, alongR: number, alongS: number, z: number): Vec3 {
  return {
    x: frame.center.x + r.x * alongR + s.x * alongS,
    y: frame.center.y + r.y * alongR + s.y * alongS,
    z,
  };
}

/**
 * Pure roof geometry for a rectangular building footprint.
 * The footprint is expected counter-clockwise (what footprintPolygon returns).
 */
export function buildingRoofGeometry(
  footprint: Vec2[],
  wallHeightM: number,
  style?: BuildingStyle,
): RoofGeometry {
  const resolved = resolveBuildingStyle(style);
  const eaveHeightM = Number.isFinite(wallHeightM) ? Math.max(0, wallHeightM) : 0;
  const basePitch =
    resolved.roof === 'flat' ? 0 : clampRoofPitch(resolved.pitchDeg || defaultPitchForRoof(resolved.roof));
  const frame = rectangleFrame(footprint);
  if (!frame) {
    return {
      roof: resolved.roof,
      pitchDeg: basePitch,
      eaveHeightM,
      riseM: 0,
      topHeightM: eaveHeightM,
      faces: [],
      points: [],
      ridgeLine: null,
      footprintAreaM2: 0,
    };
  }
  const footprintAreaM2 = frame.halfWidthM * 2 * frame.halfDepthM * 2;

  if (resolved.roof === 'flat') {
    const topVertices = footprint.map((point) => ({ x: point.x, y: point.y, z: eaveHeightM }));
    const face = makeFace('flat-top', 'flat', topVertices, { x: 0, y: 0, z: 1 });
    return {
      roof: 'flat',
      pitchDeg: 0,
      eaveHeightM,
      riseM: 0,
      topHeightM: eaveHeightM,
      faces: [face],
      points: uniquePoints(topVertices),
      ridgeLine: null,
      footprintAreaM2,
    };
  }

  if (resolved.roof === 'gable') {
    const useWidthAxis =
      resolved.ridge === 'short'
        ? frame.halfWidthM <= frame.halfDepthM
        : frame.halfWidthM >= frame.halfDepthM;
    const r: Vec2 = useWidthAxis ? frame.u : frame.v;
    const s: Vec2 = useWidthAxis ? frame.v : { x: -frame.u.x, y: -frame.u.y };
    const ridgeHalfM = useWidthAxis ? frame.halfWidthM : frame.halfDepthM;
    const spanHalfM = useWidthAxis ? frame.halfDepthM : frame.halfWidthM;
    const riseM = roofRiseForSpan(spanHalfM * 2, basePitch);
    const topZ = eaveHeightM + riseM;
    const point = (alongR: number, alongS: number, z: number) =>
      localPoint(frame, r, s, alongR, alongS, z);

    const eaveA = point(-ridgeHalfM, -spanHalfM, eaveHeightM);
    const eaveB = point(ridgeHalfM, -spanHalfM, eaveHeightM);
    const eaveC = point(ridgeHalfM, spanHalfM, eaveHeightM);
    const eaveD = point(-ridgeHalfM, spanHalfM, eaveHeightM);
    const ridgeA = point(-ridgeHalfM, 0, topZ);
    const ridgeB = point(ridgeHalfM, 0, topZ);

    const faces: RoofFace[] = [
      makeFace('slope-s-plus', 'slope', [eaveD, eaveC, ridgeB, ridgeA], { x: s.x, y: s.y, z: 1 }),
      makeFace('slope-s-minus', 'slope', [eaveA, eaveB, ridgeB, ridgeA], { x: -s.x, y: -s.y, z: 1 }),
      makeFace('gable-r-minus', 'gable', [eaveA, eaveD, ridgeA], { x: -r.x, y: -r.y, z: 0 }),
      makeFace('gable-r-plus', 'gable', [eaveB, eaveC, ridgeB], { x: r.x, y: r.y, z: 0 }),
    ];
    return {
      roof: 'gable',
      pitchDeg: basePitch,
      eaveHeightM,
      riseM,
      topHeightM: topZ,
      faces,
      points: uniquePoints([eaveA, eaveB, eaveC, eaveD, ridgeA, ridgeB]),
      ridgeLine: { start: ridgeA, end: ridgeB },
      footprintAreaM2,
    };
  }

  // Hip roof: ridge follows the longer footprint axis; a square footprint gets a zero-length ridge (apex).
  const longAlongWidth = frame.halfWidthM >= frame.halfDepthM;
  const r: Vec2 = longAlongWidth ? frame.u : frame.v;
  const s: Vec2 = longAlongWidth ? frame.v : { x: -frame.u.x, y: -frame.u.y };
  const ridgeHalfM = longAlongWidth ? frame.halfWidthM : frame.halfDepthM;
  const spanHalfM = longAlongWidth ? frame.halfDepthM : frame.halfWidthM;
  const riseM = roofRiseForSpan(spanHalfM * 2, basePitch);
  const topZ = eaveHeightM + riseM;
  const point = (alongR: number, alongS: number, z: number) =>
    localPoint(frame, r, s, alongR, alongS, z);

  const eaveA = point(-ridgeHalfM, -spanHalfM, eaveHeightM);
  const eaveB = point(ridgeHalfM, -spanHalfM, eaveHeightM);
  const eaveC = point(ridgeHalfM, spanHalfM, eaveHeightM);
  const eaveD = point(-ridgeHalfM, spanHalfM, eaveHeightM);
  const hipHalfRidgeM = Math.max(0, ridgeHalfM - spanHalfM);
  const ridgeA = point(-hipHalfRidgeM, 0, topZ);
  const ridgeB = point(hipHalfRidgeM, 0, topZ);

  const faces: RoofFace[] = [];
  if (hipHalfRidgeM <= EPSILON) {
    // Square footprint: all four roof planes meet at one apex without dividing by the zero ridge length.
    const apex = ridgeA;
    faces.push(
      makeFace('slope-s-plus', 'slope', [eaveD, eaveC, apex], { x: s.x, y: s.y, z: 1 }),
      makeFace('slope-s-minus', 'slope', [eaveA, eaveB, apex], { x: -s.x, y: -s.y, z: 1 }),
      makeFace('hip-end-r-plus', 'slope', [eaveB, eaveC, apex], { x: r.x, y: r.y, z: 1 }),
      makeFace('hip-end-r-minus', 'slope', [eaveA, eaveD, apex], { x: -r.x, y: -r.y, z: 1 }),
    );
  } else {
    faces.push(
      makeFace('slope-s-plus', 'slope', [eaveD, eaveC, ridgeB, ridgeA], { x: s.x, y: s.y, z: 1 }),
      makeFace('slope-s-minus', 'slope', [eaveA, eaveB, ridgeB, ridgeA], { x: -s.x, y: -s.y, z: 1 }),
      makeFace('hip-end-r-plus', 'slope', [eaveB, eaveC, ridgeB], { x: r.x, y: r.y, z: 1 }),
      makeFace('hip-end-r-minus', 'slope', [eaveA, eaveD, ridgeA], { x: -r.x, y: -r.y, z: 1 }),
    );
  }
  return {
    roof: 'hip',
    pitchDeg: basePitch,
    eaveHeightM,
    riseM,
    topHeightM: topZ,
    faces,
    points: uniquePoints([eaveA, eaveB, eaveC, eaveD, ridgeA, ridgeB]),
    ridgeLine: { start: ridgeA, end: ridgeB },
    footprintAreaM2,
  };
}

export type { RidgeDirection };
