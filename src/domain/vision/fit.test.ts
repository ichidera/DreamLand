import { describe, expect, it } from 'vitest';
import { geometryFromCoordinates } from '../survey/traverse';
import { computeFit } from './fit';
import { createItem, type CircleItem, type LineItem, type RectItem, type VisionItem } from './types';

const rectanglePlot = geometryFromCoordinates([
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 30 },
  { x: 0, y: 30 },
]);

function rect(id: string, x: number, y: number, widthM: number, depthM: number, rotationDeg = 0): RectItem {
  return { id, kind: 'building', shape: 'rect', label: id, x, y, widthM, depthM, rotationDeg };
}

function tree(id: string, x: number, y: number, diameterM: number): CircleItem {
  return { id, kind: 'tree', shape: 'circle', label: id, x, y, diameterM };
}

function fence(id: string, x: number, y: number, lengthM = 20, rotationDeg = 0): LineItem {
  return { id, kind: 'fence', shape: 'line', label: id, x, y, lengthM, rotationDeg };
}

describe('computeFit', () => {
  it('reports an empty plot as 100% open space', () => {
    const fit = computeFit(rectanglePlot, []);
    expect(fit.plotAreaM2).toBeCloseTo(1500, 9);
    expect(fit.usedAreaM2).toBe(0);
    expect(fit.openSpaceAreaM2).toBeCloseTo(1500, 9);
    expect(fit.coveragePct).toBe(0);
    expect(fit.itemsOutside).toEqual([]);
    expect(fit.overlapPairs).toEqual([]);
  });

  it('measures a house that fits fully inside', () => {
    const house = rect('house', 25, 15, 10, 8);
    const fit = computeFit(rectanglePlot, [house]);
    const itemFit = fit.items.house;
    expect(itemFit.placement).toBe('inside');
    expect(itemFit.footprintAreaM2).toBeCloseTo(80, 9);
    expect(itemFit.insideAreaM2).toBeCloseTo(80, 9);
    expect(itemFit.outsideAreaM2).toBeCloseTo(0, 9);
    expect(itemFit.fractionInside).toBeCloseTo(1, 9);
    // Footprint spans x 20…30, y 11…19 → 11 m to the nearest boundary.
    expect(itemFit.clearanceM).toBeCloseTo(11, 9);
    expect(fit.usedAreaM2).toBeCloseTo(80, 9);
    expect(fit.coveragePct).toBeCloseTo((80 / 1500) * 100, 9);
    expect(fit.itemsOutside).toEqual([]);
  });

  it('clips a house that crosses the boundary and reports the inside area', () => {
    const house = rect('house', 48, 15, 10, 8);
    const fit = computeFit(rectanglePlot, [house]);
    const itemFit = fit.items.house;
    expect(itemFit.placement).toBe('crossing');
    expect(itemFit.insideAreaM2).toBeCloseTo(56, 6);
    expect(itemFit.outsideAreaM2).toBeCloseTo(24, 6);
    expect(itemFit.fractionInside).toBeCloseTo(0.7, 6);
    expect(itemFit.clearanceM).toBeNull();
    expect(fit.usedAreaM2).toBeCloseTo(56, 6);
    expect(fit.openSpaceAreaM2).toBeCloseTo(1500 - 56, 6);
    expect(fit.itemsOutside).toEqual(['house']);
  });

  it('reports an item placed entirely outside the plot', () => {
    const house = rect('house', 100, 100, 10, 8);
    const fit = computeFit(rectanglePlot, [house]);
    expect(fit.items.house.placement).toBe('outside');
    expect(fit.items.house.insideAreaM2).toBeCloseTo(0, 9);
    expect(fit.usedAreaM2).toBeCloseTo(0, 9);
    expect(fit.itemsOutside).toEqual(['house']);
  });

  it('measures clearance for a rotated footprint', () => {
    const house = rect('house', 25, 15, 10, 10, 45);
    const fit = computeFit(rectanglePlot, [house]);
    // A 10 × 10 square rotated 45° becomes a diamond reaching 5·√2 ≈ 7.071 m up/down,
    // so the nearest boundary is the y = 0 edge: 15 − 5·√2.
    expect(fit.items.house.placement).toBe('inside');
    expect(fit.items.house.clearanceM).toBeCloseTo(15 - 5 * Math.SQRT2, 6);
  });

  it('detects overlaps and does not double count the shared area', () => {
    const a = rect('a', 10, 15, 10, 8); // x 5…15, y 11…19
    const b = rect('b', 16, 15, 10, 8); // x 11…21, y 11…19 → overlap 4 × 8 = 32
    const fit = computeFit(rectanglePlot, [a, b]);
    expect(fit.overlapPairs).toHaveLength(1);
    expect(fit.overlapPairs[0].areaM2).toBeCloseTo(32, 6);
    expect(fit.items.a.overlappingWith).toEqual(['b']);
    expect(fit.items.b.overlappingWith).toEqual(['a']);
    expect(fit.usedAreaM2).toBeCloseTo(80 + 80 - 32, 6);
    expect(fit.openSpaceAreaM2).toBeCloseTo(1500 - 128, 6);
  });

  it('touching items are not treated as overlapping', () => {
    const a = rect('a', 10, 15, 10, 8); // x 5…15
    const b = rect('b', 20, 15, 10, 8); // x 15…25
    const fit = computeFit(rectanglePlot, [a, b]);
    expect(fit.overlapPairs).toHaveLength(0);
    expect(fit.usedAreaM2).toBeCloseTo(160, 6);
  });

  it('approximates a tree canopy closely and measures its clearance', () => {
    const shade = tree('tree', 25, 15, 4);
    const fit = computeFit(rectanglePlot, [shade]);
    const itemFit = fit.items.tree;
    expect(itemFit.placement).toBe('inside');
    expect(itemFit.footprintAreaM2).toBeCloseTo(Math.PI * 4, 1);
    // Canopy centre is 15 m from the y = 0 and y = 30 edges; minus the 2 m radius.
    expect(itemFit.clearanceM).toBeCloseTo(15 - 2, 1);
  });

  it('handles a concave plot by true area clipping, not bounding boxes', () => {
    // L-shaped plot: 30×10 + 10×20 = 500 m².
    const lShape = geometryFromCoordinates([
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 30, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 30 },
      { x: 0, y: 30 },
    ]);
    expect(lShape.areaM2).toBeCloseTo(500, 9);
    // 8 × 8 building at (8, 8) spans x 4…12, y 4…12; the notch (x>10, y>10) cuts 2×2 = 4 m².
    const house = rect('house', 8, 8, 8, 8);
    const fit = computeFit(lShape, [house]);
    expect(fit.items.house.placement).toBe('crossing');
    expect(fit.items.house.insideAreaM2).toBeCloseTo(60, 6);
    expect(fit.items.house.outsideAreaM2).toBeCloseTo(4, 6);
    expect(fit.usedAreaM2).toBeCloseTo(60, 6);
  });

  it('works with items created from the catalog', () => {
    const unit = 'm' as const;
    const items: VisionItem[] = [
      createItem('building', unit, { x: 15, y: 15 }, 'House'),
      createItem('tree', unit, { x: 35, y: 15 }, 'Tree'),
    ];
    const fit = computeFit(rectanglePlot, items);
    expect(fit.itemsOutside).toEqual([]);
    expect(Object.keys(fit.items)).toHaveLength(2);
    expect(fit.usedAreaM2).toBeGreaterThan(100);
  });

  it('reports land use by kind and keeps lawn as open green space, not built', () => {
    const lawn: RectItem = { ...rect('lawn', 10, 10, 15, 12), kind: 'lawn' }; // 180 m²
    const house = rect('house', 35, 20, 12, 9); // 108 m²
    const pool: RectItem = { ...rect('pool', 10, 25, 8, 4), kind: 'pool' }; // 32 m²
    const fit = computeFit(rectanglePlot, [lawn, house, pool]);
    expect(fit.categoryAreasM2.open).toBeCloseTo(180, 6);
    expect(fit.categoryAreasM2.built).toBeCloseTo(108, 6);
    expect(fit.categoryAreasM2.water).toBeCloseTo(32, 6);
    expect(fit.categoryAreasM2.paved).toBe(0);
    expect(fit.categoryAreasM2.planted).toBe(0);
    expect(fit.usedAreaM2).toBeCloseTo(320, 6);
    expect(fit.openSpaceAreaM2).toBeCloseTo(1500 - 320, 6);
  });

  it('reports a fence inside the plot by length and clearance without adding area', () => {
    const fit = computeFit(rectanglePlot, [fence('fence', 25, 15, 20, 0)]);
    const itemFit = fit.items.fence;
    expect(itemFit.placement).toBe('inside');
    expect(itemFit.footprintAreaM2).toBe(0);
    expect(itemFit.lineLengthM).toBe(20);
    expect(itemFit.fractionInside).toBeCloseTo(1, 9);
    expect(itemFit.clearanceM).toBeCloseTo(15, 9);
    expect(fit.usedAreaM2).toBe(0);
    expect(fit.coveragePct).toBe(0);
    expect(fit.categoryAreasM2).toEqual({ built: 0, paved: 0, planted: 0, water: 0, open: 0 });
    expect(fit.itemsOutside).toEqual([]);
  });

  it('reports the inside fraction of a fence crossing the boundary', () => {
    const fit = computeFit(rectanglePlot, [fence('fence', 45, 15, 20, 0)]); // x 35…55
    expect(fit.items.fence.placement).toBe('crossing');
    expect(fit.items.fence.fractionInside).toBeCloseTo(0.75, 9);
    expect(fit.items.fence.clearanceM).toBeNull();
    expect(fit.itemsOutside).toEqual(['fence']);
    expect(fit.usedAreaM2).toBe(0);
  });

  it('reports a fence wholly outside the plot', () => {
    const fit = computeFit(rectanglePlot, [fence('fence', 100, 15, 20, 0)]);
    expect(fit.items.fence.placement).toBe('outside');
    expect(fit.items.fence.fractionInside).toBe(0);
    expect(fit.itemsOutside).toEqual(['fence']);
  });

  it('never counts fences as overlapping land area', () => {
    const crossing = fence('fence-a', 25, 15, 20, 0);
    const other = fence('fence-b', 25, 15, 20, 90);
    const fit = computeFit(rectanglePlot, [crossing, other]);
    expect(fit.overlapPairs).toEqual([]);
    expect(fit.items['fence-a'].overlappingWith).toEqual([]);
    expect(fit.usedAreaM2).toBe(0);
  });

  it('measures the nearest boundary distance for a fence line', () => {
    // A horizontal segment at y = 3 is 3 m from the y = 0 boundary along its whole length.
    const fit = computeFit(rectanglePlot, [fence('fence', 25, 3, 30, 0)]);
    expect(fit.items.fence.placement).toBe('inside');
    expect(fit.items.fence.clearanceM).toBeCloseTo(3, 9);
  });
});
