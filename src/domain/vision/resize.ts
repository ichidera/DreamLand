import type { Vec2 } from '../geometry/vec';
import { fenceEndpoints } from './footprint';
import {
  MIN_ITEM_SIZE_M,
  roundPosition,
  type LineItem,
  type RectItem,
  type VisionItem,
  type VisionItemPatch,
} from './types';

export type ResizeHandle =
  | { type: 'rect-corner'; key: string; sx: -1 | 1; sy: -1 | 1 }
  | { type: 'circle-radius' }
  | { type: 'fence-end'; end: 0 | 1 };

export interface ResizeHandleVisual {
  key: string;
  handle: ResizeHandle;
  /** World position in metres where the handle sits. */
  point: Vec2;
}

const RECT_CORNERS: ReadonlyArray<{ key: string; sx: -1 | 1; sy: -1 | 1 }> = [
  { key: 'corner-sw', sx: -1, sy: -1 },
  { key: 'corner-se', sx: 1, sy: -1 },
  { key: 'corner-ne', sx: 1, sy: 1 },
  { key: 'corner-nw', sx: -1, sy: 1 },
];

/** World-space handle positions for the selected item in the flat view. */
export function resizeHandlesFor(item: VisionItem): ResizeHandleVisual[] {
  if (item.shape === 'line') {
    const [start, end] = fenceEndpoints(item);
    return [
      { key: 'end-0', handle: { type: 'fence-end', end: 0 }, point: start },
      { key: 'end-1', handle: { type: 'fence-end', end: 1 }, point: end },
    ];
  }
  if (item.shape === 'circle') {
    return [
      {
        key: 'radius',
        handle: { type: 'circle-radius' },
        point: { x: item.x + item.diameterM / 2, y: item.y },
      },
    ];
  }
  const radians = (item.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const halfWidth = item.widthM / 2;
  const halfDepth = item.depthM / 2;
  return RECT_CORNERS.map(({ key, sx, sy }) => {
    const lx = sx * halfWidth;
    const ly = sy * halfDepth;
    return {
      key,
      handle: { type: 'rect-corner', key, sx, sy },
      point: { x: item.x + lx * cos - ly * sin, y: item.y + lx * sin + ly * cos },
    };
  });
}

export function normalizeDegrees(value: number): number {
  let next = value % 360;
  if (next <= -180) next += 360;
  if (next > 180) next -= 360;
  return next;
}

/**
 * Patch for dragging a resize handle from a snapshot of the item at drag start.
 * Rects keep the opposite corner fixed and respect rotation; circles resize from the
 * centre; fences move the dragged endpoint while keeping the other end fixed.
 */
export function resizePatchFromDrag(
  item: VisionItem,
  handle: ResizeHandle,
  deltaWorld: Vec2,
): VisionItemPatch {
  if (item.shape === 'line' && handle.type === 'fence-end') {
    return dragFenceEnd(item, handle.end, deltaWorld);
  }
  if (item.shape === 'circle' && handle.type === 'circle-radius') {
    const startX = item.diameterM / 2 + deltaWorld.x;
    const startY = deltaWorld.y;
    const diameterM = Math.max(Math.hypot(startX, startY) * 2, MIN_ITEM_SIZE_M);
    return { diameterM: roundPosition(diameterM) };
  }
  if (item.shape === 'rect' && handle.type === 'rect-corner') {
    return dragRectCorner(item, handle.sx, handle.sy, deltaWorld);
  }
  return {};
}

function dragRectCorner(
  item: RectItem,
  sx: -1 | 1,
  sy: -1 | 1,
  deltaWorld: Vec2,
): VisionItemPatch {
  const radians = (item.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  // Rotate the pointer delta into the rectangle's unrotated local frame.
  const localDx = deltaWorld.x * cos + deltaWorld.y * sin;
  const localDy = -deltaWorld.x * sin + deltaWorld.y * cos;
  const widthM = Math.max(item.widthM + sx * localDx, MIN_ITEM_SIZE_M);
  const depthM = Math.max(item.depthM + sy * localDy, MIN_ITEM_SIZE_M);
  // Keeping the opposite corner fixed shifts the centre by half the size change.
  const shiftLocalX = (sx * (widthM - item.widthM)) / 2;
  const shiftLocalY = (sy * (depthM - item.depthM)) / 2;
  const shiftWorldX = shiftLocalX * cos - shiftLocalY * sin;
  const shiftWorldY = shiftLocalX * sin + shiftLocalY * cos;
  return {
    widthM: roundPosition(widthM),
    depthM: roundPosition(depthM),
    x: roundPosition(item.x + shiftWorldX),
    y: roundPosition(item.y + shiftWorldY),
  };
}

function dragFenceEnd(item: LineItem, end: 0 | 1, deltaWorld: Vec2): VisionItemPatch {
  const [oldStart, oldEnd] = fenceEndpoints(item);
  let start = end === 0 ? { x: oldStart.x + deltaWorld.x, y: oldStart.y + deltaWorld.y } : oldStart;
  let finish = end === 1 ? { x: oldEnd.x + deltaWorld.x, y: oldEnd.y + deltaWorld.y } : oldEnd;
  let dx = finish.x - start.x;
  let dy = finish.y - start.y;
  const rawLength = Math.hypot(dx, dy);
  if (rawLength < MIN_ITEM_SIZE_M) {
    const fallback = (item.rotationDeg * Math.PI) / 180;
    const ux = rawLength > 1e-9 ? dx / rawLength : Math.cos(fallback);
    const uy = rawLength > 1e-9 ? dy / rawLength : Math.sin(fallback);
    if (end === 1) {
      finish = { x: start.x + ux * MIN_ITEM_SIZE_M, y: start.y + uy * MIN_ITEM_SIZE_M };
    } else {
      start = { x: finish.x - ux * MIN_ITEM_SIZE_M, y: finish.y - uy * MIN_ITEM_SIZE_M };
    }
    dx = finish.x - start.x;
    dy = finish.y - start.y;
  }
  const lengthM = Math.max(Math.hypot(dx, dy), MIN_ITEM_SIZE_M);
  const rotationDeg = normalizeDegrees((Math.atan2(dy, dx) * 180) / Math.PI);
  return {
    x: roundPosition((start.x + finish.x) / 2),
    y: roundPosition((start.y + finish.y) / 2),
    lengthM: roundPosition(lengthM),
    rotationDeg: roundPosition(rotationDeg),
  };
}
