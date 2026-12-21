import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { polygonCentroid } from '../domain/geometry/polygon';
import { uid } from '../domain/shared/ids';
import { createEmptyDraft, evaluateSurveyDraft, type SurveyDraft } from '../domain/survey/draft';
import type { DemoSurvey } from '../domain/survey/demo-surveys';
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
  deleteLayoutRecord,
  listSavedLayouts,
  readWorkingState,
  saveLayoutRecord,
  writeWorkingState,
  type SavedLayout,
} from '../features/layouts/layout-storage';
import { SurveyEntryScreen } from '../features/survey-entry/SurveyEntryScreen';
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

export default function App() {
  const [boot] = useState(() => {
    const working = readWorkingState();
    return {
      draft: working?.draft ?? createEmptyDraft(),
      items: working?.items ?? [],
    };
  });
  const [draft, setDraft] = useState<SurveyDraft>(boot.draft);
  const [items, setItems] = useState<VisionItem[]>(boot.items);
  const [screen, setScreen] = useState<AppStep>('entry');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<PlotViewMode>('flat');
  const [importFlags, setImportFlags] = useState<string[]>([]);
  const [layouts, setLayouts] = useState<SavedLayout[]>(() => listSavedLayouts());
  const [compareId, setCompareId] = useState<string | null>(null);

  const evaluation = useMemo(() => evaluateSurveyDraft(draft), [draft]);
  const geometry = evaluation.geometry;
  const compareLayout = compareId ? layouts.find((layout) => layout.id === compareId) ?? null : null;

  useEffect(() => {
    writeWorkingState({ draft, items });
  }, [draft, items]);

  const refreshLayouts = () => setLayouts(listSavedLayouts());

  const handleLoadDemo = (demo: DemoSurvey) => {
    setDraft(demo.build());
    setItems([]);
    setSelectedId(null);
    setImportFlags([]);
  };

  const handleReset = () => {
    setDraft(createEmptyDraft());
    setItems([]);
    setSelectedId(null);
    setImportFlags([]);
  };

  const handleImportApply = (nextDraft: SurveyDraft, flags: string[]) => {
    setDraft(nextDraft);
    setItems([]);
    setSelectedId(null);
    setImportFlags(flags);
  };

  const handleOpenWorkspace = () => {
    if (!geometry) return;
    setSelectedId(null);
    setScreen('workspace');
  };

  const handleOpenLayout = (layout: SavedLayout) => {
    setDraft(layout.draft);
    setItems(layout.items);
    setSelectedId(null);
    setImportFlags([]);
    setScreen('workspace');
  };

  const handleDeleteLayout = (id: string) => {
    deleteLayoutRecord(id);
    if (compareId === id) setCompareId(null);
    refreshLayouts();
  };

  const handleCompareSaved = (layout: SavedLayout) => {
    if (!geometry) return;
    setCompareId(layout.id);
  };

  const handleSaveLayout = (name: string): boolean => {
    const saved = saveLayoutRecord({ name, draft, items });
    refreshLayouts();
    return saved !== null;
  };

  const handleAddItem = (kind: ItemKind) => {
    if (!geometry) return;
    const centre = polygonCentroid(geometry.vertices);
    const slot = items.length % CASCADE_SLOTS;
    const target = {
      x: roundPosition(centre.x + slot * CASCADE_STEP_M),
      y: roundPosition(centre.y - slot * CASCADE_STEP_M),
    };
    const item = createItem(kind, draft.unit, target, nextItemLabel(kind, items));
    setItems((previous) => [...previous, item]);
    setSelectedId(item.id);
  };

  const handleUpdateItem = (id: string, patch: VisionItemPatch) => {
    setItems((previous) =>
      previous.map((item) => (item.id === id ? applyItemPatch(item, patch) : item)),
    );
  };

  const handleMoveItem = (id: string, x: number, y: number) => {
    handleUpdateItem(id, { x, y });
  };

  const handleDuplicateItem = (id: string) => {
    const original = items.find((item) => item.id === id);
    if (!original) return;
    const copy: VisionItem = {
      ...original,
      id: uid('item'),
      label: `${original.label} copy`,
      x: roundPosition(original.x + CASCADE_STEP_M),
      y: roundPosition(original.y - CASCADE_STEP_M),
    };
    setItems((previous) => [...previous, copy]);
    setSelectedId(copy.id);
  };

  const handleRemoveItem = (id: string) => {
    setItems((previous) => previous.filter((item) => item.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const showWorkspace = screen === 'workspace' && geometry !== null;

  return (
    <div className="app">
      <AppHeader step={showWorkspace ? 'workspace' : 'entry'} />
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
            selectedId={selectedId}
            viewMode={viewMode}
            layouts={layouts}
            onViewModeChange={setViewMode}
            onRenamePlot={(plotName) => setDraft((previous) => ({ ...previous, plotName }))}
            onBack={() => setScreen('entry')}
            onSelect={setSelectedId}
            onAddItem={handleAddItem}
            onUpdateItem={handleUpdateItem}
            onDuplicateItem={handleDuplicateItem}
            onRemoveItem={handleRemoveItem}
            onMoveItem={handleMoveItem}
            onSaveLayout={handleSaveLayout}
            onOpenLayout={handleOpenLayout}
            onCompareSaved={handleCompareSaved}
            onDeleteLayout={handleDeleteLayout}
          />
        </Suspense>
      ) : (
        <SurveyEntryScreen
          draft={draft}
          evaluation={evaluation}
          layouts={layouts}
          importFlags={importFlags}
          onChange={setDraft}
          onLoadDemo={handleLoadDemo}
          onReset={handleReset}
          onOpenWorkspace={handleOpenWorkspace}
          onOpenLayout={handleOpenLayout}
          onCompareSaved={handleCompareSaved}
          onDeleteLayout={handleDeleteLayout}
          onImportApply={handleImportApply}
          onDismissImportFlags={() => setImportFlags([])}
        />
      )}
      <footer className="app-footer">
        <span>DreamLand · your layouts live in this browser only</span>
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
