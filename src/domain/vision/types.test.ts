import { describe, expect, it } from 'vitest';
import {
  applyItemPatch,
  createItem,
  defaultRectSize,
  defaultTreeDiameterM,
  MIN_ITEM_SIZE_M,
  nextItemLabel,
  type VisionItem,
} from './types';

describe('vision item catalog', () => {
  it('uses round metric or foot presets depending on the plot unit', () => {
    expect(defaultRectSize('building', 'm')).toEqual({ widthM: 12, depthM: 9 });
    expect(defaultRectSize('building', 'ft').widthM).toBeCloseTo(40 * 0.3048, 9);
    expect(defaultTreeDiameterM('m')).toBe(4);
    expect(defaultTreeDiameterM('ft')).toBeCloseTo(13 * 0.3048, 9);
  });

  it('numbers duplicate labels per kind', () => {
    const first = createItem('tree', 'm', { x: 0, y: 0 }, 'Tree');
    expect(nextItemLabel('tree', [])).toBe('Tree');
    expect(nextItemLabel('tree', [first])).toBe('Tree 2');
  });
});

describe('applyItemPatch', () => {
  it('updates only the fields present in the patch', () => {
    const house = createItem('building', 'm', { x: 5, y: 6 }, 'House');
    const moved = applyItemPatch(house, { x: 10, label: 'Home' });
    expect(moved).toMatchObject({ x: 10, y: 6, label: 'Home' });
    expect(applyItemPatch(house, { rotationDeg: 30 })).toMatchObject({ x: 5, y: 6, rotationDeg: 30 });
  });

  it('never lets a footprint shrink below the minimum size', () => {
    const house = createItem('building', 'm', { x: 0, y: 0 }, 'House');
    expect(applyItemPatch(house, { widthM: 0, depthM: -4 })).toMatchObject({
      widthM: MIN_ITEM_SIZE_M,
      depthM: MIN_ITEM_SIZE_M,
    });

    const tree = createItem('tree', 'm', { x: 0, y: 0 }, 'Tree');
    expect(applyItemPatch(tree, { diameterM: 0.001 })).toMatchObject({ diameterM: MIN_ITEM_SIZE_M });
  });

  it('ignores fields that belong to the other footprint shape', () => {
    const tree = createItem('tree', 'm', { x: 0, y: 0 }, 'Tree');
    const patched = applyItemPatch(tree, { widthM: 20, rotationDeg: 45 }) as VisionItem;
    expect(patched.shape).toBe('circle');
    expect('widthM' in patched).toBe(false);
    expect('rotationDeg' in patched).toBe(false);

    const house = createItem('building', 'm', { x: 0, y: 0 }, 'House');
    const rectPatched = applyItemPatch(house, { diameterM: 9 });
    expect('diameterM' in rectPatched).toBe(false);
  });
});
