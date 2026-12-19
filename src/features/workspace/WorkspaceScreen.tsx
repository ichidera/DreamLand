import { useState } from 'react';
import type { SurveyDraft } from '../../domain/survey/draft';
import type { PlotGeometry } from '../../domain/survey/traverse';
import { formatArea, type LengthUnit } from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import type { ItemKind, VisionItem, VisionItemPatch } from '../../domain/vision/types';
import { Notice } from '../../ui/Notice';
import { SavedLayoutsPanel } from '../layouts/SavedLayouts';
import type { SavedLayout } from '../layouts/layout-storage';
import { PlotCanvas } from '../plot-view/PlotCanvas';
import { FitPanel } from './FitPanel';
import { ItemInspector } from './ItemInspector';
import { ItemPalette } from './ItemPalette';

export interface WorkspaceScreenProps {
  draft: SurveyDraft;
  geometry: PlotGeometry;
  unit: LengthUnit;
  items: VisionItem[];
  fit: FitSummary;
  selectedId: string | null;
  layouts: SavedLayout[];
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
  onDeleteLayout: (id: string) => void;
  onDownloadImage: () => void;
}

export function WorkspaceScreen({
  draft,
  geometry,
  unit,
  items,
  fit,
  selectedId,
  layouts,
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
  onDeleteLayout,
  onDownloadImage,
}: WorkspaceScreenProps) {
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const selectedItem = selectedId ? items.find((item) => item.id === selectedId) ?? null : null;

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
          <button type="button" className="btn ghost" onClick={onDownloadImage} data-testid="download-image">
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
              onDelete={onDeleteLayout}
            />
          </div>
        </aside>

        <section className="card canvas-card" aria-label="Plot canvas">
          <div className="canvas-toolbar">
            <p className="canvas-hint">Click a block on the left to add it · drag it to move · click the plot to deselect</p>
            <label className="toggle">
              <input
                type="checkbox"
                checked={showEdgeLabels}
                onChange={(event) => setShowEdgeLabels(event.target.checked)}
              />
              <span>Survey labels</span>
            </label>
          </div>
          <div className="canvas-stage">
            <PlotCanvas
              geometry={geometry}
              items={items}
              fit={fit}
              unit={unit}
              showEdgeLabels={showEdgeLabels}
              selectedId={selectedId}
              onSelectItem={onSelect}
              onMoveItem={onMoveItem}
              padding={70}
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
    </main>
  );
}
