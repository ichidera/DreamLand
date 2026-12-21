import { lazy, Suspense, useMemo, useState } from 'react';
import type { SurveyDraft } from '../../domain/survey/draft';
import type { PlotGeometry } from '../../domain/survey/traverse';
import { formatArea, type LengthUnit } from '../../domain/units/units';
import { computeFit } from '../../domain/vision/fit';
import type { ItemKind, VisionItem, VisionItemPatch } from '../../domain/vision/types';
import { Notice } from '../../ui/Notice';
import { SegmentedControl } from '../../ui/SegmentedControl';
import { SavedLayoutsPanel } from '../layouts/SavedLayouts';
import type { SavedLayout } from '../layouts/layout-storage';
import { PlotCanvas } from '../plot-view/PlotCanvas';
import type { PlotViewMode } from '../plot-view/projection/project';
import { FitPanel } from './FitPanel';
import { ItemInspector } from './ItemInspector';
import { ItemPalette } from './ItemPalette';

const VIEW_MODE_OPTIONS = [
  { value: 'flat' as const, label: 'Flat' },
  { value: 'perspective' as const, label: 'Perspective' },
];

// Sharing renders the PNG sheet only after the owner asks for it.
const ShareDialog = lazy(() =>
  import('../share/ShareDialog').then((module) => ({ default: module.ShareDialog })),
);

export interface WorkspaceScreenProps {
  draft: SurveyDraft;
  geometry: PlotGeometry;
  unit: LengthUnit;
  items: VisionItem[];
  selectedId: string | null;
  viewMode: PlotViewMode;
  layouts: SavedLayout[];
  onViewModeChange: (mode: PlotViewMode) => void;
  onRenamePlot: (name: string) => void;
  onBack: () => void;
  onSelect: (id: string | null) => void;
  onAddItem: (kind: ItemKind) => void;
  onUpdateItem: (id: string, patch: VisionItemPatch) => void;
  onDuplicateItem: (id: string) => void;
  onRemoveItem: (id: string) => void;
  onMoveItem: (id: string, x: number, y: number) => void;
  onSaveLayout: (name: string) => boolean;
  onOpenLayout: (layout: SavedLayout) => void;
  onCompareSaved: (layout: SavedLayout) => void;
  onDeleteLayout: (id: string) => void;
}

export function WorkspaceScreen({
  draft,
  geometry,
  unit,
  items,
  selectedId,
  viewMode,
  layouts,
  onViewModeChange,
  onRenamePlot,
  onBack,
  onSelect,
  onAddItem,
  onUpdateItem,
  onDuplicateItem,
  onRemoveItem,
  onMoveItem,
  onSaveLayout,
  onOpenLayout,
  onCompareSaved,
  onDeleteLayout,
}: WorkspaceScreenProps) {
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const fit = useMemo(() => computeFit(geometry, items), [geometry, items]);
  const selectedItem = selectedId ? items.find((item) => item.id === selectedId) ?? null : null;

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
        }),
      )
      .catch((error: unknown) => {
        console.error(error);
        window.alert('Sorry — the image could not be created in this browser.');
      });
  };
  const isPerspective = viewMode === 'perspective';

  return (
    <main className="workspace">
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
          <button type="button" className="btn ghost" onClick={handleDownloadImage} data-testid="download-image">
            Download image
          </button>
        </div>
      </div>

      <div className="workspace-grid">
        <aside className="side-panel" aria-label="Add items and saved layouts">
          <div className="card side-card">
            <ItemPalette unit={unit} onAdd={onAddItem} />
            <div className="panel-divider" />
            <SavedLayoutsPanel
              layouts={layouts}
              onSave={onSaveLayout}
              onOpen={onOpenLayout}
              onCompare={onCompareSaved}
              onDelete={onDeleteLayout}
            />
          </div>
        </aside>

        <section className="card canvas-card" aria-label="Plot canvas">
          <div className="canvas-toolbar">
            <p className="canvas-hint">
              {isPerspective
                ? 'Perspective is an illustration · drag items along the ground · scroll or pinch to zoom · drag empty space to pan'
                : 'Drag items to move · corner handles resize · scroll or pinch to zoom · drag empty space to pan'}
            </p>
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
                title={isPerspective ? 'Survey labels are shown in the flat view' : undefined}
              >
                <input
                  type="checkbox"
                  checked={showEdgeLabels}
                  disabled={isPerspective}
                  onChange={(event) => setShowEdgeLabels(event.target.checked)}
                />
                <span>Survey labels</span>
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
              selectedId={selectedId}
              viewMode={viewMode}
              onSelectItem={onSelect}
              onMoveItem={onMoveItem}
              onUpdateItem={onUpdateItem}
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
                  onDuplicate={() => onDuplicateItem(selectedItem.id)}
                  onRemove={() => onRemoveItem(selectedItem.id)}
                />
                <div className="panel-divider" />
              </>
            )}
            <FitPanel fit={fit} items={items} unit={unit} selectedId={selectedId} onSelect={onSelect} />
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
            onClose={() => setShareOpen(false)}
          />
        </Suspense>
      )}
    </main>
  );
}
