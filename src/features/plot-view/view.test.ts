import { describe, expect, it } from 'vitest';
import {
  applyCanvasView,
  clampCanvasZoom,
  DEFAULT_CANVAS_VIEW,
  fitView,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  panCanvasView,
  screenToWorld,
  worldToScreen,
  zoomCanvasViewAt,
} from './view';

const plot = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 50 },
  { x: 0, y: 50 },
];
const base = fitView(plot, 500, 300, 50);

describe('canvas view zoom and pan', () => {
  it('returns the fitted transform unchanged at the default view', () => {
    expect(applyCanvasView(base, DEFAULT_CANVAS_VIEW)).toEqual(base);
  });

  it('clamps zoom to the supported range', () => {
    expect(clampCanvasZoom(0.01)).toBe(MIN_CANVAS_ZOOM);
    expect(clampCanvasZoom(100)).toBe(MAX_CANVAS_ZOOM);
    expect(clampCanvasZoom(Number.NaN)).toBe(1);
  });

  it('scales around the viewport centre when no pan is applied', () => {
    const zoomed = applyCanvasView(base, { zoom: 2, panX: 0, panY: 0 });
    expect(zoomed.scale).toBeCloseTo(base.scale * 2, 10);
    const centre = { x: base.width / 2, y: base.height / 2 };
    expect(worldToScreen(zoomed, screenToWorld(base, centre))).toEqual(centre);
  });

  it('keeps the world point under the anchor fixed when zooming at a point', () => {
    const anchor = { x: 180, y: 210 };
    const worldBefore = screenToWorld(applyCanvasView(base, DEFAULT_CANVAS_VIEW), anchor);
    const next = zoomCanvasViewAt(base, DEFAULT_CANVAS_VIEW, 2.5, anchor);
    const screenAfter = worldToScreen(applyCanvasView(base, next), worldBefore);
    expect(screenAfter.x).toBeCloseTo(anchor.x, 8);
    expect(screenAfter.y).toBeCloseTo(anchor.y, 8);
  });

  it('respects the zoom limit while anchoring', () => {
    const next = zoomCanvasViewAt(base, { zoom: 7, panX: 10, panY: -20 }, 50, { x: 250, y: 150 });
    expect(next.zoom).toBe(MAX_CANVAS_ZOOM);
  });

  it('pans the transform by the screen delta', () => {
    const start = { zoom: 1.5, panX: 4, panY: -6 };
    const next = panCanvasView(start, 12, 9);
    expect(next).toEqual({ zoom: 1.5, panX: 16, panY: 3 });
    const before = worldToScreen(applyCanvasView(base, start), { x: 20, y: 10 });
    const after = worldToScreen(applyCanvasView(base, next), { x: 20, y: 10 });
    expect(after.x - before.x).toBeCloseTo(12, 10);
    expect(after.y - before.y).toBeCloseTo(9, 10);
  });
});
