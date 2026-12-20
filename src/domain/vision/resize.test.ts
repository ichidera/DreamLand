import { describe, expect, it } from 'vitest';
import { fenceEndpoints, footprintPolygon } from './footprint';
import { resizeHandlesFor, resizePatchFromDrag } from './resize';
import { applyItemPatch, createItem, MIN_ITEM_SIZE_M, type CircleItem, type LineItem, type RectItem } from './types';

describe('resizeHandlesFor', () => {
  it('exposes four corners for rectangles, one radius for circles and two ends for fences', () => {
    expect(resizeHandlesFor(createItem('building', 'm', { x: 0, y: 0 }, 'House')).map((h) => h.key)).toEqual([
      'corner-sw',
      'corner-se',
      'corner-ne',
      'corner-nw',
    ]);
    expect(resizeHandlesFor(createItem('tree', 'm', { x: 0, y: 0 }, 'Tree')).map((h) => h.key)).toEqual([
      'radius',
    ]);
    expect(resizeHandlesFor(createItem('fence', 'm', { x: 0, y: 0 }, 'Fence')).map((h) => h.key)).toEqual([
      'end-0',
      'end-1',
    ]);
  });

  it('places rectangle corner handles respecting rotation', () => {
    const house: RectItem = {
      ...(createItem('building', 'm', { x: 10, y: 20 }, 'House') as RectItem),
      widthM: 8,
      depthM: 4,
      rotationDeg: 90,
    };
    const handles = resizeHandlesFor(house);
    const ne = handles.find((handle) => handle.key === 'corner-ne')!;
    expect(ne.point.x).toBeCloseTo(8, 9);
    expect(ne.point.y).toBeCloseTo(24, 9);
  });
});

describe('resizePatchFromDrag', () => {
  it('resizes a rectangle from a corner while keeping the opposite corner fixed', () => {
    const house: RectItem = {
      ...(createItem('building', 'm', { x: 10, y: 10 }, 'House') as RectItem),
      widthM: 8,
      depthM: 6,
      rotationDeg: 0,
    };
    const handle = resizeHandlesFor(house).find((item) => item.key === 'corner-ne')!.handle;
    const patch = resizePatchFromDrag(house, handle, { x: 2, y: 1 });
    const resized = applyItemPatch(house, patch) as RectItem;
    expect(resized).toMatchObject({ widthM: 10, depthM: 7, x: 11, y: 10.5 });
    const footprint = footprintPolygon(resized);
    expect(Math.min(...footprint.map((p) => p.x))).toBeCloseTo(6, 9);
    expect(Math.min(...footprint.map((p) => p.y))).toBeCloseTo(7, 9);
  });

  it('respects rotation when dragging a corner', () => {
    const house: RectItem = {
      ...(createItem('building', 'm', { x: 10, y: 10 }, 'House') as RectItem),
      widthM: 8,
      depthM: 4,
      rotationDeg: 90,
    };
    const handle = resizeHandlesFor(house).find((item) => item.key === 'corner-ne')!.handle;
    const patch = resizePatchFromDrag(house, handle, { x: 0, y: 1 });
    const resized = applyItemPatch(house, patch) as RectItem;
    expect(resized).toMatchObject({ widthM: 9, depthM: 4, x: 10, y: 10.5 });
    // The opposite (north-west in local space) corner stays at world (8, 6).
    const footprint = footprintPolygon(resized);
    expect(footprint.some((p) => Math.hypot(p.x - 8, p.y - 6) < 1e-6)).toBe(true);
  });

  it('clamps a rectangle at the minimum size instead of flipping it', () => {
    const house: RectItem = {
      ...(createItem('building', 'm', { x: 0, y: 0 }, 'House') as RectItem),
      widthM: 4,
      depthM: 4,
      rotationDeg: 0,
    };
    const handle = resizeHandlesFor(house).find((item) => item.key === 'corner-ne')!.handle;
    const resized = applyItemPatch(house, resizePatchFromDrag(house, handle, { x: -20, y: -20 }));
    expect(resized).toMatchObject({
      widthM: MIN_ITEM_SIZE_M,
      depthM: MIN_ITEM_SIZE_M,
      x: -1.97,
      y: -1.97,
    });
  });

  it('resizes a tree radially from its centre and clamps', () => {
    const tree = createItem('tree', 'm', { x: 5, y: 5 }, 'Tree') as CircleItem; // diameter 4 → radius 2
    const handle = resizeHandlesFor(tree)[0].handle;
    const grown = applyItemPatch(tree, resizePatchFromDrag(tree, handle, { x: 1, y: 1 })) as CircleItem;
    expect(grown).toMatchObject({ x: 5, y: 5 });
    expect(grown.diameterM).toBeCloseTo(2 * Math.sqrt(10), 2);
    const shrunk = applyItemPatch(tree, resizePatchFromDrag(tree, handle, { x: -2, y: 0 })) as CircleItem;
    expect(shrunk.diameterM).toBe(MIN_ITEM_SIZE_M);
  });

  it('drags a fence end while keeping the other endpoint fixed', () => {
    const fence = createItem('fence', 'm', { x: 0, y: 0 }, 'Fence') as LineItem; // length 20, east-west
    const handles = resizeHandlesFor(fence);

    const movedEnd = applyItemPatch(
      fence,
      resizePatchFromDrag(fence, handles[1].handle, { x: 0, y: 10 }),
    ) as LineItem;
    expect(movedEnd.lengthM).toBeCloseTo(Math.hypot(20, 10), 1);
    expect(movedEnd.rotationDeg).toBeCloseTo(26.57, 1);
    expect(movedEnd.x).toBeCloseTo(0, 1);
    expect(movedEnd.y).toBeCloseTo(5, 1);
    const [start, end] = fenceEndpoints(movedEnd);
    expect(start.x).toBeCloseTo(-10, 1);
    expect(start.y).toBeCloseTo(0, 1);
    expect(end.x).toBeCloseTo(10, 1);
    expect(end.y).toBeCloseTo(10, 1);

    const movedStart = applyItemPatch(
      fence,
      resizePatchFromDrag(fence, handles[0].handle, { x: 0, y: 10 }),
    ) as LineItem;
    const [start2, end2] = fenceEndpoints(movedStart);
    expect(start2.x).toBeCloseTo(-10, 1);
    expect(start2.y).toBeCloseTo(10, 1);
    expect(end2.x).toBeCloseTo(10, 1);
    expect(end2.y).toBeCloseTo(0, 1);
  });

  it('clamps a fence at the minimum length without losing its direction', () => {
    const radians = Math.PI / 6;
    const fence: LineItem = {
      ...(createItem('fence', 'm', { x: 0, y: 0 }, 'Fence') as LineItem),
      lengthM: 20,
      rotationDeg: 30,
    };
    const handles = resizeHandlesFor(fence);
    // Almost drag end-1 onto end-0, leaving a 1 mm remnant along the same direction.
    const patch = resizePatchFromDrag(fence, handles[1].handle, {
      x: -20 * Math.cos(radians) + 0.001 * Math.cos(radians),
      y: -20 * Math.sin(radians) + 0.001 * Math.sin(radians),
    });
    const clamped = applyItemPatch(fence, patch) as LineItem;
    expect(clamped.lengthM).toBe(MIN_ITEM_SIZE_M);
    expect(clamped.rotationDeg).toBeCloseTo(30, 1);
  });
});
