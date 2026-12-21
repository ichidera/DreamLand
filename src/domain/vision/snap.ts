import { boundingBox, type Vec2 } from '../geometry/vec';
import { fenceEndpoints, footprintPolygon } from './footprint';
import type { VisionItem } from './types';

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SnapGuides {
  /** World x of the vertical alignment guide, when x snapped. */
  x: number | null;
  /** World y of the horizontal alignment guide, when y snapped. */
  y: number | null;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: SnapGuides;
}

function boundsFromPoints(points: Vec2[]): Bounds {
  const box = boundingBox(points);
  return { minX: box.minX, minY: box.minY, maxX: box.maxX, maxY: box.maxY };
}

/** Axis-aligned world bounds of an item's footprint (or fence line). */
export function itemBounds(item: VisionItem): Bounds {
  if (item.shape === 'line') {
    const [start, end] = fenceEndpoints(item);
    return {
      minX: Math.min(start.x, end.x),
      minY: Math.min(start.y, end.y),
      maxX: Math.max(start.x, end.x),
      maxY: Math.max(start.y, end.y),
    };
  }
  return boundsFromPoints(footprintPolygon(item));
}

function uniqueSorted(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.filter((value, index) => index === 0 || Math.abs(value - sorted[index - 1]) > 1e-6);
}

function collectAxisTargets(axis: 'x' | 'y', plotVertices: Vec2[], otherItems: VisionItem[]): number[] {
  const values: number[] = [];
  if (plotVertices.length > 0) {
    const plotBox = boundsFromPoints(plotVertices);
    values.push(axis === 'x' ? plotBox.minX : plotBox.minY, axis === 'x' ? plotBox.maxX : plotBox.maxY);
    for (const vertex of plotVertices) values.push(axis === 'x' ? vertex.x : vertex.y);
  }
  for (const other of otherItems) {
    const bounds = itemBounds(other);
    if (axis === 'x') {
      values.push(bounds.minX, (bounds.minX + bounds.maxX) / 2, bounds.maxX);
    } else {
      values.push(bounds.minY, (bounds.minY + bounds.maxY) / 2, bounds.maxY);
    }
  }
  return uniqueSorted(values);
}

function bestSnap(
  anchors: number[],
  targets: number[],
  threshold: number,
): { delta: number; guide: number | null } {
  let bestDelta = 0;
  let bestGuide: number | null = null;
  let bestDistance = threshold + 1e-9;
  for (const target of targets) {
    for (const anchor of anchors) {
      const delta = target - anchor;
      const distance = Math.abs(delta);
      if (distance <= threshold && distance < bestDistance) {
        bestDistance = distance;
        bestDelta = delta;
        bestGuide = target;
      }
    }
  }
  return { delta: bestDelta, guide: bestGuide };
}

/**
 * Find a small horizontal/vertical nudge that aligns an item's edges or centre with
 * the plot boundary (its edges and corners) or with another item's edges/centre.
 * `position` is the unsnapped centre where the owner is currently dragging the item.
 */
export function snapItemMove(
  item: VisionItem,
  position: Vec2,
  otherItems: VisionItem[],
  plotVertices: Vec2[],
  thresholdM: number,
): SnapResult {
  const originalBounds = itemBounds(item);
  const movedBounds: Bounds = {
    minX: originalBounds.minX + (position.x - item.x),
    maxX: originalBounds.maxX + (position.x - item.x),
    minY: originalBounds.minY + (position.y - item.y),
    maxY: originalBounds.maxY + (position.y - item.y),
  };
  const xAnchors = [movedBounds.minX, (movedBounds.minX + movedBounds.maxX) / 2, movedBounds.maxX];
  const yAnchors = [movedBounds.minY, (movedBounds.minY + movedBounds.maxY) / 2, movedBounds.maxY];
  const xTargets = collectAxisTargets('x', plotVertices, otherItems);
  const yTargets = collectAxisTargets('y', plotVertices, otherItems);
  const snapX = bestSnap(xAnchors, xTargets, thresholdM);
  const snapY = bestSnap(yAnchors, yTargets, thresholdM);
  return {
    dx: snapX.delta,
    dy: snapY.delta,
    guides: { x: snapX.guide, y: snapY.guide },
  };
}
