import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { SurveyDraft } from '../../domain/survey/draft';
import type { PlotGeometry } from '../../domain/survey/traverse';
import { formatArea, type LengthUnit } from '../../domain/units/units';
import { computeFit } from '../../domain/vision/fit';
import type { BuildingPresetId } from '../../domain/vision/building-presets';
import type { BuildingStyle } from '../../domain/vision/building-style';
import type { QuickAddId, StarterLayoutId } from '../../domain/vision/starter-layouts';
import type { ItemKind, VisionItem, VisionItemPatch } from '../../domain/vision/types';
import { Notice } from '../../ui/Notice';
import { SegmentedControl } from '../../ui/SegmentedControl';
import { useCoarsePointer } from '../../ui/useCoarsePointer';
import { ProjectFileControls, type ProjectImportOutcome, type UndoImportOutcome } from '../layouts/ProjectFileControls';
import { SavedLayoutsPanel } from '../layouts/SavedLayouts';
import type { ImportUndoBackup, SavedLayout } from '../layouts/layout-storage';
import type { ProjectFile } from '../layouts/project-file';
import { PlotCanvas } from '../plot-view/PlotCanvas';
import {
  DEFAULT_CAMERA_ANGLES,
  type CameraAngles,
  type PlotViewMode,
} from '../plot-view/projection/project';
import { FitPanel } from './FitPanel';
import { ItemInspector } from './ItemInspector';
import { ItemPalette } from './ItemPalette';
import { MultiSelectionPanel } from './MultiSelectionPanel';
import { PrintSheet } from './PrintSheet';
import { StarterLayoutsPanel } from './StarterLayoutsPanel';

const VIEW_MODE_OPTIONS = [
  { value: 'flat' as const, label: 'Flat' },
  { value: 'perspective' as const, label: '3D' },
];

const WORKSPACE_HELP_KEY = 'dreamland.workspaceHelp.v1';

function readHelpVisible(): boolean {
  try {
    return window.localStorage.getItem(WORKSPACE_HELP_KEY) !== 'hidden';
  } catch {
    return true;
  }
}

function rememberHelpHidden() {
  try {
    window.localStorage.setItem(WORKSPACE_HELP_KEY, 'hidden');
  } catch {
    // Local storage can be blocked; hiding the tips still works for this visit.
  }
}

// Sharing renders the PNG sheet only after the owner asks for it.
const ShareDialog = lazy(() =>
  import('../share/ShareDialog').then((module) => ({ default: module.ShareDialog })),
);

export interface WorkspaceScreenProps {
  draft: SurveyDraft;
  geometry: PlotGeometry;
  unit: LengthUnit;
  items: VisionItem[];
  selectedIds: string[];
  viewMode: PlotViewMode;
  layouts: SavedLayout[];
  canUndo: boolean;
  canRedo: boolean;
  shapeNote: string | null;
  /** Incremented when a project is imported or restored via Undo import. */
  projectResetKey?: number;
  onViewModeChange: (mode: PlotViewMode) => void;
  onRenamePlot: (name: string) => void;
  onBack: () => void;
  onSelect: (id: string | null, options?: { additive?: boolean }) => void;
  onAddItem: (kind: ItemKind) => void;
  onAddBuildingPreset: (presetId: BuildingPresetId) => void;
  onQuickAdd: (id: QuickAddId) => void;
  onApplyStarter: (id: StarterLayoutId) => void;
  onUpdateItem: (id: string, patch: VisionItemPatch) => void;
  onUpdateItemsStyle: (ids: string[], patch: Partial<BuildingStyle>) => void;
  onApplyBuildingPreset: (ids: string[], presetId: BuildingPresetId) => void;
  onDuplicateItems: (ids: string[]) => void;
  onRemoveItems: (ids: string[]) => void;
  onSetItemsLocked: (ids: string[], locked: boolean) => void;
  onMoveItems: (updates: Array<{ id: string; x: number; y: number }>) => void;
  onUndo: () => void;
  onRedo: () => void;
  onInteractionStart: () => void;
  onInteractionEnd: () => void;
  onSaveLayout: (name: string) => boolean;
  onOpenLayout: (layout: SavedLayout) => void;
  onCompareSaved: (layout: SavedLayout) => void;
  onDeleteLayout: (id: string) => void;
  onProjectImported: (project: ProjectFile, fileName: string) => ProjectImportOutcome;
  undoImport: ImportUndoBackup | null;
  onUndoImport: () => UndoImportOutcome;
}

