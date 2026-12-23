import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEmptyDraft, type SurveyDraft } from '../../domain/survey/draft';
import { createItem } from '../../domain/vision/types';
import {
  clearImportUndoBackup,
  deleteLayoutRecord,
  IMPORT_UNDO_RETENTION_MS,
  importUndoRemainingMs,
  listSavedLayouts,
  mergeSavedLayouts,
  readImportUndoBackup,
  readWorkingState,
  saveLayoutRecord,
  writeImportUndoBackup,
  writeWorkingState,
  type SavedLayout,
  type WorkingState,
} from './layout-storage';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  failWrites = false;
  /** Character budget for key + value, approximating a nearly full browser quota. */
  maxChars: number | null = null;

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    const next = new Map(this.values);
    next.set(key, value);
    if (this.maxChars !== null) {
      let used = 0;
      for (const [entryKey, entryValue] of next) used += entryKey.length + entryValue.length;
      if (used > this.maxChars) throw new Error('QuotaExceededError');
    }
    this.values.set(key, value);
  }
}

let storage: MemoryStorage;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

function draftWithWidth(width: string, plotName = 'Plot'): SurveyDraft {
  const base = createEmptyDraft();
  return {
    ...base,
    plotName,
    simple: { ...base.simple, shape: 'rectangle', rectWidth: width, rectDepth: '30' },
  };
}

function sampleLayout(
  id: string,
  name: string,
  width: string,
  savedAt = '2026-12-21T10:00:00.000Z',
): SavedLayout {
  return {
    id,
    name,
    savedAt,
    draft: draftWithWidth(width, `${name} plot`),
    items: [createItem('building', 'm', { x: 20, y: 15 }, 'House')],
  };
}

function sampleWorking(plotName = 'Working plot'): WorkingState {
  return {
    draft: draftWithWidth('45', plotName),
    items: [createItem('building', 'm', { x: 20, y: 15 }, 'House')],
  };
}

