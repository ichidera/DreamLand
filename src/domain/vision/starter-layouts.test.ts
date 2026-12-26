import { describe, expect, it } from 'vitest';
import { geometryFromCoordinates } from '../survey/traverse';
import { computeFit } from './fit';
import {
  buildQuickAdd,
  buildStarterLayout,
  QUICK_ADD_PRESETS,
  STARTER_LAYOUTS,
} from './starter-layouts';
import type { VisionItemPatch } from './types';

const PLOT = geometryFromCoordinates([
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 30 },
  { x: 0, y: 30 },
])!;

describe('starter layouts', () => {
  it('builds every starter layout with unique labels and footprints inside the plot', () => {
    for (const definition of STARTER_LAYOUTS) {
      const items = buildStarterLayout(definition.id, PLOT, 'm');
      expect(items.length).toBeGreaterThanOrEqual(7);
      const labels = items.map((item) => item.label);
      expect(new Set(labels).size).toBe(labels.length);
      const fit = computeFit(PLOT, items);
      expect(fit.itemsOutside, `${definition.id} has items outside`).toEqual([]);
      expect(fit.overlapPairs, `${definition.id} has overlaps`).toEqual([]);
    }
  });

  it('gives the family-home starter a styled gable house', () => {
    const items = buildStarterLayout('family-home', PLOT, 'm');
    const house = items.find((item) => item.kind === 'building');
    expect(house?.shape).toBe('rect');
    if (!house || house.shape !== 'rect') throw new Error('expected a house');
    expect(house.style).toEqual({
      roof: 'gable',
      pitchDeg: 30,
      ridge: 'long',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    });
  });

  it('scales starter layouts for a smaller plot', () => {
    const small = geometryFromCoordinates([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 15 },
      { x: 0, y: 15 },
    ])!;
    const items = buildStarterLayout('family-home', small, 'm');
    expect(items.length).toBeGreaterThan(0);
    const fit = computeFit(small, items);
    expect(fit.itemsOutside).toEqual([]);
  });

  it('builds quick-add clusters with labels that do not collide', () => {
    for (const preset of QUICK_ADD_PRESETS) {
      const first = buildQuickAdd(preset.id, PLOT, 'm', []);
      const second = buildQuickAdd(preset.id, PLOT, 'm', first);
      expect(first.length).toBeGreaterThan(0);
      const labels = [...first, ...second].map((item) => item.label);
      expect(new Set(labels).size).toBe(labels.length);
    }
  });

  it('supports lock patches through the item patch type', () => {
    const patch: VisionItemPatch = { locked: true };
    expect(patch.locked).toBe(true);
  });
});
