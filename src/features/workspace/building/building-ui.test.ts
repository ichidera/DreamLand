import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BUILDING_PRESETS,
  BUILDING_PRESET_NOTE,
} from '../../../domain/vision/building-presets';
import {
  ROOF_COLOR_IDS,
  ROOF_SWATCHES,
  WALL_COLOR_IDS,
  WALL_SWATCHES,
} from '../../../domain/vision/building-style';
import { applyItemPatch, createItem, type RectItem } from '../../../domain/vision/types';
import { ItemInspector } from '../ItemInspector';
import { ItemPalette } from '../ItemPalette';
import { MultiSelectionPanel } from '../MultiSelectionPanel';

const noop = () => {};

function house(x = 20, y = 15): RectItem {
  const item = createItem('building', 'm', { x, y }, 'House');
  if (item.shape !== 'rect') throw new Error('building must be a rectangle');
  return item;
}

function styledHouse(patch: Parameters<typeof applyItemPatch>[1], x = 20, y = 15): RectItem {
  const item = applyItemPatch(house(x, y), patch);
  if (item.shape !== 'rect') throw new Error('building must be a rectangle');
  return item;
}

function renderInspector(item: RectItem): string {
  return renderToStaticMarkup(
    createElement(ItemInspector, {
      item,
      unit: 'm',
      onUpdate: noop,
      onUpdateStyle: noop,
      onApplyBuildingPreset: noop,
      onDuplicate: noop,
      onRemove: noop,
    }),
  );
}

