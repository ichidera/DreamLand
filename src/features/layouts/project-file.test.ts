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
    expect(result.project.layouts.map((layout) => layout.name)).toEqual(['Option A', 'Option B']);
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
