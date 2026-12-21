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

/** Workspace zoom range relative to the fitted plot (1 = fit). */
export const MIN_CANVAS_ZOOM = 0.5;
export const MAX_CANVAS_ZOOM = 8;
export const ZOOM_STEP = 1.25;

export interface CanvasViewState {
  /** Relative to the fitted base transform; 1 is the fitted view. */
  zoom: number;
  /** Screen-pixel pan offset from the centre-scaled fitted view. */
  panX: number;
  panY: number;
}

export const DEFAULT_CANVAS_VIEW: CanvasViewState = { zoom: 1, panX: 0, panY: 0 };

export function clampCanvasZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, zoom));
}

/**
 * Apply zoom and pan on top of a fitted base transform. Zooming scales around
 * the viewport centre so the fitted plot stays centred until the owner pans.
 */
export function applyCanvasView(base: ViewTransform, state: CanvasViewState): ViewTransform {
  const zoom = clampCanvasZoom(state.zoom);
  const centreX = base.width / 2;
  const centreY = base.height / 2;
  return {
    scale: base.scale * zoom,
    originX: centreX - (centreX - base.originX) * zoom + state.panX,
    originY: centreY - (centreY - base.originY) * zoom + state.panY,
    width: base.width,
    height: base.height,
  };
}

export function panCanvasView(state: CanvasViewState, dx: number, dy: number): CanvasViewState {
  return { ...state, panX: state.panX + dx, panY: state.panY + dy };
}

/**
 * Zoom to `nextZoom` while keeping the world point under `anchor` (screen
 * pixels in the canvas) fixed — the behaviour expected from wheel/pinch zoom.
 */
export function zoomCanvasViewAt(
  base: ViewTransform,
  state: CanvasViewState,
  nextZoom: number,
  anchor: Vec2,
): CanvasViewState {
  const zoom = clampCanvasZoom(nextZoom);
  const current = applyCanvasView(base, state);
  const worldAtAnchor = screenToWorld(current, anchor);
  const zoomed = applyCanvasView(base, { ...state, zoom });
  const after = worldToScreen(zoomed, worldAtAnchor);
  return {
    zoom,
    panX: state.panX + (anchor.x - after.x),
    panY: state.panY + (anchor.y - after.y),
  };
}
