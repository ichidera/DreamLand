import { describe, expect, it } from 'vitest';
import { createEmptyDraft } from '../../domain/survey/draft';
import { createItem } from '../../domain/vision/types';
import type { SavedLayout } from './layout-storage';
import {
  parseProjectFile,
  PROJECT_FILE_FORMAT,
  PROJECT_FILE_VERSION,
  serializeProjectFile,
} from './project-file';

function sampleLayout(name: string): SavedLayout {
  return {
    id: `layout-${name}`,
    name,
    savedAt: '2026-12-21T10:00:00.000Z',
    draft: {
      ...createEmptyDraft(),
      plotName: `${name} plot`,
      simple: { ...createEmptyDraft().simple, rectWidth: '50', rectDepth: '30' },
    },
    items: [createItem('building', 'm', { x: 20, y: 15 }, 'House')],
  };
}

describe('project backup files', () => {
  it('round-trips the working plot, items and saved layouts', () => {
    const working = {
      draft: {
        ...createEmptyDraft(),
        plotName: 'My plot',
        simple: { ...createEmptyDraft().simple, rectWidth: '50', rectDepth: '30' },
      },
      items: [createItem('building', 'm', { x: 20, y: 15 }, 'House')],
    };
    const layouts = [sampleLayout('Option A'), sampleLayout('Option B')];
    const text = serializeProjectFile({ working, layouts });
    const parsed = JSON.parse(text) as Record<string, unknown>;
    expect(parsed.format).toBe(PROJECT_FILE_FORMAT);
    expect(parsed.version).toBe(PROJECT_FILE_VERSION);

    const result = parseProjectFile(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.working.draft.plotName).toBe('My plot');
    expect(result.project.working.draft.simple.rectWidth).toBe('50');
    expect(result.project.working.draft.simple.rectDepth).toBe('30');
    expect(result.project.working.items).toHaveLength(1);
    expect('style' in result.project.working.items[0]!).toBe(false);
    expect(result.project.layouts.map((layout) => layout.name)).toEqual(['Option A', 'Option B']);
  });

  it('sanitises imported house styles while keeping project version 1 and unstyled items unstyled', () => {
    const house = createItem('building', 'm', { x: 20, y: 15 }, 'House');
    const secondHouse = createItem('building', 'm', { x: 30, y: 15 }, 'Second house');
    const road = createItem('road', 'm', { x: 10, y: 10 }, 'Drive');
    const text = serializeProjectFile({
      working: {
        draft: { ...createEmptyDraft(), plotName: 'Styled plot' },
        items: [house, secondHouse, road],
      },
      layouts: [],
    });
    const raw = JSON.parse(text) as {
      version: number;
      working: { items: Array<Record<string, unknown>> };
    };
    raw.working.items[0]!.style = {
      roof: 'gable',
      pitchDeg: 999,
      ridge: 'sideways',
      wallColor: 'neon',
      roofColor: 'chrome',
      windows: 'yes',
      futureField: { keep: false },
    };
    raw.working.items[1]!.style = {
      roof: 'flat',
      pitchDeg: 42,
      ridge: 'short',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    };
    raw.working.items[2]!.style = { roof: 'hip', wallColor: 'white' };

    const result = parseProjectFile(JSON.stringify(raw));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.version).toBe(PROJECT_FILE_VERSION);
    expect(PROJECT_FILE_VERSION).toBe(1);
    const [first, second, importedRoad] = result.project.working.items;
    expect(first!.shape).toBe('rect');
    if (first!.shape !== 'rect') return;
    expect(first!.style).toEqual({
      roof: 'gable',
      pitchDeg: 45,
      ridge: 'long',
      wallColor: 'cream',
      roofColor: 'terracotta-tile',
      windows: false,
    });
    expect(Object.keys(first!.style!).sort()).toEqual([
      'pitchDeg',
      'ridge',
      'roof',
      'roofColor',
      'wallColor',
      'windows',
    ]);
    expect(second!.shape).toBe('rect');
    if (second!.shape !== 'rect') return;
    expect(second!.style).toEqual({
      roof: 'flat',
      wallColor: 'sage',
      roofColor: 'slate',
      windows: true,
    });
    expect(importedRoad!.shape).toBe('rect');
    if (importedRoad!.shape !== 'rect') return;
    expect('style' in importedRoad!).toBe(false);
  });

  it('falls back to flat defaults for an unknown imported roof', () => {
    const house = createItem('building', 'm', { x: 20, y: 15 }, 'House');
    const text = serializeProjectFile({
      working: { draft: createEmptyDraft(), items: [house] },
      layouts: [],
    });
    const raw = JSON.parse(text) as { working: { items: Array<Record<string, unknown>> } };
    raw.working.items[0]!.style = {
      roof: 'dome',
      wallColor: 'sage',
      wallColour: 'white',
      windows: 1,
    };
    const result = parseProjectFile(JSON.stringify(raw));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const imported = result.project.working.items[0]!;
    expect(imported.shape).toBe('rect');
    if (imported.shape !== 'rect') return;
    expect(imported.style).toEqual({
      roof: 'flat',
      wallColor: 'sage',
      roofColor: 'terracotta-tile',
      windows: false,
    });
  });

  it('rejects files that are not DreamLand backups', () => {
    expect(parseProjectFile('not json').ok).toBe(false);
    expect(parseProjectFile(JSON.stringify({ format: 'something-else', version: 1 })).ok).toBe(false);
    expect(
      parseProjectFile(
        JSON.stringify({ format: PROJECT_FILE_FORMAT, version: 99, working: {}, layouts: [] }),
      ).ok,
    ).toBe(false);
  });

  it('rejects a backup with damaged working data', () => {
    const text = JSON.stringify({
      format: PROJECT_FILE_FORMAT,
      version: PROJECT_FILE_VERSION,
      working: { draft: { mode: 'simple' }, items: [] },
      layouts: [],
    });
    const result = parseProjectFile(text);
    expect(result.ok).toBe(false);
  });
});
