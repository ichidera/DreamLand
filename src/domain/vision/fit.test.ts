import { describe, expect, it } from 'vitest';
import { geometryFromCoordinates } from '../survey/traverse';
import { computeFit } from './fit';
import { createItem, type CircleItem, type RectItem, type VisionItem } from './types';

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
});
