import { useMemo } from 'react';
import { evaluateSurveyDraft } from '../../domain/survey/draft';
import type { PlotGeometry } from '../../domain/survey/traverse';
import { formatArea, formatNumber, type LengthUnit } from '../../domain/units/units';
import { computeFit, type FitSummary } from '../../domain/vision/fit';
import type { VisionItem } from '../../domain/vision/types';
import type { SavedLayout } from '../layouts/layout-storage';
import { NorthArrow } from '../plot-view/NorthArrow';
import { PlotScene } from '../plot-view/PlotScene';
import { ScaleBar } from '../plot-view/ScaleBar';
import type { ViewTransform } from '../plot-view/view';
import { Notice } from '../../ui/Notice';
import { ModalShell } from '../../ui/ModalShell';
import {
  buildComparisonRows,
  comparisonDirection,
  formatComparisonDelta,
  formatComparisonValue,
  sharedCompareTransforms,
  snapshotFromFit,
  type LayoutSnapshot,
} from './compare';
import './compare.css';

const PREVIEW_WIDTH = 560;
const PREVIEW_HEIGHT = 264;
const PREVIEW_PADDING = 40;

export interface CompareDialogProps {
  currentPlotName: string;
  currentGeometry: PlotGeometry;
  currentItems: VisionItem[];
  unit: LengthUnit;
  layouts: SavedLayout[];
  savedLayout: SavedLayout;
  onSelectLayout: (layoutId: string) => void;
  onClose: () => void;
}

interface CompareCardProps {
  kind: 'current' | 'saved';
  name: string;
  eyebrow: string;
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  transform: ViewTransform;
  snapshot: LayoutSnapshot;
}

function CompareCard({
  kind,
  name,
  eyebrow,
  geometry,
  items,
  fit,
  unit,
  transform,
  snapshot,
}: CompareCardProps) {
  const flags =
    snapshot.notFullyInsideCount === 0
      ? 'All items inside the boundary'
      : `${snapshot.notFullyInsideCount} ${
          snapshot.notFullyInsideCount === 1 ? 'item is' : 'items are'
        } outside or crossing`;
  const overlaps =
    snapshot.overlapCount === 0
      ? 'no overlaps'
      : `${snapshot.overlapCount} ${snapshot.overlapCount === 1 ? 'overlap' : 'overlaps'}`;

  return (
    <article className={`compare-card compare-card--${kind}`} data-testid={`compare-card-${kind}`}>
      <header className="compare-card-head">
        <div className="compare-card-title">
          <span className="compare-kind">{eyebrow}</span>
          <h3>{name}</h3>
        </div>
        <span className="meta-chip">{formatArea(snapshot.plotAreaM2, unit)}</span>
      </header>
      <div className="compare-preview">
        <svg
          viewBox={`0 0 ${PREVIEW_WIDTH} ${PREVIEW_HEIGHT}`}
          role="img"
          aria-label={`${name}: flat layout preview at the shared comparison scale`}
          preserveAspectRatio="xMidYMid meet"
        >
          <rect width={PREVIEW_WIDTH} height={PREVIEW_HEIGHT} fill="#f8f5ed" />
          <PlotScene
            geometry={geometry}
            items={items}
            fit={fit}
            unit={unit}
            transform={transform}
            showEdgeLabels={false}
            selectedId={null}
            idPrefix={`compare-${kind}`}
          />
          <ScaleBar
            x={12}
            y={PREVIEW_HEIGHT - 12}
            scalePxPerMetre={transform.scale}
            unit={unit}
          />
          <NorthArrow x={PREVIEW_WIDTH - 32} y={34} />
        </svg>
      </div>
      <div className="compare-card-stats">
        <div>
          <span>Coverage</span>
          <strong>{formatNumber(snapshot.coveragePct, 1)}%</strong>
        </div>
        <div>
          <span>Covered</span>
          <strong>{formatArea(snapshot.coveredAreaM2, unit)}</strong>
        </div>
        <div>
          <span>Free</span>
          <strong>{formatArea(snapshot.freeAreaM2, unit)}</strong>
        </div>
      </div>
      <p className="compare-card-meta">
        {snapshot.itemCount} {snapshot.itemCount === 1 ? 'item' : 'items'} · {flags} · {overlaps}
      </p>
    </article>
  );
}

/**
 * Side-by-side current vs saved layout comparison, both flat previews rendered at
 * the same metres-to-pixels scale, with coverage and land-use deltas.
 */
