import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GABLE_PITCH_DEG,
  DEFAULT_HIP_PITCH_DEG,
  MAX_ROOF_PITCH_DEG,
  MIN_ROOF_PITCH_DEG,
  ROOF_COLOR_IDS,
  ROOF_SWATCHES,
  ROOF_TYPES,
  WALL_COLOR_IDS,
  WALL_SWATCHES,
  buildingStylesEqual,
  clampRoofPitch,
  contrastRatio,
  mergeBuildingStylePatch,
  normalizeBuildingStyle,
  readableInk,
  resolveBuildingStyle,
  roofStylePatch,
} from './building-style';
import { applyItemPatch, createItem } from './types';

describe('building style palette', () => {
  it('offers the curated wall and roof swatches', () => {
    expect(WALL_COLOR_IDS).toEqual([
      'white',
      'cream',
      'sand',
      'grey',
      'terracotta',
      'sage',
      'blue-grey',
    ]);
    expect(ROOF_COLOR_IDS).toEqual([
      'terracotta-tile',
      'slate',
      'brown',
      'dark-red',
      'green',
    ]);
    expect(WALL_SWATCHES.map((swatch) => swatch.name)).toEqual([
      'White',
      'Cream',
      'Sand',
      'Grey',
      'Terracotta',
      'Sage',
      'Blue-grey',
    ]);
    expect(ROOF_SWATCHES.map((swatch) => swatch.name)).toEqual([
      'Terracotta tile',
      'Slate',
      'Brown',
      'Dark red',
      'Green',
    ]);
  });

  it('keeps swatch label ink readable at WCAG AA contrast', () => {
    for (const swatch of [...WALL_SWATCHES, ...ROOF_SWATCHES]) {
      expect(swatch.labelInk).toBe(readableInk(swatch.hex));
      expect(contrastRatio(swatch.hex, swatch.labelInk)).toBeGreaterThanOrEqual(4.5);
    }
    expect(readableInk('#ffffff')).toBe('#17211c');
    expect(readableInk('#000000')).toBe('#ffffff');
  });
});

