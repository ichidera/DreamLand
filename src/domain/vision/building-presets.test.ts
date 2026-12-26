import { describe, expect, it } from 'vitest';
import { applyHistoryUpdate } from '../../ui/useHistoryState';
import {
  BUILDING_PRESETS,
  BUILDING_PRESET_IDS,
  BUILDING_PRESET_NOTE,
  applyBuildingPreset,
  applyBuildingPresetToItems,
  applyBuildingStylePatchToItems,
  formatPresetFloorArea,
  formatPresetRoof,
  formatPresetSize,
  formatStoreys,
  getBuildingPreset,
  isBuildingPresetId,
  presetHeightM,
  presetPitchDeg,
} from './building-presets';
import { applyItemPatch, createItem, type RectItem, type VisionItem } from './types';

function building(widthM: number, depthM: number, x = 0, y = 0): RectItem {
  const base = createItem('building', 'm', { x, y }, 'House');
  if (base.shape !== 'rect') throw new Error('building must be a rectangle');
  return { ...base, widthM, depthM };
}

describe('building presets', () => {
  it('lists the twelve editable starting points with the specified sizes and roofs', () => {
    expect(BUILDING_PRESET_IDS).toEqual([
      'cabin',
      'cottage-1-bed',
      'bungalow-2-bed',
      'bungalow-3-bed',
      'bungalow-4-bed',
      'family-home-2-storey',
      'duplex',
      'modern-flat',
      'row-unit',
      'staff-quarters',
      'garage-double',
      'farm-barn',
    ]);
    expect(
      BUILDING_PRESETS.map((preset) => [
        preset.id,
        preset.widthM,
        preset.depthM,
        preset.storeys,
        preset.roof,
        presetPitchDeg(preset),
      ]),
    ).toEqual([
      ['cabin', 3, 6, 1, 'gable', 30],
      ['cottage-1-bed', 6, 8, 1, 'gable', 30],
      ['bungalow-2-bed', 9, 11, 1, 'hip', 25],
      ['bungalow-3-bed', 11, 13, 1, 'hip', 25],
      ['bungalow-4-bed', 13, 15, 1, 'hip', 25],
      ['family-home-2-storey', 9, 12, 2, 'gable', 30],
      ['duplex', 10, 12, 2, 'hip', 25],
      ['modern-flat', 8, 14, 2, 'flat', undefined],
      ['row-unit', 5, 12, 2, 'gable', 30],
      ['staff-quarters', 5, 6, 1, 'flat', undefined],
      ['garage-double', 6, 6, 1, 'gable', 30],
      ['farm-barn', 8, 16, 1, 'gable', 20],
    ]);
    expect(getBuildingPreset('farm-barn')?.name).toBe('Farm shed / barn');
    expect(getBuildingPreset('not-a-preset')).toBeUndefined();
    expect(isBuildingPresetId('duplex')).toBe(true);
    expect(isBuildingPresetId('castle')).toBe(false);
    for (const preset of BUILDING_PRESETS) {
      expect(presetHeightM(preset)).toBe(preset.storeys * 3);
      expect(preset.widthM).toBeGreaterThan(0);
      expect(preset.depthM).toBeGreaterThan(0);
    }
  });

  it('labels presets as typical starting points, never approval or building code', () => {
    expect(BUILDING_PRESET_NOTE).toContain('Typical, edit freely');
    expect(BUILDING_PRESET_NOTE).toContain('not building code or a design');
    for (const preset of BUILDING_PRESETS) {
      expect(preset.name.toLowerCase()).not.toContain('approved');
      expect(preset.name.toLowerCase()).not.toContain('certified');
    }
  });

  it('stores metres and formats dimensions and areas in the owner unit', () => {
    const cabin = getBuildingPreset('cabin')!;
    expect(formatPresetSize(cabin, 'm')).toBe('3 × 6 m');
    expect(formatPresetSize(cabin, 'ft')).toBe('10 × 20 ft');
    expect(formatPresetFloorArea(cabin, 'm')).toBe('18 m²');
    expect(formatPresetFloorArea(cabin, 'ft')).toBe('194 sq ft');
    expect(formatStoreys(1)).toBe('1 storey');
    expect(formatStoreys(2)).toBe('2 storeys');
    expect(formatPresetRoof(cabin)).toBe('Gable roof · 30°');
    const barn = getBuildingPreset('farm-barn')!;
    expect(formatPresetRoof(barn)).toBe('Gable roof · 20°');
    const modern = getBuildingPreset('modern-flat')!;
    expect(formatPresetRoof(modern)).toBe('Flat roof');
    expect(formatPresetSize(barn, 'm')).toBe('8 × 16 m');
  });
});

