import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { polygonCentroid } from '../domain/geometry/polygon';
import { uid } from '../domain/shared/ids';
import { createEmptyDraft, evaluateSurveyDraft, type SurveyDraft } from '../domain/survey/draft';
import type { DemoSurvey } from '../domain/survey/demo-surveys';
import { shapeEstimateNote } from '../domain/survey/simple-draft';
import {
  applyBuildingPreset,
  applyBuildingPresetToItems,
  applyBuildingStylePatchToItems,
  getBuildingPreset,
  type BuildingPresetId,
} from '../domain/vision/building-presets';
import type { BuildingStyle } from '../domain/vision/building-style';
import {
  buildQuickAdd,
  buildStarterLayout,
  type QuickAddId,
  type StarterLayoutId,
} from '../domain/vision/starter-layouts';
import {
  applyItemPatch,
  createItem,
  nextItemLabel,
  roundPosition,
  type ItemKind,
  type VisionItem,
  type VisionItemPatch,
} from '../domain/vision/types';
import type { PlotViewMode } from '../features/plot-view/projection/project';
import {
  clearImportUndoBackup,
  deleteLayoutRecord,
  IMPORT_UNDO_RETENTION_HOURS,
  importUndoRemainingMs,
  listSavedLayouts,
  mergeSavedLayouts,
  readImportUndoBackup,
  readWorkingState,
  saveLayoutRecord,
  writeImportUndoBackup,
  writeWorkingState,
  type ImportUndoBackup,
  type SavedLayout,
} from '../features/layouts/layout-storage';
import type {
  ProjectImportOptions,
  ProjectImportOutcome,
  UndoImportOutcome,
} from '../features/layouts/ProjectFileControls';
import type { ProjectFile } from '../features/layouts/project-file';
import { SurveyEntryScreen } from '../features/survey-entry/SurveyEntryScreen';
import { LegalLinks } from '../features/legal/LegalLinks';
import {
  IMPORT_BACKUP_FAILURE_MESSAGE,
  STORAGE_AUTOSAVE_FAILURE_MESSAGE,
  STORAGE_WRITE_FAILURE_MESSAGE,
} from '../ui/storageMessages';
import { useHistoryState } from '../ui/useHistoryState';
import { AppHeader, type AppStep } from './AppHeader';

// The workspace (plot scene, fit checks and polygon clipping) is only needed
// after the owner opens it. Photo import is lazily loaded by the entry screen.
const WorkspaceScreen = lazy(() =>
  import('../features/workspace/WorkspaceScreen').then((module) => ({
    default: module.WorkspaceScreen,
  })),
);

const CompareDialog = lazy(() =>
  import('../features/compare/CompareDialog').then((module) => ({
    default: module.CompareDialog,
  })),
);

/** Offset between items dropped at the same spot so they don't hide each other. */
const CASCADE_STEP_M = 1.6;
const CASCADE_SLOTS = 6;

const GEOMETRY_PATCH_KEYS = new Set([
  'x',
  'y',
  'widthM',
  'depthM',
  'rotationDeg',
  'diameterM',
  'heightM',
  'lengthM',
  'style',
]);

interface WorkspaceDoc {
  draft: SurveyDraft;
  items: VisionItem[];
}

function patchChangesGeometry(patch: VisionItemPatch): boolean {
  return Object.entries(patch).some(
    ([key, value]) => value !== undefined && GEOMETRY_PATCH_KEYS.has(key),
  );
}