describe('building style normalisation', () => {
  it('keeps absent style absent', () => {
    expect(normalizeBuildingStyle(undefined)).toBeUndefined();
    expect(normalizeBuildingStyle(null)).toBeUndefined();
    expect(normalizeBuildingStyle('gable')).toBeUndefined();
  });

  it('defaults roof, pitch, ridge, colours and windows sensibly', () => {
    expect(normalizeBuildingStyle({})).toEqual({
      roof: 'flat',
      wallColor: 'cream',
      roofColor: 'terracotta-tile',
      windows: false,
    });
    expect(normalizeBuildingStyle({ roof: 'gable' })).toEqual({
      roof: 'gable',
      pitchDeg: DEFAULT_GABLE_PITCH_DEG,
      ridge: 'long',
      wallColor: 'cream',
      roofColor: 'terracotta-tile',
      windows: false,
    });
    expect(normalizeBuildingStyle({ roof: 'hip' })).toEqual({
      roof: 'hip',
      pitchDeg: DEFAULT_HIP_PITCH_DEG,
      wallColor: 'cream',
      roofColor: 'terracotta-tile',
      windows: false,
    });
    expect(DEFAULT_GABLE_PITCH_DEG).toBe(30);
    expect(DEFAULT_HIP_PITCH_DEG).toBe(25);
  });

  it('clamps pitch, strips flat-only fields and drops unknown junk', () => {
    expect(clampRoofPitch(2)).toBe(MIN_ROOF_PITCH_DEG);
    expect(clampRoofPitch(99)).toBe(MAX_ROOF_PITCH_DEG);
    expect(
      normalizeBuildingStyle({
        roof: 'gable',
        pitchDeg: 99,
        ridge: 'diagonal',
        wallColor: 'neon',
        roofColor: 'chrome',
        windows: 'yes',
        futureField: 123,
      }),
    ).toEqual({
      roof: 'gable',
      pitchDeg: 45,
      ridge: 'long',
      wallColor: 'cream',
      roofColor: 'terracotta-tile',
      windows: false,
    });
    expect(normalizeBuildingStyle({ roof: 'hip', pitchDeg: -5, ridge: 'short' })).toEqual({
      roof: 'hip',
      pitchDeg: 10,
      wallColor: 'cream',
      roofColor: 'terracotta-tile',
      windows: false,
    });
    const flat = normalizeBuildingStyle({
      roof: 'flat',
      pitchDeg: 40,
      ridge: 'short',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    })!;
    expect(flat).toEqual({
      roof: 'flat',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    });
    expect('pitchDeg' in flat).toBe(false);
    expect('ridge' in flat).toBe(false);
    expect(normalizeBuildingStyle({ roof: 'dome', wallColor: 'white' })).toEqual({
      roof: 'flat',
      wallColor: 'white',
      roofColor: 'terracotta-tile',
      windows: false,
    });
  });

  it('resolves defaults for unstyled legacy buildings', () => {
    expect(resolveBuildingStyle(undefined)).toEqual({
      roof: 'flat',
      pitchDeg: 0,
      ridge: 'long',
      wallColor: 'cream',
      roofColor: 'terracotta-tile',
      windows: false,
    });
    expect(ROOF_TYPES).toEqual(['flat', 'gable', 'hip']);
  });

  it('merges UI patches while preserving untouched style fields', () => {
    const current = normalizeBuildingStyle({
      roof: 'gable',
      pitchDeg: 35,
      ridge: 'short',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    });
    const coloured = mergeBuildingStylePatch(current, { wallColor: 'terracotta' });
    expect(coloured.pitchDeg).toBe(35);
    expect(coloured.ridge).toBe('short');
    expect(coloured.wallColor).toBe('terracotta');
    expect(coloured.roofColor).toBe('slate');
    expect(coloured.windows).toBe(true);

    const hip = mergeBuildingStylePatch(coloured, roofStylePatch('hip'));
    expect(hip).toEqual({
      roof: 'hip',
      pitchDeg: DEFAULT_HIP_PITCH_DEG,
      wallColor: 'terracotta',
      roofColor: 'slate',
      windows: true,
    });
    expect('ridge' in hip).toBe(false);

    const flat = mergeBuildingStylePatch(hip, roofStylePatch('flat'));
    expect(flat.roof).toBe('flat');
    expect('pitchDeg' in flat).toBe(false);

    const styledLegacy = mergeBuildingStylePatch(undefined, { wallColor: 'grey' });
    expect(styledLegacy).toEqual({
      roof: 'flat',
      wallColor: 'grey',
      roofColor: 'terracotta-tile',
      windows: false,
    });
  });

  it('compares canonical style values and treats unstyled as distinct', () => {
    const a = normalizeBuildingStyle({ roof: 'gable', pitchDeg: 30, ridge: 'long' });
    const b = normalizeBuildingStyle({ roof: 'gable', pitchDeg: 30, ridge: 'long', windows: false });
    expect(buildingStylesEqual(a, b)).toBe(true);
    expect(buildingStylesEqual(undefined, undefined)).toBe(true);
    expect(buildingStylesEqual(undefined, normalizeBuildingStyle({ roof: 'flat' }))).toBe(false);
    expect(
      buildingStylesEqual(
        normalizeBuildingStyle({ roof: 'hip', pitchDeg: 25 }),
        normalizeBuildingStyle({ roof: 'hip', pitchDeg: 30 }),
      ),
    ).toBe(false);
  });

  it('only attaches sanitised style to buildings through applyItemPatch', () => {
    const house = createItem('building', 'm', { x: 10, y: 12 }, 'House');
    if (house.shape !== 'rect') throw new Error('building must be a rectangle');
    expect('style' in house).toBe(false);

    const styled = applyItemPatch(house, {
      style: { roof: 'gable', pitchDeg: 20, ridge: 'short', wallColor: 'blue-grey', windows: true },
    });
    expect(styled.shape).toBe('rect');
    if (styled.shape !== 'rect') return;
    expect(styled.style).toEqual({
      roof: 'gable',
      pitchDeg: 20,
      ridge: 'short',
      wallColor: 'blue-grey',
      roofColor: 'terracotta-tile',
      windows: true,
    });

    const road = createItem('road', 'm', { x: 0, y: 0 }, 'Drive');
    const patchedRoad = applyItemPatch(road, { style: { roof: 'hip' } });
    expect(patchedRoad.shape).toBe('rect');
    if (patchedRoad.shape !== 'rect') return;
    expect('style' in patchedRoad).toBe(false);
  });
});