describe('applying building presets', () => {
  it('sets size, storeys and roof while preserving position, rotation and editable style choices', () => {
    const original = building(12, 9, 7, 8);
    const withChosenStyle = applyItemPatch(original, {
      rotationDeg: 37,
      style: {
        roof: 'flat',
        wallColor: 'sage',
        roofColor: 'slate',
        windows: true,
      },
    });
    if (withChosenStyle.shape !== 'rect') throw new Error('expected rectangle');
    const home = getBuildingPreset('family-home-2-storey')!;
    const applied = applyBuildingPreset(withChosenStyle, home);
    expect(applied.widthM).toBe(9);
    expect(applied.depthM).toBe(12);
    expect(applied.heightM).toBe(6);
    expect(applied.x).toBe(7);
    expect(applied.y).toBe(8);
    expect(applied.rotationDeg).toBe(37);
    expect(applied.label).toBe(withChosenStyle.label);
    expect(applied.style).toEqual({
      roof: 'gable',
      pitchDeg: 30,
      ridge: 'long',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    });
    expect('storeys' in applied).toBe(false);

    const barn = applyBuildingPreset(withChosenStyle, getBuildingPreset('farm-barn')!);
    expect(barn.widthM).toBe(8);
    expect(barn.depthM).toBe(16);
    expect(barn.heightM).toBe(3);
    expect(barn.style?.pitchDeg).toBe(20);

    const modern = applyBuildingPreset(withChosenStyle, getBuildingPreset('modern-flat')!);
    expect(modern.heightM).toBe(6);
    expect(modern.style).toEqual({
      roof: 'flat',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    });
  });

  it('applies a preset to every unlocked selected building and skips locked or non-buildings', () => {
    const unlockedA = building(12, 9, 1, 1);
    const locked = { ...building(12, 9, 2, 2), locked: true };
    const unlockedB = building(12, 9, 3, 3);
    const road = createItem('road', 'm', { x: 4, y: 4 }, 'Drive');
    const tree = createItem('tree', 'm', { x: 5, y: 5 }, 'Tree');
    const items = [unlockedA, locked, unlockedB, road, tree];
    const ids = items.map((item) => item.id);
    const result = applyBuildingPresetToItems(items, ids, 'duplex');
    expect(result.changed).toBe(true);
    expect(result.items[0]).not.toBe(unlockedA);
    expect(result.items[1]).toBe(locked);
    expect(result.items[2]).not.toBe(unlockedB);
    expect(result.items[3]).toBe(road);
    expect(result.items[4]).toBe(tree);
    for (const index of [0, 2]) {
      const item = result.items[index]!;
      expect(item.shape).toBe('rect');
      if (item.shape !== 'rect') continue;
      expect(item.widthM).toBe(10);
      expect(item.depthM).toBe(12);
      expect(item.heightM).toBe(6);
      expect(item.style?.roof).toBe('hip');
      expect(item.style?.pitchDeg).toBe(25);
    }
    expect(unlockedA.widthM).toBe(12);
    const lockedOnly = applyBuildingPresetToItems(result.items, [locked.id, road.id], 'cabin');
    expect(lockedOnly.changed).toBe(false);
    expect(lockedOnly.items).toBe(result.items);
  });

  it('applies a style patch to every unlocked selected building in one result', () => {
    const first = building(10, 8, 0, 0);
    const second = building(9, 6, 5, 5);
    const locked = { ...building(8, 8, 8, 8), locked: true };
    const road = createItem('road', 'm', { x: 2, y: 2 }, 'Road');
    const items = [first, second, locked, road];
    const result = applyBuildingStylePatchToItems(
      items,
      items.map((item) => item.id),
      { roof: 'gable', pitchDeg: 30, ridge: 'long', wallColor: 'sand' },
    );
    expect(result.changed).toBe(true);
    for (const item of [result.items[0]!, result.items[1]!]) {
      if (item.shape !== 'rect') throw new Error('expected rectangle');
      expect(item.style).toEqual({
        roof: 'gable',
        pitchDeg: 30,
        ridge: 'long',
        wallColor: 'sand',
        roofColor: 'terracotta-tile',
        windows: false,
      });
    }
    expect(result.items[2]).toBe(locked);
    expect(result.items[3]).toBe(road);
    expect(applyBuildingStylePatchToItems(items, [locked.id], { roof: 'hip' }).changed).toBe(false);
    expect(applyBuildingStylePatchToItems(items, [first.id], {}).changed).toBe(false);
  });

  it('uses one history step for a preset applied across a selection', () => {
    const doc: { items: VisionItem[] } = {
      items: [building(12, 9, 1, 1), building(12, 9, 2, 2)],
    };
    const initial = { doc, past: [], future: [] };
    const next = applyHistoryUpdate(initial, (current) => {
      const result = applyBuildingPresetToItems(
        current.items,
        current.items.map((item) => item.id),
        'bungalow-2-bed',
      );
      return result.changed ? { ...current, items: result.items } : current;
    });
    expect(next.past).toHaveLength(1);
    expect(next.past[0]).toBe(doc);
    expect(next.future).toHaveLength(0);
    for (const item of next.doc.items) {
      if (item.shape !== 'rect') throw new Error('expected rectangle');
      expect(item.widthM).toBe(9);
      expect(item.depthM).toBe(11);
      expect(item.style?.roof).toBe('hip');
    }
    expect(next.past[0]!.items.every((item) => item.shape === 'rect' && item.widthM === 12)).toBe(true);
    const unchanged = applyHistoryUpdate(next, (current) => current);
    expect(unchanged).toBe(next);
  });
});
