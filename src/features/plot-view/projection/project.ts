import type { Vec2 } from '../../../domain/geometry/vec';
import { fitView, type ViewTransform } from '../view';

export type PlotViewMode = 'flat' | 'perspective';

/**
 * 2.5D illustration settings. Perspective is a view only: the flat world model stays
 * the single source of truth for placement, fit checks and measurement.
 */
export const PERSPECTIVE_YAW_DEG = 35;
/** Ground depth is squashed relative to sideways distance. */
export const DEPTH_SQUASH = 0.56;
/** Height above ground lifts points on screen (less than full scale so it reads illustrated). */
export const HEIGHT_SCALE = 0.72;

const YAW_RAD = (PERSPECTIVE_YAW_DEG * Math.PI) / 180;
const COS = Math.cos(YAW_RAD);
const SIN = Math.sin(YAW_RAD);

/**
 * Rotate the ground plan around the vertical axis relative to the viewer. World y is
 * north, so the depth axis is d = −x·sin(t) + y·cos(t); larger d is farther away.
 */
export function depthOf(point: Vec2): number {
  return -point.x * SIN + point.y * COS;
}

/** Ground-plane point (z = 0) projected into the 2D scene's y-up coordinates. */
export function projectGround(point: Vec2): Vec2 {
  return {
    x: point.x * COS + point.y * SIN,
    y: depthOf(point) * DEPTH_SQUASH,
  };
}

/** Inverse of projectGround for moving items along the ground plane in perspective. */
export function unprojectGround(point: Vec2): Vec2 {
  const d = point.y / DEPTH_SQUASH;
  return {
    x: point.x * COS - d * SIN,
    y: point.x * SIN + d * COS,
  };
}

/** A world point lifted zM metres above the ground, projected into scene coordinates. */
export function projectPoint(point: Vec2, zM: number): Vec2 {
  const ground = projectGround(point);
  return { x: ground.x, y: ground.y + zM * HEIGHT_SCALE };
}

/**
 * Positive when a counter-clockwise footprint edge with this east/north delta faces the
 * viewer, i.e. its vertical face is visible from the illustrated viewpoint.
 */
export function edgeFacesViewer(dx: number, dy: number): number {
  return dx * COS + dy * SIN;
}

/** Fit the tilted plot inside a viewport; only the plot drives the fit so dragging doesn't rescale. */
export function fitPerspectiveView(
  plotVertices: Vec2[],
  width: number,
  height: number,
  padding = 64,
): ViewTransform {
  return fitView(plotVertices.map(projectGround), width, height, padding);
}