describe('layout storage', () => {
  it('keeps both copies when an imported layout has the same id but different content', () => {
    mergeSavedLayouts([sampleLayout('layout-shared', 'Option A', '50')]);
    const incoming = sampleLayout('layout-shared', 'Option A', '60', '2026-12-22T10:00:00.000Z');
    const result = mergeSavedLayouts([incoming]);

    expect(result.persisted).toBe(true);
    expect(result.renamed).toEqual([{ originalName: 'Option A', importedName: 'Option A (imported)' }]);
    const stored = listSavedLayouts();
    expect(stored).toHaveLength(2);
    const local = stored.find((layout) => layout.id === 'layout-shared');
    expect(local?.draft.simple.rectWidth).toBe('50');
    const imported = stored.find((layout) => layout.name === 'Option A (imported)');
    expect(imported).toBeDefined();
    expect(imported?.id).not.toBe('layout-shared');
    expect(imported?.draft.simple.rectWidth).toBe('60');
  });

  it('does not duplicate or rewrite a same-id layout whose content matches, ignoring savedAt', () => {
    const local = sampleLayout('layout-same', 'Option A', '50');
    mergeSavedLayouts([local]);
    storage.failWrites = true;
    const result = mergeSavedLayouts([{ ...local, savedAt: '2026-12-22T10:00:00.000Z' }]);

    expect(result.persisted).toBe(true);
    expect(result.renamed).toEqual([]);
    expect(listSavedLayouts()).toHaveLength(1);
    expect(listSavedLayouts()[0].savedAt).toBe(local.savedAt);
  });

  it('gives every conflicting imported copy a unique name', () => {
    mergeSavedLayouts([
      sampleLayout('layout-shared', 'Option A', '50'),
      sampleLayout('layout-other', 'Option A (imported)', '40'),
    ]);
    const result = mergeSavedLayouts([
      sampleLayout('layout-shared', 'Option A', '60'),
      sampleLayout('layout-shared', 'Option A', '70'),
    ]);

    expect(result.renamed.map((item) => item.importedName)).toEqual([
      'Option A (imported 2)',
      'Option A (imported 3)',
    ]);
    expect(listSavedLayouts()).toHaveLength(4);
  });

  it('reports a failed merge write without hiding the in-memory layouts', () => {
    storage.failWrites = true;
    const result = mergeSavedLayouts([sampleLayout('layout-new', 'Option A', '50')]);

    expect(result.persisted).toBe(false);
    expect(result.layouts).toHaveLength(1);
    expect(listSavedLayouts()).toHaveLength(0);
  });

  it('reports working-state and saved-layout write failures', () => {
    expect(writeWorkingState(sampleWorking())).toBe(true);
    const saved = saveLayoutRecord({ name: 'Option A', draft: draftWithWidth('50'), items: [] });
    expect(saved).not.toBeNull();

    storage.failWrites = true;
    expect(writeWorkingState(sampleWorking())).toBe(false);
    expect(saveLayoutRecord({ name: 'Option B', draft: draftWithWidth('60'), items: [] })).toBeNull();
    expect(deleteLayoutRecord(saved!.id)).toBe(false);
  });

  it('keeps a pre-import working plot for 24 hours and reports backup write failures', () => {
    const now = Date.parse('2026-12-23T10:00:00.000Z');
    const working = sampleWorking('Before import');
    const backup = writeImportUndoBackup(working, 'imported-backup.json', now);

    expect(backup).not.toBeNull();
    expect(readImportUndoBackup(now + 1000)?.working.draft.plotName).toBe('Before import');
    expect(readImportUndoBackup(now + IMPORT_UNDO_RETENTION_MS - 1)?.fileName).toBe('imported-backup.json');
    expect(readImportUndoBackup(now + IMPORT_UNDO_RETENTION_MS)).toBeNull();
    expect(storage.length).toBe(0);

    storage.failWrites = true;
    expect(writeImportUndoBackup(sampleWorking('Blocked'), 'blocked.json', now)).toBeNull();
    expect(clearImportUndoBackup()).toBe(false);

    storage.failWrites = false;
    expect(clearImportUndoBackup()).toBe(true);
    expect(readImportUndoBackup(now + 1000)).toBeNull();
  });

  it('overwrites the undo backup on a second import so undo restores the plot from just before the latest import', () => {
    const firstAt = Date.parse('2026-12-23T10:00:00.000Z');
    const secondAt = firstAt + 30 * 60 * 1000;
    writeImportUndoBackup(sampleWorking('Before first import'), 'first-import.json', firstAt);
    writeImportUndoBackup(sampleWorking('Before second import'), 'second-import.json', secondAt);

    expect(storage.length).toBe(1);
    const retained = readImportUndoBackup(secondAt + 1000);
    expect(retained?.fileName).toBe('second-import.json');
    expect(retained?.working.draft.plotName).toBe('Before second import');
    expect(importUndoRemainingMs(retained!, secondAt + 1000)).toBe(
      IMPORT_UNDO_RETENTION_MS - 1000,
    );
    expect(readImportUndoBackup(secondAt + IMPORT_UNDO_RETENTION_MS - 1)?.fileName).toBe(
      'second-import.json',
    );
    expect(readImportUndoBackup(secondAt + IMPORT_UNDO_RETENTION_MS)).toBeNull();
  });

  it('still lets an import replace the working plot when storage has no room for the extra undo copy', () => {
    const current = sampleWorking('Old plot');
    expect(writeWorkingState(current)).toBe(true);
    const currentUsage = 'dreamland.working.v1'.length + JSON.stringify(current).length;
    storage.maxChars = currentUsage;

    const imported = sampleWorking('New plot');
    expect(JSON.stringify(imported)).toHaveLength(JSON.stringify(current).length);
    expect(writeImportUndoBackup(current, 'imported.json')).toBeNull();
    expect(writeWorkingState(imported)).toBe(true);
    expect(readWorkingState()?.draft.plotName).toBe('New plot');
  });
});
