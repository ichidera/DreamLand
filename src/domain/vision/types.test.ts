import { describe, expect, it } from 'vitest';
import {
  applyItemPatch,
  createItem,
  defaultCircleDiameterM,
  defaultFenceLengthM,
  defaultHeightM,
  defaultRectSize,
  defaultTreeDiameterM,
  ITEM_CATEGORIES,
  ITEM_KINDS,
  ITEM_META,
  itemHeightM,
  MIN_ITEM_HEIGHT_M,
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
    expect(defaultRectSize('path', 'm')).toEqual({ widthM: 10, depthM: 1.2 });
    expect(defaultRectSize('pool', 'ft')).toEqual({
      widthM: 26 * 0.3048,
      depthM: 13 * 0.3048,
    });
    expect(defaultCircleDiameterM('plant', 'm')).toBe(0.6);
    expect(defaultCircleDiameterM('plant', 'ft')).toBeCloseTo(2 * 0.3048, 9);
    expect(defaultFenceLengthM('m')).toBe(20);
    expect(defaultFenceLengthM('ft')).toBeCloseTo(60 * 0.3048, 9);
  });

  it('exposes the expanded catalogue with land-use categories', () => {
    expect(ITEM_KINDS).toEqual([
      'building',
      'road',
      'path',
      'pool',
      'lawn',
      'crop',
      'tree',
      'plant',
      'fence',
    ]);
    expect(ITEM_CATEGORIES).toEqual(['built', 'paved', 'planted', 'water', 'open']);
    expect(ITEM_META.road.name).toBe('Driveway');
    expect(ITEM_META.lawn.category).toBe('open');
    expect(ITEM_META.pool.category).toBe('water');
    expect(ITEM_META.path.category).toBe('paved');
    expect(ITEM_META.plant.category).toBe('planted');
    expect(ITEM_META.fence.category).toBeNull();
    expect(ITEM_META.fence.shape).toBe('line');
  });

  it('has optional heights for buildings, trees and plants only', () => {
    expect(defaultHeightM('building', 'm')).toBe(3);
    expect(defaultHeightM('building', 'ft')).toBeCloseTo(10 * 0.3048, 9);
    expect(defaultHeightM('tree', 'm')).toBe(6);
    expect(defaultHeightM('plant', 'm')).toBe(0.6);
    expect(defaultHeightM('pool', 'm')).toBeNull();
    expect(defaultHeightM('fence', 'm')).toBeNull();
  });

  it('creates the right shape and defaults for each kind', () => {
    const plant = createItem('plant', 'm', { x: 1, y: 2 }, 'Plant');
    expect(plant).toMatchObject({ shape: 'circle', kind: 'plant', diameterM: 0.6, heightM: 0.6 });
    const fence = createItem('fence', 'm', { x: 1, y: 2 }, 'Fence');
    expect(fence).toMatchObject({ shape: 'line', kind: 'fence', lengthM: 20, rotationDeg: 0 });
    const pool = createItem('pool', 'm', { x: 1, y: 2 }, 'Pool');
    expect(pool).toMatchObject({ shape: 'rect', kind: 'pool', widthM: 8, depthM: 4 });
    expect('heightM' in pool).toBe(false);
    const house = createItem('building', 'm', { x: 1, y: 2 }, 'House');
    expect(house).toMatchObject({ heightM: 3 });
  });

  it('falls back to the default height for items saved before heights existed', () => {
    const legacyHouse: VisionItem = {
      id: 'legacy',
      kind: 'building',
      shape: 'rect',
      label: 'House',
      x: 0,
      y: 0,
      widthM: 10,
      depthM: 8,
      rotationDeg: 0,
    };
    expect(itemHeightM(legacyHouse, 'm')).toBe(3);
    expect(itemHeightM(legacyHouse, 'ft')).toBeCloseTo(10 * 0.3048, 9);
  });

  it('numbers duplicate labels per kind', () => {
    const first = createItem('tree', 'm', { x: 0, y: 0 }, 'Tree');
    expect(nextItemLabel('tree', [])).toBe('Tree');
    expect(nextItemLabel('tree', [first])).toBe('Tree 2');
    expect(nextItemLabel('road', [])).toBe('Driveway');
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

  it('updates height only for kinds that have one and clamps tiny values', () => {
    const house = createItem('building', 'm', { x: 0, y: 0 }, 'House');
    expect(applyItemPatch(house, { heightM: 0.01 })).toMatchObject({ heightM: MIN_ITEM_HEIGHT_M });
    const pool = createItem('pool', 'm', { x: 0, y: 0 }, 'Pool');
    expect('heightM' in applyItemPatch(pool, { heightM: 9 })).toBe(false);
    const plant = createItem('plant', 'm', { x: 0, y: 0 }, 'Plant');
    expect(applyItemPatch(plant, { heightM: 1.5 })).toMatchObject({ heightM: 1.5 });
  });

  it('patches fence length and rotation and ignores area fields', () => {
    const fence = createItem('fence', 'm', { x: 3, y: 4 }, 'Fence');
    const patched = applyItemPatch(fence, {
      lengthM: 0,
      rotationDeg: 45,
      widthM: 99,
      diameterM: 99,
      heightM: 5,
    });
    expect(patched).toMatchObject({
      shape: 'line',
      x: 3,
      y: 4,
      lengthM: MIN_ITEM_SIZE_M,
      rotationDeg: 45,
    });
    expect('widthM' in patched).toBe(false);
    expect('diameterM' in patched).toBe(false);
    expect('heightM' in patched).toBe(false);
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