function tagFor(markup: string, testId: string): string {
  const match = markup.match(new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`));
  if (!match) throw new Error(`No tag found for test id ${testId}`);
  return match[0];
}

describe('ItemPalette house presets', () => {
  it('shows all preset cards with roof glyphs, owner-unit sizes and the editable label note', () => {
    const markup = renderToStaticMarkup(
      createElement(ItemPalette, {
        unit: 'ft',
        onAdd: noop,
        onQuickAdd: noop,
        onAddBuildingPreset: noop,
      }),
    );
    for (const preset of BUILDING_PRESETS) {
      expect(markup).toContain(`data-testid="palette-preset-${preset.id}"`);
      expect(markup).toContain(preset.name);
    }
    expect(markup).toContain('palette-preset-note');
    expect(markup).toContain('Typical, edit freely');
    expect(markup).toContain(BUILDING_PRESET_NOTE);
    expect(markup).toContain('10 × 20 ft');
    expect(markup).toContain('194 sq ft');
    expect(markup).toContain('Farm shed / barn');
    expect(markup.match(/class="roof-glyph"/g)).toHaveLength(BUILDING_PRESETS.length);
    expect(tagFor(markup, 'palette-preset-farm-barn')).toContain('Add preset: Farm shed / barn');
    expect(tagFor(markup, 'palette-preset-farm-barn')).toContain('Gable roof · 20°');
  });
});

describe('ItemInspector house style controls', () => {
  it('renders all roof, pitch, ridge, palette and storey controls for a styled building', () => {
    const markup = renderInspector(
      styledHouse({
        style: {
          roof: 'gable',
          pitchDeg: 30,
          ridge: 'long',
          wallColor: 'sage',
          roofColor: 'slate',
          windows: true,
        },
      }),
    );
    expect(markup).toContain('Wall height (eaves)');
    expect(markup).toContain('inspector-to-ridge');
    expect(markup).toContain('Height to ridge');
    expect(markup).toContain('inspector-storeys-value');
    expect(markup).toContain('about 3 m each');
    expect(markup).not.toContain('inspector-unstyled-note');
    expect(tagFor(markup, 'inspector-roof-gable')).toContain('is-active');
    expect(tagFor(markup, 'inspector-roof-gable')).toContain('aria-pressed="true"');
    expect(tagFor(markup, 'inspector-roof-flat')).not.toContain('is-active');
    const pitchTag = tagFor(markup, 'inspector-pitch');
    expect(pitchTag).toContain('type="range"');
    expect(pitchTag).toContain('min="10"');
    expect(pitchTag).toContain('max="45"');
    expect(pitchTag).toContain('value="30"');
    expect(markup).toContain('inspector-ridge-long');
    expect(markup).toContain('inspector-ridge-short');
    for (const wall of WALL_COLOR_IDS) {
      expect(markup).toContain(`data-testid="inspector-wall-${wall}"`);
    }
    for (const roof of ROOF_COLOR_IDS) {
      expect(markup).toContain(`data-testid="inspector-roof-color-${roof}"`);
    }
    expect(markup.match(/data-testid="inspector-wall-[^"]+"/g)).toHaveLength(WALL_SWATCHES.length);
    expect(markup.match(/data-testid="inspector-roof-color-[^"]+"/g)).toHaveLength(ROOF_SWATCHES.length);
    expect(tagFor(markup, 'inspector-wall-sage')).toContain('background-color:#a9bca3');
    expect(tagFor(markup, 'inspector-wall-sage')).toContain('color:#17211c');
    expect(tagFor(markup, 'inspector-wall-sage')).toContain('aria-pressed="true"');
    expect(markup).toContain('inspector-windows');
    expect(tagFor(markup, 'inspector-windows')).toContain('checked=""');
    for (const preset of BUILDING_PRESETS) {
      expect(markup).toContain(`data-testid="inspector-preset-${preset.id}"`);
    }
    expect(tagFor(markup, 'inspector-roof-gable')).not.toContain('disabled');
    expect(tagFor(markup, 'inspector-preset-cabin')).not.toContain('disabled');
  });

  it('offers to style an unstyled legacy building without a pitch or ridge control for flat', () => {
    const markup = renderInspector(house());
    expect(markup).toContain('inspector-unstyled-note');
    expect(markup).toContain('No style yet');
    expect(tagFor(markup, 'inspector-roof-flat')).toContain('aria-pressed="true"');
    expect(markup).not.toContain('inspector-pitch');
    expect(markup).not.toContain('inspector-ridge-long');
    expect(tagFor(markup, 'inspector-windows')).not.toContain('checked');
  });

  it('disables style, storey and preset controls on locked buildings', () => {
    const markup = renderInspector(
      styledHouse({
        locked: true,
        style: { roof: 'hip', pitchDeg: 25, wallColor: 'cream', roofColor: 'brown' },
      }),
    );
    expect(tagFor(markup, 'inspector-roof-hip')).toContain('disabled');
    expect(tagFor(markup, 'inspector-pitch')).toContain('disabled');
    expect(tagFor(markup, 'inspector-wall-sand')).toContain('disabled');
    expect(tagFor(markup, 'inspector-roof-color-slate')).toContain('disabled');
    expect(tagFor(markup, 'inspector-windows')).toContain('disabled');
    expect(tagFor(markup, 'inspector-storeys-plus')).toContain('disabled');
    expect(tagFor(markup, 'inspector-preset-cabin')).toContain('disabled');
  });
});

describe('MultiSelectionPanel house style controls', () => {
  it('edits unlocked selected buildings and explains that locked ones stay unchanged', () => {
    const unlocked = styledHouse(
      {
        style: {
          roof: 'gable',
          pitchDeg: 35,
          ridge: 'short',
          wallColor: 'sage',
          roofColor: 'slate',
          windows: true,
        },
      },
      1,
      1,
    );
    const locked = styledHouse({ locked: true, style: { roof: 'flat' } }, 2, 2);
    const markup = renderToStaticMarkup(
      createElement(MultiSelectionPanel, {
        items: [unlocked, locked],
        unit: 'm',
        onUpdateStyle: noop,
        onApplyBuildingPreset: noop,
        onDuplicate: noop,
        onSetLocked: noop,
        onRemove: noop,
        onClear: noop,
      }),
    );
    expect(markup).toContain('multi-style-section');
    expect(markup).toContain('Changes apply to 1 unlocked selected house');
    expect(markup).toContain('locked houses and other items stay unchanged');
    expect(markup).toContain('multi-style-controls');
    expect(markup).toContain('multi-preset-cabin');
    expect(tagFor(markup, 'multi-roof-gable')).toContain('aria-pressed="true"');
    expect(tagFor(markup, 'multi-pitch')).toContain('value="35"');
    expect(tagFor(markup, 'multi-windows')).toContain('checked=""');
    expect(tagFor(markup, 'multi-wall-sage')).toContain('aria-pressed="true"');
    expect(tagFor(markup, 'multi-roof-gable')).not.toContain('disabled');
    expect(tagFor(markup, 'multi-preset-cabin')).not.toContain('disabled');
  });

  it('disables shared style controls when every selected building is locked', () => {
    const first = styledHouse({ locked: true, style: { roof: 'gable' } }, 1, 1);
    const second = styledHouse({ locked: true, style: { roof: 'hip' } }, 2, 2);
    const markup = renderToStaticMarkup(
      createElement(MultiSelectionPanel, {
        items: [first, second],
        unit: 'm',
        onUpdateStyle: noop,
        onApplyBuildingPreset: noop,
        onDuplicate: noop,
        onSetLocked: noop,
        onRemove: noop,
        onClear: noop,
      }),
    );
    expect(markup).toContain('The selected houses are locked');
    expect(tagFor(markup, 'multi-roof-gable')).toContain('disabled');
    expect(tagFor(markup, 'multi-wall-sage')).toContain('disabled');
    expect(tagFor(markup, 'multi-preset-cabin')).toContain('disabled');
  });
});
