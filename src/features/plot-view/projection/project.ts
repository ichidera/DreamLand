import { polygonCentroid } from '../../../domain/geometry/polygon';
import type { Vec2, Vec3 } from '../../../domain/geometry/vec';
import { fitView, type ViewTransform } from '../view';

export type { Vec3 } from '../../../domain/geometry/vec';

export type PlotViewMode = 'flat' | 'perspective';

/** Orbit angles for the 3D illustration camera. */
export interface CameraAngles {
  yawDeg: number;
  pitchDeg: number;
}

export interface OrbitCamera {
  target: Vec3;
  yawDeg: number;
  pitchDeg: number;
  distanceM: number;
  focal: number;
  /** Unit vector from the target toward the camera. */
  direction: Vec3;
  /** Unit camera-right vector; always horizontal. */
  right: Vec3;
  /** Unit camera-up vector. */
  up: Vec3;
}

/**
 * 3D illustration defaults. This view is a camera projection of the same flat world
 * model; flat view stays the single source of truth for placement, fit checks and scale.
 */
export const DEFAULT_CAMERA_ANGLES: CameraAngles = { yawDeg: 35, pitchDeg: 40 };
export const MIN_CAMERA_PITCH_DEG = 10;
export const MAX_CAMERA_PITCH_DEG = 80;
/** Orbit drag sensitivity in degrees per screen pixel. */
export const ORBIT_YAW_DEG_PER_PX = 0.45;
export const ORBIT_PITCH_DEG_PER_PX = 0.3;
/** Camera distance as a multiple of the plot's circumradius. */
export const CAMERA_DISTANCE_FACTOR = 2.7;
const MIN_CAMERA_DISTANCE_M = 30;
const MIN_PLOT_RADIUS_M = 1;
const NEAR_CLIP_M = 0.05;

function wrapDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

export function normalizeCameraAngles(angles: CameraAngles): CameraAngles {
  const yawDeg = Number.isFinite(angles.yawDeg) ? wrapDegrees(angles.yawDeg) : DEFAULT_CAMERA_ANGLES.yawDeg;
  const rawPitch = Number.isFinite(angles.pitchDeg) ? angles.pitchDeg : DEFAULT_CAMERA_ANGLES.pitchDeg;
  const pitchDeg = Math.min(MAX_CAMERA_PITCH_DEG, Math.max(MIN_CAMERA_PITCH_DEG, rawPitch));
  return { yawDeg, pitchDeg };
}

/**
 * Build an orbiting perspective camera framed on the plot's centroid. The camera looks
 * down at the ground with no roll; yaw 0 looks from due south toward north.
 */
export function createOrbitCamera(
  plotVertices: Vec2[],
  angles: CameraAngles = DEFAULT_CAMERA_ANGLES,
): OrbitCamera {
  const { yawDeg, pitchDeg } = normalizeCameraAngles(angles);
  const center = polygonCentroid(plotVertices);
  let radius = 0;
  for (const vertex of plotVertices) {
    radius = Math.max(radius, Math.hypot(vertex.x - center.x, vertex.y - center.y));
  }
  const distanceM = Math.max(Math.max(radius, MIN_PLOT_RADIUS_M) * CAMERA_DISTANCE_FACTOR, MIN_CAMERA_DISTANCE_M);
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  return {
    target: { x: center.x, y: center.y, z: 0 },
    yawDeg,
    pitchDeg,
    distanceM,
    // focal = distance keeps scene units close to metres at the target distance.
    focal: distanceM,
    direction: { x: sinYaw * cosPitch, y: -cosYaw * cosPitch, z: sinPitch },
    right: { x: cosYaw, y: sinYaw, z: 0 },
    up: { x: -sinYaw * sinPitch, y: cosYaw * sinPitch, z: cosPitch },
  };
}

/** View-space depth of a world point; larger values are farther from the camera. */
export function cameraDepth(camera: OrbitCamera, point: Vec3): number {
  const rx = point.x - camera.target.x;
  const ry = point.y - camera.target.y;
  const rz = point.z - camera.target.z;
  return (
    camera.distanceM -
    (rx * camera.direction.x + ry * camera.direction.y + rz * camera.direction.z)
  );
}

