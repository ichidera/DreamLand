import { describe, expect, it } from 'vitest';
import { geometryFromCoordinates } from '../../domain/survey/traverse';
import { computeFit } from '../../domain/vision/fit';
import { createItem, type VisionItem } from '../../domain/vision/types';
import {
  buildComparisonRows,
  comparisonDirection,
  formatComparisonDelta,
  formatComparisonValue,
  sharedCompareTransforms,
  snapshotFromFit,
  type LayoutSnapshot,
} from './compare';

const plot = geometryFromCoordinates([
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 30 },
  { x: 0, y: 30 },
]);

function houseAt(x: number, y: number, widthM = 10, depthM = 8): VisionItem {
  const item = createItem('building', 'm', { x, y }, 'House');
  if (item.shape !== 'rect') throw new Error('expected a rect item');
  return { ...item, widthM, depthM };
}

const emptySnapshot: LayoutSnapshot = {
  plotAreaM2: 1500,
  coveragePct: 10,
  coveredAreaM2: 150,
  freeAreaM2: 1350,
  categoryAreasM2: { built: 150, paved: 0, planted: 0, water: 0, open: 0 },
  itemCount: 1,
  notFullyInsideCount: 0,
  overlapCount: 0,
};

const biggerSnapshot: LayoutSnapshot = {
  ...emptySnapshot,
  coveragePct: 18.3,
  coveredAreaM2: 274.5,
  freeAreaM2: 1225.5,
  categoryAreasM2: { built: 150, paved: 0, planted: 40, water: 32, open: 52.5 },
  itemCount: 5,
  notFullyInsideCount: 1,
  overlapCount: 1,
};

describe('layout comparison', () => {
  it('builds a snapshot from fit checks', () => {
    const fit = computeFit(plot, [houseAt(25, 15)]);
    const snapshot = snapshotFromFit(fit, 1);
    expect(snapshot.plotAreaM2).toBeCloseTo(1500, 9);
    expect(snapshot.coveredAreaM2).toBeCloseTo(80, 9);
    expect(snapshot.coveragePct).toBeCloseTo((80 / 1500) * 100, 9);
    expect(snapshot.categoryAreasM2.built).toBeCloseTo(80, 9);
    expect(snapshot.itemCount).toBe(1);
    expect(snapshot.notFullyInsideCount).toBe(0);
    expect(snapshot.overlapCount).toBe(0);
  });

  it('calculates saved-minus-current deltas for coverage and land use', () => {
    const rows = buildComparisonRows(emptySnapshot, biggerSnapshot);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    expect(byKey.get('coverage')?.delta).toBeCloseTo(8.3, 6);
    expect(byKey.get('covered')?.delta).toBeCloseTo(124.5, 6);
    expect(byKey.get('free')?.delta).toBeCloseTo(-124.5, 6);
    expect(byKey.get('category-built')?.delta).toBeCloseTo(0, 6);
    expect(byKey.get('category-planted')?.delta).toBeCloseTo(40, 6);
    expect(byKey.get('category-water')?.delta).toBeCloseTo(32, 6);
    expect(byKey.get('category-open')?.delta).toBeCloseTo(52.5, 6);
    expect(byKey.get('items')?.delta).toBe(4);
    expect(rows.map((row) => row.key)).toContain('category-paved');
  });

  it('formats values and signed deltas by unit', () => {
    expect(formatComparisonValue(12.345, 'area', 'm')).toBe('12.35 m²');
    expect(formatComparisonValue(42.04, 'points', 'm')).toBe('42.0%');
    expect(formatComparisonValue(3, 'count', 'm')).toBe('3');
    expect(formatComparisonDelta(124.5, 'area', 'm')).toBe('+124.50 m²');
    expect(formatComparisonDelta(-124.5, 'area', 'ft')).toContain('−1,340.11');
    expect(formatComparisonDelta(8.3, 'points', 'm')).toBe('+8.3 pts');
    expect(formatComparisonDelta(-0.02, 'points', 'm')).toBe('0.0 pts');
    expect(formatComparisonDelta(0, 'count', 'm')).toBe('0');
    expect(formatComparisonDelta(-2, 'count', 'm')).toBe('−2');
    expect(formatComparisonDelta(3, 'count', 'm')).toBe('+3');
  });

  it('reports direction relative to the display threshold', () => {
    expect(comparisonDirection(0.1, 'points')).toBe('up');
    expect(comparisonDirection(-0.1, 'points')).toBe('down');
    expect(comparisonDirection(0.01, 'points')).toBe('same');
    expect(comparisonDirection(0, 'count')).toBe('same');
    expect(comparisonDirection(1, 'count')).toBe('up');
    expect(comparisonDirection(-1, 'count')).toBe('down');
  });

  it('fits both previews at the same pixels-per-metre scale', () => {
    const bigPlot = geometryFromCoordinates([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]);
    const smallPlot = geometryFromCoordinates([
      { x: 500, y: 500 },
      { x: 550, y: 500 },
      { x: 550, y: 520 },
      { x: 500, y: 520 },
    ]);
    const preview = sharedCompareTransforms(bigPlot.vertices, smallPlot.vertices, 560, 300, 44);
    expect(preview.current.scale).toBeCloseTo(preview.saved.scale, 10);
    // Both plots are centred in their own preview even though their coordinates differ.
    const currentCentre = {
      x: preview.current.originX + 50 * preview.current.scale,
      y: preview.current.originY - 50 * preview.current.scale,
    };
    // geometryFromCoordinates normalises the first corner to the origin, so the
    // 50 × 20 saved plot is centred on (25, 10).
    const savedCentre = {
      x: preview.saved.originX + 25 * preview.saved.scale,
      y: preview.saved.originY - 10 * preview.saved.scale,
    };
    expect(currentCentre.x).toBeCloseTo(280, 8);
    expect(currentCentre.y).toBeCloseTo(150, 8);
    expect(savedCentre.x).toBeCloseTo(280, 8);
    expect(savedCentre.y).toBeCloseTo(150, 8);
  });
});
