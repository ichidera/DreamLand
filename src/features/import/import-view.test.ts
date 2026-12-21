import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IMPORT_VIEW,
  MAX_IMPORT_ZOOM,
  MIN_IMPORT_ZOOM,
  clampImportZoom,
  panImportView,
  selectionBoxFromPoints,
  tapSelectionBox,
  zoomImportViewAt,
} from './import-view';

describe('import photo view', () => {
  it('clamps zoom between fit and the maximum', () => {
    expect(clampImportZoom(0.2)).toBe(MIN_IMPORT_ZOOM);
    expect(clampImportZoom(50)).toBe(MAX_IMPORT_ZOOM);
    expect(clampImportZoom(2.5)).toBe(2.5);
    expect(clampImportZoom(Number.NaN)).toBe(1);
  });

  it('keeps the anchor point fixed while zooming', () => {
    const state = { zoom: 1, panX: 0, panY: 0 };
    const anchorX = 120;
    const anchorY = -40;
    const zoomed = zoomImportViewAt(state, 2, anchorX, anchorY);
    expect(zoomed.zoom).toBe(2);
    // Point under the anchor before zoom: (anchor - pan)/zoom = (120,-40).
    // After zoom it must stay at the anchor: pan + point*zoom = anchor.
    expect(zoomed.panX + (anchorX / 1) * zoomed.zoom).toBeCloseTo(anchorX);
    expect(zoomed.panY + (anchorY / 1) * zoomed.zoom).toBeCloseTo(anchorY);
  });

  it('pans by screen pixels and does not change zoom', () => {
    const panned = panImportView({ zoom: 2, panX: 10, panY: -5 }, 30, 15);
    expect(panned).toEqual({ zoom: 2, panX: 40, panY: 10 });
  });

  it('returns the same state for a no-op zoom', () => {
    const state = { ...DEFAULT_IMPORT_VIEW };
    expect(zoomImportViewAt(state, 1, 30, 30)).toBe(state);
  });

  it('normalises and clamps a drag selection regardless of drag direction', () => {
    expect(selectionBoxFromPoints({ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.1 })).toEqual({
      x0: 0.2,
      y0: 0.1,
      x1: 0.8,
      y1: 0.9,
    });
    expect(selectionBoxFromPoints({ x: -0.2, y: 0.4 }, { x: 0.3, y: 1.4 })).toEqual({
      x0: 0,
      y0: 0.4,
      x1: 0.3,
      y1: 1,
    });
  });

  it('creates a bounded tap box around the tapped point', () => {
    const centre = tapSelectionBox({ x: 0.5, y: 0.5 }, 1600, 1200);
    expect((centre.x0 + centre.x1) / 2).toBeCloseTo(0.5);
    expect((centre.y0 + centre.y1) / 2).toBeCloseTo(0.5);
    expect(centre.x1 - centre.x0).toBeLessThanOrEqual(0.24);
    expect(centre.y1 - centre.y0).toBeGreaterThanOrEqual(0.022);

    const corner = tapSelectionBox({ x: 0, y: 0 }, 400, 300);
    expect(corner.x0).toBe(0);
    expect(corner.y0).toBe(0);
    expect(corner.x1).toBeLessThanOrEqual(0.24);
    expect(corner.y1).toBeLessThanOrEqual(0.08);
  });
});