export default function App() {
  const [boot] = useState(() => {
    const working = readWorkingState();
    return {
      draft: working?.draft ?? createEmptyDraft(),
      items: working?.items ?? [],
    };
  });
  const history = useHistoryState<WorkspaceDoc>({ draft: boot.draft, items: boot.items });
  const { draft, items } = history.doc;
  const [screen, setScreen] = useState<AppStep>('entry');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<PlotViewMode>('flat');
  const [importFlags, setImportFlags] = useState<string[]>([]);
  const [layouts, setLayouts] = useState<SavedLayout[]>(() => listSavedLayouts());
  const [compareId, setCompareId] = useState<string | null>(null);
  const [importUndo, setImportUndo] = useState<ImportUndoBackup | null>(() => readImportUndoBackup());
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [projectResetKey, setProjectResetKey] = useState(0);

  const evaluation = useMemo(() => evaluateSurveyDraft(draft), [draft]);
  const geometry = evaluation.geometry;
  const shapeNote = useMemo(() => shapeEstimateNote(evaluation.shapeEstimate), [evaluation.shapeEstimate]);
  const compareLayout = compareId ? layouts.find((layout) => layout.id === compareId) ?? null : null;

  useEffect(() => {
    const saved = writeWorkingState({ draft, items });
    setStorageWarning(saved ? null : STORAGE_AUTOSAVE_FAILURE_MESSAGE);
  }, [draft, items]);

  useEffect(() => {
    if (!importUndo) return;
    const remaining = importUndoRemainingMs(importUndo);
    if (remaining <= 0) {
      clearImportUndoBackup();
      setImportUndo(null);
      return;
    }
    const timer = window.setTimeout(() => {
      clearImportUndoBackup();
      setImportUndo(null);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [importUndo]);

  useEffect(() => {
    setSelectedIds((previous) => {
      if (previous.length === 0) return previous;
      const existing = new Set(items.map((item) => item.id));
      const next = previous.filter((id) => existing.has(id));
      return next.length === previous.length ? previous : next;
    });
  }, [items]);

  const refreshLayouts = () => setLayouts(listSavedLayouts());

  const resetDocument = (nextDraft: SurveyDraft, nextItems: VisionItem[], flags: string[] = []) => {
    history.reset({ draft: nextDraft, items: nextItems });
    setSelectedIds([]);
    setImportFlags(flags);
    setCompareId(null);
  };

  const handleLoadDemo = (demo: DemoSurvey) => {
    resetDocument(demo.build(), []);
  };

  const handleReset = () => {
    resetDocument(createEmptyDraft(), []);
  };

  const handleImportApply = (nextDraft: SurveyDraft, flags: string[]) => {
    resetDocument(nextDraft, [], flags);
  };

  const handleSetDraft = (nextDraft: SurveyDraft) => {
    history.replace((current) => (current.draft === nextDraft ? current : { ...current, draft: nextDraft }));
  };

  const handleOpenWorkspace = () => {
    if (!geometry) return;
    setSelectedIds([]);
    history.reset(history.doc);
    setScreen('workspace');
  };

  const handleBackToEntry = () => {
    setSelectedIds([]);
    setScreen('entry');
  };

  const handleOpenLayout = (layout: SavedLayout) => {
    history.reset({ draft: layout.draft, items: layout.items });
    setSelectedIds([]);
    setImportFlags([]);
    setCompareId(null);
    setScreen('workspace');
  };

  const handleDeleteLayout = (id: string) => {
    if (!deleteLayoutRecord(id)) setStorageWarning(STORAGE_WRITE_FAILURE_MESSAGE);
    if (compareId === id) setCompareId(null);
    refreshLayouts();
  };

  const handleCompareSaved = (layout: SavedLayout) => {
    if (!geometry) return;
    setCompareId(layout.id);
  };

  const handleSaveLayout = (name: string): boolean => {
    const saved = saveLayoutRecord({ name, draft, items });
    if (!saved) setStorageWarning(STORAGE_WRITE_FAILURE_MESSAGE);
    refreshLayouts();
    return saved !== null;
  };

  const handleRenamePlot = (plotName: string) => {
    history.update(
      (current) => ({ ...current, draft: { ...current.draft, plotName } }),
      { coalesceKey: 'plot-name' },
    );
  };

  const handleSelect = (id: string | null, options?: { additive?: boolean }) => {
    if (id === null) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds((previous) => {
      if (options?.additive) {
        return previous.includes(id) ? previous.filter((selected) => selected !== id) : [...previous, id];
      }
      return previous.length === 1 && previous[0] === id ? previous : [id];
    });
  };

  const handleAddItem = (kind: ItemKind) => {
    if (!geometry) return;
    const centre = polygonCentroid(geometry.vertices);
    let addedId: string | null = null;
    history.update((current) => {
      const slot = current.items.length % CASCADE_SLOTS;
      const target = {
        x: roundPosition(centre.x + slot * CASCADE_STEP_M),
        y: roundPosition(centre.y - slot * CASCADE_STEP_M),
      };
      const item = createItem(kind, current.draft.unit, target, nextItemLabel(kind, current.items));
      addedId = item.id;
      return { ...current, items: [...current.items, item] };
    });
    if (addedId) setSelectedIds([addedId]);
  };

  const handleAddBuildingPreset = (presetId: BuildingPresetId) => {
    if (!geometry) return;
    const preset = getBuildingPreset(presetId);
    if (!preset) return;
    const centre = polygonCentroid(geometry.vertices);
    let addedId: string | null = null;
    history.update((current) => {
      const slot = current.items.length % CASCADE_SLOTS;
      const target = {
        x: roundPosition(centre.x + slot * CASCADE_STEP_M),
        y: roundPosition(centre.y - slot * CASCADE_STEP_M),
      };
      const base = createItem('building', current.draft.unit, target, nextItemLabel('building', current.items));
      if (base.shape !== 'rect') return current;
      const item = applyBuildingPreset(base, preset);
      addedId = item.id;
      return { ...current, items: [...current.items, item] };
    });
    if (addedId) setSelectedIds([addedId]);
  };

  const handleQuickAdd = (id: QuickAddId) => {
    if (!geometry) return;
    let addedIds: string[] = [];
    history.update((current) => {
      const created = buildQuickAdd(id, geometry, current.draft.unit, current.items);
      addedIds = created.map((item) => item.id);
      return created.length > 0 ? { ...current, items: [...current.items, ...created] } : current;
    });
    if (addedIds.length > 0) setSelectedIds(addedIds);
  };

  const handleApplyStarter = (id: StarterLayoutId) => {
    if (!geometry) return;
    history.update((current) => ({
      ...current,
      items: buildStarterLayout(id, geometry, current.draft.unit),
    }));
    setSelectedIds([]);
  };

  const handleUpdateItem = (id: string, patch: VisionItemPatch) => {
    const coalesceKey = `item:${id}:${Object.keys(patch).sort().join(',')}`;
    history.update(
      (current) => {
        const target = current.items.find((item) => item.id === id);
        if (!target) return current;
        if (target.locked && patchChangesGeometry(patch)) return current;
        return {
          ...current,
          items: current.items.map((item) => (item.id === id ? applyItemPatch(item, patch) : item)),
        };
      },
      { coalesceKey },
    );
  };

  const handleUpdateItemsStyle = (ids: string[], patch: Partial<BuildingStyle>) => {
    if (ids.length === 0) return;
    const keys = Object.keys(patch).filter((key) => patch[key as keyof BuildingStyle] !== undefined);
    if (keys.length === 0) return;
    const idSet = new Set(ids);
    const coalesceKey =
      keys.length === 1 && keys[0] === 'pitchDeg'
        ? `style-pitch:${[...idSet].sort().join(',')}`
        : undefined;
    history.update(
      (current) => {
        const result = applyBuildingStylePatchToItems(current.items, idSet, patch);
        return result.changed ? { ...current, items: result.items } : current;
      },
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const handleApplyBuildingPreset = (ids: string[], presetId: BuildingPresetId) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    history.update((current) => {
      const result = applyBuildingPresetToItems(current.items, idSet, presetId);
      return result.changed ? { ...current, items: result.items } : current;
    });
  };

  const handleMoveItems = (updates: Array<{ id: string; x: number; y: number }>) => {
    if (updates.length === 0) return;
    const byId = new Map(updates.map((update) => [update.id, update]));
    history.update(
      (current) => {
        let changed = false;
        const nextItems = current.items.map((item) => {
          const target = byId.get(item.id);
          if (!target || item.locked) return item;
          if (item.x === target.x && item.y === target.y) return item;
          changed = true;
          return { ...item, x: target.x, y: target.y };
        });
        return changed ? { ...current, items: nextItems } : current;
      },
      { history: false },
    );
  };

  const handleDuplicateItems = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    let copyIds: string[] = [];
    history.update((current) => {
      const originals = current.items.filter((item) => idSet.has(item.id));
      if (originals.length === 0) return current;
      const copies: VisionItem[] = originals.map((original) => ({
        ...original,
        id: uid('item'),
        label: `${original.label} copy`,
        x: roundPosition(original.x + CASCADE_STEP_M),
        y: roundPosition(original.y - CASCADE_STEP_M),
        locked: false,
      }));
      copyIds = copies.map((copy) => copy.id);
      return { ...current, items: [...current.items, ...copies] };
    });
    if (copyIds.length > 0) setSelectedIds(copyIds);
  };

  const handleRemoveItems = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    history.update((current) => {
      if (!current.items.some((item) => idSet.has(item.id))) return current;
      return { ...current, items: current.items.filter((item) => !idSet.has(item.id)) };
    });
    setSelectedIds((previous) => previous.filter((id) => !idSet.has(id)));
  };

  const handleSetItemsLocked = (ids: string[], locked: boolean) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    history.update((current) => {
      let changed = false;
      const nextItems = current.items.map((item) => {
        if (!idSet.has(item.id) || Boolean(item.locked) === locked) return item;
        changed = true;
        return { ...item, locked };
      });
      return changed ? { ...current, items: nextItems } : current;
    });
  };

  const handleProjectImported = (
    project: ProjectFile,
    fileName: string,
    options?: ProjectImportOptions,
  ): ProjectImportOutcome => {
    const skipBackup = Boolean(options?.acceptNoUndoBackup);
    let backup: ImportUndoBackup | null = null;
    if (!skipBackup) {
      backup = writeImportUndoBackup({ draft, items }, fileName);
      if (!backup) {
        setStorageWarning(IMPORT_BACKUP_FAILURE_MESSAGE);
        return { ok: false, backupUnavailable: true, error: IMPORT_BACKUP_FAILURE_MESSAGE };
      }
    }
    let warning: string | undefined;
    if (skipBackup) {
      // Never leave an older snapshot looking like it belongs to this import.
      if (!clearImportUndoBackup()) warning = STORAGE_WRITE_FAILURE_MESSAGE;
      setImportUndo(null);
    } else {
      setImportUndo(backup);
    }
    const merged = mergeSavedLayouts(project.layouts);
    setLayouts(merged.layouts);
    history.reset({ draft: project.working.draft, items: project.working.items });
    setSelectedIds([]);
    setImportFlags([]);
    setCompareId(null);
    setViewMode('flat');
    // An imported project must not inherit the previous plot's 3D orbit, even
    // when both projects happen to share the same outline geometry.
    setProjectResetKey((key) => key + 1);
    const importedEvaluation = evaluateSurveyDraft(project.working.draft);
    setScreen(importedEvaluation.geometry ? 'workspace' : 'entry');
    if (!merged.persisted) {
      warning = STORAGE_WRITE_FAILURE_MESSAGE;
    }
    if (warning) setStorageWarning(warning);
    return {
      ok: true,
      backupSkipped: skipBackup,
      renamedLayouts: merged.renamed,
      warning,
    };
  };

  const handleUndoImport = (): UndoImportOutcome => {
    const backup = readImportUndoBackup();
    setImportUndo(null);
    if (!backup) {
      clearImportUndoBackup();
      return {
        ok: false,
        error: `The plot from before your latest import is no longer kept. Import Undo copies last ${IMPORT_UNDO_RETENTION_HOURS} hours. Nothing was changed.`,
      };
    }
    if (!clearImportUndoBackup()) setStorageWarning(STORAGE_WRITE_FAILURE_MESSAGE);
    history.reset({ draft: backup.working.draft, items: backup.working.items });
    setSelectedIds([]);
    setImportFlags([]);
    setCompareId(null);
    setViewMode('flat');
    setProjectResetKey((key) => key + 1);
    if (!evaluateSurveyDraft(backup.working.draft).geometry) setScreen('entry');
    return {
      ok: true,
      restoredPlotName: backup.working.draft.plotName.trim() || 'Untitled plot',
    };
  };

  const showWorkspace = screen === 'workspace' && geometry !== null;

  useEffect(() => {
    if (!showWorkspace) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );
      if (editing) return;
      if (document.querySelector('[role="dialog"]')) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) history.redo();
        else history.undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        history.redo();
        return;
      }
      if (!mod && !event.altKey && (event.key === 'Delete' || event.key === 'Backspace') && selectedIds.length > 0) {
        event.preventDefault();
        handleRemoveItems(selectedIds);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <AppHeader step={showWorkspace ? 'workspace' : 'entry'} />
      {storageWarning && (
        <div className="storage-warning" role="alert" data-testid="storage-warning">
          {storageWarning}
        </div>
      )}
      {showWorkspace ? (
        <Suspense
          fallback={
            <div className="app-loading" role="status" aria-live="polite">
              Opening the workspace…
            </div>
          }
        >
          <WorkspaceScreen
            draft={draft}
            geometry={geometry}
            unit={draft.unit}
            items={items}
            selectedIds={selectedIds}
            viewMode={viewMode}
            layouts={layouts}
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            shapeNote={shapeNote}
            projectResetKey={projectResetKey}
            onViewModeChange={setViewMode}
            onRenamePlot={handleRenamePlot}
            onBack={handleBackToEntry}
            onSelect={handleSelect}
            onAddItem={handleAddItem}
            onAddBuildingPreset={handleAddBuildingPreset}
            onQuickAdd={handleQuickAdd}
            onApplyStarter={handleApplyStarter}
            onUpdateItem={handleUpdateItem}
            onUpdateItemsStyle={handleUpdateItemsStyle}
            onApplyBuildingPreset={handleApplyBuildingPreset}
            onDuplicateItems={handleDuplicateItems}
            onRemoveItems={handleRemoveItems}
            onSetItemsLocked={handleSetItemsLocked}
            onMoveItems={handleMoveItems}
            onUndo={history.undo}
            onRedo={history.redo}
            onInteractionStart={history.beginTransaction}
            onInteractionEnd={history.endTransaction}
            onSaveLayout={handleSaveLayout}
            onOpenLayout={handleOpenLayout}
            onCompareSaved={handleCompareSaved}
            onDeleteLayout={handleDeleteLayout}
            onProjectImported={handleProjectImported}
            undoImport={importUndo}
            onUndoImport={handleUndoImport}
          />
        </Suspense>
      ) : (
        <SurveyEntryScreen
          draft={draft}
          items={items}
          evaluation={evaluation}
          layouts={layouts}
          importFlags={importFlags}
          onChange={handleSetDraft}
          onLoadDemo={handleLoadDemo}
          onReset={handleReset}
          onOpenWorkspace={handleOpenWorkspace}
          onOpenLayout={handleOpenLayout}
          onCompareSaved={handleCompareSaved}
          onDeleteLayout={handleDeleteLayout}
          onImportApply={handleImportApply}
          onDismissImportFlags={() => setImportFlags([])}
          onProjectImported={handleProjectImported}
          undoImport={importUndo}
          onUndoImport={handleUndoImport}
        />
      )}
      <footer className="app-footer">
        <span>DreamLand · saved in this browser only — export a project file to back up</span>
        <LegalLinks className="app-footer-links" />
        <span>Not a substitute for a licensed surveyor</span>
      </footer>
      {compareId && compareLayout && geometry && (
        <Suspense
          fallback={
            <div className="modal-overlay" role="status" aria-live="polite">
              <p className="modal-loading">Opening comparison…</p>
            </div>
          }
        >
          <CompareDialog
            currentPlotName={draft.plotName.trim() || 'Current draft'}
            currentGeometry={geometry}
            currentItems={items}
            unit={draft.unit}
            layouts={layouts}
            savedLayout={compareLayout}
            onSelectLayout={setCompareId}
            onClose={() => setCompareId(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