/** World-space eye point of the orbit camera. */
export function cameraPosition(camera: OrbitCamera): Vec3 {
  return {
    x: camera.target.x + camera.direction.x * camera.distanceM,
    y: camera.target.y + camera.direction.y * camera.distanceM,
    z: camera.target.z + camera.direction.z * camera.distanceM,
  };
}

/** Ground-plane depth of a plan point (z = 0); larger values are farther away. */
export function depthOf(camera: OrbitCamera, point: Vec2): number {
  return cameraDepth(camera, { x: point.x, y: point.y, z: 0 });
}

/** Project a world point (metres) into the 2D scene's y-up coordinates. */
export function projectWorld(camera: OrbitCamera, point: Vec3): Vec2 {
  const rx = point.x - camera.target.x;
  const ry = point.y - camera.target.y;
  const rz = point.z - camera.target.z;
  const xCam =
    rx * camera.right.x + ry * camera.right.y + rz * camera.right.z;
  const yCam = rx * camera.up.x + ry * camera.up.y + rz * camera.up.z;
  const depth = Math.max(cameraDepth(camera, point), NEAR_CLIP_M);
  const factor = camera.focal / depth;
  return { x: xCam * factor, y: yCam * factor };
}

/** Ground-plane point (z = 0) projected into the 2D scene's y-up coordinates. */
export function projectGround(camera: OrbitCamera, point: Vec2): Vec2 {
  return projectWorld(camera, { x: point.x, y: point.y, z: 0 });
}

/** Scene units per metre at a world point (multiply by the view scale for pixels). */
export function projectedScaleAt(camera: OrbitCamera, point: Vec3): number {
  return camera.focal / Math.max(cameraDepth(camera, point), NEAR_CLIP_M);
}

/**
 * Inverse of projectGround: where a scene-space point meets the ground plane.
 * Returns null for rays that do not reach the ground in front of the camera.
 */
export function unprojectGround(camera: OrbitCamera, scenePoint: Vec2): Vec2 | null {
  const sx = scenePoint.x / camera.focal;
  const sy = scenePoint.y / camera.focal;
  const direction = camera.direction;
  const up = camera.up;
  const denominator = direction.z - sy * up.z;
  if (denominator <= 1e-6) return null;
  const depth =
    (camera.target.z + camera.distanceM * direction.z) / denominator;
  if (!Number.isFinite(depth) || depth <= NEAR_CLIP_M) return null;
  const xCam = depth * sx;
  const yCam = depth * sy;
  const alongDirection = camera.distanceM - depth;
  return {
    x:
      camera.target.x +
      xCam * camera.right.x +
      yCam * up.x +
      alongDirection * direction.x,
    y:
      camera.target.y +
      xCam * camera.right.y +
      yCam * up.y +
      alongDirection * direction.y,
  };
}

/**
 * Positive when a counter-clockwise footprint edge with this east/north delta faces the
 * camera, i.e. its vertical wall is visible.
 */
export function edgeFacesViewer(
  dx: number,
  dy: number,
  camera: OrbitCamera,
): number {
  // Outward normal of a CCW edge is (dy, -dx).
  return dx * -camera.direction.y + dy * camera.direction.x;
}

/** Apply an orbit drag in screen pixels to the camera angles. */
export function orbitAnglesByDrag(
  angles: CameraAngles,
  dxPx: number,
  dyPx: number,
): CameraAngles {
  return normalizeCameraAngles({
    yawDeg: angles.yawDeg - dxPx * ORBIT_YAW_DEG_PER_PX,
    pitchDeg: angles.pitchDeg - dyPx * ORBIT_PITCH_DEG_PER_PX,
  });
}

/** Fit the projected plot inside a viewport; only the plot drives the fit so dragging doesn't rescale. */
export function fitPerspectiveView(
  plotVertices: Vec2[],
  camera: OrbitCamera,
  width: number,
  height: number,
  padding = 64,
): ViewTransform {
  return fitView(
    plotVertices.map((point) => projectGround(camera, point)),
    width,
    height,
    padding,
  );
}
