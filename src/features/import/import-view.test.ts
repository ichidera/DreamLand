import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IMPORT_VIEW,
  MAX_IMPORT_ZOOM,
  MIN_IMPORT_ZOOM,
  clampImportZoom,
  displayBoxToSourceBox,
  fitImportImageSize,
  panImportView,
  rotateImportRotation,
  selectionBoxFromPoints,
  sourceBoxToDisplayBox,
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

  it('rotates the photo view in quarter turns', () => {
    expect(rotateImportRotation(0, 'right')).toBe(90);
    expect(rotateImportRotation(90, 'right')).toBe(180);
    expect(rotateImportRotation(0, 'left')).toBe(270);
    expect(rotateImportRotation(270, 'left')).toBe(180);
  });

  it('maps boxes between source and rotated display coordinates', () => {
    const source = { x0: 0.1, y0: 0.2, x1: 0.3, y1: 0.6 };
    const display90 = sourceBoxToDisplayBox(source, 90);
    expect(display90.x0).toBeCloseTo(0.4);
    expect(display90.y0).toBeCloseTo(0.1);
    expect(display90.x1).toBeCloseTo(0.8);
    expect(display90.y1).toBeCloseTo(0.3);
    const roundTrip = displayBoxToSourceBox(display90, 90);
    expect(roundTrip.x0).toBeCloseTo(source.x0);
    expect(roundTrip.y0).toBeCloseTo(source.y0);
    expect(roundTrip.x1).toBeCloseTo(source.x1);
    expect(roundTrip.y1).toBeCloseTo(source.y1);

    const display270 = sourceBoxToDisplayBox(source, 270);
    expect(display270.x0).toBeCloseTo(0.2);
    expect(display270.y0).toBeCloseTo(0.7);
    expect(display270.x1).toBeCloseTo(0.6);
    expect(display270.y1).toBeCloseTo(0.9);
    const roundTrip270 = displayBoxToSourceBox(display270, 270);
    expect(roundTrip270.x0).toBeCloseTo(source.x0);
    expect(roundTrip270.y0).toBeCloseTo(source.y0);
    expect(roundTrip270.x1).toBeCloseTo(source.x1);
    expect(roundTrip270.y1).toBeCloseTo(source.y1);
  });

  it('fits the rotated image inside the viewport without upscaling', () => {
    expect(fitImportImageSize(1600, 1200, 800, 600, 0)).toEqual({ width: 800, height: 600 });
    expect(fitImportImageSize(1600, 1200, 800, 700, 90)).toEqual({ width: 525, height: 700 });
    expect(fitImportImageSize(400, 300, 800, 600, 90)).toEqual({ width: 300, height: 400 });
    expect(fitImportImageSize(0, 300, 800, 600, 0)).toEqual({ width: 0, height: 0 });
  });
});