export function CompareDialog({
  currentPlotName,
  currentGeometry,
  currentItems,
  unit,
  layouts,
  savedLayout,
  onSelectLayout,
  onClose,
}: CompareDialogProps) {
  const currentFit = useMemo(
    () => computeFit(currentGeometry, currentItems),
    [currentGeometry, currentItems],
  );
  const savedGeometry = useMemo(
    () => evaluateSurveyDraft(savedLayout.draft).geometry,
    [savedLayout.draft],
  );
  const savedFit = useMemo(
    () => (savedGeometry ? computeFit(savedGeometry, savedLayout.items) : null),
    [savedGeometry, savedLayout.items],
  );
  const transforms = useMemo(
    () =>
      savedGeometry
        ? sharedCompareTransforms(
            currentGeometry.vertices,
            savedGeometry.vertices,
            PREVIEW_WIDTH,
            PREVIEW_HEIGHT,
            PREVIEW_PADDING,
          )
        : null,
    [currentGeometry.vertices, savedGeometry],
  );
  const currentSnapshot = useMemo(
    () => snapshotFromFit(currentFit, currentItems.length),
    [currentFit, currentItems.length],
  );
  const savedSnapshot = useMemo(
    () => (savedFit ? snapshotFromFit(savedFit, savedLayout.items.length) : null),
    [savedFit, savedLayout.items.length],
  );
  const rows = useMemo(
    () =>
      savedSnapshot ? buildComparisonRows(currentSnapshot, savedSnapshot) : [],
    [currentSnapshot, savedSnapshot],
  );

  return (
    <ModalShell
      onClose={onClose}
      labelledBy="compare-dialog-title"
      className="compare-modal"
      testId="compare-dialog"
    >
      <header className="compare-head">
        <div>
          <p className="eyebrow">On this device</p>
          <h2 id="compare-dialog-title">Compare layouts</h2>
          <p className="compare-sub">
            Both plans are flat previews at the same scale. Differences are saved minus current.
          </p>
        </div>
        <div className="compare-head-actions">
          <label className="compare-picker">
            <span>Saved layout</span>
            <select
              className="input"
              value={savedLayout.id}
              onChange={(event) => onSelectLayout(event.target.value)}
              data-testid="compare-layout-select"
            >
              {layouts.map((layout) => (
                <option key={layout.id} value={layout.id}>
                  {layout.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close comparison"
            data-testid="compare-close"
            autoFocus
          >
            ×
          </button>
        </div>
      </header>

      {savedGeometry && savedFit && transforms && savedSnapshot ? (
        <>
          <div className="compare-grid">
            <CompareCard
              kind="current"
              name={currentPlotName}
              eyebrow="Current draft"
              geometry={currentGeometry}
              items={currentItems}
              fit={currentFit}
              unit={unit}
              transform={transforms.current}
              snapshot={currentSnapshot}
            />
            <CompareCard
              kind="saved"
              name={savedLayout.name}
              eyebrow="Saved layout"
              geometry={savedGeometry}
              items={savedLayout.items}
              fit={savedFit}
              unit={unit}
              transform={transforms.saved}
              snapshot={savedSnapshot}
            />
          </div>

          <section className="compare-deltas-card" aria-label="Coverage and land-use differences">
            <div className="compare-deltas-head">
              <h3>Coverage and land-use deltas</h3>
              <span className="pill">Saved − current</span>
            </div>
            <div className="compare-table-wrap">
              <table className="compare-table" data-testid="compare-deltas">
                <thead>
                  <tr>
                    <th scope="col">Measure</th>
                    <th scope="col">Current</th>
                    <th scope="col">{savedLayout.name}</th>
                    <th scope="col">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const direction = comparisonDirection(row.delta, row.unit);
                    return (
                      <tr key={row.key} data-testid={`compare-row-${row.key}`}>
                        <th scope="row">
                          {row.color && (
                            <span
                              className="compare-dot"
                              style={{ backgroundColor: row.color }}
                              aria-hidden="true"
                            />
                          )}
                          {row.label}
                        </th>
                        <td className="mono">
                          {formatComparisonValue(row.currentValue, row.unit, unit)}
                        </td>
                        <td className="mono">
                          {formatComparisonValue(row.savedValue, row.unit, unit)}
                        </td>
                        <td className={`mono compare-delta is-${direction}`}>
                          {direction !== 'same' && (
                            <span aria-hidden="true">{direction === 'up' ? '▲' : '▼'}</span>
                          )}
                          {formatComparisonDelta(row.delta, row.unit, unit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <div className="compare-unavailable" role="status">
          <h3>This saved layout cannot be drawn</h3>
          <p>
            Its boundary is not closed with the current survey data, so there is nothing to compare
            yet. Open it, fix the highlighted fields, and save it again.
          </p>
        </div>
      )}

      <footer className="compare-foot">
        <Notice />
        <button type="button" className="btn primary" onClick={onClose}>
          Done
        </button>
      </footer>
    </ModalShell>
  );
}