export function WorkspaceScreen({
  draft,
  geometry,
  unit,
  items,
  selectedIds,
  viewMode,
  layouts,
  canUndo,
  canRedo,
  shapeNote,
  projectResetKey = 0,
  onViewModeChange,
  onRenamePlot,
  onBack,
  onSelect,
  onAddItem,
  onAddBuildingPreset,
  onQuickAdd,
  onApplyStarter,
  onUpdateItem,
  onUpdateItemsStyle,
  onApplyBuildingPreset,
  onDuplicateItems,
  onRemoveItems,
  onSetItemsLocked,
  onMoveItems,
  onUndo,
  onRedo,
  onInteractionStart,
  onInteractionEnd,
  onSaveLayout,
  onOpenLayout,
  onCompareSaved,
  onDeleteLayout,
  onProjectImported,
  undoImport,
  onUndoImport,
}: WorkspaceScreenProps) {
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [measureMode, setMeasureMode] = useState(false);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [showHelp, setShowHelp] = useState(readHelpVisible);
  const [cameraAngles, setCameraAngles] = useState<CameraAngles>(DEFAULT_CAMERA_ANGLES);
  const coarsePointer = useCoarsePointer();
  const fit = useMemo(() => computeFit(geometry, items), [geometry, items]);
  const geometryKey = useMemo(
    () => geometry.vertices.map((vertex) => `${vertex.x.toFixed(4)},${vertex.y.toFixed(4)}`).join(';'),
    [geometry.vertices],
  );
  const selectedItems = useMemo(
    () => items.filter((item) => selectedIds.includes(item.id)),
    [items, selectedIds],
  );
  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;
  const isPerspective = viewMode === 'perspective';

  useEffect(() => {
    if (isPerspective && measureMode) setMeasureMode(false);
  }, [isPerspective, measureMode]);

  useEffect(() => {
    setCameraAngles(DEFAULT_CAMERA_ANGLES);
  }, [geometryKey, projectResetKey]);

  const handleDownloadImage = () => {
    void import('../export/export-image')
      .then(({ downloadPlotImage }) =>
        downloadPlotImage({
          plotName: draft.plotName.trim() || 'My plot',
          geometry,
          items,
          fit,
          unit,
          viewMode,
          cameraAngles,
          shapeNote,
        }),
      )
      .catch((error: unknown) => {
        console.error(error);
        window.alert('Sorry — the image could not be created in this browser.');
      });
  };

  const dismissHelp = () => {
    setShowHelp(false);
    rememberHelpHidden();
  };

  const toggleMeasure = () => {
    if (measureMode) {
      setMeasureMode(false);
      return;
    }
    if (isPerspective) onViewModeChange('flat');
    setMultiSelectMode(false);
    setMeasureMode(true);
  };

  const toggleMultiSelect = () => {
    if (!multiSelectMode) setMeasureMode(false);
    setMultiSelectMode((previous) => !previous);
  };

  const zoomHint = coarsePointer ? 'pinch to zoom' : 'scroll or pinch to zoom';
  const canvasHint = measureMode
    ? 'Measure: click or tap two points on the plot to see the distance between them. Click again to start a new measurement.'
    : isPerspective
      ? `Illustration, not to scale · drag empty space to orbit · drag items along the ground · ${zoomHint}`
      : multiSelectMode
        ? 'Select many is on: tap items to add or remove them. Press and drag a selected item to move the group together.'
        : `Drag items to move · corner handles resize · ${zoomHint} · drag empty space to pan`;

  return (
    <>
      <main className="workspace" id="main-content" tabIndex={-1}>
        <div className="workspace-head">
          <div className="workspace-title">
            <button type="button" className="btn ghost" onClick={onBack} data-testid="back-to-plot">
              ← Edit plot
            </button>
            <div className="plot-title-block">
              <p className="eyebrow">Step 2 · Place your vision</p>
              <input
                className="plot-name-input"
                value={draft.plotName}
                onChange={(event) => onRenamePlot(event.target.value)}
                aria-label="Plot name"
                placeholder="Name this plot"
                data-testid="plot-name"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="workspace-actions">
            <span className="meta-chip" data-testid="plot-area-chip">
              {formatArea(geometry.areaM2, unit)}
            </span>
            <span className="meta-chip">{unit === 'ft' ? 'Feet' : 'Metres'}</span>
            <button
              type="button"
              className="btn primary"
              onClick={() => setShareOpen(true)}
              data-testid="share-layout"
            >
              Share
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={handleDownloadImage}
              data-testid="download-image"
            >
              Download image
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => window.print()}
              data-testid="print-sheet-button"
              aria-label="Print or save this plan as a PDF"
              title="Opens your browser's print dialog — choose Save as PDF to keep a printable sheet"
            >
              Print / Save PDF
            </button>
          </div>
        </div>

        {shapeNote && (
          <div className="estimate-banner workspace-estimate" role="note" data-testid="workspace-estimate-note">
            <span className="estimate-badge">Estimated</span>
            <p>{shapeNote}</p>
          </div>
        )}

        {showHelp && (
          <section className="workspace-help" aria-label="Quick tips" data-testid="workspace-help">
            <div className="workspace-help-copy">
              <h2>Quick tips</h2>
              <ul>
                <li>Drag anything to move it. Select an item and drag a corner handle to resize it.</li>
                <li>
                  Use <strong>Select many</strong> to tap several items, then press and drag any selected item to
                  move them together, or duplicate, lock and remove them as a group.
                </li>
                <li>
                  <strong>Measure</strong> shows the distance between two points you tap. <strong>Snapping
                  guides</strong> help things line up as you drag.
                </li>
                <li>
                  Switch to <strong>3D</strong> for a perspective illustration; drag empty space there to
                  orbit or tilt it, or pinch with two fingers to zoom. Flat view stays the source of truth
                  for scale and fit checks.
                </li>
                <li>
                  Your work saves in this browser automatically. Use <strong>Export project file</strong> on
                  the left to keep a backup or move to another device.
                </li>
              </ul>
            </div>
            <button type="button" className="btn ghost small" onClick={dismissHelp} data-testid="dismiss-help">
              Hide tips
            </button>
          </section>
        )}

        <div className="workspace-grid">
          <aside className="side-panel" aria-label="Add items, starter layouts and saved layouts">
            <div className="card side-card">
              <StarterLayoutsPanel onApply={onApplyStarter} hasItems={items.length > 0} />
              <div className="panel-divider" />
              <ItemPalette
                unit={unit}
                onAdd={onAddItem}
                onQuickAdd={onQuickAdd}
                onAddBuildingPreset={onAddBuildingPreset}
              />
              <div className="panel-divider" />
              <SavedLayoutsPanel
                layouts={layouts}
                onSave={onSaveLayout}
                onOpen={onOpenLayout}
                onCompare={onCompareSaved}
                onDelete={onDeleteLayout}
              />
              <div className="panel-divider" />
              <ProjectFileControls
                working={{ draft, items }}
                layouts={layouts}
                undoImport={undoImport}
                onImported={onProjectImported}
                onUndoImport={onUndoImport}
                compact
              />
            </div>
          </aside>

          <section className="card canvas-card" aria-label="Plot canvas">
            <div className="canvas-toolbar">
              <div className="canvas-editbar" role="toolbar" aria-label="Editing tools">
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={onUndo}
                  disabled={!canUndo}
                  aria-label="Undo"
                  aria-keyshortcuts="Control+Z"
                  title="Undo (Ctrl+Z)"
                  data-testid="undo-button"
                >
                  ↶ Undo
                </button>
                <button
                  type="button"
                  className="btn ghost small"
                  onClick={onRedo}
                  disabled={!canRedo}
                  aria-label="Redo"
                  aria-keyshortcuts="Control+Shift+Z"
                  title="Redo (Ctrl+Shift+Z)"
                  data-testid="redo-button"
                >
                  ↷ Redo
                </button>
                <span className="toolbar-divider" aria-hidden="true" />
                <button
                  type="button"
                  className={`btn small ${multiSelectMode ? 'primary' : 'ghost'}`}
                  onClick={toggleMultiSelect}
                  aria-pressed={multiSelectMode}
                  title="Tap items to add or remove them from the selection"
                  data-testid="multi-select-toggle"
                >
                  Select many
                </button>
                <button
                  type="button"
                  className={`btn small ${measureMode ? 'primary' : 'ghost'}`}
                  onClick={toggleMeasure}
                  aria-pressed={measureMode}
                  title="Click or tap two points to measure the distance"
                  data-testid="measure-toggle"
                >
                  Measure
                </button>
                <label
                  className={`toggle ${isPerspective || measureMode ? 'is-disabled' : ''}`.trim()}
                  title={
                    isPerspective
                      ? 'Snapping guides are used in the flat view'
                      : 'Nudge items to line up with the boundary or other items as you drag'
                  }
                >
                  <input
                    type="checkbox"
                    checked={snapEnabled && !isPerspective && !measureMode}
                    disabled={isPerspective || measureMode}
                    onChange={(event) => setSnapEnabled(event.target.checked)}
                    data-testid="snap-toggle"
                  />
                  <span>Snapping guides</span>
                </label>
              </div>
              <p className="canvas-hint">{canvasHint}</p>
              <div className="canvas-controls">
                <div data-testid="view-mode-toggle">
                  <SegmentedControl
                    options={VIEW_MODE_OPTIONS}
                    value={viewMode}
                    onChange={onViewModeChange}
                    ariaLabel="Plot view"
                  />
                </div>
                <label
                  className={`toggle ${isPerspective ? 'is-disabled' : ''}`.trim()}
                  title={isPerspective ? 'Plot edge labels are shown in the flat view' : undefined}
                >
                  <input
                    type="checkbox"
                    checked={showEdgeLabels}
                    disabled={isPerspective}
                    onChange={(event) => setShowEdgeLabels(event.target.checked)}
                  />
                  <span>Edge labels</span>
                </label>
              </div>
            </div>
            <div className="canvas-stage">
              <PlotCanvas
                geometry={geometry}
                items={items}
                fit={fit}
                unit={unit}
                showEdgeLabels={showEdgeLabels}
                selectedIds={selectedIds}
                viewMode={viewMode}
                cameraAngles={cameraAngles}
                onCameraChange={setCameraAngles}
                onSelectItem={onSelect}
                onMoveItems={onMoveItems}
                onUpdateItem={onUpdateItem}
                snapEnabled={snapEnabled && !isPerspective && !measureMode}
                measureMode={measureMode}
                multiSelectMode={multiSelectMode}
                onInteractionStart={onInteractionStart}
                onInteractionEnd={onInteractionEnd}
                padding={70}
                zoomable
              />
            </div>
            <Notice />
          </section>

          <aside className="side-panel" aria-label="Selected item and fit checks">
            <div className="card side-card">
              {selectedItem && (
                <>
                  <ItemInspector
                    item={selectedItem}
                    unit={unit}
                    onUpdate={(patch) => onUpdateItem(selectedItem.id, patch)}
                    onUpdateStyle={(patch) => onUpdateItemsStyle([selectedItem.id], patch)}
                    onApplyBuildingPreset={(presetId) => onApplyBuildingPreset([selectedItem.id], presetId)}
                    onDuplicate={() => onDuplicateItems([selectedItem.id])}
                    onRemove={() => onRemoveItems([selectedItem.id])}
                  />
                  <div className="panel-divider" />
                </>
              )}
              {selectedItems.length > 1 && (
                <>
                  <MultiSelectionPanel
                    items={selectedItems}
                    unit={unit}
                    onUpdateStyle={(patch) => onUpdateItemsStyle(selectedItems.map((item) => item.id), patch)}
                    onApplyBuildingPreset={(presetId) =>
                      onApplyBuildingPreset(selectedItems.map((item) => item.id), presetId)
                    }
                    onDuplicate={() => onDuplicateItems(selectedItems.map((item) => item.id))}
                    onSetLocked={(locked) => onSetItemsLocked(selectedItems.map((item) => item.id), locked)}
                    onRemove={() => onRemoveItems(selectedItems.map((item) => item.id))}
                    onClear={() => onSelect(null)}
                  />
                  <div className="panel-divider" />
                </>
              )}
              {selectedItems.length === 0 && (
                <>
                  <section className="panel-section inspector-empty">
                    <h3>Nothing selected</h3>
                    <p className="panel-sub">
                      Tap an item on the plan or in the list below to change its name, size or lock.
                    </p>
                  </section>
                  <div className="panel-divider" />
                </>
              )}
              <FitPanel
                fit={fit}
                items={items}
                unit={unit}
                selectedIds={selectedIds}
                multiSelectMode={multiSelectMode}
                onSelect={onSelect}
              />
            </div>
          </aside>
        </div>

        {shareOpen && (
          <Suspense
            fallback={
              <div className="modal-overlay" role="status" aria-live="polite">
                <p className="modal-loading">Preparing the local share dialog…</p>
              </div>
            }
          >
            <ShareDialog
              plotName={draft.plotName}
              geometry={geometry}
              items={items}
              fit={fit}
              unit={unit}
              viewMode={viewMode}
              cameraAngles={cameraAngles}
              shapeNote={shapeNote}
              onClose={() => setShareOpen(false)}
            />
          </Suspense>
        )}
      </main>
      <PrintSheet
        plotName={draft.plotName.trim() || 'My plot'}
        geometry={geometry}
        items={items}
        fit={fit}
        unit={unit}
        viewMode={viewMode}
        cameraAngles={cameraAngles}
        shapeNote={shapeNote}
      />
    </>
  );
}
