import { clampNormalizedBox } from '../../domain/survey/import/crop';
import type { NormalizedBox } from '../../domain/survey/import/candidates';

/**
 * Zoom, pan and box-selection maths for the import photo stage.
 * The stage fits the image at 100%; zoom and pan are screen-pixel offsets
 * around the centre of the viewport.
 */
export const MIN_IMPORT_ZOOM = 1;
export const MAX_IMPORT_ZOOM = 8;
export const IMPORT_ZOOM_STEP = 1.25;
const TAP_BOX_SOURCE_WIDTH_PX = 150;
const TAP_BOX_SOURCE_HEIGHT_PX = 48;
const TAP_BOX_MIN_WIDTH_FRACTION = 0.08;
const TAP_BOX_MAX_WIDTH_FRACTION = 0.24;
const TAP_BOX_MIN_HEIGHT_FRACTION = 0.022;
const TAP_BOX_MAX_HEIGHT_FRACTION = 0.08;
const SELECTION_EPSILON = 0.0001;

export interface ImportViewState {
  zoom: number;
  panX: number;
  panY: number;
}

export type ImportRotation = 0 | 90 | 180 | 270;

export const DEFAULT_IMPORT_VIEW: ImportViewState = { zoom: 1, panX: 0, panY: 0 };

export function clampImportZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_IMPORT_ZOOM, Math.max(MIN_IMPORT_ZOOM, zoom));
}

export function clampFraction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/** Zoom around an anchor point measured from the viewport centre. */
export function zoomImportViewAt(
  state: ImportViewState,
  nextZoom: number,
  anchorX: number,
  anchorY: number,
): ImportViewState {
  const currentZoom = clampImportZoom(state.zoom);
  const zoom = clampImportZoom(nextZoom);
  if (zoom === currentZoom) return state;
  const ratio = zoom / currentZoom;
  return {
    zoom,
    panX: anchorX - (anchorX - state.panX) * ratio,
    panY: anchorY - (anchorY - state.panY) * ratio,
  };
}

export function panImportView(state: ImportViewState, dx: number, dy: number): ImportViewState {
  return { ...state, panX: state.panX + dx, panY: state.panY + dy };
}

/** Build a clamped normalised selection box from two normalised corners. */
export function selectionBoxFromPoints(a: { x: number; y: number }, b: { x: number; y: number }): NormalizedBox {
  return clampNormalizedBox({ x0: a.x, y0: a.y, x1: b.x, y1: b.y });
}

export function isUsableSelectionBox(box: NormalizedBox): boolean {
  const clamped = clampNormalizedBox(box);
  return clamped.x1 - clamped.x0 > SELECTION_EPSILON && clamped.y1 - clamped.y0 > SELECTION_EPSILON;
}

/** A tap picks a small source-scale box centred on the tapped value. */
export function tapSelectionBox(
  point: { x: number; y: number },
  naturalWidth: number,
  naturalHeight: number,
): NormalizedBox {
  const safeWidth = Math.max(1, naturalWidth);
  const safeHeight = Math.max(1, naturalHeight);
  const width = Math.min(
    TAP_BOX_MAX_WIDTH_FRACTION,
    Math.max(TAP_BOX_MIN_WIDTH_FRACTION, TAP_BOX_SOURCE_WIDTH_PX / safeWidth),
  );
  const height = Math.min(
    TAP_BOX_MAX_HEIGHT_FRACTION,
    Math.max(TAP_BOX_MIN_HEIGHT_FRACTION, TAP_BOX_SOURCE_HEIGHT_PX / safeHeight),
  );
  const x = clampFraction(point.x);
  const y = clampFraction(point.y);
  const x0 = Math.min(1 - width, Math.max(0, x - width / 2));
  const y0 = Math.min(1 - height, Math.max(0, y - height / 2));
  return { x0, y0, x1: Math.min(1, x0 + width), y1: Math.min(1, y0 + height) };
}

export function rotateImportRotation(current: ImportRotation, direction: 'left' | 'right'): ImportRotation {
  const delta = direction === 'right' ? 90 : 270;
  return ((current + delta) % 360) as ImportRotation;
}

function sourcePointToDisplayPoint(point: { x: number; y: number }, rotation: ImportRotation): { x: number; y: number } {
  switch (rotation) {
    case 90:
      return { x: 1 - point.y, y: point.x };
    case 180:
      return { x: 1 - point.x, y: 1 - point.y };
    case 270:
      return { x: point.y, y: 1 - point.x };
    default:
      return point;
  }
}

function displayPointToSourcePoint(point: { x: number; y: number }, rotation: ImportRotation): { x: number; y: number } {
  switch (rotation) {
    case 90:
      return { x: point.y, y: 1 - point.x };
    case 180:
      return { x: 1 - point.x, y: 1 - point.y };
    case 270:
      return { x: 1 - point.y, y: point.x };
    default:
      return point;
  }
}

function transformedBox(
  box: NormalizedBox,
  transform: (point: { x: number; y: number }) => { x: number; y: number },
): NormalizedBox {
  const clamped = clampNormalizedBox(box);
  const corners = [
    transform({ x: clamped.x0, y: clamped.y0 }),
    transform({ x: clamped.x1, y: clamped.y0 }),
    transform({ x: clamped.x1, y: clamped.y1 }),
    transform({ x: clamped.x0, y: clamped.y1 }),
  ];
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  return clampNormalizedBox({
    x0: Math.min(...xs),
    y0: Math.min(...ys),
    x1: Math.max(...xs),
    y1: Math.max(...ys),
  });
}

/** Map a source-normalised box into the rotated display orientation. */
export function sourceBoxToDisplayBox(box: NormalizedBox, rotation: ImportRotation): NormalizedBox {
  return transformedBox(box, (point) => sourcePointToDisplayPoint(point, rotation));
}

/** Map a box drawn in the rotated display orientation back to source coordinates. */
export function displayBoxToSourceBox(box: NormalizedBox, rotation: ImportRotation): NormalizedBox {
  return transformedBox(box, (point) => displayPointToSourcePoint(point, rotation));
}

/** Fit the rotated image inside the viewport without upscaling small photos. */
export function fitImportImageSize(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number,
  rotation: ImportRotation,
): { width: number; height: number } {
  if (!(naturalWidth > 0) || !(naturalHeight > 0) || !(maxWidth > 0) || !(maxHeight > 0)) {
    return { width: 0, height: 0 };
  }
  const swapsAxes = rotation === 90 || rotation === 270;
  const rotatedWidth = swapsAxes ? naturalHeight : naturalWidth;
  const rotatedHeight = swapsAxes ? naturalWidth : naturalHeight;
  const scale = Math.min(1, maxWidth / rotatedWidth, maxHeight / rotatedHeight);
  return {
    width: Math.max(1, Math.round(rotatedWidth * scale)),
    height: Math.max(1, Math.round(rotatedHeight * scale)),
  };
}
